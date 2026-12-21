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

interface ReverbStyle {
  label: string;
  subLabel: string;
  body: string;
  text: string;
  accent: string;
  led: string;
  /** Spring tank instead of a decay curve. */
  spring?: boolean;
}

function reverbStyle(effectIndex: number): ReverbStyle {
  switch (effectIndex) {
    case 1900: // Room
      return {
        label: "Room",
        subLabel: "SMALL SPACE",
        body: "linear-gradient(180deg,#5c7360,#37463a 60%,#212b23)",
        text: "#eef5ef",
        accent: "#a8d5a2",
        led: "#7fb069",
      };
    case 1901: // Hall
      return {
        label: "Hall",
        subLabel: "GRAND SPACE",
        body: "linear-gradient(180deg,#7a5c34,#4f3a1f 60%,#2c2010)",
        text: "#f7eeda",
        accent: "#e0b45a",
        led: "#fbbf24",
      };
    case 1902: // Plate
      return {
        label: "Plate",
        subLabel: "STEEL TRANSDUCER",
        body: "linear-gradient(180deg,#b9c2c9,#8a949c 60%,#5d666d)",
        text: "#14181b",
        accent: "#2b5ea7",
        led: "#60a5fa",
      };
    case 1903: // Mod Reverb
      return {
        label: "Mod Reverb",
        subLabel: "MODULATED TAIL",
        body: "linear-gradient(180deg,#6a5a8f,#43386a 60%,#291f45)",
        text: "#f5f1ff",
        accent: "#c4a0ff",
        led: "#a78bfa",
      };
    case 1904: // Spring Chicken
      return {
        label: "Spring Chicken",
        subLabel: "SPRING TANK",
        body: "linear-gradient(180deg,#d08a44,#a05a22 60%,#6b3a10)",
        text: "#fff4e6",
        accent: "#ffd9a8",
        led: "#fbbf24",
        spring: true,
      };
    case 1905: // Cave
      return {
        label: "Cave",
        subLabel: "DEEP SPACE",
        body: "linear-gradient(180deg,#3d5570,#26374a 60%,#141f29)",
        text: "#ecf3fa",
        accent: "#8fc4ff",
        led: "#60a5fa",
      };
    default:
      return {
        label: "Reverb",
        subLabel: "FX",
        body: "linear-gradient(180deg,#3a3a3a,#171717)",
        text: "#e5e5e5",
        accent: "#d4d4d4",
        led: "#ef4444",
      };
  }
}

function formatValue(param: EffectParamDef, uiValue: number): string {
  if (param.type === "db" || param.unit === "dB")
    return `${uiValue.toFixed(1)} dB`;
  return uiValue.toFixed(1);
}

/** Decay tail whose length follows the reverb time. */
function DecayBars({ amount, color }: { amount: number; color: string }) {
  const bars = 30;
  const tail = 0.16 + amount * 0.55;
  return (
    <div className="flex h-10 items-end gap-[2px]" aria-hidden="true">
      {Array.from({ length: bars }).map((_, index) => {
        const envelope = Math.exp(-index / (bars * tail));
        const wobble = 0.86 + 0.14 * Math.sin(index * 1.7);
        const height = Math.max(2, envelope * wobble * 38);
        return (
          <span
            key={index}
            className="w-full rounded-t-[1px]"
            style={{
              height,
              background: color,
              opacity: 0.3 + envelope * 0.7,
            }}
          />
        );
      })}
    </div>
  );
}

/** Three-spring tank drawing for the spring reverb. */
function SpringTank({ color }: { color: string }) {
  return (
    <div className="flex h-10 items-center justify-center gap-4" aria-hidden="true">
      {[0, 1, 2].map((spring) => (
        <svg
          key={spring}
          width="70"
          height="18"
          viewBox="0 0 70 18"
          fill="none"
          style={{ color }}
        >
          <path
            d="M2 9h6l4-6 6 12 6-12 6 12 6-12 6 12 6-12 6 12 4-6h6"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.5 + spring * 0.2}
          />
        </svg>
      ))}
    </div>
  );
}

interface ReverbFaceplateProps {
  chainIndex: number;
  effect: EffectDto;
}

/**
 * Hardware-style reverb editor: model-styled stompbox with a decay-tail
 * graphic (or a spring tank for the spring reverb), catalog knobs, LED and
 * footswitch.
 */
export function ReverbFaceplate({ chainIndex, effect }: ReverbFaceplateProps) {
  const updateEffectParam = useDeviceStore((state) => state.updateEffectParam);
  const toggleEffect = useDeviceStore((state) => state.toggleEffect);

  const def = effectDef(effect.effectIndex);
  if (!def) return null;

  const style = reverbStyle(effect.effectIndex);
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

  // Time (or Dwell on the spring) drives the visual tail.
  const tailEntry =
    params.find(({ param }) => /time|dwell/i.test(param.label)) ?? params[0];
  const tailAmount = tailEntry
    ? paramToUi(tailEntry.param, effect.params[tailEntry.paramIndex] ?? 0) /
      Math.max(1, tailEntry.param.max - tailEntry.param.min)
    : 0.5;

  const knobSize = params.length <= 4 ? 60 : params.length <= 5 ? 54 : 50;

  return (
    <section className="overflow-hidden rounded-[2px] border border-[var(--at-line)] bg-[var(--at-panel)] shadow-[0_2px_10px_rgba(0,0,0,0.5)]">
      <div className="flex items-center gap-2 border-b border-[var(--at-line)] bg-[var(--at-panel-2)] px-2.5 py-1.5 text-[11px]">
        <span className="rounded-[2px] border border-[var(--at-line)] bg-[#111] px-1.5 py-0.5 font-mono text-[10px] text-[var(--at-orange)]">
          SLOT {chainIndex}
        </span>
        <span className="truncate text-[var(--at-muted)]">
          {tone?.basedOn ?? tone?.name ?? style.label}
        </span>
        <span
          className={`ml-auto flex items-center gap-1.5 text-[10px] ${
            powered ? "text-[#9fd06a]" : "text-[var(--at-dim)]"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              powered
                ? "bg-[#9fd06a] shadow-[0_0_5px_rgba(159,208,106,0.9)]"
                : "bg-[#555]"
            }`}
          />
          {powered ? "on" : "off"}
        </span>
      </div>

      {tone?.description ? (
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
          {["left-1.5 top-1.5", "right-1.5 top-1.5", "bottom-1.5 left-1.5", "bottom-1.5 right-1.5"].map(
            (pos) => (
              <span
                key={pos}
                className={`absolute ${pos} h-2 w-2 rounded-full border border-black/50 bg-neutral-400/70`}
              />
            ),
          )}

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

          {/* Tail visual */}
          <div className="mt-2 rounded-[2px] border border-black/40 bg-black/25 px-2 py-1.5">
            {style.spring ? (
              <SpringTank color={style.accent} />
            ) : (
              <DecayBars amount={tailAmount} color={style.accent} />
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-start justify-center gap-x-4 gap-y-3">
            {params.map(({ param, paramIndex }) => {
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
