import { useEffect, useRef, useState } from "react";
import type { ExportIssue } from "./productTools";

export const pdfDestinationHint =
  "请选择「另存为 PDF」，让链接可点击、文字可复制。";
const tipKey = "diyjobresume.pdfDestination.seen";

export function usePdfDestinationTip() {
  const [unseen, setUnseen] = useState(() => {
    if (!navigator.userAgent.includes("Windows NT")) return false;
    try {
      return localStorage.getItem(tipKey) !== "1";
    } catch {
      return true;
    }
  });
  return {
    unseen,
    acknowledge() {
      setUnseen(false);
      try {
        localStorage.setItem(tipKey, "1");
      } catch {
        // Keep the acknowledgement for this session when storage is blocked.
      }
    },
  };
}

export function ExportReview({
  issues,
  showDestinationTip,
  onClose,
  onLocate,
  onContinue,
  failure,
  diagnostic,
  onRetry,
  onBackup,
}: {
  issues: ExportIssue[];
  showDestinationTip: boolean;
  onClose: () => void;
  onLocate: (issue: ExportIssue) => void;
  onContinue: () => void;
  failure?: string;
  diagnostic?: string;
  onRetry: () => void;
  onBackup: () => void;
}) {
  const [copy, setCopy] = useState("复制诊断信息");
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panel.current
      ?.querySelector<HTMLButtonElement>(issues.length ? "button" : ".primary")
      ?.focus();
    return () => previous?.focus();
  }, [issues]);
  return (
    <div className="export-review-backdrop" onClick={onClose}>
      <section
        className={
          issues.length || failure ? "export-review" : "export-review pdf-tip"
        }
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-review-title"
        ref={panel}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") {
            e.preventDefault();
            onRetry();
            return;
          }
          if (e.key === "Escape") onClose();
          if (e.key !== "Tab") return;
          const buttons = [
            ...e.currentTarget.querySelectorAll<HTMLButtonElement>("button"),
          ];
          const next = e.shiftKey ? buttons.at(-1) : buttons[0];
          if (
            document.activeElement ===
            (e.shiftKey ? buttons[0] : buttons.at(-1))
          ) {
            e.preventDefault();
            next?.focus();
          }
        }}
      >
        <h2 id="export-review-title">
          {failure
            ? "导出准备失败"
            : issues.length
              ? "导出前，看看这几处"
              : "选择目标打印机"}
        </h2>
        {failure && <p role="alert">{failure}</p>}
        {showDestinationTip && !failure && (
          <div className="pdf-destination">
            <p>{pdfDestinationHint}</p>
            <p>Microsoft Print to PDF 可能会把整页转成图片。</p>
          </div>
        )}
        {issues.length > 0 && (
          <>
            <p>检查在本机完成，不会修改或上传简历。</p>
            <ul>
              {issues.map((issue, i) => (
                <li key={i}>
                  <span>{issue.message}</span>
                  {(issue.lineId || issue.page !== undefined) && (
                    <button onClick={() => onLocate(issue)}>查看位置</button>
                  )}
                </li>
              ))}
            </ul>
            <p className="export-note">
              这里只检查可见排版和未填写提示，不代表简历内容或招聘系统兼容性已通过审核。
            </p>
          </>
        )}
        {diagnostic && (
          <div className="pdf-diagnostic">
            <code>{diagnostic}</code>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(diagnostic);
                  setCopy("已复制");
                } catch {
                  setCopy("请手动选择诊断信息复制");
                }
              }}
            >
              {copy}
            </button>
          </div>
        )}
        <div className="export-review-actions">
          <button onClick={onClose}>
            {issues.length ? "返回修改" : "取消"}
          </button>
          {failure && <button onClick={onBackup}>下载可编辑备份</button>}
          {diagnostic && (
            <button className={failure ? "primary" : ""} onClick={onRetry}>
              重新导出
            </button>
          )}
          {!failure && (
            <button className="primary" onClick={onContinue}>
              {issues.length ? "仍然导出 PDF" : "继续导出"}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
