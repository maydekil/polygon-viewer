import { expect, test } from "@playwright/test";

test("warm refresh displays preview and restores interactive dataset", async ({ page }) => {
  let downloads = 0;
  page.context().on("request", request => { if (request.url().endsWith("/api/v1/polygons")) downloads++; });
  await page.route("https://**/*", route => route.abort());
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      const image = document.querySelector<HTMLImageElement>("img.polygon-preview");
      if (!image) return;
      observer.disconnect();
      void image.decode().then(() => performance.mark("preview-decoded")).catch(() => {});
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto("/");
  const metrics = page.getByTestId("metrics");
  await expect(metrics).toContainText("11724 polygon");
  await expect.poll(() => page.evaluate(async () => !!await caches.match("/__polygon-viewer/viewport-v1"))).toBe(true);
  for (let iteration = 0; iteration < 3; iteration++) {
    await page.reload();
    await page.waitForFunction(() => /11724 polygon · [1-9]/.test(document.querySelector('[data-testid="metrics"]')?.textContent ?? ""));
    console.log(await page.evaluate(() => ({ previewMs: Math.round(performance.getEntriesByName("preview-decoded")[0]?.startTime ?? -1), interactiveMs: Math.round(performance.now()) })));
    await expect(page.locator("footer")).toContainText("Dataset siap (cache browser)");
  }
  expect(downloads).toBe(1);
  await page.getByRole("tab", { name: "Koordinat" }).click();
  await page.locator("#search").fill("-6.168,106.864");
  await page.locator("#search").press("Enter");
  await expect(page.getByLabel("Unit Zone yang cocok")).toContainText("STR-CMP00");
});