//! Preset and effect-slot data model.
//!
//! A preset is 852 bytes: a 28-byte name, a normalized BPM float, the effect
//! count and twelve 68-byte effect slots. See
//! `reverse-engineering/notes/03-preset-data-model.md`.

use crate::{Error, Result};

pub const PRESET_DATA_SIZE: usize = 852;
pub const PRESET_VERSION: u32 = 1;
pub const MAX_EFFECTS: usize = 12;
pub const EFFECT_SIZE: usize = 68;
pub const EFFECT_OFFSET: usize = 36;
/// Offset of `params[0]` relative to the start of an effect slot.
pub const EFFECT_PARAM0_OFFSET: usize = 8;
pub const EFFECT_PARAM_COUNT: usize = 15;
pub const NAME_SIZE: usize = 28;

pub const BPM_MIN: f32 = 40.0;
pub const BPM_MAX: f32 = 260.0;

pub const FX_INDEX_AMP_CAB: u16 = 1500;
pub const FX_INDEX_AMP: u16 = 1501;
pub const FX_INDEX_CAB: u16 = 1502;

/// Amp index space of old preset files: 99 amps, normalized by 98.
pub const OLD_AMP_DENOM: f32 = 98.0;
/// Current amp index space: 99 amps + 10 ADT slots, normalized by 108.
pub const NEW_AMP_DENOM: f32 = 108.0;

pub const AMP_COUNT: usize = 99;
pub const ADT_SLOT_COUNT: usize = 10;
pub const CAB_COUNT: usize = 56;
pub const IR_SLOT_COUNT: usize = 20;
pub const MIC_COUNT: usize = 11;
pub const MAX_PRESET_COUNT: usize = 200;

/// One 68-byte effect slot.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct EffectSlot {
    /// Effect type, see the catalogs (`FxIndex`).
    pub effect_index: u16,
    /// Number of effective parameters.
    pub param_num: u8,
    /// 1 = enabled.
    pub status: u8,
    pub sub_status: u8,
    /// Normalized parameter values, `0.0..=1.0`.
    pub params: [f32; EFFECT_PARAM_COUNT],
}

impl Default for EffectSlot {
    fn default() -> Self {
        Self {
            effect_index: 0,
            param_num: 0,
            status: 0,
            sub_status: 0,
            params: [0.0; EFFECT_PARAM_COUNT],
        }
    }
}

impl EffectSlot {
    /// Parses one slot from at least [`EFFECT_SIZE`] bytes.
    ///
    /// # Panics
    ///
    /// Panics if `bytes` is shorter than [`EFFECT_SIZE`].
    pub fn parse(bytes: &[u8]) -> Self {
        assert!(bytes.len() >= EFFECT_SIZE, "effect slot needs 68 bytes");
        let mut params = [0.0f32; EFFECT_PARAM_COUNT];
        for (i, param) in params.iter_mut().enumerate() {
            *param = read_f32(bytes, EFFECT_PARAM0_OFFSET + i * 4);
        }
        Self {
            effect_index: u16::from_le_bytes([bytes[0], bytes[1]]),
            param_num: bytes[2],
            status: bytes[3],
            sub_status: bytes[4],
            params,
        }
    }

    /// Serializes the slot into at least [`EFFECT_SIZE`] bytes, zeroing the
    /// three unused bytes after `sub_status`.
    ///
    /// # Panics
    ///
    /// Panics if `out` is shorter than [`EFFECT_SIZE`].
    pub fn write_to(&self, out: &mut [u8]) {
        assert!(out.len() >= EFFECT_SIZE, "effect slot needs 68 bytes");
        out[0..2].copy_from_slice(&self.effect_index.to_le_bytes());
        out[2] = self.param_num;
        out[3] = self.status;
        out[4] = self.sub_status;
        out[5..EFFECT_PARAM0_OFFSET].fill(0);
        for (i, &param) in self.params.iter().enumerate() {
            write_f32(out, EFFECT_PARAM0_OFFSET + i * 4, param);
        }
    }

    /// True when the slot carries no data at all.
    pub fn is_empty(&self) -> bool {
        self.effect_index == 0
            && self.param_num == 0
            && self.status == 0
            && self.sub_status == 0
            && self.params.iter().all(|&p| p == 0.0)
    }
}

