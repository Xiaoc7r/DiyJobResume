import { useLayoutEffect, useRef, useState } from "react";
import { ColorControl } from "./ColorControl";
import type { Settings } from "./flow";
import {
  isResumeFont,
  prepareResumeFont,
  resumeFontIds,
  resumeFonts,
} from "./resumeFonts";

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
    <label className="font-label">
      <ResumeFontSelect {...props} />
    </label>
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
    const request = ++generation.current;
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
  return (
    <span className="resume-font-control">
      <select
        aria-label={label}
        aria-busy={!!pending}
        title={pending ? `正在加载${resumeFonts[pending].label}` : label}
        value={value}
        onChange={(event) => {
          const next = event.target.value;
          if (isResumeFont(next)) void selectFont(next);
        }}
      >
        {!resumeFontIds.includes(value) && (
          <option value={value} hidden>
            {resumeFonts[value].label}
          </option>
        )}
        {resumeFontIds.map((id) => (
          <option key={id} value={id}>
            {resumeFonts[id].label}
          </option>
        ))}
      </select>
      {pending && (
        <span className="resume-font-loading" role="status">
          正在加载{resumeFonts[pending].label}
        </span>
      )}
    </span>
  );
}
