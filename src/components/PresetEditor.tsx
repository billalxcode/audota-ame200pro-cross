import { useEffect, useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";

import { commands } from "../bindings";
import {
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

function chainStyle(effectIndex: number): { body: string; text: string; label: string } {
  if (effectIndex >= 1500 && effectIndex <= 1502)
    return { body: "linear-gradient(180deg,#7a5a2a,#4a3316)", text: "#f5e6c8", label: "AMP" };
  if (effectIndex >= 1100 && effectIndex <= 1121)
    return { body: "linear-gradient(180deg,#b4532a,#7a2f16)", text: "#fff7ed", label: "OD" };
  if (effectIndex >= 1200 && effectIndex <= 1203)
    return { body: "linear-gradient(180deg,#3f6fa8,#264772)", text: "#eff6ff", label: "COMP" };
  if (effectIndex >= 1300 && effectIndex <= 1304)
    return { body: "linear-gradient(180deg,#6d5a8a,#46385c)", text: "#f5f3ff", label: "FILTER" };
  if (effectIndex >= 1400 && effectIndex <= 1400)
    return { body: "linear-gradient(180deg,#525252,#2f2f2f)", text: "#f5f5f5", label: "GATE" };
  if (effectIndex >= 1600 && effectIndex <= 1602)
    return { body: "linear-gradient(180deg,#4a7a5a,#2d4f3a)", text: "#ecfdf5", label: "EQ" };
  if (effectIndex >= 1700 && effectIndex <= 1718)
    return { body: "linear-gradient(180deg,#3f8a8a,#255e5e)", text: "#ecfeff", label: "FX" };
  if (effectIndex >= 1800 && effectIndex <= 1806)
    return { body: "linear-gradient(180deg,#4a6a9a,#2c4163)", text: "#eff6ff", label: "DELAY" };
  if (effectIndex >= 1900 && effectIndex <= 1905)
    return { body: "linear-gradient(180deg,#6a5a9a,#43386a)", text: "#f5f3ff", label: "REVERB" };
  if (effectIndex >= 2000 && effectIndex <= 2000)
    return { body: "linear-gradient(180deg,#6b6b6b,#404040)", text: "#f5f5f5", label: "LEVEL" };
  return { body: "linear-gradient(180deg,#3f3f46,#27272a)", text: "#e5e5e5", label: "FX" };
}

/** f32 values are `number | null` in the bindings (NaN/Infinity become null). */
function format(value: number | null, digits: number): string {
  return (value ?? 0).toFixed(digits);
}

export function PresetEditor() {
  const preset = useDeviceStore((state) => state.preset);
  const presetLoading = useDeviceStore((state) => state.presetLoading);
  const currentIndex = useDeviceStore((state) => state.currentIndex);
  const savePreset = useDeviceStore((state) => state.savePreset);
  const setBpm = useDeviceStore((state) => state.setBpm);
  const refreshPreset = useDeviceStore((state) => state.refreshPreset);
  const refreshNames = useDeviceStore((state) => state.refreshNames);

  const [name, setName] = useState("");
  const [bpm, setBpmInput] = useState("");
  const [dialog, setDialog] = useState<EffectDialogMode | null>(null);
  const [fileMessage, setFileMessage] = useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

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
  }, [currentIndex]);

  const presetName = preset?.name;
  const presetBpm = preset?.bpm;

  // Sync local inputs when the preset is (re)loaded from the device.
  useEffect(() => {
    if (presetName !== undefined) setName(presetName);
  }, [presetName]);

  useEffect(() => {
    if (presetBpm !== undefined) setBpmInput(format(presetBpm, 1));
  }, [presetBpm]);

  if (!preset) {
    return (
      <section className="flex flex-1 items-center justify-center p-6 text-sm text-neutral-500">
        {presetLoading ? "Loading preset…" : "Select a preset to inspect it."}
      </section>
    );
  }

  function commitBpm() {
    const value = Number.parseFloat(bpm);
    if (Number.isFinite(value) && value >= 40 && value <= 260) {
      void setBpm(value);
    } else {
      setBpmInput(format(presetBpm ?? null, 1));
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
      setFileMessage(`Exported to ${path}`);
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

  return (
    <section className="flex min-w-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-neutral-800 px-4 py-3">
        <span className="rounded bg-neutral-800 px-2 py-0.5 font-mono text-xs text-neutral-400">
          #{currentIndex ?? "–"}
        </span>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void savePreset(name);
          }}
          className="w-56 rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-sm font-medium focus:border-amber-500 focus:outline-none"
        />
        <label className="flex items-center gap-1 text-xs text-neutral-500">
          BPM
          <input
            value={bpm}
            onChange={(event) => setBpmInput(event.target.value)}
            onBlur={commitBpm}
            onKeyDown={(event) => {
              if (event.key === "Enter") commitBpm();
            }}
            inputMode="decimal"
            className="w-16 rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-right font-mono text-xs text-neutral-200 focus:border-amber-500 focus:outline-none"
          />
        </label>
        <span className="text-xs text-neutral-500">
          {preset.effectNum} effects
        </span>
        <button
          type="button"
          onClick={() => void savePreset(name)}
          className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-300 transition-colors hover:bg-emerald-500/20"
        >
          Save
        </button>
        <button
          type="button"
          onClick={() => setDialog({ kind: "add" })}
          className="rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-1 text-xs text-amber-300 transition-colors hover:bg-amber-500/20"
        >
          + Add effect
        </button>
        <button
          type="button"
          onClick={() => void handleExport()}
          className="rounded-md border border-neutral-700 px-3 py-1 text-xs text-neutral-300 transition-colors hover:border-neutral-500"
        >
          Export
        </button>
        <button
          type="button"
          onClick={() => void handleImport()}
          className="rounded-md border border-neutral-700 px-3 py-1 text-xs text-neutral-300 transition-colors hover:border-neutral-500"
        >
          Import
        </button>
        {fileMessage ? (
          <span className="max-w-sm truncate text-xs text-neutral-500" title={fileMessage}>
            {fileMessage}
          </span>
        ) : null}
        {presetLoading ? (
          <span className="animate-pulse text-xs text-amber-400">
            updating…
          </span>
        ) : null}
      </div>


      <div className="min-h-0 flex-1 overflow-y-auto">
      {selectedIsAmpFamily && selectedEffect ? (
        <div className="px-4 pt-3">
          <AmpFaceplate
            chainIndex={effectiveSelectedIndex}
            effect={selectedEffect}
          />
        </div>
      ) : null}

      {selectedIsCompressor && selectedEffect ? (
        <div className="shrink-0 px-4 pt-3">
          <CompressorFaceplate
            chainIndex={effectiveSelectedIndex}
            effect={selectedEffect}
          />
        </div>
      ) : null}

      {selectedIsOverdrive && selectedEffect ? (
        <div className="shrink-0 px-4 pt-3">
          <OverdriveFaceplate
            chainIndex={effectiveSelectedIndex}
            effect={selectedEffect}
          />
        </div>
      ) : null}

      {selectedIsEq && selectedEffect ? (
        <div className="shrink-0 px-4 pt-3">
          <EqFaceplate
            chainIndex={effectiveSelectedIndex}
            effect={selectedEffect}
          />
        </div>
      ) : null}

      {preset.effects.length === 0 ? (
        <div className="p-4">
          <p className="text-sm text-neutral-500">
            This preset has no effects yet.
          </p>
        </div>
      ) : selectedEffect && !selectedHasFaceplate ? (
        <div className="p-4">
          <EffectCard
            chainIndex={effectiveSelectedIndex}
            effect={selectedEffect}
            selected
            onSelect={setSelectedIndex}
            onReplace={(index) =>
              setDialog({ kind: "replace", chainIndex: index })
            }
          />
        </div>
      ) : null}
      </div>

      {preset.effects.length > 0 ? (
        <div className="shrink-0 border-t border-neutral-800 bg-neutral-950/70 px-4 py-3">
          <div className="mb-2 flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-neutral-500">
            <span>Signal Chain</span>
            <span className="h-px flex-1 bg-neutral-800" />
            <span className="font-mono tracking-normal text-neutral-600">{preset.effects.length} blocks</span>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <div className="flex shrink-0 flex-col items-center gap-1">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-neutral-700 bg-neutral-900 text-[9px] font-bold text-neutral-400">
                IN
              </div>
            </div>
            {preset.effects.map((effect, chainIndex) => {
              const active = chainIndex === effectiveSelectedIndex;
              const st = chainStyle(effect.effectIndex);
              return (
                <div key={chainIndex} className="flex shrink-0 items-center gap-2">
                  <div className="text-neutral-600">
                    <svg width="18" height="12" viewBox="0 0 18 12" fill="none" aria-hidden="true">
                      <path d="M1 6h13m0 0L10 2m4 4l-4 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedIndex(chainIndex)}
                    title={effectName(effect.effectIndex)}
                    className={`group relative flex w-[92px] shrink-0 flex-col overflow-hidden rounded-md border text-left shadow transition-all ${
                      active
                        ? "border-amber-400 ring-2 ring-amber-500/40"
                        : "border-black/60 hover:-translate-y-0.5 hover:border-neutral-500"
                    }`}
                    style={{ background: st.body, color: st.text, opacity: effect.status ? 1 : 0.45 }}
                  >
                    <div className="flex items-center justify-between px-1.5 pt-1">
                      <span className="text-[8px] font-bold tracking-wider opacity-80">{st.label}</span>
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${effect.status ? "bg-emerald-400 shadow-[0_0_4px_rgba(74,222,128,0.9)]" : "bg-neutral-700"}`}
                      />
                    </div>
                    <div className="px-1.5 pb-1 pt-2">
                      <div className="truncate text-[10px] font-semibold leading-tight">
                        {effectName(effect.effectIndex)}
                      </div>
                      <div className="mt-0.5 font-mono text-[8px] opacity-60">#{chainIndex}</div>
                    </div>
                    <div className="h-1.5 bg-black/25" />
                  </button>
                </div>
              );
            })}
            <div className="flex shrink-0 items-center gap-2">
              <div className="text-neutral-600">
                <svg width="18" height="12" viewBox="0 0 18 12" fill="none" aria-hidden="true">
                  <path d="M1 6h13m0 0L10 2m4 4l-4 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-neutral-700 bg-neutral-900 text-[9px] font-bold text-neutral-400">
                OUT
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {dialog ? (
        <AddEffectDialog mode={dialog} onClose={() => setDialog(null)} />
      ) : null}
    </section>
  );
}
