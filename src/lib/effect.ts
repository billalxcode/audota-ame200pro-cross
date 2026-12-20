//! Serialization helpers for the 68-byte effect struct.

import type { EffectDto } from "../bindings";
import { clamp01, uiToParam, type EffectDef } from "../catalogs";

export const EFFECT_PARAM_COUNT = 15;
export const EFFECT_SIZE = 68;

/** Builds the 68-byte effect struct for a catalog effect (vendor `FxToEffectBuffer`). */
export function effectBufferFromDef(def: EffectDef, status = 1): number[] {
  const bytes = new Uint8Array(EFFECT_SIZE);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, def.effect_index, true);
  view.setUint8(2, def.effect_param_num);
  view.setUint8(3, status);
  view.setUint8(4, 0);
  for (let i = 0; i < EFFECT_PARAM_COUNT; i++) {
    const param = def.effect_param_list[i];
    const value =
      i < def.effect_param_num && param
        ? clamp01(uiToParam(param, param.default))
        : 0;
    view.setFloat32(8 + i * 4, value, true);
  }
  return Array.from(bytes);
}

/** Serializes the current effect state (vendor `effectDataToBuffer`). */
export function effectBufferFromDto(effect: EffectDto): number[] {
  const bytes = new Uint8Array(EFFECT_SIZE);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, effect.effectIndex, true);
  view.setUint8(2, effect.paramNum);
  view.setUint8(3, effect.status);
  view.setUint8(4, effect.subStatus);
  effect.params.forEach((value, index) => {
    if (index < EFFECT_PARAM_COUNT) {
      view.setFloat32(8 + index * 4, value ?? 0, true);
    }
  });
  return Array.from(bytes);
}
