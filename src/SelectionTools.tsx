import { useEffect, useRef, useState } from "react";
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Check,
  Link2,
  List,
  ListOrdered,
  Columns2,
  X,
} from "lucide-react";
import type { Kind, Line, LineAlignment } from "./flow";
import { changeMarkdownKind, markMarkdown, validLink } from "./formatting";
import type { TextMark } from "./formatting";
import { ColorControl } from "./ColorControl";
import { rangeOffsets, textRangeOf } from "./editorDom";
import {
  colorMarkdown,
  colorRichRange,
  cssColorHex,
  elementColor,
} from "./inlineColor";
export const paragraphOptions: { kind: Kind; label: string }[] = [
  { kind: "text", label: "正文" },
  { kind: "name", label: "一级标题" },
  { kind: "section", label: "二级标题" },
  { kind: "entry", label: "三级标题" },
  { kind: "h4", label: "四级标题" },
  { kind: "h5", label: "五级标题" },
  { kind: "h6", label: "六级标题" },
];
const alignmentOptions = [
  { value: "left", label: "左对齐", Icon: AlignLeft },
  { value: "center", label: "居中", Icon: AlignCenter },
  { value: "right", label: "右对齐", Icon: AlignRight },
] as const;

type Target =
  | {
      type: "md";
      element: HTMLTextAreaElement;
      source: string;
      start: number;
      end: number;
      ids: string[];
      x: number;
      y: number;
    }
  | {
      type: "rich";
      element: HTMLElement;
      range: Range;
      offsets: { start: number; end: number };
      ids: string[];
      x: number;
      y: number;
    };
