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
  isDelayEffect,
  isEqEffect,
  isFilterEffect,
  isLevelEffect,
  isNoiseGateEffect,
  isOverdriveEffect,
  isReverbEffect,
} from "../catalogs";
import { useDeviceStore } from "../store/device";
import { AddEffectDialog, type EffectDialogMode } from "./AddEffectDialog";
import { AmpFaceplate } from "./AmpFaceplate";
import { CompressorFaceplate } from "./CompressorFaceplate";
import { DelayFaceplate } from "./DelayFaceplate";
import { EffectCard } from "./EffectCard";
import { EqFaceplate } from "./EqFaceplate";
import { FilterFaceplate } from "./FilterFaceplate";
import { GearThumb } from "./GearThumb";
import { LevelFaceplate } from "./LevelFaceplate";
import { NoiseGateFaceplate } from "./NoiseGateFaceplate";
import { ReverbFaceplate } from "./ReverbFaceplate";
import { OverdriveFaceplate } from "./OverdriveFaceplate";

export const EFFECT_DRAG_MIME = "application/x-ame-effect-index";

/** WebKit hides custom data during dragover, so text/plain carries a tag. */
function hasEffectDrag(dt: DataTransfer): boolean {
  return dt.types.includes(EFFECT_DRAG_MIME) || dt.types.includes("text/plain");
}

function readEffectIndex(dt: DataTransfer): number | null {
  const raw = dt.getData(EFFECT_DRAG_MIME);
  if (raw) return Number(raw);
  const plain = dt.getData("text/plain");
  return plain.startsWith("fx:") ? Number(plain.slice(3)) : null;
}



