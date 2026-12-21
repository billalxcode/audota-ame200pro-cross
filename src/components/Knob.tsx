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
  /** Hardware knob finish. Gold panels use ivory knobs, modern panels black. */
  finish?: "ivory" | "black";
}

const MIN_ANGLE = -135;
const MAX_ANGLE = 135;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/**
 * Rotary knob styled like amp hardware: drag vertically (or use the mouse
 * wheel) to change the value; the pointer sweeps -135deg..+135deg with tick
 * marks around the skirt.
 */
export function Knob({
  label,
  value: rawValue,
  display,
  onChange,
  defaultValue,
  labelClassName = "",
  textColor,
  size = 48,
  finish = "ivory",
}: KnobProps) {
  const value = clamp01(rawValue ?? 0);
  const drag = useRef<{ startY: number; startValue: number } | null>(null);
  const angle = MIN_ANGLE + value * (MAX_ANGLE - MIN_ANGLE);
  const c = size / 2;
  const bodyR = size * 0.32;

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
        x1={c}
        y1={2}
        x2={c}
        y2={index % 5 === 0 ? 6 : 4}
        stroke="currentColor"
        strokeWidth={index % 5 === 0 ? 1.2 : 0.7}
        opacity={0.6}
        transform={`rotate(${tickAngle} ${c} ${c})`}
      />
    );
  });

  const ivory = finish === "ivory";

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
        className="at-focus cursor-ns-resize touch-none select-none rounded-full"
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
        <svg width={size} height={size} className="overflow-visible" style={{ color: textColor ?? "#a3a3a3" }}>
          {ticks}
          {/* skirt shadow */}
          <circle cx={c} cy={c + 1.5} r={bodyR + 2} fill="rgba(0,0,0,0.45)" />
          {/* skirt */}
          <circle
            cx={c}
            cy={c}
            r={bodyR + 2}
            fill={ivory ? "#141414" : "#0c0c0c"}
            stroke="rgba(0,0,0,0.8)"
            strokeWidth={1}
          />
          {/* knob body */}
          <circle
            cx={c}
            cy={c}
            r={bodyR}
            fill={ivory ? "url(#knob-ivory)" : "url(#knob-black)"}
            stroke="rgba(0,0,0,0.55)"
            strokeWidth={0.8}
          />
          <defs>
            <radialGradient id="knob-ivory" cx="38%" cy="30%" r="75%">
              <stop offset="0%" stopColor="#fbf6e8" />
              <stop offset="55%" stopColor="#e9dfc6" />
              <stop offset="100%" stopColor="#bfb292" />
            </radialGradient>
            <radialGradient id="knob-black" cx="38%" cy="30%" r="75%">
              <stop offset="0%" stopColor="#4a4a4a" />
              <stop offset="55%" stopColor="#2a2a2a" />
              <stop offset="100%" stopColor="#101010" />
            </radialGradient>
          </defs>
          {/* pointer */}
          <g transform={`rotate(${angle} ${c} ${c})`}>
            <line
              x1={c}
              y1={c - bodyR + 1}
              x2={c}
              y2={c - bodyR * 0.25}
              stroke={ivory ? "#191919" : "#f0ead8"}
              strokeWidth={2.2}
              strokeLinecap="round"
            />
          </g>
          <circle cx={c} cy={c} r={1.6} fill={ivory ? "#2a2a2a" : "#d8d2c0"} />
        </svg>
      </div>
      <div className="text-center leading-tight" style={{ color: textColor }}>
        <div className={`at-label text-[9px] font-medium ${labelClassName}`}>
          {label}
        </div>
        <div className="font-mono text-[9px] tabular-nums opacity-70">
          {display}
        </div>
      </div>
    </div>
  );
}
