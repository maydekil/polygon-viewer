export type Provider = "Nominatim" | "Photon";
export interface Hit {
  lat: number;
  lng: number;
  name: string;
  address: Record<string, string>;
  precision: string;
  score: number;
}
function normalized(text: string) {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/\brt\.?\s*\d+\s*\/\s*rw\.?\s*\d+/g, " ")
    .replace(/\bjl\.?\s+/g, "jalan ")
    .replace(/\b(?:no|kav)\.?\s*/g, " ")
    .replace(
      /\b(?:kecamatan|kelurahan|kota|daerah khusus ibukota|dki|indonesia)\b/g,
      " ",
    )
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
export function variants(query: string) {
  const clean = query
    .replace(/\bRT\.?\s*\d+\s*\/\s*RW\.?\s*\d+/gi, "")
    .replace(/\bJl\.?\s+/gi, "Jalan ")
    .replace(/\bNo\.?\s*KAV\s*/gi, "")
    .replace(/\b(Prof|Dr)\./gi, "$1")
    .replace(/\b(Kecamatan|Kota|Daerah Khusus Ibukota)\s+/gi, "")
    .replace(/,\s*,/g, ",")
    .replace(/\s+/g, " ")
    .trim();
  const parts = clean
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const street = (parts[0] ?? "").replace(
    /\s+(?:No\.?\s*|Kav\.?\s*)?\d+[\w/-]*$/i,
    "",
  );
  const city =
    parts.find((part) =>
      /Jakarta (Selatan|Pusat|Barat|Timur|Utara)/i.test(part),
    ) ??
    parts.find((part) => /Jakarta/i.test(part)) ??
    parts.slice(-2).join(", ");
  return [
    ...new Set([
      query,
      clean,
      [street, ...parts.slice(1).filter((part) => !/^\d+$/.test(part))].join(
        ", ",
      ),
      [street, city].filter(Boolean).join(", "),
    ]),
  ].filter(Boolean);
}
export function score(query: string, hit: Hit) {
  const parts = query.split(",").map(normalized).filter(Boolean);
  const street = parts[0] ?? "",
    postal = query.match(/\b\d{5}\b/)?.[0];
  const tokens = new Set(
    normalized([hit.name, ...Object.values(hit.address)].join(" ")).split(" "),
  );
  const words = (value: string) => [
    ...new Set(value.split(" ").filter((part) => part && !/^\d+$/.test(part))),
  ];
  const checks: [number, string[], Set<string>][] = [
    [50, words(street), tokens],
    [30, words(parts.slice(1).join(" ")), tokens],
    [
      15,
      street.match(/\b\d+\b/g) ?? [],
      new Set(normalized(hit.address.house_number ?? "").split(" ")),
    ],
    [5, postal ? [postal] : [], tokens],
  ];
  let sum = 0,
    total = 0;
  for (const [weight, terms, bag] of checks)
    if (terms.length) {
      total += weight;
      sum +=
        (weight * terms.filter((term) => bag.has(term)).length) / terms.length;
    }
  return total ? Math.round((100 * sum) / total) : 0;
}
interface NominatimRow {
  lat: string;
  lon: string;
  display_name: string;
  address?: Record<string, string>;
  addresstype: string;
}
interface PhotonRow {
  geometry: { coordinates: number[] };
  properties: Record<string, string>;
}
const cache = new Map<string, Hit[]>();
let nextRequest = 0;
export async function searchAddress(
  query: string,
  provider: Provider,
  signal: AbortSignal,
  request: typeof fetch = fetch,
) {
  for (const variant of variants(query)) {
    const key = provider + "|" + variant.toLowerCase();
    let hits = cache.get(key);
    if (!hits) {
      const now = Date.now(),
        slot = Math.max(now, nextRequest);
      nextRequest = slot + 1200;
      if (slot > now)
        await new Promise((resolve) => setTimeout(resolve, slot - now));
      signal.throwIfAborted();
      const url = new URL(
        provider === "Photon"
          ? "https://photon.komoot.io/api/"
          : "https://nominatim.openstreetmap.org/search",
      );
      url.search = new URLSearchParams(
        provider === "Photon"
          ? { q: variant, limit: "5" }
          : {
              q: variant,
              limit: "5",
              format: "jsonv2",
              countrycodes: "id",
              addressdetails: "1",
              "accept-language": "id",
            },
      ).toString();
      const response = await request(url, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
      });
      if (!response.ok) throw Error(`Geocoding: HTTP ${response.status}`);
      const raw = await response.json();
      hits =
        provider === "Photon"
          ? (raw.features as PhotonRow[])
              .filter(
                (row) => row.properties.countrycode?.toLowerCase() === "id",
              )
              .map(({ geometry, properties }) => ({
                lat: geometry.coordinates[1],
                lng: geometry.coordinates[0],
                name: [
                  properties.name,
                  properties.street,
                  properties.housenumber,
                  properties.district,
                  properties.city,
                  properties.state,
                  properties.postcode,
                ]
                  .filter(Boolean)
                  .join(", "),
                address: {
                  house_number: properties.housenumber,
                  road: properties.street,
                  suburb: properties.district,
                  city: properties.city,
                  state: properties.state,
                  postcode: properties.postcode,
                },
                precision: properties.housenumber
                  ? "Nomor bangunan"
                  : properties.type === "street"
                    ? "Perkiraan jalan"
                    : "Wilayah",
                score: 0,
              }))
          : (raw as NominatimRow[]).map((row) => ({
              lat: Number(row.lat),
              lng: Number(row.lon),
              name: row.display_name,
              address: row.address ?? {},
              precision: row.address?.house_number
                ? "Nomor bangunan"
                : row.addresstype === "road"
                  ? "Perkiraan jalan"
                  : "Wilayah",
              score: 0,
            }));
      hits = hits.filter(
        (hit) =>
          Number.isFinite(hit.lat) &&
          Number.isFinite(hit.lng) &&
          Math.abs(hit.lat) <= 90 &&
          Math.abs(hit.lng) <= 180,
      );
      cache.set(key, hits);
    }
    if (hits.length)
      return hits
        .map((hit) => ({ ...hit, score: score(query, hit) }))
        .sort((left, right) => right.score - left.score);
  }
  return [];
}
