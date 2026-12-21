import { useEffect, useRef, useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";

import { commands } from "../bindings";
import {
  EFFECTS,
  FX_INDEX_AMP,
  FX_INDEX_AMP_CAB,
  FX_INDEX_CAB,
  effectName,
  isCompressorEffect,
  isEqEffect,
  isOverdriveEffect,
} from "../catalogs";
import { useDeviceStore } from "../store/device";
import { AddEffectDialog, type EffectDialogMode } from "./AddEffectDialog";
import { AmpFaceplate } from "./AmpFaceplate";
import { CompressorFaceplate } from "./CompressorFaceplate";
import { EffectCard } from "./EffectCard";
import { EqFaceplate } from "./EqFaceplate";
import { OverdriveFaceplate } from "./OverdriveFaceplate";

export const EFFECT_DRAG_MIME = "application/x-ame-effect-index";

function formatBpm(value: number | null | undefined): string {
  return (value ?? 0).toFixed(1).padStart(5, "0");
}

function pedalStyle(effectIndex: number): { bg: string; ink: string; tag: string } {
  if (effectIndex === 1502)
    return { bg: "linear-gradient(180deg,#2b2620,#14110d)", ink: "#efe3c4", tag: "CAB" };
  if (effectIndex >= 1500 && effectIndex <= 1501)
    return { bg: "linear-gradient(180deg,#3a3125,#191510)", ink: "#efe3c4", tag: "AMP" };
  if (effectIndex >= 1100 && effectIndex <= 1121)
    return { bg: "linear-gradient(180deg,#2f8a4e,#1b6336)", ink: "#f2fff6", tag: "DRIVE" };
  if (effectIndex >= 1200 && effectIndex <= 1203)
    return { bg: "linear-gradient(180deg,#b23a3a,#7c2020)", ink: "#fff4f4", tag: "COMP" };
  if (effectIndex >= 1300 && effectIndex <= 1304)
    return { bg: "linear-gradient(180deg,#5c4a78,#392d4e)", ink: "#f5f1ff", tag: "FILTER" };
  if (effectIndex >= 1400 && effectIndex <= 1400)
    return { bg: "linear-gradient(180deg,#4c4842,#2c2925)", ink: "#f4f4f4", tag: "GATE" };
  if (effectIndex >= 1600 && effectIndex <= 1602)
    return { bg: "linear-gradient(180deg,#4f6f57,#30463a)", ink: "#f0f7f1", tag: "EQ" };
  if (effectIndex >= 1700 && effectIndex <= 1718)
    return { bg: "linear-gradient(180deg,#3f7d7a,#24514f)", ink: "#effcfa", tag: "MOD" };
  if (effectIndex >= 1800 && effectIndex <= 1806)
    return { bg: "linear-gradient(180deg,#46648a,#2b3f58)", ink: "#f0f6ff", tag: "DELAY" };
  if (effectIndex >= 1900 && effectIndex <= 1905)
    return { bg: "linear-gradient(180deg,#5a4a80,#372b54)", ink: "#f5f1ff", tag: "VERB" };
  if (effectIndex >= 2000 && effectIndex <= 2000)
    return { bg: "linear-gradient(180deg,#555049,#332f2b)", ink: "#f4f4f4", tag: "LEVEL" };
  return { bg: "linear-gradient(180deg,#444,#262626)", ink: "#eee", tag: "FX" };
}

export function PresetEditor() {
  const preset = useDeviceStore((state) => state.preset);
  const presetLoading = useDeviceStore((state) => state.presetLoading);
  const currentIndex = useDeviceStore((state) => state.currentIndex);
  const savePreset = useDeviceStore((state) => state.savePreset);
  const setBpm = useDeviceStore((state) => state.setBpm);
  const refreshPreset = useDeviceStore((state) => state.refreshPreset);
  const refreshNames = useDeviceStore((state) => state.refreshNames);
  const addEffect = useDeviceStore((state) => state.addEffect);

  const [name, setName] = useState("");
  const [bpm, setBpmInput] = useState("");
  const [dialog, setDialog] = useState<EffectDialogMode | null>(null);
  const [fileMessage, setFileMessage] = useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [dragOverChain, setDragOverChain] = useState(false);
  const [tapFlash, setTapFlash] = useState(false);
  const taps = useRef<number[]>([]);

  // When the slot changes, focus the amp/cab effect if the preset has one
  // (that is what the faceplate editor is for), otherwise the first effect.
  useEffect(() => {
    const effects = useDeviceStore.getState().preset?.effects ?? [];
    const ampIndex = effects.findIndex(
      (effect) =>
        effect.effectIndex === FX_INDEX_AMP_CAB ||
        effect.effectIndex === FX_INDEX_AMP ||
        effect.effectIndex === FX_INDEX_CAB,
    );
    setSelectedIndex(ampIndex >= 0 ? ampIndex : 0);
    taps.current = [];
  }, [currentIndex]);

  const presetName = preset?.name;
  const presetBpm = preset?.bpm;

  useEffect(() => {
    if (presetName !== undefined) setName(presetName);
  }, [presetName]);

  useEffect(() => {
    if (presetBpm !== undefined) setBpmInput((presetBpm ?? 0).toFixed(1));
  }, [presetBpm]);

  if (!preset) {
    return (
      <section className="flex flex-1 flex-col items-center justify-center gap-3 p-10 text-center">
        <div className="at-label text-[10px] text-[var(--at-dim)]">Editor</div>
        <div className="at-wordmark text-2xl text-[var(--at-muted)]">
          {presetLoading ? "Loading preset…" : "Select a preset"}
        </div>
        <p className="max-w-sm text-[11px] leading-5 text-[var(--at-dim)]">
          Pick a slot from the preset browser on the left. The signal chain and
          faceplate will appear here.
        </p>
      </section>
    );
  }

  function commitBpm() {
    const value = Number.parseFloat(bpm);
    if (Number.isFinite(value) && value >= 40 && value <= 260) {
      void setBpm(value);
    } else {
      setBpmInput((presetBpm ?? 0).toFixed(1));
    }
  }

  function handleTap() {
    const now = performance.now();
    const previous = taps.current;
    if (previous.length && now - previous[previous.length - 1] > 2000) {
      taps.current = [];
    }
    taps.current.push(now);
    if (taps.current.length > 5) taps.current.shift();
    setTapFlash(true);
    window.setTimeout(() => setTapFlash(false), 120);
    if (taps.current.length >= 2) {
      const span =
        taps.current[taps.current.length - 1] - taps.current[0];
      const average = span / (taps.current.length - 1);
      const value = Math.round((60000 / average) * 10) / 10;
      if (value >= 40 && value <= 260) {
        setBpmInput(value.toFixed(1));
        void setBpm(value);
      }
    }
  }

  async function handleExport() {
    if (currentIndex === null || !preset) return;
    const path = await save({
      defaultPath: `${(preset.name || "preset").replace(/[\\/:*?"<>|]/g, "_")}.ame200pro`,
      filters: [{ name: "AME 200 Pro preset", extensions: ["ame200pro"] }],
    });
    if (!path) return;
    try {
      await commands.exportPresetToFile(currentIndex, path);
      setFileMessage(`Exported ${path}`);
    } catch (error) {
      setFileMessage(`Export failed: ${String(error)}`);
    }
  }

  async function handleImport() {
    if (currentIndex === null) return;
    const path = await open({
      multiple: false,
      filters: [{ name: "AME 200 Pro preset", extensions: ["ame200pro"] }],
    });
    if (typeof path !== "string") return;
    try {
      await commands.importPresetFromFile(currentIndex, path);
      await Promise.all([refreshPreset(), refreshNames()]);
      setFileMessage(`Imported ${path}`);
    } catch (error) {
      setFileMessage(`Import failed: ${String(error)}`);
    }
  }

  function readDroppedEffectIndex(dataTransfer: DataTransfer): number | null {
    const raw = dataTransfer.getData(EFFECT_DRAG_MIME);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }

  async function handleDrop(dataTransfer: DataTransfer) {
    const effectIndex = readDroppedEffectIndex(dataTransfer);
    if (effectIndex == null) return;
    const def = EFFECTS.find((e) => e.effect_index === effectIndex);
    if (!def) return;
    await addEffect(def);
  }

  const effectiveSelectedIndex =
    selectedIndex >= 0 && selectedIndex < preset.effects.length
      ? selectedIndex
      : 0;
  const selectedEffect = preset.effects[effectiveSelectedIndex];
  const selectedIsAmpFamily =
    selectedEffect &&
    (selectedEffect.effectIndex === FX_INDEX_AMP_CAB ||
      selectedEffect.effectIndex === FX_INDEX_AMP ||
      selectedEffect.effectIndex === FX_INDEX_CAB);
  const selectedIsCompressor =
    selectedEffect && isCompressorEffect(selectedEffect.effectIndex);
  const selectedIsOverdrive =
    selectedEffect && isOverdriveEffect(selectedEffect.effectIndex);
  const selectedIsEq = selectedEffect && isEqEffect(selectedEffect.effectIndex);
  const selectedHasFaceplate =
    !!selectedIsAmpFamily ||
    !!selectedIsCompressor ||
    !!selectedIsOverdrive ||
    !!selectedIsEq;

  const chainCount = preset.effects.length;
  const cycleSelection = (delta: number) => {
    if (chainCount === 0) return;
    setSelectedIndex(
      (effectiveSelectedIndex + delta + chainCount) % chainCount,
    );
  };

  return (
    <section
      className="flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--at-bg)]"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(EFFECT_DRAG_MIME)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }
      }}
      onDrop={(e) => {
        if (e.dataTransfer.types.includes(EFFECT_DRAG_MIME)) {
          e.preventDefault();
          setDragOverChain(false);
          void handleDrop(e.dataTransfer);
        }
      }}
    >
      {/* Preset name + actions */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--at-line)] bg-[var(--at-panel)] px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="at-label text-[9px] text-[var(--at-dim)]">Preset</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void savePreset(name);
            }}
            className="w-56 max-w-full rounded-[2px] border border-[var(--at-line)] bg-[#111] px-2 py-1 text-[12px] text-[var(--at-ink)] outline-none focus:border-[var(--at-orange)]"
          />
          <span className="font-mono text-[10px] text-[var(--at-dim)]">
            #{String((currentIndex ?? 0) + 1).padStart(3, "0")}
          </span>
        </div>

        <label className="flex items-center gap-2">
          <span className="at-label text-[9px] text-[var(--at-dim)]">BPM</span>
          <input
            value={bpm}
            onChange={(event) => setBpmInput(event.target.value)}
            onBlur={commitBpm}
            onKeyDown={(event) => {
              if (event.key === "Enter") commitBpm();
            }}
            inputMode="decimal"
            className="w-16 rounded-[2px] border border-[var(--at-line)] bg-[#111] px-1.5 py-1 text-right font-mono text-[11px] tabular-nums text-[var(--at-ink)] outline-none focus:border-[var(--at-orange)]"
          />
        </label>

        <span className="text-[10px] text-[var(--at-dim)]">
          {preset.effectNum} blocks
        </span>

        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void savePreset(name)}
            className="at-btn-accent at-focus px-3 py-1 text-[10px] uppercase tracking-[0.08em]"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => void handleExport()}
            className="at-btn at-focus px-3 py-1 text-[10px] uppercase tracking-[0.08em]"
          >
            Export
          </button>
          <button
            type="button"
            onClick={() => void handleImport()}
            className="at-btn at-focus px-3 py-1 text-[10px] uppercase tracking-[0.08em]"
          >
            Import
          </button>
        </div>
        {fileMessage ? (
          <span className="w-full truncate text-[10px] text-[var(--at-dim)]" title={fileMessage}>
            {fileMessage}
          </span>
        ) : null}
      </div>

      {/* Faceplate / editor */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {presetLoading ? (
          <div className="at-label px-3 pt-2 text-[9px] text-[var(--at-orange)]">
            updating…
          </div>
        ) : null}

        {selectedIsAmpFamily && selectedEffect ? (
          <div className="p-3">
            <AmpFaceplate chainIndex={effectiveSelectedIndex} effect={selectedEffect} />
          </div>
        ) : null}
        {selectedIsCompressor && selectedEffect ? (
          <div className="p-3">
            <CompressorFaceplate chainIndex={effectiveSelectedIndex} effect={selectedEffect} />
          </div>
        ) : null}
        {selectedIsOverdrive && selectedEffect ? (
          <div className="p-3">
            <OverdriveFaceplate chainIndex={effectiveSelectedIndex} effect={selectedEffect} />
          </div>
        ) : null}
        {selectedIsEq && selectedEffect ? (
          <div className="p-3">
            <EqFaceplate chainIndex={effectiveSelectedIndex} effect={selectedEffect} />
          </div>
        ) : null}

        {preset.effects.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-[12px] text-[var(--at-muted)]">
              This preset has no effects yet.
            </p>
            <p className="mt-1 text-[11px] text-[var(--at-dim)]">
              Drag gear from the shop on the right into the chain below.
            </p>
          </div>
        ) : selectedEffect && !selectedHasFaceplate ? (
          <div className="p-3">
            <EffectCard
              chainIndex={effectiveSelectedIndex}
              effect={selectedEffect}
              selected
              onSelect={setSelectedIndex}
              onReplace={(index) => setDialog({ kind: "replace", chainIndex: index })}
            />
          </div>
        ) : null}
      </div>

      {/* Selected block name bar */}
      {selectedEffect ? (
        <div className="flex shrink-0 items-center justify-center border-t border-[var(--at-line)] bg-[#101010] px-3 py-1">
          <div className="flex w-full max-w-md items-center overflow-hidden rounded-[2px] border border-[var(--at-line)] bg-[#1c1c1c]">
            <button
              type="button"
              onClick={() => void useDeviceStore.getState().toggleEffect(effectiveSelectedIndex)}
              className="flex h-7 w-8 items-center justify-center border-r border-[var(--at-line)] text-[var(--at-orange)]"
              title="Toggle selected effect"
            >
              <svg width="11" height="11" viewBox="0 0 11 11" fill="none" aria-hidden="true">
                <path d="M5.5 1v4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                <path d="M2.4 3a4.2 4.2 0 1 0 6.2 0" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
              </svg>
            </button>
            <span className="flex-1 truncate px-3 text-center text-[11px] text-[var(--at-muted)]">
              {effectName(selectedEffect.effectIndex)}
              <span className="ml-2 font-mono text-[9px] text-[var(--at-dim)]">
                slot {effectiveSelectedIndex}
              </span>
            </span>
            <button
              type="button"
              onClick={() => cycleSelection(-1)}
              className="flex h-7 w-6 items-center justify-center border-l border-[var(--at-line)] text-[8px] text-[var(--at-dim)] hover:text-[var(--at-ink)]"
              title="Previous block"
            >
              ▲
            </button>
            <button
              type="button"
              onClick={() => cycleSelection(1)}
              className="flex h-7 w-6 items-center justify-center border-l border-[var(--at-line)] text-[8px] text-[var(--at-dim)] hover:text-[var(--at-ink)]"
              title="Next block"
            >
              ▼
            </button>
          </div>
        </div>
      ) : null}

      {/* Signal chain board */}
      <div
        className={`shrink-0 border-t px-3 pb-2 pt-1.5 transition-colors ${
          dragOverChain
            ? "border-[var(--at-orange)] bg-[#1d1a14]"
            : "border-[var(--at-line)] bg-[#161616]"
        }`}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes(EFFECT_DRAG_MIME)) {
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            setDragOverChain(true);
          }
        }}
        onDragLeave={() => setDragOverChain(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOverChain(false);
          void handleDrop(e.dataTransfer);
        }}
      >
        <div className="mb-1 flex items-center gap-2">
          <span className="at-label text-[8px] text-[var(--at-dim)]">
            Signal Chain
          </span>
          <span className="h-px flex-1 bg-[#2a2a2a]" />
          <span className="text-[8px] text-[var(--at-dim)]">
            {dragOverChain ? "release to add" : "drop gear here"}
          </span>
        </div>

        {preset.effects.length === 0 ? (
          <div className="flex h-[64px] items-center justify-center rounded-[2px] border border-dashed border-[#333] text-[10px] text-[var(--at-dim)]">
            Empty chain
          </div>
        ) : (
          <div className="flex items-center gap-1 overflow-x-auto pb-1">
            <ChainJack label="IN" />
            {preset.effects.map((effect, chainIndex) => {
              const active = chainIndex === effectiveSelectedIndex;
              const st = pedalStyle(effect.effectIndex);
              return (
                <div key={chainIndex} className="flex shrink-0 items-center">
                  <Cable />
                  <button
                    type="button"
                    onClick={() => setSelectedIndex(chainIndex)}
                    title={`${effectName(effect.effectIndex)} (slot ${chainIndex})`}
                    className={`at-focus relative flex h-[58px] w-[44px] shrink-0 flex-col items-center justify-between overflow-hidden rounded-[2px] border px-1 py-1 shadow-[0_3px_6px_rgba(0,0,0,0.55)] transition-transform ${
                      active
                        ? "border-[#f0a052] ring-1 ring-[#e78a2e]/60"
                        : "border-black/70 hover:-translate-y-0.5"
                    }`}
                    style={{
                      background: st.bg,
                      color: st.ink,
                      opacity: effect.status ? 1 : 0.45,
                    }}
                  >
                    <span className="w-full text-center text-[5.5px] font-bold tracking-[0.12em] opacity-80">
                      {st.tag}
                    </span>
                    <ChainArt effectIndex={effect.effectIndex} />
                    <span
                      className={`h-1 w-1 rounded-full ${
                        effect.status
                          ? "bg-[#c8ff9a] shadow-[0_0_4px_rgba(200,255,154,0.9)]"
                          : "bg-black/50"
                      }`}
                    />
                  </button>
                </div>
              );
            })}
            <Cable />
            <ChainJack label="OUT" speaker />
          </div>
        )}
      </div>

      {/* Console / transport strip */}
      <div className="at-metal flex shrink-0 items-center gap-3 border-t border-[var(--at-line)] px-3 py-1.5">
        <div className="flex items-center gap-2">
          <span className="at-led" data-on={useDeviceStore.getState().status === "connected"} />
          <span className="at-label text-[8px] text-[var(--at-dim)]">Device</span>
        </div>

        <div className="h-6 w-px bg-[var(--at-line)]" />

        <div className="flex items-center gap-2">
          <span className="at-sevenseg rounded-[2px] px-2 py-1 text-[13px]">
            {formatBpm(presetBpm)}
          </span>
          <button
            type="button"
            onClick={handleTap}
            className={`at-btn at-focus px-2.5 py-1 text-[9px] uppercase tracking-[0.1em] ${
              tapFlash ? "border-[var(--at-orange)] text-[var(--at-orange)]" : ""
            }`}
            title="Tap tempo"
          >
            Tap
          </button>
        </div>

        <div className="ml-auto flex items-center gap-2 text-[9px] text-[var(--at-dim)]">
          <span className="at-label">
            {currentIndex != null ? `Slot ${String(currentIndex + 1).padStart(3, "0")}` : "No slot"}
          </span>
          <span className="h-3 w-px bg-[var(--at-line)]" />
          <span>{preset.effectNum}/12 blocks</span>
        </div>
      </div>

      {dialog ? <AddEffectDialog mode={dialog} onClose={() => setDialog(null)} /> : null}
    </section>
  );
}

