import { readFile } from "node:fs/promises";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { resumeFonts, type ResumeFont } from "../src/fontCatalog";

async function chooseFont(page: Page, picker: Locator, font: ResumeFont) {
  await picker.click();
  await page
    .getByRole("option", { name: resumeFonts[font].label, exact: true })
    .click();
}

test("optional fonts load on demand and survive reload and SVG export", async ({
  page,
}) => {
  const optionalFontRequests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (
      /(?:lxgwwenkai|lxgw-wenkai-tc|ma-shan-zheng|zcool-|source-sans-3|source-serif-4|ibm-plex-mono|\/inter-|chill-(?:duan|g)|douyin-|lxgw-marker-gothic|zhuque|\/[LS][1-5]_).*\.woff2$/i.test(
        path,
      )
    )
      optionalFontRequests.push(path);
  });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const picker = page.getByRole("combobox", { name: "简历字体", exact: true });
  await picker.click();
  await expect(page.getByRole("option")).toHaveText([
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
  await picker.press("Escape");
  expect(optionalFontRequests).toEqual([]);

  await page.getByRole("button", { name: "使用白板模板", exact: true }).click();
  await expect(
    page.locator(".paper-workspace .resume-paper.template-blank").first(),
  ).toBeVisible();
  await page.locator("[data-simple]").first().fill("楷体简历");
  await chooseFont(page, picker, "wenkaiSC");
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
  await chooseFont(page, picker, "pingfang");
  await expect(picker).toHaveText(resumeFonts.pingfang.label);
  await expect(page.locator(".save-state")).toHaveText("已保存到本机");
  await page.reload();
  await expect(picker).toHaveText(resumeFonts.pingfang.label);
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.fonts].some(
          (face) =>
            face.family.replaceAll('"', "") === "Chill Text Sans" &&
            face.status === "loaded",
        ),
      ),
    )
    .toBe(true);
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: /本页 SVG/ }).click();
  const download = await downloadEvent;
  const svg = await readFile((await download.path())!, "utf8");
  expect(svg).toContain("楷体简历");
  expect(svg).toContain("Chill Text Sans");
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
  await expect(
    page.locator(".paper-workspace .resume-paper.template-blank").first(),
  ).toBeVisible();
  const editor = page.locator("[data-simple]").first();
  const picker = page.getByRole("combobox", { name: "简历字体", exact: true });
  const { root } = await cdp.send("DOM.getDocument");
  const expected = [
    ["sans", /Noto Sans SC/],
    ["serif", /Noto Serif SC/],
    ["founderKai", /LXGW WenKai GB|霞鹜文楷/],
    ["wenkaiSC", /LXGW WenKai(?! GB)/],
    ["fangsong", /Zhuque/],
    ["pingfang", /Chill.*Text|寒蝉端黑/],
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
    await chooseFont(page, picker, id);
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

test("font changes keep the paper and export consistent during a slow or failed load", async ({
  page,
}) => {
  await page.goto("/");
  const picker = page.getByRole("combobox", { name: "简历字体", exact: true });
  const paper = page.locator(".paper-workspace .resume-paper").first();
  const exportPdf = page.getByRole("button", { name: "导出 PDF", exact: true });
  let release!: () => void;
  const hold = new Promise<void>((resolve) => (release = resolve));
  await page.route(/chill-duan-.*\.woff2$/, async (route) => {
    await hold;
    await route.continue();
  });
  try {
    await chooseFont(page, picker, "pingfang");
    await expect(picker).toHaveAttribute("aria-busy", "true");
    await expect(exportPdf).toBeDisabled();
    await expect(paper).toHaveCSS("font-family", /Noto Sans SC/);

    await chooseFont(page, picker, "serif");
    await expect(picker).toHaveText(resumeFonts.serif.label);
    await expect(exportPdf).toBeEnabled();
    release();
    await page.evaluate(() => document.fonts.ready);
    await expect(paper).toHaveCSS("font-family", /^"?Noto Serif SC/);

    const asset = /douyin-.*\.woff2(?:\?.*)?$/;
    await page.route(asset, (route) => route.abort(), { times: 1 });
    await chooseFont(page, picker, "dingtalk");
    await expect(page.getByText(/抖音美好体.*加载失败/)).toBeVisible();
    await expect(picker).toHaveText(resumeFonts.serif.label);
    await expect(exportPdf).toBeEnabled();
    await expect(paper).toHaveCSS("font-family", /^"?Noto Serif SC/);

    await chooseFont(page, picker, "dingtalk");
    await expect(picker).toHaveText(resumeFonts.dingtalk.label);
    await expect(paper).toHaveCSS("font-family", /^"?Douyin Sans/);
    await expect(exportPdf).toBeEnabled();
  } finally {
    release();
  }
});

test("reopening the font menu during a load keeps it open and keyboard operable", async ({
  page,
}) => {
  await page.goto("/");
  const picker = page.getByRole("combobox", { name: "简历字体", exact: true });
  let release!: () => void;
  const hold = new Promise<void>((resolve) => (release = resolve));
  await page.route(/chill-duan-.*\.woff2$/, async (route) => {
    await hold;
    await route.continue();
  });
  try {
    await chooseFont(page, picker, "pingfang");
    await expect(picker).toHaveAttribute("aria-busy", "true");
    await picker.click();
    const menu = page.getByRole("listbox", { name: "简历字体" });
    await expect(menu).toBeVisible();
    const anchor = (await picker.boundingBox())!;
    const popup = (await menu.boundingBox())!;
    expect(Math.abs(anchor.x - popup.x)).toBeLessThan(1);
    expect(Math.abs(anchor.width - popup.width)).toBeLessThan(1);
    expect(Math.abs(anchor.y + anchor.height - popup.y)).toBeLessThan(1);
    const rows = await menu
      .getByRole("option")
      .locator("span")
      .evaluateAll((labels) =>
        labels.map((label) => ({
          fits: label.scrollWidth <= label.clientWidth,
          wraps: getComputedStyle(label).whiteSpace !== "nowrap",
        })),
      );
    expect(rows.every((row) => row.fits && !row.wraps)).toBe(true);
    release();
    await expect(picker).toHaveText(resumeFonts.pingfang.label);
    await expect(picker).toHaveAttribute("aria-expanded", "true");
    await picker.press("Home");
    await picker.press("ArrowDown");
    await picker.press("Enter");
    await expect(picker).toHaveText(resumeFonts.serif.label);
    await expect(picker).toHaveAttribute("aria-expanded", "false");
  } finally {
    release();
  }
});
