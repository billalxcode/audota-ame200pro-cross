//! Read-only command-line probe for the AME 200 Pro.
//!
//! Usage:
//!
//! ```text
//! ame-probe info              firmware version string
//! ame-probe current           active preset
//! ame-probe preset <index>    preset by slot index (0..199)
//! ame-probe settings          device setting struct
//! ame-probe names [limit]     preset names (default: all 200)
//! ame-probe backup [path]     full backup (.ameprobk JSON)
//! ame-probe raw <fn> [hex]     send an arbitrary command and print events
//! ```
//!
//! Set `AME_PROBE_DEBUG=1` to log raw HID reports.

use std::error::Error;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use std::{fs, thread};

use ame_protocol::backup::{
    ADT_DATA_FRAMES, AdtSlot, BACKUP_VERSION, Backup, IR_DATA_FRAMES, IrSlot,
};
use ame_protocol::commands::{
    CMD_GET_CURRENT_PRESET, CMD_GET_DEVICE_SETTING, CMD_GET_DEVICE_VERSION_INFO,
    CMD_GET_IR_ADT_DATA, CMD_GET_PRESET_BY_INDEX, CMD_GET_PRESET_LIST_ENTRY, CMD_IMPORT_PRESET,
    CMD_RENDER_IS_READY, CMD_SAVE_PRESET, CMD_SET_EFFECT_PARAM, CMD_SET_PRESET_NAME,
    EVT_CURRENT_PRESET_DATA, EVT_DEVICE_SETTING, EVT_EFFECT_PARAM_CHANGE, EVT_IMPORT_PRESET_RESULT,
    EVT_IR_ADT_DATA, EVT_PRESET_BY_INDEX, EVT_PRESET_NAME, EVT_PRESET_SAVE, EVT_VERSION_INFO,
};
use ame_protocol::firmware::FirmwareFile;
use ame_protocol::ir::{
    ADT_SLOT_COUNT, IR_SLOT_COUNT, adt_data_from_container, ir_samples_to_wav, samples_to_bytes,
    wav_to_ir_samples,
};
use ame_protocol::packet::Packet;
use ame_protocol::preset::{
    MAX_PRESET_COUNT, PRESET_DATA_SIZE, PRESET_VERSION, Preset, name_to_bytes,
};
use ame_protocol::settings::DeviceSetting;
use ame_protocol::transport::Connection;

const TIMEOUT: Duration = Duration::from_secs(3);

fn main() {
    if let Err(err) = run() {
        eprintln!("error: {err}");
        std::process::exit(1);
    }
}

