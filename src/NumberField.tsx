import { Minus, Plus } from "lucide-react";
import { NumericInput } from "./interaction";

type NumberFieldProps = {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
};
export function NumberField({
  label,
  value,
  onChange,
  min = 0,
  max = 150,
  step = 1,
}: NumberFieldProps) {
  return (
    <label className="number-label">
      <span>{label}</span>
      <NumericInput
        label={label}
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={onChange}
      />
    </label>
  );
}

export function ToolbarStepper({
  label,
  value,
  onChange,
  min = 0,
  max = 150,
  step = 1,
}: NumberFieldProps) {
  const adjust = (direction: number) =>
    onChange(
      Math.min(
        max,
        Math.max(min, Number((value + direction * step).toFixed(2))),
      ),
    );
  return (
    <div
      className="toolbar-stepper"
      role="group"
      aria-label={label}
      title={label}
    >
      <button
        type="button"
        aria-label={`减小${label}`}
        disabled={value <= min}
        onClick={() => adjust(-1)}
      >
        <Minus size={11} />
      </button>
      <NumericInput
        label={label}
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={onChange}
      />
      <button
        type="button"
        aria-label={`增大${label}`}
        disabled={value >= max}
        onClick={() => adjust(1)}
      >
        <Plus size={11} />
      </button>
    </div>
  );
}
