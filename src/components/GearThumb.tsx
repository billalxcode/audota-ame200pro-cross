import { effectDef, effectToneSetting } from "../catalogs";

export type GearThumbVariant = "shop" | "chain";

interface GearThumbProps {
  effectIndex: number;
  variant?: GearThumbVariant;
  /** Effect enabled: lights the LED. */
  powered?: boolean;
}

type Shape = "box" | "round" | "treadle" | "rack" | "wide" | "head" | "cab";

interface GearLook {
  /** Enclosure gradient start/end. */
  from: string;
  to: string;
  ink: string;
  shape: Shape;
  tag: string;
}

const GROUP_TAG: Record<string, string> = {
  G_OD: "DRIVE",
  G_COMP: "COMP",
  G_FILTER: "FILTER",
  G_NOISE_GATE: "GATE",
  G_AMP_CAB: "AMP",
  G_EQ: "EQ",
  G_FX: "FX",
  G_DELAY: "DELAY",
  G_REVERB: "VERB",
  G_LEVEL: "LEVEL",
};

/** Enclosure families per effect group; the index picks a variant. */
const GROUP_PALETTES: Record<string, [string, string][]> = {
  G_OD: [
    ["#2f8a4e", "#1b6336"],
    ["#d4762a", "#9c4c14"],
    ["#b23a3a", "#7c2020"],
    ["#d8b35a", "#a37c2c"],
    ["#3f6fa8", "#264772"],
    ["#3a3a3a", "#171717"],
  ],
  G_COMP: [
    ["#b23a3a", "#7c2020"],
    ["#d8d5cc", "#a8a49a"],
    ["#3a3a3a", "#171717"],
    ["#c98a3a", "#8a5a1c"],
  ],
  G_FILTER: [
    ["#6a5a8f", "#43386a"],
    ["#3f7d7a", "#24514f"],
    ["#d4762a", "#9c4c14"],
    ["#3f6fa8", "#264772"],
  ],
  G_NOISE_GATE: [["#4c4842", "#2c2925"]],
  G_EQ: [
    ["#4f6f57", "#30463a"],
    ["#2c2c2c", "#101010"],
    ["#d8d5cc", "#a8a49a"],
  ],
  G_FX: [
    ["#3f7d7a", "#24514f"],
    ["#3f6fa8", "#264772"],
    ["#6a5a8f", "#43386a"],
    ["#d4762a", "#9c4c14"],
    ["#8a8a8a", "#565656"],
  ],
  G_DELAY: [
    ["#46648a", "#2b3f58"],
    ["#3f7d7a", "#24514f"],
    ["#8a8a8a", "#565656"],
  ],
  G_REVERB: [
    ["#5a4a80", "#372b54"],
    ["#3f6fa8", "#264772"],
    ["#4f6f57", "#30463a"],
  ],
  G_LEVEL: [["#555049", "#332f2b"]],
  G_AMP_CAB: [["#3a3125", "#191510"]],
};

/** Recognisable real-world model overrides (basedOn names from the manual). */
function modelOverride(basedOn: string): Partial<GearLook> | null {
  const b = basedOn.toLowerCase();
  const box = (from: string, to: string, ink = "#f7f4ec"): Partial<GearLook> => ({
    from,
    to,
    ink,
  });
  if (b.includes("tube screamer") || b.includes("ts808"))
    return box("#2f9e57", "#1a7a3e");
  if (b.includes("klon")) return box("#e0c46a", "#ac852f", "#2a1e05");
  if (b.includes("rat")) return box("#333333", "#111111");
  if (b.includes("fuzz face")) return { ...box("#d94a4a", "#a11c1c"), shape: "round" };
  if (b.includes("big muff")) return { ...box("#3d3d3d", "#141414"), shape: "wide" };
  if (b.includes("metal zone")) return box("#333333", "#141414");
  if (b.includes("ds-1") || b.includes("ds1")) return box("#e86a17", "#b34d08", "#1a1208");
  if (b.includes("hm-2")) return box("#2a2a2a", "#111111");
  if (b.includes("dyna comp")) return box("#cf2e2e", "#8f1414");
  if (b.includes("distortion +") || b.includes("distortion plus"))
    return box("#eec93a", "#c8a410", "#201a05");
  if (b.includes("phase")) return box("#d4762a", "#8f4713");
  if (b.includes("mxr")) return box("#d8d5cc", "#a8a49a", "#1c1c1c");
  if (b.includes("boss")) return box("#dcdcd6", "#b0b0a6", "#1c1c1c");
  if (b.includes("wah")) return box("#2f2f2f", "#0f0f0f");
  if (b.includes("carbon copy")) return box("#2f4a3a", "#16261d");
  if (b.includes("strymon")) return box("#e6dfcf", "#bfb49a", "#241f17");
  return null;
}

