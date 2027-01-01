import { useState } from "react";
import {
  exceedsTextLimit,
  parseMarkdown,
  toMarkdown,
  type Resume,
} from "./flow";
export function changedRows(before: Resume, after: Resume) {
  const rows = new Map(before.lines.map((line) => [line.id, line]));
  return after.lines
    .filter((line) => {
      const prev = rows.get(line.id);
      return (
        !prev ||
        prev.text !== line.text ||
        prev.kind !== line.kind ||
        prev.align !== line.align
      );
    })
    .map((l) => l.id);
}
function RevisionInput({
  original,
  range: [start, end],
  update,
  onInvalid,
}: {
  onInvalid: () => void;
  original: Resume;
  range: [number, number];
  update: (next: Resume, ids: string[]) => void;
}) {
  const [error, setError] = useState("");
  const selected = original.lines.slice(start, end);
  return (
    <label className="revision-input">
      局部预览 · 编辑所选行，支持 Markdown
      <textarea
        aria-label="预览所选行"
        autoFocus
        rows={2}
        defaultValue={toMarkdown(selected)}
        onChange={(e) => {
          try {
            const replacement = parseMarkdown(e.target.value, selected);
            const lines = [
              ...original.lines.slice(0, start),
              ...replacement,
              ...original.lines.slice(end),
            ];
            if (exceedsTextLimit(lines)) throw new Error("修改过长，请精简。");
            update(
              { ...original, lines },
              replacement.map((l) => l.id),
            );
            setError("");
          } catch (err) {
            onInvalid();
            setError((err as Error).message);
          }
        }}
      />
      {error && <strong role="alert">{error}</strong>}
    </label>
  );
}

export interface Preview {
  key: string;
  doc: Resume;
  ids: string[];
  label: string;
  kind?: "agent" | "paint" | "revision";
  range?: [number, number];
  invalid?: boolean;
}
export function PreviewBanner({
  preview,
  doc,
  setPreview,
  confirmPreview,
  cancelPreview,
}: {
  preview: Preview;
  doc: Resume;
  setPreview: (value: Preview) => void;
  confirmPreview: () => void;
  cancelPreview: () => void;
}) {
  return (
    <div className="preview-banner" role="status">
      <span>
        {preview.kind === "revision" && preview.range ? (
          <RevisionInput
            key={preview.range.join("-")}
            original={doc}
            range={preview.range}
            onInvalid={() => setPreview({ ...preview, invalid: true })}
            update={(next, ids) =>
              setPreview({
                ...preview,
                doc: next,
                ids,
                invalid: false,
              })
            }
          />
        ) : preview.kind === "paint" ? (
          <b>格式预览 · 确认后应用到目标行</b>
        ) : (
          <>
            <b>{preview.kind === "agent" ? "排版预览" : "插入预览"}</b>{" "}
            {preview.label}
            {preview.kind === "agent"
              ? "。确认后才会写入简历。"
              : "。单击固定预览，双击卡片直接加入。"}
          </>
        )}
      </span>
      <button disabled={preview.invalid} onClick={confirmPreview}>
        {preview.kind === "agent" ? "接受" : "确认应用"}
      </button>
      <button onClick={cancelPreview}>
        {preview.kind === "agent" ? "不接受" : "取消"}
      </button>
    </div>
  );
}
