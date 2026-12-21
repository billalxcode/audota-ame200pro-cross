import { useMemo, useRef, useState } from "react";

import {
  EFFECTS,
  GROUP_ORDER,
  effectName,
  effectToneSetting,
  groupName,
  type EffectDef,
} from "../catalogs";
import { useDeviceStore } from "../store/device";
import { GearThumb } from "./GearThumb";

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

  // Pointer-based drag: WebKitGTK does not reliably support HTML5 drags.
  const drag = useRef<{
    index: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const [ghost, setGhost] = useState<{
    index: number;
    x: number;
    y: number;
    overChain: boolean;
  } | null>(null);

  function chainUnder(x: number, y: number): boolean {
    const el = document.elementFromPoint(x, y);
    return !!el?.closest("[data-gear-drop]");
  }

  function setChainHighlight(on: boolean) {
    document.querySelectorAll<HTMLElement>("[data-gear-drop]").forEach((el) => {
      el.dataset.gearOver = on ? "true" : "false";
    });
  }

  function onGearPointerDown(e: React.PointerEvent, def: EffectDef) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      index: def.effect_index,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
  }

  function onGearPointerMove(e: React.PointerEvent) {
    const current = drag.current;
    if (!current) return;
    if (
      !current.moved &&
      Math.hypot(e.clientX - current.startX, e.clientY - current.startY) > 5
    ) {
      current.moved = true;
    }
    if (!current.moved) return;
    const overChain = chainUnder(e.clientX, e.clientY);
    setGhost({ index: current.index, x: e.clientX, y: e.clientY, overChain });
    setChainHighlight(overChain);
  }

  function onGearPointerUp(e: React.PointerEvent) {
    const current = drag.current;
    drag.current = null;
    setGhost(null);
    setChainHighlight(false);
    if (!current?.moved) return;
    if (!chainUnder(e.clientX, e.clientY)) return;
    const def = EFFECTS.find((item) => item.effect_index === current.index);
    if (def) void addEffect(def);
  }

  function cancelGearDrag() {
    drag.current = null;
    setGhost(null);
    setChainHighlight(false);
  }

  return (
    <aside className="flex w-[300px] shrink-0 flex-col border-l border-[var(--at-line)] bg-[var(--at-bg-2)]">
      <div className="flex h-9 items-center justify-between border-b border-[var(--at-line)] px-3">
        <span className="at-wordmark text-[12px] leading-none text-[var(--at-ink)]">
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

      <div className="border-b border-[var(--at-line)] px-3 py-2">
        <div className="flex h-8 items-center gap-2 rounded-[2px] border border-[var(--at-line)] bg-[#111] px-2">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="shrink-0 text-[var(--at-dim)]">
            <circle cx="5" cy="5" r="3.6" stroke="currentColor" strokeWidth="1.2" />
            <path d="m8 8 3 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          </svg>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search gear or real model"
            className="w-full bg-transparent text-[11px] text-[var(--at-ink)] outline-none placeholder:text-[var(--at-dim)]"
          />
        </div>
      </div>

      {/* Quick filter icon row */}
      <div className="grid grid-cols-5 gap-1 border-b border-[var(--at-line)] px-3 py-2">
        {QUICK_FILTERS.map((filter) => (
          <button
            key={filter.id}
            type="button"
            title={filter.title}
            onClick={() => setQuick(filter.id)}
            className={`at-focus flex h-8 w-full items-center justify-center rounded-[2px] border text-[var(--at-muted)] transition-colors ${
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
      <div className="flex h-9 items-center justify-between border-b border-[var(--at-line)] px-3">
        <button
          type="button"
          onClick={() => setTab("type")}
          className={`at-label flex h-full items-center gap-1.5 border-b text-[10.5px] ${
            tab === "type"
              ? "border-[var(--at-orange)] text-[var(--at-orange)]"
              : "border-transparent text-[var(--at-dim)] hover:text-[var(--at-muted)]"
          }`}
        >
          <TagGlyph />
          Type
        </button>
        <button
          type="button"
          onClick={() => setTab("collection")}
          className={`at-label flex h-full items-center gap-1.5 border-b text-[10.5px] ${
            tab === "collection"
              ? "border-[var(--at-orange)] text-[var(--at-orange)]"
              : "border-transparent text-[var(--at-dim)] hover:text-[var(--at-muted)]"
          }`}
        >
          <StackGlyph />
          Collection
        </button>
        <span className="text-[10px] text-[var(--at-dim)]">
          Drag to chain
        </span>
      </div>

      {tab === "type" && !quickGroups ? (
        <div className="flex flex-wrap gap-1 border-b border-[var(--at-line)] px-3 py-2">
          {GROUP_ORDER.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGroup(g)}
              className={`at-label rounded-[2px] border px-1.5 py-1 text-[10px] leading-none transition-colors ${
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

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {tab === "collection" ? (
          collectionSections.length === 0 ? (
            <EmptyGear />
          ) : (
            collectionSections.map((section) => (
              <div key={section.group} className="mb-3">
                <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] text-[var(--at-dim)]">
                  <span className="at-label">{groupName(section.group)}</span>
                  <span className="font-mono">{section.items.length}</span>
                </div>
                <GearGrid
                  items={section.items}
                  onPointerDown={onGearPointerDown}
                  onPointerMove={onGearPointerMove}
                  onPointerUp={onGearPointerUp}
                  onPointerCancel={cancelGearDrag}
                  onAdd={(def) => void addEffect(def)}
                />
              </div>
            ))
          )
        ) : effects.length === 0 ? (
          <EmptyGear />
        ) : (
          <GearGrid
            items={effects}
            onPointerDown={onGearPointerDown}
            onPointerMove={onGearPointerMove}
            onPointerUp={onGearPointerUp}
            onPointerCancel={cancelGearDrag}
            onAdd={(def) => void addEffect(def)}
          />
        )}
      </div>

      {ghost ? (
        <div
          className={`pointer-events-none fixed z-[100] flex h-[58px] w-[96px] items-center rounded-[2px] border bg-[#0e0e0e] p-[3px] shadow-[0_8px_18px_rgba(0,0,0,0.65)] ${
            ghost.overChain
              ? "border-[var(--at-orange)] ring-1 ring-[var(--at-orange)]/50"
              : "border-[#454545] opacity-80"
          }`}
          style={{ left: ghost.x + 14, top: ghost.y + 12 }}
        >
          <GearThumb effectIndex={ghost.index} variant="shop" />
        </div>
      ) : null}
    </aside>
  );
}

function EmptyGear() {
  return (
    <p className="px-1 py-6 text-center text-[11px] text-[var(--at-dim)]">
      No gear matches this filter.
    </p>
  );
}

function GearGrid({
  items,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onAdd,
}: {
  items: EffectDef[];
  onPointerDown: (e: React.PointerEvent, def: EffectDef) => void;
  onPointerMove: (e: React.PointerEvent) => void;
  onPointerUp: (e: React.PointerEvent) => void;
  onPointerCancel: () => void;
  onAdd: (def: EffectDef) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-x-2.5 gap-y-3">
      {items.map((def) => {
        const tone = effectToneSetting(def.effect_index);
        return (
          <div key={def.effect_index} className="group flex min-w-0 flex-col">
            <div
              onPointerDown={(e) => onPointerDown(e, def)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
              onDoubleClick={() => onAdd(def)}
              title={`${effectName(def.effect_index)}${tone?.basedOn ? ` — ${tone.basedOn}` : ""} (drag to chain, double-click to add)`}
              className="flex h-[58px] cursor-grab touch-none select-none items-center justify-center overflow-hidden rounded-[2px] border border-[#454545] bg-[#0e0e0e] p-[3px] transition-colors hover:border-[var(--at-orange)] active:cursor-grabbing"
            >
              <GearThumb effectIndex={def.effect_index} variant="shop" />
            </div>
            <div className="mt-1 flex h-4 items-center justify-center truncate text-center text-[10.5px] leading-none text-[var(--at-muted)] group-hover:text-[var(--at-ink)]">
              {effectName(def.effect_index)}
            </div>
          </div>
        );
      })}
    </div>
  );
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
