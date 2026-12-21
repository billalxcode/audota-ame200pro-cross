//! `ame-cli` - AME 200 Pro command line, designed for AI/MCP use.
//!
//! Every command prints one JSON document on stdout. Errors print
//! `{"error": "..."}` on stderr and exit with status 1.

mod audio;
mod catalog;
mod preset_spec;

use std::fs;
use std::path::Path;
use std::time::{Duration, Instant};

use ame_protocol::backup::Backup;
use ame_protocol::commands::{
    CMD_GET_CURRENT_PRESET, CMD_GET_DEVICE_SETTING, CMD_GET_DEVICE_VERSION_INFO,
    CMD_GET_PRESET_LIST_ENTRY, CMD_GLOBAL_BPM_STATUS, CMD_GLOBAL_CAB, CMD_SET_GLOBAL_BPM,
    CMD_SET_LANGUAGE, EVT_CURRENT_PRESET_DATA, EVT_DEVICE_SETTING, EVT_PRESET_NAME,
    EVT_VERSION_INFO,
};
use ame_protocol::ir::{
    ADT_POSITION_OFFSET, ADT_SLOT_COUNT, IR_SLOT_COUNT, adt_data_from_container, ir_samples_to_wav,
    samples_to_bytes, wav_to_ir_samples,
};
use ame_protocol::packet::Packet;
use ame_protocol::preset::{
    MAX_PRESET_COUNT, PRESET_DATA_SIZE, PRESET_VERSION, Preset, raw_from_bpm,
};
use ame_protocol::settings::DeviceSetting;
use ame_protocol::transport::{Connection, DEFAULT_TIMEOUT};
use clap::{Parser, Subcommand};
use serde_json::{Value, json};

use crate::catalog::Catalog;
use crate::preset_spec::{effect_from_spec, preset_from_spec, preset_to_json, set_effect_param};

#[derive(Parser)]
#[command(
    name = "ame-cli",
    version,
    about = "AME 200 Pro CLI (JSON output, made for AI/MCP)",
    long_about = "Control an AME 200 Pro over USB HID. Every command prints one JSON document on stdout. Reads and writes presets, edits effects, manages IR/ADT slots, exports and restores backups, records USB audio and sends raw protocol commands."
)]
struct Cli {
    /// Print compact JSON instead of pretty JSON.
    #[arg(long, global = true)]
    compact: bool,
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Device and firmware information.
    Info,
    /// List the 200 preset slots.
    Presets,
    /// Preset read/write.
    Preset {
        #[command(subcommand)]
        cmd: PresetCmd,
    },
    /// Edit the effects inside one preset slot.
    Effect {
        #[command(subcommand)]
        cmd: EffectCmd,
    },
    /// Device settings.
    Settings {
        #[command(subcommand)]
        cmd: SettingsCmd,
    },
    /// IR slots (impulse responses).
    Ir {
        #[command(subcommand)]
        cmd: IrCmd,
    },
    /// ADT slots (neural models).
    Adt {
        #[command(subcommand)]
        cmd: AdtCmd,
    },
    /// Full backups.
    Backup {
        #[command(subcommand)]
        cmd: BackupCmd,
    },
    /// Record USB audio from the pedal into a WAV file.
    Record {
        /// Output WAV path.
        #[arg(long)]
        out: String,
        /// Length in seconds.
        #[arg(long, default_value_t = 5.0)]
        seconds: f32,
        /// Input device name (substring). Defaults to the AME 200 Pro.
        #[arg(long)]
        device: Option<String>,
    },
    /// Send a raw protocol command and print the packets received.
    Raw {
        /// Function byte in hex, e.g. 0x80 or 80.
        #[arg(long)]
        function: String,
        /// Data bytes in hex, e.g. "0001".
        #[arg(long, default_value = "")]
        data: String,
        /// How long to listen for events, in milliseconds.
        #[arg(long, default_value_t = 1000)]
        listen: u64,
    },
}

