//! `.ameprobk` backup file format.
//!
//! The vendor app exports JSON with the 200 presets, the 20 IR slots (as
//! float samples), the 10 ADT slots (raw bytes) and the device setting
//! struct. Field names match the vendor format.

use serde::{Deserialize, Serialize};

pub const BACKUP_VERSION: u32 = 1;
/// Number of IR data frames (512 bytes each) stored per IR slot.
pub const IR_DATA_FRAMES: usize = 16;
/// Number of ADT data frames (512 bytes each) stored per ADT slot.
pub const ADT_DATA_FRAMES: usize = 20;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Backup {
    /// Missing in old backups; `0` then behaves like the vendor's `undefined`.
    #[serde(default)]
    pub version: u32,
    pub preset_list: Vec<Vec<u8>>,
    pub ir_list: Vec<IrSlot>,
    #[serde(default)]
    pub adt_list: Vec<AdtSlot>,
    pub config: Vec<u8>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct IrSlot {
    /// 1 when the slot is in use (vendor: name != "Empty").
    pub status: u8,
    /// 2048 float samples.
    pub buffer: Vec<f32>,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AdtSlot {
    pub status: u8,
    /// 10240 raw bytes.
    pub buffer: Vec<u8>,
    pub name: String,
}

impl Backup {
    pub fn to_json(&self) -> Result<Vec<u8>, serde_json::Error> {
        serde_json::to_vec(self)
    }

    pub fn from_json(data: &[u8]) -> Result<Self, serde_json::Error> {
        serde_json::from_slice(data)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_backup() -> Backup {
        Backup {
            version: BACKUP_VERSION,
            preset_list: vec![vec![0xAB; 852]],
            ir_list: vec![IrSlot {
                status: 1,
                buffer: vec![0.5, -0.25],
                name: "My IR".into(),
            }],
            adt_list: vec![AdtSlot {
                status: 0,
                buffer: vec![1, 2, 3],
                name: "Empty".into(),
            }],
            config: vec![7; 100],
        }
    }

    #[test]
    fn json_round_trip() {
        let backup = sample_backup();
        let json = backup.to_json().unwrap();
        assert_eq!(Backup::from_json(&json).unwrap(), backup);
    }

    #[test]
    fn uses_vendor_field_names() {
        let json = String::from_utf8(sample_backup().to_json().unwrap()).unwrap();
        for key in [
            "\"version\"",
            "\"presetList\"",
            "\"irList\"",
            "\"adtList\"",
            "\"config\"",
            "\"status\"",
            "\"buffer\"",
            "\"name\"",
        ] {
            assert!(json.contains(key), "missing {key} in {json}");
        }
    }

    #[test]
    fn accepts_old_backups_without_version_or_adt_list() {
        let json = br#"{"presetList":[],"irList":[],"config":[]}"#;
        let backup = Backup::from_json(json).unwrap();
        assert_eq!(backup.version, 0);
        assert!(backup.adt_list.is_empty());
    }
}