export function SelectionTools({
  lines,
  onSource,
  onKind,
  onAlign,
  onColumns,
  onRichChange,
  defaultColor = "#171717",
}: {
  onRichChange?: () => void;
  lines: Line[];
  onSource: (
    source: string,
    start: number,
    end: number,
    focus?: boolean,
  ) => void;
  defaultColor?: string;
  onKind: (ids: string[], kind: Kind) => void;
  onAlign: (ids: string[], align?: LineAlignment) => void;
  onColumns: (id: string, count: number) => void;
}) {
  const [target, setTarget] = useState<Target | null>(null),
    saved = useRef<Target | null>(null),
    [linkOpen, setLinkOpen] = useState(false),
    [url, setUrl] = useState("https://"),
    [error, setError] = useState(""),
    [menu, setMenu] = useState<"alignment" | "columns" | null>(null);
  const colorOpen = useRef(false);
  const [textColor, setTextColor] = useState(defaultColor);
  const refs = useRef({ lines, linkOpen, defaultColor });
  refs.current = { lines, linkOpen, defaultColor };
  useEffect(() => {
    const refresh = () => {
      if (
        refs.current.linkOpen ||
        colorOpen.current ||
        document.activeElement?.closest(".selection-tools")
      )
        return;
      const active = document.activeElement;
      let next: Target | null = null;
      if (
        active instanceof HTMLTextAreaElement &&
        active.classList.contains("markdown-editor") &&
        active.selectionStart !== active.selectionEnd
      ) {
        const rect = active.getBoundingClientRect(),
          start = active.selectionStart,
          end = active.selectionEnd,
          first = active.value.slice(0, start).split("\n").length - 1,
          last = active.value.slice(0, end - 1).split("\n").length - 1;
        next = {
          type: "md",
          element: active,
          source: active.value,
          start,
          end,
          ids: refs.current.lines.slice(first, last + 1).map((l) => l.id),
          x: rect.x + rect.width / 2,
          y: Math.max(
            rect.y + 8,
            Math.min(
              rect.bottom - 60,
              rect.y + (first + 1) * 25 - active.scrollTop,
            ),
          ),
        };
      } else {
        const selection = window.getSelection();
        if (selection?.rangeCount && !selection.isCollapsed) {
          const range = selection.getRangeAt(0),
            anchor =
              selection.anchorNode instanceof Element
                ? selection.anchorNode
                : selection.anchorNode?.parentElement,
            el =
              anchor?.closest<HTMLElement>("[data-simple],[data-edit]") ||
              anchor?.closest<HTMLElement>(".simple-editor");
          if (el) {
            const selector =
                el.hasAttribute("data-simple") ||
                el.classList.contains("simple-editor")
                  ? "[data-simple]"
                  : "[data-edit]",
              idAttr =
                el.hasAttribute("data-simple") ||
                el.classList.contains("simple-editor")
                  ? "simple"
                  : "edit";
            const ids = Array.from(
              document.querySelectorAll<HTMLElement>(selector),
            )
              .filter((n) => range.intersectsNode(n))
              .map((n) => n.dataset[idAttr]!)
              .filter(Boolean);
            const rect = range.getBoundingClientRect();
            next = {
              type: "rich",
              element: el.closest<HTMLElement>(".simple-editor") || el,
              range: range.cloneRange(),
              offsets: rangeOffsets(
                el.closest<HTMLElement>(".simple-editor") || el,
                range,
              ),
              ids,
              x: rect.x + rect.width / 2,
              y: rect.y,
            };
          }
        }
      }
      if (
        !next ||
        next.element !== saved.current?.element ||
        next.ids.join() !== saved.current?.ids.join()
      )
        setMenu(null);
      saved.current = next;
      setTarget(next);
      if (next?.type === "rich") {
        const anchor =
          next.range.startContainer instanceof HTMLElement
            ? next.range.startContainer
            : next.range.startContainer.parentElement;
        setTextColor(
          anchor
            ? elementColor(
                anchor.closest<HTMLElement>(".inline-color") || anchor,
              ) ||
                cssColorHex(getComputedStyle(anchor).color) ||
                defaultColor
            : refs.current.defaultColor,
        );
      } else if (next) {
        const prefix = next.element.value.slice(0, next.start);
        setTextColor(
          /<span style="color:(#[a-f\d]{6})">[^<]*$/i.exec(prefix)?.[1] ||
            defaultColor,
        );
      }
    };
    document.addEventListener("selectionchange", refresh);
    document.addEventListener("select", refresh, true);
    document.addEventListener("pointerup", refresh);
    const hide = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenu(null);
        setTarget(null);
        setLinkOpen(false);
      }
    };
    document.addEventListener("keydown", hide);
    return () => {
      document.removeEventListener("selectionchange", refresh);
      document.removeEventListener("select", refresh, true);
      document.removeEventListener("pointerup", refresh);
      document.removeEventListener("keydown", hide);
    };
  }, []);
  const applyColor = (hex: string) => {
    const t = saved.current;
    if (!t) return;
    if (t.type === "md") {
      const result = colorMarkdown(t.source, t.start, t.end, hex);
      saved.current = {
        ...t,
        source: result.source,
        start: result.start,
        end: result.end,
      };
      if (result.source !== t.element.value)
        onSource(result.source, result.start, result.end, false);
    } else {
      const range = textRangeOf(
        t.element,
        t.offsets.start,
        t.offsets.end,
        true,
      );
      if (!range) return;
      const result = colorRichRange(t.element, range, hex);
      if (!result) return;
      saved.current = { ...t, range: result.range };
      if (t.element.classList.contains("simple-editor")) onRichChange?.();
      else
        result.rows.forEach((row) =>
          row.dispatchEvent(new Event("input", { bubbles: true })),
        );
    }
    setTextColor(hex);
  };
  const sourceAction = (next: {
    source: string;
    start: number;
    end: number;
  }) => {
    onSource(next.source, next.start, next.end);
    setTarget(null);
  };
  const mark = (mark: TextMark, link = "") => {
    const t = saved.current;
    if (!t) return;
    if (t.type === "md")
      sourceAction(markMarkdown(t.element.value, t.start, t.end, mark, link));
    else {
      t.element.focus({ preventScroll: true });
      const range = textRangeOf(
        t.element,
        t.offsets.start,
        t.offsets.end,
        true,
      );
      if (!range) return;
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      document.execCommand(
        (
          {
            bold: "bold",
            italic: "italic",
            underline: "underline",
            strike: "strikeThrough",
            link: "createLink",
          } as const
        )[mark],
        false,
        mark === "link" ? link : undefined,
      );
      if (t.element.classList.contains("simple-editor")) onRichChange?.();
    }
    setLinkOpen(false);
  };
  const changeKind = (kind: Kind) => {
    const t = saved.current;
    if (!t) return;
    if (t.type === "md")
      sourceAction(changeMarkdownKind(t.element.value, t.start, t.end, kind));
    else onKind(t.ids, kind);
    setMenu(null);
    setTarget(null);
  };
  const current = lines.find((l) => l.id === target?.ids[0])?.kind || "text";
  const selectedIds = new Set(target?.ids);
  const selected = target
    ? lines.filter((line) => selectedIds.has(line.id))
    : [];
  const aligned = (align?: LineAlignment) =>
    selected.length > 0 && selected.every((line) => line.align === align);
  const AlignmentIcon =
    alignmentOptions.find(({ value }) => aligned(value))?.Icon || AlignLeft;
  const selectAlignment = (align?: LineAlignment) => {
    if (saved.current) onAlign(saved.current.ids, align);
    setMenu(null);
  };
  return (
    <>
      {target && !linkOpen && (
        <div
          className="selection-tools"
          role="toolbar"
          aria-label="选中文字格式"
          style={{
            left: Math.max(
              8,
              Math.min(window.innerWidth - 540, target.x - 235),
            ),
            top: Math.max(70, Math.min(window.innerHeight - 70, target.y - 48)),
          }}
          onMouseDown={(e) => {
            if (
              !(e.target instanceof HTMLSelectElement) &&
              !(e.target as Element).closest(".color-popover")
            )
              e.preventDefault();
          }}
        >
          <select
            aria-label="文本类型"
            value={
              paragraphOptions.some((p) => p.kind === current)
                ? current
                : "text"
            }
            onChange={(e) => changeKind(e.target.value as Kind)}
          >
            {paragraphOptions.map((p) => (
              <option key={p.kind} value={p.kind}>
                {p.label}
              </option>
            ))}
          </select>
          <i />
          <button aria-label="加粗" title="加粗" onClick={() => mark("bold")}>
            <Bold size={16} />
          </button>
          <button aria-label="斜体" title="斜体" onClick={() => mark("italic")}>
            <Italic size={16} />
          </button>
          <button
            aria-label="下划线"
            title="下划线"
            onClick={() => mark("underline")}
          >
            <Underline size={16} />
          </button>
          <button
            aria-label="删除线"
            title="删除线"
            onClick={() => mark("strike")}
          >
            <Strikethrough size={16} />
          </button>
          <div className="columns-action">
            <button
              type="button"
              aria-label="行对齐"
              title="行对齐"
              aria-expanded={menu === "alignment"}
              aria-controls="selection-alignment"
              onClick={() => setMenu(menu === "alignment" ? null : "alignment")}
            >
              <AlignmentIcon size={16} />
            </button>
            {menu === "alignment" && (
              <div
                id="selection-alignment"
                role="group"
                aria-label="行对齐方式"
                className={
                  target.y > window.innerHeight - 150
                    ? "columns-menu alignment-menu opens-up"
                    : "columns-menu alignment-menu"
                }
              >
                {alignmentOptions.map(({ value, label, Icon }) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={aligned(value)}
                    onClick={() => selectAlignment(value)}
                  >
                    <Icon size={15} /> {label}
                    {aligned(value) && (
                      <Check size={14} className="alignment-check" />
                    )}
                  </button>
                ))}
                <button
                  type="button"
                  aria-pressed={aligned()}
                  onClick={() => selectAlignment()}
                >
                  跟随版式
                  {aligned() && <Check size={14} className="alignment-check" />}
                </button>
              </div>
            )}
          </div>
          <button
            aria-label="添加链接"
            title="添加链接"
            onClick={() => {
              setMenu(null);
              setLinkOpen(true);
              setUrl("https://");
              setError("");
            }}
          >
            <Link2 size={16} />
          </button>
          <ColorControl
            label="文字"
            value={textColor}
            defaultValue={defaultColor}
            presets
            onChange={applyColor}
            onOpenChange={(open) => {
              colorOpen.current = open;
              if (!open) {
                const t = saved.current;
                if (!t?.element.isConnected) return;
                t.element.focus({ preventScroll: true });
                if (t.type === "md")
                  t.element.setSelectionRange(t.start, t.end);
                else {
                  const range = textRangeOf(
                    t.element,
                    t.offsets.start,
                    t.offsets.end,
                    true,
                  );
                  if (!range) return;
                  const selection = getSelection();
                  selection?.removeAllRanges();
                  selection?.addRange(range);
                }
              }
            }}
          />
          <i />
          <button
            aria-label="有序列表"
            title="有序列表"
            onClick={() =>
              changeKind(current === "ordered" ? "text" : "ordered")
            }
          >
            <ListOrdered size={17} />
          </button>
          <button
            aria-label="无序列表"
            title="无序列表"
            onClick={() => changeKind(current === "bullet" ? "text" : "bullet")}
          >
            <List size={17} />
          </button>
          <div className="columns-action">
            <button
              aria-label="左右布局"
              title="左右布局"
              onClick={() => setMenu(menu === "columns" ? null : "columns")}
            >
              <Columns2 size={17} />
            </button>
            {menu === "columns" && (
              <div className="columns-menu">
                {[1, 2, 3].map((n) => (
                  <button
                    key={n}
                    onClick={() => {
                      if (target.ids[0]) onColumns(target.ids[0], n);
                      setMenu(null);
                      setTarget(null);
                    }}
                  >
                    {n === 1
                      ? "普通段落"
                      : n === 2
                        ? "左右两栏"
                        : "左 · 中 · 右三栏"}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      {linkOpen && (
        <div className="modal-backdrop">
          <form
            className="modal link-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="添加链接"
            onSubmit={(e) => {
              e.preventDefault();
              if (!validLink(url)) {
                setError("请输入有效的 http://、https:// 或 mailto: 链接。");
                return;
              }
              mark("link", url);
            }}
          >
            <div className="modal-heading">
              <h2>添加链接</h2>
              <button
                type="button"
                aria-label="关闭链接窗口"
                onClick={() => {
                  setLinkOpen(false);
                  setTarget(null);
                }}
              >
                <X size={18} />
              </button>
            </div>
            <label>
              链接地址
              <input
                aria-label="链接地址"
                autoFocus
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <button className="primary" type="submit">
              应用到选中文字
            </button>
          </form>
        </div>
      )}
    </>
  );
}
