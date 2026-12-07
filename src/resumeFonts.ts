import { useEffect, useState } from "react";
import type { TemplateStyle } from "./templateStyle";

export const resumeFonts = {
  sans: { label: "思源黑体", stack: '"Noto Sans SC", sans-serif' },
  serif: { label: "思源宋体", stack: '"Noto Serif SC", serif' },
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
  nunito: { label: "Nunito", stack: '"Nunito", "Noto Sans SC", sans-serif' },
  inter: { label: "Inter", stack: '"Inter", "Noto Sans SC", sans-serif' },
  sourceSans: {
    label: "Source Sans 3",
    stack: '"Source Sans 3", "Noto Sans SC", sans-serif',
  },
  sourceSerif: {
    label: "Source Serif 4",
    stack: '"Source Serif 4", "Noto Serif SC", serif',
  },
  plexMono: {
    label: "IBM Plex Mono",
    stack: '"IBM Plex Mono", "Noto Sans SC", monospace',
  },
};
export type ResumeFont = keyof typeof resumeFonts;
export const resumeFontIds = Object.keys(resumeFonts) as ResumeFont[];
export function isResumeFont(value: unknown): value is ResumeFont {
  return typeof value === "string" && Object.hasOwn(resumeFonts, value);
}

// Fontsource's unicode ranges let the browser fetch only the applicable subsets.
const loaders: Partial<Record<ResumeFont, () => Promise<unknown>>> = {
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
const fontsByFamily = new Map(
  resumeFontIds.map((id) => [primaryFamily(resumeFonts[id].stack), id]),
);

export function loadResumeFonts(font: ResumeFont, slots?: FontSlots) {
  const selected = new Set([font]);
  for (const slot of Object.values(slots ?? {})) {
    if (!slot.fontFamily) continue;
    const id = fontsByFamily.get(primaryFamily(slot.fontFamily));
    if (id) selected.add(id);
  }
  return Promise.all([...selected].map(loadResumeFont));
}

export function useResumeFont(font: ResumeFont, slots?: FontSlots) {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    const updated = () => {
      if (active) setVersion((value) => value + 1);
    };
    document.fonts.addEventListener("loadingdone", updated);
    void loadResumeFonts(font, slots)
      .then(() => document.fonts.ready)
      .then(updated, () => {
        /* The fallback stack keeps the resume editable. */
      });
    return () => {
      active = false;
      document.fonts.removeEventListener("loadingdone", updated);
    };
  }, [font, slots]);
  return version;
}
