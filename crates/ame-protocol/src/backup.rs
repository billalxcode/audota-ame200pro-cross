//! `.ameprobk` backup file format.
//!
//! The vendor app exports JSON with the 200 presets, the 20 IR slots (as
//! float samples), the 10 ADT slots (raw bytes) and the device setting
//! struct. Field names match the vendor format.

use std::thread;
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::commands::{
    CMD_GET_DEVICE_SETTING, CMD_GET_PRESET_BY_INDEX, CMD_IMPORT_PRESET, CMD_IMPORT_SYSTEM_SETTING,
    CMD_LOCK_DEVICE, CMD_RESET_AFTER_SETTING, EVT_DEVICE_SETTING, EVT_IMPORT_PRESET_RESULT,
    EVT_IMPORT_SETTING_RESULT, EVT_PRESET_BY_INDEX,
};
use crate::error::{Error, Result};
use crate::ir::{ADT_SLOT_COUNT, IR_SLOT_COUNT, samples_to_bytes};
use crate::preset::{MAX_PRESET_COUNT, PRESET_DATA_SIZE, Preset};
use crate::transport::{Connection, DEFAULT_TIMEOUT};

pub const BACKUP_VERSION: u32 = 1;
/// Pause between preset reads while exporting, as in the vendor app.
pub const BACKUP_PRESET_PACING: Duration = Duration::from_millis(100);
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
    pub fn to_json(&self) -> std::result::Result<Vec<u8>, serde_json::Error> {
        serde_json::to_vec(self)
    }

    pub fn from_json(data: &[u8]) -> std::result::Result<Self, serde_json::Error> {
        serde_json::from_slice(data)
    }
}

/// Progress report for a backup export/restore run.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BackupProgress {
    pub stage: &'static str,
    pub done: usize,
    pub total: usize,
}

/// Preset bytes as written to the device during a restore: old (version 0)
/// backups are migrated like the vendor app migrates them.
fn processed_preset_bytes(entry: &[u8], version: u32) -> Result<Vec<u8>> {
    if entry.len() != PRESET_DATA_SIZE {
        return Err(Error::InvalidPresetLength(entry.len()));
    }
    if version == 0 {
        let mut preset = Preset::parse(entry)?;
        preset.migrate_old();
        Ok(preset.to_bytes().to_vec())
    } else {
        Ok(entry.to_vec())
    }
}

fn bytes_to_samples(data: &[u8]) -> Vec<f32> {
    data.as_chunks::<4>()
        .0
        .iter()
        .map(|chunk| f32::from_le_bytes(*chunk))
        .collect()
}

/// Runs `operation` until it succeeds, retrying timeouts (the device
/// occasionally drops a response during bulk transfers; the vendor app
/// has no timeout and simply keeps waiting). Other errors are final.
fn retry<T>(mut operation: impl FnMut() -> Result<T>) -> Result<T> {
    const MAX_ATTEMPTS: u32 = 3;
    let mut attempt = 0;
    loop {
        attempt += 1;
        match operation() {
            Ok(value) => return Ok(value),
            Err(err @ Error::Timeout(_)) if attempt < MAX_ATTEMPTS => {
                let _ = err;
                thread::sleep(Duration::from_millis(300));
            }
            Err(err) => return Err(err),
        }
    }
}

impl Connection {
    /// Locks the device against on-device changes during a backup
    /// (vendor command `0x43` with payload `0`).
    pub fn lock_device(&mut self) -> Result<()> {
        self.send_function(CMD_LOCK_DEVICE, [0u8])
    }

    /// Unlocks the device after a backup (payload `1`).
    pub fn unlock_device(&mut self) -> Result<()> {
        self.send_function(CMD_LOCK_DEVICE, [1u8])
    }

