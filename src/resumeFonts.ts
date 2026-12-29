import { useEffect, useState } from "react";
import type { TemplateStyle } from "./templateStyle";

// Keep the existing IDs for drafts saved when these slots used system fonts.
export const resumeFonts = {
  sans: { label: "思源黑体", stack: '"Noto Sans SC", sans-serif' },
  serif: { label: "思源宋体", stack: '"Noto Serif SC", serif' },
  founderKai: {
    label: "霞鹜文楷 GB",
    stack: '"LXGW WenKai GB Screen", "Noto Serif SC", serif',
  },
  wenkaiSC: {
    label: "霞鹜文楷",
    stack: '"LXGW WenKai", "Noto Serif SC", serif',
  },
  fangsong: {
    label: "朱雀仿宋",
    stack: '"Zhuque Fangsong", "Noto Serif SC", serif',
  },
  pingfang: {
    label: "寒蝉端黑体",
    stack: '"Chill Text Sans", "Noto Sans SC", sans-serif',
  },
  nunito: {
    label: "Nunito",
    stack: '"Nunito", "975Maru SC", "Noto Sans SC", sans-serif',
  },
  inter: {
    label: "Inter",
    stack: '"Inter", "Noto Sans SC", sans-serif',
  },
  sourceSerif: {
    label: "Source Serif 4",
    stack: '"Source Serif 4", "Noto Serif SC", serif',
  },
  yahei: {
    label: "寒蝉高黑体",
    stack: '"Chill G Sans", "Noto Sans SC", sans-serif',
  },
  dingtalk: {
    label: "抖音美好体",
    stack: '"Douyin Sans", "Noto Sans SC", sans-serif',
  },
  puhuiti: {
    label: "霞鹜漫黑",
    stack: '"LXGW Marker Gothic", "Noto Sans SC", sans-serif',
  },
  shuyuan: {
    label: "975 圆体",
    stack: '"975Maru SC", "Noto Sans SC", sans-serif',
  },
  // Preserve the font choices in drafts and templates saved before this menu.
  wenkai: {
    label: "霞鹜文楷 TC",
    stack: '"LXGW WenKai TC", "Noto Serif SC", serif',
  },
  mashan: {
    label: "马善政楷书",
    stack: '"Ma Shan Zheng", "Noto Serif SC", serif',
  },
  xiaowei: {
    label: "站酷小薇宋",
    stack: '"ZCOOL XiaoWei", "Noto Serif SC", serif',
  },
  qingke: {
    label: "站酷庆科黄油体",
    stack: '"ZCOOL QingKe HuangYou", "Noto Sans SC", sans-serif',
  },
  sourceSans: {
    label: "Source Sans 3",
    stack: '"Source Sans 3", "Noto Sans SC", sans-serif',
  },
  plexMono: {
    label: "IBM Plex Mono",
    stack: '"IBM Plex Mono", "Noto Sans SC", monospace',
  },
};
export type ResumeFont = keyof typeof resumeFonts;
export const resumeFontIds: readonly ResumeFont[] = [
  "sans",
  "serif",
  "founderKai",
  "wenkaiSC",
  "fangsong",
  "pingfang",
  "nunito",
  "inter",
  "sourceSerif",
  "yahei",
  "dingtalk",
  "puhuiti",
  "shuyuan",
];
export function isResumeFont(value: unknown): value is ResumeFont {
  return typeof value === "string" && Object.hasOwn(resumeFonts, value);
}

