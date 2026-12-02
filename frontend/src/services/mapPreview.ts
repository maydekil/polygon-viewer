import { cacheName, polygonUrl, versionHeader } from "./polygonCache";

const previewUrl = "/__polygon-viewer/viewport-v1";
type Pair = [number, number];
export type Camera = { center: Pair; zoom: number; bounds: [Pair, Pair] };

export async function readPreview() {
  try {
    const cache = await caches.open(cacheName);
    const [api, preview] = await Promise.all([cache.match(polygonUrl), cache.match(previewUrl)]);
    const expiry = api?.headers.get("X-Polygon-Expires-At");
    if (!api || !preview || !(Date.now() < Number(expiry)) ||
      preview.headers.get(versionHeader) !== (api.headers.get(versionHeader) ?? expiry)) return;
    const camera: Camera = JSON.parse(preview.headers.get("X-Camera") ?? "null");
    const pair = (point: Pair) => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite);
    if (!camera || !pair(camera.center) || !Number.isFinite(camera.zoom) ||
      !Array.isArray(camera.bounds) || camera.bounds.length !== 2 || !camera.bounds.every(pair)) return;
    return { camera, blob: await preview.blob() };
  } catch { return; }
}

export async function writePreview(canvas: HTMLCanvasElement, camera: Camera, version: string, current: () => boolean) {
  try {
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
    if (!blob) return;
    const cache = await caches.open(cacheName);
    if (current()) await cache.put(previewUrl, new Response(blob, {headers: {
      "Content-Type": "image/png", "X-Camera": JSON.stringify(camera), [versionHeader]: version,
    }}));
  } catch { /* Optional preview; live rendering remains available. */ }
}