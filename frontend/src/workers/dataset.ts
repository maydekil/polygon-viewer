import { Spatial } from "../features/spatial";
import { loadPolygons } from "../services/polygonCache";
import type { Command, Message } from "../types/map";
let spatial = new Spatial();
const send = (message: Message) => self.postMessage(message);
self.onmessage = async ({ data }: MessageEvent<Command>) => {
  const { generation } = data;
  const start = performance.now();
  try {
    if (data.kind === "load") {
      const {dataset, source} = await loadPolygons(data.force, async (blob) => {
      const candidate = new Spatial();
      const raw = JSON.parse(new TextDecoder("utf-8", {fatal: true}).decode(await blob.arrayBuffer()));
      if (!raw || Array.isArray(raw) || typeof raw !== "object")
        throw Error("Objek kelompok polygon diperlukan");
      for (const [group, rows] of Object.entries(raw)) {
        if (!Array.isArray(rows)) throw Error("Kelompok harus berupa array");
        for (let index = 0; index < rows.length; index++) {
          try {
            candidate.add(rows[index], group);
          } catch (error) {
            throw Error(
              `${group}[${index}]: ${error instanceof Error ? error.message : "invalid"}`,
            );
          }
          rows[index] = null;
        }
      }
      candidate.finish();
      return candidate;
      }, bytes => send({kind: "progress", bytes, generation}));
      spatial = dataset;
      send({
        kind: "ready",
        source,
        generation,
        count: spatial.items.size,
        zones: [...spatial.zones].sort(),
        elapsed: performance.now() - start,
      });
    } else {
      const reply = spatial.query(data);
      send({
        ...reply,
        requestId: data.requestId,
        generation,
        elapsed: performance.now() - start,
      });
    }
  } catch (error) {
    send({
      kind: "error",
      generation,
      message: error instanceof Error ? error.message : "Gagal memproses data",
    });
  }
};
