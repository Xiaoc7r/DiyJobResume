import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("optional fonts load on demand and survive reload and SVG export", async ({
  page,
}) => {
  const optionalFontRequests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (
      /(?:(?:lxgwwenkai|lxgw-wenkai-tc|ma-shan-zheng|zcool-|source-sans-3|source-serif-4|ibm-plex-mono|\/inter-|chill-(?:duan|g)|lxgw-marker-gothic|zhuque|\/[LS][1-5]_).*\.woff2|\/DouyinSansBold-.*\.ttf)$/i.test(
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
    "霞鹜文楷 GB",
    "霞鹜文楷",
    "朱雀仿宋",
    "寒蝉端黑体",
    "Nunito",
    "Inter",
    "Source Serif 4",
    "寒蝉高黑体",
    "抖音美好体",
    "霞鹜漫黑",
    "975 圆体",
  ]);
  expect(optionalFontRequests).toEqual([]);

  await page.getByRole("button", { name: "使用白板模板", exact: true }).click();
  await page.locator("[data-simple]").first().fill("楷体简历");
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

test("all thirteen font choices render the advertised web face without installed fonts", async ({
  page,
}) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  await cdp.send("CSS.setLocalFontsEnabled", { enabled: false });
  await page.goto("/");
  await page.getByRole("button", { name: "使用白板模板", exact: true }).click();
  const editor = page.locator("[data-simple]").first();
  const picker = page.getByRole("combobox", { name: "简历字体", exact: true });
  const { root } = await cdp.send("DOM.getDocument");
  const expected = [
    ["sans", /Noto Sans SC/],
    ["serif", /Noto Serif SC/],
    ["founderKai", /LXGW WenKai GB|霞鹜文楷/],
    ["wenkaiSC", /LXGW WenKai(?! GB)/],
    ["fangsong", /Zhuque/],
    ["pingfang", /Chill.*Duan|寒蝉端黑/],
    ["nunito", /Nunito/],
    ["inter", /\bInter\b/],
    ["sourceSerif", /Source Serif/],
    ["yahei", /Chill G Sans|ChillGSans|寒蝉高黑/],
    ["dingtalk", /Douyin\s?Sans|抖音/],
    ["puhuiti", /LXGW Marker Gothic/],
    ["shuyuan", /975Maru|975.*圆/],
  ] as const;
  for (const [id, family] of expected) {
    await editor.fill(
      ["nunito", "inter", "sourceSerif"].includes(id) ? "Resume" : "简历排版",
    );
    await picker.selectOption(id);
    await expect
      .poll(
        async () => {
          const { nodeId } = await cdp.send("DOM.querySelector", {
            nodeId: root.nodeId,
            selector: ".paper-workspace .resume-paper .ink",
          });
          if (!nodeId) return "";
          const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", {
            nodeId,
          });
          return fonts
            .filter((font) => font.isCustomFont && font.glyphCount >= 2)
            .map((font) => font.familyName)
            .join(", ");
        },
        { message: `Actual rendered font for ${id}` },
      )
      .toMatch(family);
  }
});
