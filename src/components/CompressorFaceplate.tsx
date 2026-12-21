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

interface CompStyle {
  /** Pedal enclosure background (CSS). */
  body: string;
  /** Text colour on the enclosure. */
  text: string;
  accent: string;
  /** Boss-style compact pedal: the lower half is the foot treadle. */
  bossTreadle?: boolean;
}

function compStyle(effectIndex: number): CompStyle {
  switch (effectIndex) {
    case 1200: // MXR Dyna Comp: red box, black lettering
      return {
        body: "linear-gradient(180deg,#cf2e2e,#a11818)",
        text: "#ffffff",
        accent: "#ffffff",
      };
    case 1201: // Boss CS: light grey compact pedal, black treadle
      return {
        body: "linear-gradient(180deg,#dcdcd6,#bdbdb4)",
        text: "#1c1c1c",
        accent: "#1c1c1c",
        bossTreadle: true,
      };
    case 1202: // Xotic SP Comp: mini charcoal pedal
      return {
        body: "linear-gradient(180deg,#333338,#1d1d20)",
        text: "#e8e8e8",
        accent: "#f06423",
      };
    case 1203: // Cali76: black box, cream lettering
      return {
        body: "linear-gradient(180deg,#232323,#101010)",
        text: "#ece5d3",
        accent: "#c9a45c",
      };
    default:
      return {
        body: "linear-gradient(180deg,#2b2b2b,#171717)",
        text: "#e5e5e5",
        accent: "#d4d4d4",
      };
  }
}

function formatValue(param: EffectParamDef, uiValue: number): string {
  if (param.type === "ratio") return `1:${uiValue.toFixed(1)}`;
  if (param.type === "db" || param.unit === "dB")
    return `${uiValue.toFixed(1)} dB`;
  return uiValue.toFixed(1);
}

interface CompressorFaceplateProps {
  chainIndex: number;
  effect: EffectDto;
}

/**
 * Stompbox-style visual editor for compressor effects (MXR Dyna Comp,
 * Boss CS, Xotic SP, Cali76): knobs on the pedal top, LED, side jacks
 * and a footswitch (a treadle plate on the Boss-style pedal).
 */