function gearLook(effectIndex: number): GearLook {
  const def = effectDef(effectIndex);
  const group = def?.effect_group ?? "";
  const tone = effectToneSetting(effectIndex);
  const basedOn = tone?.basedOn ?? "";

  // Iconic models whose manual entry has no basedOn name.
  if (effectIndex === 1100) {
    // Treble Boost: gold Rangemaster-style box.
    return { from: "#d4aa42", to: "#a67c28", ink: "#1f1606", shape: "box", tag: "DRIVE" };
  }
  if (effectIndex === 1104) {
    // Drive One (Boss OD-1): yellow compact.
    return { from: "#f2c230", to: "#c79a0e", ink: "#1a1a1a", shape: "treadle", tag: "DRIVE" };
  }

  if (group === "G_AMP_CAB") {
    return effectIndex === 1502
      ? { from: "#2b2620", to: "#14110d", ink: "#efe3c4", shape: "cab", tag: "CAB" }
      : { from: "#3a3125", to: "#191510", ink: "#efe3c4", shape: "head", tag: "AMP" };
  }

  const palette = GROUP_PALETTES[group] ?? [["#444444", "#1c1c1c"]];
  const [from, to] = palette[Math.abs(effectIndex) % palette.length];
  const base: GearLook = {
    from,
    to,
    ink: "#f7f4ec",
    shape: "box",
    tag: GROUP_TAG[group] ?? "FX",
  };

  const override = modelOverride(basedOn);
  const merged: GearLook = { ...base, ...override };

  // Shape rules that depend on the family, not only the model name.
  if (merged.shape === "box") {
    if (group === "G_EQ") merged.shape = "rack";
    else if (group === "G_NOISE_GATE" || group === "G_LEVEL") merged.shape = "rack";
    else if (effectIndex === 1201) merged.shape = "treadle"; // CS Comp (Boss)
  }
  return merged;
}

function knobCount(effectIndex: number): number {
  const def = effectDef(effectIndex);
  const n = def?.effect_param_num ?? 2;
  return Math.max(1, Math.min(5, n));
}

/**
 * Small illustrated faceplate for one effect model, shared by the gear
 * browser and the signal chain. Each model gets its own enclosure colour,
 * shape (stompbox, treadle, round fuzz, rack EQ, amp head, cabinet) and knob
 * layout so the blocks are recognisable at a glance.
 */
