import { useEffect, useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";

import { commands } from "../bindings";
import { useDeviceStore } from "../store/device";
import { AddEffectDialog, type EffectDialogMode } from "./AddEffectDialog";
import { EffectCard } from "./EffectCard";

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

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
        {preset.effects.length === 0 ? (
          <p className="text-sm text-neutral-500">
            This preset has no effects yet.
          </p>
        ) : (
          preset.effects.map((effect, chainIndex) => (
            <EffectCard
              key={chainIndex}
              chainIndex={chainIndex}
              effect={effect}
              effectCount={preset.effects.length}
              onReplace={(index) =>
                setDialog({ kind: "replace", chainIndex: index })
              }
            />
          ))
        )}
      </div>

      {dialog ? (
        <AddEffectDialog mode={dialog} onClose={() => setDialog(null)} />
      ) : null}
    </section>
  );
}
