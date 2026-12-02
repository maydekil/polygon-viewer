import { test, expect, vi } from "vitest";
import { variants, searchAddress } from "./address";

test("normalization, original weighted ranking, cache and provider errors", async () => {
  const query = "Jl. Mawar 5 RT 1/RW 2, Jakarta, 12345",
    signal = new AbortController().signal;
  expect(variants(query)).toContain("Jalan Mawar, Jakarta");
  const request = vi.fn(async () =>
    Response.json([
      { lat: "1", lon: "2", display_name: "Jakarta" },
      {
        lat: "1",
        lon: "3",
        display_name: "Jalan Mawar Jakarta 12345",
        address: { house_number: "5" },
      },
    ]),
  );
  const hits = await searchAddress(query, "Nominatim", signal, request);
  expect(hits[0].score).toBe(100);
  expect(hits[1].score).toBeLessThan(100);
  await searchAddress(query, "Nominatim", signal, request);
  expect(request).toHaveBeenCalledTimes(1);
  expect(
    await searchAddress("Kosong", "Photon", signal, async () =>
      Response.json({ features: [] }),
    ),
  ).toEqual([]);
  await expect(
    searchAddress(
      "Error",
      "Photon",
      signal,
      async () => new Response(null, { status: 403 }),
    ),
  ).rejects.toThrow("403");
});
