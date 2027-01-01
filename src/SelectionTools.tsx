import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Check,
  ChevronDown,
  Link2,
  Eye,
  Columns2,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type { Kind, Line, LineAlignment } from "./flow";
import { changeMarkdownKind, markMarkdown, validLink } from "./formatting";
import type { TextMark } from "./formatting";
import { toggleRichMark } from "./richMarks";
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
const textTypes = [
  ...paragraphOptions,
  { kind: "bullet", label: "无序列表" },
  { kind: "ordered", label: "有序列表" },
] satisfies typeof paragraphOptions;
const columnOptions = [
  { count: 1, label: "普通段落" },
  { count: 2, label: "左右两栏" },
  { count: 3, label: "左 · 中 · 右三栏" },
];

type Menu = "kind" | "alignment" | "columns";

function SelectionMenu({
  name,
  label,
  expanded,
  onToggle,
  trigger,
  options,
  position,
}: {
  name: Menu;
  label: string;
  expanded: boolean;
  onToggle: () => void;
  trigger: ReactNode;
  options: {
    label: string;
    selected?: boolean;
    icon?: ReactNode;
    apply: () => void;
  }[];
  position: { top: number; height: number; edge: number };
}) {
  const id = `selection-${name}`;
  const below = window.innerHeight - position.top - position.height - 12;
  const above = position.top - position.edge - 8;
  const opensUp = below < options.length * 28 + 10 && above > below;
  return (
    <div className={`selection-action selection-action-${name}`}>
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={expanded}
        aria-controls={id}
        onClick={onToggle}
      >
        {trigger}
      </button>
      {expanded && (
        <div
          id={id}
          role="group"
          aria-label={label}
          className={`selection-menu ${opensUp ? "opens-up" : ""}`}
          style={{ maxHeight: opensUp ? above : below }}
        >
          {options.map(({ label, selected, icon, apply }) => (
            <button
              key={label}
              type="button"
              aria-pressed={selected}
              onClick={apply}
            >
              {icon}
              {label}
              {selected && <Check size={13} className="selection-menu-check" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type Target = (
  | {
      type: "md";
      element: HTMLTextAreaElement;
      source: string;
      start: number;
      end: number;
      ids: string[];
    }
  | {
      type: "rich";
      element: HTMLElement;
      range: Range;
      offsets: { start: number; end: number };
      ids: string[];
    }
) & { x: number; top: number; bottom: number; edge: number };
export function SelectionTools({
  lines,
  onSource,
  onPreview,
  onKind,
  onAlign,
  onColumns,
  onOpenTypes,
  onRichChange,
  defaultColor = "#171717",
}: {
  onRichChange?: (rows?: HTMLElement[]) => void;
  lines: Line[];
  onSource: (
    source: string,
    start: number,
    end: number,
    focus?: boolean,
  ) => void;
  defaultColor?: string;
  onPreview?: (ids: string[]) => void;
  onKind: (ids: string[], kind: Kind) => void;
  onAlign: (ids: string[], align?: LineAlignment) => void;
  onColumns: (id: string, count: number) => void;
  onOpenTypes: () => void;
}) {
  const [target, setTarget] = useState<Target | null>(null),
    saved = useRef<Target | null>(null),
    [linkOpen, setLinkOpen] = useState(false),
    [url, setUrl] = useState("https://"),
    [error, setError] = useState(""),
    [menu, setMenu] = useState<Menu | null>(null);
  const colorOpen = useRef(false);
  const toolbar = useRef<HTMLDivElement>(null);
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
          last = active.value.slice(0, end - 1).split("\n").length - 1,
          top = Math.max(
            rect.top + 8,
            Math.min(
              rect.bottom - 25,
              rect.top + first * 25 - active.scrollTop,
            ),
          );
        next = {
          type: "md",
          element: active,
          source: active.value,
          start,
          end,
          ids: refs.current.lines.slice(first, last + 1).map((l) => l.id),
          x: rect.x + rect.width / 2,
          top,
          bottom: top + 25,
          edge: rect.top,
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
            const rect =
              range.getClientRects()[0] ?? range.getBoundingClientRect();
            const surface = el.closest(".simple-editor, .paper-workspace");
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
              top: rect.top,
              bottom: rect.bottom,
              edge: surface?.getBoundingClientRect().top ?? 0,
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
    return () => {
      document.removeEventListener("selectionchange", refresh);
      document.removeEventListener("select", refresh, true);
      document.removeEventListener("pointerup", refresh);
    };
  }, []);
  useEffect(() => {
    if (!target && !linkOpen) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || colorOpen.current) return;
      if (menu) {
        toolbar.current
          ?.querySelector<HTMLButtonElement>(
            `.selection-action-${menu} > button`,
          )
          ?.focus({ preventScroll: true });
        setMenu(null);
        return;
      }
      setTarget(null);
      setLinkOpen(false);
    };
    const reposition = () => {
      if (colorOpen.current) return;
      setMenu(null);
      setTarget(null);
    };
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", reposition);
    return () => {
      document.removeEventListener("keydown", escape);
      window.removeEventListener("resize", reposition);
    };
  }, [target, linkOpen, menu]);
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
      if (t.element.classList.contains("simple-editor"))
        onRichChange?.(result.rows);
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
      if (mark === "link") {
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        document.execCommand("createLink", false, link);
        if (t.element.classList.contains("simple-editor")) onRichChange?.();
      } else {
        const rows = toggleRichMark(t.element, range, mark);
        if (t.element.classList.contains("simple-editor")) onRichChange?.(rows);
        if (t.element.hasAttribute("data-edit"))
          t.element.dispatchEvent(new Event("input", { bubbles: true }));
      }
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
  const currentLine = lines.find((line) => line.id === target?.ids[0]);
  const current = currentLine?.kind || "text";
  const currentType = textTypes.find(({ kind }) => kind === current);
  const currentColumns =
    currentLine?.kind === "entry" ? currentLine.text.split(" | ").length : 1;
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
  const toggleMenu = (name: Menu) => setMenu(menu === name ? null : name);
  const fullWidth = onPreview ? 436 : 400;
  const toolbarWidth = Math.min(fullWidth, window.innerWidth - 16);
  const toolbarHeight = toolbarWidth < fullWidth ? 70 : 37;
  const edge = Math.max(0, target?.edge ?? 0);
  const above = (target?.top ?? 0) - toolbarHeight - 8;
  const below = (target?.bottom ?? 0) + 8;
  const toolbarTop = Math.max(
    8,
    Math.min(
      window.innerHeight - toolbarHeight - 8,
      above >= edge ? above : below,
    ),
  );
  const menuPosition = { top: toolbarTop, height: toolbarHeight, edge };
  return (
    <>
      {target && !linkOpen && (
        <div
          ref={toolbar}
          className="selection-tools"
          role="toolbar"
          aria-label="选中文字格式"
          style={{
            left: Math.max(
              8,
              Math.min(
                window.innerWidth - toolbarWidth - 8,
                target.x - toolbarWidth / 2,
              ),
            ),
            top: toolbarTop,
            width: toolbarWidth,
          }}
          onMouseDown={(e) => {
            if (!(e.target as Element).closest(".color-popover"))
              e.preventDefault();
          }}
        >
          <div className="selection-group">
            <SelectionMenu
              name="kind"
              label="文本类型"
              expanded={menu === "kind"}
              onToggle={() => toggleMenu("kind")}
              trigger={
                <>
                  {currentType?.label || "正文"} <ChevronDown size={12} />
                </>
              }
              options={textTypes.map(({ kind, label }) => ({
                label,
                selected: kind === current,
                apply: () => changeKind(kind),
              }))}
              position={menuPosition}
            />
            <button aria-label="加粗" title="加粗" onClick={() => mark("bold")}>
              <Bold size={16} />
            </button>
            <button
              aria-label="斜体"
              title="斜体"
              onClick={() => mark("italic")}
            >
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
              showLabel={false}
              value={textColor}
              defaultValue={defaultColor}
              presets
              onChange={applyColor}
              onOpenChange={(open) => {
                colorOpen.current = open;
                if (open) setMenu(null);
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
          </div>
          {toolbarWidth === fullWidth && <i aria-hidden="true" />}
          <div className="selection-group">
            <button
              type="button"
              aria-label="间距与字号"
              title="间距与字号"
              onClick={() => {
                setMenu(null);
                setTarget(null);
                onOpenTypes();
              }}
            >
              <SlidersHorizontal size={16} />
            </button>
            <SelectionMenu
              name="alignment"
              label="行对齐"
              expanded={menu === "alignment"}
              onToggle={() => toggleMenu("alignment")}
              trigger={<AlignmentIcon size={16} />}
              options={[
                ...alignmentOptions.map(({ value, label, Icon }) => ({
                  label,
                  icon: <Icon size={14} />,
                  selected: aligned(value),
                  apply: () => selectAlignment(value),
                })),
                {
                  label: "跟随版式",
                  selected: aligned(),
                  apply: () => selectAlignment(),
                },
              ]}
              position={menuPosition}
            />
            <SelectionMenu
              name="columns"
              label="左右布局"
              expanded={menu === "columns"}
              onToggle={() => toggleMenu("columns")}
              trigger={<Columns2 size={16} />}
              options={columnOptions.map(({ count, label }) => ({
                label,
                selected: count === currentColumns,
                apply: () => {
                  if (target.ids[0]) onColumns(target.ids[0], count);
                  setMenu(null);
                  setTarget(null);
                },
              }))}
              position={menuPosition}
            />
            {onPreview && (
              <button
                aria-label="局部修改预览"
                title="预览所选行的修改"
                onClick={() => {
                  setTarget(null);
                  setMenu(null);
                  onPreview(target.ids);
                }}
              >
                <Eye size={16} />
              </button>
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
