import { afterPaint } from "./interaction";
import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { Resume } from "./flow";
import type { FreeStudioApi } from "./FreeStudio";
import { checkContent, checkRendered } from "./productTools";
import type { ExportIssue } from "./productTools";
import { DocumentChanged, printResume } from "./exportName";
import { verifyPrintFonts } from "./resumeFonts";
import { usePdfDestinationTip } from "./ExportReview";

const stages = {
  CANVAS: [
    "准备画布…",
    "画布还没准备好。请等页面显示完整后再试，或返回简单编辑。",
  ],
  LAYER: [
    "加载图层…",
    "部分图标或装饰未能加载。请检查网络后重试，以免导出的简历缺少内容。",
  ],
  FONT: [
    "检查字体…",
    "部分字体未能按时加载，字形、换行或页数可能变化。请检查网络后重试。",
  ],
  IMAGE: ["检查图片…", "有图片未能加载。请重新上传对应图片或重试。"],
  LAYOUT: [
    "检查排版…",
    "未能确认页面完整，已暂停导出。请等排版稳定后重试，仍有问题可先下载备份。",
  ],
  PRINT: [
    "打开打印…",
    "无法打开打印窗口。请检查浏览器是否允许打印，或使用电脑版 Chrome、Edge 重试。",
  ],
} as const;
type Stage = keyof typeof stages;
const modes = {
  simple: "简单编辑",
  md: "Markdown",
  free: "自由模式",
  maker: "模板制造",
};
type Mode = keyof typeof modes;
interface Options {
  mode: Mode;
  activeId: string;
  doc: RefObject<Resume>;
  workspace: RefObject<HTMLElement | null>;
  freeApi: RefObject<FreeStudioApi | null>;
  prepareArtwork: () => Promise<unknown>;
  cancelPreview: () => void;
  onNotice: (message: string) => void;
  dismissNotice: () => void;
  saveFailed: RefObject<boolean>;
  pageCount: number;
}
type Review = { issues: ExportIssue[]; diagnostic?: string; failure?: string };

class ExportTimeout extends Error {
  constructor(readonly ms: number) {
    super("Export step timed out");
  }
}
const resourceTimeout = 15_000;

