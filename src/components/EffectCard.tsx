import type { ReactNode } from "react";

import type { EffectDto } from "../bindings";
import {
  effectDef,
  effectName,
  effectToneSetting,
  isAmpFamilyEffect,
  isCompressorEffect,
  isDelayEffect,
  isEqEffect,
  isFilterEffect,
  isLevelEffect,
  isNoiseGateEffect,
  isOverdriveEffect,
  isReverbEffect,
  paramLabel,
  paramToUi,
  uiToParam,
  type EffectParamDef,
} from "../catalogs";

import { useDeviceStore } from "../store/device";

interface EffectCardProps {
  chainIndex: number;
  effect: EffectDto;
  onReplace: (chainIndex: number) => void;
  selected?: boolean;
  onSelect?: (chainIndex: number) => void;
}

export function EffectCard({
  chainIndex,
  effect,
  onReplace,
  selected = false,
  onSelect,
}: EffectCardProps) {
  const toggleEffect = useDeviceStore((state) => state.toggleEffect);
  const removeEffect = useDeviceStore((state) => state.removeEffect);
  const moveEffect = useDeviceStore((state) => state.moveEffect);

  const def = effectDef(effect.effectIndex);
  const params = def?.effect_param_list ?? [];
  const toneSetting = effectToneSetting(effect.effectIndex);
  const hasFaceplate =
    isAmpFamilyEffect(effect.effectIndex) ||
    isCompressorEffect(effect.effectIndex) ||
    isOverdriveEffect(effect.effectIndex) ||
    isEqEffect(effect.effectIndex) ||
    isFilterEffect(effect.effectIndex) ||
    isNoiseGateEffect(effect.effectIndex) ||
    isLevelEffect(effect.effectIndex) ||
    isDelayEffect(effect.effectIndex) ||
    isReverbEffect(effect.effectIndex);

  return (
    <article
      className={`rounded-[2px] border bg-[var(--at-panel)] ${
        selected
          ? "border-[var(--at-orange)] ring-1 ring-[#e78a2e]/40"
          : "border-[var(--at-line)]"
      }`}
    >
      <header
        className="flex cursor-pointer items-center gap-2 border-b border-[var(--at-line)] px-3 py-2"
        onClick={() => onSelect?.(chainIndex)}
      >
        <span className="rounded bg-[var(--at-panel-3)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--at-muted)]">
          {chainIndex}
        </span>
        <span className="truncate text-sm font-medium text-[var(--at-orange)]">
          {effectName(effect.effectIndex)}
        </span>
        <span className="font-mono text-[11px] text-[var(--at-dim)]">
          #{effect.effectIndex}
        </span>
        <button
          type="button"
          onClick={() => void toggleEffect(chainIndex)}
          className={`rounded px-1.5 py-0.5 text-[11px] transition-colors ${
            effect.status
              ? "bg-[#1d2a19] text-[#9fd06a] hover:bg-emerald-500/25"
              : "bg-[var(--at-panel-3)] text-[var(--at-dim)] hover:bg-neutral-700"
          }`}
        >
          {effect.status ? "on" : "off"}
        </button>
        <div className="ml-auto flex items-center gap-1">
          <IconButton
            label="Move up"
            disabled={chainIndex === 0}
            onClick={() => void moveEffect(chainIndex, chainIndex - 1)}
          >
            ↑
          </IconButton>
          <IconButton
            label="Move down"
            onClick={() => void moveEffect(chainIndex, chainIndex + 1)}
          >
            ↓
          </IconButton>
          <IconButton label="Replace effect" onClick={() => onReplace(chainIndex)}>
            ⇄
          </IconButton>
          <IconButton
            label="Delete effect"
            onClick={() => void removeEffect(chainIndex)}
          >
            ✕
          </IconButton>
        </div>
      </header>

      {toneSetting ? (
        <p
          className="truncate px-3 pt-2 text-[11px] italic text-[var(--at-dim)]"
          title={toneSetting.description}
        >
          {toneSetting.description}
        </p>
      ) : null}

      {/* Effects with a faceplate are edited on the faceplate; keep the card
          as a compact chain-list item only (no duplicate legacy sliders). */}
      {hasFaceplate ? null : (
        <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 lg:grid-cols-3">
          {effect.params.map((normalized, paramIndex) => {
            const param = params[paramIndex];
            if (!param || param.hidden) return null;
            if (paramIndex >= effect.paramNum) return null;
            return (
              <ParamControl
                key={paramIndex}
                chainIndex={chainIndex}
                paramIndex={paramIndex}
                param={param}
                normalized={normalized ?? 0}
              />
            );
          })}
        </div>
      )}
    </article>
  );
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="rounded border border-[var(--at-line)] px-1.5 py-0.5 text-[11px] text-[var(--at-muted)] transition-colors hover:border-neutral-500 hover:text-[var(--at-ink)] disabled:cursor-not-allowed disabled:opacity-30"
    >
      {children}
    </button>
  );
}