fn run() -> Result<(), Box<dyn Error>> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let command = args.first().map(String::as_str).unwrap_or("help");

    if command == "help" || command == "--help" || command == "-h" {
        print_usage();
        return Ok(());
    }

    if command == "firmware-info" {
        let path = args
            .get(1)
            .ok_or("usage: ame-probe firmware-info <file.mr>")?;
        let firmware = FirmwareFile::parse(&fs::read(path)?)?;
        print_firmware(&firmware);
        return Ok(());
    }

    if command == "firmware-flash" {
        return flash_firmware(&args);
    }

    if command == "bootloader-info" {
        let mut conn = Connection::open_bootloader()?;
        println!("bootloader connected");
        conn.send_bootloader(0x00, &[0])?;
        match conn.read_bootloader_packet(Duration::from_secs(3))? {
            Some(packet) => println!(
                "response: function=0x{:02x} data={}",
                packet.function,
                hex(&packet.data)
            ),
            None => return Err("no response from bootloader".into()),
        }
        return Ok(());
    }

    if command == "bootloader-finish" {
        let mut conn = Connection::open_bootloader()?;
        println!("bootloader connected, sending 0xff [0]...");
        conn.send_bootloader(0xFF, &[0])?;
        match conn.read_bootloader_packet(Duration::from_secs(5))? {
            Some(packet) => println!(
                "response: function=0x{:02x} data={}",
                packet.function,
                hex(&packet.data)
            ),
            None => println!("no response"),
        }
        return Ok(());
    }

    let mut conn = Connection::open()?;
    if std::env::var_os("AME_PROBE_DEBUG").is_some() {
        conn.set_debug(true);
    }
    // The vendor app tells the device its UI is ready after opening it.
    conn.send_function(CMD_RENDER_IS_READY, [0u8])?;
    std::thread::sleep(Duration::from_millis(200));

    match command {
        "info" => {
            let response =
                conn.request(CMD_GET_DEVICE_VERSION_INFO, [], EVT_VERSION_INFO, TIMEOUT)?;
            println!("firmware version: {}", ascii(&response.data));
        }
        "current" => {
            let response =
                conn.request(CMD_GET_CURRENT_PRESET, [], EVT_CURRENT_PRESET_DATA, TIMEOUT)?;
            print_preset(&Preset::parse(&response.data)?);
        }
        "preset" => {
            let index = parse_arg::<u8>(&args, 1, "preset <index>")?;
            let response = conn.request(
                CMD_GET_PRESET_BY_INDEX,
                [index],
                EVT_PRESET_BY_INDEX,
                TIMEOUT,
            )?;
            if response.data.len() < 4 + 852 {
                return Err(format!(
                    "unexpected preset response length {} (data: {})",
                    response.data.len(),
                    hex(&response.data)
                )
                .into());
            }
            print_preset(&Preset::parse(&response.data[4..])?);
        }
        "settings" => {
            let response = conn.request(CMD_GET_DEVICE_SETTING, [], EVT_DEVICE_SETTING, TIMEOUT)?;
            println!(
                "raw ({} bytes): {}",
                response.data.len(),
                hex(&response.data)
            );
            print_settings(&DeviceSetting::parse(&response.data)?);
        }
        "names" => {
            let limit = match args.get(1) {
                Some(value) => value.parse::<usize>()?,
                None => MAX_PRESET_COUNT,
            };
            for index in 0..limit.min(MAX_PRESET_COUNT) {
                match conn.request(
                    CMD_GET_PRESET_LIST_ENTRY,
                    [index as u8],
                    EVT_PRESET_NAME,
                    TIMEOUT,
                ) {
                    Ok(response) => {
                        println!("{index:3}: {}", ascii(&response.data[1..]));
                    }
                    Err(err) => {
                        eprintln!("{index:3}: <{err}>");
                        break;
                    }
                }
            }
        }
        "backup" => {
            let path = args.get(1).cloned().unwrap_or_else(default_backup_path);

            eprintln!("reading {MAX_PRESET_COUNT} presets...");
            let mut preset_list = Vec::with_capacity(MAX_PRESET_COUNT);
            for index in 0..MAX_PRESET_COUNT {
                preset_list.push(read_preset_bytes(&mut conn, index as u8)?);
                // The vendor app waits 100 ms between preset reads.
                settle_delay(100);
                if index % 20 == 19 {
                    eprintln!("  {}/{MAX_PRESET_COUNT}", index + 1);
                }
            }

            eprintln!("reading IR slots...");
            let mut ir_list = Vec::with_capacity(20);
            for index in 0..20u8 {
                let (name, data) = read_ir_adt(&mut conn, index, IR_DATA_FRAMES)?;
                ir_list.push(IrSlot {
                    status: u8::from(name != "Empty"),
                    buffer: bytes_to_f32(&data),
                    name,
                });
                eprintln!("  IR {}/20", index + 1);
            }

            eprintln!("reading ADT slots...");
            let mut adt_list = Vec::with_capacity(10);
            for index in 0..10u8 {
                let (name, data) = read_ir_adt(&mut conn, 20 + index, ADT_DATA_FRAMES)?;
                adt_list.push(AdtSlot {
                    status: u8::from(name != "Empty"),
                    buffer: data,
                    name,
                });
                eprintln!("  ADT {}/10", index + 1);
            }

            eprintln!("reading device settings...");
            let config = conn
                .request(CMD_GET_DEVICE_SETTING, [], EVT_DEVICE_SETTING, TIMEOUT)?
                .data;

            let backup = Backup {
                version: BACKUP_VERSION,
                preset_list,
                ir_list,
                adt_list,
                config,
            };
            let json = backup.to_json()?;
            fs::write(&path, &json)?;

            let ir_used = backup
                .ir_list
                .iter()
                .filter(|slot| slot.status == 1)
                .count();
            let adt_used = backup
                .adt_list
                .iter()
                .filter(|slot| slot.status == 1)
                .count();
            println!("backup written: {path} ({} bytes)", json.len());
            println!("  presets : {}", backup.preset_list.len());
            println!("  IR used : {ir_used}/20");
            println!("  ADT used: {adt_used}/10");
            println!("  config  : {} bytes", backup.config.len());
        }
        "dump" => {
            let index = parse_arg::<u8>(&args, 1, "dump <index> <file>")?;
            let path = args.get(2).ok_or("usage: ame-probe dump <index> <file>")?;
            let mut bytes = read_preset_bytes(&mut conn, index)?;
            bytes.extend_from_slice(&PRESET_VERSION.to_le_bytes());
            fs::write(path, bytes)?;
            println!("slot {index} dumped to {path}");
        }
        "write-preset" => {
            let index = parse_arg::<u8>(&args, 1, "write-preset <index> <file>")?;
            let path = args
                .get(2)
                .ok_or("usage: ame-probe write-preset <index> <file>")?;
            let buffer = fs::read(path)?;
            let (mut preset, version) = Preset::parse_file(&buffer)?;
            if version == 0 {
                preset.migrate_old();
            }
            let mut payload = vec![index, 0, 0, 0];
            payload.extend_from_slice(&preset.to_bytes());
            conn.request(
                CMD_IMPORT_PRESET,
                payload,
                EVT_IMPORT_PRESET_RESULT,
                Duration::from_secs(5),
            )?;
            let read_back = read_preset(&mut conn, index)?;
            print_preset(&read_back);
            if presets_match(&preset, &read_back) {
                println!("verify: OK - slot {index} matches the written preset");
            } else {
                println!("verify: MISMATCH - slot {index} differs from the written preset");
            }
        }
        "set-name" => {
            let index = parse_arg::<u8>(&args, 1, "set-name <index> <name>")?;
            let name = args[2..].join(" ");
            if name.is_empty() {
                return Err("usage: ame-probe set-name <index> <name>".into());
            }
            conn.send_function(CMD_SET_PRESET_NAME, name_payload(index, &name))?;
            thread::sleep(Duration::from_millis(300));
            println!(
                "slot {index} name now: {}",
                read_preset_name(&mut conn, index)?
            );
        }
        "param" => {
            let effect = parse_arg::<u8>(&args, 1, "param <effect> <param> <value>")?;
            let param = parse_arg::<u8>(&args, 2, "param <effect> <param> <value>")?;
            let value = parse_arg::<f32>(&args, 3, "param <effect> <param> <value>")?;
            let mut payload = vec![effect, param, 0, 0];
            payload.extend_from_slice(&value.to_le_bytes());
            conn.send_function(CMD_SET_EFFECT_PARAM, payload)?;
            match conn.next_event(Duration::from_secs(1))? {
                Some(packet) if packet.function == EVT_EFFECT_PARAM_CHANGE => print_packet(&packet),
                Some(packet) => {
                    print_packet(&packet);
                    println!("note: expected echo event {EVT_EFFECT_PARAM_CHANGE}");
                }
                None => println!("no echo event received"),
            }
            let preset = read_current_preset(&mut conn)?;
            let slot = &preset.effects[usize::from(effect)];
            println!(
                "effect[{effect}].param[{param}] now = {}",
                slot.params[usize::from(param)]
            );
        }
        "save" => {
            let index = parse_arg::<u8>(&args, 1, "save <index> <name>")?;
            let name = args[2..].join(" ");
            if name.is_empty() {
                return Err("usage: ame-probe save <index> <name>".into());
            }
            conn.send_function(CMD_SAVE_PRESET, name_payload(index, &name))?;
            match conn.next_event(Duration::from_secs(2))? {
                Some(packet) if packet.function == EVT_PRESET_SAVE => print_packet(&packet),
                Some(packet) => print_packet(&packet),
                None => println!("no save event received"),
            }
            let preset = read_preset(&mut conn, index)?;
            println!("slot {index} name now: {}", preset.name);
        }
        "ir-list" => {
            for index in 0..IR_SLOT_COUNT as u8 {
                let (status, name) = conn.slot_name(index)?;
                println!("IR  {index:2}: [{status}] {name}");
            }
            for offset in 0..ADT_SLOT_COUNT as u8 {
                let (status, name) = conn.slot_name(20 + offset)?;
                println!("ADT {offset:2}: [{status}] {name}");
            }
        }
        "ir-import" => {
            let position = parse_arg::<u8>(&args, 1, "ir-import <position> <file.wav>")?;
            let path = args
                .get(2)
                .ok_or("usage: ame-probe ir-import <position> <file.wav>")?;
            let samples = wav_to_ir_samples(&fs::read(path)?)?;
            let name = short_file_stem(path);
            conn.write_ir_slot(position, &name, &samples_to_bytes(&samples))?;
            println!("IR slot {position} written as {name:?}");
        }
        "adt-import" => {
            let position = parse_arg::<u8>(&args, 1, "adt-import <position> <file.gnr>")?;
            let path = args
                .get(2)
                .ok_or("usage: ame-probe adt-import <position> <file.gnr>")?;
            let data = adt_data_from_container(&fs::read(path)?)?;
            let name = short_file_stem(path);
            conn.write_adt_slot(position, &name, &data)?;
            println!("ADT slot {position} written as {name:?}");
        }
        "ir-export" => {
            let position = parse_arg::<u8>(&args, 1, "ir-export <position> <file.wav>")?;
            let path = args
                .get(2)
                .ok_or("usage: ame-probe ir-export <position> <file.wav>")?;
            let (name, data) = conn.read_ir_slot(position)?;
            let samples: Vec<f32> = data
                .as_chunks::<4>()
                .0
                .iter()
                .map(|chunk| f32::from_le_bytes(*chunk))
                .collect();
            fs::write(path, ir_samples_to_wav(&samples))?;
            println!("IR slot {position} ({name:?}) exported to {path}");
        }
        "ir-remove" => {
            let position = parse_arg::<u8>(&args, 1, "ir-remove <position>")?;
            conn.remove_ir(position)?;
            println!("IR slot {position} removal sent");
        }
        "adt-remove" => {
            let position = parse_arg::<u8>(&args, 1, "adt-remove <position>")?;
            conn.remove_adt(position)?;
            println!("ADT slot {position} removal sent");
        }
        "raw" => {
            let function = parse_hex_byte(&args, 1)?;
            let data = match args.get(2) {
                Some(value) => parse_hex(value)?,
                None => Vec::new(),
            };
            conn.send_function(function, data)?;
            println!("sent function 0x{function:02x}, listening for 3s...");
            let deadline = std::time::Instant::now() + Duration::from_secs(3);
            while let Some(remaining) = deadline.checked_duration_since(std::time::Instant::now()) {
                match conn.next_event(remaining)? {
                    Some(packet) => print_packet(&packet),
                    None => break,
                }
            }
        }
        other => {
            eprintln!("unknown command: {other}");
            print_usage();
            std::process::exit(2);
        }
    }

    Ok(())
}

