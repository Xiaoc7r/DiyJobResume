import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("optional fonts load on demand and survive reload and SVG export", async ({
  page,
}) => {
  const optionalFontRequests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (
      /(?:lxgwwenkai|lxgw-wenkai-tc|ma-shan-zheng|zcool-|source-sans-3|source-serif-4|ibm-plex-mono|\/inter-).*\.woff2$/.test(
        path,
      )
    )
      optionalFontRequests.push(path);
  });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const picker = page.getByRole("combobox", { name: "简历字体", exact: true });
  await expect(picker.locator("option")).toHaveText([
    "思源黑体",
    "思源宋体",
    "方正楷体",
    "霞鹜文楷",
    "仿宋_GB2312",
    "苹果方正",
    "Nunito",
    "Inter",
    "Source Serif 4",
    "微软雅黑",
    "钉钉进步体",
    "阿里巴巴普惠体",
    "仓耳舒圆体",
  ]);
  expect(optionalFontRequests).toEqual([]);

  await page.getByRole("button", { name: "使用白板模板", exact: true }).click();
  await page.locator("[data-simple]").first().fill("楷体简历");
  await picker.selectOption("yahei");
  await expect(picker).toHaveAttribute("title", /本机已安装/);
  await expect(
    page.locator(".paper-workspace .resume-paper").first(),
  ).toHaveCSS("font-family", /Microsoft YaHei.*Noto Sans SC/);
  expect(optionalFontRequests).toEqual([]);
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  await expect(picker).toHaveValue("yahei");
  await picker.selectOption("wenkaiSC");
  const loaded = () =>
    page.evaluate(() =>
      Array.from(document.fonts).some(
        (face) =>
          face.family.replaceAll('"', "") === "LXGW WenKai" &&
          face.status === "loaded",
      ),
    );
  await expect.poll(loaded).toBe(true);
  expect(
    optionalFontRequests.some((path) => path.includes("lxgwwenkai-")),
  ).toBe(true);
  expect(
    optionalFontRequests.every((path) => path.includes("lxgwwenkai-")),
  ).toBe(true);
  await expect(page.locator(".save-state")).toHaveText("已保存到本机");
  await page.reload();
  await expect(picker).toHaveValue("wenkaiSC");
  await expect.poll(loaded).toBe(true);
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: /本页 SVG/ }).click();
  const download = await downloadEvent;
  const svg = await readFile((await download.path())!, "utf8");
  expect(svg).toContain("LXGW WenKai");
  expect(svg).toMatch(/data:[^,;]+;base64,/);
});
