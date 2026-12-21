import type { ReactNode } from "react";

import type { EffectDto } from "../bindings";
import {
  AMP_DENOM,
  AMP_TYPES,
  CAB_DENOM,
  CAB_TYPES,
  FX_INDEX_AMP,
  FX_INDEX_AMP_CAB,
  FX_INDEX_CAB,
  MIC_DENOM,
  MIC_TYPES,
  effectDef,
  effectName,
  effectToneSetting,
  isCompressorEffect,
  isEqEffect,
  isOverdriveEffect,
  paramLabel,
  paramToUi,
  uiToParam,
  type EffectParamDef,
} from "../catalogs";

import { useDeviceStore } from "../store/device";

const AMP_CAB_ID = FX_INDEX_AMP_CAB;
const AMP_ID = FX_INDEX_AMP;
const CAB_ID = FX_INDEX_CAB;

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
  const isAmpFamily =
    effect.effectIndex === AMP_ID ||
    effect.effectIndex === AMP_CAB_ID ||
    effect.effectIndex === CAB_ID;
  const hasFaceplate =
    isAmpFamily ||
    isCompressorEffect(effect.effectIndex) ||
    isOverdriveEffect(effect.effectIndex) ||
    isEqEffect(effect.effectIndex);

  return (
    <article
      className={`rounded-lg border bg-neutral-900/60 ${
        selected
          ? "border-amber-500/70 ring-1 ring-amber-500/40"
          : "border-neutral-800"
      }`}
    >
      <header
        className="flex cursor-pointer items-center gap-2 border-b border-neutral-800/70 px-3 py-2"
        onClick={() => onSelect?.(chainIndex)}
      >
        <span className="rounded bg-neutral-800 px-1.5 py-0.5 font-mono text-[11px] text-neutral-400">
          {chainIndex}
        </span>
        <span className="truncate text-sm font-medium text-amber-300">
          {effectName(effect.effectIndex)}
        </span>
        <span className="font-mono text-[11px] text-neutral-600">
          #{effect.effectIndex}
        </span>
        <button
          type="button"
          onClick={() => void toggleEffect(chainIndex)}
          className={`rounded px-1.5 py-0.5 text-[11px] transition-colors ${
            effect.status
              ? "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
              : "bg-neutral-800 text-neutral-500 hover:bg-neutral-700"
          }`}
        >
          {effect.status ? "on" : "off"}
        </button>
        <div className="ml-auto flex items-center gap-1">
          <IconButton
            label="Move up - disabled: device firmware mishandles reordering (0x07)"
            disabled
            onClick={() => void moveEffect(chainIndex, chainIndex - 1)}
          >
            ↑
          </IconButton>
          <IconButton
            label="Move down - disabled: device firmware mishandles reordering (0x07)"
            disabled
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
          className="truncate px-3 pt-2 text-[11px] italic text-neutral-500"
          title={toneSetting.description}
        >
          {toneSetting.description}
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 lg:grid-cols-3">
        {effect.params.map((normalized, paramIndex) => {
          const param = params[paramIndex];
          if (!param || param.hidden) return null;
          if (paramIndex >= effect.paramNum) return null;
          // The selected amp/cab/compressor effect is edited on its
          // faceplate instead.
          if (selected && hasFaceplate) return null;
          return (
            <ParamControl
              key={paramIndex}
              chainIndex={chainIndex}
              paramIndex={paramIndex}
              param={param}
              normalized={normalized ?? 0}
              effect={effect}
            />
          );
        })}
      </div>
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
      className="rounded border border-neutral-700 px-1.5 py-0.5 text-[11px] text-neutral-400 transition-colors hover:border-neutral-500 hover:text-neutral-200 disabled:cursor-not-allowed disabled:opacity-30"
    >
      {children}
    </button>
  );
}

const selectClass =
  "mt-1 w-full rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-neutral-200 focus:border-amber-500 focus:outline-none";

interface ParamControlProps {
  chainIndex: number;
  paramIndex: number;
  param: EffectParamDef;
  normalized: number;
  effect: EffectDto;
}

function ParamControl({
  chainIndex,
  paramIndex,
  param,
  normalized,
  effect,
}: ParamControlProps) {
  const updateEffectParam = useDeviceStore((state) => state.updateEffectParam);
  const setAmpModel = useDeviceStore((state) => state.setAmpModel);
  const setCabModel = useDeviceStore((state) => state.setCabModel);
  const setMicModel = useDeviceStore((state) => state.setMicModel);

  const trueIndex = param.trueIndex ?? paramIndex;
  const uiValue = paramToUi(param, normalized);

  const isAmpType =
    (effect.effectIndex === AMP_ID || effect.effectIndex === AMP_CAB_ID) &&
    trueIndex === 0;
  const isCabType =
    (effect.effectIndex === CAB_ID && trueIndex === 0) ||
    (effect.effectIndex === AMP_CAB_ID && trueIndex === 7);
  const isMic = param.type === "mic";

  if (isAmpType) {
    const ampIndex = Math.round(normalized * AMP_DENOM);
    return (
      <Field label={paramLabel(param.label)}>
        <select
          value={ampIndex}
          onChange={(event) => void setAmpModel(chainIndex, Number(event.target.value))}
          className={selectClass}
        >
          {AMP_TYPES.map((amp, index) => (
            <option key={index} value={index}>
              {index}: {amp.name}
            </option>
          ))}
          {ampIndex >= AMP_TYPES.length ? (
            <option value={ampIndex}>
              ADT {ampIndex - AMP_TYPES.length + 1}
            </option>
          ) : null}
        </select>
      </Field>
    );
  }

  if (isCabType) {
    const cabIndex = Math.round(normalized * CAB_DENOM);
    return (
      <Field label={paramLabel(param.label)}>
        <select
          value={cabIndex}
          onChange={(event) => void setCabModel(chainIndex, Number(event.target.value))}
          className={selectClass}
        >
          {CAB_TYPES.map((cab, index) => (
            <option key={index} value={index}>
              {index}: {cab.name}
            </option>
          ))}
          {cabIndex >= CAB_TYPES.length ? (
            <option value={cabIndex}>
              IR {cabIndex - CAB_TYPES.length + 1}
            </option>
          ) : null}
        </select>
      </Field>
    );
  }

  if (isMic) {
    const micIndex = Math.round(normalized * MIC_DENOM);
    return (
      <Field label={paramLabel(param.label)}>
        <select
          value={micIndex}
          onChange={(event) =>
            void setMicModel(chainIndex, trueIndex, Number(event.target.value))
          }
          className={selectClass}
        >
          {MIC_TYPES.map((mic, index) => (
            <option key={index} value={index}>
              {index}: {mic.name}
            </option>
          ))}
        </select>
      </Field>
    );
  }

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
          className="mt-2 h-4 w-4 accent-amber-400"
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
        className="mt-1.5 h-1.5 w-full cursor-pointer appearance-none rounded bg-neutral-800 accent-amber-400"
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
        <span className="truncate text-neutral-400">{label}</span>
        {value !== undefined ? (
          <span className="shrink-0 font-mono text-neutral-300">{value}</span>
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
