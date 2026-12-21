import { useState } from "react";

import {
  EFFECTS,
  GROUP_ORDER,
  effectName,
  groupName,
  type EffectDef,
} from "../catalogs";
import { useDeviceStore } from "../store/device";

export type EffectDialogMode =
  | { kind: "add" }
  | { kind: "replace"; chainIndex: number };

interface AddEffectDialogProps {
  mode: EffectDialogMode;
  onClose: () => void;
}

export function AddEffectDialog({ mode, onClose }: AddEffectDialogProps) {
  const addEffect = useDeviceStore((state) => state.addEffect);
  const replaceEffect = useDeviceStore((state) => state.replaceEffect);
  const [group, setGroup] = useState(GROUP_ORDER[0]);

  const effects = EFFECTS.filter((effect) => effect.effect_group === group);

  async function choose(def: EffectDef) {
    if (mode.kind === "add") {
      await addEffect(def);
    } else {
      await replaceEffect(mode.chainIndex, def);
    }
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6"
      onClick={onClose}
    >
      <div
        className="flex h-[min(560px,80vh)] w-full max-w-3xl flex-col overflow-hidden rounded-[2px] border border-[var(--at-line)] bg-[var(--at-panel)] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-center gap-3 border-b border-[var(--at-line)] px-4 py-3">
          <h3 className="text-sm font-semibold">
            {mode.kind === "add"
              ? "Add effect"
              : `Replace effect #${mode.chainIndex}`}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="ml-auto rounded border border-[var(--at-line)] px-2 py-0.5 text-xs text-[var(--at-muted)] hover:text-[var(--at-ink)]"
          >
            Close
          </button>
        </header>
        <div className="flex min-h-0 flex-1">
          <nav className="w-44 shrink-0 overflow-y-auto border-r border-[var(--at-line)] p-2">
            {GROUP_ORDER.map((groupName_) => (
              <button
                key={groupName_}
                type="button"
                onClick={() => setGroup(groupName_)}
                className={`block w-full rounded px-2 py-1.5 text-left text-xs transition-colors ${
                  group === groupName_
                    ? "bg-[#33291a] text-[var(--at-orange)]"
                    : "text-[var(--at-muted)] hover:bg-[var(--at-panel-3)]"
                }`}
              >
                {groupName(groupName_)}
              </button>
            ))}
          </nav>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {effects.map((def) => (
              <button
                key={def.effect_index}
                type="button"
                onClick={() => void choose(def)}
                className="flex w-full items-center gap-3 rounded px-3 py-2 text-left text-sm text-[var(--at-ink)] transition-colors hover:bg-[var(--at-panel-3)]"
              >
                <span className="font-mono text-[11px] text-[var(--at-dim)]">
                  {def.effect_index}
                </span>
                <span>{effectName(def.effect_index)}</span>
                <span className="ml-auto text-[11px] text-[var(--at-dim)]">
                  {def.effect_param_num} params
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
