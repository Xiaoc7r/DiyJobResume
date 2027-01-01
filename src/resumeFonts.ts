import { afterPaint } from "./interaction";
import { useEffect, useState } from "react";
import type { TemplateStyle } from "./templateStyle";

import { resumeFonts, type ResumeFont } from "./fontCatalog";
import founderKai from "cn-fontsource-lxgw-wen-kai-gb-screen/font.css?url";
import fangsong from "@free-fonts/zhuque-fangsong/zhuque-fangsong.css?url";
import chillDuan from "./fonts/chill-duan.css?url";
import chillG from "./fonts/chill-g.css?url";
import douyin from "./fonts/douyin.css?url";
import markerGothic from "@fontsource/lxgw-marker-gothic/400.css?url";
import maru from "cn-fontsource-975-maru-sc-regular/font.css?url";
import wenkaiRegular from "lxgw-wenkai-webfont/lxgwwenkai-regular.css?url";
import wenkaiBold from "lxgw-wenkai-webfont/lxgwwenkai-bold.css?url";
import wenkaiTC from "@fontsource/lxgw-wenkai-tc/400.css?url";
import wenkaiTCBold from "@fontsource/lxgw-wenkai-tc/700.css?url";
import mashan from "@fontsource/ma-shan-zheng/400.css?url";
import xiaowei from "@fontsource/zcool-xiaowei/400.css?url";
import qingke from "@fontsource/zcool-qingke-huangyou/400.css?url";
import interRegular from "@fontsource/inter/400.css?url";
import interBold from "@fontsource/inter/700.css?url";
import sourceSansRegular from "@fontsource/source-sans-3/400.css?url";
import sourceSansBold from "@fontsource/source-sans-3/700.css?url";
import sourceSerifRegular from "@fontsource/source-serif-4/400.css?url";
import sourceSerifBold from "@fontsource/source-serif-4/700.css?url";
import plexRegular from "@fontsource/ibm-plex-mono/400.css?url";
import plexBold from "@fontsource/ibm-plex-mono/700.css?url";

export {
  resumeFonts,
  resumeFontIds,
  isResumeFont,
  type ResumeFont,
} from "./fontCatalog";

// Fetch only selected families. Retrying a failed dynamic CSS import can
// resolve without ever requesting the missing stylesheet again.
const sheets: Partial<Record<ResumeFont, string[]>> = {
  founderKai: [founderKai],
  fangsong: [fangsong],
  pingfang: [chillDuan],
  yahei: [chillG],
  dingtalk: [douyin],
  puhuiti: [markerGothic],
  shuyuan: [maru],
  nunito: [maru],
  wenkaiSC: [wenkaiRegular, wenkaiBold],
  wenkai: [wenkaiTC, wenkaiTCBold],
  mashan: [mashan],
  xiaowei: [xiaowei],
  qingke: [qingke],
  inter: [interRegular, interBold],
  sourceSans: [sourceSansRegular, sourceSansBold],
  sourceSerif: [sourceSerifRegular, sourceSerifBold],
  plexMono: [plexRegular, plexBold],
};
const stylesheets = new Map<string, Promise<void>>();
function loadSheet(url: string) {
  const cached = stylesheets.get(url);
  if (cached) return cached;
  const pending = new Promise<void>((resolve, reject) => {
    const deadline = performance.now() + 15_000;
    const attempt = (retry: boolean) => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = url;
      const fail = () => {
        clearTimeout(timer);
        link.onerror = link.onload = null;
        link.remove();
        if (retry && navigator.onLine && performance.now() < deadline) {
          attempt(false);
          return;
        }
        stylesheets.delete(url);
        reject(new Error("Font stylesheet unavailable"));
      };
      const timer = setTimeout(fail, deadline - performance.now());
      link.onload = () => {
        if (!link.sheet?.cssRules.length) return fail();
        clearTimeout(timer);
        link.onerror = link.onload = null;
        resolve();
      };
      link.onerror = fail;
      document.head.appendChild(link);
    };
    attempt(true);
  });
  stylesheets.set(url, pending);
  return pending;
}

export function loadResumeFont(font: ResumeFont) {
  return Promise.all((sheets[font] ?? []).map(loadSheet));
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

// Retry only requests that were still in flight at the previous timeout.
// Completed subsets and new requests made since then must not be restarted.
const stalledFonts = new WeakSet<FontFace>();
const isStalled = (face: FontFace) =>
  face.status === "loading" && stalledFonts.has(face);
let stalledReady: Promise<FontFaceSet> | undefined;
export function rememberStalledFonts() {
  for (const face of document.fonts) {
    if (face.status === "loading") {
      stalledFonts.add(face);
      stalledReady = document.fonts.ready;
    }
  }
}

// Chromium can keep waiting for a disconnected FontFace after its rule
// was replaced. Only bypass that specific readiness promise.
async function waitForCurrentFonts() {
  if (document.fonts.ready !== stalledReady) {
    await document.fonts.ready;
    return;
  }
  await afterPaint();
  const pending = Array.from(document.fonts).filter(
    (face) => face.status === "loading",
  );
  await Promise.allSettled(pending.map((face) => face.loaded));
}

// FontFaceSet.ready also resolves for failed webfonts. Only retry families
// actually in the resume, and only request matching subsets on failure.
export async function verifyPrintFonts(
  font: ResumeFont,
  slots: FontSlots | undefined,
  text: () => string,
) {
  await loadResumeFonts(font, slots);
  const families = new Set(
    selectedFonts(font, slots).flatMap((id) =>
      fontFamilies(resumeFonts[id].stack),
    ),
  );
  if (
    Array.from(document.fonts).some(
      (face) => isStalled(face) && families.has(faceFamily(face.family)),
    )
  ) {
    resetFailedFaces([...families]);
  }
  await waitForCurrentFonts();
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
  await waitForCurrentFonts();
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
          (face.status === "error" || isStalled(face)) &&
          families.includes(faceFamily(face.family)),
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
      .then(waitForCurrentFonts)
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