#[derive(Subcommand)]
enum PresetCmd {
    /// Read one slot (or the active preset with --current).
    Get {
        /// Slot index 0..199.
        #[arg(long)]
        slot: Option<u8>,
        /// Read the active preset instead of a slot.
        #[arg(long)]
        current: bool,
    },
    /// Write .ame200pro bytes or a high-level JSON spec into a slot.
    Set {
        #[arg(long)]
        slot: u8,
        /// File path, or "-" for stdin.
        #[arg(long)]
        file: String,
        /// Do not save the slot's previous contents before overwriting.
        #[arg(long)]
        no_backup: bool,
        /// Validate and print the resulting preset without touching the device.
        #[arg(long)]
        dry_run: bool,
    },
    /// Save a slot to a .ame200pro file.
    Dump {
        #[arg(long)]
        slot: u8,
        #[arg(long)]
        out: String,
    },
}

#[derive(Subcommand)]
enum EffectCmd {
    /// Append or insert an effect.
    Add {
        #[arg(long)]
        slot: u8,
        /// Effect model name or index.
        #[arg(long)]
        model: String,
        /// Insert position (default: end of the chain).
        #[arg(long)]
        at: Option<usize>,
    },
    /// Remove an effect by chain index.
    Remove {
        #[arg(long)]
        slot: u8,
        #[arg(long)]
        index: usize,
    },
    /// Move an effect to another chain position.
    Move {
        #[arg(long)]
        slot: u8,
        #[arg(long)]
        from: usize,
        #[arg(long)]
        to: usize,
    },
    /// Change one parameter of an effect.
    Param {
        #[arg(long)]
        slot: u8,
        /// Chain index of the effect.
        #[arg(long)]
        effect: usize,
        /// Parameter label or index.
        #[arg(long)]
        param: String,
        /// Value in UI units, enum option name, or model name.
        #[arg(long)]
        value: String,
    },
    /// Replace an effect with another model.
    Replace {
        #[arg(long)]
        slot: u8,
        #[arg(long)]
        index: usize,
        #[arg(long)]
        model: String,
    },
}

#[derive(Subcommand)]
enum SettingsCmd {
    /// Read the device setting struct.
    Get,
    /// Write one setting.
    Set {
        /// global-bpm | global-bpm-status | global-cab | language
        #[arg(long)]
        key: String,
        #[arg(long)]
        value: String,
    },
}

#[derive(Subcommand)]
enum IrCmd {
    /// List the 20 IR slots.
    List,
    /// Import a WAV into an IR slot.
    Import {
        #[arg(long)]
        position: u8,
        #[arg(long)]
        file: String,
    },
    /// Export an IR slot to a WAV file.
    Export {
        #[arg(long)]
        position: u8,
        #[arg(long)]
        out: String,
    },
    /// Clear an IR slot.
    Remove {
        #[arg(long)]
        position: u8,
    },
}

#[derive(Subcommand)]
enum AdtCmd {
    /// List the 10 ADT slots.
    List,
    /// Import a GNR/ADT container (or raw 10240-byte data with --raw).
    Import {
        #[arg(long)]
        position: u8,
        #[arg(long)]
        file: String,
        #[arg(long)]
        raw: bool,
    },
    /// Export a slot's raw model data.
    Export {
        #[arg(long)]
        position: u8,
        #[arg(long)]
        out: String,
    },
    /// Clear an ADT slot.
    Remove {
        #[arg(long)]
        position: u8,
    },
}

#[derive(Subcommand)]
enum BackupCmd {
    /// Export a full backup (200 presets, IR, ADT, settings).
    Export {
        #[arg(long)]
        out: String,
    },
    /// Restore a full backup. Overwrites everything on the pedal.
    Restore {
        #[arg(long)]
        file: String,
        /// Required confirmation for this destructive operation.
        #[arg(long)]
        yes: bool,
    },
}

fn main() {
    let cli = Cli::parse();
    let compact = cli.compact;
    match run(cli.command) {
        Ok(value) => print_json(&value, compact),
        Err(error) => {
            eprintln!("{}", json!({ "error": error }));
            std::process::exit(1);
        }
    }
}

fn print_json(value: &Value, compact: bool) {
    let text = if compact {
        serde_json::to_string(value)
    } else {
        serde_json::to_string_pretty(value)
    };
    println!("{}", text.unwrap_or_else(|_| "{}".into()));
}

fn open() -> Result<Connection, String> {
    Connection::open().map_err(|error| error.to_string())
}

