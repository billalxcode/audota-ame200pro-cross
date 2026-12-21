//! Tauri commands exposed to the frontend.
//!
//! They are thin wrappers around the device worker; every command in the
//! editor MVP is listed here. Writes are fire-and-forget except where the
//! device sends a result event (e.g. preset import).

use std::time::Duration;

use ame_protocol::backup::Backup;
use ame_protocol::commands::{
    CMD_ADD_NEW_EFFECT, CMD_CHANGE_AMP_MODE, CMD_CHANGE_CAB_MODE, CMD_CHANGE_EFFECT,
    CMD_CHANGE_MIC, CMD_DELETE_EFFECT, CMD_GET_CURRENT_PRESET, CMD_GET_DEVICE_SETTING,
    CMD_GET_DEVICE_VERSION_INFO, CMD_GET_IR_NAME_BY_INDEX, CMD_GET_PRESET_BY_INDEX,
    CMD_GET_PRESET_LIST_ENTRY, CMD_GLOBAL_BPM_STATUS, CMD_GLOBAL_CAB, CMD_IMPORT_PRESET,
    CMD_REMOVE_IR_ADT, CMD_RENDER_IS_READY, CMD_SAVE_PRESET, CMD_SET_CURRENT_PRESET_INDEX,
    CMD_SET_EFFECT_PARAM, CMD_SET_EFFECT_POSITION, CMD_SET_EFFECT_STATUS, CMD_SET_GLOBAL_BPM,
    CMD_SET_LANGUAGE, CMD_SET_PRESET_BPM, CMD_SET_PRESET_NAME, EVT_CURRENT_PRESET_DATA,
    EVT_DEVICE_SETTING, EVT_IMPORT_PRESET_RESULT, EVT_IR_NAME, EVT_PRESET_BY_INDEX,
    EVT_PRESET_NAME, EVT_VERSION_INFO,
};
use ame_protocol::ir::{
    ADT_POSITION_OFFSET, ADT_SLOT_COUNT, IR_SLOT_COUNT, adt_data_from_container, samples_to_bytes,
    wav_to_ir_samples,
};
use ame_protocol::preset::{
    BPM_MAX, BPM_MIN, EFFECT_SIZE, MAX_PRESET_COUNT, PRESET_DATA_SIZE, PRESET_VERSION, Preset,
    name_from_bytes, name_to_bytes, raw_from_bpm,
};
use ame_protocol::settings::DeviceSetting;
use ame_protocol::transport::Connection;
use tauri::{AppHandle, State};
use tauri_specta::Event;

use crate::device::{DeviceJob, DeviceState};
use crate::dto::{
    BackupProgressEvent, DeviceEvent, DeviceStatus, IrSlotInfo, PresetDto, SettingsDto,
};

const REQUEST_TIMEOUT: Duration = Duration::from_secs(5);
const IMPORT_TIMEOUT: Duration = Duration::from_secs(10);
// The settings read often follows a write (amp/cab change); the device can be
// busy for a few seconds before it answers 0x82.
const SETTINGS_TIMEOUT: Duration = Duration::from_secs(10);
// The device drops a 0x80 that arrives while it is still switching presets
// (a ~30-300 ms busy window, observed on hardware). A short timeout frees the
// link for the retry instead of holding it; normal reads answer in < 300 ms.
const PRESET_READ_TIMEOUT: Duration = Duration::from_secs(3);

#[tauri::command(async)]
pub fn device_connect(
    app: AppHandle,
    state: State<'_, DeviceState>,
) -> Result<DeviceStatus, String> {
    // Reclaim a stale worker (the device re-enumerated, or the frontend lost
    // sync after an error) instead of failing with "device already connected".
    if state.is_connected() {
        state.disconnect();
        std::thread::sleep(Duration::from_millis(120));
    }
    let mut conn = Connection::open().map_err(|err| err.to_string())?;
    conn.send_function(CMD_RENDER_IS_READY, [0u8])
        .map_err(|err| err.to_string())?;
    std::thread::sleep(Duration::from_millis(200));

    let handle = app.clone();
    let progress_handle = app.clone();
    state.connect(
        conn,
        move |packet| {
            let event = DeviceEvent {
                function: packet.function,
                data: packet.data,
            };
            let _ = event.emit(&handle);
        },
        move |progress| {
            let event = BackupProgressEvent {
                stage: progress.stage.to_string(),
                done: progress.done as u32,
                total: progress.total as u32,
            };
            let _ = event.emit(&progress_handle);
        },
    )?;

    match firmware_version(state.inner()) {
        Ok(version) => Ok(DeviceStatus {
            connected: true,
            firmware_version: Some(version),
        }),
        Err(err) => {
            state.disconnect();
            Err(err)
        }
    }
}