// Unicode ranges let the browser fetch only the applicable subsets.
const loaders: Partial<Record<ResumeFont, () => Promise<unknown>>> = {
  founderKai: () => import("cn-fontsource-lxgw-wen-kai-gb-screen/font.css"),
  fangsong: () => import("@free-fonts/zhuque-fangsong/zhuque-fangsong.css"),
  pingfang: () => import("./fonts/chill-duan.css"),
  yahei: () => import("./fonts/chill-g.css"),
  dingtalk: () => import("./fonts/douyin.css"),
  puhuiti: () => import("@fontsource/lxgw-marker-gothic/400.css"),
  shuyuan: () => import("cn-fontsource-975-maru-sc-regular/font.css"),
  nunito: () => loadResumeFont("shuyuan"),
  wenkaiSC: () =>
    Promise.all([
      import("lxgw-wenkai-webfont/lxgwwenkai-regular.css"),
      import("lxgw-wenkai-webfont/lxgwwenkai-bold.css"),
    ]),
  wenkai: () =>
    Promise.all([
      import("@fontsource/lxgw-wenkai-tc/400.css"),
      import("@fontsource/lxgw-wenkai-tc/700.css"),
    ]),
  mashan: () => import("@fontsource/ma-shan-zheng/400.css"),
  xiaowei: () => import("@fontsource/zcool-xiaowei/400.css"),
  qingke: () => import("@fontsource/zcool-qingke-huangyou/400.css"),
  inter: () =>
    Promise.all([
      import("@fontsource/inter/400.css"),
      import("@fontsource/inter/700.css"),
    ]),
  sourceSans: () =>
    Promise.all([
      import("@fontsource/source-sans-3/400.css"),
      import("@fontsource/source-sans-3/700.css"),
    ]),
  sourceSerif: () =>
    Promise.all([
      import("@fontsource/source-serif-4/400.css"),
      import("@fontsource/source-serif-4/700.css"),
    ]),
  plexMono: () =>
    Promise.all([
      import("@fontsource/ibm-plex-mono/400.css"),
      import("@fontsource/ibm-plex-mono/700.css"),
    ]),
};
const stylesheets = new Map<ResumeFont, Promise<unknown>>();
export function loadResumeFont(font: ResumeFont) {
  const load = loaders[font];
  if (!load) return Promise.resolve();
  const cached = stylesheets.get(font);
  if (cached) return cached;
  const pending = load().catch((error) => {
    stylesheets.delete(font);
    throw error;
  });
  stylesheets.set(font, pending);
  return pending;
}

type FontSlots = TemplateStyle["slots"];
const primaryFamily = (stack: string) =>
  stack.split(",")[0].replaceAll('"', "").trim();
const fontFamilies = (stack: string) =>
  stack.split(",").map((family) => family.replaceAll('"', "").trim());
const fontsByFamily = new Map(
  (Object.keys(resumeFonts) as ResumeFont[]).map((id) => [
    primaryFamily(resumeFonts[id].stack),
    id,
  ]),
);

const legacyFontFamilies = new Map<string, ResumeFont>([
  ["方正楷体简体", "founderKai"],
  ["仿宋_GB2312", "fangsong"],
  ["PingFang SC", "pingfang"],
  ["Chill Duan Sans", "pingfang"],
  ["Microsoft YaHei", "yahei"],
  ["DingTalk JinBuTi", "dingtalk"],
  ["Alibaba PuHuiTi 3.0", "puhuiti"],
  ["仓耳舒圆体 W01", "shuyuan"],
]);

export function restoreTemplateFontStack(stack: string) {
  const font = legacyFontFamilies.get(primaryFamily(stack));
  return font ? resumeFonts[font].stack.replaceAll('"', "") : stack;
}

function selectedFonts(font: ResumeFont, slots?: FontSlots) {
  const selected = new Set([font]);
  for (const slot of Object.values(slots ?? {})) {
    if (!slot.fontFamily) continue;
    const id = fontsByFamily.get(primaryFamily(slot.fontFamily));
    if (id) selected.add(id);
  }
  return [...selected];
}

export function loadResumeFonts(font: ResumeFont, slots?: FontSlots) {
  return Promise.all(selectedFonts(font, slots).map(loadResumeFont));
}

// FontFaceSet.ready also resolves for failed webfonts. Only retry families
// actually in the resume, and only request matching subsets on failure.
export async function verifyPrintFonts(
  font: ResumeFont,
  slots: FontSlots | undefined,
  text: () => string,
) {
  await loadResumeFonts(font, slots);
  await document.fonts.ready;
  const families = new Set(
    selectedFonts(font, slots).flatMap((id) =>
      fontFamilies(resumeFonts[id].stack),
    ),
  );
  const failed = new Set(
    Array.from(document.fonts)
      .filter(
        (face) =>
          face.status === "error" && families.has(faceFamily(face.family)),
      )
      .map((face) => faceFamily(face.family)),
  );
  if (!failed.size) return;
  resetFailedFaces([...failed]);
  const sample = [...new Set(text())].join("");
  await Promise.all(
    [...failed].flatMap((family) =>
      [400, 700].map((weight) =>
        document.fonts.load("" + weight + ' 16px "' + family + '"', sample),
      ),
    ),
  );
  await document.fonts.ready;
}

