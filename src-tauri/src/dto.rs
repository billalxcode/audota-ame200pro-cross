//! Types serialized to the frontend. tauri-specta generates the TypeScript
//! definitions from them into `src/bindings.ts`.

use ame_protocol::preset::Preset;
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri_specta::Event;

/// A packet received from the device that no command was waiting for
/// (knob turns, footswitch changes, status updates, ...).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type, Event)]
#[serde(rename_all = "camelCase")]
pub struct DeviceEvent {
    pub function: u8,
    pub data: Vec<u8>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DeviceStatus {
    pub connected: bool,
    pub firmware_version: Option<String>,
}

/// One IR or ADT slot as reported by the device.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IrSlotInfo {
    pub index: u8,
    pub name: String,
    /// 1 when the slot is in use.
    pub status: u8,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct EffectDto {
    pub effect_index: u16,
    pub param_num: u8,
    pub status: u8,
    pub sub_status: u8,
    /// All 15 normalized parameter values.
    pub params: Vec<f32>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PresetDto {
    pub name: String,
    /// BPM in the 40..260 range.
    pub bpm: f32,
    pub effect_num: u8,
    /// The active effect chain (`effect_num` entries).
    pub effects: Vec<EffectDto>,
}

impl PresetDto {
    pub fn from_preset(preset: &Preset) -> Self {
        Self {
            name: preset.name.clone(),
            bpm: preset.bpm(),
            effect_num: preset.effect_num,
            effects: preset
                .active_effects()
                .iter()
                .map(|slot| EffectDto {
                    effect_index: slot.effect_index,
                    param_num: slot.param_num,
                    status: slot.status,
                    sub_status: slot.sub_status,
                    params: slot.params.to_vec(),
                })
                .collect(),
        }
    }
}