#[tauri::command(async)]
pub fn device_disconnect(state: State<'_, DeviceState>) -> Result<(), String> {
    state.disconnect();
    Ok(())
}

#[tauri::command(async)]
pub fn device_reconnect(
    app: AppHandle,
    state: State<'_, DeviceState>,
) -> Result<DeviceStatus, String> {
    state.disconnect();
    std::thread::sleep(Duration::from_millis(120));
    device_connect(app, state)
}

#[tauri::command]
pub fn device_status(state: State<'_, DeviceState>) -> DeviceStatus {
    DeviceStatus {
        connected: state.is_connected(),
        firmware_version: None,
    }
}

#[tauri::command(async)]
pub fn get_firmware_version(state: State<'_, DeviceState>) -> Result<String, String> {
    firmware_version(state.inner())
}

fn firmware_version(state: &DeviceState) -> Result<String, String> {
    let response = state
        .send(
            CMD_GET_DEVICE_VERSION_INFO,
            vec![],
            Some(EVT_VERSION_INFO),
            REQUEST_TIMEOUT,
        )?
        .ok_or("missing device response")?;
    Ok(ascii(&response.data))
}

#[tauri::command(async)]
pub fn get_current_preset(state: State<'_, DeviceState>) -> Result<PresetDto, String> {
    let response = state
        .send(
            CMD_GET_CURRENT_PRESET,
            vec![],
            Some(EVT_CURRENT_PRESET_DATA),
            PRESET_READ_TIMEOUT,
        )?
        .ok_or("missing device response")?;
    let preset = Preset::parse(&response.data).map_err(|err| err.to_string())?;
    Ok(PresetDto::from_preset(&preset))
}

#[tauri::command(async)]
pub fn get_preset(index: u8, state: State<'_, DeviceState>) -> Result<PresetDto, String> {
    let response = state
        .send(
            CMD_GET_PRESET_BY_INDEX,
            vec![index],
            Some(EVT_PRESET_BY_INDEX),
            REQUEST_TIMEOUT,
        )?
        .ok_or("missing device response")?;
    if response.data.len() < 4 + PRESET_DATA_SIZE {
        return Err(format!(
            "unexpected preset response length {}",
            response.data.len()
        ));
    }
    let preset =
        Preset::parse(&response.data[4..4 + PRESET_DATA_SIZE]).map_err(|err| err.to_string())?;
    Ok(PresetDto::from_preset(&preset))
}

#[tauri::command(async)]
pub fn get_preset_names(state: State<'_, DeviceState>) -> Result<Vec<String>, String> {
    let mut names = Vec::with_capacity(MAX_PRESET_COUNT);
    for index in 0..MAX_PRESET_COUNT {
        let response = state
            .send(
                CMD_GET_PRESET_LIST_ENTRY,
                vec![index as u8],
                Some(EVT_PRESET_NAME),
                REQUEST_TIMEOUT,
            )?
            .ok_or("missing device response")?;
        names.push(ascii(response.data.get(1..).unwrap_or_default()));
    }
    Ok(names)
}

#[tauri::command(async)]
pub fn get_device_setting(state: State<'_, DeviceState>) -> Result<SettingsDto, String> {
    let response = state
        .send(
            CMD_GET_DEVICE_SETTING,
            vec![],
            Some(EVT_DEVICE_SETTING),
            SETTINGS_TIMEOUT,
        )?
        .ok_or("missing device response")?;
    let raw = response.data;
    let setting = DeviceSetting::parse(&raw).map_err(|err| err.to_string())?;
    Ok(SettingsDto {
        current_preset_index: setting.current_preset_index,
        language: setting.current_language,
        global_bpm_status: setting.global_bpm_status,
        global_bpm: setting.global_bpm,
        global_bpm_value: setting.global_bpm * (BPM_MAX - BPM_MIN) + BPM_MIN,
        system_cab: setting.system_cab,
        cab_sw: setting.cab_sw,
        brightness: setting.current_brightness,
        ctrl_fun_state: setting.ctrl_fun_state,
        ctrl_effect_state: setting.ctrl_effect_state,
        usb_wet_l: setting.usb_audio_wet_l,
        usb_wet_r: setting.usb_audio_wet_r,
        usb_playback_l: setting.usb_audio_playback_l,
        usb_playback_r: setting.usb_audio_playback_r,
        raw,
    })
}

