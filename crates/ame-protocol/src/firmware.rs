//! Firmware file (`.mr`) parsing and bootloader payloads.
//!
//! Layout per `reverse-engineering/notes/06-firmware-update.md`:
//!
//! ```text
//! header (128 bytes)
//!   tag[9] product[32] send_cmd u8 rec_cmd u8 timeout u32
//!   update_block u8 update_addr[4] version u8 padding
//! per block: descriptor (512 bytes) + data
//!   bar_tag[9] start_addr u32 stop_addr u32 block_size u32
//!   send_cmd u8 rec_cmd u8 timeout u32 start_page u32 rom_id u8 padding
//! ```

use crate::error::{Error, Result};
use crate::packet::encode_bootloader;

pub const HEADER_SIZE: usize = 128;
pub const BLOCK_DESCRIPTOR_SIZE: usize = 512;

/// One parsed firmware image.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FirmwareFile {
    pub tag: String,
    pub product: String,
    pub send_cmd: u8,
    pub rec_cmd: u8,
    pub timeout_ms: u32,
    pub update_block: u8,
    pub update_addr: [u8; 4],
    pub version: u8,
    pub blocks: Vec<FirmwareBlock>,
}

/// One firmware block (a separate ROM/MCU image inside the file).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FirmwareBlock {
    pub bar_tag: String,
    pub start_addr: u32,
    pub stop_addr: u32,
    pub block_size: u32,
    pub send_cmd: u8,
    pub rec_cmd: u8,
    pub timeout_ms: u32,
    pub start_page: u32,
    pub rom_id: u8,
    pub data: Vec<u8>,
}

impl FirmwareFile {
    /// Parses a `.mr` firmware image.
    pub fn parse(bytes: &[u8]) -> Result<Self> {
        if bytes.len() < HEADER_SIZE {
            return Err(Error::InvalidFirmware(format!(
                "file too short: {} bytes",
                bytes.len()
            )));
        }
        let tag = ascii_field(&bytes[0..9]);
        let product = ascii_field(&bytes[9..41]);
        let send_cmd = bytes[41];
        let rec_cmd = bytes[42];
        let timeout_ms = read_u32(bytes, 43);
        let update_block = bytes[47];
        let update_addr: [u8; 4] = bytes[48..52].try_into().expect("header is long enough");
        let version = bytes[52];

        let mut blocks = Vec::with_capacity(usize::from(update_block));
        let mut offset = HEADER_SIZE;
        for index in 0..usize::from(update_block) {
            let descriptor_end = offset + BLOCK_DESCRIPTOR_SIZE;
            if bytes.len() < descriptor_end {
                return Err(Error::InvalidFirmware(format!(
                    "block {index}: descriptor truncated at {offset}"
                )));
            }
            let descriptor = &bytes[offset..descriptor_end];
            offset = descriptor_end;

            let block_size = read_u32(descriptor, 17);
            let data_end = offset + block_size as usize;
            if bytes.len() < data_end {
                return Err(Error::InvalidFirmware(format!(
                    "block {index}: expected {block_size} data bytes, file has {}",
                    bytes.len() - offset
                )));
            }
            blocks.push(FirmwareBlock {
                bar_tag: ascii_field(&descriptor[0..9]),
                start_addr: read_u32(descriptor, 9),
                stop_addr: read_u32(descriptor, 13),
                block_size,
                send_cmd: descriptor[21],
                rec_cmd: descriptor[22],
                timeout_ms: read_u32(descriptor, 23),
                start_page: read_u32(descriptor, 27),
                rom_id: descriptor[31],
                data: bytes[offset..data_end].to_vec(),
            });
            offset = data_end;
        }

        Ok(Self {
            tag,
            product,
            send_cmd,
            rec_cmd,
            timeout_ms,
            update_block,
            update_addr,
            version,
            blocks,
        })
    }

    /// Total firmware payload size across all blocks.
    pub fn total_data_size(&self) -> usize {
        self.blocks.iter().map(|block| block.data.len()).sum()
    }

    /// Erase payload: the header address for old files, per-block
    /// `rom_id + start_page + block_size` for version 1 and later.
    pub fn erase_data(&self) -> Vec<u8> {
        if self.version == 0 {
            return self.update_addr.to_vec();
        }
        let mut data = Vec::new();
        for block in &self.blocks {
            data.push(block.rom_id);
            data.extend_from_slice(&block.start_page.to_le_bytes());
            data.extend_from_slice(&block.block_size.to_le_bytes());
        }
        data
    }

    /// Packet that ends the flashing session.
    pub fn finish_packet(&self) -> Vec<u8> {
        encode_bootloader(0xFF, &[0])
    }
}