    /// Reads the raw 852-byte preset stored in slot `index`.
    pub fn read_preset_bytes(&mut self, index: u8) -> Result<Vec<u8>> {
        let response = self.request(
            CMD_GET_PRESET_BY_INDEX,
            [index],
            EVT_PRESET_BY_INDEX,
            DEFAULT_TIMEOUT,
        )?;
        if response.data.len() < 4 + PRESET_DATA_SIZE {
            return Err(Error::InvalidPresetLength(response.data.len()));
        }
        Ok(response.data[4..4 + PRESET_DATA_SIZE].to_vec())
    }

    /// Writes raw 852-byte preset data into slot `index`, waiting for the
    /// import result event like the vendor app.
    pub fn write_preset_bytes(&mut self, index: u8, data: &[u8]) -> Result<()> {
        if data.len() != PRESET_DATA_SIZE {
            return Err(Error::InvalidPresetLength(data.len()));
        }
        let mut payload = vec![index, 0, 0, 0];
        payload.extend_from_slice(data);
        self.request(
            CMD_IMPORT_PRESET,
            payload,
            EVT_IMPORT_PRESET_RESULT,
            Duration::from_secs(10),
        )?;
        Ok(())
    }

    /// Reads a full device backup: 200 presets, 20 IR slots, 10 ADT slots
    /// and the device setting struct.
    ///
    /// Deliberately does not lock the device: locked bulk IR/ADT reads
    /// repeatedly disconnected the device (re-enumeration) in hardware
    /// testing, while the unlocked sequence completes reliably. The vendor
    /// app locks here; unlock this if a future firmware behaves better.
    pub fn export_backup<F: FnMut(BackupProgress)>(&mut self, mut progress: F) -> Result<Backup> {
        self.export_backup_locked(&mut progress)
    }

    fn export_backup_locked<F: FnMut(BackupProgress)>(
        &mut self,
        progress: &mut F,
    ) -> Result<Backup> {
        let mut preset_list = Vec::with_capacity(MAX_PRESET_COUNT);
        for index in 0..MAX_PRESET_COUNT {
            let index_u8 = index as u8;
            preset_list.push(retry(|| self.read_preset_bytes(index_u8))?);
            thread::sleep(BACKUP_PRESET_PACING);
            progress(BackupProgress {
                stage: "preset",
                done: index + 1,
                total: MAX_PRESET_COUNT,
            });
        }

        let mut ir_list = Vec::with_capacity(IR_SLOT_COUNT);
        for index in 0..IR_SLOT_COUNT {
            let slot_index = index as u8;
            let (name, data) = retry(|| self.read_ir_slot(slot_index))?;
            if data.len() != crate::ir::IR_SAMPLE_COUNT * 4 {
                return Err(Error::InvalidIrData(data.len()));
            }
            ir_list.push(IrSlot {
                status: u8::from(name != "Empty"),
                buffer: bytes_to_samples(&data),
                name,
            });
            progress(BackupProgress {
                stage: "ir",
                done: index + 1,
                total: IR_SLOT_COUNT,
            });
        }

        let mut adt_list = Vec::with_capacity(ADT_SLOT_COUNT);
        for index in 0..ADT_SLOT_COUNT {
            let slot_index = index as u8;
            let (name, data) = retry(|| self.read_adt_slot(slot_index))?;
            if data.len() != crate::ir::ADT_DATA_FRAMES * crate::ir::FRAME_DATA_SIZE {
                return Err(Error::InvalidAdtData(data.len()));
            }
            adt_list.push(AdtSlot {
                status: u8::from(name != "Empty"),
                buffer: data,
                name,
            });
            progress(BackupProgress {
                stage: "adt",
                done: index + 1,
                total: ADT_SLOT_COUNT,
            });
        }

        let config = retry(|| {
            Ok(self
                .request(
                    CMD_GET_DEVICE_SETTING,
                    [],
                    EVT_DEVICE_SETTING,
                    DEFAULT_TIMEOUT,
                )?
                .data)
        })?;
        progress(BackupProgress {
            stage: "config",
            done: 1,
            total: 1,
        });

        Ok(Backup {
            version: BACKUP_VERSION,
            preset_list,
            ir_list,
            adt_list,
            config,
        })
    }

