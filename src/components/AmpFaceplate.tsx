import type { EffectDto } from "../bindings";
import {
  AMP_DENOM,
  AMP_TYPES,
  CAB_DENOM,
  CAB_TYPES,
  FX_INDEX_AMP,
  FX_INDEX_AMP_CAB,
  FX_INDEX_CAB,
  MIC_DENOM,
  MIC_TYPES,
  ampToneSetting,
  cabToneSetting,
  effectDef,
  paramLabel,
  paramToUi,
  uiToParam,
  type EffectParamDef,
} from "../catalogs";
import { useDeviceStore } from "../store/device";
import { Knob } from "./Knob";

interface Palette {
  /** Amp head enclosure background (CSS). */
  tolex: string;
  /** Control panel background (CSS). */
  panel: string;
  /** Text on the control panel. */
  panelText: string;
  /** Accent colour (pilot lamp, logo outline, ...). */
  accent: string;
}

/** Colour scheme by amp family (the catalog names are obfuscated brand-ish
 *  codes, e.g. JMC800 ~ JCM800, Cali ~ Mesa/Boogie, Juice ~ Orange). */
function ampPalette(name: string): Palette {
  const n = name.toLowerCase();
  if (n.startsWith("juice")) {
    return {
      tolex: "linear-gradient(180deg,#e8641b,#c44d08)",
      panel: "#171717",
      panelText: "#f5f5f5",
      accent: "#ff7a26",
    };
  }
  if (n.includes("blackface")) {
    return {
      tolex: "linear-gradient(180deg,#1b1b1b,#0c0c0c)",
      panel: "#111111",
      panelText: "#eeeeee",
      accent: "#d8e6f5",
    };
  }
  if (n.includes("twin") || n.includes("dlux") || n.includes("bassmen")) {
    return {
      tolex: "linear-gradient(180deg,#1b1b1b,#0c0c0c)",
      panel: "linear-gradient(180deg,#cfcfcf,#a9a9a9)",
      panelText: "#151515",
      accent: "#2aa79b",
    };
  }
  if (n.startsWith("ace")) {
    return {
      tolex: "linear-gradient(180deg,#2e2419,#17110b)",
      panel: "#3a2c1c",
      panelText: "#ecd9a8",
      accent: "#c9a227",
    };
  }
  if (n.startsWith("cali") || n.startsWith("solo")) {
    return {
      tolex: "linear-gradient(180deg,#1c1c1c,#0d0d0d)",
      panel: "linear-gradient(180deg,#2a1414,#150b0b)",
      panelText: "#f3e2e2",
      accent: "#d43a2f",
    };
  }
  if (
    n.startsWith("firball") ||
    n.startsWith("powerpall") ||
    n.startsWith("ev5051") ||
    n.startsWith("lronheart") ||
    n.startsWith("saten")
  ) {
    return {
      tolex: "linear-gradient(180deg,#191919,#0a0a0a)",
      panel: "#131313",
      panelText: "#e8e8e8",
      accent: "#c8102e",
    };
  }
  if (n.startsWith("ht06")) {
    return {
      tolex: "linear-gradient(180deg,#14181f,#0a0d12)",
      panel: "#1e2735",
      panelText: "#dbe7f5",
      accent: "#4f83cc",
    };
  }
  if (n.startsWith("b 18") || n.startsWith("b 50")) {
    return {
      tolex: "linear-gradient(180deg,#10151c,#090c10)",
      panel: "#1d2733",
      panelText: "#cfd8e3",
      accent: "#8fb8dd",
    };
  }
  if (n.startsWith("maz")) {
    return {
      tolex: "linear-gradient(180deg,#1b1b1b,#0c0c0c)",
      panel: "linear-gradient(180deg,#e3d7bd,#c9b992)",
      panelText: "#1c1a14",
      accent: "#8a6d2f",
    };
  }
  if (n.startsWith("jazz")) {
    return {
      tolex: "linear-gradient(180deg,#3d3d3d,#242424)",
      panel: "#555555",
      panelText: "#f0f0f0",
      accent: "#dedede",
    };
  }
  if (
    n.startsWith("jmc") ||
    n.startsWith("jmv") ||
    n.startsWith("jcb") ||
    n.startsWith("legaicy")
  ) {
    return {
      tolex: "linear-gradient(180deg,#1b1b1b,#0c0c0c)",
      panel: "linear-gradient(180deg,#d9b45c,#b28c34)",
      panelText: "#151310",
      accent: "#8a1f1f",
    };
  }
  return {
    tolex: "linear-gradient(180deg,#1e1e1e,#0e0e0e)",
    panel: "#262626",
    panelText: "#e5e5e5",
    accent: "#d4d4d4",
  };
}