impl FirmwareBlock {
    /// Bytes per write page: 1024 when `send_cmd` has bit 7 set, else 512.
    pub fn page_size(&self) -> usize {
        if self.send_cmd & 0x80 != 0 { 1024 } else { 512 }
    }

    /// Payload for one write page: big-endian low 16 bits of the page number,
    /// followed by the page data.
    pub fn write_data(&self, page: u32, data: &[u8]) -> Vec<u8> {
        let start_page = self.start_page.wrapping_add(page).to_le_bytes();
        let mut out = Vec::with_capacity(2 + data.len());
        out.push(start_page[1]);
        out.push(start_page[0]);
        out.extend_from_slice(data);
        out
    }
}

fn read_u32(bytes: &[u8], offset: usize) -> u32 {
    u32::from_le_bytes(
        bytes[offset..offset + 4]
            .try_into()
            .expect("slice length checked by caller"),
    )
}

/// Printable ASCII, NULs stripped (the vendor calls `toString()` then
/// removes `\0`).
fn ascii_field(bytes: &[u8]) -> String {
    bytes
        .iter()
        .filter(|&&b| b.is_ascii_graphic() || b == b' ')
        .map(|&b| b as char)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn build_firmware() -> Vec<u8> {
        let mut data = vec![0u8; HEADER_SIZE];
        data[0..9].copy_from_slice(b"Mooer_TAG");
        data[9..17].copy_from_slice(b"TEST-1\0\0");
        data[41] = 2;
        data[42] = 3;
        data[43..47].copy_from_slice(&2000u32.to_le_bytes());
        data[47] = 1;
        data[48..52].copy_from_slice(&[3, 0, 0, 0]);
        data[52] = 0;

        let mut descriptor = [0u8; BLOCK_DESCRIPTOR_SIZE];
        descriptor[0..9].copy_from_slice(b"Mooer_BAR");
        descriptor[9..13].copy_from_slice(&0x100u32.to_le_bytes());
        descriptor[13..17].copy_from_slice(&0x500u32.to_le_bytes());
        descriptor[17..21].copy_from_slice(&1024u32.to_le_bytes());
        descriptor[21] = 4;
        descriptor[22] = 5;
        descriptor[23..27].copy_from_slice(&1000u32.to_le_bytes());
        descriptor[27..31].copy_from_slice(&32u32.to_le_bytes());
        descriptor[31] = 1;

        data.extend_from_slice(&descriptor);
        data.extend_from_slice(&[0xAB; 1024]);
        data
    }

    #[test]
    fn parses_header_and_blocks() {
        let firmware = FirmwareFile::parse(&build_firmware()).unwrap();
        assert_eq!(firmware.tag, "Mooer_TAG");
        assert_eq!(firmware.product, "TEST-1");
        assert_eq!((firmware.send_cmd, firmware.rec_cmd), (2, 3));
        assert_eq!(firmware.timeout_ms, 2000);
        assert_eq!(firmware.update_block, 1);
        assert_eq!(firmware.update_addr, [3, 0, 0, 0]);
        assert_eq!(firmware.version, 0);
        assert_eq!(firmware.total_data_size(), 1024);

        let block = &firmware.blocks[0];
        assert_eq!(block.bar_tag, "Mooer_BAR");
        assert_eq!(block.start_addr, 0x100);
        assert_eq!(block.stop_addr, 0x500);
        assert_eq!(block.block_size, 1024);
        assert_eq!((block.send_cmd, block.rec_cmd), (4, 5));
        assert_eq!(block.start_page, 32);
        assert_eq!(block.rom_id, 1);
        assert_eq!(block.page_size(), 512);
    }

    #[test]
    fn erase_packet_uses_header_address_for_old_files() {
        let firmware = FirmwareFile::parse(&build_firmware()).unwrap();
        assert_eq!(
            encode_bootloader(firmware.send_cmd, &firmware.erase_data()),
            encode_bootloader(2, &[3, 0, 0, 0])
        );
    }

    #[test]
    fn write_data_reverses_page_bytes() {
        let firmware = FirmwareFile::parse(&build_firmware()).unwrap();
        let block = &firmware.blocks[0];
        // start_page 32 + page 1 = 33 -> little-endian [33, 0] reversed [0, 33].
        assert_eq!(block.write_data(1, &[0xAA, 0xBB]), vec![0, 33, 0xAA, 0xBB]);
    }

    #[test]
    fn rejects_truncated_files() {
        let firmware = build_firmware();
        assert!(FirmwareFile::parse(&firmware[..100]).is_err());
        assert!(FirmwareFile::parse(&firmware[..HEADER_SIZE + 512 + 100]).is_err());
    }
}
