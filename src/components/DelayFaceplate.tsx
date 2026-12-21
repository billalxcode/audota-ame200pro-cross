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

interface DelayStyle {
  label: string;
  subLabel: string;
  body: string;
  text: string;
  accent: string;
  led: string;
  screen: string;
  screenText: string;
}

function delayStyle(effectIndex: number): DelayStyle {
  switch (effectIndex) {
    case 1800: // Digital Delay
      return {
        label: "Digital Delay",
        subLabel: "AME · DD",
        body: "linear-gradient(180deg,#3b3f43,#232629 60%,#151719)",
        text: "#e9edee",
        accent: "#7fb069",
        led: "#7fb069",
        screen: "#0e1a12",
        screenText: "#9fe07a",
      };
    case 1801: // Analog Delay
      return {
        label: "Analog Delay",
        subLabel: "BUCKET BRIGADE",
        body: "linear-gradient(180deg,#d8cdb4,#b3a583 60%,#8c7f61)",
        text: "#241f16",
        accent: "#8a5a2b",
        led: "#ef4444",
        screen: "#241a0e",
        screenText: "#f0b060",
      };
    case 1802: // Memory Man
      return {
        label: "Memory Man",
        subLabel: "ELECTRO-HARMONIX",
        body: "linear-gradient(180deg,#c9cdd2,#9aa0a8 60%,#6f757d)",
        text: "#15181b",
        accent: "#2b5ea7",
        led: "#60a5fa",
        screen: "#0e1622",
        screenText: "#8fc4ff",
      };
    case 1803: // Boss DM
      return {
        label: "DM Delay",
        subLabel: "BOSS DM SERIES",
        body: "linear-gradient(180deg,#4a4a4e,#2a2a2e 60%,#18181b)",
        text: "#f0eef2",
        accent: "#d46a9a",
        led: "#ef4444",
        screen: "#1a1014",
        screenText: "#f08ab8",
      };
    case 1804: // Reverse
      return {
        label: "Reverse",
        subLabel: "BACKWARDS ECHO",
        body: "linear-gradient(180deg,#5a4a80,#382b54 60%,#211934)",
        text: "#f3eefc",
        accent: "#c4a0ff",
        led: "#a78bfa",
        screen: "#130f1e",
        screenText: "#c4a0ff",
      };
    case 1805: // PingPong
      return {
        label: "PingPong",
        subLabel: "STEREO DELAY",
        body: "linear-gradient(180deg,#3f7d7a,#24514f 60%,#143130)",
        text: "#edfbf9",
        accent: "#7fe0d6",
        led: "#2dd4bf",
        screen: "#0a1a19",
        screenText: "#7fe0d6",
      };
    case 1806: // Dynamic
      return {
        label: "Dynamic Delay",
        subLabel: "PLAY-RESPONSIVE",
        body: "linear-gradient(180deg,#c46a24,#8f4713 60%,#5e2d09)",
        text: "#fff5ea",
        accent: "#ffd0a1",
        led: "#fb923c",
        screen: "#1c1006",
        screenText: "#ffc98f",
      };
    default:
      return {
        label: "Delay",
        subLabel: "FX",
        body: "linear-gradient(180deg,#3a3a3a,#171717)",
        text: "#e5e5e5",
        accent: "#d4d4d4",
        led: "#ef4444",
        screen: "#111",
        screenText: "#ddd",
      };
  }
}

function formatValue(param: EffectParamDef, uiValue: number): string {
  if (param.type === "ms" || param.unit === "ms")
    return `${Math.round(uiValue)} ms`;
  if (param.type === "db" || param.unit === "dB")
    return `${uiValue.toFixed(1)} dB`;
  return uiValue.toFixed(1);
}

interface DelayFaceplateProps {
  chainIndex: number;
  effect: EffectDto;
}

/**
 * Hardware-style delay editor: a model-styled stompbox with an LCD showing
 * the delay time (free or tempo-synced), knobs for every continuous
 * parameter, a sync switch and the tempo subdivision picker.
 */