fn run(command: Command) -> Result<Value, String> {
    match command {
        Command::Info => info(),
        Command::Presets => presets(),
        Command::Preset { cmd } => preset(cmd),
        Command::Effect { cmd } => effect(cmd),
        Command::Settings { cmd } => settings(cmd),
        Command::Ir { cmd } => ir(cmd),
        Command::Adt { cmd } => adt(cmd),
        Command::Backup { cmd } => backup(cmd),
        Command::Record {
            out,
            seconds,
            device,
        } => record(&out, seconds, device.as_deref()),
        Command::Raw {
            function,
            data,
            listen,
        } => raw(&function, &data, listen),
    }
}

// ---------------------------------------------------------------- device info

fn info() -> Result<Value, String> {
    let mut conn = open()?;
    let response = conn
        .request(
            CMD_GET_DEVICE_VERSION_INFO,
            [],
            EVT_VERSION_INFO,
            DEFAULT_TIMEOUT,
        )
        .map_err(|error| error.to_string())?;
    let firmware = ascii(&response.data);
    Ok(json!({
        "product": "AME 200 Pro",
        "vendorId": ame_protocol::transport::VENDOR_ID,
        "productId": ame_protocol::transport::PRODUCT_ID,
        "firmware": firmware,
    }))
}

fn presets() -> Result<Value, String> {
    let mut conn = open()?;
    let mut names = Vec::with_capacity(MAX_PRESET_COUNT);
    for index in 0..MAX_PRESET_COUNT {
        let response = conn
            .request(
                CMD_GET_PRESET_LIST_ENTRY,
                [index as u8],
                EVT_PRESET_NAME,
                DEFAULT_TIMEOUT,
            )
            .map_err(|error| error.to_string())?;
        names.push(json!({
            "index": index,
            "name": ascii(response.data.get(1..).unwrap_or_default()),
        }));
    }
    Ok(json!({ "count": names.len(), "presets": names }))
}

// --------------------------------------------------------------------- preset

fn read_slot(conn: &mut Connection, slot: u8) -> Result<Preset, String> {
    if slot as usize >= MAX_PRESET_COUNT {
        return Err(format!(
            "slot {slot} is outside 0..{}",
            MAX_PRESET_COUNT - 1
        ));
    }
    let bytes = conn
        .read_preset_bytes(slot)
        .map_err(|error| error.to_string())?;
    Preset::parse(&bytes).map_err(|error| error.to_string())
}

fn read_current(conn: &mut Connection) -> Result<Preset, String> {
    let response = conn
        .request(
            CMD_GET_CURRENT_PRESET,
            [],
            EVT_CURRENT_PRESET_DATA,
            DEFAULT_TIMEOUT,
        )
        .map_err(|error| error.to_string())?;
    Preset::parse(&response.data).map_err(|error| error.to_string())
}

fn write_slot(conn: &mut Connection, slot: u8, preset: &Preset) -> Result<(), String> {
    conn.write_preset_bytes(slot, &preset.to_bytes())
        .map_err(|error| error.to_string())
}

fn preset(cmd: PresetCmd) -> Result<Value, String> {
    let catalog = Catalog::load();
    match cmd {
        PresetCmd::Get { slot, current } => {
            let mut conn = open()?;
            let (preset, slot) = match (slot, current) {
                (_, true) => (read_current(&mut conn)?, None),
                (Some(slot), false) => (read_slot(&mut conn, slot)?, Some(slot)),
                (None, false) => (read_current(&mut conn)?, None),
            };
            Ok(preset_to_json(&preset, slot, &catalog))
        }
        PresetCmd::Dump { slot, out } => {
            let mut conn = open()?;
            let preset = read_slot(&mut conn, slot)?;
            let mut bytes = preset.to_bytes().to_vec();
            bytes.extend_from_slice(&PRESET_VERSION.to_le_bytes());
            fs::write(&out, bytes).map_err(|error| error.to_string())?;
            Ok(json!({ "slot": slot, "path": out, "bytes": PRESET_DATA_SIZE + 4 }))
        }
        PresetCmd::Set {
            slot,
            file,
            no_backup,
            dry_run,
        } => {
            let bytes = read_file(&file)?;
            let preset = match serde_json::from_slice::<Value>(&bytes) {
                Ok(spec) if spec.is_object() => preset_from_spec(&spec, &catalog)?,
                _ => {
                    let (mut preset, version) =
                        Preset::parse_file(&bytes).map_err(|error| error.to_string())?;
                    if version == 0 {
                        preset.migrate_old();
                    }
                    preset
                }
            };
            if dry_run {
                let mut out = preset_to_json(&preset, Some(slot), &catalog);
                out["dryRun"] = json!(true);
                return Ok(out);
            }
            let mut conn = open()?;
            let backup_path = if no_backup {
                None
            } else {
                Some(backup_slot(&mut conn, slot)?)
            };
            write_slot(&mut conn, slot, &preset)?;
            Ok(json!({
                "ok": true,
                "slot": slot,
                "name": preset.name,
                "effectNum": preset.effect_num,
                "backup": backup_path,
            }))
        }
    }
}