function formatBpm(value: number | null | undefined): string {
  return (value ?? 0).toFixed(1).padStart(5, "0");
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
  const moveEffect = useDeviceStore((state) => state.moveEffect);

  const [name, setName] = useState("");
  const [bpm, setBpmInput] = useState("");
  const [dialog, setDialog] = useState<EffectDialogMode | null>(null);
  const [fileMessage, setFileMessage] = useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [dragOverChain, setDragOverChain] = useState(false);
  // Chain reordering uses pointer events, not HTML5 drag-and-drop:
  // WebKitGTK (the Linux Tauri webview) is unreliable with native drags.
  const pointerDrag = useRef<{
    from: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const blockRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [pointerDragFrom, setPointerDragFrom] = useState<number | null>(null);
  const [pointerDropIndex, setPointerDropIndex] = useState<number | null>(null);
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

  async function handleDrop(dataTransfer: DataTransfer) {
    const effectIndex = readEffectIndex(dataTransfer);
    if (effectIndex == null || Number.isNaN(effectIndex)) return;
    const def = EFFECTS.find((e) => e.effect_index === effectIndex);
    if (!def) return;
    await addEffect(def);
  }

  function indexAtX(clientX: number): number | null {
    let best: number | null = null;
    let bestDist = Infinity;
    blockRefs.current.forEach((el, index) => {
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const inside = clientX >= rect.left && clientX <= rect.right;
      const dist = inside
        ? 0
        : Math.min(Math.abs(clientX - rect.left), Math.abs(clientX - rect.right));
      if (dist < bestDist) {
        bestDist = dist;
        best = index;
      }
    });
    return best;
  }

  function startPointerDrag(index: number, event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointerDrag.current = {
      from: index,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
    setPointerDragFrom(index);
  }

  function movePointerDrag(index: number, event: React.PointerEvent<HTMLDivElement>) {
    const drag = pointerDrag.current;
    if (!drag || drag.from !== index) return;
    if (
      !drag.moved &&
      Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 6
    ) {
      drag.moved = true;
    }
    if (drag.moved) setPointerDropIndex(indexAtX(event.clientX));
  }

  function endPointerDrag(index: number, event: React.PointerEvent<HTMLDivElement>) {
    const drag = pointerDrag.current;
    if (!drag || drag.from !== index) return;
    const target = drag.moved ? indexAtX(event.clientX) : null;
    pointerDrag.current = null;
    setPointerDragFrom(null);
    setPointerDropIndex(null);
    if (!drag.moved) {
      setSelectedIndex(index);
      return;
    }
    if (target != null && target !== index) {
      void moveEffect(index, target).then(() => setSelectedIndex(target));
    }
  }

  function cancelPointerDrag() {
    pointerDrag.current = null;
    setPointerDragFrom(null);
    setPointerDropIndex(null);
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
  const selectedIsFilter =
    selectedEffect && isFilterEffect(selectedEffect.effectIndex);
  const selectedIsNoiseGate =
    selectedEffect && isNoiseGateEffect(selectedEffect.effectIndex);
  const selectedIsLevel =
    selectedEffect && isLevelEffect(selectedEffect.effectIndex);
  const selectedIsDelay =
    selectedEffect && isDelayEffect(selectedEffect.effectIndex);
  const selectedIsReverb =
    selectedEffect && isReverbEffect(selectedEffect.effectIndex);
  const selectedHasFaceplate =
    !!selectedIsAmpFamily ||
    !!selectedIsCompressor ||
    !!selectedIsOverdrive ||
    !!selectedIsEq ||
    !!selectedIsFilter ||
    !!selectedIsNoiseGate ||
    !!selectedIsLevel ||
    !!selectedIsDelay ||
    !!selectedIsReverb;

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
        if (hasEffectDrag(e.dataTransfer)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }
      }}
      onDrop={(e) => {
        if (hasEffectDrag(e.dataTransfer)) {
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
        {selectedIsFilter && selectedEffect ? (
          <div className="p-3">
            <FilterFaceplate chainIndex={effectiveSelectedIndex} effect={selectedEffect} />
          </div>
        ) : null}
        {selectedIsNoiseGate && selectedEffect ? (
          <div className="p-3">
            <NoiseGateFaceplate chainIndex={effectiveSelectedIndex} effect={selectedEffect} />
          </div>
        ) : null}
        {selectedIsLevel && selectedEffect ? (
          <div className="p-3">
            <LevelFaceplate chainIndex={effectiveSelectedIndex} effect={selectedEffect} />
          </div>
        ) : null}
        {selectedIsDelay && selectedEffect ? (
          <div className="p-3">
            <DelayFaceplate chainIndex={effectiveSelectedIndex} effect={selectedEffect} />
          </div>
        ) : null}
        {selectedIsReverb && selectedEffect ? (
          <div className="p-3">
            <ReverbFaceplate chainIndex={effectiveSelectedIndex} effect={selectedEffect} />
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
          if (hasEffectDrag(e.dataTransfer)) {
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
              return (
                <div
                  key={chainIndex}
                  ref={(el) => {
                    blockRefs.current[chainIndex] = el;
                  }}
                  onPointerDown={(e) => startPointerDrag(chainIndex, e)}
                  onPointerMove={(e) => movePointerDrag(chainIndex, e)}
                  onPointerUp={(e) => endPointerDrag(chainIndex, e)}
                  onPointerCancel={cancelPointerDrag}
                  className={`flex shrink-0 cursor-grab touch-none select-none items-center active:cursor-grabbing ${
                    pointerDragFrom === chainIndex ? "opacity-50" : ""
                  }`}
                >
                  <Cable />
                  <button
                    type="button"
                    title={`${effectName(effect.effectIndex)} (slot ${chainIndex}) - drag to reorder`}
                    className={`at-focus relative flex h-[58px] w-[44px] shrink-0 items-center justify-center overflow-hidden rounded-[2px] border p-0.5 shadow-[0_3px_6px_rgba(0,0,0,0.55)] transition-transform ${
                      active
                        ? "border-[#f0a052] ring-1 ring-[#e78a2e]/60"
                        : "border-black/70 hover:-translate-y-0.5"
                    } ${
                      pointerDropIndex === chainIndex
                        ? "outline outline-2 outline-offset-1 outline-[var(--at-orange)]"
                        : ""
                    }`}
                    style={{ opacity: effect.status ? 1 : 0.45 }}
                  >
                    <GearThumb
                      effectIndex={effect.effectIndex}
                      variant="chain"
                      powered={effect.status === 1}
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
