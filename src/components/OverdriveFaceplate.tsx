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

interface PedalStyle {
  /** Main name printed on the pedal face. */
  label: string;
  /** Small secondary line (model/brand). */
  subLabel?: string;
  body: string;
  text: string;
  accent: string;
  /** LED colour when powered. */
  led?: string;
  bossTreadle?: boolean;
  round?: boolean;
  wide?: boolean;
  /** Use a block face font instead of script. */
  blockFont?: boolean;
}

/** Enclosure styling by model (colours/shapes evoke the real pedals). */
function pedalStyle(effectIndex: number): PedalStyle {
  switch (effectIndex) {
    case 1100: // Treble Boost: gold Rangemaster-style box
      return {
        label: "Treble Boost",
        subLabel: "RANGEMASTER",
        body: "linear-gradient(180deg,#d4aa42,#a67c28)",
        text: "#1f1606",
        accent: "#1f1606",
        led: "#facc15",
        blockFont: true,
      };
    case 1101: // Xotic RC Booster: deep red mini
      return {
        label: "RC Booster",
        subLabel: "XOTIC",
        body: "linear-gradient(180deg,#8e1f2f,#5f1220)",
        text: "#f5e9e9",
        accent: "#d8b4b4",
        led: "#f87171",
      };
    case 1102: // Strymon Sunset: wide cream dual drive
      return {
        label: "Sunset",
        subLabel: "STRYMON",
        body: "linear-gradient(180deg,#ece6d6,#d4c9ad)",
        text: "#2a251c",
        accent: "#8a7a5c",
        led: "#fbbf24",
        wide: true,
        blockFont: true,
      };
    case 1103: // Ibanez TS808: tube-screamer green
      return {
        label: "Tube Screamer",
        subLabel: "Ibanez TS808",
        body: "linear-gradient(180deg,#2f9e57,#1a7a3e)",
        text: "#f3fff6",
        accent: "#d7f5e2",
        led: "#4ade80",
      };
    case 1104: // Boss OD-1: yellow compact
      return {
        label: "Over Drive",
        subLabel: "OD-1",
        body: "linear-gradient(180deg,#f2c230,#d9a50f)",
        text: "#1a1a1a",
        accent: "#1a1a1a",
        led: "#ef4444",
        bossTreadle: true,
        blockFont: true,
      };
    case 1105: // T-Rex Moller Drive: dark blue-black
      return {
        label: "Møller",
        subLabel: "T-REX",
        body: "linear-gradient(180deg,#232a3a,#12161f)",
        text: "#dbe4f5",
        accent: "#7ea4d8",
        led: "#60a5fa",
      };
    case 1106: // Klon Centaur Gold: gold enclosure
      return {
        label: "Centaur",
        subLabel: "KLON",
        body: "linear-gradient(180deg,#e8cc72,#bf9540)",
        text: "#2a1e05",
        accent: "#2a1e05",
        led: "#ef4444",
      };
    case 1107: // B.K. Butler Tube Drive: black/cream
      return {
        label: "Tube Driver",
        subLabel: "B.K. BUTLER",
        body: "linear-gradient(180deg,#2a2a2a,#131313)",
        text: "#ece5d3",
        accent: "#c9a45c",
        led: "#f97316",
        blockFont: true,
      };
    case 1108: // EHX Big Muff Pi V7: wide black/silver box
      return {
        label: "Big Muff π",
        subLabel: "ELECTRO-HARMONIX NYC",
        body: "linear-gradient(180deg,#3a3a3a,#171717)",
        text: "#e8e8e8",
        accent: "#d4d4d4",
        led: "#ef4444",
        wide: true,
      };
    case 1109: // Dunlop Fuzz Face: round red pedal
      return {
        label: "Fuzz Face",
        subLabel: "DUNLOP",
        body: "radial-gradient(circle at 35% 30%,#e85a5a,#b91c1c 70%)",
        text: "#fff7f7",
        accent: "#fff7f7",
        led: "#fca5a5",
        round: true,
      };
    case 1110: // ProCo Rat Big Box: wide black box
      return {
        label: "RAT",
        subLabel: "PRO CO · BIG BOX",
        body: "linear-gradient(180deg,#262626,#0f0f0f)",
        text: "#f0f0f0",
        accent: "#f0f0f0",
        led: "#ef4444",
        wide: true,
        blockFont: true,
      };
    case 1111: // Boss DS-1: orange compact
      return {
        label: "Distortion",
        subLabel: "DS-1",
        body: "linear-gradient(180deg,#f06a1a,#c24f0a)",
        text: "#1a1a1a",
        accent: "#1a1a1a",
        led: "#ef4444",
        bossTreadle: true,
        blockFont: true,
      };
    case 1112: // Fulltone Fulldrive2: red with cream lettering
      return {
        label: "Full-Drive 2",
        subLabel: "FULLTONE",
        body: "linear-gradient(180deg,#c92530,#8f1420)",
        text: "#f7ead9",
        accent: "#f7ead9",
        led: "#86efac",
      };
    case 1113: // Carvin VLD1 Legacy Drive: black/gold
      return {
        label: "Legacy Drive",
        subLabel: "CARVIN VLD1",
        body: "linear-gradient(180deg,#232323,#101010)",
        text: "#e8e4da",
        accent: "#c9a45c",
        led: "#fbbf24",
        blockFont: true,
      };
    case 1114: // Boss HM-2: black/orange heavy-metal compact
      return {
        label: "Heavy Metal",
        subLabel: "HM-2",
        body: "linear-gradient(180deg,#1f1f1f,#0f0f0f)",
        text: "#f59a4a",
        accent: "#f59a4a",
        led: "#ef4444",
        bossTreadle: true,
        blockFont: true,
      };
    case 1115: // ZVEX Fuzz Factory: hand-painted cream/red
      return {
        label: "Fuzz Factory",
        subLabel: "Z.VEX",
        body: "linear-gradient(180deg,#efe3c8,#d9c69c)",
        text: "#7a1f1f",
        accent: "#7a1f1f",
        led: "#ef4444",
      };
    case 1116: // Ampeg Scrambler: Ampeg blue
      return {
        label: "Scrambler",
        subLabel: "AMPEG",
        body: "linear-gradient(180deg,#2b5d8a,#1b3d5c)",
        text: "#eaf2fa",
        accent: "#9fc7e8",
        led: "#93c5fd",
        blockFont: true,
      };
    case 1117: // DOD Overdrive Preamp 250: yellow/grey
      return {
        label: "Overdrive 250",
        subLabel: "DOD",
        body: "linear-gradient(180deg,#f0cf3a,#caa217)",
        text: "#2a2408",
        accent: "#2a2408",
        led: "#ef4444",
        blockFont: true,
      };
    case 1118: // Boss MT-2 Metal Zone: black compact
      return {
        label: "Metal Zone",
        subLabel: "MT-2",
        body: "linear-gradient(180deg,#2e2e33,#141417)",
        text: "#f0f0f0",
        accent: "#ff7a26",
        led: "#ef4444",
        bossTreadle: true,
        blockFont: true,
        wide: true,
      };
    case 1119: // ProCo Rat: black box
      return {
        label: "RAT",
        subLabel: "PRO CO",
        body: "linear-gradient(180deg,#262626,#0f0f0f)",
        text: "#f0f0f0",
        accent: "#f0f0f0",
        led: "#ef4444",
        blockFont: true,
      };
    case 1120: // EHX Big Muff Pi: wide black/silver box
      return {
        label: "Big Muff π",
        subLabel: "ELECTRO-HARMONIX",
        body: "linear-gradient(180deg,#3a3a3a,#171717)",
        text: "#e8e8e8",
        accent: "#d4d4d4",
        led: "#ef4444",
        wide: true,
      };
    case 1121: // MXR Distortion+: yellow box
      return {
        label: "Distortion +",
        subLabel: "MXR",
        body: "linear-gradient(180deg,#f0cf3a,#c8a410)",
        text: "#2a2408",
        accent: "#2a2408",
        led: "#ef4444",
        blockFont: true,
      };
    default:
      return {
        label: "Overdrive",
        body: "linear-gradient(180deg,#2b2b2b,#171717)",
        text: "#e5e5e5",
        accent: "#d4d4d4",
        led: "#ef4444",
      };
  }
}