/// Saves the current contents of a slot before it is overwritten.
fn backup_slot(conn: &mut Connection, slot: u8) -> Result<String, String> {
    let preset = read_slot(conn, slot)?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0);
    fs::create_dir_all(".ame-backups").map_err(|error| error.to_string())?;
    let path = format!(".ame-backups/slot-{slot:03}-{stamp}.ame200pro");
    let mut bytes = preset.to_bytes().to_vec();
    bytes.extend_from_slice(&PRESET_VERSION.to_le_bytes());
    fs::write(&path, bytes).map_err(|error| error.to_string())?;
    Ok(path)
}

fn read_file(path: &str) -> Result<Vec<u8>, String> {
    if path == "-" {
        use std::io::Read;
        let mut buffer = Vec::new();
        std::io::stdin()
            .read_to_end(&mut buffer)
            .map_err(|error| error.to_string())?;
        Ok(buffer)
    } else {
        fs::read(path).map_err(|error| error.to_string())
    }
}

// --------------------------------------------------------------------- effect

fn effect(cmd: EffectCmd) -> Result<Value, String> {
    let catalog = Catalog::load();
    let mut conn = open()?;
    match cmd {
        EffectCmd::Add { slot, model, at } => {
            let mut preset = read_slot(&mut conn, slot)?;
            let count = usize::from(preset.effect_num);
            if count >= ame_protocol::preset::MAX_EFFECTS {
                return Err("preset already has 12 effects".into());
            }
            let new_slot = effect_from_spec(&json!({ "model": model }), &catalog)?;
            let position = at.unwrap_or(count).min(count);
            for index in (position..count).rev() {
                preset.effects[index + 1] = preset.effects[index];
            }
            preset.effects[position] = new_slot;
            preset.effect_num += 1;
            write_slot(&mut conn, slot, &preset)?;
            Ok(json!({ "ok": true, "slot": slot, "position": position,
                       "model": catalog.effect_model(new_slot.effect_index) }))
        }
        EffectCmd::Remove { slot, index } => {
            let mut preset = read_slot(&mut conn, slot)?;
            let count = usize::from(preset.effect_num);
            if index >= count {
                return Err(format!(
                    "index {index} is outside the chain (0..{})",
                    count.saturating_sub(1)
                ));
            }
            for position in index..count - 1 {
                preset.effects[position] = preset.effects[position + 1];
            }
            preset.effects[count - 1] = ame_protocol::preset::EffectSlot::default();
            preset.effect_num -= 1;
            write_slot(&mut conn, slot, &preset)?;
            Ok(
                json!({ "ok": true, "slot": slot, "removed": index, "effectNum": preset.effect_num }),
            )
        }
        EffectCmd::Move { slot, from, to } => {
            let mut preset = read_slot(&mut conn, slot)?;
            let count = usize::from(preset.effect_num);
            if from >= count || to >= count {
                return Err(format!(
                    "from/to must be inside the chain (0..{})",
                    count.saturating_sub(1)
                ));
            }
            let moved = preset.effects[from];
            if from < to {
                for position in from..to {
                    preset.effects[position] = preset.effects[position + 1];
                }
            } else {
                for position in (to..from).rev() {
                    preset.effects[position + 1] = preset.effects[position];
                }
            }
            preset.effects[to] = moved;
            write_slot(&mut conn, slot, &preset)?;
            Ok(json!({ "ok": true, "slot": slot, "from": from, "to": to }))
        }
        EffectCmd::Param {
            slot,
            effect,
            param,
            value,
        } => {
            let mut preset = read_slot(&mut conn, slot)?;
            let count = usize::from(preset.effect_num);
            if effect >= count {
                return Err(format!(
                    "effect {effect} is outside the chain (0..{})",
                    count.saturating_sub(1)
                ));
            }
            let parsed = serde_json::from_str::<Value>(&value)
                .unwrap_or_else(|_| Value::String(value.clone()));
            set_effect_param(&mut preset.effects[effect], &catalog, &param, &parsed)?;
            write_slot(&mut conn, slot, &preset)?;
            Ok(json!({ "ok": true, "slot": slot, "effect": effect,
                       "param": param, "normalized": preset.effects[effect]
                           .params[resolve_param_index(&catalog, &preset.effects[effect], &param)?] }))
        }
        EffectCmd::Replace { slot, index, model } => {
            let mut preset = read_slot(&mut conn, slot)?;
            let count = usize::from(preset.effect_num);
            if index >= count {
                return Err(format!(
                    "index {index} is outside the chain (0..{})",
                    count.saturating_sub(1)
                ));
            }
            let new_slot = effect_from_spec(&json!({ "model": model }), &catalog)?;
            preset.effects[index] = new_slot;
            write_slot(&mut conn, slot, &preset)?;
            Ok(json!({ "ok": true, "slot": slot, "index": index,
                       "model": catalog.effect_model(new_slot.effect_index) }))
        }
    }
}

