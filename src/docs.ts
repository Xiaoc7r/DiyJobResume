import {
  OLD_KEY,
  STORAGE_KEY,
  initialResume,
  parseMarkdown,
  readResume,
  uid,
} from "./flow";
import type { Resume, Settings, Template } from "./flow";
import { AGENT_TURNS_KEY, turnsKey } from "./agentHistory";

// 多份简历存在同一个键里：避免每份简历各占一个 localStorage 键，
// 也方便一次性读写、避免切换时漏存。
export const DOCS_KEY = "diyjobresume.docs.v1";
export const RECOVERY_KEY = "diyjobresume.docs.recovery";

export interface DocEntry {
  id: string;
  name: string;
  updatedAt: number;
  doc: Resume;
}
export interface DocLibrary {
  activeId: string;
  items: DocEntry[];
}

const now = () => Date.now();

export function makeEntry(doc: Resume, name = doc.name): DocEntry {
  return { id: uid(), name, updatedAt: now(), doc };
}

export function blankResume(template: Template, name: string): Resume {
  const doc = initialResume(template);
  return {
    ...doc,
    name,
    pictures: [],
    freeform: undefined,
    freeformArchive: undefined,
    freeformBaseline: undefined,
    // 只留姓名和联系方式，方便直接开始写
    lines:
      template === "blank"
        ? doc.lines
        : parseMarkdown("# 姓名\n手机 | 邮箱\n## 教育背景\n## 实习经历"),
  };
}

export function cloneResume(doc: Resume, name: string): Resume {
  const copy = JSON.parse(JSON.stringify(doc)) as Resume;
  return { ...copy, name };
}

export function uniqueName(taken: string[], base: string) {
  if (!taken.includes(base)) return base;
  let i = 2;
  while (taken.includes(`${base} ${i}`)) i++;
  return `${base} ${i}`;
}

function normalizeEntry(raw: unknown): DocEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Partial<DocEntry>;
  if (!item.doc) return null;
  try {
    const doc = readResume(item.doc);
    return {
      id: String(item.id || uid()),
      name: String(item.name || doc.name || "未命名简历").slice(0, 100),
      updatedAt: Number(item.updatedAt) || now(),
      doc,
    };
  } catch {
    return null;
  }
}

type RawTurn = {
  role?: unknown;
  text?: unknown;
  notes?: unknown;
  rejected?: unknown;
};

function parseTurns(raw: string): RawTurn[] | null {
  try {
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) ? (list as RawTurn[]) : null;
  } catch {
    return null;
  }
}

// 只比较“对话内容”，忽略键顺序和空字段
const turnSig = (turn: RawTurn) =>
  JSON.stringify({
    role: turn.role,
    text: turn.text,
    notes: turn.notes ?? null,
    rejected: turn.rejected ?? null,
  });

// 判断 stored 是否以 legacy 开头；是的话返回多出来的部分（可能为空）
function stripLegacy(stored: RawTurn[], legacy: RawTurn[]) {
  if (stored.length < legacy.length) return null;
  for (let i = 0; i < legacy.length; i++)
    if (turnSig(stored[i]) !== turnSig(legacy[i])) return null;
  return stored.slice(legacy.length);
}

// 早期只有一条「公共」对话记录，而且会被读到就复制到当前简历里。
// 这里把旧对话交给最早的那份简历，并清掉其它简历里一模一样的副本，
// 免得新建的简历一打开助手就带着别人的对话。
function settleLegacyTurns(items: DocEntry[]) {
  try {
    const legacyRaw = localStorage.getItem(AGENT_TURNS_KEY),
      legacy = legacyRaw ? parseTurns(legacyRaw) : null;
    if (!legacyRaw || !legacy?.length || !items.length) return;
    const oldest = [...items].sort((a, b) => a.updatedAt - b.updatedAt)[0];
    for (const item of items) {
      if (item.id === oldest.id) continue;
      const key = turnsKey(item.id),
        storedRaw = localStorage.getItem(key),
        stored = storedRaw ? parseTurns(storedRaw) : null;
      if (!stored) continue;
      const rest = stripLegacy(stored, legacy);
      // 这份简历的对话就是旧对话的副本（可能后面又聊了几句）
      if (rest === null) continue;
      if (rest.length) localStorage.setItem(key, JSON.stringify(rest));
      else localStorage.removeItem(key);
    }
    const oldestKey = turnsKey(oldest.id);
    if (!localStorage.getItem(oldestKey))
      localStorage.setItem(oldestKey, legacyRaw);
    localStorage.removeItem(AGENT_TURNS_KEY);
  } catch {
    /* 只是收拾旧数据，失败不影响使用 */
  }
}

let verifiedRaw: string | null = null;
let verifiedStorage: Storage | undefined;
let readBlocked = false;

export class LibraryReadError extends Error {
  constructor() {
    super(
      "未能读取本机简历。已暂停自动保存，避免覆盖原稿。请先下载当前备份，再刷新页面。",
    );
  }
}

