// Catalog data extracted from the vendor app (see
// reverse-engineering/notes/07-catalogs.md). Copy the JSON files from
// reverse-engineering/extracted/catalogs when the source catalogs change.

import ampTypes from "./AMP_TYPE_LIST.json";
import cabTypes from "./CAB_TYPE.json";
import en from "./en.json";
import compEffects from "./effect_comp_list.json";
import delayEffects from "./effect_delay_list.json";
import eqEffects from "./effect_eq_list.json";
import filterEffects from "./effect_filter_list.json";
import fxEffects from "./effect_fx_list.json";
import levelEffects from "./effect_level_list.json";
import ngEffects from "./effect_ng_list.json";
import odEffects from "./effect_od_list.json";
import reverbEffects from "./effect_reverb_list.json";
import ampCabEffects from "./effect_amp_cab_list.json";
import manualToneSettings from "./manual_tone_settings.json";
import micTypes from "./MIC_TYPE.json";

export const FX_INDEX_AMP_CAB = 1500;
export const FX_INDEX_AMP = 1501;
export const FX_INDEX_CAB = 1502;
/** 99 amp models + 10 ADT slots, normalized by 108. */
export const AMP_DENOM = 108;
/** 56 cabinets + 20 IR slots, normalized by 75. */
export const CAB_DENOM = 75;
/** 11 mics, normalized by 10. */
export const MIC_DENOM = 10;

export interface EffectParamDef {
  label: string;
  default: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  /** Special UI type: ratio, mic, bpm, type, mode, ms, ... */
  type?: string;
  enum?: string[];
  hidden?: boolean;
  /** Index of this parameter in the 68-byte effect struct. */
  trueIndex?: number;
}

export interface EffectDef {
  effect_group: string;
  effect_name: string;
  effect_index: number;
  effect_param_num: number;
  effect_param_list: EffectParamDef[];
  effect_cpu_while_use: number;
  effect_cpu_break_use: number;
  reference?: string;
}

export interface AmpType {
  name: string;
  cab_type: number;
  mic_type: number;
  gain: number;
  bass: number;
  middle: number;
  treble: number;
  presence: number;
  vonlume: number;
}

export interface NamedType {
  name: string;
  value: number;
}

const NAMES = en as Record<string, string>;

export const EFFECTS: EffectDef[] = [
  ...(odEffects as EffectDef[]),
  ...(compEffects as EffectDef[]),
  ...(filterEffects as EffectDef[]),
  ...(ngEffects as EffectDef[]),
  ...(ampCabEffects as EffectDef[]),
  ...(eqEffects as EffectDef[]),
  ...(fxEffects as EffectDef[]),
  ...(delayEffects as EffectDef[]),
  ...(reverbEffects as EffectDef[]),
  ...(levelEffects as EffectDef[]),
];

export const AMP_TYPES = ampTypes as AmpType[];
export const CAB_TYPES = cabTypes as NamedType[];
export const MIC_TYPES = micTypes as NamedType[];

/** Display order of effect groups (group_list). */
export const GROUP_ORDER = [
  "G_OD",
  "G_COMP",
  "G_FILTER",
  "G_NOISE_GATE",
  "G_AMP_CAB",
  "G_EQ",
  "G_FX",
  "G_DELAY",
  "G_REVERB",
  "G_LEVEL",
];

export function effectDef(effectIndex: number): EffectDef | undefined {
  return EFFECTS.find((effect) => effect.effect_index === effectIndex);
}

/** Effects edited on the amp/cabinet faceplate (Amp+Cab, Amp, Cab). */
export function isAmpFamilyEffect(effectIndex: number): boolean {
  return (
    effectIndex === FX_INDEX_AMP_CAB ||
    effectIndex === FX_INDEX_AMP ||
    effectIndex === FX_INDEX_CAB
  );
}

/** Compressor effects (Dyna Comp, CS Comp, SP Comp, Cali Comp). */
export function isCompressorEffect(effectIndex: number): boolean {
  return effectIndex >= 1200 && effectIndex <= 1203;
}

/** Overdrive/distortion/fuzz effects (OD group, 1100..1121). */
export function isOverdriveEffect(effectIndex: number): boolean {
  return effectIndex >= 1100 && effectIndex <= 1121;
}

/** EQ effects (1600..1602). */
export function isEqEffect(effectIndex: number): boolean {
  return effectIndex >= 1600 && effectIndex <= 1602;
}

/** Filter effects (1300..1304): envelope filter, auto-wah and wah models. */
export function isFilterEffect(effectIndex: number): boolean {
  return effectIndex >= 1300 && effectIndex <= 1304;
}

/** Noise cancellation / gate (1400). */
export function isNoiseGateEffect(effectIndex: number): boolean {
  return effectIndex === 1400;
}

/** Output level utility (2000). */
export function isLevelEffect(effectIndex: number): boolean {
  return effectIndex === 2000;
}

/** Delay effects (1800..1806). */
export function isDelayEffect(effectIndex: number): boolean {
  return effectIndex >= 1800 && effectIndex <= 1806;
}

/** Reverb effects (1900..1905). */
export function isReverbEffect(effectIndex: number): boolean {
  return effectIndex >= 1900 && effectIndex <= 1905;
}

export function effectName(effectIndex: number): string {
  const def = effectDef(effectIndex);
  if (!def) return `fx ${effectIndex}`;
  return NAMES[def.effect_name] ?? def.reference ?? def.effect_name;
}

export function groupName(group: string): string {
  return NAMES[group] ?? group;
}

export function paramLabel(label: string): string {
  return NAMES[label] ?? label;
}

/** Normalized device value (0..1) to the UI value. */
export function paramToUi(def: EffectParamDef, normalized: number): number {
  return def.min + normalized * (def.max - def.min);
}

/** UI value to the normalized device value. */
export function uiToParam(def: EffectParamDef, value: number): number {
  if (def.max === def.min) return 0;
  return clamp01((value - def.min) / (def.max - def.min));
}

export function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** One row of the manual's Tone Settings tables. */
export interface ToneSetting {
  name: string;
  description: string;
  /** Real-world gear the model is based on, when the manual names it. */
  basedOn: string | null;
}

const MANUAL = manualToneSettings as {
  amps: Record<string, ToneSetting>;
  cabinets: Record<string, ToneSetting>;
  effects: Record<string, ToneSetting>;
};

/** Manual row for an amp catalog index (0 = Bypass has none). */
export function ampToneSetting(index: number): ToneSetting | undefined {
  return MANUAL.amps[String(index)];
}

/** Manual row for a cabinet catalog index (0 = Bypass has none). */
export function cabToneSetting(index: number): ToneSetting | undefined {
  return MANUAL.cabinets[String(index)];
}

/** Manual row for an effect by its catalog effect index. */
export function effectToneSetting(
  effectIndex: number,
): ToneSetting | undefined {
  return MANUAL.effects[String(effectIndex)];
}