fn print_usage() {
    println!(
        r#"usage: ame-probe <command>

read-only:
  info                firmware version string
  current             active preset
  preset <index>      preset by slot index (0..199)
  settings            device setting struct
  names [limit]       preset names (default: all 200)
  backup [path]       full backup (.ameprobk JSON)
  dump <index> <file> save a preset slot to a .ame200pro file
  raw <fn> [hex]      send an arbitrary command and print events

writes to the device:
  write-preset <index> <file>    write a .ame200pro file into a slot
  set-name <index> <name>        rename a preset slot
  param <effect> <param> <value> change a param of the active preset
  save <index> <name>           save the active preset into a slot

IR / ADT:
  ir-list                       names and status of all IR and ADT slots
  ir-import <pos> <file.wav>     import a WAV into an IR slot
  ir-export <pos> <file.wav>     export an IR slot to a WAV file
  ir-remove <pos>               clear an IR slot
  adt-import <pos> <file.gnr>    import an ADT/GNR into an ADT slot
  adt-remove <pos>              clear an ADT slot

firmware:
  firmware-info <file.mr>       parse and print a firmware file
  bootloader-info               read the version from the HID bootloader
  firmware-flash <file.mr> --yes flash via the HID bootloader (risky!)

env: AME_PROBE_DEBUG=1 logs raw HID reports; AME_PROBE_FAST=1 disables
vendor-like pacing during bulk reads"#
    );
}

