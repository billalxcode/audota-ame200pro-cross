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

function formatValue(param: EffectParamDef, uiValue: number): string {
  if (param.type === "db" || param.unit === "dB")
    return `${uiValue.toFixed(1)} dB`;
  return uiValue.toFixed(1);
}

interface NoiseGateFaceplateProps {
  chainIndex: number;
  effect: EffectDto;
}

/**
 * Hardware-style editor for the noise cancellation effect: a dark steel
 * stompbox with the four catalog knobs, LED and footswitch.
 */
export function NoiseGateFaceplate({
  chainIndex,
  effect,
}: NoiseGateFaceplateProps) {
  const updateEffectParam = useDeviceStore((state) => state.updateEffectParam);
  const toggleEffect = useDeviceStore((state) => state.toggleEffect);

  const def = effectDef(effect.effectIndex);
  if (!def) return null;

  const tone = effectToneSetting(effect.effectIndex);
  const powered = effect.status === 1;

  const count =
    effect.paramNum > 0
      ? Math.min(effect.paramNum, def.effect_param_list.length)
      : def.effect_param_list.length;
  const knobParams = def.effect_param_list
    .slice(0, count)
    .map((param, paramIndex) => ({ param, paramIndex }))
    .filter(({ param }) => !param.hidden);

  return (
    <section className="overflow-hidden rounded-[2px] border border-[var(--at-line)] bg-[var(--at-panel)] shadow-[0_2px_10px_rgba(0,0,0,0.5)]">
      <div className="flex items-center gap-2 border-b border-[var(--at-line)] bg-[var(--at-panel-2)] px-2.5 py-1.5 text-[11px]">
        <span className="rounded-[2px] border border-[var(--at-line)] bg-[#111] px-1.5 py-0.5 font-mono text-[10px] text-[var(--at-orange)]">
          SLOT {chainIndex}
        </span>
        <span className="truncate text-[var(--at-muted)]">
          {tone?.name ?? "Noise Cancellation"}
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
          style={{
            background:
              "linear-gradient(180deg,#3d4245,#25292b 60%,#16191a)",
            color: "#e8eced",
          }}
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
                AME · In-house
              </div>
              <div className="at-wordmark truncate text-xl leading-tight">
                Noise Cancellation
              </div>
            </div>
            <span className="flex flex-col items-center gap-0.5">
              <span
                className="h-2.5 w-2.5 rounded-full border border-black/60"
                style={{
                  background: powered ? "#9fd06a" : "#3f3f46",
                  boxShadow: powered ? "0 0 8px #9fd06a" : "none",
                }}
              />
              <span className="at-label text-[7px]">On</span>
            </span>
          </div>

          {/* Gate graphic: threshold marker over a decaying bar */}
          <div className="relative mt-3 h-5 overflow-hidden rounded-[2px] border border-black/50 bg-[#0c0e0e]">
            <div
              className="absolute inset-y-0 left-0"
              style={{
                width: `${Math.round(
                  (1 - (effect.params[1] ?? 0.75)) * 100,
                )}%`,
                background:
                  "linear-gradient(90deg,rgba(159,208,106,0.12),rgba(159,208,106,0.45))",
              }}
            />
            <div
              className="absolute inset-y-0 w-[2px] bg-[#e78a2e]"
              style={{ left: `${Math.round((1 - (effect.params[1] ?? 0.75)) * 100)}%` }}
            />
            <span className="at-label absolute inset-0 flex items-center justify-center text-[7px] tracking-[0.3em] text-[#8a9391]">
              Threshold
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-start justify-center gap-x-5 gap-y-3">
            {knobParams.map(({ param, paramIndex }) => {
              const normalized = effect.params[paramIndex] ?? 0;
              return (
                <Knob
                  key={paramIndex}
                  label={paramLabel(param.label)}
                  value={normalized}
                  display={formatValue(param, paramToUi(param, normalized))}
                  defaultValue={uiToParam(param, param.default)}
                  textColor="#e8eced"
                  finish="black"
                  size={56}
                  onChange={(value) =>
                    updateEffectParam(chainIndex, paramIndex, value)
                  }
                />
              );
            })}
          </div>

          <div className="mt-4 flex items-center justify-between">
            <span className="at-label text-[7px] opacity-60">Input</span>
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
            <span className="at-label text-[7px] opacity-60">Output</span>
          </div>
        </div>
      </div>
    </section>
  );
}
