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
  body: string;
  text: string;
  accent: string;
  bossTreadle?: boolean;
  round?: boolean;
  wide?: boolean;
}

/** Enclosure styling by model (colours/shapes evoke the real pedals). */
function pedalStyle(effectIndex: number): PedalStyle {
  switch (effectIndex) {
    case 1100: // Treble Boost: gold Rangemaster-style box
      return {
        body: "linear-gradient(180deg,#c29a3f,#96722a)",
        text: "#201806",
        accent: "#201806",
      };
    case 1101: // Xotic RC Booster: deep red mini
      return {
        body: "linear-gradient(180deg,#8e1f2f,#5f1220)",
        text: "#f5e9e9",
        accent: "#d8b4b4",
      };
    case 1102: // Strymon Sunset: wide cream unit
      return {
        body: "linear-gradient(180deg,#e8e2d4,#cfc6b0)",
        text: "#26221a",
        accent: "#8a7a5c",
        wide: true,
      };
    case 1103: // Ibanez TS808: tube-screamer green
      return {
        body: "linear-gradient(180deg,#1e9e4a,#147a38)",
        text: "#ffffff",
        accent: "#ffffff",
      };
    case 1104: // Boss OD-1: yellow compact
      return {
        body: "linear-gradient(180deg,#f2c230,#d9a50f)",
        text: "#1c1c1c",
        accent: "#1c1c1c",
        bossTreadle: true,
      };
    case 1105: // T-Rex Moller Drive: dark blue-black
      return {
        body: "linear-gradient(180deg,#232a3a,#12161f)",
        text: "#dbe4f5",
        accent: "#7ea4d8",
      };
    case 1106: // Klon Centaur Gold: gold enclosure
      return {
        body: "linear-gradient(180deg,#e3c46a,#b8933a)",
        text: "#2a1e05",
        accent: "#2a1e05",
      };
    case 1107: // B.K. Butler Tube Drive: black with cream face
      return {
        body: "linear-gradient(180deg,#2a2a2a,#131313)",
        text: "#ece5d3",
        accent: "#c9a45c",
      };
    case 1108: // EHX Big Muff Pi V7: wide black/silver box
      return {
        body: "linear-gradient(180deg,#3a3a3a,#171717)",
        text: "#e8e8e8",
        accent: "#cfcfcf",
        wide: true,
      };
    case 1109: // Dunlop Fuzz Face: round red pedal
      return {
        body: "radial-gradient(circle at 35% 30%,#e04848,#b91c1c 70%)",
        text: "#ffffff",
        accent: "#ffffff",
        round: true,
      };
    case 1110: // ProCo Rat Big Box: wide black box
      return {
        body: "linear-gradient(180deg,#262626,#0f0f0f)",
        text: "#f0f0f0",
        accent: "#f0f0f0",
        wide: true,
      };
    case 1111: // Boss DS-1: orange compact
      return {
        body: "linear-gradient(180deg,#e86a17,#c2510a)",
        text: "#ffffff",
        accent: "#ffffff",
        bossTreadle: true,
      };
    case 1112: // Fulltone Fulldrive2: red with cream lettering
      return {
        body: "linear-gradient(180deg,#c2202c,#8f1420)",
        text: "#f7ead9",
        accent: "#f7ead9",
      };
    case 1113: // Carvin VLD1 Legacy Drive: black
      return {
        body: "linear-gradient(180deg,#232323,#101010)",
        text: "#e8e4da",
        accent: "#b08d4f",
      };
    case 1114: // Boss HM-2: orange/black heavy-metal compact
      return {
        body: "linear-gradient(180deg,#e86a17,#b34d08)",
        text: "#ffffff",
        accent: "#ffffff",
        bossTreadle: true,
      };
    case 1115: // ZVEX Fuzz Factory: hand-painted cream/red
      return {
        body: "linear-gradient(180deg,#efe3c8,#d9c69c)",
        text: "#7a1f1f",
        accent: "#7a1f1f",
      };
    case 1116: // Ampeg Scrambler: Ampeg blue
      return {
        body: "linear-gradient(180deg,#2b5d8a,#1b3d5c)",
        text: "#eaf2fa",
        accent: "#9fc7e8",
      };
    case 1117: // DOD Overdrive Preamp 250: yellow
      return {
        body: "linear-gradient(180deg,#eec93a,#caa217)",
        text: "#201a05",
        accent: "#201a05",
      };
    case 1118: // Boss MT-2 Metal Zone: black/orange compact
      return {
        body: "linear-gradient(180deg,#2e2e33,#141417)",
        text: "#f0f0f0",
        accent: "#ff7a26",
        bossTreadle: true,
      };
    case 1119: // ProCo Rat: black box
      return {
        body: "linear-gradient(180deg,#262626,#0f0f0f)",
        text: "#f0f0f0",
        accent: "#f0f0f0",
      };
    case 1120: // EHX Big Muff Pi: wide black/silver box
      return {
        body: "linear-gradient(180deg,#3a3a3a,#171717)",
        text: "#e8e8e8",
        accent: "#cfcfcf",
        wide: true,
      };
    case 1121: // MXR Distortion Plus: yellow box
      return {
        body: "linear-gradient(180deg,#eec93a,#c8a410)",
        text: "#201a05",
        accent: "#201a05",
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
      className="mt-4 block h-16 w-full rounded-md border border-black/70 shadow-inner transition-transform active:translate-y-0.5"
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

  const brand = (
    <div className="flex items-start justify-between gap-2">
      <span
        className="truncate text-lg italic leading-tight"
        style={{
          fontFamily:
            "'Segoe Script','Brush Script MT','Apple Chancery',cursive",
          textShadow: "0 1px 3px rgba(0,0,0,0.45)",
        }}
      >
        {tone?.basedOn ?? tone?.name ?? "Overdrive"}
      </span>
      <span className="flex flex-col items-center gap-0.5">
        <span
          className="h-2.5 w-2.5 rounded-full border border-black/60"
          style={{
            background: powered ? "#ef4444" : "#3f3f46",
            boxShadow: powered ? "0 0 8px rgba(239,68,68,0.9)" : "none",
          }}
        />
        <span className="text-[8px] font-semibold tracking-wider">CHECK</span>
      </span>
    </div>
  );

  return (
    <section className="overflow-hidden rounded-xl border border-neutral-700 bg-neutral-900 shadow-lg">
      <div className="flex items-center gap-2 border-b border-neutral-800 bg-neutral-950/60 px-3 py-2 text-xs">
        <span className="rounded bg-neutral-800 px-2 py-0.5 font-mono text-[11px] text-neutral-400">
          SLOT {chainIndex}
        </span>
        <span className="truncate text-neutral-300">
          {tone?.basedOn ?? tone?.name ?? "Overdrive"}
        </span>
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
      {tone ? (
        <p
          className="truncate border-b border-neutral-800 bg-neutral-950/40 px-3 py-1 text-[11px] italic text-neutral-500"
          title={tone.description}
        >
          {tone.description}
        </p>
      ) : null}

      <div className="flex justify-center bg-neutral-950/70 p-4">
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
            className={`relative w-full rounded-lg border border-black/70 px-5 pb-4 pt-3 shadow-xl ${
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
              <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-neutral-400 bg-neutral-800">
                <span className="h-1.5 w-1.5 rounded-full bg-black" />
              </span>
              <span className="mt-0.5 text-[8px] font-semibold tracking-wider">
                IN
              </span>
            </span>
            <span className="absolute -right-2 top-10 flex flex-col items-center">
              <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-neutral-400 bg-neutral-800">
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
