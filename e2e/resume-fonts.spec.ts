import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("optional fonts load on demand and survive reload and SVG export", async ({
  page,
}) => {
  const optionalFontRequests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (
      /(?:lxgw-wenkai-tc|ma-shan-zheng|zcool-|source-sans-3|source-serif-4|ibm-plex-mono|\/inter-).*\.woff2$/.test(
        path,
      )
    )
      optionalFontRequests.push(path);
  });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const picker = page.getByRole("combobox", { name: "简历字体", exact: true });
  await expect(picker.locator("option")).toHaveCount(11);
  expect(optionalFontRequests).toEqual([]);

  await page.getByRole("button", { name: "使用白板模板", exact: true }).click();
  await page.locator("[data-simple]").first().fill("楷体简历 Test");
  await picker.selectOption("wenkai");
  const loaded = () =>
    page.evaluate(() =>
      Array.from(document.fonts).some(
        (face) =>
          face.family.includes("LXGW WenKai TC") && face.status === "loaded",
      ),
    );
  await expect.poll(loaded).toBe(true);
  expect(
    optionalFontRequests.some((path) => path.includes("lxgw-wenkai-tc")),
  ).toBe(true);
  expect(
    optionalFontRequests.every((path) => path.includes("lxgw-wenkai-tc")),
  ).toBe(true);
  await expect(page.locator(".save-state")).toHaveText("已保存到本机");
  await page.reload();
  await expect(picker).toHaveValue("wenkai");
  await expect.poll(loaded).toBe(true);
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: /本页 SVG/ }).click();
  const download = await downloadEvent;
  const svg = await readFile((await download.path())!, "utf8");
  expect(svg).toContain("LXGW WenKai TC");
  expect(svg).toMatch(/data:[^,;]+;base64,/);
});