#[tauri::command(async)]
pub fn set_global_bpm(bpm: f32, state: State<'_, DeviceState>) -> Result<(), String> {
    let _ = state.send(
        CMD_SET_GLOBAL_BPM,
        raw_from_bpm(bpm).to_le_bytes().to_vec(),
        None,
        REQUEST_TIMEOUT,
    )?;
    Ok(())
}

#[tauri::command(async)]
pub fn set_global_bpm_status(enabled: bool, state: State<'_, DeviceState>) -> Result<(), String> {
    let _ = state.send(
        CMD_GLOBAL_BPM_STATUS,
        vec![u8::from(enabled)],
        None,
        REQUEST_TIMEOUT,
    )?;
    Ok(())
}

#[tauri::command(async)]
pub fn set_global_cab(enabled: bool, state: State<'_, DeviceState>) -> Result<(), String> {
    let _ = state.send(
        CMD_GLOBAL_CAB,
        vec![u8::from(enabled)],
        None,
        REQUEST_TIMEOUT,
    )?;
    Ok(())
}

#[tauri::command(async)]
pub fn set_language(language: u8, state: State<'_, DeviceState>) -> Result<(), String> {
    let _ = state.send(CMD_SET_LANGUAGE, vec![language], None, REQUEST_TIMEOUT)?;
    Ok(())
}

#[tauri::command(async)]
pub fn import_preset(
    index: u8,
    data: Vec<u8>,
    state: State<'_, DeviceState>,
) -> Result<(), String> {
    if data.len() != PRESET_DATA_SIZE {
        return Err(format!(
            "invalid preset length {}, expected {PRESET_DATA_SIZE}",
            data.len()
        ));
    }
    let mut payload = vec![index, 0, 0, 0];
    payload.extend_from_slice(&data);
    let _ = state.send(
        CMD_IMPORT_PRESET,
        payload,
        Some(EVT_IMPORT_PRESET_RESULT),
        IMPORT_TIMEOUT,
    )?;
    Ok(())
}

#[tauri::command(async)]
pub fn set_effect_param(
    effect: u8,
    param: u8,
    value: f32,
    state: State<'_, DeviceState>,
) -> Result<(), String> {
    let mut payload = vec![effect, param, 0, 0];
    payload.extend_from_slice(&value.to_le_bytes());
    let _ = state.send(CMD_SET_EFFECT_PARAM, payload, None, REQUEST_TIMEOUT)?;
    Ok(())
}

#[tauri::command(async)]
pub fn set_effect_status(
    index: u8,
    status: u8,
    state: State<'_, DeviceState>,
) -> Result<(), String> {
    let _ = state.send(
        CMD_SET_EFFECT_STATUS,
        vec![index, status],
        None,
        REQUEST_TIMEOUT,
    )?;
    Ok(())
}

#[tauri::command(async)]
pub fn save_preset(index: u8, name: String, state: State<'_, DeviceState>) -> Result<(), String> {
    let mut payload = vec![index];
    payload.extend_from_slice(&name_to_bytes(&name));
    let _ = state.send(CMD_SAVE_PRESET, payload, None, REQUEST_TIMEOUT)?;
    Ok(())
}

#[tauri::command(async)]
pub fn set_preset_name(
    index: u8,
    name: String,
    state: State<'_, DeviceState>,
) -> Result<(), String> {
    let mut payload = vec![index];
    payload.extend_from_slice(&name_to_bytes(&name));
    let _ = state.send(CMD_SET_PRESET_NAME, payload, None, REQUEST_TIMEOUT)?;
    Ok(())
}

#[tauri::command(async)]
pub fn set_current_preset(index: u8, state: State<'_, DeviceState>) -> Result<(), String> {
    let _ = state.send(
        CMD_SET_CURRENT_PRESET_INDEX,
        vec![index],
        None,
        REQUEST_TIMEOUT,
    )?;
    Ok(())
}

