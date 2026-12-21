//! Core wire protocol and data models for the AME 200 Pro.
//!
//! The protocol was reconstructed from the vendor's Electron app
//! (AME-200 Pro Studio v1.3.8); see
//! `reverse-engineering/notes/02-usb-protocol.md` for the full write-up.

pub mod backup;
pub mod commands;
pub mod crc;
pub mod error;
pub mod firmware;
pub mod ir;
pub mod ops;
pub mod packet;
pub mod preset;
pub mod settings;
pub mod transport;

pub use error::{Error, Result};
pub use packet::{IDENTIFY_BLE, IDENTIFY_PC, Packet, Parser};
