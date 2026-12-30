import { useEffect, useRef, useState } from "react";
import { watchDraft } from "./draftEvents";
import { StorageSyncError, withWriteLock } from "./storageLock";
import {
  blankResume,
  cloneResume,
  DOCS_KEY,
  largeLibrary,
  LibraryConflictError,
  LibraryReadError,
  makeEntry,
  saveLibrary,
  saveConflictCopy,
  uniqueName,
} from "./docs";
import type { DocEntry, DocLibrary, loadLibrary } from "./docs";
import type { Resume } from "./flow";

interface Options {
  boot: ReturnType<typeof loadLibrary>;
  flushCanvas: () => void;
  setNotice: (message: string) => void;
  onActivate: (entry: DocEntry) => void;
}

export function useResumeLibrary({
  boot,
  flushCanvas,
  setNotice,
  onActivate,
}: Options) {
  const [docs, setDocs] = useState(boot.library.items),
    [activeId, setActiveId] = useState(boot.library.activeId);
  const docsRef = useRef(docs);
  const activeIdRef = useRef(activeId);
  const [doc, setDoc] = useState(
    () =>
      boot.library.items.find((item) => item.id === boot.library.activeId)!.doc,
  );
  const pending = useRef(boot.needsSave ?? false);
  const saveFailed = useRef(!!boot.readBlocked);
  const warnedSize = useRef(false);
  const [saved, setSaved] = useState(
    boot.readBlocked ? "读取失败，未保存" : "已保存到本机",
  );

  const ref = useRef(doc);
  ref.current = doc;
  const [conflict, setConflict] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  function reportSaveFailure(error: unknown) {
    setConflict(error instanceof LibraryConflictError);
    if (
      !saveFailed.current ||
      (error instanceof LibraryConflictError && !conflict)
    )
      setNotice(
        error instanceof LibraryConflictError ||
          error instanceof LibraryReadError ||
          error instanceof StorageSyncError
          ? error.message
          : error instanceof DOMException && error.name === "QuotaExceededError"
            ? "本机存储空间不足，请先下载备份，再清理不用的简历。"
            : "浏览器未能保存最新修改，请先下载备份。",
      );
    saveFailed.current = true;
    setSaved(
      error instanceof LibraryReadError ? "读取失败，未保存" : "保存失败",
    );
  }
  function savedLocally() {
    setConflict(false);
    saveFailed.current = false;
    setSaved("已保存到本机");
    if (!largeLibrary()) warnedSize.current = false;
    else if (!warnedSize.current) {
      warnedSize.current = true;
      setNotice("本机简历占用空间较多，建议在「文件」中下载可编辑备份。");
    }
  }

  function accept(library: DocLibrary) {
    pending.current = false;
    docsRef.current = library.items;
    setDocs(library.items);
    savedLocally();
  }
  function currentItems() {
    flushCanvas();
    const current = ref.current,
      id = activeIdRef.current;
    const items = docsRef.current;
    const existing = items.find((item) => item.id === id);
    const name = current.name.trim() || "未命名简历";
    if (existing?.doc === current && existing.name === name) return items;
    return items.map((item) =>
      item.id === id
        ? { ...item, name, updatedAt: Date.now(), doc: current }
        : item,
    );
  }

  // Keep listeners stable while typing. A queued save always reads the latest
  // editor value after acquiring the lock, never a captured array of drafts.
  const flush = (): void | false => {
    if (boot.readBlocked && ref.current === boot.library.items[0].doc)
      return false;
    try {
      const items = currentItems();
      if (!pending.current && !saveFailed.current && items === docsRef.current)
        return false;
      accept(saveLibrary({ activeId: activeIdRef.current, items }));
    } catch (error) {
      reportSaveFailure(error);
      return false;
    }
  };
  const latest = useRef(flush);
  latest.current = flush;
  const queueSave = () => {
    void withWriteLock(DOCS_KEY, () => {
      return mounted.current ? latest.current() : false;
    }).catch(reportSaveFailure);
  };
  useEffect(
    () =>
      watchDraft(
        () => latest.current(),
        () => saveFailed.current,
        queueSave,
      ),
    [],
  );
  useEffect(() => {
    if (boot.readBlocked && doc === boot.library.items[0].doc) return;
    if (
      !pending.current &&
      !saveFailed.current &&
      docsRef.current.some(
        (item) => item.id === activeIdRef.current && item.doc === doc,
      )
    )
      return;
    pending.current = true;
    if (!saveFailed.current) setSaved("保存中…");
    const timer = setTimeout(queueSave, 400);
    return () => clearTimeout(timer);
  }, [doc]);

  // Selecting, importing, creating and deleting all commit once. The UI switches
  // only after storage accepts the complete change, including unsaved typing.
  const change = (
    operation: () => DocLibrary,
    message?: (entry: DocEntry) => string,
  ) => {
    const id = activeIdRef.current;
    const source = ref.current;
    void withWriteLock(DOCS_KEY, () => {
      if (!mounted.current || id !== activeIdRef.current) return false;
      if (source !== ref.current) {
        setNotice("内容已有变化，请重新操作。");
        return false;
      }
      const library = operation();
      const entry = library.items.find((item) => item.id === library.activeId)!;
      accept(library);
      activeIdRef.current = entry.id;
      setActiveId(entry.id);
      ref.current = entry.doc;
      setDoc(entry.doc);
      setConfirmDelete(false);
      onActivate(entry);
      if (message) setNotice(message(entry));
    }).catch(reportSaveFailure);
  };
  const openDoc = (id: string) => {
    if (id === activeIdRef.current) return;
    change(() =>
      saveLibrary({ activeId: id, items: currentItems() }, activeIdRef.current),
    );
  };
  function insert(make: (names: string[]) => Resume, action: string) {
    change(
      () => {
        const items = currentItems();
        const entry = makeEntry(make(items.map((item) => item.name)));
        return saveLibrary(
          { activeId: entry.id, items: [entry, ...items] },
          activeIdRef.current,
        );
      },
      (entry) => "已" + action + "「" + entry.name + "」",
    );
  }
  const createDoc = (mode: "blank" | "copy", template = doc.template) =>
    insert((names) => {
      if (mode === "blank")
        return blankResume(
          template,
          uniqueName(names, template === "blank" ? "空白简历" : "未命名简历"),
        );
      return cloneResume(
        ref.current,
        uniqueName(names, (ref.current.name || "简历").slice(0, 90) + " 副本"),
      );
    }, "新建");
  const importDoc = (incoming: Resume) =>
    insert(
      (names) => ({
        ...incoming,
        name: uniqueName(names, (incoming.name || "导入的简历").slice(0, 40)),
      }),
      "导入",
    );
  const removeDoc = () => {
    if (docsRef.current.length < 2) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const id = activeIdRef.current;
    const index = docsRef.current.findIndex((item) => item.id === id);
    const removed = docsRef.current[index];
    change(
      () => {
        const remaining = docsRef.current.filter((item) => item.id !== id);
        return saveLibrary(
          { activeId: remaining[Math.max(0, index - 1)].id, items: remaining },
          id,
        );
      },
      () => "已删除「" + removed.name + "」",
    );
  };
  const keepBoth = () =>
    change(
      () => {
        flushCanvas();
        return saveConflictCopy(ref.current);
      },
      (entry) => "已另存「" + entry.name + "」，原稿未改动。",
    );

  return {
    doc,
    setDoc,
    ref,
    docs,
    activeId,
    activeIdRef,
    saved,
    saveFailed,
    confirmDelete,
    setConfirmDelete,
    createDoc,
    removeDoc,
    importDoc,
    openDoc,
    conflict,
    keepBoth,
  };
}
