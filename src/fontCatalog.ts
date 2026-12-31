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