/// A full 852-byte preset.
#[derive(Debug, Clone, PartialEq)]
pub struct Preset {
    pub name: String,
    /// Raw normalized BPM stored on the wire: `(bpm - 40) / 220`.
    pub bpm_raw: f32,
    pub effect_num: u8,
    /// Always twelve slots; entries at or beyond `effect_num` are unused.
    pub effects: [EffectSlot; MAX_EFFECTS],
}

impl Default for Preset {
    fn default() -> Self {
        Self {
            name: String::new(),
            bpm_raw: 0.0,
            effect_num: 0,
            effects: [EffectSlot::default(); MAX_EFFECTS],
        }
    }
}

impl Preset {
    /// Parses an 852-byte preset.
    pub fn parse(data: &[u8]) -> Result<Self> {
        if data.len() != PRESET_DATA_SIZE {
            return Err(Error::InvalidPresetLength(data.len()));
        }
        let mut effects = [EffectSlot::default(); MAX_EFFECTS];
        for (i, slot) in effects.iter_mut().enumerate() {
            let offset = EFFECT_OFFSET + i * EFFECT_SIZE;
            *slot = EffectSlot::parse(&data[offset..offset + EFFECT_SIZE]);
        }
        Ok(Self {
            name: name_from_bytes(&data[..NAME_SIZE]),
            bpm_raw: read_f32(data, NAME_SIZE),
            effect_num: data[32],
            effects,
        })
    }

    /// Serializes to the 852-byte device representation.
    pub fn to_bytes(&self) -> [u8; PRESET_DATA_SIZE] {
        let mut out = [0u8; PRESET_DATA_SIZE];
        write_name(&mut out[..NAME_SIZE], &self.name);
        write_f32(&mut out, NAME_SIZE, self.bpm_raw);
        out[32] = self.effect_num;
        for (i, slot) in self.effects.iter().enumerate() {
            let offset = EFFECT_OFFSET + i * EFFECT_SIZE;
            slot.write_to(&mut out[offset..offset + EFFECT_SIZE]);
        }
        out
    }

    /// The slots below `effect_num` (at most twelve).
    pub fn active_effects(&self) -> &[EffectSlot] {
        &self.effects[..usize::from(self.effect_num).min(MAX_EFFECTS)]
    }

    /// BPM in the 40..260 range.
    pub fn bpm(&self) -> f32 {
        bpm_from_raw(self.bpm_raw)
    }

    pub fn set_bpm(&mut self, bpm: f32) {
        self.bpm_raw = raw_from_bpm(bpm);
    }

    /// Parses a `.ame200pro` buffer (852 bytes = version 0, or 856 bytes with
    /// a trailing little-endian version).
    pub fn parse_file(buffer: &[u8]) -> Result<(Self, u32)> {
        match buffer.len() {
            PRESET_DATA_SIZE => Ok((Self::parse(buffer)?, 0)),
            len if len == PRESET_DATA_SIZE + 4 => {
                let version = u32::from_le_bytes(
                    buffer[PRESET_DATA_SIZE..]
                        .try_into()
                        .expect("length checked above"),
                );
                Ok((Self::parse(&buffer[..PRESET_DATA_SIZE])?, version))
            }
            other => Err(Error::InvalidPresetLength(other)),
        }
    }

    /// Serializes as a versioned `.ame200pro` file (852 bytes + version).
    pub fn file_bytes(&self) -> Vec<u8> {
        let mut out = self.to_bytes().to_vec();
        out.extend_from_slice(&PRESET_VERSION.to_le_bytes());
        out
    }

    /// Loads a `.ame200pro` buffer, migrating version-0 data like the vendor
    /// app does. Returns the file version.
    pub fn load_file(&mut self, buffer: &[u8]) -> Result<u32> {
        let (preset, version) = Self::parse_file(buffer)?;
        *self = preset;
        if version == 0 {
            self.migrate_old();
        }
        Ok(version)
    }