#[tauri::command(async)]
pub fn set_preset_bpm(bpm: f32, state: State<'_, DeviceState>) -> Result<(), String> {
    let _ = state.send(
        CMD_SET_PRESET_BPM,
        raw_from_bpm(bpm).to_le_bytes().to_vec(),
        None,
        REQUEST_TIMEOUT,
    )?;
    Ok(())
}

#[tauri::command(async)]
pub fn add_effect(effect: Vec<u8>, state: State<'_, DeviceState>) -> Result<(), String> {
    validate_effect(&effect)?;
    let _ = state.send(CMD_ADD_NEW_EFFECT, effect, None, REQUEST_TIMEOUT)?;
    Ok(())
}

#[tauri::command(async)]
pub fn delete_effect(index: u8, state: State<'_, DeviceState>) -> Result<(), String> {
    let _ = state.send(CMD_DELETE_EFFECT, vec![index], None, REQUEST_TIMEOUT)?;
    Ok(())
}

#[tauri::command(async)]
pub fn move_effect(from: u8, to: u8, state: State<'_, DeviceState>) -> Result<(), String> {
    let _ = state.send(
        CMD_SET_EFFECT_POSITION,
        vec![from, to],
        None,
        REQUEST_TIMEOUT,
    )?;
    Ok(())
}

#[tauri::command(async)]
pub fn change_effect(
    index: u8,
    effect_index: u16,
    effect: Vec<u8>,
    state: State<'_, DeviceState>,
) -> Result<(), String> {
    validate_effect(&effect)?;
    let mut payload = vec![index, 0];
    payload.extend_from_slice(&effect_index.to_le_bytes());
    payload.extend_from_slice(&effect);
    let _ = state.send(CMD_CHANGE_EFFECT, payload, None, REQUEST_TIMEOUT)?;
    Ok(())
}

#[tauri::command(async)]
pub fn change_amp_mode(
    index: u8,
    effect: Vec<u8>,
    state: State<'_, DeviceState>,
) -> Result<(), String> {
    validate_effect(&effect)?;
    let mut payload = vec![index, 0, 0, 0];
    payload.extend_from_slice(&effect);
    let _ = state.send(CMD_CHANGE_AMP_MODE, payload, None, REQUEST_TIMEOUT)?;
    Ok(())
}

#[tauri::command(async)]
pub fn change_cab_mode(
    index: u8,
    param: u8,
    value: f32,
    state: State<'_, DeviceState>,
) -> Result<(), String> {
    let mut payload = vec![index, param, 0, 0];
    payload.extend_from_slice(&value.to_le_bytes());
    let _ = state.send(CMD_CHANGE_CAB_MODE, payload, None, REQUEST_TIMEOUT)?;
    Ok(())
}

#[tauri::command(async)]
pub fn change_mic(
    index: u8,
    param: u8,
    value: f32,
    state: State<'_, DeviceState>,
) -> Result<(), String> {
    let mut payload = vec![index, param, 0, 0];
    payload.extend_from_slice(&value.to_le_bytes());
    let _ = state.send(CMD_CHANGE_MIC, payload, None, REQUEST_TIMEOUT)?;
    Ok(())
}

fn validate_effect(effect: &[u8]) -> Result<(), String> {
    if effect.len() != EFFECT_SIZE {
        return Err(format!(
            "invalid effect length {}, expected {EFFECT_SIZE}",
            effect.len()
        ));
    }
    Ok(())
}

#[tauri::command(async)]
pub fn export_preset_to_file(
    index: u8,
    path: String,
    state: State<'_, DeviceState>,
) -> Result<(), String> {
    let response = state
        .send(
            CMD_GET_PRESET_BY_INDEX,
            vec![index],
            Some(EVT_PRESET_BY_INDEX),
            REQUEST_TIMEOUT,
        )?
        .ok_or("missing device response")?;
    if response.data.len() < 4 + PRESET_DATA_SIZE {
        return Err(format!(
            "unexpected preset response length {}",
            response.data.len()
        ));
    }
    let mut file = response.data[4..4 + PRESET_DATA_SIZE].to_vec();
    file.extend_from_slice(&PRESET_VERSION.to_le_bytes());
    std::fs::write(&path, file).map_err(|err| err.to_string())
}

