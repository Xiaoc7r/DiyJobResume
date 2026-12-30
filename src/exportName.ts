import type { Resume } from "./flow";
export const cancelledPrint = "diyjobresume:print-failed";

export class DocumentChanged extends Error {
  constructor() {
    super("简历或模式已变化，请重新导出。");
  }
}

export function exportFilename(name: string, extension: string, page?: number) {
  let stem =
    name
      .replace(/[<>:"/\\|?*]/g, "-")
      .replace(/[\u0000-\u001f\u007f]/g, "-")
      .trim()
      .replace(/[. ]+$/, "") || "简历";
  stem =
    Array.from(stem)
      .slice(0, 60)
      .join("")
      .replace(/[. ]+$/, "") || "简历";
  if (/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(stem))
    stem = `_${stem}`;
  return `${stem}${page === undefined ? "" : `-第${page + 1}页`}${extension ? `.${extension}` : ""}`;
}

let restorePrintTitle: (() => void) | undefined;

export function printResume(name: string) {
  restorePrintTitle?.();
  const title = document.title;
  const restore = () => {
    document.title = title;
    window.removeEventListener("afterprint", restore);
    window.removeEventListener("pointerdown", resumeEditing, true);
    window.removeEventListener("keydown", resumeEditing, true);
    window.removeEventListener("pagehide", resumeEditing);
    printMedia?.removeEventListener?.("change", mediaChanged);
    restorePrintTitle = undefined;
  };
  // Some print hosts return without afterprint. Do not use a timer:
  // a slow printer or an open print preview may still need the staged pages.
  const printMedia = window.matchMedia?.("print");
  const resumeEditing = () => {
    if (printMedia?.matches) return;
    restore();
    window.dispatchEvent(new Event(cancelledPrint));
  };
  const mediaChanged = (event: MediaQueryListEvent) => {
    if (!event.matches) resumeEditing();
  };
  restorePrintTitle = restore;
  window.addEventListener("pointerdown", resumeEditing, true);
  window.addEventListener("keydown", resumeEditing, true);
  window.addEventListener("pagehide", resumeEditing);
  printMedia?.addEventListener?.("change", mediaChanged);
  window.addEventListener("afterprint", restore, { once: true });
  document.title = exportFilename(name, "");
  try {
    window.print();
  } catch (error) {
    restore();
    window.dispatchEvent(new Event(cancelledPrint));
    throw error;
  }
}

export function downloadUrl(name: string, url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
}

export function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  try {
    downloadUrl(name, url);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
}

export function downloadResume(doc: Resume) {
  downloadFile(
    exportFilename(doc.name, "json"),
    JSON.stringify(doc, null, 2),
    "application/json",
  );
}
