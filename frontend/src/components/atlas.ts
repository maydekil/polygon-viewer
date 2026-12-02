import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { readPreview, writePreview } from "../services/mapPreview";
import type {
  Bounds,
  Command,
  Item,
  Message,
  Position,
  Query,
} from "../types/map";

export const initial = {
  loading: true,
  preview: false,
  status: "Menyiapkan peta",
  bytes: 0,
  zones: [] as string[],
  count: 0,
  visible: 0,
  omitted: 0,
  loadMs: 0,
  renderMs: 0,
  searchMs: 0,
  suggestions: [] as Item[],
  matches: [] as Item[],
  tileError: "",
  selected: "",
  selectedId: null as number | null,
  zone: "",
  point: "",
};
export type State = typeof initial;
export const defaults = {
  weight: 5,
  opacity: 100,
  fillOpacity: 22,
  fill: true,
  labels: true,
  font: 16,
};
export const layers = [
  "OpenStreetMap",
  "CARTO Street",
  "Esri Satellite",
  "Tanpa peta dasar",
] as const;
const jakarta: L.LatLngBoundsExpression = [
  [-6.38, 106.68],
  [-6.08, 107],
];
const pair = ([lng, lat]: Position): L.LatLngTuple => [lat, lng];
const bounds = (box: Bounds): L.LatLngBoundsExpression => [
  [box.minY, box.minX],
  [box.maxY, box.maxX],
];
function node(text: string) {
  const element = document.createElement("span");
  element.textContent = text;
  return element;
}
const pin = L.divIcon({
  className: "search-pin",
  iconSize: [48, 60],
  iconAnchor: [24, 57],
  html: '<svg viewBox="0 0 48 60" width="48" height="60" aria-hidden="true"><path fill="#bc393e" stroke="white" stroke-width="3" d="M24 57Q3 34 3 23a21 21 0 1 1 42 0Q45 34 24 57Z"/><circle cx="24" cy="23" r="9" fill="white"/></svg>',
});