const selectClass =
  "mt-1 w-full rounded border border-[var(--at-line)] bg-[var(--at-panel)] px-2 py-1 text-xs text-[var(--at-ink)] focus:border-[var(--at-orange)] focus:outline-none";

interface ParamControlProps {
  chainIndex: number;
  paramIndex: number;
  param: EffectParamDef;
  normalized: number;
}

function ParamControl({
  chainIndex,
  paramIndex,
  param,
  normalized,
}: ParamControlProps) {
  const updateEffectParam = useDeviceStore((state) => state.updateEffectParam);
  const uiValue = paramToUi(param, normalized);

  if (param.enum) {
    const selected = Math.round(uiValue);
    return (
      <Field label={paramLabel(param.label)}>
        <select
          value={selected}
          onChange={(event) =>
            updateEffectParam(
              chainIndex,
              paramIndex,
              uiToParam(param, Number(event.target.value)),
            )
          }
          className={selectClass}
        >
          {param.enum.map((option, index) => (
            <option key={index} value={index}>
              {option}
            </option>
          ))}
        </select>
      </Field>
    );
  }

  if (param.type === "mode") {
    return (
      <Field label={paramLabel(param.label)}>
        <input
          type="checkbox"
          checked={uiValue >= 0.5}
          onChange={(event) =>
            updateEffectParam(
              chainIndex,
              paramIndex,
              uiToParam(param, event.target.checked ? 1 : 0),
            )
          }
          className="mt-2 h-4 w-4 accent-[var(--at-orange)]"
        />
      </Field>
    );
  }

  return (
    <Field label={paramLabel(param.label)} value={formatValue(param, uiValue)}>
      <input
        type="range"
        min={0}
        max={1}
        step={0.001}
        value={normalized}
        onChange={(event) =>
          updateEffectParam(chainIndex, paramIndex, Number(event.target.value))
        }
        className="mt-1.5 h-1.5 w-full cursor-pointer appearance-none rounded bg-[var(--at-panel-3)] accent-[var(--at-orange)]"
      />
    </Field>
  );
}

function Field({
  label,
  value,
  children,
}: {
  label: string;
  value?: string;
  children: ReactNode;
}) {
  return (
    <label className="block text-[11px]">
      <span className="flex items-center justify-between gap-2">
        <span className="truncate text-[var(--at-muted)]">{label}</span>
        {value !== undefined ? (
          <span className="shrink-0 font-mono text-[var(--at-ink)]">{value}</span>
        ) : null}
      </span>
      {children}
    </label>
  );
}

function formatValue(param: EffectParamDef, uiValue: number): string {
  switch (param.type) {
    case "ratio":
      return `1:${uiValue.toFixed(1)}`;
    case "ms":
      return `${Math.round(uiValue)} ms`;
    default: {
      const text =
        param.step === 1 ? String(Math.round(uiValue)) : uiValue.toFixed(1);
      return param.unit ? `${text} ${param.unit}` : text;
    }
  }
}
