import { makeEntry, uniqueName, type DocEntry, type DocLibrary } from "./docs";
import { readResume, type Resume } from "./flow";

const format = "diyjobresume.library";
export function encodeLibrary({ items, activeId }: DocLibrary) {
  return JSON.stringify({
    format,
    version: 1,
    active: items.findIndex((entry) => entry.id === activeId),
    documents: items.map((entry) => entry.doc),
  });
}
export function decodeLibrary(value: unknown) {
  if (
    !value ||
    typeof value !== "object" ||
    !("format" in value) ||
    value.format !== format
  )
    return;
  const { version, active, documents } = value as Record<string, unknown>;
  if (
    version !== 1 ||
    !Array.isArray(documents) ||
    documents.length === 0 ||
    typeof active !== "number" ||
    !Number.isInteger(active) ||
    active < 0 ||
    active >= documents.length
  )
    throw new Error("全部简历备份不完整或版本不支持，未导入任何简历。");
  const docs = documents.map((raw, index): Resume => {
    try {
      const doc = readResume(raw);
      if (
        raw.version !== 2 ||
        !Array.isArray(raw.pictures) ||
        doc.pictures.length !== raw.pictures.length ||
        !raw.settings ||
        !raw.lines.length
      )
        throw new Error();
      return doc;
    } catch {
      throw new Error(`第 ${index + 1} 份简历无法完整读取，未导入任何简历。`);
    }
  });
  return { docs, active };
}

export function appendLibrary(
  items: DocEntry[],
  incoming: { docs: Resume[]; active: number },
): DocLibrary {
  const names = items.map((entry) => entry.name);
  const added = incoming.docs.map((doc) => {
    const name = uniqueName(
      names,
      doc.name.trim().slice(0, 90) || "导入的简历",
    );
    names.push(name);
    return makeEntry({ ...doc, name });
  });
  return { activeId: added[incoming.active].id, items: [...added, ...items] };
}