    /// Migrates an old preset: amp indices were normalized by 98, now by 108
    /// (ten ADT slots were added). Only the amp parameter of AMP and AMP_CAB
    /// effects changes.
    pub fn migrate_old(&mut self) {
        let count = usize::from(self.effect_num).min(MAX_EFFECTS);
        for slot in &mut self.effects[..count] {
            if slot.effect_index != FX_INDEX_AMP_CAB && slot.effect_index != FX_INDEX_AMP {
                continue;
            }
            let old_index = (slot.params[0] * OLD_AMP_DENOM).round();
            slot.params[0] = old_index / NEW_AMP_DENOM;
        }
    }
}

/// Converts the normalized wire value back to BPM.
pub fn bpm_from_raw(raw: f32) -> f32 {
    raw * (BPM_MAX - BPM_MIN) + BPM_MIN
}

/// Normalizes a BPM value for the wire (clamped to the supported range).
pub fn raw_from_bpm(bpm: f32) -> f32 {
    ((bpm - BPM_MIN) / (BPM_MAX - BPM_MIN)).clamp(0.0, 1.0)
}

/// Normalized parameter value for an amp index (99 amps + 10 ADT slots).
pub fn amp_param_from_index(index: u16) -> f32 {
    f32::from(index) / NEW_AMP_DENOM
}

/// Amp index encoded in a normalized parameter value.
pub fn amp_index_from_param(param: f32) -> u16 {
    (param * NEW_AMP_DENOM).round() as u16
}

/// Normalized parameter value for a cabinet index (56 cabs + 20 IR slots).
pub fn cab_param_from_index(index: u16) -> f32 {
    f32::from(index) / (CAB_COUNT + IR_SLOT_COUNT - 1) as f32
}

/// Normalized parameter value for a mic index (11 mics).
pub fn mic_param_from_index(index: u16) -> f32 {
    f32::from(index) / (MIC_COUNT - 1) as f32
}

/// Reads a NUL-terminated ASCII name.
pub fn name_from_bytes(bytes: &[u8]) -> String {
    let end = bytes.iter().position(|&b| b == 0).unwrap_or(bytes.len());
    bytes[..end]
        .iter()
        .map(|&b| if b.is_ascii() { b as char } else { ' ' })
        .collect()
}

/// Writes an ASCII name, NUL-padded and truncated to the buffer length.
fn write_name(out: &mut [u8], name: &str) {
    out.fill(0);
    for (dst, src) in out.iter_mut().zip(name.bytes()) {
        *dst = if src.is_ascii() { src } else { b' ' };
    }
}

/// Encodes a preset/IR name for the wire: ASCII, NUL padded, 28 bytes.
pub fn name_to_bytes(name: &str) -> [u8; NAME_SIZE] {
    let mut out = [0u8; NAME_SIZE];
    write_name(&mut out, name);
    out
}

fn read_f32(bytes: &[u8], offset: usize) -> f32 {
    f32::from_le_bytes(
        bytes[offset..offset + 4]
            .try_into()
            .expect("slice length checked by caller"),
    )
}