fn parse_arg<T: std::str::FromStr>(
    args: &[String],
    index: usize,
    usage: &str,
) -> Result<T, Box<dyn Error>>
where
    T::Err: Error + 'static,
{
    args.get(index)
        .ok_or_else(|| format!("missing argument, usage: ame-probe {usage}").into())
        .and_then(|value| Ok(value.parse::<T>()?))
}

fn parse_hex_byte(args: &[String], index: usize) -> Result<u8, Box<dyn Error>> {
    let value = args
        .get(index)
        .ok_or("missing function byte, usage: ame-probe raw <fn> [hex]")?;
    let trimmed = value.trim_start_matches("0x");
    Ok(u8::from_str_radix(trimmed, 16)?)
}

fn parse_hex(value: &str) -> Result<Vec<u8>, Box<dyn Error>> {
    let digits: Vec<u8> = value.bytes().filter(|b| b.is_ascii_hexdigit()).collect();
    if !digits.len().is_multiple_of(2) {
        return Err("hex data must have an even number of digits".into());
    }
    Ok(digits
        .chunks(2)
        .map(|pair| {
            let text = std::str::from_utf8(pair).expect("hex digits are ASCII");
            u8::from_str_radix(text, 16).expect("validated hex digits")
        })
        .collect())
}

fn print_preset(preset: &Preset) {
    println!("name    : {}", preset.name);
    println!("bpm     : {:.1} (raw {:.4})", preset.bpm(), preset.bpm_raw);
    println!("effects : {}", preset.effect_num);
    for (index, effect) in preset.active_effects().iter().enumerate() {
        let params: Vec<String> = effect
            .params
            .iter()
            .take(usize::from(effect.param_num).min(effect.params.len()))
            .map(|value| format!("{value:.4}"))
            .collect();
        println!(
            "  [{index:2}] fx={:5} (0x{:04x}) status={} sub={} params={} [{}]",
            effect.effect_index,
            effect.effect_index,
            effect.status,
            effect.sub_status,
            effect.param_num,
            params.join(", ")
        );
    }
}

