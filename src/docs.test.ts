import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DOCS_KEY,
  blankResume,
  loadLibrary,
  largeLibrary,
  saveLibrary,
  snapshotLibrary,
  makeEntry,
  uniqueName,
  LibraryConflictError,
  LibraryReadError,
  RECOVERY_KEY,
} from "./docs";
import { AGENT_TURNS_KEY, turnsKey } from "./agent";
import { STORAGE_KEY, initialResume } from "./flow";

function memoryStorage(seed: Record<string, string> = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    dump: () => Object.fromEntries(map),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("resume library", () => {
  it("exports concurrent additions and both sides of a conflict without changing the save baseline", () => {
    const storage = memoryStorage();
    vi.stubGlobal("localStorage", storage);
    const { library } = loadLibrary();
    const local = structuredClone(library),
      remote = structuredClone(library);
    local.items[0].name = local.items[0].doc.name = "本机改稿";
    remote.items[0].doc.name = "另一窗口";
    remote.items.push(makeEntry(initialResume("blank")));
    storage.setItem(DOCS_KEY, JSON.stringify(remote));
    const backup = snapshotLibrary(local);
    expect(backup.items.map((item) => item.doc.name)).toEqual([
      "本机改稿 本窗口副本",
      "另一窗口",
      "空白简历",
    ]);
    expect(storage.getItem(DOCS_KEY)).toEqual(JSON.stringify(remote));
    expect(() => saveLibrary(local)).toThrow(LibraryConflictError);
  });
  it("updates the size warning from the serialized library after removing large content", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const { library } = loadLibrary();
    const small = library.items[0].doc.pictures;
    const doc = library.items[0].doc;
    doc.pictures = [
      {
        ...small[0],
        src: "data:image/png;base64," + "A".repeat(4 * 1024 * 1024),
      },
    ];
    saveLibrary(library);
    expect(largeLibrary()).toBe(true);
    doc.pictures = small;
    saveLibrary(library);
    expect(largeLibrary()).toBe(false);
  });
  it("keeps independent edits after a reload reorders serialized document fields", () => {
    const store = memoryStorage();
    vi.stubGlobal("localStorage", store);
    const { library } = loadLibrary();
    const entry = library.items[0];
    const { lines, ...rest } = entry.doc;
    entry.doc = { lines, ...rest };
    library.items.push({ ...entry, id: "other" });
    store.setItem(DOCS_KEY, JSON.stringify(library));
    const local = loadLibrary().library;
    const remote = structuredClone(library);
    remote.items[1].name = "另一个窗口";
    store.setItem(DOCS_KEY, JSON.stringify(remote));
    local.items[0].name = "当前窗口";
    expect(saveLibrary(local).items.map((item) => item.name)).toEqual([
      "当前窗口",
      "另一个窗口",
    ]);
  });
  it("merges another tab's independent draft edits and keeps local edits", () => {
    const store = memoryStorage();
    vi.stubGlobal("localStorage", store);
    const { library } = loadLibrary();
    const other = { ...library.items[0], id: "other", name: "other" };
    const base = saveLibrary({ ...library, items: [...library.items, other] });
    const remote = structuredClone(base);
    remote.items[1].name = "另一标签的新名字";
    store.setItem(DOCS_KEY, JSON.stringify(remote));
    const local = structuredClone(base);
    local.items[0].name = "本标签的新名字";
    expect(saveLibrary(local).items.map((item) => item.name)).toEqual([
      "本标签的新名字",
      "另一标签的新名字",
    ]);
    expect(loadLibrary().library.items.map((item) => item.name)).toEqual([
      "本标签的新名字",
      "另一标签的新名字",
    ]);
  });
  it("keeps a tab writable after another tab saves the new alignment default", () => {
    const store = memoryStorage();
    vi.stubGlobal("localStorage", store);
    const { library } = loadLibrary();
    const legacy = structuredClone(library);
    delete legacy.items[0].doc.settings.justify;
    store.setItem(DOCS_KEY, JSON.stringify(legacy));
    const active = loadLibrary().library;
    const other = structuredClone(active);
    const { justify, ...settings } = other.items[0].doc.settings;
    other.items[0].doc.settings = { ...settings, justify };
    store.setItem(DOCS_KEY, JSON.stringify(other));

    active.items[0].name = "本标签的新名字";
    expect(saveLibrary(active).items[0].name).toBe("本标签的新名字");

    other.items[0].name = active.items[0].name;
    other.items[0].doc.settings.justify = false;
    store.setItem(DOCS_KEY, JSON.stringify(other));
    active.items[0].name = "并发修改";
    expect(() => saveLibrary(active)).toThrow(LibraryConflictError);
  });

  it("does not overwrite a conflicting or externally deleted library", () => {
    const store = memoryStorage();
    vi.stubGlobal("localStorage", store);
    const { library } = loadLibrary();
    const remote = structuredClone(library);
    remote.items[0].name = "另一标签的改动";
    const bytes = JSON.stringify(remote);
    store.setItem(DOCS_KEY, bytes);
    library.items[0].name = "本标签的改动";
    expect(() => saveLibrary(library)).toThrow(LibraryConflictError);
    expect(store.getItem(DOCS_KEY)).toBe(bytes);
    expect(library.items[0].name).toBe("本标签的改动");
    store.removeItem(DOCS_KEY);
    expect(() => saveLibrary(library)).toThrow(LibraryConflictError);
  });
  it("does not rewrite identical bytes", () => {
    const store = memoryStorage();
    vi.stubGlobal("localStorage", store);
    const { library } = loadLibrary();
    const write = vi.spyOn(store, "setItem");
    saveLibrary(library);
    expect(write).not.toHaveBeenCalled();
  });
  it("migrates the old single draft into the list", () => {
    const old = initialResume();
    old.name = "老草稿";
    const store = memoryStorage({ [STORAGE_KEY]: JSON.stringify(old) });
    vi.stubGlobal("localStorage", store);

    const { library } = loadLibrary();
    expect(library.items).toHaveLength(1);
    expect(library.items[0].name).toBe("老草稿");
    expect(library.activeId).toBe(library.items[0].id);
    // 迁移后立刻落盘，下次刷新走新结构
    expect(store.dump()[DOCS_KEY]).toContain("老草稿");
  });

  it("keeps every stored resume and repairs a bad active id", () => {
    const a = initialResume(),
      b = initialResume();
    a.name = "A";
    b.name = "B";
    const store = memoryStorage({
      [DOCS_KEY]: JSON.stringify({
        activeId: "missing",
        items: [
          { id: "a", name: "A", updatedAt: 2, doc: a },
          { id: "b", name: "B", updatedAt: 1, doc: b },
          { id: "broken", name: "坏数据", doc: null },
        ],
      }),
    });
    vi.stubGlobal("localStorage", store);

    const { library } = loadLibrary();
    expect(library.items.map((item) => item.name)).toEqual(["A", "B"]);
    expect(library.activeId).toBe("a");
  });

  it("writes the active document without touching the others", () => {
    const store = memoryStorage();
    vi.stubGlobal("localStorage", store);
    const first = initialResume();
    const library = {
      activeId: "x",
      items: [
        { id: "x", name: "X", updatedAt: 1, doc: first },
        { id: "y", name: "Y", updatedAt: 1, doc: first },
      ],
    };
    saveLibrary(library);
    const saved = JSON.parse(store.dump()[DOCS_KEY] ?? "{}");
    expect(saved.items).toHaveLength(2);
    expect(saved.activeId).toBe("x");
  });

  it("moves the old shared conversation to the first resume only", () => {
    const first = initialResume(),
      second = initialResume();
    const legacy = JSON.stringify([
      { role: "user", text: "把链接并到标题行" },
      { role: "assistant", text: "已改好" },
    ]);
    const store = memoryStorage({
      [DOCS_KEY]: JSON.stringify({
        activeId: "new",
        items: [
          { id: "old", name: "旧简历", updatedAt: 1, doc: first },
          { id: "new", name: "新简历", updatedAt: 2, doc: second },
        ],
      }),
      [AGENT_TURNS_KEY]: legacy,
      // 这是旧版本「读到就复制」留下的副本
      [turnsKey("new")]: JSON.stringify([
        { role: "user", text: "把链接并到标题行" },
        { role: "assistant", text: "已改好", notes: undefined },
      ]),
    });
    vi.stubGlobal("localStorage", store);

    loadLibrary();
    expect(store.dump()[turnsKey("old")]).toContain("把链接并到标题行");
    expect(store.dump()[turnsKey("new")]).toBeUndefined();
    expect(store.dump()[AGENT_TURNS_KEY]).toBeUndefined();
  });

  it("keeps only the new part when the copy kept chatting", () => {
    const first = initialResume(),
      second = initialResume();
    const legacyTurns = [
      { role: "user", text: "旧问题" },
      { role: "assistant", text: "旧回答" },
    ];
    const store = memoryStorage({
      [DOCS_KEY]: JSON.stringify({
        activeId: "new",
        items: [
          { id: "old", name: "旧简历", updatedAt: 1, doc: first },
          { id: "new", name: "新简历", updatedAt: 2, doc: second },
        ],
      }),
      [AGENT_TURNS_KEY]: JSON.stringify(legacyTurns),
      [turnsKey("new")]: JSON.stringify([
        ...legacyTurns,
        { role: "user", text: "新问题" },
      ]),
    });
    vi.stubGlobal("localStorage", store);

    loadLibrary();
    const kept = JSON.parse(store.dump()[turnsKey("new")] ?? "[]");
    expect(kept).toHaveLength(1);
    expect(kept[0].text).toBe("新问题");
  });

  it("keeps only the new part when the copy kept chatting", () => {
    const first = initialResume(),
      second = initialResume();
    const legacyTurns = [
      { role: "user", text: "旧问题" },
      { role: "assistant", text: "旧回答" },
    ];
    const store = memoryStorage({
      [DOCS_KEY]: JSON.stringify({
        activeId: "new",
        items: [
          { id: "old", name: "旧简历", updatedAt: 1, doc: first },
          { id: "new", name: "新简历", updatedAt: 2, doc: second },
        ],
      }),
      [AGENT_TURNS_KEY]: JSON.stringify(legacyTurns),
      [turnsKey("new")]: JSON.stringify([
        ...legacyTurns,
        { role: "user", text: "新问题" },
      ]),
    });
    vi.stubGlobal("localStorage", store);

    loadLibrary();
    const kept = JSON.parse(store.dump()[turnsKey("new")] ?? "[]");
    expect(kept).toHaveLength(1);
    expect(kept[0].text).toBe("新问题");
  });

  it("leaves a real conversation on another resume alone", () => {
    const first = initialResume(),
      second = initialResume();
    const legacy = JSON.stringify([{ role: "user", text: "旧对话" }]);
    const own = JSON.stringify([{ role: "user", text: "新简历自己的对话" }]);
    const store = memoryStorage({
      [DOCS_KEY]: JSON.stringify({
        activeId: "new",
        items: [
          { id: "old", name: "旧简历", updatedAt: 1, doc: first },
          { id: "new", name: "新简历", updatedAt: 2, doc: second },
        ],
      }),
      [AGENT_TURNS_KEY]: legacy,
      [turnsKey("new")]: own,
    });
    vi.stubGlobal("localStorage", store);

    loadLibrary();
    expect(store.dump()[turnsKey("new")]).toBe(own);
    expect(store.dump()[turnsKey("old")]).toBe(legacy);
  });

  it("gives new resumes a distinct default name", () => {
    expect(uniqueName(["未命名简历"], "未命名简历")).toBe("未命名简历 2");
    expect(uniqueName(["未命名简历", "未命名简历 2"], "未命名简历")).toBe(
      "未命名简历 3",
    );
  });

  it("starts a blank resume with only the basics", () => {
    const doc = blankResume("blue", "空简历");
    expect(doc.name).toBe("空简历");
    expect(doc.lines[0].kind).toBe("name");
    expect(doc.lines.length).toBeLessThan(6);
    expect(doc.pictures).toEqual([]);
  });
});

