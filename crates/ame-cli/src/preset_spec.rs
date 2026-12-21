//! Conversion between device presets and the CLI's JSON representation.

use ame_protocol::preset::{EFFECT_PARAM_COUNT, EffectSlot, MAX_EFFECTS, Preset};
use serde_json::{Map, Value, json};

use crate::catalog::Catalog;

pub const AMP_DENOM: f32 = 108.0;
pub const CAB_DENOM: f32 = 75.0;
pub const MIC_DENOM: f32 = 10.0;

fn clamp01(value: f32) -> f32 {
    value.clamp(0.0, 1.0)
}

fn ui_to_normalized(min: f32, max: f32, value: f32) -> f32 {
    if max == min {
        return 0.0;
    }
    clamp01((value - min) / (max - min))
}

fn normalized_to_ui(min: f32, max: f32, normalized: f32) -> f32 {
    min + clamp01(normalized) * (max - min)
}

/// Which real-world model list a parameter selects, if any.
fn model_kind(label: &str) -> Option<&'static str> {
    if label.contains("AMP_TYPE") {
        Some("amp")
    } else if label.contains("CAB_TYPE") {
        Some("cab")
    } else if label.contains("MIC") {
        Some("mic")
    } else {
        None
    }
}

fn model_name(kind: &str, normalized: f32, catalog: &Catalog) -> Option<String> {
    match kind {
        "amp" => {
            let index = (normalized * AMP_DENOM).round() as usize;
            catalog.amps.get(index).map(|amp| amp.name.clone())
        }
        "cab" => {
            let index = (normalized * CAB_DENOM).round() as usize;
            if let Some(cab) = catalog.cabs.get(index) {
                Some(cab.name.clone())
            } else {
                Some(format!("IR {}", index - catalog.cabs.len() + 1))
            }
        }
        "mic" => {
            let index = (normalized * MIC_DENOM).round() as usize;
            catalog.mics.get(index).map(|mic| mic.name.clone())
        }
        _ => None,
    }
}

/// Preset -> rich JSON (names, UI values, normalized values).
pub fn preset_to_json(preset: &Preset, slot: Option<u8>, catalog: &Catalog) -> Value {
    let effects: Vec<Value> = preset
        .active_effects()
        .iter()
        .enumerate()
        .map(|(chain_index, effect)| {
            let entry = catalog.effect(effect.effect_index);
            let model = entry.map(|e| catalog.label(&e.effect_name));
            let based_on = crate::catalog::tone_based_on(effect.effect_index);
            let params: Vec<Value> = (0..usize::from(effect.param_num).min(EFFECT_PARAM_COUNT))
                .map(|param_index| {
                    let normalized = effect.params[param_index];
                    let Some(param) = entry.and_then(|e| e.effect_param_list.get(param_index))
                    else {
                        return json!({ "index": param_index, "normalized": normalized });
                    };
                    let value = normalized_to_ui(param.min, param.max, normalized);
                    let mut out = Map::new();
                    out.insert("index".into(), json!(param_index));
                    out.insert("key".into(), json!(param.label));
                    out.insert("label".into(), json!(catalog.label(&param.label)));
                    out.insert("value".into(), json!(round4(value)));
                    out.insert("normalized".into(), json!(round4(normalized)));
                    out.insert("min".into(), json!(param.min));
                    out.insert("max".into(), json!(param.max));
                    if let Some(unit) = &param.unit {
                        out.insert("unit".into(), json!(unit));
                    }
                    if let Some(values) = &param.enum_values {
                        let selected = (value.round() as usize).min(values.len().saturating_sub(1));
                        out.insert("enum".into(), json!(values));
                        out.insert(
                            "selected".into(),
                            json!(values.get(selected).map(|v| catalog.label(v))),
                        );
                    }
                    if let Some(kind) = model_kind(&param.label) {
                        out.insert("modelKind".into(), json!(kind));
                        out.insert("model".into(), json!(model_name(kind, normalized, catalog)));
                    }
                    Value::Object(out)
                })
                .collect();
            json!({
                "index": chain_index,
                "effectIndex": effect.effect_index,
                "model": model,
                "basedOn": based_on,
                "status": effect.status,
                "subStatus": effect.sub_status,
                "paramNum": effect.param_num,
                "params": params,
            })
        })
        .collect();

    json!({
        "slot": slot,
        "name": preset.name,
        "bpm": round4(preset.bpm()),
        "effectNum": preset.effect_num,
        "effects": effects,
    })
}

