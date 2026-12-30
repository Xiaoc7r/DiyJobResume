import { readResume, uid } from "./flow";
import type { Resume, Settings } from "./flow";
import { readTemplateStyle } from "./templateStyle";
import type { TemplateStyle } from "./templateStyle";

export const TEMPLATES_KEY = "diyjobresume.templates.v1";
export const MAKER_DRAFT_KEY = "diyjobresume.template-draft.v1";
export const draftKey = (id?: string) =>
  id ? MAKER_DRAFT_KEY + "." + id : MAKER_DRAFT_KEY;
export interface UserTemplate extends TemplateStyle {
  settings: Settings;
  draft: Resume;
  updatedAt: number;
  previewLabels?: Record<string, string>;
}
export function readPreviewLabels(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object") return {};
  return Object.fromEntries(
    Object.entries(raw)
      .filter(
        ([id, value]) =>
          /^[a-z\d_-]{1,100}$/i.test(id) &&
          !["__proto__", "constructor", "prototype"].includes(id) &&
          typeof value === "string",
      )
      .slice(0, 200)
      .map(([id, value]) => [id, (value as string).slice(0, 240)]),
  );
}
export function readUserTemplate(raw: unknown): UserTemplate {
  const style = readTemplateStyle(raw),
    data = raw as UserTemplate;
  const draft = readResume(data.draft);
  if (!draft.freeform || draft.freeform.base !== "flow")
    throw new Error("模板草稿缺少画布数据。");
  delete draft.templateStyle;
  const settings = readResume({
    version: 2,
    name: style.name,
    template: "blue",
    lines: [],
    pictures: [],
    settings: data.settings,
  }).settings;
  return {
    ...style,
    settings,
    draft,
    updatedAt: Number(data.updatedAt) || 0,
    previewLabels: readPreviewLabels(data.previewLabels),
  };
}
function readLibrary() {
  const raw = localStorage.getItem(TEMPLATES_KEY);
  const data: unknown = raw === null ? [] : JSON.parse(raw);
  if (!Array.isArray(data)) throw new Error("无法读取模板列表，原数据已保留。");
  const items: UserTemplate[] = [],
    unsupported: unknown[] = [];
  for (const entry of data) {
    try {
      items.push(readUserTemplate(entry));
    } catch {
      // Preserve unsupported versions when saving a different template.
      unsupported.push(entry);
    }
  }
  return { items, unsupported };
}
export function loadUserTemplates(): UserTemplate[] {
  try {
    return readLibrary().items;
  } catch {
    return [];
  }
}
export class TemplateConflictError extends Error {
  constructor() {
    super("模板已在其他页面修改或删除，请刷新后重试。");
  }
}

function updateLibrary(
  id: string,
  expected: number | null | undefined,
  value?: UserTemplate,
) {
  const { items, unsupported } = readLibrary();
  const previous = items.find((item) => item.id === id);
  if (expected !== undefined && (previous?.updatedAt ?? null) !== expected)
    throw new TemplateConflictError();
  const next = items.filter((item) => item.id !== id);
  if (value) {
    if (previous)
      value.updatedAt = Math.max(value.updatedAt, previous.updatedAt + 1);
    next.unshift(value);
  }
  localStorage.setItem(
    TEMPLATES_KEY,
    JSON.stringify([...next, ...unsupported]),
  );
  return next;
}
export function saveUserTemplate(
  template: UserTemplate,
  expected?: number | null,
) {
  return updateLibrary(template.id, expected, readUserTemplate(template));
}
export function removeUserTemplate(
  id: string,
  expected?: number,
  expectedDraft: string | null = null,
) {
  const key = draftKey(id);
  if (localStorage.getItem(key) !== expectedDraft)
    throw new TemplateConflictError();
  const items = updateLibrary(id, expected);
  if (expectedDraft !== null && localStorage.getItem(key) === expectedDraft)
    localStorage.removeItem(key);
  return items;
}
export function applyUserTemplate(doc: Resume, template: UserTemplate): Resume {
  const { settings, ...rest } = template;
  const style = readTemplateStyle(rest);
  return {
    ...doc,
    template: "blue",
    templateStyle: style,
    settings: {
      ...(style.regions ? doc.settings : settings),
      justify: doc.settings.justify,
      headerAlign: doc.settings.headerAlign,
      customCss: doc.settings.customCss,
    },
  };
}
export const newTemplateId = () => "template-" + uid();