function formatValue(param: EffectParamDef, uiValue: number): string {
  if (param.type === "db") return `${uiValue.toFixed(1)} dB`;
  if (param.type === "hz") return `${Math.round(uiValue)} Hz`;
  if (param.unit === "dB") return `${uiValue.toFixed(1)} dB`;
  return uiValue.toFixed(1);
}

interface OverdriveFaceplateProps {
  chainIndex: number;
  effect: EffectDto;
}

/**
 * Stompbox-style visual editor for overdrive/distortion/fuzz effects:
 * pedal enclosure styled per model, catalog knobs on top, LED,
 * side jacks and footswitch (treadle on Boss-style pedals, round
 * enclosure on the Fuzz Face).
 */
export function OverdriveFaceplate({
  chainIndex,
  effect,
}: OverdriveFaceplateProps) {
  const updateEffectParam = useDeviceStore((state) => state.updateEffectParam);
  const toggleEffect = useDeviceStore((state) => state.toggleEffect);

  const def = effectDef(effect.effectIndex);
  if (!def) return null;

  const style = pedalStyle(effect.effectIndex);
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

  const knobSize =
    knobParams.length <= 1
      ? 72
      : knobParams.length === 2
        ? 64
        : knobParams.length === 3
          ? 58
          : knobParams.length === 4
            ? 54
            : 48;

  const knobs = (
    <>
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
    </>
  );

  const footswitch = style.bossTreadle ? (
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
  );

  const ledColor = style.led ?? "#ef4444";
  const brand = (
    <div className={style.round ? "flex w-full flex-col items-center gap-1" : "flex items-start justify-between gap-2"}>
      <div className={style.round ? "text-center" : "min-w-0"}>
        {style.subLabel ? (
          <div
            className="text-[9px] font-bold uppercase tracking-[0.25em] opacity-80"
            style={{ color: style.text }}
          >
            {style.subLabel}
          </div>
        ) : null}
        <div
          className={"truncate leading-tight " + (style.blockFont ? "text-lg font-black uppercase tracking-wide" : "text-xl italic")}
          style={{
            fontFamily: style.blockFont
              ? "'Arial Black','Franklin Gothic Medium','Impact',sans-serif"
              : "'Segoe Script','Brush Script MT','Apple Chancery',cursive",
            textShadow: "0 1px 3px rgba(0,0,0,0.45)",
            color: style.text,
          }}
        >
          {style.label}
        </div>
      </div>
      <div className={"flex flex-col items-center gap-0.5 " + (style.round ? "mt-1" : "shrink-0")}>
        <span
          className="h-2.5 w-2.5 rounded-full border border-black/60"
          style={{
            background: powered ? ledColor : "#3f3f46",
            boxShadow: powered ? `0 0 8px ${ledColor}` : "none",
          }}
        />
        <span className="text-[8px] font-semibold tracking-wider" style={{ color: style.text }}>
          {style.bossTreadle ? "CHECK" : "ON"}
        </span>
      </div>
    </div>
  );

  return (
    <section className="overflow-hidden rounded-[2px] border border-[var(--at-line)] bg-[var(--at-panel)] shadow-lg">
      <div className="flex items-center gap-2 border-b border-[var(--at-line)] bg-[#141414] px-3 py-2 text-xs">
        <span className="rounded bg-[var(--at-panel-3)] px-2 py-0.5 font-mono text-[11px] text-[var(--at-muted)]">
          SLOT {chainIndex}
        </span>
        <span className="truncate text-[var(--at-ink)]">
          {tone?.basedOn ?? tone?.name ?? "Overdrive"}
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
        {style.round ? (
          <div
            className="flex aspect-square w-full max-w-[340px] flex-col items-center rounded-full border border-black/70 px-10 pb-8 pt-10 shadow-xl"
            style={{ background: style.body, color: style.text }}
          >
            {brand}
            <div className="mt-4 flex items-start justify-center gap-5">
              {knobs}
            </div>
            {footswitch}
          </div>
        ) : (
          <div
            className={`at-texture at-bevel relative w-full rounded-[2px] border border-black/70 px-5 pb-4 pt-3 ${
              style.wide ? "max-w-xl" : "max-w-md"
            }`}
            style={{ background: style.body, color: style.text }}
          >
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

            {brand}
            <div className="mt-2 flex flex-wrap items-start justify-center gap-x-5 gap-y-3">
              {knobs}
            </div>
            {footswitch}
          </div>
        )}
      </div>
    </section>
  );
}
