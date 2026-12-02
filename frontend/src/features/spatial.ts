import RBush from "rbush";
import polylabel from "polylabel";
import { parse } from "wellknown";
import type { Bounds, Item, Meta, Position, Query, Reply } from "../types/map";

type Geometry = Float64Array[][];
export type ParsedGeometry = { items: Item[]; geometry: Map<number, Geometry> };
function unpack(part: Float64Array[]): Position[][] {
  return part.map((ring) => {
    const points: Position[] = [];
    for (let index = 0; index < ring.length; index += 2)
      points.push([ring[index], ring[index + 1]]);
    return points;
  });
}
function location(x: number, y: number, ring: Float64Array) {
  let inside = false;
  for (let index = 2; index < ring.length; index += 2) {
    const ax = ring[index - 2],
      ay = ring[index - 1],
      bx = ring[index],
      by = ring[index + 1],
      dx = bx - ax,
      dy = by - ay,
      len = Math.hypot(dx, dy);
    if (!len) continue;
    if (
      Math.abs((x - ax) * dy - (y - ay) * dx) <= 1e-10 * len &&
      x >= Math.min(ax, bx) - 1e-10 &&
      x <= Math.max(ax, bx) + 1e-10 &&
      y >= Math.min(ay, by) - 1e-10 &&
      y <= Math.max(ay, by) + 1e-10
    )
      return 2;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax)
      inside = !inside;
  }
  return inside ? 1 : 0;
}
export function covers(parts: Geometry, x: number, y: number) {
  return parts.some(
    (part) =>
      location(x, y, part[0]) !== 0 &&
      !part.slice(1).some((ring) => location(x, y, ring) === 1),
  );
}
function extent(items: Bounds[]): Bounds | null {
  return items.length
    ? items.reduce(
        (box, item) => ({
          minX: Math.min(box.minX, item.minX),
          maxX: Math.max(box.maxX, item.maxX),
          minY: Math.min(box.minY, item.minY),
          maxY: Math.max(box.maxY, item.maxY),
        }),
        items[0],
      )
    : null;
}
export class Spatial {
  tree = new RBush<Item>();
  items = new Map<number, Item>();
  codes = new Map<string, Item[]>();
  geometry = new Map<number, Geometry>();
  zones = new Set<string>();
  anchors = new Map<number, Position>();
  add(row: Meta & { wkt: string }, group: string) {
    const { wkt, ...meta } = row;
    if (
      ["code", "znoCode", "effectTm"].some(
        (key) => typeof meta[key as keyof Meta] !== "string",
      ) ||
      [meta.dataId, meta.isChange, meta.type, meta.level, meta.state].some(
        (value) => !Number.isSafeInteger(value),
      ) ||
      group !== `${meta.type}_${meta.level}` ||
      this.items.has(meta.dataId)
    )
      throw Error("Metadata atau dataId tidak valid");
    const parsed = parse(wkt);
    if (
      !parsed ||
      (parsed.type !== "Polygon" && parsed.type !== "MultiPolygon")
    )
      throw Error("Tipe WKT tidak didukung");
    const components =
      parsed.type === "Polygon" ? [parsed.coordinates] : parsed.coordinates;
    const item = {
      ...meta,
      minX: Infinity,
      maxX: -Infinity,
      minY: Infinity,
      maxY: -Infinity,
    };
    const parts = components.map((part) =>
      part.map((ring) => {
        const flat = new Float64Array(ring.length * 2);
        if (
          ring.length < 4 ||
          ring[0][0] !== ring.at(-1)?.[0] ||
          ring[0][1] !== ring.at(-1)?.[1]
        )
          throw Error("Ring tidak tertutup");
        ring.forEach((point, index) => {
          const [lng, lat] = point;
          if (
            point.length !== 2 ||
            !Number.isFinite(lng) ||
            !Number.isFinite(lat) ||
            Math.abs(lat) > 90 ||
            Math.abs(lng) > 180
          )
            throw Error("Koordinat tidak valid");
          flat[index * 2] = lng;
          flat[index * 2 + 1] = lat;
          item.minX = Math.min(item.minX, lng);
          item.maxX = Math.max(item.maxX, lng);
          item.minY = Math.min(item.minY, lat);
          item.maxY = Math.max(item.maxY, lat);
        });
        return flat;
      }),
    );
    this.geometry.set(meta.dataId, parts);
    this.register(item);
  }
  private register(item: Item) {
    this.items.set(item.dataId, item);
    const code = item.code.toUpperCase();
    const list = this.codes.get(code) ?? [];
    list.push(item);
    this.codes.set(code, list);
    this.zones.add(item.znoCode);
  }
  snapshot(): ParsedGeometry {
    return { items: [...this.items.values()], geometry: this.geometry };
  }
  static restore(snapshot: ParsedGeometry) {
    const spatial = new Spatial();
    if (!(snapshot.geometry instanceof Map) || snapshot.geometry.size !== snapshot.items.length) throw Error("Cache geometri tidak lengkap");
    spatial.geometry = snapshot.geometry;
    for (const item of snapshot.items) {
      if (!spatial.geometry.has(item.dataId)) throw Error("Cache polygon tidak lengkap");
      spatial.register(item);
    }
    spatial.finish();
    return spatial;
  }
  finish() {
    this.tree.load([...this.items.values()]);
  }
  query(query: Query): Reply {
    switch (query.kind) {
      case "fit":
        return {
          kind: "fit",
          bounds: extent(
            [...this.items.values()].filter(
              (item) => !query.zone || item.znoCode === query.zone,
            ),
          ),
        };
      case "code": {
        const text = query.query.trim().toUpperCase(),
          items: Item[] = [];
        if (query.exact)
          return {
            kind: "code",
            items: this.codes.get(text) ?? [],
            exact: true,
          };
        if (text)
          for (const [code, list] of this.codes) {
            if (code.includes(text)) items.push(list[0]);
            if (items.length === 50) break;
          }
        return { kind: "code", items, exact: false };
      }
      case "point": {
        const { lng, lat } = query;
        const eps = 1e-10;
        const items = this.tree
          .search({
            minX: lng - eps,
            minY: lat - eps,
            maxX: lng + eps,
            maxY: lat + eps,
          })
          .filter((item) => covers(this.geometry.get(item.dataId)!, lng, lat))
          .sort((left, right) => left.dataId - right.dataId);
        return { kind: "point", items, lat, lng };
      }
      case "view": {
        const hits = this.tree
          .search(query.bounds)
          .filter((item) => !query.zone || item.znoCode === query.zone);
        const selected =
          query.selected === null ? undefined : this.items.get(query.selected);
        const show = hits.slice(0, 2500);
        if (selected && !show.includes(selected)) {
          if (show.length === 2500) show.pop();
          show.push(selected);
        }
        const known = new Set(query.known);
        const shapes = show.map((item, index) => {
          const parts = this.geometry.get(item.dataId)!;
          let label: Position | undefined;
          if ((query.labels && index < 180) || item === selected) {
            label = this.anchors.get(item.dataId);
            if (!label) {
              const candidates = parts.map((part) =>
                polylabel(unpack(part), 0.000002),
              );
              const best = candidates.sort(
                (left, right) => right.distance - left.distance,
              )[0];
              label = [best[0], best[1]];
              this.anchors.set(item.dataId, label);
            }
          }
          return {
            item,
            label,
            rings: known.has(item.dataId) ? undefined : parts.map(unpack),
          };
        });
        return {
          kind: "view",
          total: hits.length + (selected && !hits.includes(selected) ? 1 : 0),
          ids: show.map((item) => item.dataId),
          shapes,
        };
      }
    }
  }
}