fn round4(value: f32) -> f32 {
    (value * 10_000.0).round() / 10_000.0
}

/// High-level JSON spec -> preset.
///
/// ```json
/// { "name": "Lead", "bpm": 120,
///   "effects": [ { "model": "Green Drive",
///                  "params": { "Drive": 6.0, "Tone": 4.0 } } ] }
/// ```
pub fn preset_from_spec(spec: &Value, catalog: &Catalog) -> Result<Preset, String> {
    let mut preset = Preset {
        name: spec
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or("AI Preset")
            .to_string(),
        ..Preset::default()
    };
    let bpm = spec.get("bpm").and_then(Value::as_f64).unwrap_or(120.0);
    if !(40.0..=260.0).contains(&bpm) {
        return Err(format!("bpm {bpm} is outside 40..260"));
    }
    preset.set_bpm(bpm as f32);

    let effects = spec
        .get("effects")
        .and_then(Value::as_array)
        .ok_or("spec needs an \"effects\" array")?;
    if effects.is_empty() {
        return Err("spec has no effects".into());
    }
    if effects.len() > MAX_EFFECTS {
        return Err(format!(
            "spec has {} effects, the device supports at most {MAX_EFFECTS}",
            effects.len()
        ));
    }

    for (chain_index, effect_spec) in effects.iter().enumerate() {
        let slot = effect_from_spec(effect_spec, catalog)
            .map_err(|err| format!("effects[{chain_index}]: {err}"))?;
        preset.effects[chain_index] = slot;
    }
    preset.effect_num = effects.len() as u8;
    Ok(preset)
}

pub fn effect_from_spec(spec: &Value, catalog: &Catalog) -> Result<EffectSlot, String> {
    let model = spec
        .get("model")
        .and_then(Value::as_str)
        .ok_or("missing \"model\"")?;
    let entry = catalog
        .resolve_effect(model)
        .ok_or_else(|| format!("unknown effect model {model:?}"))?;

    let mut slot = EffectSlot {
        effect_index: entry.effect_index,
        param_num: entry.effect_param_num,
        status: spec.get("status").and_then(Value::as_u64).unwrap_or(1) as u8,
        sub_status: spec.get("subStatus").and_then(Value::as_u64).unwrap_or(0) as u8,
        params: [0.0; EFFECT_PARAM_COUNT],
    };

    // Catalog defaults for every parameter.
    for (param_index, param) in entry.effect_param_list.iter().enumerate() {
        if param_index < EFFECT_PARAM_COUNT {
            slot.params[param_index] = ui_to_normalized(param.min, param.max, param.default);
        }
    }

    // Shortcuts: "amp": "JCM800", "cab": "...", "mic": "..."
    for (key, kind) in [("amp", "amp"), ("cab", "cab"), ("mic", "mic")] {
        if let Some(value) = spec.get(key).and_then(Value::as_str) {
            let param_index = entry
                .effect_param_list
                .iter()
                .position(|param| model_kind(&param.label) == Some(kind))
                .ok_or_else(|| format!("effect has no {kind} parameter"))?;
            let normalized = resolve_model_value(kind, value, catalog)?;
            slot.params[param_index] = normalized;

            // An amp selection also loads that amp's default tone, like the
            // app's model picker: gain, bass, middle, treble, presence, volume.
            if kind == "amp"
                && let Some(amp_index) = catalog.resolve_amp(value)
            {
                let amp = &catalog.amps[amp_index];
                let tone = [
                    amp.gain,
                    amp.bass,
                    amp.middle,
                    amp.treble,
                    amp.presence,
                    amp.vonlume,
                ];
                for (offset, ui_value) in tone.iter().enumerate() {
                    if offset + 1 < EFFECT_PARAM_COUNT {
                        slot.params[offset + 1] = clamp01(ui_value / 10.0);
                    }
                }
                if slot.effect_index == ame_protocol::preset::FX_INDEX_AMP_CAB
                    && let Some(cab_param) = entry
                        .effect_param_list
                        .iter()
                        .position(|param| model_kind(&param.label) == Some("cab"))
                {
                    slot.params[cab_param] = clamp01(amp.cab_type / CAB_DENOM);
                }
            }
        }
    }

    if let Some(params) = spec.get("params") {
        match params {
            Value::Object(map) => {
                for (key, value) in map {
                    let param_index = resolve_param_index(entry, catalog, key)?;
                    let param = &entry.effect_param_list[param_index];
                    slot.params[param_index] = resolve_param_value(param, value, catalog)?;
                }
            }
            Value::Array(values) => {
                for (param_index, value) in values.iter().enumerate() {
                    if param_index >= EFFECT_PARAM_COUNT {
                        break;
                    }
                    let Some(param) = entry.effect_param_list.get(param_index) else {
                        return Err(format!("effect has no parameter #{param_index}"));
                    };
                    slot.params[param_index] = resolve_param_value(param, value, catalog)?;
                }
            }
            _ => return Err("\"params\" must be an object or an array".into()),
        }
    }
    Ok(slot)
}