export class Atlas {
  map: L.Map;
  state: State = { ...initial };
  style = { ...defaults };
  private active?: Worker;
  private pending?: Worker;
  private generation = 0;
  private activeId = 0;
  private sequence = 0;
  private latest = new Map<string, number>();
  private timer = 0;
  private revision = 0;
  private version: string | null = null;
  private preview?: L.ImageOverlay;
  private previewUrl = "";
  private tile?: L.TileLayer;
  private marker?: L.Marker;
  private selected: Item | null = null;
  private polygons = new Map<number, L.Polygon>();
  private resize: ResizeObserver;
  private disposed = false;
  picking = false;
  constructor(
    private host: HTMLElement,
    private notify: (state: State) => void,
  ) {
    this.map = L.map(host, {
      preferCanvas: true,
      zoomSnap: 0.25,
      zoomControl: false,
    });
    this.focusJakarta();
    L.control.zoom({ position: "topright" }).addTo(this.map);
    L.control.scale({ imperial: false }).addTo(this.map);
    this.basemap(layers[0]);
    this.map.on("moveend zoomend", this.queue);
    this.map.on("click", (event: L.LeafletMouseEvent) => {
      if (this.picking) {
        this.picking = false;
        this.point(event.latlng.lat, event.latlng.lng);
      }
    });
    this.resize = new ResizeObserver(() => {
      this.map.invalidateSize();
      this.queue();
    });
    this.resize.observe(host);
  }
  patch(change: Partial<State>) {
    if (!this.disposed) {
      this.state = { ...this.state, ...change };
      this.notify(this.state);
    }
  }
  basemap(name: string) {
    this.tile?.remove();
    this.patch({ tileError: "" });
    if (name === layers[3]) return;
    const [url, attribution] =
      name === layers[0]
        ? [
            "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
          ]
        : name === layers[1]
          ? [
              "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png",
              "&copy; OpenStreetMap contributors &copy; CARTO",
            ]
          : [
              "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
              "Tiles &copy; Esri and imagery providers",
            ];
    this.tile = L.tileLayer(url, { attribution, maxZoom: 19 })
      .on("tileerror", () => {
        if (!this.state.tileError)
          this.patch({
            tileError: "Peta dasar tidak tersedia. Polygon tetap aktif.",
          });
      })
      .addTo(this.map);
  }
  load(force = false) {
    this.pending?.terminate();
    const generation = ++this.generation;
    const worker = new Worker(
      new URL("../workers/dataset.ts", import.meta.url),
      { type: "module" },
    );
    this.pending = worker;
    if (force) this.dropPreview();
    else if (!this.active) {
      let moved = false;
      const onMove = () => { moved = true; };
      this.map.once("movestart", onMove);
      void readPreview().then(snapshot => {
        this.map.off("movestart", onMove);
        if (!snapshot || moved || this.disposed || this.pending !== worker) return;
        this.map.setView(snapshot.camera.center, snapshot.camera.zoom, { animate: false });
        this.previewUrl = URL.createObjectURL(snapshot.blob);
        this.preview = L.imageOverlay(this.previewUrl, snapshot.camera.bounds, { className: "polygon-preview" }).addTo(this.map);
        this.patch({ preview: true });
      });
    }
    this.patch({
      loading: true,
      bytes: 0,
      status: force ? "Memuat dari API" : "Memuat dataset",
    });
    const failed = (message: string) => {
      if (this.pending === worker) {
        worker.terminate();
        this.pending = undefined;
        this.dropPreview();
        this.patch({ loading: false, status: "Gagal: " + message });
      }
    };
    worker.onerror = (event) => failed(event.message);
    worker.onmessage = ({ data }: MessageEvent<Message>) => {
      if (data.generation !== generation) return;
      if (data.kind === "error") {
        if (worker === this.pending) failed(data.message);
        else this.patch({ status: data.message });
        return;
      }
      if (data.kind === "progress") {
        if (worker === this.pending) this.patch({ bytes: data.bytes });
        return;
      }
      if (data.kind === "ready") {
        if (worker !== this.pending) return;
        this.active?.terminate();
        this.active = worker;
        this.pending = undefined;
        this.activeId = generation;
        this.version = data.version;
        if (data.source !== "cache") this.dropPreview();
        this.clear();
        this.removeShapes();
        this.patch({
          zones: data.zones,
          count: data.count,
          loadMs: data.elapsed,
          zone: "",
          status: data.source === "cache" ? "Dataset siap (cache browser)" : data.source === "uncached" ? "Dataset siap (cache tidak tersedia)" : "Dataset siap (API)",
          loading: false,
        });
        this.queue();
        return;
      }
      if (
        worker !== this.active ||
        this.latest.get(data.kind) !== data.requestId
      )
        return;
      switch (data.kind) {
        case "fit":
          if (data.bounds)
            this.map.fitBounds(bounds(data.bounds), { padding: [24, 24] });
          break;
        case "point":
          this.marker?.remove();
          this.marker = L.marker([data.lat, data.lng], {
            icon: pin,
            zIndexOffset: 1000,
          })
            .addTo(this.map)
            .bindPopup(
              node(
                `${data.lat}, ${data.lng} | ${data.items.map((item) => item.code).join(", ") || "Di luar area"}`,
              ),
            );
          this.patch({
            point: `${data.lat}, ${data.lng}`,
            searchMs: data.elapsed,
            matches: data.items,
          });
          if (data.items.length) this.focus(data.items[0]);
          else {
            this.selected = null;
            this.patch({
              selected: "",
              selectedId: null,
              status: "Koordinat di luar seluruh polygon",
            });
            this.map.setView([data.lat, data.lng], 16);
            this.queue();
          }
          break;
        case "code":
          this.patch({ searchMs: data.elapsed });
          if (!data.exact) this.patch({ suggestions: data.items });
          else if (data.items.length === 1) {
            this.patch({ matches: [] });
            this.focus(data.items[0]);
          } else
            this.patch({
              matches: data.items,
              status: data.items.length
                ? "Pilih polygon yang cocok"
                : "Kode tidak ditemukan",
            });
          break;
        case "view": {
          const start = performance.now();
          const wanted = new Set(data.ids);
          for (const [id, layer] of this.polygons)
            if (!wanted.has(id)) {
              layer.remove();
              this.polygons.delete(id);
            }
          for (const { item, rings, label } of data.shapes) {
            let layer = this.polygons.get(item.dataId);
            if (!layer && rings) {
              const color = `hsl(${Math.round(item.dataId * 137.508) % 360},65%,36%)`;
              layer = L.polygon(
                rings.map((part) => part.map((ring) => ring.map(pair))),
                {
                  color,
                  ...this.options(),
                  smoothFactor: this.map.getZoom() < 13 ? 3 : 1,
                },
              ).addTo(this.map);
              layer.bindPopup(
                node(
                  `${item.code} | Zona ${item.znoCode} | ID ${item.dataId} | Tipe ${item.type} | Level ${item.level}`,
                ),
              );
              this.polygons.set(item.dataId, layer);
            }
            if (layer) {
              if (label) {
                if (!layer.getTooltip()) {
                  const anchor = L.latLng(...pair(label));
                  layer.bindTooltip(node(item.code), {
                    permanent: true,
                    direction: "center",
                    className: "polygon-label",
                    opacity: 1,
                  });
                  layer.on("tooltipopen", () =>
                    layer?.getTooltip()?.setLatLng(anchor),
                  );
                }
                layer.getTooltip()?.setLatLng(pair(label));
              } else if (layer.getTooltip()) {
                layer.unbindTooltip();
                layer.off("tooltipopen");
              }
            }
          }
          this.patch({
            visible: this.polygons.size,
            omitted: Math.max(0, data.total - this.polygons.size),
            renderMs: performance.now() - start,
          });
          const revision = this.revision;
          requestAnimationFrame(() => {
            if (this.disposed || revision !== this.revision) return;
            this.dropPreview();
            const canvas = this.host.querySelector<HTMLCanvasElement>(".leaflet-overlay-pane canvas");
            if (!canvas || !this.version) return;
            const rect = canvas.getBoundingClientRect();
            const host = this.host.getBoundingClientRect();
            const corner = (x: number, y: number): [number, number] => {
              const { lat, lng } = this.map.containerPointToLatLng([x - host.left, y - host.top]);
              return [lat, lng];
            };
            const { lat, lng } = this.map.getCenter();
            void writePreview(canvas, { center: [lat, lng], zoom: this.map.getZoom(),
              bounds: [corner(rect.left, rect.bottom), corner(rect.right, rect.top)] },
              this.version, () => !this.disposed && revision === this.revision);
          });
          break;
        }
      }
    };
    worker.postMessage({ kind: "load", generation, force } satisfies Command);
  }
  cancel() {
    this.dropPreview();
    this.pending?.terminate();
    this.pending = undefined;
    this.patch({ loading: false, status: "Pemuatan dibatalkan" });
  }
  ask(query: Query) {
    if (!this.active) return;
    const requestId = ++this.sequence;
    this.latest.set(query.kind, requestId);
    this.active.postMessage({
      ...query,
      generation: this.activeId,
      requestId,
    } satisfies Command);
  }
  queue = () => {
    this.revision++;
    const center = this.map.getCenter();
    this.host.dataset.center = `${center.lat},${center.lng}`;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      const box = this.map.getBounds().pad(0.1);
      this.ask({
        kind: "view",
        bounds: {
          minX: box.getWest(),
          minY: box.getSouth(),
          maxX: box.getEast(),
          maxY: box.getNorth(),
        },
        selected: this.selected?.dataId ?? null,
        zone: this.state.zone,
        labels: this.style.labels && this.map.getZoom() >= 15,
        known: [...this.polygons.keys()],
      });
    }, 75);
  };
  focus(item: Item) {
    this.selected = item;
    this.patch({
      selected: item.code,
      selectedId: item.dataId,
      zone:
        this.state.zone && this.state.zone !== item.znoCode
          ? ""
          : this.state.zone,
      status: `Fokus: ${item.code} | Zona ${item.znoCode}`,
    });
    this.map
      .stop()
      .flyToBounds(bounds(item), {
        padding: [12, 12],
        maxZoom: 19,
        duration: 0.7,
      });
    this.queue();
  }
  point(lat: number, lng: number) {
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    ) {
      this.patch({ status: "Koordinat tidak valid" });
      return;
    }
    this.ask({ kind: "point", lat, lng });
  }
  zone(value: string) {
    this.selected = null;
    this.patch({ zone: value, selected: "", selectedId: null });
    this.ask({ kind: "fit", zone: value });
    this.queue();
  }
  focusJakarta() {
    this.latest.delete("fit");
    this.map.stop().fitBounds(jakarta, { padding: [24, 24], animate: false });
  }
  clear() {
    this.selected = null;
    this.picking = false;
    this.marker?.remove();
    this.latest.delete("point");
    this.latest.delete("code");
    this.patch({
      selected: "",
      selectedId: null,
      matches: [],
      suggestions: [],
      point: "",
      status: "Pilihan dibersihkan",
    });
    this.queue();
  }
  private options() {
    return {
      weight: this.style.weight,
      opacity: this.style.opacity / 100,
      fillOpacity: this.style.fill ? this.style.fillOpacity / 100 : 0,
    };
  }
  settings(style: typeof defaults) {
    this.style = style;
    this.host.style.setProperty("--label-size", `${style.font}px`);
    for (const layer of this.polygons.values()) layer.setStyle(this.options());
    this.queue();
  }
  private removeShapes() {
    for (const layer of this.polygons.values()) layer.remove();
    this.polygons.clear();
  }
  private dropPreview() {
    if (!this.preview) return;
    this.preview.remove();
    this.preview = undefined;
    URL.revokeObjectURL(this.previewUrl);
    this.patch({ preview: false });
  }
  dispose() {
    this.disposed = true;
    this.dropPreview();
    this.active?.terminate();
    this.pending?.terminate();
    this.resize.disconnect();
    clearTimeout(this.timer);
    this.map.remove();
  }
}