#[tauri::command(async)]
pub fn import_preset_from_file(
    index: u8,
    path: String,
    state: State<'_, DeviceState>,
) -> Result<(), String> {
    let buffer = std::fs::read(&path).map_err(|err| err.to_string())?;
    let (mut preset, version) = Preset::parse_file(&buffer).map_err(|err| err.to_string())?;
    if version == 0 {
        preset.migrate_old();
    }
    let mut payload = vec![index, 0, 0, 0];
    payload.extend_from_slice(&preset.to_bytes());
    let _ = state.send(
        CMD_IMPORT_PRESET,
        payload,
        Some(EVT_IMPORT_PRESET_RESULT),
        IMPORT_TIMEOUT,
    )?;
    Ok(())
}

#[tauri::command(async)]
pub fn get_ir_list(state: State<'_, DeviceState>) -> Result<Vec<IrSlotInfo>, String> {
    slot_list(&state, 0, IR_SLOT_COUNT as u8)
}

#[tauri::command(async)]
pub fn get_adt_list(state: State<'_, DeviceState>) -> Result<Vec<IrSlotInfo>, String> {
    slot_list(&state, ADT_POSITION_OFFSET, ADT_SLOT_COUNT as u8)
}

fn slot_list(state: &DeviceState, start: u8, count: u8) -> Result<Vec<IrSlotInfo>, String> {
    let mut slots = Vec::with_capacity(usize::from(count));
    for offset in 0..count {
        let response = state
            .send(
                CMD_GET_IR_NAME_BY_INDEX,
                vec![start + offset],
                Some(EVT_IR_NAME),
                REQUEST_TIMEOUT,
            )?
            .ok_or("missing device response")?;
        let status = response.data.get(1).copied().unwrap_or(0);
        let name = name_from_bytes(response.data.get(2..28).unwrap_or_default());
        slots.push(IrSlotInfo {
            index: offset,
            name,
            status,
        });
    }
    Ok(slots)
}

#[tauri::command(async)]
pub fn import_ir_file(
    position: u8,
    path: String,
    state: State<'_, DeviceState>,
) -> Result<(), String> {
    let buffer = std::fs::read(&path).map_err(|err| err.to_string())?;
    let samples = wav_to_ir_samples(&buffer).map_err(|err| err.to_string())?;
    let data = samples_to_bytes(&samples);
    state.run_job(DeviceJob::WriteIr {
        position,
        name: file_stem(&path),
        data,
    })
}

#[tauri::command(async)]
pub fn import_adt_file(
    position: u8,
    path: String,
    state: State<'_, DeviceState>,
) -> Result<(), String> {
    let buffer = std::fs::read(&path).map_err(|err| err.to_string())?;
    let data = adt_data_from_container(&buffer).map_err(|err| err.to_string())?;
    state.run_job(DeviceJob::WriteAdt {
        position,
        name: file_stem(&path),
        data,
    })
}

#[tauri::command(async)]
pub fn remove_ir(index: u8, state: State<'_, DeviceState>) -> Result<(), String> {
    let _ = state.send(CMD_REMOVE_IR_ADT, vec![index], None, REQUEST_TIMEOUT)?;
    Ok(())
}

#[tauri::command(async)]
pub fn remove_adt(index: u8, state: State<'_, DeviceState>) -> Result<(), String> {
    let _ = state.send(
        CMD_REMOVE_IR_ADT,
        vec![ADT_POSITION_OFFSET + index],
        None,
        REQUEST_TIMEOUT,
    )?;
    Ok(())
}

#[tauri::command(async)]
pub fn export_backup_to_file(path: String, state: State<'_, DeviceState>) -> Result<(), String> {
    state.run_job(DeviceJob::ExportBackup { path })
}

#[tauri::command(async)]
pub fn restore_backup_from_file(path: String, state: State<'_, DeviceState>) -> Result<(), String> {
    let buffer = std::fs::read(&path).map_err(|err| err.to_string())?;
    let backup = Backup::from_json(&buffer).map_err(|err| err.to_string())?;
    state.run_job(DeviceJob::RestoreBackup {
        backup: Box::new(backup),
    })
}

fn file_stem(path: &str) -> String {
    std::path::Path::new(path)
        .file_stem()
        .map(|stem| stem.to_string_lossy().into_owned())
        .unwrap_or_else(|| "slot".to_string())
}

/// Decodes a NUL-terminated ASCII payload.
fn ascii(bytes: &[u8]) -> String {
    let end = bytes.iter().position(|&b| b == 0).unwrap_or(bytes.len());
    bytes[..end]
        .iter()
        .map(|&b| if b.is_ascii() { b as char } else { '.' })
        .collect()
}