/** Display name for the script logo (undoes the catalog obfuscation). */
function logoName(name: string): string {
  return name.replace(/^JMC/, "JCM").replace(/^JMV/, "JVM");
}

interface AmpFaceplateProps {
  chainIndex: number;
  effect: EffectDto;
}

/**
 * AmpliTube-style visual editor for the amp / amp+cab / cab effects:
 * an amp head faceplate with draggable knobs, a power switch and an
 * input jack, plus (for amp+cab and cab) a speaker cabinet section.
 */
export function AmpFaceplate({ chainIndex, effect }: AmpFaceplateProps) {
  const updateEffectParam = useDeviceStore((state) => state.updateEffectParam);
  const setAmpModel = useDeviceStore((state) => state.setAmpModel);
  const setCabModel = useDeviceStore((state) => state.setCabModel);
  const setMicModel = useDeviceStore((state) => state.setMicModel);
  const toggleEffect = useDeviceStore((state) => state.toggleEffect);

  const def = effectDef(effect.effectIndex);
  if (!def) return null;

  const isAmpCab = effect.effectIndex === FX_INDEX_AMP_CAB;
  const isAmpOnly = effect.effectIndex === FX_INDEX_AMP;
  const isCabOnly = effect.effectIndex === FX_INDEX_CAB;
  const hasAmp = isAmpCab || isAmpOnly;
  const hasCab = isAmpCab || isCabOnly;

  const ampIndex = Math.round((effect.params[0] ?? 0) * AMP_DENOM);
  const amp = AMP_TYPES[ampIndex];
  const palette = ampPalette(amp?.name ?? "");
  const powered = effect.status === 1;
  const ampManual = ampToneSetting(ampIndex);

  const cabParamIndex = isAmpCab ? 7 : 0;
  const micParamIndex = isAmpCab ? 13 : 6;
  const cabIndex = Math.round((effect.params[cabParamIndex] ?? 0) * CAB_DENOM);
  const cabManual = cabToneSetting(cabIndex);
  const cabLabel =
    cabManual?.basedOn ??
    (cabIndex < CAB_TYPES.length
      ? CAB_TYPES[cabIndex].name
      : `IR ${cabIndex - CAB_TYPES.length + 1}`);
  const logoText = ampManual?.basedOn ?? logoName(amp?.name ?? "Bypass");
  const logoSizeClass =
    logoText.length > 22 ? "text-2xl" : logoText.length > 12 ? "text-3xl" : "text-4xl";
  const micIndex = Math.max(
    0,
    Math.min(MIC_DENOM, Math.round((effect.params[micParamIndex] ?? 0) * MIC_DENOM)),
  );

  // Knob order follows classic amp panels: Presence, Bass, Middle, Treble,
  // Master (volume), PreAmp (gain).
  const knobParams = [
    { paramIndex: 5, label: "Presence" },
    { paramIndex: 2, label: "Bass" },
    { paramIndex: 3, label: "Middle" },
    { paramIndex: 4, label: "Treble" },
    { paramIndex: 6, label: "Master" },
    { paramIndex: 1, label: "PreAmp" },
  ];

  const cabSliderParams = isAmpCab ? [8, 9, 10, 11, 12] : [1, 2, 3, 4, 5];

  return (
    <section className="overflow-hidden rounded-xl border border-neutral-700 bg-neutral-900 shadow-lg">
      {/* Model selectors */}
      <div className="flex flex-wrap items-center gap-2 border-b border-neutral-800 bg-neutral-950/60 px-3 py-2 text-xs">
        <span className="rounded bg-neutral-800 px-2 py-0.5 font-mono text-[11px] text-neutral-400">
          SLOT {chainIndex}
        </span>
        {hasAmp ? (
          <label className="flex items-center gap-1 text-neutral-400">
            Amp
            <select
              value={ampIndex}
              onChange={(event) =>
                void setAmpModel(chainIndex, Number(event.target.value))
              }
              className="max-w-56 rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-neutral-200 focus:border-amber-500 focus:outline-none"
            >
              {AMP_TYPES.map((model, index) => (
                <option key={index} value={index}>
                  {index}: {model.name}
                </option>
              ))}
              {ampIndex >= AMP_TYPES.length ? (
                <option value={ampIndex}>
                  ADT {ampIndex - AMP_TYPES.length + 1}
                </option>
              ) : null}
            </select>
          </label>
        ) : null}
        {hasCab ? (
          <label className="flex items-center gap-1 text-neutral-400">
            Cab
            <select
              value={cabIndex}
              onChange={(event) =>
                void setCabModel(chainIndex, Number(event.target.value))
              }
              className="max-w-56 rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-neutral-200 focus:border-amber-500 focus:outline-none"
            >
              {CAB_TYPES.map((cab, index) => (
                <option key={index} value={index}>
                  {index}: {cab.name}
                </option>
              ))}
              {cabIndex >= CAB_TYPES.length ? (
                <option value={cabIndex}>
                  IR {cabIndex - CAB_TYPES.length + 1}
                </option>
              ) : null}
            </select>
          </label>
        ) : null}
        {hasCab ? (
          <label className="flex items-center gap-1 text-neutral-400">
            Mic
            <select
              value={micIndex}
              onChange={(event) =>
                void setMicModel(
                  chainIndex,
                  micParamIndex,
                  Number(event.target.value),
                )
              }
              className="rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-neutral-200 focus:border-amber-500 focus:outline-none"
            >
              {MIC_TYPES.map((mic, index) => (
                <option key={index} value={index}>
                  {mic.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <span
          className={`ml-auto rounded px-1.5 py-0.5 text-[11px] ${
            powered
              ? "bg-emerald-500/15 text-emerald-300"
              : "bg-neutral-800 text-neutral-500"
          }`}
        >
          {powered ? "on" : "off"}
        </span>
      </div>

      {(hasAmp && ampManual) || (!hasAmp && cabManual) ? (
        <p
          className="truncate border-b border-neutral-800 bg-neutral-950/40 px-3 py-1 text-[11px] italic text-neutral-500"
          title={(hasAmp && ampManual ? ampManual : cabManual)?.description}
        >
          {(hasAmp && ampManual ? ampManual : cabManual)?.description}
        </p>
      ) : null}

      {hasAmp ? (
        <div style={{ background: palette.tolex }} className="p-3">
          {/* Grille cloth with the script logo */}
          <div
            className="flex h-24 items-center justify-center rounded-sm border border-black/60 shadow-inner"
            style={{
              background:
                "repeating-linear-gradient(45deg,#242424 0 3px,#161616 3px 6px), #1a1a1a",
            }}
          >
            <span
              className={`${logoSizeClass} italic`}
              style={{
                fontFamily:
                  "'Segoe Script','Brush Script MT','Apple Chancery',cursive",
                color: powered ? "#f5f0e1" : "rgba(245,240,225,0.45)",
                textShadow: "0 2px 6px rgba(0,0,0,0.8)",
              }}
            >
              {logoText}
            </span>
          </div>

          {/* Control panel */}
          <div
            className="mt-2 flex flex-wrap items-end gap-x-5 gap-y-3 rounded-sm border border-black/50 px-4 pb-3 pt-2 shadow-md"
            style={{ background: palette.panel, color: palette.panelText }}
          >
            {/* Power switch + pilot lamp */}
            <div className="flex flex-col items-center gap-1 pb-6">
              <button
                type="button"
                title={powered ? "Power off" : "Power on"}
                aria-pressed={powered}
                onClick={() => void toggleEffect(chainIndex)}
                className="flex h-9 w-6 items-center justify-center rounded-[3px] border border-black/70 shadow-inner transition-colors"
                style={{
                  background: powered
                    ? "linear-gradient(180deg,#e5484d,#b91c1c)"
                    : "linear-gradient(180deg,#3f3f46,#27272a)",
                }}
              >
                <span
                  className="h-5 w-3.5 rounded-[2px]"
                  style={{
                    background: powered
                      ? "linear-gradient(180deg,#fecaca,#ef4444)"
                      : "#52525b",
                    boxShadow: powered
                      ? "0 0 8px rgba(239,68,68,0.8)"
                      : "inset 0 1px 2px rgba(0,0,0,0.6)",
                  }}
                />
              </button>
              <span
                className="h-2 w-2 rounded-full border border-black/60"
                style={{
                  background: powered ? palette.accent : "#3f3f46",
                  boxShadow: powered
                    ? `0 0 7px ${palette.accent}`
                    : "none",
                }}
              />
              <span className="text-[9px] font-semibold tracking-widest">
                POWER
              </span>
            </div>

            {/* Knobs */}
            {knobParams.map(({ paramIndex, label }) => {
              const param = def.effect_param_list[paramIndex];
              if (!param) return null;
              const normalized = effect.params[paramIndex] ?? 0;
              return (
                <Knob
                  key={paramIndex}
                  label={label}
                  value={normalized}
                  display={paramToUi(param, normalized).toFixed(1)}
                  defaultValue={uiToParam(param, param.default)}
                  labelClassName=""
                  textColor={palette.panelText}
                  onChange={(value) =>
                    updateEffectParam(chainIndex, paramIndex, value)
                  }
                />
              );
            })}

            {/* Input jack */}
            <div className="ml-auto flex flex-col items-center gap-1 pb-12">
              <svg width="34" height="40" viewBox="0 0 34 40">
                <circle
                  cx="17"
                  cy="15"
                  r="9"
                  fill="#0a0a0a"
                  stroke="#a3a3a3"
                  strokeWidth="2.5"
                />
                <circle cx="17" cy="15" r="3.5" fill="#262626" />
                <path
                  d="M17 22 C 17 32, 26 30, 27 38"
                  fill="none"
                  stroke="#0a0a0a"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
              </svg>
              <span className="text-[9px] font-semibold tracking-widest">
                INPUT
              </span>
            </div>
          </div>
        </div>
      ) : null}

      {hasCab ? (
        <div className="border-t border-neutral-800 bg-neutral-950/70 p-3">
          <div className="overflow-hidden rounded-md border border-black/70 shadow-lg">
            {/* Speaker cabinet */}
            <div
              className="p-2"
              style={{
                background:
                  "linear-gradient(180deg,#4a3424,#2f2016)",
              }}
            >
              <div
                className="relative flex items-center justify-center rounded-sm border border-black/60"
                style={{
                  minHeight: hasAmp ? 96 : 140,
                  background:
                    "radial-gradient(circle at 50% 55%, #3a3a3a 0 18%, #1a1a1a 19%, #2a2a2a 20%, #1a1a1a 21%, transparent 22%), repeating-linear-gradient(45deg,#2a2a2a 0 3px,#171717 3px 6px), #1f1f1f",
                }}
              >
                {/* speaker cones */}
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-6 opacity-50">
                  {(hasAmp ? [0, 1] : [0, 1, 2]).map((i) => (
                    <div
                      key={i}
                      className="rounded-full border border-neutral-700"
                      style={{
                        width: hasAmp ? 56 : 72,
                        height: hasAmp ? 56 : 72,
                        background:
                          "radial-gradient(circle at 50% 50%, #4a4a4a 0 12%, #2a2a2a 13% 18%, #3a3a3a 19% 32%, #1f1f1f 33% 35%, #333 36% 52%, #1a1a1a 53%)",
                        boxShadow: "inset 0 0 10px rgba(0,0,0,0.8)",
                      }}
                    />
                  ))}
                </div>
                <div className="relative z-10 px-4 text-center">
                  <div
                    className="text-[9px] font-bold uppercase tracking-[0.35em] text-neutral-400"
                    style={{ textShadow: "0 1px 3px rgba(0,0,0,0.9)" }}
                  >
                    Speaker Cabinet
                  </div>
                  <div
                    className="mt-1 text-lg italic"
                    style={{
                      fontFamily:
                        "'Segoe Script','Brush Script MT','Apple Chancery',cursive",
                      color: "rgba(245,240,225,0.85)",
                      textShadow: "0 2px 6px rgba(0,0,0,0.9)",
                    }}
                  >
                    {cabLabel}
                  </div>
                </div>
              </div>
            </div>

            {/* Cab / mic controls */}
            <div className="space-y-3 bg-neutral-900/80 p-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-[11px]">
                  <span className="mb-1 block text-neutral-400">Cabinet</span>
                  <select
                    value={cabIndex}
                    onChange={(e) =>
                      void setCabModel(chainIndex, Number(e.target.value))
                    }
                    className="w-full rounded border border-neutral-700 bg-neutral-950 px-2 py-1.5 text-xs text-neutral-100 outline-none focus:border-amber-500"
                  >
                    {CAB_TYPES.map((cab, i) => (
                      <option key={i} value={i}>
                        {cabToneSetting(i)?.basedOn
                          ? `${cab.name} — ${cabToneSetting(i)?.basedOn}`
                          : cab.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-[11px]">
                  <span className="mb-1 block text-neutral-400">Microphone</span>
                  <select
                    value={micIndex}
                    onChange={(e) =>
                      void setMicModel(
                        chainIndex,
                        micParamIndex,
                        Number(e.target.value),
                      )
                    }
                    className="w-full rounded border border-neutral-700 bg-neutral-950 px-2 py-1.5 text-xs text-neutral-100 outline-none focus:border-amber-500"
                  >
                    {MIC_TYPES.map((mic, i) => (
                      <option key={i} value={i}>
                        {mic.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-5">
                {cabSliderParams.map((paramIndex) => {
                  const param = def.effect_param_list[paramIndex];
                  if (!param) return null;
                  const normalized = effect.params[paramIndex] ?? 0;
                  return (
                    <MiniSlider
                      key={paramIndex}
                      label={paramLabel(param.label)}
                      param={param}
                      normalized={normalized}
                      onChange={(value) =>
                        updateEffectParam(chainIndex, paramIndex, value)
                      }
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function MiniSlider({
  label,
  param,
  normalized,
  onChange,
}: {
  label: string;
  param: EffectParamDef;
  normalized: number;
  onChange: (value: number) => void;
}) {
  const uiValue = paramToUi(param, normalized);
  const display = label.includes("Cut")
    ? `${Math.round(uiValue)} Hz`
    : uiValue.toFixed(1);
  return (
    <label className="block text-[11px]">
      <span className="flex items-center justify-between gap-2">
        <span className="truncate text-neutral-400">{label}</span>
        <span className="shrink-0 font-mono text-neutral-300">{display}</span>
      </span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.001}
        value={normalized}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-1 h-1.5 w-full cursor-pointer appearance-none rounded bg-neutral-800 accent-amber-400"
      />
    </label>
  );
}