export function DelayFaceplate({ chainIndex, effect }: DelayFaceplateProps) {
  const updateEffectParam = useDeviceStore((state) => state.updateEffectParam);
  const toggleEffect = useDeviceStore((state) => state.toggleEffect);

  const def = effectDef(effect.effectIndex);
  if (!def) return null;

  const style = delayStyle(effect.effectIndex);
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

  const syncEntry = params.find(({ param }) => param.type === "mode");
  const bpmEntry = params.find(({ param }) => param.type === "bpm");
  const timeEntry = params.find(
    ({ param }) => param.type === "ms" || param.unit === "ms",
  );
  const enumEntries = params.filter(
    ({ param }) =>
      param.enum && param.type !== "mode" && param.type !== "bpm",
  );
  const knobEntries = params.filter(
    ({ param }) => !param.enum && param.type !== "mode" && param.type !== "bpm",
  );

  const syncOn = syncEntry
    ? paramToUi(syncEntry.param, effect.params[syncEntry.paramIndex] ?? 0) >= 0.5
    : false;

  const timeDisplay = (() => {
    if (syncOn && bpmEntry) {
      const ui = paramToUi(bpmEntry.param, effect.params[bpmEntry.paramIndex] ?? 0);
      const option = bpmEntry.param.enum?.[Math.round(ui)];
      return option ? paramLabel(option) : "SYNC";
    }
    if (timeEntry) {
      const ui = paramToUi(timeEntry.param, effect.params[timeEntry.paramIndex] ?? 0);
      return `${Math.round(ui)} ms`;
    }
    return "--";
  })();

  const knobSize = knobEntries.length <= 3 ? 62 : knobEntries.length <= 5 ? 54 : 48;

  const chip = (active: boolean) =>
    `rounded-[2px] border px-1.5 py-0.5 text-[9px] uppercase tracking-[0.06em] transition-colors ${
      active
        ? "border-black/60 bg-black/25 font-semibold"
        : "border-black/20 opacity-60 hover:opacity-100"
    }`;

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

          {/* LCD */}
          <div
            className="mt-2.5 flex items-center gap-2 rounded-[2px] border border-black/60 px-2.5 py-1.5"
            style={{ background: style.screen }}
          >
            <span
              className="font-mono text-[16px] tabular-nums tracking-[0.12em]"
              style={{ color: style.screenText, textShadow: `0 0 8px ${style.screenText}55` }}
            >
              {timeDisplay}
            </span>
            <span className="at-label ml-auto flex items-center gap-2 text-[7px] opacity-70" style={{ color: style.screenText }}>
              {syncEntry ? (
                <button
                  type="button"
                  onClick={() =>
                    updateEffectParam(
                      chainIndex,
                      syncEntry.paramIndex,
                      uiToParam(syncEntry.param, syncOn ? 0 : 1),
                    )
                  }
                  className={`rounded-[2px] border px-1.5 py-0.5 ${
                    syncOn
                      ? "border-current font-bold"
                      : "border-transparent opacity-70 hover:opacity-100"
                  }`}
                >
                  Sync
                </button>
              ) : null}
              <span>Delay</span>
            </span>
          </div>

          {/* Tempo subdivisions */}
          {syncOn && bpmEntry?.param.enum ? (
            <div className="mt-2 flex flex-wrap gap-1">
              {bpmEntry.param.enum.map((option, optionIndex) => {
                const selected =
                  Math.round(
                    paramToUi(
                      bpmEntry.param,
                      effect.params[bpmEntry.paramIndex] ?? 0,
                    ),
                  ) === optionIndex;
                return (
                  <button
                    key={optionIndex}
                    type="button"
                    onClick={() =>
                      updateEffectParam(
                        chainIndex,
                        bpmEntry.paramIndex,
                        uiToParam(bpmEntry.param, optionIndex),
                      )
                    }
                    className={chip(selected)}
                    style={{ color: style.text }}
                  >
                    {paramLabel(option)}
                  </button>
                );
              })}
            </div>
          ) : null}

          {/* Knobs */}
          <div className="mt-3 flex flex-wrap items-start justify-center gap-x-4 gap-y-3">
            {knobEntries.map(({ param, paramIndex }) => {
              const normalized = effect.params[paramIndex] ?? 0;
              return (
                <Knob
                  key={paramIndex}
                  label={
                    param.type === "ms" || param.unit === "ms"
                      ? "Time"
                      : paramLabel(param.label)
                  }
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

          {/* Enum switches (e.g. Memory Man type) */}
          {enumEntries.length > 0 ? (
            <div className="mt-3 space-y-2 border-t border-black/20 pt-2">
              {enumEntries.map(({ param, paramIndex }) => {
                const selected = Math.round(
                  paramToUi(param, effect.params[paramIndex] ?? 0),
                );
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
                        className={chip(selected === optionIndex)}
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