fn print_settings(setting: &DeviceSetting) {
    println!("current preset index : {}", setting.current_preset_index);
    println!("language             : {}", setting.current_language);
    println!("global bpm status    : {}", setting.global_bpm_status);
    println!(
        "global bpm           : {:.4} (raw), {:.1} bpm",
        setting.global_bpm,
        setting.global_bpm * 220.0 + 40.0
    );
    println!("drummer bpm          : {:.4}", setting.drummer_bpm);
    println!(
        "drummer on/style     : {:.4} / {:.4}",
        setting.drummer_on, setting.drummer_style
    );
    println!(
        "looper rec/recorded  : {:.4} / {:.4}",
        setting.looper_rec_time, setting.looper_recorded_time
    );
    println!(
        "usb wet L/R          : {:.4} / {:.4}",
        setting.usb_audio_wet_l, setting.usb_audio_wet_r
    );
    println!(
        "usb dry L/R          : {:.4} / {:.4}",
        setting.usb_audio_dry_l, setting.usb_audio_dry_r
    );
    println!(
        "usb playback L/R     : {:.4} / {:.4}",
        setting.usb_audio_playback_l, setting.usb_audio_playback_r
    );
    println!("tuner volume         : {}", setting.tuner_volume);
    println!("system cab           : {}", setting.system_cab);
    println!("brightness           : {}", setting.current_brightness);
    println!(
        "exp heel/toe         : {} / {}",
        setting.exp_calibrate_heel, setting.exp_calibrate_toe
    );
    println!("factory reset        : {}", setting.factory_reset);
    println!("tuner base freq      : {}", setting.tuner_base_freq);
    println!("cab sw               : {}", setting.cab_sw);
    println!(
        "ctrl fun/effect      : {} / 0x{:04x}",
        setting.ctrl_fun_state, setting.ctrl_effect_state
    );
}

