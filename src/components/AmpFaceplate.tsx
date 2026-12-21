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
  /** Hardware knob finish for this panel. */
  finish: "ivory" | "black";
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
      panel: "linear-gradient(180deg,#2a2a2a,#161616)",
      panelText: "#f2f2f2",
      finish: "black",
      accent: "#ff7a26",
    };
  }
  if (n.includes("blackface")) {
    return {
      tolex: "linear-gradient(180deg,#1b1b1b,#0c0c0c)",
      panel: "linear-gradient(180deg,#1c1c1c,#0e0e0e)",
      panelText: "#e8e8e8",
      finish: "black",
      accent: "#d8e6f5",
    };
  }
  if (n.includes("twin") || n.includes("dlux") || n.includes("bassmen")) {
    return {
      tolex: "linear-gradient(180deg,#1b1b1b,#0c0c0c)",
      panel: "linear-gradient(180deg,#dcdcdc,#b4b4b4)",
      panelText: "#141414",
      finish: "black",
      accent: "#2aa79b",
    };
  }
  if (n.startsWith("ace")) {
    return {
      tolex: "linear-gradient(180deg,#2e2419,#17110b)",
      panel: "linear-gradient(180deg,#453422,#2a1f12)",
      panelText: "#ecd9a8",
      finish: "ivory",
      accent: "#c9a227",
    };
  }
  if (n.startsWith("cali") || n.startsWith("solo")) {
    return {
      tolex: "linear-gradient(180deg,#1c1c1c,#0d0d0d)",
      panel: "linear-gradient(180deg,#2a1414,#150b0b)",
      panelText: "#f3e2e2",
      finish: "black",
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
      panel: "linear-gradient(180deg,#1d1d1d,#0f0f0f)",
      panelText: "#e8e8e8",
      finish: "black",
      accent: "#c8102e",
    };
  }
  if (n.startsWith("ht06")) {
    return {
      tolex: "linear-gradient(180deg,#14181f,#0a0d12)",
      panel: "linear-gradient(180deg,#26303f,#141a23)",
      panelText: "#dbe7f5",
      finish: "black",
      accent: "#4f83cc",
    };
  }
  if (n.startsWith("b 18") || n.startsWith("b 50")) {
    return {
      tolex: "linear-gradient(180deg,#10151c,#090c10)",
      panel: "linear-gradient(180deg,#24303e,#121922)",
      panelText: "#cfd8e3",
      finish: "black",
      accent: "#8fb8dd",
    };
  }
  if (n.startsWith("maz")) {
    return {
      tolex: "linear-gradient(180deg,#1b1b1b,#0c0c0c)",
      panel: "linear-gradient(180deg,#e3d7bd,#c9b992)",
      panelText: "#1c1a14",
      finish: "black",
      accent: "#8a6d2f",
    };
  }
  if (n.startsWith("jazz")) {
    return {
      tolex: "linear-gradient(180deg,#3d3d3d,#242424)",
      panel: "linear-gradient(180deg,#5a5a5a,#3a3a3a)",
      panelText: "#f0f0f0",
      finish: "black",
      accent: "#dedede",
    };
  }
  // JCM/JVM/JCB/Legacy and the default: brass Marshall-style faceplate.
  return {
    tolex: "linear-gradient(180deg,#1b1b1b,#0c0c0c)",
    panel:
      "linear-gradient(180deg, rgba(255,255,255,0.25), rgba(255,255,255,0) 16%), linear-gradient(180deg,#d8b667,#c9a24d 45%,#b08a37)",
    panelText: "#171310",
    finish: "ivory",
    accent: "#8a1f1f",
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
 * Hardware-style visual editor for amp / amp+cab / cab effects: a tolex
 * head with a brass control panel, real knobs, power rocker and input jack,
 * plus a speaker cabinet section with cab/mic controls.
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
    logoText.length > 22 ? "text-xl" : logoText.length > 12 ? "text-2xl" : "text-3xl";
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

  const selectClass =
    "max-w-52 rounded-[2px] border border-[var(--at-line)] bg-[#111] px-1.5 py-1 text-[11px] text-[var(--at-ink)] outline-none focus:border-[var(--at-orange)]";

  return (
    <section className="overflow-hidden rounded-[2px] border border-[var(--at-line)] bg-[var(--at-panel)] shadow-[0_2px_10px_rgba(0,0,0,0.5)]">
      {/* Chrome bar: slot + model selectors */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--at-line)] bg-[var(--at-panel-2)] px-2.5 py-1.5 text-[11px]">
        <span className="rounded-[2px] border border-[var(--at-line)] bg-[#111] px-1.5 py-0.5 font-mono text-[10px] text-[var(--at-orange)]">
          SLOT {chainIndex}
        </span>
        {hasAmp ? (
          <label className="flex items-center gap-1 text-[var(--at-dim)]">
            <span className="at-label text-[9px]">Amp</span>
            <select
              value={ampIndex}
              onChange={(event) =>
                void setAmpModel(chainIndex, Number(event.target.value))
              }
              className={selectClass}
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
          <label className="flex items-center gap-1 text-[var(--at-dim)]">
            <span className="at-label text-[9px]">Cab</span>
            <select
              value={cabIndex}
              onChange={(event) =>
                void setCabModel(chainIndex, Number(event.target.value))
              }
              className={selectClass}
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
          <label className="flex items-center gap-1 text-[var(--at-dim)]">
            <span className="at-label text-[9px]">Mic</span>
            <select
              value={micIndex}
              onChange={(event) =>
                void setMicModel(
                  chainIndex,
                  micParamIndex,
                  Number(event.target.value),
                )
              }
              className={selectClass}
            >
              {MIC_TYPES.map((mic, index) => (
                <option key={index} value={index}>
                  {mic.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <span className="ml-auto flex items-center gap-1.5 text-[10px] text-[var(--at-dim)]">
          <span className={`h-1.5 w-1.5 rounded-full ${powered ? "bg-[#9fd06a] shadow-[0_0_5px_rgba(159,208,106,0.9)]" : "bg-[#555]"}`} />
          {powered ? "on" : "off"}
        </span>
      </div>

      {(hasAmp && ampManual) || (!hasAmp && cabManual) ? (
        <p
          className="truncate border-b border-[var(--at-line)] bg-[#191919] px-2.5 py-1 text-[10px] italic text-[var(--at-dim)]"
          title={(hasAmp && ampManual ? ampManual : cabManual)?.description}
        >
          {(hasAmp && ampManual ? ampManual : cabManual)?.description}
        </p>
      ) : null}

      {hasAmp ? (
        <div className="bg-[#0f0f0f] p-3">
          <div className="relative mx-auto max-w-3xl">
            {/* Head cabinet */}
            <div
              className="at-texture relative overflow-hidden rounded-[3px] border border-black shadow-[0_10px_22px_rgba(0,0,0,0.65)]"
              style={{ background: palette.tolex }}
            >
              {/* leather handle */}
              <div className="absolute left-1/2 top-0 z-10 -translate-x-1/2">
                <div className="h-1.5 w-24 rounded-b-[2px] border border-black/60 bg-[linear-gradient(180deg,#6b4a2c,#3a2614)] shadow" />
              </div>

              <div className="p-2.5 pt-4">
                {/* Grille with piping */}
                <div className="rounded-[2px] border border-black/70 bg-[#0d0d0d] p-[3px]">
                  <div className="at-grille flex h-24 items-center justify-center rounded-[1px] border border-[#b9ac8c]/40 shadow-[inset_0_0_24px_rgba(0,0,0,0.85)] sm:h-28">
                    <span
                      className={`${logoSizeClass} at-wordmark px-4 text-center uppercase leading-tight`}
                      style={{
                        color: powered ? "#ece5d4" : "rgba(236,229,212,0.4)",
                        textShadow: "0 2px 5px rgba(0,0,0,0.9)",
                      }}
                    >
                      {logoText}
                    </span>
                  </div>
                </div>

                {/* Brass control panel */}
                <div
                  className="at-texture at-brushed at-bevel relative mt-1.5 flex flex-wrap items-end gap-x-4 gap-y-2 rounded-[1px] border border-black/60 px-3 pb-2 pt-2"
                  style={{ background: palette.panel, color: palette.panelText }}
                >
                  {/* Power rocker + pilot lamp */}
                  <div className="flex flex-col items-center gap-1 pb-4">
                    <button
                      type="button"
                      title={powered ? "Power off" : "Power on"}
                      aria-pressed={powered}
                      onClick={() => void toggleEffect(chainIndex)}
                      className="flex h-8 w-6 items-center justify-center rounded-[2px] border border-black/80 bg-[#0c0c0c] p-[2px] shadow-inner"
                    >
                      <span
                        className="h-full w-full rounded-[1px]"
                        style={{
                          background: powered
                            ? "linear-gradient(180deg,#ff6a60,#cf231d)"
                            : "linear-gradient(180deg,#3f3f46,#1d1d20)",
                          boxShadow: powered
                            ? "0 0 10px rgba(239,68,68,0.85), inset 0 1px 3px rgba(255,180,170,0.6)"
                            : "inset 0 1px 3px rgba(0,0,0,0.7)",
                        }}
                      />
                    </button>
                    <span
                      className="h-1.5 w-1.5 rounded-full border border-black/50"
                      style={{
                        background: powered ? palette.accent : "#2e2e2e",
                        boxShadow: powered ? `0 0 6px ${palette.accent}` : "none",
                      }}
                    />
                    <span className="at-label text-[7px] font-semibold">Power</span>
                  </div>

                  {/* Knobs */}
                  <div className="flex flex-1 flex-wrap items-end justify-center gap-x-4 gap-y-2">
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
                          textColor={palette.panelText}
                          finish={palette.finish}
                          size={46}
                          onChange={(value) =>
                            updateEffectParam(chainIndex, paramIndex, value)
                          }
                        />
                      );
                    })}
                  </div>

                  {/* Input jack */}
                  <div className="flex flex-col items-center gap-1 pb-6">
                    <svg width="30" height="34" viewBox="0 0 34 40" aria-hidden="true">
                      <circle cx="17" cy="14" r="9" fill="#0a0a0a" stroke="#2b2b2b" strokeWidth="3" />
                      <circle cx="17" cy="14" r="9" fill="none" stroke="#8d8d8d" strokeWidth="1.4" />
                      <circle cx="17" cy="14" r="3.5" fill="#1f1f1f" />
                      <path
                        d="M17 22 C 17 32, 26 30, 27 38"
                        fill="none"
                        stroke="#0a0a0a"
                        strokeWidth="4"
                        strokeLinecap="round"
                      />
                    </svg>
                    <span className="at-label text-[7px] font-semibold">Input</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {hasCab ? (
        <div className="border-t border-[var(--at-line)] bg-[#141414] p-3">
          <div className="mx-auto max-w-3xl overflow-hidden rounded-[2px] border border-[var(--at-line)]">
            {/* Speaker cabinet */}
            <div className="at-tolex at-texture p-2">
              <div
                className="at-grille relative flex items-center justify-center rounded-[1px] border border-black/60 shadow-[inset_0_0_20px_rgba(0,0,0,0.8)]"
                style={{ minHeight: hasAmp ? 92 : 132 }}
              >
                {/* speaker cones */}
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-5">
                  {(hasAmp ? [0, 1] : [0, 1, 2, 3]).map((i) => (
                    <div
                      key={i}
                      className="rounded-full"
                      style={{
                        width: hasAmp ? 58 : 62,
                        height: hasAmp ? 58 : 62,
                        background:
                          "radial-gradient(circle at 50% 50%, #3a3a3a 0 12%, #191919 13% 20%, #2e2e2e 21% 34%, #111 35% 37%, #262626 38% 55%, #0d0d0d 56%)",
                        boxShadow:
                          "inset 0 0 12px rgba(0,0,0,0.9), 0 2px 5px rgba(0,0,0,0.6)",
                      }}
                    />
                  ))}
                </div>
                <div className="relative z-10 px-4 text-center">
                  <div className="at-label text-[8px] font-bold text-[#9a9a9a] [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]">
                    Speaker Cabinet
                  </div>
                  <div
                    className="at-wordmark mt-1 text-base uppercase text-[rgba(240,235,222,0.9)] [text-shadow:0_2px_6px_rgba(0,0,0,0.95)]"
                  >
                    {cabLabel}
                  </div>
                </div>
              </div>
            </div>

            {/* Cab / mic controls */}
            <div className="space-y-2.5 border-t border-[var(--at-line)] bg-[var(--at-panel)] p-2.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="block text-[10px]">
                  <span className="at-label mb-1 block text-[var(--at-dim)]">Cabinet</span>
                  <select
                    value={cabIndex}
                    onChange={(e) => void setCabModel(chainIndex, Number(e.target.value))}
                    className="w-full rounded-[2px] border border-[var(--at-line)] bg-[#111] px-1.5 py-1 text-[11px] text-[var(--at-ink)] outline-none focus:border-[var(--at-orange)]"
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
                <label className="block text-[10px]">
                  <span className="at-label mb-1 block text-[var(--at-dim)]">Microphone</span>
                  <select
                    value={micIndex}
                    onChange={(e) =>
                      void setMicModel(chainIndex, micParamIndex, Number(e.target.value))
                    }
                    className="w-full rounded-[2px] border border-[var(--at-line)] bg-[#111] px-1.5 py-1 text-[11px] text-[var(--at-ink)] outline-none focus:border-[var(--at-orange)]"
                  >
                    {MIC_TYPES.map((mic, i) => (
                      <option key={i} value={i}>
                        {mic.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-start justify-center gap-x-5 gap-y-2 border-t border-[#2a2a2a] pt-2">
                {cabSliderParams.map((paramIndex) => {
                  const param = def.effect_param_list[paramIndex];
                  if (!param) return null;
                  const normalized = effect.params[paramIndex] ?? 0;
                  const ui = paramToUi(param, normalized);
                  const display =
                    param.type === "hz" || /cut/i.test(param.label)
                      ? `${Math.round(ui)} Hz`
                      : param.type === "db" || param.unit === "dB"
                        ? `${ui.toFixed(1)} dB`
                        : ui.toFixed(1);
                  return (
                    <Knob
                      key={paramIndex}
                      label={paramLabel(param.label)}
                      value={normalized}
                      display={display}
                      defaultValue={uiToParam(param, param.default)}
                      textColor="#c9c9c9"
                      finish="black"
                      size={48}
                      onChange={(value) => updateEffectParam(chainIndex, paramIndex, value)}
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