/** Hardware art inside a chain block: amp head, cabinet or stompbox. */
function ChainArt({ effectIndex }: { effectIndex: number }) {
  if (effectIndex === 1500 || effectIndex === 1501) {
    return (
      <span className="flex w-full flex-col items-center">
        <span className="at-tolex flex h-[13px] w-full items-center justify-center rounded-t-[1px] border border-black/60 border-b-0">
          <span className="at-wordmark text-[5px] text-[#d8d0bc]">AME</span>
        </span>
        <span className="at-gold flex h-[13px] w-full items-center justify-center gap-[2px] rounded-b-[1px] border border-black/60">
          <span className="h-[4px] w-[3px] rounded-[1px] bg-[#a3271d]" />
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="h-[4px] w-[4px] rounded-full border border-black/30 bg-[#efe7d2]" />
          ))}
        </span>
      </span>
    );
  }
  if (effectIndex === 1502) {
    return (
      <span className="at-tolex flex w-full items-center justify-center rounded-[1px] border border-black/60 p-[2px]">
        <span className="at-grille flex h-[22px] w-full items-center justify-center gap-[2px] rounded-[1px] border border-black/50">
          {[0, 1].map((i) => (
            <span
              key={i}
              className="h-[9px] w-[9px] rounded-full"
              style={{
                background:
                  "radial-gradient(circle at 50% 50%, #444 0 18%, #161616 19% 36%, #333 37% 60%, #101010 61%)",
              }}
            />
          ))}
        </span>
      </span>
    );
  }
  return (
    <span className="flex flex-wrap items-center justify-center gap-[3px]">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-[7px] w-[7px] rounded-full border border-black/40"
          style={{
            background:
              "radial-gradient(circle at 35% 30%, rgba(255,255,255,0.55), rgba(0,0,0,0.35))",
          }}
        />
      ))}
    </span>
  );
}

function Cable() {
  return (
    <span className="mx-0.5 flex w-4 shrink-0 items-center" aria-hidden>
      <span className="at-cable w-full" />
      <span className="ml-[-2px] text-[7px] text-[var(--at-orange)]">▶</span>
    </span>
  );
}

function ChainJack({ label, speaker = false }: { label: string; speaker?: boolean }) {
  return (
    <div className="flex shrink-0 flex-col items-center gap-0.5 px-1 text-[var(--at-dim)]">
      <div className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--at-line-2)] bg-[#111]">
        {speaker ? (
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path d="M2 4.5h2L7 2v8L4 7.5H2v-3Z" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
            <path d="M8.5 4a2.6 2.6 0 0 1 0 4" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
          </svg>
        ) : (
          <span className="h-2 w-2 rounded-full border border-[#555] bg-[#0a0a0a]" />
        )}
      </div>
      <span className="at-label text-[7px]">{label}</span>
    </div>
  );
}