fn print_packet(packet: &Packet) {
    println!(
        "event {:3} (0x{:02x}): {}",
        packet.function,
        packet.function,
        hex(&packet.data)
    );
}

fn read_preset_bytes(conn: &mut Connection, index: u8) -> Result<Vec<u8>, Box<dyn Error>> {
    let response = conn.request(
        CMD_GET_PRESET_BY_INDEX,
        [index],
        EVT_PRESET_BY_INDEX,
        TIMEOUT,
    )?;
    if response.data.len() < 4 + PRESET_DATA_SIZE {
        return Err(format!(
            "preset {index}: unexpected response length {}",
            response.data.len()
        )
        .into());
    }
    Ok(response.data[4..4 + PRESET_DATA_SIZE].to_vec())
}

fn read_ir_adt(
    conn: &mut Connection,
    index: u8,
    frames: usize,
) -> Result<(String, Vec<u8>), Box<dyn Error>> {
    let start = if frames == IR_DATA_FRAMES { 0u8 } else { 18 };
    let mut name = String::new();
    let mut data = Vec::with_capacity(frames * 512);
    for offset in 0..=frames {
        let frame = start + offset as u8;
        let response = conn.request(
            CMD_GET_IR_ADT_DATA,
            [index, frame],
            EVT_IR_ADT_DATA,
            TIMEOUT,
        )?;
        // The vendor app waits 200 ms between IR/ADT frames.
        settle_delay(200);
        if offset == 0 {
            name = ascii(&response.data[1..]);
        } else {
            data.extend_from_slice(&response.data);
        }
    }
    if data.len() != frames * 512 {
        return Err(format!(
            "slot {index}: expected {} data bytes, got {}",
            frames * 512,
            data.len()
        )
        .into());
    }
    Ok((name, data))
}

fn read_preset(conn: &mut Connection, index: u8) -> Result<Preset, Box<dyn Error>> {
    Ok(Preset::parse(&read_preset_bytes(conn, index)?)?)
}

fn read_current_preset(conn: &mut Connection) -> Result<Preset, Box<dyn Error>> {
    let response = conn.request(CMD_GET_CURRENT_PRESET, [], EVT_CURRENT_PRESET_DATA, TIMEOUT)?;
    Ok(Preset::parse(&response.data)?)
}

fn read_preset_name(conn: &mut Connection, index: u8) -> Result<String, Box<dyn Error>> {
    let response = conn.request(CMD_GET_PRESET_LIST_ENTRY, [index], EVT_PRESET_NAME, TIMEOUT)?;
    Ok(ascii(&response.data[1..]))
}

fn name_payload(index: u8, name: &str) -> Vec<u8> {
    let mut payload = vec![index];
    payload.extend_from_slice(&name_to_bytes(name));
    payload
}

fn presets_match(expected: &Preset, actual: &Preset) -> bool {
    expected.name == actual.name
        && expected.effect_num == actual.effect_num
        && (expected.bpm_raw - actual.bpm_raw).abs() < 1e-6
        && expected
            .effects
            .iter()
            .zip(&actual.effects)
            .all(|(left, right)| {
                left.effect_index == right.effect_index
                    && left.param_num == right.param_num
                    && left.status == right.status
                    && left
                        .params
                        .iter()
                        .zip(&right.params)
                        .all(|(a, b)| (a - b).abs() < 1e-6)
            })
}

/// Vendor-like pacing for bulk reads; `AME_PROBE_FAST=1` disables it.
fn settle_delay(millis: u64) {
    if std::env::var_os("AME_PROBE_FAST").is_none() {
        thread::sleep(Duration::from_millis(millis));
    }
}

