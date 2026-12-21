import { useRef } from "react";

interface KnobProps {
  label: string;
  /** Normalized value 0..1. */
  value: number;
  /** Text shown under the knob. */
  display: string;
  onChange: (value: number) => void;
  /** Value restored on double-click, when given. */
  defaultValue?: number;
  /** Label colour (the faceplate panel decides). */
  labelClassName?: string;
  /** Optional inline colour for label + value (panel text colour). */
  textColor?: string;
  size?: number;
}

const MIN_ANGLE = -135;
const MAX_ANGLE = 135;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/**
 * Rotary knob: drag vertically (or use the mouse wheel) to change the
 * value; the indicator sweeps -135deg..+135deg with tick marks.
 */
export function Knob({
  label,
  value: rawValue,
  display,
  onChange,
  defaultValue,
  labelClassName = "text-neutral-500",
  textColor,
  size = 56,
}: KnobProps) {
  const value = clamp01(rawValue ?? 0);
  const drag = useRef<{ startY: number; startValue: number } | null>(null);
  const angle = MIN_ANGLE + value * (MAX_ANGLE - MIN_ANGLE);

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startY: event.clientY, startValue: value };
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const delta = (drag.current.startY - event.clientY) / 160;
    onChange(clamp01(drag.current.startValue + delta));
  }

  function endDrag() {
    drag.current = null;
  }

  function onWheel(event: React.WheelEvent<HTMLDivElement>) {
    event.preventDefault();
    const step = event.deltaY < 0 ? 0.02 : -0.02;
    onChange(clamp01(value + step));
  }

  const ticks = Array.from({ length: 11 }, (_, index) => {
    const tickAngle = MIN_ANGLE + (index / 10) * (MAX_ANGLE - MIN_ANGLE);
    return (
      <line
        key={index}
        x1={size / 2}
        y1={3}
        x2={size / 2}
        y2={index % 5 === 0 ? 9 : 7}
        stroke="currentColor"
        strokeWidth={index % 5 === 0 ? 1.4 : 0.8}
        opacity={0.55}
        transform={`rotate(${tickAngle} ${size / 2} ${size / 2})`}
      />
    );
  });

  return (
    <div className="flex flex-col items-center gap-1">
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={Number(value.toFixed(3))}
        title={`${label}: ${display} (drag, wheel, double-click to reset)`}
        className="cursor-ns-resize touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-full"
        style={{ width: size, height: size }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onWheel={onWheel}
        onDoubleClick={() => {
          if (defaultValue !== undefined) onChange(clamp01(defaultValue));
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowUp" || event.key === "ArrowRight") {
            event.preventDefault();
            onChange(clamp01(value + 0.02));
          } else if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
            event.preventDefault();
            onChange(clamp01(value - 0.02));
          }
        }}
      >
        <svg width={size} height={size} className="text-neutral-400">
          {ticks}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={size * 0.36}
            fill="#1c1c1e"
            stroke="#000"
            strokeWidth={1}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={size * 0.36}
            fill="none"
            stroke="rgba(255,255,255,0.18)"
            strokeWidth={1}
          />
          <g transform={`rotate(${angle} ${size / 2} ${size / 2})`}>
            <line
              x1={size / 2}
              y1={size / 2 - size * 0.36 + 4}
              x2={size / 2}
              y2={size / 2 - size * 0.14}
              stroke="#f5f5f4"
              strokeWidth={2.4}
              strokeLinecap="round"
            />
          </g>
          <circle cx={size / 2} cy={size / 2} r={2.5} fill="#0a0a0a" />
        </svg>
      </div>
      <div className="text-center leading-tight" style={{ color: textColor }}>
        <div className={`text-[10px] font-medium tracking-wide ${labelClassName}`}>
          {label}
        </div>
        <div
          className={`font-mono text-[10px] ${textColor ? "" : "text-neutral-400"}`}
        >
          {display}
        </div>
      </div>
    </div>
  );
}