fn resolve_param_index(
    catalog: &Catalog,
    slot: &ame_protocol::preset::EffectSlot,
    key: &str,
) -> Result<usize, String> {
    let entry = catalog
        .effect(slot.effect_index)
        .ok_or_else(|| format!("unknown effect {}", slot.effect_index))?;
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
            param.label.to_lowercase() == lower
                || catalog.label(&param.label).to_lowercase() == lower
        })
        .ok_or_else(|| format!("unknown parameter {key:?}"))
}

// ------------------------------------------------------------------- settings

fn settings(cmd: SettingsCmd) -> Result<Value, String> {
    let mut conn = open()?;
    match cmd {
        SettingsCmd::Get => {
            let response = conn
                .request(
                    CMD_GET_DEVICE_SETTING,
                    [],
                    EVT_DEVICE_SETTING,
                    DEFAULT_TIMEOUT,
                )
                .map_err(|error| error.to_string())?;
            let setting =
                DeviceSetting::parse(&response.data).map_err(|error| error.to_string())?;
            Ok(json!({
                "raw": hex_list(&response.data),
                "currentPresetIndex": setting.current_preset_index,
                "language": setting.current_language,
                "globalBpmStatus": setting.global_bpm_status,
                "globalBpmNormalized": setting.global_bpm,
                "globalBpm": setting.global_bpm * 220.0 + 40.0,
                "systemCab": setting.system_cab,
                "cabSw": setting.cab_sw,
                "brightness": setting.current_brightness,
                "usbWetL": setting.usb_audio_wet_l,
                "usbWetR": setting.usb_audio_wet_r,
                "usbPlaybackL": setting.usb_audio_playback_l,
                "usbPlaybackR": setting.usb_audio_playback_r,
                "ctrlFunState": setting.ctrl_fun_state,
                "ctrlEffectState": setting.ctrl_effect_state,
            }))
        }
        SettingsCmd::Set { key, value } => {
            match key.as_str() {
                "global-bpm" => {
                    let bpm: f32 = value.parse().map_err(|_| "global-bpm expects a number")?;
                    if !(40.0..=260.0).contains(&bpm) {
                        return Err("global-bpm must be 40..260".into());
                    }
                    conn.send_function(CMD_SET_GLOBAL_BPM, raw_from_bpm(bpm).to_le_bytes())
                        .map_err(|error| error.to_string())?;
                }
                "global-bpm-status" => {
                    let on = parse_bool(&value)?;
                    conn.send_function(CMD_GLOBAL_BPM_STATUS, [u8::from(on)])
                        .map_err(|error| error.to_string())?;
                }
                "global-cab" => {
                    let on = parse_bool(&value)?;
                    conn.send_function(CMD_GLOBAL_CAB, [u8::from(on)])
                        .map_err(|error| error.to_string())?;
                }
                "language" => {
                    let language: u8 = value
                        .parse()
                        .map_err(|_| "language expects 0 (zh) or 1 (en)")?;
                    if language > 1 {
                        return Err("language expects 0 (zh) or 1 (en)".into());
                    }
                    conn.send_function(CMD_SET_LANGUAGE, [language])
                        .map_err(|error| error.to_string())?;
                }
                other => return Err(format!("unknown setting {other:?}")),
            }
            Ok(json!({ "ok": true, "key": key, "value": value }))
        }
    }
}

