import layout from "./sample-layout.json";
import type { Resume, Template } from "./flow";
import { sourceFingerprint } from "./freeform";

export const STARTER_PAGE = {
  width: layout.freeform.pages[0].width,
  height: layout.freeform.pages[0].height,
};

// The curated example contains only the current, user-approved layout, never draft history.
export function createStarter(
  template: Exclude<Template, "blank">,
  accent: string,
): Resume {
  const doc = structuredClone(layout) as unknown as Resume;
  const ids = new Map(doc.lines.map((line) => [line.id, crypto.randomUUID()]));
  doc.lines.forEach((line) => {
    line.id = ids.get(line.id)!;
  });
  doc.template = template;
  doc.settings.accent = accent;
  doc.pictures.forEach((picture) => {
    picture.id = crypto.randomUUID();
    if (picture.anchor) picture.anchor = ids.get(picture.anchor);
  });
  if (doc.freeform) {
    doc.freeform.sourceDesign = Object.fromEntries(
      Object.entries(doc.freeform.sourceDesign || {}).map(([id, style]) => [
        ids.get(id) ?? id,
        style,
      ]),
    );
    const renew = (objects: Record<string, unknown>[]) =>
      objects.forEach((object) => {
        object.id = crypto.randomUUID();
        delete object.exampleRow;
        if (Array.isArray(object.objects)) renew(object.objects);
      });
    doc.freeform.pages.forEach((page) => {
      page.id = crypto.randomUUID();
      renew(page.canvas.objects);
    });
    doc.freeform.source = sourceFingerprint(doc);
  }
  return doc;
}

// The sample footer belongs to the name, icons to their entries. Only
// unmodified originals may be removed, never a user's replacement or copy.
const examples = layout.freeform.pages[0].canvas.objects;
const employer = (text: string) => text.split("|", 1)[0].trim();
const rowMarkers = new Map(
  layout.lines
    .filter((line) => line.kind === "entry" || line.kind === "name")
    .map((line) => [employer(line.text), line.id]),
);
const shape = (object: unknown) =>
  JSON.stringify(object, (key, value) =>
    key === "id" || key === "exampleRow" ? undefined : value,
  );
export function reconcileExample(previous: Resume, next: Resume): Resume {
  const page = next.freeform?.pages[0];
  if (
    !page?.canvas.objects.length ||
    previous.lines === next.lines ||
    previous.freeform !== next.freeform
  )
    return next;
  const removed = new Set<string>();
  for (const row of previous.lines) {
    if (row.kind !== "entry" && row.kind !== "name") continue;
    const index = rowMarkers.get(employer(row.text));
    if (index !== undefined) removed.add(index);
  }
  if (!removed.size) return next;
  for (const row of next.lines) {
    if (row.kind !== "entry" && row.kind !== "name") continue;
    const index = rowMarkers.get(employer(row.text));
    if (index !== undefined) removed.delete(index);
  }
  if (!removed.size) return next;
  const matched = new Set<number>();
  const objects = page.canvas.objects.filter((object) => {
    const index = examples.findIndex(
      (example, i) =>
        removed.has(example.exampleRow) &&
        !matched.has(i) &&
        example.label === object.label &&
        example.left === object.left &&
        example.top === object.top &&
        shape(example) === shape(object),
    );
    if (index < 0) return true;
    matched.add(index);
    return false;
  });
  if (!matched.size) return next;
  const freeform = next.freeform!;
  return {
    ...next,
    freeform: {
      ...freeform,
      pages: [
        { ...page, canvas: { ...page.canvas, objects } },
        ...freeform.pages.slice(1),
      ],
    },
  };
}
