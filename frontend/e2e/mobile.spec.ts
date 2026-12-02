import { test, expect } from "@playwright/test";
test("mobile panel, settings, zone, address choice and manual pick", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("https://**/*", (route) => route.abort());
  await page.route("https://nominatim.openstreetmap.org/**", (route) =>
    route.fulfill({
      json: [
        {
          lat: "-6.168",
          lon: "106.864",
          display_name: "Jalan Mawar Jakarta",
          address: { road: "Jalan Mawar" },
        },
      ],
    }),
  );
  await page.goto("/");
  await expect(page.getByTestId("metrics")).toContainText("11724 polygon");
  await page.getByRole("button", { name: "Tampilkan panel" }).click();
  await page.getByLabel("Tanpa peta dasar").check();
  await page.getByText("Pengaturan polygon", { exact: true }).click();
  await expect(page.getByLabel("Ketebalan garis")).toHaveValue("5");
  await page.getByLabel("Ketebalan garis").press("ArrowRight");
  await expect(page.getByLabel("Ketebalan garis")).toHaveValue("6");
  await page.getByRole("button", { name: "Reset pengaturan" }).click();
  await expect(page.getByLabel("Ketebalan garis")).toHaveValue("5");
  await page.getByLabel("Zona", { exact: true }).selectOption("HLM");
  await page.getByRole("tab", { name: "Alamat" }).click();
  await page.locator("#search").fill("Jl. Mawar, Jakarta");
  await page.getByRole("button", { name: "Cari", exact: true }).click();
  await page.getByLabel("Kandidat", { exact: false }).selectOption("0");
  await expect(page.locator("footer")).toContainText("STR-CMP00");
  await page.getByRole("button", { name: "Pilih titik di peta" }).click();
  await page.getByRole("button", { name: "Sembunyikan panel" }).click();
  await page.locator("#map").click({ position: { x: 190, y: 280 } });
  await expect(page.locator(".search-pin")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});
