import { useRef } from "react";

import type { EffectDto } from "../bindings";
import {
  effectDef,
  effectToneSetting,
  paramLabel,
  paramToUi,
  uiToParam,
  type EffectParamDef,
} from "../catalogs";
import { useDeviceStore } from "../store/device";
import { Knob } from "./Knob";

interface FilterStyle {
  /** Printed model name. */
  label: string;
  /** Small brand line above it. */
  subLabel: string;
  body: string;
  text: string;
  accent: string;
  led: string;
  /** Wah-style rocker pedal. */
  treadle?: boolean;
  /** Extra pedal-base colour under the treadle. */
  base?: string;
}

function filterStyle(effectIndex: number): FilterStyle {
  switch (effectIndex) {
    case 1300: // EHX Q-Tron envelope filter
      return {
        label: "Q Point",
        subLabel: "ENVELOPE FILTER",
        body: "linear-gradient(180deg,#6d7a72,#3d4843 60%,#2a332f)",
        text: "#eef4f0",
        accent: "#e78a2e",
        led: "#ff8a2a",
      };
    case 1301: // Dynamic wah (pick attack)
      return {
        label: "Dynamic Wah",
        subLabel: "AUTO WAH",
        body: "linear-gradient(180deg,#4b4a6a,#2c2b42 65%,#1c1b2c)",
        text: "#eceaf6",
        accent: "#9aa0ff",
        led: "#8fa2ff",
      };
    case 1302: // Vox V846
      return {
        label: "V846",
        subLabel: "VOX WAH",
        body: "linear-gradient(180deg,#d9d9d6,#a9a9a4)",
        base: "linear-gradient(180deg,#8d8d88,#5b5b57)",
        text: "#1d1d1b",
        accent: "#2b2b2b",
        led: "#ef4444",
        treadle: true,
      };
    case 1303: // Dunlop Cry Baby
      return {
        label: "Cry Baby",
        subLabel: "DUNLOP",
        body: "linear-gradient(180deg,#2b2b2b,#141414)",
        base: "linear-gradient(180deg,#1f1f1f,#0c0c0c)",
        text: "#f2ede2",
        accent: "#d7b65a",
        led: "#ef4444",
        treadle: true,
      };
    case 1304: // Dunlop Cry Baby Fasel 310
      return {
        label: "Fasel 310",
        subLabel: "CRY BABY",
        body: "linear-gradient(180deg,#8e1f1f,#4d0f0f)",
        base: "linear-gradient(180deg,#3a1010,#1c0707)",
        text: "#f7e9e0",
        accent: "#e0b45a",
        led: "#ef4444",
        treadle: true,
      };
    default:
      return {
        label: "Filter",
        subLabel: "FX",
        body: "linear-gradient(180deg,#3a3a3a,#171717)",
        text: "#e5e5e5",
        accent: "#d4d4d4",
        led: "#ef4444",
      };
  }
}

function formatValue(param: EffectParamDef, uiValue: number): string {
  if (param.type === "hz" || param.unit === "Hz")
    return `${Math.round(uiValue)} Hz`;
  if (param.type === "db" || param.unit === "dB")
    return `${uiValue.toFixed(1)} dB`;
  return uiValue.toFixed(1);
}

