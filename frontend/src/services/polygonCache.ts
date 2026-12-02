export const polygonUrl = "/api/v1/polygons";
export const cacheName = "polygon-viewer:full-api:v1";
export const versionHeader = "X-Polygon-Version";
const expiryHeader = "X-Polygon-Expires-At";

export function nextExpiry(now: Date): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1).getTime();
}

export async function loadPolygons<T>(force: boolean, index: (blob: Blob) => Promise<T>, progress: (bytes: number) => void, restore: (version: string) => Promise<T | undefined>) {
  async function load() {
    let cache: Cache | undefined;
    try { cache = await caches.open(cacheName); } catch { /* Storage may be disabled. */ }
    if (cache && !force) {
      try {
        const hit = await cache.match(polygonUrl);
        if (hit && Date.now() < Number(hit.headers.get(expiryHeader))) {
          const version = hit.headers.get(versionHeader) ?? hit.headers.get(expiryHeader)!;
          const parsed = await restore(version).catch(() => undefined);
          return { dataset: parsed ?? await index(await hit.blob()), restored: parsed !== undefined, source: "cache" as const, version };
        }
      } catch { /* Re-fetch if the stored snapshot cannot be read or indexed. */ }
    }
    const expiresAt = nextExpiry(new Date());
    const response = await fetch(polygonUrl, {cache: "no-store"});
    if (!response.ok || !response.body) throw Error(`API: HTTP ${response.status}`);
    let bytes = 0, last = 0;
    const stream = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        controller.enqueue(chunk);
        bytes += chunk.length;
        if (performance.now() - last > 150) { progress(bytes); last = performance.now(); }
      },
    }));
    const blob = await new Response(stream).blob();
    const dataset = await index(blob);
    if (cache) {
      try {
        const version = crypto.randomUUID();
        await cache.put(polygonUrl, new Response(blob, {headers: {
          "Content-Type": "application/json", [expiryHeader]: String(expiresAt), [versionHeader]: version,
        }}));
        return {dataset, source: "api" as const, version};
      } catch { /* A quota failure must not discard a valid download. */ }
    }
    return {dataset, source: "uncached" as const, version: null};
  }
  return navigator.locks ? navigator.locks.request(cacheName, load) : load();
}