    /// Restores a full backup, mirroring the vendor app: presets first
    /// (with the version-0 amp migration), then IR slots, the ADT, slots in
    /// use, the system setting and a final reset. The device is locked
    /// during the restore and unlocked afterwards (best effort).
    ///
    /// This overwrites every preset (and the IR/ADT slots and settings in
    /// the backup) on the device. Callers must confirm with the user first.
    pub fn restore_backup<F: FnMut(BackupProgress)>(
        &mut self,
        backup: &Backup,
        mut progress: F,
    ) -> Result<()> {
        self.lock_device()?;
        let result = self.restore_backup_locked(backup, &mut progress);
        let _ = self.unlock_device();
        result
    }

    fn restore_backup_locked<F: FnMut(BackupProgress)>(
        &mut self,
        backup: &Backup,
        progress: &mut F,
    ) -> Result<()> {
        for (index, entry) in backup.preset_list.iter().enumerate() {
            if index >= MAX_PRESET_COUNT {
                break;
            }
            let data = processed_preset_bytes(entry, backup.version)?;
            let slot = index as u8;
            retry(|| self.write_preset_bytes(slot, &data))?;
            progress(BackupProgress {
                stage: "preset",
                done: index + 1,
                total: backup.preset_list.len(),
            });
        }

        for (index, slot) in backup.ir_list.iter().enumerate() {
            if index >= IR_SLOT_COUNT {
                break;
            }
            let data = samples_to_bytes(&slot.buffer);
            let slot_index = index as u8;
            let name = slot.name.clone();
            retry(|| self.write_ir_slot(slot_index, &name, &data))?;
            progress(BackupProgress {
                stage: "ir",
                done: index + 1,
                total: backup.ir_list.len(),
            });
        }

        for (index, slot) in backup.adt_list.iter().enumerate() {
            if index >= ADT_SLOT_COUNT {
                break;
            }
            if slot.status == 1 {
                let slot_index = index as u8;
                let name = slot.name.clone();
                let buffer = slot.buffer.clone();
                retry(|| self.write_adt_slot(slot_index, &name, &buffer))?;
            }
            progress(BackupProgress {
                stage: "adt",
                done: index + 1,
                total: backup.adt_list.len(),
            });
        }

        if !backup.config.is_empty() {
            self.request(
                CMD_IMPORT_SYSTEM_SETTING,
                backup.config.clone(),
                EVT_IMPORT_SETTING_RESULT,
                Duration::from_secs(10),
            )?;
            self.send_function(CMD_RESET_AFTER_SETTING, Vec::<u8>::new())?;
        }
        progress(BackupProgress {
            stage: "config",
            done: 1,
            total: 1,
        });
        Ok(())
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

    #[test]
    fn restore_migrates_only_old_preset_versions() {
        use crate::preset::{FX_INDEX_AMP, Preset as DevicePreset};
        let mut preset = DevicePreset {
            effect_num: 1,
            ..DevicePreset::default()
        };
        preset.effects[0].effect_index = FX_INDEX_AMP;
        preset.effects[0].params[0] = 1.0; // old-space index 98
        let raw = preset.to_bytes();

        // Version 0: migrate 98/98 -> 98/108.
        let migrated = processed_preset_bytes(&raw, 0).unwrap();
        let parsed = DevicePreset::parse(&migrated).unwrap();
        assert!((parsed.effects[0].params[0] - 98.0 / 108.0).abs() < f32::EPSILON);

        // Current version: bytes pass through untouched.
        assert_eq!(processed_preset_bytes(&raw, BACKUP_VERSION).unwrap(), raw);
        assert!(processed_preset_bytes(&raw[..100], BACKUP_VERSION).is_err());
    }
}
