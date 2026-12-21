//! High-level device operations built on [`Connection`].
//!
//! These mirror the vendor app's main-process sequences, including its
//! 200 ms pause after every acknowledged IR/ADT transfer frame.

use std::thread;
use std::time::Duration;

use crate::commands::{
    CMD_GET_IR_ADT_DATA, CMD_GET_IR_NAME_BY_INDEX, CMD_REMOVE_IR_ADT, CMD_TRANSFER_IR_ADT,
    EVT_IR_ADT_ACK, EVT_IR_ADT_DATA, EVT_IR_NAME,
};
use crate::error::{Error, Result};
use crate::ir::{
    ADT_DATA_FRAMES, ADT_FRAME_START, ADT_POSITION_OFFSET, ADT_SLOT_COUNT, FRAME_DATA_SIZE,
    IR_DATA_FRAMES, IR_FRAME_START, IR_SAMPLE_COUNT, IR_SLOT_COUNT,
};
use crate::preset::{name_from_bytes, name_to_bytes};
use crate::transport::Connection;

const FRAME_TIMEOUT: Duration = Duration::from_secs(5);
const LAST_FRAME_TIMEOUT: Duration = Duration::from_secs(15);
/// Pause after each acknowledged frame, as in the vendor app.
pub const FRAME_PACING: Duration = Duration::from_millis(200);

impl Connection {
    /// Reads one IR slot: name plus 8192 raw bytes (2048 float samples).
    pub fn read_ir_slot(&mut self, index: u8) -> Result<(String, Vec<u8>)> {
        if index >= IR_SLOT_COUNT as u8 {
            return Err(Error::InvalidSlot(index));
        }
        self.read_slot(index, IR_FRAME_START, IR_DATA_FRAMES)
    }

    /// Reads one ADT slot: name plus 10240 raw bytes.
    pub fn read_adt_slot(&mut self, index: u8) -> Result<(String, Vec<u8>)> {
        if index >= ADT_SLOT_COUNT as u8 {
            return Err(Error::InvalidSlot(index));
        }
        self.read_slot(
            ADT_POSITION_OFFSET + index,
            ADT_FRAME_START,
            ADT_DATA_FRAMES,
        )
    }

    fn read_slot(
        &mut self,
        index: u8,
        frame_start: u8,
        frames: usize,
    ) -> Result<(String, Vec<u8>)> {
        let mut name = String::new();
        let mut data = Vec::with_capacity(frames * FRAME_DATA_SIZE);
        for offset in 0..=frames {
            let frame = frame_start + offset as u8;
            let response = self.request(
                CMD_GET_IR_ADT_DATA,
                [index, frame],
                EVT_IR_ADT_DATA,
                FRAME_TIMEOUT,
            )?;
            if offset == 0 {
                let without_prefix = response.data.get(1..).unwrap_or_default();
                name = name_from_bytes(without_prefix);
            } else {
                data.extend_from_slice(&response.data);
            }
            thread::sleep(FRAME_PACING);
        }
        Ok((name, data))
    }

    /// Imports 2048 float samples (8192 raw bytes) into IR slot `position`.
    pub fn write_ir_slot(&mut self, position: u8, name: &str, data: &[u8]) -> Result<()> {
        if position >= IR_SLOT_COUNT as u8 {
            return Err(Error::InvalidSlot(position));
        }
        if data.len() != IR_SAMPLE_COUNT * 4 {
            return Err(Error::InvalidIrData(data.len()));
        }
        self.write_slot(position, IR_FRAME_START, name, data)
    }

    /// Imports a 10240-byte neural model into ADT slot `position` (0..9).
    pub fn write_adt_slot(&mut self, position: u8, name: &str, data: &[u8]) -> Result<()> {
        if position >= ADT_SLOT_COUNT as u8 {
            return Err(Error::InvalidSlot(position));
        }
        if data.len() != ADT_DATA_FRAMES * FRAME_DATA_SIZE {
            return Err(Error::InvalidAdtData(data.len()));
        }
        self.write_slot(ADT_POSITION_OFFSET + position, ADT_FRAME_START, name, data)
    }

    fn write_slot(&mut self, position: u8, frame_start: u8, name: &str, data: &[u8]) -> Result<()> {
        let name_frame = frame_start;
        let mut payload = vec![name_frame, position];
        payload.extend_from_slice(&name_to_bytes(name));
        self.request(CMD_TRANSFER_IR_ADT, payload, EVT_IR_ADT_ACK, FRAME_TIMEOUT)?;
        thread::sleep(FRAME_PACING);

        for (index, chunk) in data.chunks(FRAME_DATA_SIZE).enumerate() {
            let mut payload = vec![frame_start + 1 + index as u8, position];
            payload.extend_from_slice(chunk);
            self.request(CMD_TRANSFER_IR_ADT, payload, EVT_IR_ADT_ACK, FRAME_TIMEOUT)?;
            thread::sleep(FRAME_PACING);
        }

        let frames = data.len().div_ceil(FRAME_DATA_SIZE) as u8;
        let terminator = frame_start + 1 + frames;
        self.request(
            CMD_TRANSFER_IR_ADT,
            [terminator, position],
            EVT_IR_ADT_ACK,
            LAST_FRAME_TIMEOUT,
        )?;
        Ok(())
    }

    /// Reads a slot's name and status via `CMD_GET_IR_NAME_BY_INDEX`
    /// (`index` is the device index: 0..19 for IR, 20..29 for ADT).
    pub fn slot_name(&mut self, index: u8) -> Result<(u8, String)> {
        let response = self.request(
            CMD_GET_IR_NAME_BY_INDEX,
            [index],
            EVT_IR_NAME,
            FRAME_TIMEOUT,
        )?;
        let status = response.data.get(1).copied().unwrap_or(0);
        let name = name_from_bytes(response.data.get(2..28).unwrap_or_default());
        Ok((status, name))
    }

    /// Removes IR slot `index` (0..19).
    pub fn remove_ir(&mut self, index: u8) -> Result<()> {
        if index >= IR_SLOT_COUNT as u8 {
            return Err(Error::InvalidSlot(index));
        }
        self.send_function(CMD_REMOVE_IR_ADT, [index])
    }

    /// Removes ADT slot `index` (0..9).
    pub fn remove_adt(&mut self, index: u8) -> Result<()> {
        if index >= ADT_SLOT_COUNT as u8 {
            return Err(Error::InvalidSlot(index));
        }
        self.send_function(CMD_REMOVE_IR_ADT, [ADT_POSITION_OFFSET + index])
    }
}