fn write_f32(bytes: &mut [u8], offset: usize, value: f32) {
    bytes[offset..offset + 4].copy_from_slice(&value.to_le_bytes());
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_preset() -> Preset {
        let mut preset = Preset {
            name: "My Preset".into(),
            effect_num: 2,
            ..Preset::default()
        };
        preset.set_bpm(120.0);
        let mut params = [0.0; EFFECT_PARAM_COUNT];
        params[0] = 0.25;
        params[1] = 1.0;
        preset.effects[0] = EffectSlot {
            effect_index: 1103,
            param_num: 4,
            status: 1,
            sub_status: 0,
            params,
        };
        preset.effects[1] = EffectSlot {
            effect_index: FX_INDEX_AMP_CAB,
            param_num: 15,
            status: 1,
            ..EffectSlot::default()
        };
        preset
    }

    #[test]
    fn preset_round_trip() {
        let preset = sample_preset();
        let bytes = preset.to_bytes();
        assert_eq!(bytes.len(), PRESET_DATA_SIZE);
        assert_eq!(Preset::parse(&bytes).unwrap(), preset);
    }

    #[test]
    fn rejects_wrong_length() {
        assert_eq!(
            Preset::parse(&[0u8; 100]),
            Err(Error::InvalidPresetLength(100))
        );
    }

    #[test]
    fn file_versions() {
        let preset = sample_preset();
        let raw = preset.to_bytes();

        let (parsed, version) = Preset::parse_file(&raw).unwrap();
        assert_eq!((parsed, version), (preset.clone(), 0));

        let mut versioned = raw.to_vec();
        versioned.extend_from_slice(&7u32.to_le_bytes());
        let (parsed, version) = Preset::parse_file(&versioned).unwrap();
        assert_eq!((parsed, version), (preset, 7));

        assert!(Preset::parse_file(&raw[..100]).is_err());
    }

    #[test]
    fn file_round_trip_is_versioned() {
        let preset = sample_preset();
        let bytes = preset.file_bytes();
        assert_eq!(bytes.len(), PRESET_DATA_SIZE + 4);
        assert_eq!(
            u32::from_le_bytes(bytes[PRESET_DATA_SIZE..].try_into().unwrap()),
            PRESET_VERSION
        );
        let (parsed, version) = Preset::parse_file(&bytes).unwrap();
        assert_eq!((parsed, version), (preset, PRESET_VERSION));
    }

    #[test]
    fn bpm_normalization() {
        assert_eq!(raw_from_bpm(40.0), 0.0);
        assert_eq!(raw_from_bpm(260.0), 1.0);
        assert_eq!(raw_from_bpm(300.0), 1.0);
        assert_eq!(raw_from_bpm(20.0), 0.0);
        assert!((bpm_from_raw(raw_from_bpm(150.0)) - 150.0).abs() < 1e-3);
    }

    #[test]
    fn migrates_old_amp_normalization() {
        let mut preset = Preset {
            effect_num: 3,
            ..Preset::default()
        };
        let mut params = [0.0; EFFECT_PARAM_COUNT];
        params[0] = 49.0 / OLD_AMP_DENOM; // index 49 in the old space
        preset.effects[0] = EffectSlot {
            effect_index: FX_INDEX_AMP_CAB,
            params,
            ..EffectSlot::default()
        };
        preset.effects[1] = EffectSlot {
            effect_index: FX_INDEX_CAB,
            params,
            ..EffectSlot::default()
        };
        // Beyond effect_num, must stay untouched.
        preset.effects[3] = EffectSlot {
            effect_index: FX_INDEX_AMP,
            params,
            ..EffectSlot::default()
        };

        preset.migrate_old();

        assert!((preset.effects[0].params[0] - 49.0 / NEW_AMP_DENOM).abs() < f32::EPSILON);
        assert_eq!(preset.effects[1].params[0], 49.0 / OLD_AMP_DENOM);
        assert_eq!(preset.effects[3].params[0], 49.0 / OLD_AMP_DENOM);
    }

    #[test]
    fn load_file_migrates_version_zero() {
        let mut preset = Preset {
            effect_num: 1,
            ..Preset::default()
        };
        preset.effects[0] = EffectSlot {
            effect_index: FX_INDEX_AMP,
            params: {
                let mut p = [0.0; EFFECT_PARAM_COUNT];
                p[0] = 1.0;
                p
            },
            ..EffectSlot::default()
        };
        let version = preset.load_file(&preset.to_bytes()).unwrap();
        assert_eq!(version, 0);
        assert_eq!(preset.effects[0].params[0], 98.0 / NEW_AMP_DENOM);
    }

    #[test]
    fn names_are_truncated_and_sanitized() {
        let mut buf = [0u8; NAME_SIZE];
        write_name(&mut buf, &"A".repeat(40));
        assert_eq!(buf, [b'A'; NAME_SIZE]);
        assert_eq!(name_from_bytes(&buf), "A".repeat(NAME_SIZE));

        let mut buf = [0u8; NAME_SIZE];
        write_name(&mut buf, "héllo");
        assert_eq!(name_from_bytes(&buf), "h  llo");

        let encoded = name_to_bytes("hello");
        assert_eq!(name_from_bytes(&encoded), "hello");
    }

    #[test]
    fn amp_and_cab_param_conversions() {
        assert_eq!(amp_param_from_index(54), 0.5);
        assert_eq!(amp_index_from_param(0.5), 54);
        assert_eq!(cab_param_from_index(75), 1.0);
        assert_eq!(mic_param_from_index(10), 1.0);
    }
}
