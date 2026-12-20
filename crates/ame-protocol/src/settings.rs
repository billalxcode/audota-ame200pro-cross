//! Device setting struct (94 bytes), read with `CMD_GET_DEVICE_SETTING`.
//!
//! Field layout mirrors `parseSettingStruct` in the vendor app, including its
//! overlapping reads: `tuner_base_freq` is a `u16` at offset 89 (covering byte
//! 90), and `cab_sw` then reads byte 90 again. The vendor struct comments
//! disagree with the code here; we follow the code. See
//! `reverse-engineering/notes/04-device-settings.md`.

use crate::error::{Error, Result};

/// Size of the setting struct sent by the device.
pub const SETTING_SIZE: usize = 94;

#[derive(Debug, Clone, Default, PartialEq)]
pub struct DeviceSetting {
    pub current_preset_index: u8,
    /// 0 = Chinese, 1 = English.
    pub current_language: u8,
    pub global_bpm_status: u8,
    pub drum_speed_sync_status: u8,
    /// Normalized; the UI range is 40..260 BPM.
    pub global_bpm: f32,
    /// Drummer BPM, UI range 40..200.
    pub drummer_bpm: f32,
    pub drummer_drum_vol: f32,
    pub drummer_effect_vol: f32,
    pub drummer_on: f32,
    pub drummer_style: f32,
    pub looper_rec_time: f32,
    pub looper_recorded_time: f32,
    pub looper_playback_vol: f32,
    pub looper_record_vol: f32,
    pub looper_effect_vol: f32,
    /// USB audio levels; the UI shows them times 100.
    pub usb_audio_wet_l: f32,
    pub usb_audio_wet_r: f32,
    pub usb_audio_dry_l: f32,
    pub usb_audio_dry_r: f32,
    pub usb_audio_playback_l: f32,
    pub usb_audio_playback_r: f32,
    pub tuner_volume: u8,
    pub system_cab: u8,
    pub looper_set_status: u8,
    pub current_brightness: u8,
    pub exp_calibrate_heel: u16,
    pub exp_calibrate_toe: u16,
    pub exp_vol_pedal: u8,
    pub exp_vol_max: u8,
    pub exp_vol_min: u8,
    pub exp_wah_switch: u8,
    pub exp_data_factory_reset: u8,
    pub factory_reset: u8,
    pub tuner_base_freq: u16,
    /// Reads byte 90 again, overlapping `tuner_base_freq`'s high byte.
    pub cab_sw: u8,
    pub ctrl_fun_state: u8,
    pub ctrl_effect_state: u16,
}

impl DeviceSetting {
    /// Parses the setting struct from at least [`SETTING_SIZE`] bytes.
    pub fn parse(data: &[u8]) -> Result<Self> {
        if data.len() < SETTING_SIZE {
            return Err(Error::InvalidSettingLength(data.len()));
        }
        Ok(Self {
            current_preset_index: data[0],
            current_language: data[1],
            global_bpm_status: data[2],
            drum_speed_sync_status: data[3],
            global_bpm: read_f32(data, 4),
            drummer_bpm: read_f32(data, 8),
            drummer_drum_vol: read_f32(data, 12),
            drummer_effect_vol: read_f32(data, 16),
            drummer_on: read_f32(data, 20),
            drummer_style: read_f32(data, 24),
            looper_rec_time: read_f32(data, 28),
            looper_recorded_time: read_f32(data, 32),
            looper_playback_vol: read_f32(data, 36),
            looper_record_vol: read_f32(data, 40),
            looper_effect_vol: read_f32(data, 44),
            usb_audio_wet_l: read_f32(data, 48),
            usb_audio_wet_r: read_f32(data, 52),
            usb_audio_dry_l: read_f32(data, 56),
            usb_audio_dry_r: read_f32(data, 60),
            usb_audio_playback_l: read_f32(data, 64),
            usb_audio_playback_r: read_f32(data, 68),
            tuner_volume: data[72],
            system_cab: data[73],
            looper_set_status: data[74],
            current_brightness: data[75],
            exp_calibrate_heel: read_u16(data, 76),
            exp_calibrate_toe: read_u16(data, 78),
            exp_vol_pedal: data[80],
            exp_vol_max: data[81],
            exp_vol_min: data[82],
            exp_wah_switch: data[83],
            exp_data_factory_reset: data[84],
            factory_reset: data[88],
            // Overlapping reads, in the same order as the vendor code.
            tuner_base_freq: read_u16(data, 89),
            cab_sw: data[90],
            ctrl_fun_state: data[91],
            ctrl_effect_state: read_u16(data, 92),
        })
    }
}

fn read_u16(data: &[u8], offset: usize) -> u16 {
    u16::from_le_bytes([data[offset], data[offset + 1]])
}

fn read_f32(data: &[u8], offset: usize) -> f32 {
    f32::from_le_bytes(
        data[offset..offset + 4]
            .try_into()
            .expect("slice length checked by caller"),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_layout() {
        let mut data = [0u8; SETTING_SIZE];
        data[0] = 7; // current preset
        data[1] = 1; // english
        data[2] = 1; // global bpm status
        data[4..8].copy_from_slice(&0.5f32.to_le_bytes());
        data[72] = 9; // tuner volume
        data[76..78].copy_from_slice(&100u16.to_le_bytes()); // heel
        data[78..80].copy_from_slice(&200u16.to_le_bytes()); // toe
        data[89] = 0x34;
        data[90] = 0x12;
        data[91] = 2;
        data[92..94].copy_from_slice(&0x0ABCu16.to_le_bytes());

        let setting = DeviceSetting::parse(&data).unwrap();
        assert_eq!(setting.current_preset_index, 7);
        assert_eq!(setting.current_language, 1);
        assert_eq!(setting.global_bpm_status, 1);
        assert_eq!(setting.global_bpm, 0.5);
        assert_eq!(setting.tuner_volume, 9);
        assert_eq!(setting.exp_calibrate_heel, 100);
        assert_eq!(setting.exp_calibrate_toe, 200);
        // Byte 90 is read twice: as the high byte of tuner_base_freq and as
        // cab_sw.
        assert_eq!(setting.tuner_base_freq, 0x1234);
        assert_eq!(setting.cab_sw, 0x12);
        assert_eq!(setting.ctrl_fun_state, 2);
        assert_eq!(setting.ctrl_effect_state, 0x0ABC);
    }

    #[test]
    fn rejects_short_input() {
        assert_eq!(
            DeviceSetting::parse(&[0u8; 10]),
            Err(Error::InvalidSettingLength(10))
        );
    }
}
