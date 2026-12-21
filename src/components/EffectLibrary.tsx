import { useMemo, useState } from "react";

import {
  EFFECTS,
  GROUP_ORDER,
  effectName,
  effectToneSetting,
  groupName,
  type EffectDef,
} from "../catalogs";
import { useDeviceStore } from "../store/device";
import { EFFECT_DRAG_MIME } from "./PresetEditor";

type QuickFilter = "all" | "amp" | "stomp" | "fx" | "rack";

const QUICK_FILTERS: { id: QuickFilter; title: string; groups: string[] | null }[] = [
  { id: "all", title: "All gear", groups: null },
  { id: "amp", title: "Amps & cabinets", groups: ["G_AMP_CAB"] },
  { id: "stomp", title: "Stompboxes", groups: ["G_OD", "G_COMP"] },
  { id: "fx", title: "Modulation & filters", groups: ["G_FX", "G_FILTER"] },
  { id: "rack", title: "Rack effects", groups: ["G_DELAY", "G_REVERB", "G_EQ", "G_NOISE_GATE", "G_LEVEL"] },
];

export function EffectLibrary() {
  const addEffect = useDeviceStore((state) => state.addEffect);
  const [quick, setQuick] = useState<QuickFilter>("all");
  const [group, setGroup] = useState<(typeof GROUP_ORDER)[number]>(GROUP_ORDER[0]);
  const [tab, setTab] = useState<"type" | "collection">("type");
  const [query, setQuery] = useState("");

  const needle = query.trim().toLowerCase();
  const matches = (def: EffectDef) => {
    if (!needle) return true;
    const name = effectName(def.effect_index).toLowerCase();
    const tone = effectToneSetting(def.effect_index);
    return (
      name.includes(needle) ||
      String(def.effect_index).includes(needle) ||
      (tone?.basedOn?.toLowerCase().includes(needle) ?? false)
    );
  };

  const quickGroups =
    QUICK_FILTERS.find((f) => f.id === quick)?.groups ?? null;

  const effects = useMemo(() => {
    return EFFECTS.filter((effect) => {
      if (quickGroups && !quickGroups.includes(effect.effect_group)) return false;
      if (tab === "type" && !quickGroups && effect.effect_group !== group) return false;
      return matches(effect);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quick, group, tab, needle]);

  const collectionSections = useMemo(() => {
    if (tab !== "collection") return [];
    return GROUP_ORDER.map((g) => ({
      group: g,
      items: EFFECTS.filter((e) => e.effect_group === g && matches(e)),
    })).filter((section) => section.items.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, needle]);

  function onDragStart(e: React.DragEvent, def: EffectDef) {
    e.dataTransfer.setData(EFFECT_DRAG_MIME, String(def.effect_index));
    e.dataTransfer.effectAllowed = "copy";
  }

  return (
    <aside className="flex w-[300px] shrink-0 flex-col border-l border-[var(--at-line)] bg-[var(--at-bg-2)]">
      <div className="flex items-center justify-between border-b border-[var(--at-line)] px-3 py-2">
        <span className="at-wordmark text-[13px] text-[var(--at-ink)]">
          Gear <span className="text-[var(--at-orange)]">Shop</span>
        </span>
        <button
          type="button"
          className="at-btn at-focus flex h-6 w-6 items-center justify-center"
          title="Collapse"
          aria-label="Collapse gear shop"
        >
          <svg width="10" height="8" viewBox="0 0 10 8" fill="none" aria-hidden="true">
            <path d="M1 1h8M1 4h8M1 7h8" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <div className="border-b border-[var(--at-line)] p-2">
        <div className="flex items-center gap-2 rounded-[2px] border border-[var(--at-line)] bg-[#111] px-2">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="shrink-0 text-[var(--at-dim)]">
            <circle cx="5" cy="5" r="3.6" stroke="currentColor" strokeWidth="1.2" />
            <path d="m8 8 3 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          </svg>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search gear or real model"
            className="w-full bg-transparent py-1.5 text-[11.5px] text-[var(--at-ink)] outline-none placeholder:text-[var(--at-dim)]"
          />
        </div>
      </div>

      {/* Quick filter icon row */}
      <div className="flex items-center justify-center gap-1 border-b border-[var(--at-line)] px-2 py-1.5">
        {QUICK_FILTERS.map((filter) => (
          <button
            key={filter.id}
            type="button"
            title={filter.title}
            onClick={() => setQuick(filter.id)}
            className={`at-focus flex h-8 w-9 items-center justify-center rounded-[2px] border text-[var(--at-muted)] transition-colors ${
              quick === filter.id
                ? "border-[#5a4a2c] bg-[#33291a] text-[var(--at-orange)]"
                : "border-transparent hover:border-[var(--at-line)] hover:text-[var(--at-ink)]"
            }`}
          >
            <QuickGlyph id={filter.id} />
          </button>
        ))}
      </div>

      {/* Type / Collection */}
      <div className="flex items-center gap-3 border-b border-[var(--at-line)] px-3 py-1.5">
        <button
          type="button"
          onClick={() => setTab("type")}
          className={`at-label flex items-center gap-1.5 py-1 text-[10px] ${
            tab === "type" ? "text-[var(--at-orange)]" : "text-[var(--at-dim)] hover:text-[var(--at-muted)]"
          }`}
        >
          <TagGlyph />
          Type
        </button>
        <button
          type="button"
          onClick={() => setTab("collection")}
          className={`at-label flex items-center gap-1.5 py-1 text-[10px] ${
            tab === "collection" ? "text-[var(--at-orange)]" : "text-[var(--at-dim)] hover:text-[var(--at-muted)]"
          }`}
        >
          <StackGlyph />
          Collection
        </button>
        <span className="ml-auto text-[9px] text-[var(--at-dim)]">
          drag to chain
        </span>
      </div>

      {tab === "type" && !quickGroups ? (
        <div className="flex flex-wrap gap-1 border-b border-[var(--at-line)] px-2 py-1.5">
          {GROUP_ORDER.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGroup(g)}
              className={`at-label rounded-[2px] border px-1.5 py-0.5 text-[9px] transition-colors ${
                group === g
                  ? "border-[#5a4a2c] bg-[#33291a] text-[var(--at-orange)]"
                  : "border-transparent text-[var(--at-dim)] hover:text-[var(--at-muted)]"
              }`}
            >
              {groupName(g)}
            </button>
          ))}
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {tab === "collection" ? (
          collectionSections.length === 0 ? (
            <EmptyGear />
          ) : (
            collectionSections.map((section) => (
              <div key={section.group} className="mb-3">
                <div className="at-label mb-1.5 px-1 text-[9px] text-[var(--at-dim)]">
                  {groupName(section.group)}
                </div>
                <GearGrid items={section.items} onDragStart={onDragStart} onAdd={(def) => void addEffect(def)} />
              </div>
            ))
          )
        ) : effects.length === 0 ? (
          <EmptyGear />
        ) : (
          <GearGrid items={effects} onDragStart={onDragStart} onAdd={(def) => void addEffect(def)} />
        )}
      </div>
    </aside>
  );
}

function EmptyGear() {
  return (
    <p className="px-2 py-6 text-[11px] text-[var(--at-dim)]">
      No gear matches this filter.
    </p>
  );
}

function GearGrid({
  items,
  onDragStart,
  onAdd,
}: {
  items: EffectDef[];
  onDragStart: (e: React.DragEvent, def: EffectDef) => void;
  onAdd: (def: EffectDef) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-x-2 gap-y-2.5">
      {items.map((def) => {
        const tone = effectToneSetting(def.effect_index);
        return (
          <div key={def.effect_index} className="group min-w-0">
            <div
              draggable
              onDragStart={(e) => onDragStart(e, def)}
              onDoubleClick={() => onAdd(def)}
              title={`${effectName(def.effect_index)}${tone?.basedOn ? ` — ${tone.basedOn}` : ""} (drag to chain, double-click to add)`}
              className="cursor-grab overflow-hidden rounded-[2px] border border-[#454545] bg-[#0e0e0e] p-[3px] transition-colors hover:border-[var(--at-orange)] active:cursor-grabbing"
            >
              <MiniGear def={def} />
            </div>
            <div className="mt-1 truncate text-center text-[10px] leading-tight text-[var(--at-muted)] group-hover:text-[var(--at-ink)]">
              {effectName(def.effect_index)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Tiny illustrated faceplate used in the gear browser. */
function MiniGear({ def }: { def: EffectDef }) {
  const group = def.effect_group;
  const knobs = Math.max(1, Math.min(6, def.effect_param_num));

  if (group === "G_AMP_CAB" && def.effect_index === 1502) {
    return (
      <div className="at-tolex flex h-[52px] items-center justify-center overflow-hidden rounded-[1px] border border-black/60 p-1">
        <div className="at-grille flex h-full w-full items-center justify-center gap-1 rounded-[1px] border border-black/50">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="h-4 w-4 rounded-full"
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

  if (group === "G_AMP_CAB") {
    return (
      <div className="flex h-[52px] flex-col overflow-hidden rounded-[1px] border border-black/60">
        <div className="at-tolex relative flex h-[30px] items-center justify-center border-b-2 border-[#b9a06a]">
          <span className="at-wordmark text-[10px] text-[#e9e2d2]">AME</span>
          <span className="absolute right-1 top-1 h-1 w-1 rounded-full bg-[#d23c2e]" />
        </div>
        <div className="at-gold flex h-[22px] items-center justify-center gap-1.5 px-1.5">
          <span className="h-2 w-1.5 rounded-[1px] border border-black/50 bg-[#c0392b]" />
          {Array.from({ length: knobs }).map((_, i) => (
            <span
              key={i}
              className="h-2 w-2 rounded-full border border-black/40 bg-[#efe7d2] shadow-[inset_0_-1px_1px_rgba(0,0,0,0.35)]"
            />
          ))}
          <span className="ml-auto h-2 w-2 rounded-full border border-black/50 bg-[#0d0d0d]" />
        </div>
      </div>
    );
  }

  const enclosure = pedalColor(group);
  return (
    <div className="flex h-[52px] items-center justify-center rounded-[1px] bg-[#0d0d0d]">
      <div
        className="flex h-[46px] w-[52px] flex-col items-center justify-between rounded-[2px] border border-black/60 px-1 py-1 shadow-inner"
        style={{ background: enclosure.bg, color: enclosure.ink }}
      >
        <div className="flex w-full items-center justify-between">
          <span className="at-label text-[5px] font-bold opacity-80">
            {enclosure.tag}
          </span>
          <span className="h-1 w-1 rounded-full bg-black/40" />
        </div>
        <div className="flex items-center justify-center gap-[3px]">
          {Array.from({ length: Math.min(knobs, 4) }).map((_, i) => (
            <span
              key={i}
              className="h-[6px] w-[6px] rounded-full border border-black/40"
              style={{
                background:
                  "radial-gradient(circle at 35% 30%, rgba(255,255,255,0.6), rgba(0,0,0,0.35))",
              }}
            />
          ))}
        </div>
        <span className="h-[3px] w-4 rounded-full bg-black/35" />
      </div>
    </div>
  );
}

function pedalColor(group: string): { bg: string; ink: string; tag: string } {
  switch (group) {
    case "G_OD":
      return { bg: "linear-gradient(180deg,#2f8a4e,#1b6336)", ink: "#f2fff6", tag: "DRIVE" };
    case "G_COMP":
      return { bg: "linear-gradient(180deg,#b23a3a,#7c2020)", ink: "#fff4f4", tag: "COMP" };
    case "G_EQ":
      return { bg: "linear-gradient(180deg,#4f6f57,#30463a)", ink: "#f0f7f1", tag: "EQ" };
    case "G_DELAY":
      return { bg: "linear-gradient(180deg,#46648a,#2b3f58)", ink: "#f0f6ff", tag: "DELAY" };
    case "G_REVERB":
      return { bg: "linear-gradient(180deg,#5a4a80,#372b54)", ink: "#f5f1ff", tag: "VERB" };
    case "G_FX":
      return { bg: "linear-gradient(180deg,#3f7d7a,#24514f)", ink: "#effcfa", tag: "MOD" };
    case "G_FILTER":
      return { bg: "linear-gradient(180deg,#5c4a78,#392d4e)", ink: "#f5f1ff", tag: "FILTER" };
    case "G_NOISE_GATE":
      return { bg: "linear-gradient(180deg,#4c4842,#2c2925)", ink: "#f4f4f4", tag: "GATE" };
    case "G_LEVEL":
      return { bg: "linear-gradient(180deg,#555049,#332f2b)", ink: "#f4f4f4", tag: "LEVEL" };
    default:
      return { bg: "linear-gradient(180deg,#444,#262626)", ink: "#eee", tag: "FX" };
  }
}

function QuickGlyph({ id }: { id: QuickFilter }) {
  const common = { width: 16, height: 16, viewBox: "0 0 16 16", fill: "none" } as const;
  switch (id) {
    case "amp":
      return (
        <svg {...common} aria-hidden="true">
          <rect x="2" y="3" width="12" height="10" rx="1" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="6" cy="10" r="2.2" stroke="currentColor" strokeWidth="1.1" />
          <path d="M9.5 6h3M9.5 9h3" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
        </svg>
      );
    case "stomp":
      return (
        <svg {...common} aria-hidden="true">
          <rect x="4" y="2" width="8" height="12" rx="1" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="8" cy="6" r="1.4" stroke="currentColor" strokeWidth="1.1" />
          <path d="M8 10.5v1.5" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
        </svg>
      );
    case "fx":
      return (
        <svg {...common} aria-hidden="true">
          <path d="M2 8c2-4 4-4 6 0s4 4 6 0" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
    case "rack":
      return (
        <svg {...common} aria-hidden="true">
          <rect x="2" y="4" width="12" height="8" rx="0.5" stroke="currentColor" strokeWidth="1.2" />
          <path d="M4 8h2M8 8h2M12 8h0" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          <circle cx="6" cy="10" r="0.8" fill="currentColor" />
          <circle cx="10" cy="10" r="0.8" fill="currentColor" />
        </svg>
      );
    default:
      return (
        <svg {...common} aria-hidden="true">
          <rect x="2" y="2" width="5" height="5" stroke="currentColor" strokeWidth="1.1" />
          <rect x="9" y="2" width="5" height="5" stroke="currentColor" strokeWidth="1.1" />
          <rect x="2" y="9" width="5" height="5" stroke="currentColor" strokeWidth="1.1" />
          <rect x="9" y="9" width="5" height="5" stroke="currentColor" strokeWidth="1.1" />
        </svg>
      );
  }
}

function TagGlyph() {
  return (
    <svg width="11" height="11" viewBox="0 0 11 11" fill="none" aria-hidden="true">
      <path d="M1.5 1.5h4L10 6 6 10 1.5 5.5v-4Z" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
      <circle cx="3.6" cy="3.6" r="0.9" fill="currentColor" />
    </svg>
  );
}

function StackGlyph() {
  return (
    <svg width="11" height="11" viewBox="0 0 11 11" fill="none" aria-hidden="true">
      <path d="M5.5 1 10 3.5 5.5 6 1 3.5 5.5 1Z" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" />
      <path d="m1 5.6 4.5 2.5L10 5.6M1 7.8l4.5 2.5L10 7.8" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" />
    </svg>
  );
}
