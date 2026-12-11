import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { ColorControl } from "./ColorControl";
import type { Settings } from "./flow";
import { prepareResumeFont, resumeFontIds, resumeFonts } from "./resumeFonts";

export function ToolbarColors({
  value,
  defaultAccent,
  defaultColor,
  onChange,
  showLabels = true,
}: {
  value: Pick<Settings, "accent" | "color">;
  defaultAccent: string;
  defaultColor: string;
  onChange: (patch: Partial<Pick<Settings, "accent" | "color">>) => void;
  showLabels?: boolean;
}) {
  return (
    <div className="toolbar-colors">
      <ColorControl
        label="主题"
        showLabel={showLabels}
        value={value.accent}
        defaultValue={defaultAccent}
        presets
        onChange={(accent) => onChange({ accent })}
      />
      <ColorControl
        label="正文"
        showLabel={showLabels}
        value={value.color}
        defaultValue={defaultColor}
        onChange={(color) => onChange({ color })}
      />
    </div>
  );
}

export function ToolbarFont(props: Parameters<typeof ResumeFontSelect>[0]) {
  return (
    <span className="font-label">
      <ResumeFontSelect {...props} />
    </span>
  );
}

export function useFontPicker({
  value,
  scope,
  onChange,
  getText,
  onNotice,
}: {
  value: Settings["font"];
  scope: string;
  onChange: (font: Settings["font"]) => void;
  getText: () => string;
  onNotice: (message: string) => void;
}) {
  const [pending, setPending] = useState<Settings["font"] | null>(null);
  const generation = useRef(0);
  useLayoutEffect(() => {
    setPending(null);
    return () => {
      generation.current++;
    };
  }, [scope, value]);
  const selectFont = async (next: Settings["font"]) => {
    if (next === pending) return;
    const request = ++generation.current;
    if (next === value) {
      setPending(null);
      return;
    }
    setPending(next);
    try {
      const text = getText();
      await prepareResumeFont(next, text);
      if (request !== generation.current) return;
      const latest = getText();
      if (latest !== text) await prepareResumeFont(next, latest);
      if (request === generation.current) onChange(next);
    } catch {
      if (request === generation.current)
        onNotice(
          `「${resumeFonts[next].label}」加载失败，已保留当前字体。请检查网络后重试。`,
        );
    } finally {
      if (request === generation.current) setPending(null);
    }
  };
  return { value, pending, selectFont };
}

export type FontPicker = ReturnType<typeof useFontPicker>;

export function ResumeFontSelect({
  picker: { value, pending, selectFont },
  label,
}: {
  picker: FontPicker;
  label: string;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<CSSProperties | null>(null);
  const [activeFont, setActiveFont] = useState(value);
  const options = resumeFontIds.includes(value)
    ? resumeFontIds
    : [value, ...resumeFontIds];
  const activeIndex = Math.max(0, options.indexOf(activeFont));
  const open = position !== null;
  const optionId = (index: number) => `${id}-${index}`;

  function place() {
    const rect = trigger.current?.getBoundingClientRect();
    if (!rect) return;
    const below = window.innerHeight - rect.bottom - 8;
    const above = rect.top - 8;
    const up = below < 200 && above > below;
    setPosition({
      width: rect.width,
      left: rect.left,
      ...(up
        ? { bottom: window.innerHeight - rect.top }
        : { top: rect.bottom }),
      maxHeight: Math.min(288, up ? above : below),
    });
  }
  function openMenu() {
    setActiveFont(pending ?? value);
    place();
  }
  function pick(index: number) {
    setPosition(null);
    const font = options[index];
    if (font) void selectFont(font);
  }

  function revealOption(option: HTMLElement | null) {
    const list = menu.current;
    if (!list || !option) return;
    const row = option.getBoundingClientRect();
    const top = list.getBoundingClientRect().top + list.clientTop;
    const bottom = top + list.clientHeight;
    if (row.top < top) list.scrollTop += row.top - top;
    else if (row.bottom > bottom) list.scrollTop += row.bottom - bottom;
  }

  function moveActive(font: Settings["font"]) {
    setActiveFont(font);
    revealOption(document.getElementById(optionId(options.indexOf(font))));
  }

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !trigger.current?.contains(event.target) &&
        !menu.current?.contains(event.target)
      )
        setPosition(null);
    };
    const reposition = (event: Event) => {
      if (
        !(event.target instanceof Node) ||
        !menu.current?.contains(event.target)
      )
        place();
    };
    document.addEventListener("pointerdown", dismiss, true);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (open) revealOption(menu.current?.querySelector(".is-active") ?? null);
  }, [open]);

  return (
    <span className="resume-font-control">
      <button
        ref={trigger}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-label={label}
        aria-busy={!!pending}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? optionId(activeIndex) : undefined}
        title={pending ? `正在加载${resumeFonts[pending].label}` : label}
        onClick={() => (open ? setPosition(null) : openMenu())}
        onKeyDown={(event) => {
          if (event.key === "Tab") {
            setPosition(null);
          } else if (event.key === "Escape" && open) {
            event.preventDefault();
            event.stopPropagation();
            setPosition(null);
          } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!open) openMenu();
            else
              moveActive(
                options[
                  Math.max(
                    0,
                    Math.min(
                      options.length - 1,
                      activeIndex + (event.key === "ArrowDown" ? 1 : -1),
                    ),
                  )
                ],
              );
          } else if (open && (event.key === "Home" || event.key === "End")) {
            event.preventDefault();
            moveActive(options[event.key === "Home" ? 0 : options.length - 1]);
          } else if (open && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            pick(activeIndex);
          }
        }}
      >
        <span>{resumeFonts[value].label}</span>
        <ChevronDown size={13} />
      </button>
      {position &&
        createPortal(
          <div
            className="resume-font-menu"
            ref={menu}
            id={id}
            role="listbox"
            aria-label={label}
            style={position}
          >
            {options.map((font, index) => (
              <div
                key={font}
                id={optionId(index)}
                role="option"
                aria-selected={font === value}
                className={index === activeIndex ? "is-active" : undefined}
                onPointerMove={(event) => {
                  if (event.pointerType === "mouse") setActiveFont(font);
                }}
                onPointerDown={(event) => {
                  if (event.pointerType === "mouse") event.preventDefault();
                }}
                onClick={() => pick(index)}
              >
                <span title={resumeFonts[font].label}>
                  {resumeFonts[font].label}
                </span>
                {font === value && <Check size={13} aria-hidden="true" />}
              </div>
            ))}
          </div>,
          document.body,
        )}
      {pending && !open && (
        <span className="resume-font-loading" role="status">
          正在加载{resumeFonts[pending].label}
        </span>
      )}
    </span>
  );
}
