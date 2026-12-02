export function exportFilename(name: string, extension: string, page?: number) {
  const stem =
    name
      .replace(/[<>:"/\\|?*]/g, "-")
      .trim()
      .replace(/[. ]+$/, "") || "简历";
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
    throw error;
  }
}