const faceFamily = (family: string) => family.replaceAll(/["']/g, "").trim();
const faceKey = (family: string, weight: string, range: string) =>
  `${faceFamily(family)}|${weight || "normal"}|${range.replaceAll(/\s/g, "").toUpperCase() || "U+0-10FFFF"}`;
let retrySequence = 0;

function resetFailedFaces(families: string[]) {
  const failed = new Set(
    Array.from(document.fonts)
      .filter(
        (face) =>
          face.status === "error" && families.includes(faceFamily(face.family)),
      )
      .map((face) => faceKey(face.family, face.weight, face.unicodeRange)),
  );
  if (!failed.size) return;
  const attempt = ++retrySequence;
  for (const stylesheet of document.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = stylesheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of rules) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const style = rule.style;
      if (
        !failed.has(
          faceKey(
            style.fontFamily,
            style.fontWeight,
            style.getPropertyValue("unicode-range"),
          ),
        )
      )
        continue;
      const source = style.getPropertyValue("src");
      const url = source.match(/url\(["']?([^"')]+)["']?\)/);
      if (!url) continue;
      const address = new URL(url[1], stylesheet.href ?? document.baseURI);
      if (address.origin !== location.origin) continue;
      address.searchParams.set("font-retry", String(attempt));
      style.setProperty(
        "src",
        source.replace(url[0], `url("${address.href}")`),
      );
    }
  }
}

export async function prepareResumeFont(font: ResumeFont, text: string) {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      loadResumeFont(font).then(async () => {
        const families = fontFamilies(resumeFonts[font].stack);
        const requested = families.slice(
          0,
          ["nunito", "inter", "sourceSerif", "sourceSans", "plexMono"].includes(
            font,
          )
            ? 2
            : 1,
        );
        if (
          !Array.from(document.fonts).some(
            (face) => faceFamily(face.family) === requested[0],
          )
        )
          throw new Error("Font face not available");
        resetFailedFaces(requested);
        const sample = [...new Set(text.trim() || "简历 Resume")].join("");
        const loaded = await Promise.all(
          requested.flatMap((family) =>
            [400, 700].map((weight) =>
              document.fonts.load(`${weight} 16px "${family}"`, sample),
            ),
          ),
        );
        // A successful FontFaceSet.load may return an empty list when none of
        // the faces covers the requested characters. Verify the face itself
        // without requesting additional subsets when the draft is empty.
        if (loaded.every((faces) => !faces.length)) {
          const family = requested[0];
          const faces = await document.fonts.load(
            `400 16px "${family}"`,
            "A简",
          );
          if (!faces.length) throw new Error("Font face not available");
        }
      }),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error("Font load timed out")),
          25_000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

export function useResumeFont(font: ResumeFont, slots?: FontSlots) {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    let frame = 0;
    const families = new Set([
      ...fontFamilies(resumeFonts[font].stack),
      ...Object.values(slots ?? {}).flatMap((slot) =>
        slot.fontFamily ? fontFamilies(slot.fontFamily) : [],
      ),
    ]);
    const updated = () => {
      if (!active || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setVersion((value) => value + 1);
      });
    };
    const loaded = (event: FontFaceSetLoadEvent) => {
      if (
        event.fontfaces.some((face) => families.has(faceFamily(face.family)))
      ) {
        updated();
      }
    };
    document.fonts.addEventListener("loadingdone", loaded);
    void loadResumeFonts(font, slots)
      .then(() => document.fonts.ready)
      .then(updated, () => {
        /* The fallback stack keeps the resume editable. */
      });
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      document.fonts.removeEventListener("loadingdone", loaded);
    };
  }, [font, slots]);
  return version;
}
