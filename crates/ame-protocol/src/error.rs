//! Error type shared by the protocol crate.

use thiserror::Error;

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum Error {
    #[error("invalid preset file length {0}: expected 852 or 856 bytes")]
    InvalidPresetLength(usize),
    #[error("unsupported preset version {0}")]
    UnsupportedPresetVersion(u32),
    #[error("invalid device setting length {0}: expected 94 bytes")]
    InvalidSettingLength(usize),
    #[error("invalid firmware file: {0}")]
    InvalidFirmware(String),
    #[error("invalid WAV file: {0}")]
    InvalidWav(String),
    #[error("invalid IR data length {0}: expected 8192 bytes")]
    InvalidIrData(usize),
    #[error("invalid ADT data length {0}: expected 10240 bytes")]
    InvalidAdtData(usize),
    #[error("invalid slot index {0}")]
    InvalidSlot(u8),
    #[error("HID error: {0}")]
    Hid(String),
    #[error("device not found (VID 0x{vid:04x}, PID 0x{pid:04x})")]
    DeviceNotFound { vid: u16, pid: u16 },
    #[error("timed out waiting for device response 0x{0:02x}")]
    Timeout(u8),
}

impl From<hidapi::HidError> for Error {
    fn from(err: hidapi::HidError) -> Self {
        Self::Hid(err.to_string())
    }
}

pub type Result<T> = std::result::Result<T, Error>;
