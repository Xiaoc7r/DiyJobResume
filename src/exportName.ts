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
    restorePrintTitle = undefined;
  };
  restorePrintTitle = restore;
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