describe("draft recovery", () => {
  it("retries a temporary read failure without replacing the original resume", () => {
    const store = memoryStorage();
    vi.stubGlobal("localStorage", store);
    const { library } = loadLibrary();
    library.items[0].doc.name = "我的唯一原稿";
    saveLibrary(library);
    const before = store.dump();
    vi.spyOn(store, "getItem").mockImplementationOnce(() => {
      throw new Error("busy");
    });
    expect(loadLibrary().library.items[0].doc.name).toBe("我的唯一原稿");
    expect(store.dump()).toEqual(before);
  });
  it("does not mask a legacy resume with the demo when migration is interrupted", () => {
    const doc = blankResume("blue", "迁移前的原稿");
    const store = memoryStorage({ [STORAGE_KEY]: JSON.stringify(doc) });
    vi.stubGlobal("localStorage", store);
    const get = store.getItem;
    const read = vi.spyOn(store, "getItem").mockImplementation((key) => {
      if (key === STORAGE_KEY) throw new Error("busy");
      return get(key);
    });
    expect(loadLibrary().readBlocked).toBe(true);
    expect(get(DOCS_KEY)).toBeNull();
    read.mockRestore();
    expect(loadLibrary().library.items[0].doc.name).toBe(doc.name);
  });
  it("never treats a failed startup read as permission to overwrite stored data", () => {
    const store = memoryStorage();
    vi.stubGlobal("localStorage", store);
    const before = loadLibrary().library;
    const bytes = store.dump();
    const read = vi.spyOn(store, "getItem").mockImplementation(() => {
      throw new Error("busy");
    });
    const temp = loadLibrary();
    expect(temp.readBlocked).toBe(true);
    read.mockRestore();
    expect(() => saveLibrary(temp.library)).toThrow(LibraryReadError);
    expect(store.dump()).toEqual(bytes);
    expect(loadLibrary().library.activeId).toBe(before.activeId);
  });
  it("keeps a different tab's recovery when the first tab opened damaged data", () => {
    const store = memoryStorage({ [DOCS_KEY]: "{broken" });
    vi.stubGlobal("localStorage", store);
    const local = loadLibrary().library;
    const remote = JSON.stringify({
      ...local,
      items: [{ ...local.items[0], name: "已恢复" }],
    });
    store.setItem(DOCS_KEY, remote);
    expect(() => saveLibrary(local)).toThrow(LibraryConflictError);
    expect(store.getItem(DOCS_KEY)).toBe(remote);
  });
  it("aborts when another window writes during serialization", () => {
    const store = memoryStorage();
    vi.stubGlobal("localStorage", store);
    const { library } = loadLibrary();
    const remote = store
      .getItem(DOCS_KEY)!
      .replace(library.items[0].name, "另一窗口");
    library.items[0].name = "本地版本";
    const original = store.getItem;
    vi.spyOn(store, "getItem").mockImplementationOnce((key) => {
      const raw = original(key);
      store.setItem(key, remote);
      return raw;
    });
    expect(() => saveLibrary(library)).toThrow(LibraryConflictError);
    expect(original(DOCS_KEY)).toBe(remote);
  });
  it("repairs duplicate document ids before edits can overwrite both copies", () => {
    const store = memoryStorage();
    vi.stubGlobal("localStorage", store);
    const { library } = loadLibrary();
    library.items.push({ ...library.items[0], name: "第二份" });
    const original = JSON.stringify(library);
    store.setItem(DOCS_KEY, original);
    const repaired = loadLibrary().library;
    expect(new Set(repaired.items.map((i) => i.id)).size).toBe(2);
    saveLibrary(repaired);
    expect(store.getItem(RECOVERY_KEY)).toBe(original);
    expect(loadLibrary().library.items).toEqual(repaired.items);
  });
});