// A failed read is never evidence of an empty library, even when a
// subsequent write would succeed.
function readStoredDraft(key: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      const storage = localStorage;
      const raw = storage.getItem(key);
      verifiedStorage = storage;
      return raw;
    } catch {
      if (attempt) throw new LibraryReadError();
    }
  }
}

export class LibraryConflictError extends Error {
  constructor() {
    super("另一标签页已修改这份简历。请另存副本保留两份修改，或下载备份。");
    this.name = "LibraryConflictError";
  }
}

// Treat an unset default and its saved value as the same draft across tabs.
function settingsSignature(settings?: Settings) {
  if (!settings || typeof settings !== "object") return settings;
  const { justify, ...values } = settings;
  return { ...values, justify: typeof justify === "boolean" ? justify : true };
}

// Only used on concurrent writes. Reading a backup can change object key order,
// but array order (especially the sequence of rows and layers) is significant.
function orderedFields(_key: string, value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const record = value as Record<string, unknown>;
  return Object.fromEntries(
    Object.keys(record)
      .sort()
      .map((k) => [k, record[k]]),
  );
}
function entrySignature(item?: DocEntry) {
  if (!item) return undefined;
  const { doc } = item;
  const baseline = doc.freeformBaseline;
  return JSON.stringify(
    [
      item.name,
      {
        ...doc,
        settings: settingsSignature(doc.settings),
        ...(baseline
          ? {
              freeformBaseline: {
                ...baseline,
                settings: settingsSignature(baseline.settings),
              },
            }
          : {}),
      },
    ],
    orderedFields,
  );
}

// A different tab may have saved another resume since we loaded the library.
// Merge independent edits; never silently replace a changed or deleted draft.
export function mergeLibraryChanges(
  base: DocLibrary,
  local: DocLibrary,
  remote: DocLibrary,
  editingId = local.activeId,
): DocLibrary {
  const before = new Map(base.items.map((item) => [item.id, item]));
  const ours = new Map(local.items.map((item) => [item.id, item]));
  const theirs = new Map(remote.items.map((item) => [item.id, item]));
  const items: DocEntry[] = [];
  for (const id of new Set([...ours.keys(), ...theirs.keys()])) {
    const original = entrySignature(before.get(id)),
      a = ours.get(id),
      b = theirs.get(id);
    const left = entrySignature(a),
      right = entrySignature(b);
    if (
      left !== right &&
      right !== original &&
      (left !== original || id === editingId)
    )
      throw new LibraryConflictError();
    const next = left !== original ? a : b;
    if (next) items.push(next);
  }
  if (!items.some((item) => item.id === local.activeId))
    throw new LibraryConflictError();
  return { activeId: local.activeId, items };
}

// Use the already serialized library. Storage estimates across the entire
// origin do not reflect localStorage's separate quota.
export function largeLibrary() {
  return (verifiedRaw?.length ?? 0) >= 4 * 1024 * 1024;
}

function parseLibrary(raw: string) {
  const data = JSON.parse(raw) as Partial<DocLibrary> | null;
  if (!Array.isArray(data?.items)) return;
  const ids = new Set<string>();
  const items: DocEntry[] = [];
  let repaired = false;
  for (const stored of data.items) {
    const entry = normalizeEntry(stored);
    if (!entry) {
      repaired = true;
      continue;
    }
    if (ids.has(entry.id) || stored.id !== entry.id) {
      entry.id = uid();
      repaired = true;
    }
    ids.add(entry.id);
    items.push(entry);
  }
  if (!items.length) return;
  const activeId =
    data.activeId && ids.has(data.activeId) ? data.activeId : items[0].id;
  return { library: { activeId, items }, repaired };
}

// Read other tabs' committed drafts for export without changing the merge base.
// An unsaved local edit and a conflicting remote draft both belong in the backup.
export function snapshotLibrary(local: DocLibrary): DocLibrary {
  if (readBlocked) throw new LibraryReadError();
  const raw = readStoredDraft(DOCS_KEY);
  if (raw === verifiedRaw) return local;
  const remote = raw && parseLibrary(raw);
  if (!remote || remote.repaired) throw new LibraryReadError();
  const base = verifiedRaw ? parseLibrary(verifiedRaw)?.library : undefined;
  const current = local.items.find((item) => item.id === local.activeId)!;
  const saved = remote.library.items.find((item) => item.id === local.activeId);
  const original = base?.items.find((item) => item.id === local.activeId);
  const items = remote.library.items;
  if (!saved) return { ...local, items: [current, ...items] };
  if (
    entrySignature(current) === entrySignature(original) ||
    entrySignature(current) === entrySignature(saved)
  )
    return { ...local, items };
  if (entrySignature(original) === entrySignature(saved))
    return {
      ...local,
      items: items.map((item) => (item.id === local.activeId ? current : item)),
    };
  const copy = makeEntry({
    ...current.doc,
    name: current.name.slice(0, 90) + " 本窗口副本",
  });
  return { activeId: copy.id, items: [copy, ...items] };
}