/** Rocker treadle bound to a normalized value (the wah "Position"). */
function Treadle({
  value,
  display,
  onChange,
  textColor,
  accent,
}: {
  value: number;
  display: string;
  onChange: (value: number) => void;
  textColor: string;
  accent: string;
}) {
  const drag = useRef<{ startY: number; startValue: number } | null>(null);
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const tilt = 9 + clamp(value) * 17;

  return (
    <div className="flex flex-col items-center gap-1">
      <div
        role="slider"
        tabIndex={0}
        aria-label="Wah position"
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={Number(clamp(value).toFixed(3))}
        title={`Position: ${display} (drag up/down)`}
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { startY: e.clientY, startValue: clamp(value) };
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          onChange(
            clamp(
              drag.current.startValue +
                (drag.current.startY - e.clientY) / 140,
            ),
          );
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onWheel={(e) => {
          e.preventDefault();
          onChange(clamp(value + (e.deltaY < 0 ? 0.02 : -0.02)));
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowRight") {
            e.preventDefault();
            onChange(clamp(value + 0.02));
          } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
            e.preventDefault();
            onChange(clamp(value - 0.02));
          }
        }}
        className="at-focus flex w-[150px] cursor-ns-resize touch-none select-none flex-col items-center"
        style={{ perspective: "520px" }}
      >
        {/* treadle plate */}
        <div
          className="relative h-[104px] w-full rounded-t-[6px] border border-black/60"
          style={{
            transform: `rotateX(${tilt}deg)`,
            transformOrigin: "50% 100%",
            background:
              "repeating-linear-gradient(0deg,#2b2b2b 0 5px,#1c1c1c 5px 10px), #222",
            boxShadow:
              "inset 0 2px 6px rgba(255,255,255,0.08), 0 10px 16px rgba(0,0,0,0.55)",
          }}
        >
          <span
            className="absolute inset-x-4 bottom-2 text-center text-[9px] font-bold uppercase tracking-[0.25em]"
            style={{ color: "rgba(255,255,255,0.4)" }}
          >
            AME
          </span>
        </div>
        {/* base front */}
        <div
          className="flex h-8 w-full items-center justify-center rounded-b-[4px] border border-t-0 border-black/60"
          style={{ background: accent, color: textColor }}
        >
          <span className="text-[10px] font-bold uppercase tracking-[0.2em]">
            {display}
          </span>
        </div>
      </div>
      <span className="at-label text-[8px]" style={{ color: textColor }}>
        Position
      </span>
    </div>
  );
}

interface FilterFaceplateProps {
  chainIndex: number;
  effect: EffectDto;
}

/**
 * Hardware-style editor for filter effects: envelope filter and auto-wah
 * stompboxes, plus wah models drawn as real rocker treadles.
 */
