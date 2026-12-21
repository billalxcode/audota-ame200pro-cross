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

interface EqStyle {
  label: string;
  subLabel?: string;
  body: string;
  panel: string;
  text: string;
  accent: string;
  led: string;
  /** Show bands as vertical faders (graphic EQ). */
  faders: boolean;
  wide?: boolean;
}

function eqStyle(effectIndex: number): EqStyle {
  switch (effectIndex) {
    case 1600:
      return {
        label: "3-Band EQ",
        subLabel: "EQUALIZER",
        body: "linear-gradient(180deg,#2d3a2e,#182219)",
        panel: "#1f2a20",
        text: "#e6efe7",
        accent: "#8fd694",
        led: "#4ade80",
        faders: false,
      };
    case 1601:
      // Mesa Boogie Mark IV 5-Band Graphic EQ: black face, 5 sliders.
      return {
        label: "5-Band Graphic EQ",
        subLabel: "MESA BOOGIE MARK IV",
        body: "linear-gradient(180deg,#1a1a1a,#0d0d0d)",
        panel: "#141414",
        text: "#f0eadf",
        accent: "#d8c9a0",
        led: "#ef4444",
        faders: true,
        wide: true,
      };
    case 1602:
      // Boss GE-7 style 7-band graphic EQ pedal (silver/dark).
      return {
        label: "7 Band EQ",
        subLabel: "BOSS GE-7",
        body: "linear-gradient(180deg,#d8d8d2,#b7b7b0)",
        panel: "#c8c8c1",
        text: "#1a1a1a",
        accent: "#2b5ea7",
        led: "#ef4444",
        faders: true,
        wide: true,
      };
    default:
      return {
        label: "EQ",
        body: "linear-gradient(180deg,#2b2b2b,#171717)",
        panel: "#1f1f1f",
        text: "#e5e5e5",
        accent: "#a3a3a3",
        led: "#ef4444",
        faders: false,
      };
  }
}

function formatDb(value: number): string {
  const v = value.toFixed(1);
  return value > 0 ? `+${v}` : v;
}

function formatValue(param: EffectParamDef, uiValue: number): string {
  if (param.type === "db" || param.unit === "dB") return `${formatDb(uiValue)} dB`;
  return uiValue.toFixed(1);
}

/** Vertical EQ fader. Value is normalized 0-1. */
function EqFader({
  label,
  value,
  display,
  defaultValue,
  textColor,
  accent,
  onChange,
}: {
  label: string;
  value: number;
  display: string;
  defaultValue: number;
  textColor: string;
  accent: string;
  onChange: (value: number) => void;
}) {
  // 0dB is the middle (normalized default is usually 0.5 for -12..12)
  const pct = Math.max(0, Math.min(1, value)) * 100;
  const zeroPct = Math.max(0, Math.min(1, defaultValue)) * 100;
  return (
    <label className="flex w-14 flex-col items-center gap-1 text-[10px]">
      <span className="font-mono tabular-nums" style={{ color: textColor }}>
        {display}
      </span>
      <div className="relative flex h-40 w-8 items-center justify-center">
        {/* track */}
        <div
          className="absolute h-full w-1.5 rounded-full"
          style={{ background: "rgba(0,0,0,0.35)" }}
        />
        {/* center line (0 dB) */}
        <div
          className="absolute left-0 right-0 h-px"
          style={{ bottom: `${zeroPct}%`, background: accent, opacity: 0.6 }}
        />
        {/* fill from center */}
        <div
          className="absolute w-1.5 rounded-full"
          style={{
            background: accent,
            opacity: 0.45,
            bottom: `${Math.min(pct, zeroPct)}%`,
            height: `${Math.abs(pct - zeroPct)}%`,
          }}
        />
        <input
          type="range"
          min={0}
          max={1}
          step={0.001}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          onDoubleClick={() => onChange(defaultValue)}
          className="absolute h-40 w-8 cursor-pointer opacity-0"
          style={{ writingMode: "vertical-lr", direction: "rtl" } as React.CSSProperties}
          aria-label={label}
        />
        {/* thumb indicator */}
        <div
          className="pointer-events-none absolute h-3 w-7 rounded-sm border border-black/60 shadow"
          style={{
            bottom: `calc(${pct}% - 6px)`,
            background:
              "linear-gradient(180deg,#f5f5f5,#bdbdbd 45%,#7a7a7a 50%,#d4d4d4)",
          }}
        />
      </div>
      <span
        className="max-w-full truncate text-center font-semibold tracking-tight"
        style={{ color: textColor }}
        title={label}
      >
        {label}
      </span>
    </label>
  );
}

interface EqFaceplateProps {
  chainIndex: number;
  effect: EffectDto;
}