export function GearThumb({
  effectIndex,
  variant = "shop",
  powered = true,
}: GearThumbProps) {
  const look = gearLook(effectIndex);
  const shop = variant === "shop";
  const knobs = knobCount(effectIndex);

  if (look.shape === "head") {
    return (
      <div className={`flex ${shop ? "h-full w-full" : "h-[26px] w-full"} flex-col overflow-hidden rounded-[1px] border border-black/60`}>
        <div className={`at-tolex relative flex items-center justify-center border-b border-[#b9a06a] ${shop ? "h-[58%]" : "h-[13px]"}`}>
          <span className={`at-wordmark ${shop ? "text-[9px]" : "text-[5px]"} text-[#d8d0bc]`}>
            AME
          </span>
          <span className="absolute right-1 top-1 h-1 w-1 rounded-full bg-[#d23c2e]" />
        </div>
        <div className={`at-gold flex flex-1 items-center justify-center gap-[2px] ${shop ? "px-1.5" : "px-1"}`}>
          <span className={`${shop ? "h-2 w-1.5" : "h-[4px] w-[3px]"} rounded-[1px] border border-black/50 bg-[#b3271d]`} />
          {Array.from({ length: shop ? Math.min(knobs, 5) : 3 }).map((_, i) => (
            <span
              key={i}
              className={`${shop ? "h-2 w-2" : "h-[4px] w-[4px]"} rounded-full border border-black/40 bg-[#efe7d2] shadow-[inset_0_-1px_1px_rgba(0,0,0,0.35)]`}
            />
          ))}
          <span className={`ml-auto rounded-full border border-black/50 bg-[#0d0d0d] ${shop ? "h-2 w-2" : "h-[4px] w-[4px]"}`} />
        </div>
      </div>
    );
  }

  if (look.shape === "cab") {
    return (
      <div className={`at-tolex flex h-full w-full items-center justify-center overflow-hidden rounded-[1px] border border-black/60 ${shop ? "p-1" : "p-[2px]"}`}>
        <div className="at-grille flex h-full w-full items-center justify-center gap-1 rounded-[1px] border border-black/50">
          {Array.from({ length: shop ? 3 : 2 }).map((_, i) => (
            <span
              key={i}
              className={`rounded-full ${shop ? "h-4 w-4" : "h-[9px] w-[9px]"}`}
              style={{
                background:
                  "radial-gradient(circle at 50% 50%, #4a4a4a 0 18%, #161616 19% 36%, #333 37% 60%, #101010 61%)",
              }}
            />
          ))}
        </div>
      </div>
    );
  }

  const enclosureSize = shop
    ? look.shape === "round"
      ? "h-[46px] w-[46px]"
      : look.shape === "rack"
        ? "h-[42px] w-full"
        : look.shape === "wide"
          ? "h-[46px] w-[72px]"
          : "h-[46px] w-[60px]"
    : look.shape === "round"
      ? "h-[38px] w-[38px]"
      : "h-[44px] w-[36px]";

  const knobSize = shop ? "h-[6px] w-[6px]" : "h-[4px] w-[4px]";
  const isRound = look.shape === "round";
  const isRack = look.shape === "rack";
  const isTreadle = look.shape === "treadle";

  return (
    <div
      className={`at-texture at-bevel relative flex flex-col items-center justify-between border border-black/60 px-1 py-1 ${enclosureSize} ${
        isRound ? "rounded-full" : "rounded-[2px]"
      }`}
      style={{ background: `linear-gradient(180deg, ${look.from}, ${look.to})`, color: look.ink }}
    >
      <div className={`flex w-full items-center ${isRound ? "justify-center" : "justify-between"}`}>
        <span className={`at-label font-bold opacity-85 ${shop ? "text-[5.5px]" : "text-[4.5px]"} ${isRound ? "hidden" : ""}`}>
          {look.tag}
        </span>
        <span
          className={`rounded-full border border-black/50 ${shop ? "h-1.5 w-1.5" : "h-1 w-1"}`}
          style={{
            background: powered ? "#c8ff9a" : "#2a2a2a",
            boxShadow: powered ? "0 0 4px rgba(200,255,154,0.9)" : "none",
          }}
        />
      </div>

      <div className={`flex w-full items-center justify-center ${isRack ? "gap-[3px]" : "gap-[2px]"} ${isRound ? "flex-wrap px-1.5" : ""}`}>
        {Array.from({ length: Math.min(knobs, isRound ? 4 : isRack ? 6 : 4) }).map((_, i) => (
          <span
            key={i}
            className={`rounded-full border border-black/40 ${knobSize}`}
            style={{
              background:
                "radial-gradient(circle at 35% 30%, rgba(255,255,255,0.6), rgba(0,0,0,0.35))",
            }}
          />
        ))}
      </div>

      {isTreadle ? (
        <span className="mb-0.5 h-[7px] w-full rounded-[1px] border border-black/60 bg-[repeating-linear-gradient(180deg,#2a2a2a_0_2px,#141414_2px_4px)]" />
      ) : (
        <span className={`rounded-full border border-black/50 bg-[radial-gradient(circle_at_38%_32%,#f4f4f5,#a1a1aa_60%,#52525b)] ${shop ? "h-3 w-3" : "h-2 w-2"}`} />
      )}
    </div>
  );
}