fn parse_bool(value: &str) -> Result<bool, String> {
    match value {
        "1" | "true" | "on" => Ok(true),
        "0" | "false" | "off" => Ok(false),
        _ => Err(format!("expected 0/1, got {value:?}")),
    }
}

// -------------------------------------------------------------------- IR / ADT

fn ir(cmd: IrCmd) -> Result<Value, String> {
    let mut conn = open()?;
    match cmd {
        IrCmd::List => {
            let mut slots = Vec::new();
            for index in 0..IR_SLOT_COUNT {
                let (status, name) = conn
                    .slot_name(index as u8)
                    .map_err(|error| error.to_string())?;
                slots.push(json!({ "index": index, "status": status, "name": name }));
            }
            Ok(json!(slots))
        }
        IrCmd::Import { position, file } => {
            if position as usize >= IR_SLOT_COUNT {
                return Err(format!("position must be 0..{}", IR_SLOT_COUNT - 1));
            }
            let bytes = fs::read(&file).map_err(|error| error.to_string())?;
            let samples = wav_to_ir_samples(&bytes).map_err(|error| error.to_string())?;
            let data = samples_to_bytes(&samples);
            let name = file_stem(&file);
            conn.write_ir_slot(position, &name, &data)
                .map_err(|error| error.to_string())?;
            Ok(json!({ "ok": true, "position": position, "name": name, "bytes": data.len() }))
        }
        IrCmd::Export { position, out } => {
            if position as usize >= IR_SLOT_COUNT {
                return Err(format!("position must be 0..{}", IR_SLOT_COUNT - 1));
            }
            let (name, data) = conn
                .read_ir_slot(position)
                .map_err(|error| error.to_string())?;
            let samples: Vec<f32> = data
                .as_chunks::<4>()
                .0
                .iter()
                .map(|chunk| f32::from_le_bytes(*chunk))
                .collect();
            fs::write(&out, ir_samples_to_wav(&samples)).map_err(|error| error.to_string())?;
            Ok(json!({ "ok": true, "position": position, "name": name, "path": out }))
        }
        IrCmd::Remove { position } => {
            conn.remove_ir(position)
                .map_err(|error| error.to_string())?;
            Ok(json!({ "ok": true, "position": position }))
        }
    }
}

fn adt(cmd: AdtCmd) -> Result<Value, String> {
    let mut conn = open()?;
    match cmd {
        AdtCmd::List => {
            let mut slots = Vec::new();
            for index in 0..ADT_SLOT_COUNT {
                let (status, name) = conn
                    .slot_name(ADT_POSITION_OFFSET + index as u8)
                    .map_err(|error| error.to_string())?;
                slots.push(json!({ "index": index, "status": status, "name": name }));
            }
            Ok(json!(slots))
        }
        AdtCmd::Import {
            position,
            file,
            raw,
        } => {
            if position as usize >= ADT_SLOT_COUNT {
                return Err(format!("position must be 0..{}", ADT_SLOT_COUNT - 1));
            }
            let bytes = fs::read(&file).map_err(|error| error.to_string())?;
            let data = if raw {
                if bytes.len() != 10240 {
                    return Err(format!(
                        "raw ADT data must be 10240 bytes, got {}",
                        bytes.len()
                    ));
                }
                bytes
            } else {
                adt_data_from_container(&bytes).map_err(|error| error.to_string())?
            };
            let name = file_stem(&file);
            conn.write_adt_slot(position, &name, &data)
                .map_err(|error| error.to_string())?;
            Ok(json!({ "ok": true, "position": position, "name": name, "bytes": data.len() }))
        }
        AdtCmd::Export { position, out } => {
            if position as usize >= ADT_SLOT_COUNT {
                return Err(format!("position must be 0..{}", ADT_SLOT_COUNT - 1));
            }
            let (name, data) = conn
                .read_adt_slot(position)
                .map_err(|error| error.to_string())?;
            fs::write(&out, &data).map_err(|error| error.to_string())?;
            Ok(json!({ "ok": true, "position": position, "name": name,
                       "path": out, "bytes": data.len(),
                       "hint": "raw model data; import it with --raw" }))
        }
        AdtCmd::Remove { position } => {
            conn.remove_adt(position)
                .map_err(|error| error.to_string())?;
            Ok(json!({ "ok": true, "position": position }))
        }
    }
}

