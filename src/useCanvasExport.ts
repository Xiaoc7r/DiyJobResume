import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { StaticCanvas } from "fabric";
import type { Resume } from "./flow";
import type { FreeDocument, FreePage } from "./freeform";
import { blankFreePage } from "./freeform";
import { renderPageLayers } from "./FreeLayers";
import type { LayerSvg } from "./FreeLayers";
import { sceneSvg } from "./freeScene";
import { afterPaint } from "./interaction";
import { loadResumeFonts } from "./resumeFonts";
import { pageWithTemplateArt } from "./canvasBindingModel";
import {
  DocumentChanged,
  cancelledPrint,
  downloadFile,
  downloadUrl,
  exportFilename,
  printResume,
} from "./exportName";

interface CanvasExportOptions {
  beginExport: () => {
    sourceDoc: Resume & { freeform: FreeDocument };
    index: number;
    assertCurrent: () => void;
  };
  canExport: () => boolean;
  isMounted: () => boolean;
  flowBase: boolean;
  sourcePageCount: number;
  onNotice?: (message: string) => void;
  onRequestPrint?: () => void;
}

export function useCanvasExport({
  beginExport,
  canExport,
  isMounted,
  flowBase,
  sourcePageCount,
  onNotice,
  onRequestPrint,
}: CanvasExportOptions) {
  const flowRoot = useRef<HTMLDivElement>(null);
  const [exporting, setBusy] = useState(false);
  const [printPages, setPrintPages] = useState<
      { svg: string; page: FreePage; layers?: LayerSvg; sourceIndex?: number }[]
    >([]),
    [printing, setPrinting] = useState(false);
  const exportInFlight = useRef(false);
  const exportImage = async (format: "png" | "svg") => {
    if (!ready()) return;
    exportInFlight.current = true;
    setBusy(true);
    try {
      const { sourceDoc, assertCurrent, index } = beginExport();
      const data = sourceDoc.freeform;
      const filename = exportFilename(
        sourceDoc.name,
        format,
        data.pages.length > 1 ? index : undefined,
      );
      const exportPage = structuredClone(
        pageWithTemplateArt(sourceDoc, data.pages[index], index)!,
      );
      let url: string;
      if (flowBase) {
        await loadResumeFonts(
          sourceDoc.settings.font,
          sourceDoc.templateStyle?.slots,
        );
        const p = exportPage;
        const layers = await renderPageLayers(p);
        assertCurrent();
        flushSync(() =>
          setPrintPages([{ svg: "", page: p, layers, sourceIndex: index }]),
        );
        const root = flowRoot.current!;
        root.style.cssText =
          "display:block;position:fixed;left:-20000px;top:0;pointer-events:none";
        await afterPaint();
        assertCurrent();
        const paper = root.querySelector<HTMLElement>(".resume-paper");
        if (!paper) throw new Error("原稿尚未准备好");
        url = await (await import("./domExport")).exportPaper(paper, format);
      } else if (format === "svg") {
        const svg = await sceneSvg(exportPage);
        assertCurrent();
        downloadFile(filename, svg, "image/svg+xml");
        return;
      } else {
        const c = new StaticCanvas(undefined, {
          width: exportPage.width,
          height: exportPage.height,
        });
        try {
          await c.loadFromJSON(exportPage.canvas);
          c.backgroundColor = exportPage.background;
          url = c.toDataURL({ format: "png", multiplier: 2 });
        } finally {
          await c.dispose();
        }
      }
      assertCurrent();
      downloadUrl(filename, url);
    } catch (error) {
      if (isMounted())
        onNotice?.(
          error instanceof DocumentChanged
            ? error.message
            : "本页图片未能生成，请检查图层和图片后重试。",
        );
    } finally {
      if (flowRoot.current) flowRoot.current.style.cssText = "";
      setPrintPages([]);
      exportInFlight.current = false;
      setBusy(false);
    }
  };
  const clearPrint = () => {
    setPrinting(false);
    setPrintPages([]);
  };
  const ready = () => canExport() && !exportInFlight.current;
  const preparePrint = async (signal: AbortSignal) => {
    if (signal.aborted || !ready()) throw new DocumentChanged();
    exportInFlight.current = true;
    setBusy(true);
    // The PDF and image exporters share one staging element. Keep it
    // reserved during the caller's asynchronous image and layout checks.
    const unlock = () => {
      signal.removeEventListener("abort", unlock);
      exportInFlight.current = false;
      if (isMounted()) setBusy(false);
    };
    signal.addEventListener("abort", unlock, { once: true });
    try {
      const { sourceDoc, assertCurrent: checkSource } = beginExport();
      const assertCurrent = () => {
        signal.throwIfAborted();
        checkSource();
      };
      const data = sourceDoc.freeform;
      const exportPages = structuredClone(
        data.pages.map((p, i) => pageWithTemplateArt(sourceDoc, p, i)!),
      );
      const result: typeof printPages = [];
      for (const p of exportPages) {
        assertCurrent();
        if (!flowBase) {
          result.push({ page: p, svg: await sceneSvg(p) });
          continue;
        }
        result.push({ page: p, svg: "", layers: await renderPageLayers(p) });
      }
      // The 20-page cap applies to editable canvases, not the source document.
      if (flowBase && sourcePageCount > result.length) {
        const { width, height } = data.pages[0];
        while (result.length < sourcePageCount)
          result.push({
            svg: "",
            page: { ...blankFreePage(), width, height },
            layers: { background: "", foreground: "" },
          });
      }
      assertCurrent();
      flushSync(() => {
        setPrintPages(result);
        setPrinting(true);
      });
      return {
        name: sourceDoc.name,
        root: flowRoot.current!,
        assertCurrent: checkSource,
        clear: clearPrint,
      };
    } catch (error) {
      if (!signal.aborted) unlock();
      throw error;
    }
  };
  const print = async () => {
    if (onRequestPrint) return onRequestPrint();
    if (!ready()) return;
    const controller = new AbortController();
    const prepared = await preparePrint(controller.signal);
    try {
      prepared.assertCurrent();
      printResume(prepared.name);
    } catch (error) {
      prepared.clear();
      throw error;
    } finally {
      controller.abort();
    }
  };
  useEffect(() => {
    window.addEventListener("afterprint", clearPrint);
    window.addEventListener(cancelledPrint, clearPrint);
    return () => {
      window.removeEventListener("afterprint", clearPrint);
      window.removeEventListener(cancelledPrint, clearPrint);
    };
  }, []);

  return {
    exporting,
    ready,
    print,
    preparePrint,
    exportImage,
    flowRoot,
    printing,
    printPages,
  };
}
