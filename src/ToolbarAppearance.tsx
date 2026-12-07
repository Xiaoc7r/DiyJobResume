import { ColorControl } from "./ColorControl";
import type { Settings } from "./flow";
import { isResumeFont, resumeFontIds, resumeFonts } from "./resumeFonts";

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

export function ToolbarFont({
  value,
  label,
  onChange,
}: Parameters<typeof ResumeFontSelect>[0]) {
  return (
    <label className="font-label">
      <ResumeFontSelect value={value} label={label} onChange={onChange} />
    </label>
  );
}

export function ResumeFontSelect({
  value,
  label,
  onChange,
}: {
  value: Settings["font"];
  label: string;
  onChange: (font: Settings["font"]) => void;
}) {
  const selected = resumeFonts[value];
  const localHint =
    "local" in selected
      ? `${selected.label}使用本机已安装的字体，缺失时自动使用备用字体。`
      : undefined;
  return (
    <select
      aria-label={label}
      aria-description={localHint}
      title={localHint ?? label}
      value={value}
      onChange={(event) => {
        const next = event.target.value;
        if (isResumeFont(next)) onChange(next);
      }}
    >
      {!resumeFontIds.includes(value) && (
        <option value={value} hidden>
          {selected.label}
        </option>
      )}
      {resumeFontIds.map((id) => (
        <option
          key={id}
          value={id}
          title={
            "local" in resumeFonts[id] ? "使用本机已安装的字体" : undefined
          }
        >
          {resumeFonts[id].label}
        </option>
      ))}
    </select>
  );
}