fn print_firmware(firmware: &FirmwareFile) {
    println!("tag        : {}", firmware.tag);
    println!("product    : {}", firmware.product);
    println!("send/rec   : {}/{}", firmware.send_cmd, firmware.rec_cmd);
    println!("timeout    : {} ms", firmware.timeout_ms);
    println!("version    : {}", firmware.version);
    println!("update addr: {}", hex(&firmware.update_addr));
    println!("blocks     : {}", firmware.blocks.len());
    for (index, block) in firmware.blocks.iter().enumerate() {
        let page_size = block.page_size();
        println!(
            "  [{index}] {} start=0x{:08x} stop=0x{:08x} size={} send=0x{:02x} rec=0x{:02x} page={} rom={} page_size={} pages={}",
            block.bar_tag,
            block.start_addr,
            block.stop_addr,
            block.block_size,
            block.send_cmd,
            block.rec_cmd,
            block.start_page,
            block.rom_id,
            page_size,
            block.data.len().div_ceil(page_size)
        );
    }
    println!("total data : {} bytes", firmware.total_data_size());
}

/// Flashes a firmware file over the HID bootloader.
///
/// Requires the device to be in bootloader mode (`0483:570f`). This is
/// intentionally CLI-only and guarded by `--yes`.
fn flash_firmware(args: &[String]) -> Result<(), Box<dyn Error>> {
    let path = args
        .get(1)
        .ok_or("usage: ame-probe firmware-flash <file.mr> --yes")?;
    if !args.iter().any(|arg| arg == "--yes") {
        return Err("refusing to flash without --yes: a failed update can brick the device".into());
    }
    let firmware = FirmwareFile::parse(&fs::read(path)?)?;
    print_firmware(&firmware);

    let mut conn = Connection::open_bootloader()?;
    println!("bootloader connected, requesting version...");
    conn.send_bootloader(0x00, &[0])?;
    match conn.read_bootloader_packet(Duration::from_secs(3))? {
        Some(packet) => println!(
            "bootloader version response: function={} data={}",
            packet.function,
            hex(&packet.data)
        ),
        None => return Err("bootloader did not answer the version request".into()),
    }

    println!("erasing...");
    conn.send_bootloader(firmware.send_cmd, &firmware.erase_data())?;
    let response = conn
        .read_bootloader_packet(Duration::from_secs(10))?
        .ok_or("no erase response")?;
    if response.function != firmware.rec_cmd || response.data.first() != Some(&1) {
        return Err(format!(
            "erase failed: function={} data={}",
            response.function,
            hex(&response.data)
        )
        .into());
    }

    let total = firmware.total_data_size();
    let mut written = 0usize;
    for (block_index, block) in firmware.blocks.iter().enumerate() {
        let page_size = block.page_size();
        let pages = block.data.len().div_ceil(page_size);
        for (page, chunk) in block.data.chunks(page_size).enumerate() {
            conn.send_bootloader(block.send_cmd, &block.write_data(page as u32, chunk))?;
            let response = conn
                .read_bootloader_packet(Duration::from_secs(3))?
                .ok_or("no write response")?;
            if response.function != block.rec_cmd || response.data.first() != Some(&1) {
                return Err(format!(
                    "write failed at block {block_index} page {page}: function={} data={}",
                    response.function,
                    hex(&response.data)
                )
                .into());
            }
            written += chunk.len();
            if page % 64 == 0 || written == total {
                eprintln!(
                    "  block {block_index}: {}/{} pages ({written}/{total} bytes)",
                    page + 1,
                    pages
                );
            }
        }
    }

    conn.send_bootloader(0xFF, &[0])?;
    println!("firmware update finished: {written} bytes written");
    Ok(())
}

fn bytes_to_f32(data: &[u8]) -> Vec<f32> {
    data.as_chunks::<4>()
        .0
        .iter()
        .map(|chunk| f32::from_le_bytes(*chunk))
        .collect()
}

fn default_backup_path() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0);
    format!("AME200-PRO-BACKUP-{secs}.ameprobk")
}

fn short_file_stem(path: &str) -> String {
    std::path::Path::new(path)
        .file_stem()
        .map(|stem| stem.to_string_lossy().chars().take(28).collect())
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

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}
