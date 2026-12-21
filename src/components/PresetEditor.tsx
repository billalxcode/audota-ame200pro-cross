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

      {preset.effects.length > 0 ? (
        <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-neutral-800 px-4 py-2">
          <span className="shrink-0 text-[10px] uppercase tracking-wider text-neutral-500">
            Chain
          </span>
          {preset.effects.map((effect, chainIndex) => {
            const active = chainIndex === effectiveSelectedIndex;
            return (
              <button
                key={chainIndex}
                type="button"
                onClick={() => setSelectedIndex(chainIndex)}
                className={`flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] transition-colors ${
                  active
                    ? "border-amber-500/70 bg-amber-500/15 text-amber-200"
                    : "border-neutral-800 bg-neutral-900/60 text-neutral-400 hover:border-neutral-600"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    effect.status ? "bg-emerald-400" : "bg-neutral-600"
                  }`}
                />
                <span className="font-mono text-neutral-500">{chainIndex}</span>
                {effectName(effect.effectIndex)}
              </button>
            );
          })}
        </div>
      ) : null}

      {selectedIsAmpFamily && selectedEffect ? (
        <div className="shrink-0 px-4 pt-3">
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
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <p className="text-sm text-neutral-500">
            This preset has no effects yet.
          </p>
        </div>
      ) : selectedEffect && !selectedHasFaceplate ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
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

      {dialog ? (
        <AddEffectDialog mode={dialog} onClose={() => setDialog(null)} />
      ) : null}
    </section>
  );
}