export function saveLibrary(library: DocLibrary, editingId = library.activeId) {
  if (readBlocked) throw new LibraryReadError();
  if (verifiedStorage !== localStorage) verifiedRaw = null;
  verifiedStorage = localStorage;
  const raw = localStorage.getItem(DOCS_KEY);
  if (raw && raw !== verifiedRaw) {
    let remote: DocLibrary | undefined;
    try {
      const parsed = parseLibrary(raw);
      if (parsed && !parsed.repaired) remote = parsed.library;
    } catch {
      // Preserve the original bytes before replacing an unreadable library.
    }
    if (!remote) {
      // Never replace a damaged library unless its original bytes are safely backed up.
      const backup = localStorage.getItem(RECOVERY_KEY);
      if (raw !== backup)
        localStorage.setItem(
          backup ? RECOVERY_KEY + "." + uid() : RECOVERY_KEY,
          raw,
        );
    } else {
      const base = verifiedRaw && parseLibrary(verifiedRaw);
      if (!base) throw new LibraryConflictError();
      library = mergeLibraryChanges(base.library, library, remote, editingId);
    }
  } else if (!raw && verifiedRaw) {
    throw new LibraryConflictError();
  }
  return commitLibrary(library, raw);
}

function commitLibrary(library: DocLibrary, raw: string | null) {
  const next = JSON.stringify(library);
  if (next !== raw) {
    if (localStorage.getItem(DOCS_KEY) !== raw)
      throw new LibraryConflictError();
    localStorage.setItem(DOCS_KEY, next);
    if (localStorage.getItem(DOCS_KEY) !== next)
      throw new LibraryConflictError();
  }
  verifiedRaw = next;
  return library;
}

function temporaryLibrary(error: LibraryReadError) {
  readBlocked = true;
  const entry = makeEntry(blankResume("blank", "临时简历"));
  return {
    library: { activeId: entry.id, items: [entry] },
    notice: error.message,
    readBlocked: true,
  };
}

// 读取简历列表；老版本只有单份文档，这里自动装进列表，用户不会丢稿。
export function loadLibrary(): {
  library: DocLibrary;
  notice: string;
  readBlocked?: boolean;
  needsSave?: boolean;
} {
  let damaged = false;
  readBlocked = false;
  verifiedRaw = null;
  try {
    const raw = readStoredDraft(DOCS_KEY);
    if (raw) {
      const parsed = parseLibrary(raw);
      if (parsed) {
        const { library, repaired } = parsed;
        settleLegacyTurns(library.items);
        if (!repaired) verifiedRaw = raw;
        return {
          library,
          needsSave: repaired,
          notice: repaired
            ? "简历列表有异常，已恢复可读取的草稿，保存前会备份原始列表。"
            : "",
        };
      }
      damaged = true;
    }
  } catch (error) {
    if (error instanceof LibraryReadError) return temporaryLibrary(error);
    damaged = true;
  }
  let doc: Resume | null = null,
    notice = damaged
      ? "简历列表无法读取，原始数据仍保留；恢复旧稿或下载备份后再继续。"
      : "";
  try {
    const saved = readStoredDraft(STORAGE_KEY);
    if (saved) doc = readResume(JSON.parse(saved));
    else {
      const old = readStoredDraft(OLD_KEY);
      if (old) {
        doc = readResume(JSON.parse(old));
        notice = "已迁移旧版文字与图片，原草稿仍保留。旧版自由色块不转入正文。";
      }
    }
  } catch (error) {
    if (error instanceof LibraryReadError) return temporaryLibrary(error);
    notice = "草稿读取失败，原始数据仍保留。请先导出旧稿或导入备份。";
  }
  const first = makeEntry(doc || initialResume());
  const library = { activeId: first.id, items: [first] };
  if (!damaged) {
    try {
      saveLibrary(library);
    } catch {
      notice = "无法保存到本机，请下载备份；刷新前不要关闭页面。";
    }
  }
  settleLegacyTurns(library.items);
  return { library, notice, needsSave: verifiedRaw === null };
}

// Resolve only the active edit. Replaying the old list could revive deleted
// drafts or roll back changes to other resumes made while the conflict was open.
export function saveConflictCopy(doc: Resume) {
  if (readBlocked) throw new LibraryReadError();
  const raw = readStoredDraft(DOCS_KEY);
  let parsed;
  try {
    parsed = raw && parseLibrary(raw);
  } catch {
    throw new LibraryReadError();
  }
  if (!parsed || parsed.repaired) throw new LibraryReadError();
  const { items } = parsed.library;
  const name = uniqueName(
    items.map((item) => item.name),
    (doc.name.trim() || "未命名简历").slice(0, 90) + " 副本",
  );
  const copy = makeEntry({ ...doc, name });
  return commitLibrary({ activeId: copy.id, items: [copy, ...items] }, raw);
}
