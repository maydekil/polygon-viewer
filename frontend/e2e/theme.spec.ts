import { expect, test } from "@playwright/test";

for (const width of [1280, 390]) {
  test(`V18 palette and type at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.context().route("**/api/v1/polygons", route => route.fulfill({ json: {} }));
    await page.route("https://**/*", route => route.abort());
    await page.goto("/");
    if (width === 390) await page.getByRole("button", { name: "Tampilkan panel" }).click();
    await expect(page.locator("header")).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(page.getByRole("heading", {level: 1})).toHaveCSS("font-family", /system-ui/);
    await expect(page.getByRole("heading", {level: 1})).toHaveCSS("font-size", width === 390 ? "16px" : "18px");
    await expect(page.getByRole("tab", {selected: true})).toHaveCSS("color", "rgb(36, 89, 196)");
    await expect(page.getByRole("button", {name: "Cari", exact: true})).toHaveCSS("background-color", "rgb(36, 89, 196)");
    await expect(page.locator("footer")).toContainText("Dataset siap");
  });
}