export function FilterFaceplate({ chainIndex, effect }: FilterFaceplateProps) {
  const updateEffectParam = useDeviceStore((state) => state.updateEffectParam);
  const toggleEffect = useDeviceStore((state) => state.toggleEffect);

  const def = effectDef(effect.effectIndex);
  if (!def) return null;

  const style = filterStyle(effect.effectIndex);
  const tone = effectToneSetting(effect.effectIndex);
  const powered = effect.status === 1;

  const count =
    effect.paramNum > 0
      ? Math.min(effect.paramNum, def.effect_param_list.length)
      : def.effect_param_list.length;
  const params = def.effect_param_list
    .slice(0, count)
    .map((param, paramIndex) => ({ param, paramIndex }))
    .filter(({ param }) => !param.hidden);

  const positionEntry = params.find(({ param }) =>
    /position/i.test(param.label),
  );
  const treadleIndex = style.treadle ? positionEntry?.paramIndex : undefined;
  const knobEntries = params.filter(
    ({ param, paramIndex }) =>
      paramIndex !== treadleIndex && !param.enum,
  );
  const enumEntries = params.filter(({ param }) => param.enum);

  const knobSize = knobEntries.length <= 2 ? 64 : knobEntries.length <= 4 ? 56 : 50;

  return (
    <section className="overflow-hidden rounded-[2px] border border-[var(--at-line)] bg-[var(--at-panel)] shadow-[0_2px_10px_rgba(0,0,0,0.5)]">
      <div className="flex items-center gap-2 border-b border-[var(--at-line)] bg-[var(--at-panel-2)] px-2.5 py-1.5 text-[11px]">
        <span className="rounded-[2px] border border-[var(--at-line)] bg-[#111] px-1.5 py-0.5 font-mono text-[10px] text-[var(--at-orange)]">
          SLOT {chainIndex}
        </span>
        <span className="truncate text-[var(--at-muted)]">
          {tone?.basedOn ?? tone?.name ?? "Filter"}
        </span>
        <span
          className={`ml-auto flex items-center gap-1.5 text-[10px] ${
            powered ? "text-[#9fd06a]" : "text-[var(--at-dim)]"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              powered ? "bg-[#9fd06a] shadow-[0_0_5px_rgba(159,208,106,0.9)]" : "bg-[#555]"
            }`}
          />
          {powered ? "on" : "off"}
        </span>
      </div>

      {tone ? (
        <p
          className="truncate border-b border-[var(--at-line)] bg-[#191919] px-2.5 py-1 text-[10px] italic text-[var(--at-dim)]"
          title={tone.description}
        >
          {tone.description}
        </p>
      ) : null}

      <div className="flex justify-center bg-[#0f0f0f] p-4">
        <div
          className="relative w-full max-w-md rounded-[3px] border border-black/70 px-5 pb-4 pt-3 shadow-[0_8px_18px_rgba(0,0,0,0.6)]"
          style={{ background: style.body, color: style.text }}
        >
          {/* corner screws */}
          {["left-1.5 top-1.5", "right-1.5 top-1.5", "bottom-1.5 left-1.5", "bottom-1.5 right-1.5"].map((pos) => (
            <span
              key={pos}
              className={`absolute ${pos} h-2 w-2 rounded-full border border-black/50 bg-neutral-400/70`}
            />
          ))}

          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="at-label text-[8px] font-bold tracking-[0.25em] opacity-70">
                {style.subLabel}
              </div>
              <div className="at-wordmark truncate text-xl leading-tight">
                {style.label}
              </div>
            </div>
            <span className="flex flex-col items-center gap-0.5">
              <span
                className="h-2.5 w-2.5 rounded-full border border-black/60"
                style={{
                  background: powered ? style.led : "#3f3f46",
                  boxShadow: powered ? `0 0 8px ${style.led}` : "none",
                }}
              />
              <span className="at-label text-[7px]">On</span>
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-end justify-center gap-x-5 gap-y-3">
            {style.treadle && treadleIndex !== undefined ? (
              <div
                className="mr-2 rounded-[4px] border border-black/60 p-2"
                style={{ background: style.base }}
              >
                <Treadle
                  value={effect.params[treadleIndex] ?? 0}
                  display={(() => {
                    const param = def.effect_param_list[treadleIndex];
                    return param
                      ? paramToUi(param, effect.params[treadleIndex] ?? 0).toFixed(1)
                      : "";
                  })()}
                  onChange={(value) =>
                    updateEffectParam(chainIndex, treadleIndex, value)
                  }
                  textColor={style.text}
                  accent={style.accent}
                />
              </div>
            ) : null}

            {knobEntries.map(({ param, paramIndex }) => {
              const normalized = effect.params[paramIndex] ?? 0;
              return (
                <Knob
                  key={paramIndex}
                  label={paramLabel(param.label)}
                  value={normalized}
                  display={formatValue(param, paramToUi(param, normalized))}
                  defaultValue={uiToParam(param, param.default)}
                  textColor={style.text}
                  size={knobSize}
                  onChange={(value) =>
                    updateEffectParam(chainIndex, paramIndex, value)
                  }
                />
              );
            })}
          </div>

          {enumEntries.length > 0 ? (
            <div className="mt-3 space-y-2 border-t border-black/25 pt-2">
              {enumEntries.map(({ param, paramIndex }) => {
                const ui = paramToUi(param, effect.params[paramIndex] ?? 0);
                const selected = Math.round(ui);
                return (
                  <div key={paramIndex} className="flex flex-wrap items-center gap-1.5">
                    <span className="at-label w-14 shrink-0 text-[8px] opacity-70">
                      {paramLabel(param.label)}
                    </span>
                    {(param.enum ?? []).map((option, optionIndex) => (
                      <button
                        key={optionIndex}
                        type="button"
                        onClick={() =>
                          updateEffectParam(
                            chainIndex,
                            paramIndex,
                            uiToParam(param, optionIndex),
                          )
                        }
                        className={`rounded-[2px] border px-2 py-0.5 text-[9px] uppercase tracking-[0.08em] transition-colors ${
                          selected === optionIndex
                            ? "border-black/60 bg-black/30 font-semibold"
                            : "border-black/25 opacity-65 hover:opacity-100"
                        }`}
                        style={{ color: style.text }}
                      >
                        {paramLabel(option)}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          ) : null}

          {/* footswitch */}
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              title={powered ? "Turn off" : "Turn on"}
              aria-pressed={powered}
              onClick={() => void toggleEffect(chainIndex)}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-black/50 shadow-lg transition-transform active:translate-y-0.5"
              style={{
                background:
                  "radial-gradient(circle at 35% 30%,#f4f4f5,#a1a1aa 55%,#52525b)",
              }}
            >
              <span
                className="flex h-5 w-5 items-center justify-center rounded-full border border-black/30"
                style={{
                  background:
                    "radial-gradient(circle at 40% 35%,#fafafa,#d4d4d8 60%,#a1a1aa)",
                }}
              />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