export function CompressorFaceplate({
  chainIndex,
  effect,
}: CompressorFaceplateProps) {
  const updateEffectParam = useDeviceStore((state) => state.updateEffectParam);
  const toggleEffect = useDeviceStore((state) => state.toggleEffect);

  const def = effectDef(effect.effectIndex);
  if (!def) return null;

  const style = compStyle(effect.effectIndex);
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

  const knobSize = knobParams.length <= 2 ? 64 : knobParams.length <= 4 ? 56 : 50;

  return (
    <section className="overflow-hidden rounded-[2px] border border-[var(--at-line)] bg-[var(--at-panel)] shadow-lg">
      <div className="flex items-center gap-2 border-b border-[var(--at-line)] bg-[#141414] px-3 py-2 text-xs">
        <span className="rounded bg-[var(--at-panel-3)] px-2 py-0.5 font-mono text-[11px] text-[var(--at-muted)]">
          SLOT {chainIndex}
        </span>
        <span className="text-[var(--at-ink)]">
          {tone?.basedOn ?? tone?.name ?? "Compressor"}
        </span>
        <span
          className={`ml-auto rounded px-1.5 py-0.5 text-[11px] ${
            powered
              ? "bg-[#1d2a19] text-[#9fd06a]"
              : "bg-[var(--at-panel-3)] text-[var(--at-dim)]"
          }`}
        >
          {powered ? "on" : "off"}
        </span>
      </div>
      {tone ? (
        <p
          className="truncate border-b border-[var(--at-line)] bg-[#161616] px-3 py-1 text-[11px] italic text-[var(--at-dim)]"
          title={tone.description}
        >
          {tone.description}
        </p>
      ) : null}

      <div className="flex justify-center bg-[#111] p-4">
        <div
          className="at-texture at-bevel relative w-full max-w-md rounded-[2px] border border-black/70 px-5 pb-4 pt-3"
          style={{ background: style.body, color: style.text }}
        >
          {/* Corner screws */}
          {[
            "left-1.5 top-1.5",
            "right-1.5 top-1.5",
            "bottom-1.5 left-1.5",
            "bottom-1.5 right-1.5",
          ].map((pos) => (
            <span
              key={pos}
              className={`absolute ${pos} h-2 w-2 rounded-full border border-black/50 bg-neutral-400/70`}
            />
          ))}

          {/* Side jacks */}
          <span className="absolute -left-2 top-10 flex flex-col items-center">
            <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-neutral-400 bg-[var(--at-panel-3)]">
              <span className="h-1.5 w-1.5 rounded-full bg-black" />
            </span>
            <span className="mt-0.5 text-[8px] font-semibold tracking-wider">
              IN
            </span>
          </span>
          <span className="absolute -right-2 top-10 flex flex-col items-center">
            <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-neutral-400 bg-[var(--at-panel-3)]">
              <span className="h-1.5 w-1.5 rounded-full bg-black" />
            </span>
            <span className="mt-0.5 text-[8px] font-semibold tracking-wider">
              OUT
            </span>
          </span>

          {/* Brand + LED row */}
          <div className="flex items-start justify-between gap-2">
            <span
              className="text-lg italic leading-tight"
              style={{
                fontFamily:
                  "'Segoe Script','Brush Script MT','Apple Chancery',cursive",
                textShadow: "0 1px 3px rgba(0,0,0,0.45)",
              }}
            >
              {tone?.basedOn ?? "Compressor"}
            </span>
            <span className="flex flex-col items-center gap-0.5">
              <span
                className="h-2.5 w-2.5 rounded-full border border-black/60"
                style={{
                  background: powered ? "#ef4444" : "#3f3f46",
                  boxShadow: powered
                    ? "0 0 8px rgba(239,68,68,0.9)"
                    : "none",
                }}
              />
              <span className="text-[8px] font-semibold tracking-wider">
                CHECK
              </span>
            </span>
          </div>

          {/* Knobs */}
          <div className="mt-2 flex flex-wrap items-start justify-center gap-x-5 gap-y-3">
            {knobParams.map(({ param, paramIndex }) => {
              const normalized = effect.params[paramIndex] ?? 0;
              return (
                <Knob
                  key={paramIndex}
                  label={paramLabel(param.label)}
                  value={normalized}
                  display={formatValue(param, paramToUi(param, normalized))}
                  defaultValue={uiToParam(param, param.default)}
                  labelClassName=""
                  textColor={style.text}
                  size={knobSize}
                  onChange={(value) =>
                    updateEffectParam(chainIndex, paramIndex, value)
                  }
                />
              );
            })}
          </div>

          {/* Footswitch */}
          {style.bossTreadle ? (
            <button
              type="button"
              title={powered ? "Turn off" : "Turn on"}
              aria-pressed={powered}
              onClick={() => void toggleEffect(chainIndex)}
              className="mt-4 block h-16 w-full rounded-[2px] border border-black/70 shadow-inner transition-transform active:translate-y-0.5"
              style={{
                background:
                  "repeating-linear-gradient(180deg,#262626 0 5px,#171717 5px 10px)",
              }}
            >
              <span
                className="text-sm font-bold tracking-[0.3em]"
                style={{ color: powered ? "#f5f5f5" : "#8f8f8f" }}
              >
                BOSS
              </span>
            </button>
          ) : (
            <div className="mt-4 flex justify-center">
              <button
                type="button"
                title={powered ? "Turn off" : "Turn on"}
                aria-pressed={powered}
                onClick={() => void toggleEffect(chainIndex)}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-neutral-500 shadow-lg transition-transform active:translate-y-0.5"
                style={{
                  background:
                    "radial-gradient(circle at 35% 30%,#f4f4f5,#a1a1aa 55%,#52525b)",
                }}
              >
                <span
                  className="flex h-6 w-6 items-center justify-center rounded-full border border-neutral-600"
                  style={{
                    background:
                      "radial-gradient(circle at 40% 35%,#fafafa,#d4d4d8 60%,#a1a1aa)",
                  }}
                />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
