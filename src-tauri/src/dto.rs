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

/// Parsed device settings plus the raw 100-byte struct.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SettingsDto {
    pub raw: Vec<u8>,
    pub current_preset_index: u8,
    /// 0 = Chinese, 1 = English.
    pub language: u8,
    pub global_bpm_status: u8,
    /// Normalized wire value.
    pub global_bpm: f32,
    /// BPM in the 40..260 range.
    pub global_bpm_value: f32,
    pub system_cab: u8,
    /// Global cab status (byte 90; written by command 0x27).
    pub cab_sw: u8,
    pub brightness: u8,
    pub ctrl_fun_state: u8,
    pub ctrl_effect_state: u16,
    pub usb_wet_l: f32,
    pub usb_wet_r: f32,
    pub usb_playback_l: f32,
    pub usb_playback_r: f32,
}

/// Progress of a long backup export/restore job.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type, Event)]
#[serde(rename_all = "camelCase")]
pub struct BackupProgressEvent {
    /// "preset", "ir", "adt" or "config".
    pub stage: String,
    pub done: u32,
    pub total: u32,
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
