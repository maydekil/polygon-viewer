import { expect, test } from "@playwright/test";

test("daily snapshot is reused, then replaced once for two concurrent tabs", async ({page, context}) => {
  let requests = 0;
  await context.route("https://**/*", route => route.abort());
  await context.route("**/api/v1/polygons", route => {
    requests++;
    const row = {dataId: 1, code: `DAY-${requests}`, type: 3, level: 7, state: 1, znoCode: "API", effectTm: "2024-08-12", isChange: 1, wkt: "POLYGON((106 -6,107 -6,107 -7,106 -6))"};
    return route.fulfill({ json: {"3_7": [row]} });
  });
  await page.goto("/");
  await expect(page.locator("footer")).toContainText("Dataset siap (API)");
  await page.reload();
  await expect(page.locator("footer")).toContainText("Dataset siap (cache browser)");
  expect(requests).toBe(1);
  await page.evaluate(async () => {
    const cache = await caches.open("polygon-viewer:full-api:v1");
    const url = "/api/v1/polygons";
    const previous = (await cache.match(url))!;
    const expires = new Date(Number(previous.headers.get("X-Polygon-Expires-At")));
    if (expires.getHours() !== 0 || expires.getMinutes() !== 0 || expires.getSeconds() !== 1) throw Error("unexpected local expiry");
    await cache.put(url, new Response(previous.body, {headers: {"X-Polygon-Expires-At": String(Date.now() - 1)}}));
  });
  const second = await context.newPage();
  await Promise.all([page.reload(), second.goto("/")]);
  for (const tab of [page, second]) {
    await expect(tab.locator("footer")).toContainText("Dataset siap");
    await tab.getByLabel("Unit Zone", { exact: true }).fill("DAY-2");
    await tab.getByRole("button", {name: "Cari", exact: true}).click();
    await expect(tab.locator("footer")).toContainText("Fokus: DAY-2");
  }
  expect(requests).toBe(2);
  await page.reload();
  await expect(page.locator("footer")).toContainText("Dataset siap (cache browser)");
  expect(requests).toBe(2);
});

test("cancel a pending API load and retry manually", async ({ page }) => {
  let release!: () => void;
  const hold = new Promise<void>((resolve) => { release = resolve; });
  let requests = 0;
  await page.context().route("**/api/v1/polygons", async (route) => {
    if (++requests === 1) await hold;
    await route.fulfill({ json: {} }).catch(() => {});
  });
  await page.route("https://**/*", (route) => route.abort());
  await page.goto("/");
  await expect.poll(() => requests).toBe(1);
  const overlay = page.locator(".canvas .map-loading");
  await expect(overlay).toBeVisible();
  await expect(page.locator("#map")).toHaveAttribute("aria-busy", "true");
  await page.getByRole("button", { name: "Batalkan pemuatan" }).click();
  await expect(page.locator("footer")).toContainText("dibatalkan");
  await expect(overlay).toHaveCount(0);
  release();
  await page.getByRole("button", { name: "Muat ulang API" }).click();
  await expect(page.locator("footer")).toContainText("Dataset siap");
  await expect(overlay).toHaveCount(0);
  await expect(page.locator("#map")).toHaveAttribute("aria-busy", "false");
  expect(requests).toBe(2);
});

test("API is the only dataset source and failed reload preserves the map", async ({ page }) => {
  const item = { dataId: 1, code: "API-01", type: 3, level: 7, state: 1, znoCode: "API", effectTm: "2024-08-12", isChange: 1, wkt: "POLYGON((106 -6,107 -6,107 -7,106 -6))" };
  let requests = 0;
  await page.context().route("**/api/v1/polygons", (route) => {
    switch (++requests) {
      case 1: return route.fulfill({status: 503});
      case 3: return route.fulfill({contentType: "application/json", body: '{"3_7":['});
      default: return route.fulfill({json: {"3_7": [item]}});
    }
  });
  await page.route("https://**/*", (route) => route.abort());
  await page.goto("/");
  const footer = page.locator("footer");
  const reload = page.getByRole("button", {name: "Muat ulang API"});
  await expect(footer).toContainText("503");
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await expect(page.getByRole("button", {name: /Import JSON|Pulihkan cache|Hapus cache/})).toHaveCount(0);
  await reload.click();
  await expect(footer).toContainText("1 polygon");
  await reload.click();
  await expect(footer).toContainText("Gagal");
  await expect(page.locator(".map-loading")).toHaveCount(0);
  await page.getByLabel("Unit Zone", { exact: true }).fill(item.code);
  await page.getByRole("button", {name: "Cari", exact: true}).click();
  await expect(footer).toContainText("Fokus: API-01");
});