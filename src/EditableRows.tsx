import { useLayoutEffect, useRef } from "react";
import { kindLabels } from "./flow";
import type { Line, Piece, Template, Settings } from "./flow";
import { lineHtml, editableText, rowStyle } from "./render";
import { cursorOffset, placeCursor } from "./editorDom";
import { holdDrag } from "./interaction";
import {
  applySourceContentStyle,
  sourceContentStyle,
  sourceFrameStyle,
} from "./freeform";
import type { SourceDesign } from "./freeform";

// Both editors must leave the DOM alone while the IME owns the selection.
function useRowInput(onChange: (text: string) => void) {
  const el = useRef<HTMLDivElement>(null),
    composing = useRef(false);
  const flush = () => {
    if (el.current && !composing.current) onChange(editableText(el.current));
  };
  return {
    el,
    composing,
    input: {
      onInput: flush,
      onCompositionStart: () => {
        composing.current = true;
      },
      onCompositionEnd: () => {
        composing.current = false;
        flush();
      },
    },
  };
}

export function SimpleInput({
  line,
  index,
  onChange,
  onFocus,
  onEnter,
  onSlash,
  onBackspace,
}: {
  line: Line;
  index: number;
  onChange: (value: string) => void;
  onFocus: () => void;
  onEnter: () => void;
  onSlash: () => void;
  onBackspace: () => void;
}) {
  const { el, composing, input } = useRowInput(onChange);
  const html = lineHtml(line);
  useLayoutEffect(() => {
    if (
      el.current &&
      !composing.current &&
      (editableText(el.current) !== line.text ||
        !!el.current.querySelector(":scope > .entry-cell") !==
          (line.kind === "entry" && line.text.includes(" | ")))
    ) {
      const offset = el.current.contains(
        window.getSelection()?.anchorNode || null,
      )
        ? cursorOffset(el.current)
        : null;
      el.current.innerHTML = html;
      if (offset !== null) placeCursor(el.current, offset);
    }
  }, [html, line]);
  return (
    <div
      ref={el}
      data-simple={line.id}
      tabIndex={0}
      data-order={line.order || 1}
      className={`simple-input simple-${line.kind}`}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label={`${kindLabels[line.kind]} ${index + 1}`}
      onFocus={onFocus}
      {...input}
      onKeyDown={(e) => {
        if (e.key === "/" && !line.text && !e.nativeEvent.isComposing) {
          e.preventDefault();
          onSlash();
          return;
        }
        if (
          e.key === "Backspace" &&
          !e.nativeEvent.isComposing &&
          (cursorOffset(e.currentTarget) === 0 ||
            !e.currentTarget.textContent) &&
          window.getSelection()?.isCollapsed
        ) {
          e.preventDefault();
          onBackspace();
          return;
        }
        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
          const range = window.getSelection()?.rangeCount
            ? window.getSelection()!.getRangeAt(0)
            : null;
          if (
            range &&
            (!e.currentTarget.contains(range.startContainer) ||
              !e.currentTarget.contains(range.endContainer))
          )
            return;
          e.preventDefault();
          if (e.shiftKey) document.execCommand("insertLineBreak");
          else onEnter();
        }
      }}
    />
  );
}
export function Editable({
  piece,
  stale,
  template,
  contact,
  settings,
  selected,
  armed,
  onSelect,
  onChange,
  onEnter,
  onRemove,
  onDrop,
  onMove,
  onBlur,
  ghost = false,
  flashing = false,
  allowDrop,
  design,
  freeMode = false,
  header = false,
}: {
  piece: Piece;
  stale: boolean;
  design?: SourceDesign;
  freeMode?: boolean;
  header?: boolean;
  template: Template;
  contact: boolean;
  settings: Settings;
  selected: boolean;
  armed: boolean;
  onSelect: () => void;
  onChange: (text: string) => void;
  onEnter: (row: HTMLElement) => void;
  onRemove: () => void;
  onDrop: (id: string) => void;
  onMove: (target: string, after: boolean) => void;
  onBlur: () => void;
  ghost?: boolean;
  flashing?: boolean;
  allowDrop: (lineId: string) => ((id: string) => boolean) | undefined;
}) {
  const { el, composing, input } = useRowInput(onChange);
  const renderedHtml = useRef("");
  const text = piece.line.text.slice(piece.start, piece.end);
  const html = lineHtml(piece.line, text, template);
  // Frame geometry changes independently of the editable text and inline tags.
  const tags = design?.tags;
  useLayoutEffect(() => {
    const row = el.current;
    // Keep the browser's edit intact until the new pagination is ready to read it.
    if (!row || stale || composing.current) return;
    if (
      (renderedHtml.current !== html && row.innerHTML !== html) ||
      editableText(row) !== text
    ) {
      const offset = document.activeElement === row ? cursorOffset(row) : null;
      row.innerHTML = html;
      if (offset !== null) placeCursor(row, offset);
    }
    renderedHtml.current = html;
    row.querySelectorAll<HTMLElement>("code").forEach((code, i) => {
      code.dataset.freeTag = String(i);
      code.removeAttribute("style");
      applySourceContentStyle(code, tags?.[i]);
    });
  }, [html, text, stale, tags, piece.line]);
  return (
    <div
      className={`paper-row ${ghost ? "ghost-row" : ""} ${selected ? "selected" : ""} ${armed ? "armed" : ""} ${flashing ? "flash-row" : ""}`}
      style={sourceFrameStyle(design)}
      data-preview={ghost ? "true" : undefined}
      onPointerDown={(e) => {
        if (!ghost && !freeMode)
          holdDrag(e, piece.line.id, onMove, 350, allowDrop(piece.line.id));
      }}
      data-line={piece.line.id}
      data-start={piece.start}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("application/x-resume-line")) {
          e.preventDefault();
          e.currentTarget.classList.add("drop-target");
        }
      }}
      onDragLeave={(e) => e.currentTarget.classList.remove("drop-target")}
      onDrop={(e) => {
        e.preventDefault();
        e.currentTarget.classList.remove("drop-target");
        onDrop(e.dataTransfer.getData("application/x-resume-line"));
      }}
    >
      <div
        ref={el}
        data-edit={piece.line.id}
        data-order={piece.line.order || 1}
        data-part={piece.start}
        data-end={piece.end}
        data-line-align={piece.line.align}
        role="textbox"
        aria-label={`简历${kindLabels[piece.line.kind]}：${piece.line.text.slice(0, 25)}`}
        contentEditable={!ghost}
        suppressContentEditableWarning
        className={`flow-row row-${piece.line.kind} ${contact ? "row-contact" : ""} ${piece.continued ? "continued" : ""} ${header ? "row-header" : ""}`}
        style={{
          ...rowStyle(piece.line, settings, piece.continued),
          ...sourceContentStyle(design),
        }}
        onFocus={onSelect}
        onClick={onSelect}
        {...input}
        onPaste={(e) => {
          e.preventDefault();
          document.execCommand(
            "insertText",
            false,
            e.clipboardData.getData("text/plain"),
          );
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter" && !e.shiftKey) {
            const selection = window.getSelection();
            if (
              selection?.rangeCount &&
              !e.currentTarget.contains(
                selection.getRangeAt(0).commonAncestorContainer,
              )
            )
              return;
            e.preventDefault();
            onEnter(e.currentTarget);
          }
          if (e.key === "Backspace" && !e.currentTarget.textContent) {
            e.preventDefault();
            onRemove();
          }
          if (e.key === "Escape") {
            e.currentTarget.blur();
            onBlur();
          }
        }}
      />
    </div>
  );
}
