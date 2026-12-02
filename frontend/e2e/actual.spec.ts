import { test, expect } from "@playwright/test";
test("full API, tile denial, Jakarta searches and national focus", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let downloads = 0;
  page.context().on("request", (req) => {
    if (req.url().endsWith("/api/v1/polygons")) downloads++;
  });
  await page.route("https://**/*", (route) => route.fulfill({ status: 403 }));
  await page.goto("/");
  const metrics = page.getByTestId("metrics");
  await expect(metrics).toContainText("11724 polygon");
  await expect(metrics).not.toContainText("· 0 terlihat");
  expect(downloads).toBe(1);
  const center=(await page.locator('#map').getAttribute('data-center'))!.split(',').map(Number);
  expect(center[0]).toBeCloseTo(-6.23,1);
  expect(center[1]).toBeCloseTo(106.84,1);
  await expect(page.locator(".tile-warning")).toBeVisible();
  console.log("Jakarta", await metrics.textContent());
  await page.getByLabel("Tanpa peta dasar").check();
  await page.getByRole("tab", { name: "Koordinat" }).click();
  const input = page.locator("#search");
  await input.fill("-6.168,106.864");
  await input.press("Enter");
  await expect(page.getByRole("status").first()).toContainText(
    /STR-CMP00|106.864/,
  );
  await expect(page.getByLabel("Unit Zone yang cocok")).toContainText("STR-CMP00");
  console.log("PIP", await metrics.textContent());
  await input.fill("-6.175766,106.832613");
  await input.press("Enter");
  await expect(page.getByLabel("Unit Zone yang cocok")).toContainText("HLM-GMB00");
  expect(
    await page.getByLabel("Unit Zone yang cocok").locator("option").count(),
  ).toBeGreaterThan(2);
  await input.fill("0,0");
  await input.press("Enter");
  await expect(page.locator("footer")).toContainText("di luar");
  await page.getByRole("tab", { name: "Unit Zone", exact: true }).click();
  await expect(input).toHaveAccessibleName("Unit Zone");
  for (const code of ["HLM-GMB00", "STR-GMB01", "SBY-KTP00"]) {
    await input.fill(code.toLowerCase());
    await input.press("Enter");
    await expect(page.locator("footer")).toContainText(code);
    await expect(
      page.locator(".leaflet-tooltip").filter({ hasText: code }).first(),
    ).toBeVisible();
  }
  console.log("Code", await metrics.textContent());
  const session = await page.context().newCDPSession(page);
  console.log("Chrome main heap", await session.send("Runtime.getHeapUsage"));
  expect(errors).toEqual([]);
  const map = page.locator("#map");
  await expect.poll(async () => page.evaluate(async () => {
    const snapshot = await (await caches.open("polygon-viewer:full-api:v1")).match("/__polygon-viewer/viewport-v1");
    const camera = JSON.parse(snapshot?.headers.get("X-Camera") ?? "null");
    return camera?.center[1] > 110 && camera.center.join(",") === document.querySelector<HTMLElement>("#map")?.dataset.center;
  })).toBe(true);
  const lastCenter = await map.getAttribute("data-center");
  await page.addInitScript(() => {
    void navigator.locks.request("polygon-viewer:full-api:v1", () => new Promise<void>(resolve => {
      window.addEventListener("resume-index", () => resolve(), { once: true });
    }));
  });
  await page.reload();
  const preview = page.locator("img.polygon-preview");
  await expect(preview).toBeVisible();
  await expect.poll(() => preview.evaluate(async image => {
    const bitmap = image as HTMLImageElement;
    await bitmap.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 96;
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, 0, 0, 96, 96);
    return context.getImageData(0, 0, 96, 96).data.some((value, index) => index % 4 === 3 && value > 0);
  })).toBe(true);
  await expect(map).toHaveAttribute("data-center", lastCenter!);
  await page.evaluate(() => window.dispatchEvent(new Event("resume-index")));
  await expect(page.locator("footer")).toContainText("Dataset siap (cache browser)");
  await expect(preview).toHaveCount(0);
  await expect(map).toHaveAttribute("data-center", lastCenter!);
  await expect(metrics).toContainText("11724 polygon");
  expect(downloads).toBe(1);
  await input.fill("SBY-KTP00");
  await input.press("Enter");
  await expect(page.locator("footer")).toContainText("SBY-KTP00");
  await page.getByRole("button", { name: "Bersihkan pencarian" }).click();
  await expect(input).toHaveValue("");
  await expect(map).toHaveAttribute("data-center", center.join(","));
});