fn file_stem(path: &str) -> String {
    Path::new(path)
        .file_stem()
        .and_then(|stem| stem.to_str())
        .unwrap_or("model")
        .chars()
        .take(28)
        .collect()
}

// -------------------------------------------------------------------- backup

fn backup(cmd: BackupCmd) -> Result<Value, String> {
    let mut conn = open()?;
    match cmd {
        BackupCmd::Export { out } => {
            let backup = conn
                .export_backup(|progress| {
                    eprintln!("{}: {}/{}", progress.stage, progress.done, progress.total);
                })
                .map_err(|error| error.to_string())?;
            let json = backup.to_json().map_err(|error| error.to_string())?;
            fs::write(&out, json).map_err(|error| error.to_string())?;
            Ok(json!({
                "ok": true, "path": out,
                "presets": backup.preset_list.len(),
                "ir": backup.ir_list.len(),
                "adt": backup.adt_list.len(),
            }))
        }
        BackupCmd::Restore { file, yes } => {
            if !yes {
                return Err("restore overwrites everything on the pedal; pass --yes".into());
            }
            let bytes = fs::read(&file).map_err(|error| error.to_string())?;
            let backup = Backup::from_json(&bytes).map_err(|error| error.to_string())?;
            conn.restore_backup(&backup, |progress| {
                eprintln!("{}: {}/{}", progress.stage, progress.done, progress.total);
            })
            .map_err(|error| error.to_string())?;
            Ok(json!({ "ok": true, "path": file }))
        }
    }
}

// ---------------------------------------------------------------------- raw

fn raw(function: &str, data: &str, listen: u64) -> Result<Value, String> {
    let function = parse_hex_u8(function)?;
    let payload = parse_hex_bytes(data)?;
    let mut conn = open()?;
    conn.send_function(function, payload)
        .map_err(|error| error.to_string())?;
    let mut packets = Vec::new();
    let deadline = Instant::now() + Duration::from_millis(listen);
    while Instant::now() < deadline {
        match conn.read_packet(Duration::from_millis(50)) {
            Ok(Some(packet)) => packets.push(packet_json(&packet)),
            Ok(None) => {}
            Err(error) => return Err(error.to_string()),
        }
    }
    Ok(json!({ "sent": format!("{function:02x}"), "packets": packets }))
}

fn packet_json(packet: &Packet) -> Value {
    json!({
        "function": packet.function,
        "length": packet.data.len(),
        "data": hex_list(&packet.data),
    })
}

fn parse_hex_u8(text: &str) -> Result<u8, String> {
    let trimmed = text.trim().trim_start_matches("0x");
    u8::from_str_radix(trimmed, 16).map_err(|_| format!("invalid hex byte {text:?}"))
}

fn parse_hex_bytes(text: &str) -> Result<Vec<u8>, String> {
    let cleaned: String = text
        .chars()
        .filter(|c| !c.is_whitespace() && *c != ',')
        .collect();
    let cleaned = cleaned.trim_start_matches("0x");
    if !cleaned.len().is_multiple_of(2) {
        return Err("hex data needs an even number of digits".into());
    }
    (0..cleaned.len())
        .step_by(2)
        .map(|i| {
            u8::from_str_radix(&cleaned[i..i + 2], 16)
                .map_err(|_| format!("invalid hex data {text:?}"))
        })
        .collect()
}

fn hex_list(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn ascii(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes)
        .trim_end_matches('\0')
        .trim()
        .to_string()
}

// -------------------------------------------------------------------- record

fn record(out: &str, seconds: f32, device: Option<&str>) -> Result<Value, String> {
    crate::audio::record_wav(out, seconds, device)
}