export function EqFaceplate({ chainIndex, effect }: EqFaceplateProps) {
  const updateEffectParam = useDeviceStore((state) => state.updateEffectParam);
  const toggleEffect = useDeviceStore((state) => state.toggleEffect);

  const def = effectDef(effect.effectIndex);
  if (!def) return null;

  const style = eqStyle(effect.effectIndex);
  const tone = effectToneSetting(effect.effectIndex);
  const powered = effect.status === 1;

  const count =
    effect.paramNum > 0
      ? Math.min(effect.paramNum, def.effect_param_list.length)
      : def.effect_param_list.length;
  const allParams = def.effect_param_list
    .slice(0, count)
    .map((param, paramIndex) => ({ param, paramIndex }))
    .filter(({ param }) => !param.hidden);

  // For graphic EQs: bands are the db sliders except the final Volume.
  const bandParams = style.faders
    ? allParams.filter((p) => /hz/i.test(p.param.label) || (p.param.type === "db" && p.param.unit === "dB" && p.param.min === -12 && p.param.max === 12 && !/volume|level/i.test(paramLabel(p.param.label))))
    : [];
  const volumeParam = allParams.find((p) => /volume|level/i.test(paramLabel(p.param.label)));
  const knobParams = style.faders
    ? (volumeParam ? [volumeParam] : [])
    : allParams;

  return (
    <section className="overflow-hidden rounded-[2px] border border-[var(--at-line)] bg-[var(--at-panel)] shadow-lg">
      <div className="flex items-center gap-2 border-b border-[var(--at-line)] bg-[#141414] px-3 py-2 text-xs">
        <span className="rounded bg-[var(--at-panel-3)] px-2 py-0.5 font-mono text-[11px] text-[var(--at-muted)]">
          SLOT {chainIndex}
        </span>
        <span className="truncate text-[var(--at-ink)]">{style.subLabel ?? tone?.name ?? "EQ"}</span>
        <span
          className={`ml-auto rounded px-1.5 py-0.5 text-[11px] ${
            powered ? "bg-[#1d2a19] text-[#9fd06a]" : "bg-[var(--at-panel-3)] text-[var(--at-dim)]"
          }`}
        >
          {powered ? "on" : "off"}
        </span>
      </div>
      {tone ? (
        <p className="truncate border-b border-[var(--at-line)] bg-[#161616] px-3 py-1 text-[11px] italic text-[var(--at-dim)]" title={tone.description}>
          {tone.description}
        </p>
      ) : null}

      <div className="flex justify-center bg-[#111] p-4">
        <div
          className={`at-texture at-bevel relative w-full rounded-[2px] border border-black/70 px-5 pb-4 pt-3 ${style.wide ? "max-w-2xl" : "max-w-md"}`}
          style={{ background: style.body, color: style.text }}
        >
          {["left-1.5 top-1.5", "right-1.5 top-1.5", "bottom-1.5 left-1.5", "bottom-1.5 right-1.5"].map((pos) => (
            <span key={pos} className={`absolute ${pos} h-2 w-2 rounded-full border border-black/50 bg-neutral-400/70`} />
          ))}

          <div className="flex items-start justify-between gap-3">
            <div>
              {style.subLabel ? (
                <div className="text-[9px] font-bold uppercase tracking-[0.25em] opacity-75">{style.subLabel}</div>
              ) : null}
              <div
                className={style.faders ? "text-xl font-black uppercase tracking-wide" : "text-2xl italic"}
                style={{
                  fontFamily: style.faders
                    ? "'Arial Black','Franklin Gothic Medium','Impact',sans-serif"
                    : "'Segoe Script','Brush Script MT','Apple Chancery',cursive",
                  textShadow: "0 1px 3px rgba(0,0,0,0.35)",
                }}
              >
                {style.label}
              </div>
            </div>
            <div className="flex flex-col items-center gap-0.5">
              <span
                className="h-2.5 w-2.5 rounded-full border border-black/60"
                style={{ background: powered ? style.led : "#3f3f46", boxShadow: powered ? `0 0 8px ${style.led}` : "none" }}
              />
              <span className="text-[8px] font-semibold tracking-wider">ON</span>
            </div>
          </div>

          {style.faders ? (
            <div className="mt-4 flex items-end justify-center gap-2 sm:gap-3">
              <div className="flex items-end gap-1 rounded-[2px] px-2 py-2" style={{ background: style.panel }}>
                {bandParams.map(({ param, paramIndex }) => {
                  const normalized = effect.params[paramIndex] ?? 0;
                  const ui = paramToUi(param, normalized);
                  return (
                    <EqFader
                      key={paramIndex}
                      label={paramLabel(param.label)}
                      value={normalized}
                      display={formatDb(ui)}
                      defaultValue={uiToParam(param, param.default)}
                      textColor={style.text}
                      accent={style.accent}
                      onChange={(value) => updateEffectParam(chainIndex, paramIndex, value)}
                    />
                  );
                })}
              </div>
              {knobParams.map(({ param, paramIndex }) => {
                const normalized = effect.params[paramIndex] ?? 0;
                return (
                  <div key={paramIndex} className="pb-2">
                    <Knob
                      label={paramLabel(param.label)}
                      value={normalized}
                      display={formatValue(param, paramToUi(param, normalized))}
                      defaultValue={uiToParam(param, param.default)}
                      textColor={style.text}
                      size={58}
                      onChange={(value) => updateEffectParam(chainIndex, paramIndex, value)}
                    />
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap items-start justify-center gap-x-6 gap-y-3">
              {knobParams.map(({ param, paramIndex }) => {
                const normalized = effect.params[paramIndex] ?? 0;
                return (
                  <Knob
                    key={paramIndex}
                    label={paramLabel(param.label)}
                    value={normalized}
                    display={formatValue(param, paramToUi(param, normalized))}
                    defaultValue={uiToParam(param, param.default)}
                    textColor={style.text}
                    size={64}
                    onChange={(value) => updateEffectParam(chainIndex, paramIndex, value)}
                  />
                );
              })}
            </div>
          )}

          <div className="mt-4 flex justify-center">
            <button
              type="button"
              title={powered ? "Turn off" : "Turn on"}
              aria-pressed={powered}
              onClick={() => void toggleEffect(chainIndex)}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-neutral-500 shadow-lg transition-transform active:translate-y-0.5"
              style={{ background: "radial-gradient(circle at 35% 30%,#f4f4f5,#a1a1aa 55%,#52525b)" }}
            >
              <span
                className="flex h-6 w-6 items-center justify-center rounded-full border border-neutral-600"
                style={{ background: "radial-gradient(circle at 40% 35%,#fafafa,#d4d4d8 60%,#a1a1aa)" }}
              />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