function diagnostics(
  stage: Stage,
  mode: Mode,
  pages: number,
  failed: boolean,
  error?: unknown,
) {
  const ua = navigator.userAgent;
  const browser =
    ua.match(/Edg\/\d+/)?.[0] ??
    ua.match(/(?:Chrome|Firefox|CriOS|Version)\/\d+/)?.[0] ??
    "未知";
  const system =
    ua.match(/Windows|Android|iPhone|iPad|Macintosh|Linux/)?.[0] ?? "未知";
  return [
    "DiyJobResume · PDF-" + stage,
    ...(error instanceof ExportTimeout
      ? ["等待超时 · " + error.ms / 1000 + " 秒"]
      : []),
    modes[mode] + " · " + pages + " 页",
    browser + " · " + system,
    failed ? "本机保存失败" : "未检测到保存错误",
  ].join("\n");
}
function limited<T>(task: Promise<T>, ms: number, signal: AbortSignal) {
  let timer: ReturnType<typeof setTimeout>;
  let abort: () => void;
  return Promise.race([
    task,
    new Promise<never>((_, reject) => {
      abort = () => reject(new DocumentChanged());
      timer = setTimeout(() => reject(new ExportTimeout(ms)), ms);
      if (signal.aborted) abort();
      else signal.addEventListener("abort", abort, { once: true });
    }),
  ]).finally(() => {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  });
}
export function usePdfExport(options: Options) {
  const tip = usePdfDestinationTip();
  const latest = useRef(options);
  latest.current = options;
  const running = useRef<{
    source: Resume;
    mode: Mode;
    id: string;
    controller: AbortController;
  } | null>(null);
  const currentDoc = options.doc.current;
  useEffect(() => {
    const job = running.current;
    if (
      job &&
      (currentDoc !== job.source ||
        options.mode !== job.mode ||
        options.activeId !== job.id)
    )
      job.controller.abort();
  }, [currentDoc, options.mode, options.activeId]);
  const [progress, setProgress] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [failureRecord, setFailureRecord] = useState<{
    id: string;
    review: Review;
  }>();
  const lastFailure =
    failureRecord?.id === options.activeId ? failureRecord.review : null;
  const record = (review: Review) =>
    setFailureRecord({ id: options.activeId, review });
  const close = () => setReview(null);
  async function request(accepted?: ExportIssue[]) {
    if (running.current || options.mode === "maker") return;
    const { mode, doc, freeApi, workspace } = options;
    const free = mode === "free";
    const controller = new AbortController();
    const wait = <T>(task: Promise<T>, ms = resourceTimeout) =>
      limited(task, ms, controller.signal);
    let stage: Stage = free ? "CANVAS" : "LAYOUT";
    let slow = false;
    const progressTimer = setTimeout(() => {
      slow = true;
      setProgress(stages[stage][0]);
    }, 700);
    const enter = (next: Stage) => {
      stage = next;
      if (slow) setProgress(stages[next][0]);
    };
    setProgress("准备导出…");
    close();
    options.dismissNotice();
    let prepared:
      | Awaited<ReturnType<FreeStudioApi["preparePrint"]>>
      | undefined;
    let printing = false;
    let source = doc.current;
    try {
      (document.activeElement as HTMLElement)?.blur();
      options.cancelPreview();
      if (free) freeApi.current?.flush();
      source = doc.current;
      running.current = { source, mode, id: options.activeId, controller };
      const assertCurrent = () => {
        if (
          controller.signal.aborted ||
          latest.current.mode !== mode ||
          doc.current !== source
        )
          throw new DocumentChanged();
        prepared?.assertCurrent();
      };
      const waitForLayout = async () => {
        enter("LAYOUT");
        await wait(afterPaint(), 3500);
        assertCurrent();
      };
      await waitForLayout();
      if (free && !freeApi.current?.ready()) {
        enter("CANVAS");
        const end = performance.now() + resourceTimeout;
        while (!freeApi.current?.ready()) {
          if (performance.now() > end) throw new ExportTimeout(resourceTimeout);
          await new Promise((resolve) => setTimeout(resolve, 100));
          assertCurrent();
        }
      }
      enter("FONT");
      const acceptedFont = accepted?.some(
        (issue) => issue.message === stages.FONT[1],
      );
      // Share outstanding preview requests and give both resources one window
      // to finish. A slow font must not hide a failed decoration.
      const fonts = acceptedFont
        ? Promise.resolve()
        : wait(
            verifyPrintFonts(
              source.settings.font,
              source.templateStyle?.slots,
              () => source.lines.map((line) => line.text).join(""),
            ),
          );
      const [fontIssue] = await Promise.all([
        fonts
          .catch((error: unknown) => ({ error }))
          .finally(() => {
            if (!controller.signal.aborted) enter("LAYER");
          }),
        wait(latest.current.prepareArtwork()).catch((error: unknown) => {
          enter("LAYER");
          throw error;
        }),
      ]);
      assertCurrent();
      await waitForLayout();
      if (free) {
        if (!freeApi.current?.ready()) throw new DocumentChanged();
        enter("LAYER");
        prepared = await wait(freeApi.current.preparePrint(controller.signal));
        await waitForLayout();
      }
      enter("LAYOUT");
      const root = prepared?.root ?? workspace.current;
      if (!root) throw new DocumentChanged();
      const count = root.querySelectorAll(".resume-paper").length;
      const standalone = free && source.freeform?.base !== "flow";
      const renderedPages = standalone
        ? root.querySelectorAll(":scope > article").length
        : count;
      const expectedPages = standalone
        ? source.freeform?.pages.length
        : latest.current.pageCount;
      if (!renderedPages || renderedPages !== expectedPages)
        throw new Error("paper");
      const issues = count ? checkContent(source, count) : [];
      enter("IMAGE");
      let imageError: unknown;
      const waiting = [
        ...root.querySelectorAll<HTMLImageElement>(".resume-paper img"),
      ].filter((img) => !img.complete);
      if (waiting.length) {
        try {
          await wait(Promise.all(waiting.map((img) => img.decode())), 4000);
        } catch (error) {
          imageError = error;
        }
      }
      assertCurrent();
      enter("LAYOUT");
      issues.push(...checkRendered(root));
      const problem = fontIssue
        ? "FONT"
        : issues.some((issue) => issue.imageFailed)
          ? "IMAGE"
          : undefined;
      if (fontIssue) issues.push({ message: stages.FONT[1] });
      const unconfirmed = issues.some(
        (issue) =>
          !accepted?.some(
            (old) =>
              old.message === issue.message &&
              old.page === issue.page &&
              old.lineId === issue.lineId,
          ),
      );
      if (unconfirmed || (!accepted && tip.unseen)) {
        const report = {
          issues,
          diagnostic:
            problem &&
            diagnostics(
              problem,
              mode,
              latest.current.pageCount,
              options.saveFailed.current,
              fontIssue ? fontIssue.error : imageError,
            ),
        };
        if (problem) record(report);
        setReview(report);
        return;
      }
      enter("PRINT");
      printResume(source.name);
      printing = true;
      setFailureRecord(undefined);
    } catch (error) {
      if (
        error instanceof DocumentChanged ||
        mode !== latest.current.mode ||
        source !== doc.current ||
        options.activeId !== latest.current.activeId
      ) {
        options.onNotice(new DocumentChanged().message);
        return;
      }
      const report = {
        issues: [],
        failure: stages[stage][1],
        diagnostic: diagnostics(
          stage,
          mode,
          latest.current.pageCount,
          options.saveFailed.current,
          error,
        ),
      };
      record(report);
      setReview(report);
    } finally {
      clearTimeout(progressTimer);
      controller.abort();
      if (!printing) prepared?.clear();
      running.current = null;
      setProgress("");
    }
  }
  return {
    progress,
    review,
    close,
    request,
    lastFailure,
    reopen: () => setReview(lastFailure),
    showTip: tip.unseen,
    proceed: () => {
      if (tip.unseen) tip.acknowledge();
      void request(review?.issues);
    },
  };
}