pub fn resolve_param_index(
    entry: &crate::catalog::EffectEntry,
    catalog: &Catalog,
    key: &str,
) -> Result<usize, String> {
    if let Ok(index) = key.parse::<usize>()
        && index < entry.effect_param_list.len()
    {
        return Ok(index);
    }
    let lower = key.to_lowercase();
    entry
        .effect_param_list
        .iter()
        .position(|param| {
            catalog.label(&param.label).to_lowercase() == lower
                || param.label.to_lowercase() == lower
        })
        .ok_or_else(|| format!("unknown parameter {key:?}"))
}

fn resolve_model_value(kind: &str, name: &str, catalog: &Catalog) -> Result<f32, String> {
    let (index, denom) = match kind {
        "amp" => (catalog.resolve_amp(name), AMP_DENOM),
        "cab" => (catalog.resolve_cab(name), CAB_DENOM),
        "mic" => (catalog.resolve_mic(name), MIC_DENOM),
        _ => (None, 1.0),
    };
    let index = index.ok_or_else(|| format!("unknown {kind} model {name:?}"))?;
    Ok(index as f32 / denom)
}

fn resolve_param_value(
    param: &crate::catalog::ParamDef,
    value: &Value,
    catalog: &Catalog,
) -> Result<f32, String> {
    // Model selectors accept a model name.
    if let Some(kind) = model_kind(&param.label) {
        if let Some(name) = value.as_str() {
            return resolve_model_value(kind, name, catalog);
        }
        if let Some(index) = value.as_u64() {
            let denom = match kind {
                "amp" => AMP_DENOM,
                "cab" => CAB_DENOM,
                _ => MIC_DENOM,
            };
            return Ok(clamp01(index as f32 / denom));
        }
    }
    // Enum parameters accept an option name (display or raw).
    if let Some(values) = &param.enum_values
        && let Some(name) = value.as_str()
    {
        let lower = name.to_lowercase();
        let index = values
            .iter()
            .position(|option| {
                catalog.label(option).to_lowercase() == lower || option.to_lowercase() == lower
            })
            .ok_or_else(|| {
                format!(
                    "unknown option {name:?} for {}",
                    catalog.label(&param.label)
                )
            })?;
        return Ok(ui_to_normalized(param.min, param.max, index as f32));
    }
    let number = value
        .as_f64()
        .ok_or_else(|| format!("{} expects a number", catalog.label(&param.label)))?
        as f32;
    Ok(ui_to_normalized(param.min, param.max, number))
}

/// Writes one parameter of an existing effect slot.
pub fn set_effect_param(
    slot: &mut EffectSlot,
    catalog: &Catalog,
    key: &str,
    value: &Value,
) -> Result<(), String> {
    let entry = catalog
        .effect(slot.effect_index)
        .ok_or_else(|| format!("unknown effect {}", slot.effect_index))?;
    let index = resolve_param_index(entry, catalog, key)?;
    let param = &entry.effect_param_list[index];
    slot.params[index] = resolve_param_value(param, value, catalog)?;
    Ok(())
}
