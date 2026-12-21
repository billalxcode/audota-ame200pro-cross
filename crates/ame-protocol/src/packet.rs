//! Packet framing, encoding and incremental parsing for the HID transport.
//!
//! Wire format (both directions):
//!
//! ```text
//! AA 55 | len_lo len_hi | identify | function | data[len-2] | crc_hi crc_lo
//! ```
//!
//! `len` counts `identify + function + data`, so the data section is
//! `len - 2` bytes. The CRC covers `len_lo` through the last data byte.
//!
//! HID reports are 64 bytes. Outgoing reports are `[0 (report id), n, ...n]`
//! and carry at most 63 payload bytes. Incoming reports start with a
//! valid-length byte followed by that many bytes of stream data, as handled
//! by [`Parser::feed_report`].

use crate::crc::crc16;

pub const MARKER: [u8; 2] = [0xAA, 0x55];
/// Identify byte for traffic over the PC USB link.
pub const IDENTIFY_PC: u8 = 0x0B;
/// Identify byte for traffic over BLE.
pub const IDENTIFY_BLE: u8 = 0x0A;
/// HID report size in bytes.
pub const REPORT_SIZE: usize = 64;
/// Maximum amount of packet data carried by a single HID report.
pub const MAX_PAYLOAD_PER_REPORT: usize = REPORT_SIZE - 1;

/// One decoded protocol packet.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Packet {
    pub identify: u8,
    pub function: u8,
    pub data: Vec<u8>,
}

impl Packet {
    /// Creates a packet for the PC/USB link.
    pub fn new(function: u8, data: impl Into<Vec<u8>>) -> Self {
        Self {
            identify: IDENTIFY_PC,
            function,
            data: data.into(),
        }
    }

    /// Encodes the packet, including the `AA 55` marker and trailing CRC.
    pub fn encode(&self) -> Vec<u8> {
        let len = self.data.len() + 2; // identify + function
        let mut out = Vec::with_capacity(len + 6);
        out.extend_from_slice(&MARKER);
        out.extend_from_slice(&(len as u16).to_le_bytes());
        out.push(self.identify);
        out.push(self.function);
        out.extend_from_slice(&self.data);
        let crc = crc16(&out[2..]);
        out.extend_from_slice(&crc.to_be_bytes());
        out
    }
}

/// Splits an encoded packet into HID write reports (`[0, n, ...payload]`).
///
/// The vendor app only splits when the packet is longer than 64 bytes, which
/// would produce a 66-byte report for a 64-byte packet; here anything longer
/// than 63 bytes is split, so every report stays within [`REPORT_SIZE`].
pub fn to_hid_reports(packet: &[u8]) -> Vec<Vec<u8>> {
    packet
        .chunks(MAX_PAYLOAD_PER_REPORT)
        .map(|chunk| {
            let mut report = Vec::with_capacity(chunk.len() + 2);
            report.push(0); // report id
            report.push(chunk.len() as u8);
            report.extend_from_slice(chunk);
            report
        })
        .collect()
}

/// One decoded bootloader packet. The bootloader protocol has no identify
/// byte: `AA 55 | len | function | data | crc`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BootloaderPacket {
    pub function: u8,
    pub data: Vec<u8>,
}

/// Encodes a bootloader packet (same framing, no identify byte).
pub fn encode_bootloader(function: u8, data: &[u8]) -> Vec<u8> {
    let len = data.len() + 1;
    let mut out = Vec::with_capacity(len + 6);
    out.extend_from_slice(&MARKER);
    out.extend_from_slice(&(len as u16).to_le_bytes());
    out.push(function);
    out.extend_from_slice(data);
    let crc = crc16(&out[2..]);
    out.extend_from_slice(&crc.to_be_bytes());
    out
}

/// Incremental stream parser mirroring the vendor's `iParse` state machine.
#[derive(Debug, Default)]
pub struct Parser {
    buffer: Vec<u8>,
}

impl Parser {
    pub fn new() -> Self {
        Self::default()
    }

    /// Feeds one HID input report. The first byte is the number of valid
    /// bytes that follow it.
    pub fn feed_report(&mut self, report: &[u8]) {
        let Some(&valid) = report.first() else {
            return;
        };
        let end = (usize::from(valid) + 1).min(report.len());
        self.buffer.extend_from_slice(&report[1..end]);
    }

    /// Feeds raw stream bytes (no HID report framing).
    pub fn feed_bytes(&mut self, bytes: &[u8]) {
        self.buffer.extend_from_slice(bytes);
    }

    /// Extracts the next complete packet with a valid CRC, if available.
    ///
    /// Garbage before the `AA 55` marker is discarded. On a CRC mismatch the
    /// whole malformed packet is dropped, matching the vendor app's parser.
    pub fn next_packet(&mut self) -> Option<Packet> {
        loop {
            let body = self.take_frame()?;
            if body.len() < 2 {
                continue;
            }
            return Some(Packet {
                identify: body[0],
                function: body[1],
                data: body[2..].to_vec(),
            });
        }
    }

    /// Extracts the next bootloader packet (no identify byte).
    pub fn next_bootloader_packet(&mut self) -> Option<BootloaderPacket> {
        let body = self.take_frame()?;
        Some(BootloaderPacket {
            function: body[0],
            data: body[1..].to_vec(),
        })
    }

    /// Consumes one complete, CRC-valid frame and returns its body
    /// (`length` bytes after the length field).
    fn take_frame(&mut self) -> Option<Vec<u8>> {
        loop {
            let head = self.buffer.windows(2).position(|w| w == MARKER)?;
            if self.buffer.len() < head + 4 {
                // Keep the partial marker/length for the next feed.
                self.buffer.drain(..head);
                return None;
            }
            let length = usize::from(u16::from_le_bytes([
                self.buffer[head + 2],
                self.buffer[head + 3],
            ]));
            if length == 0 {
                // Cannot hold even a function byte; skip the false marker.
                self.buffer.drain(..head + 2);
                continue;
            }
            let total = head + 4 + length + 2;
            if self.buffer.len() < total {
                self.buffer.drain(..head);
                return None;
            }
            let expected = crc16(&self.buffer[head + 2..head + 4 + length]);
            let crc_offset = head + 4 + length;
            let actual = u16::from_be_bytes([self.buffer[crc_offset], self.buffer[crc_offset + 1]]);
            let body = self.buffer[head + 4..head + 4 + length].to_vec();
            self.buffer.drain(..total);
            if expected != actual {
                continue;
            }
            return Some(body);
        }
    }

    /// Discards all buffered bytes.
    pub fn clear(&mut self) {
        self.buffer.clear();
    }

    /// Number of bytes currently buffered.
    pub fn buffered(&self) -> usize {
        self.buffer.len()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hex(bytes: &[u8]) -> String {
        bytes.iter().map(|b| format!("{b:02x}")).collect()
    }

    fn drain(parser: &mut Parser) -> Vec<Packet> {
        let mut packets = Vec::new();
        while let Some(packet) = parser.next_packet() {
            packets.push(packet);
        }
        packets
    }

    #[test]
    fn encodes_known_lock_packet() {
        let packet = Packet::new(0x43, [0x00]);
        assert_eq!(hex(&packet.encode()), "aa5503000b4300b943");
    }

    #[test]
    fn round_trips_through_hid_reports() {
        let packet = Packet::new(0x38, vec![0xAB; 1024]);
        let encoded = packet.encode();
        let reports = to_hid_reports(&encoded);
        assert_eq!(
            reports.len(),
            encoded.len().div_ceil(MAX_PAYLOAD_PER_REPORT)
        );

        let mut parser = Parser::new();
        let mut parsed = Vec::new();
        for report in &reports {
            // 1 report id byte + up to 64 payload bytes.
            assert!(report.len() <= REPORT_SIZE + 1);
            // The report id is not part of the incoming report stream.
            parser.feed_report(&report[1..]);
            parsed.extend(drain(&mut parser));
        }
        assert_eq!(parsed, vec![packet]);
    }

    #[test]
    fn rejects_bad_crc_and_recovers() {
        let good = Packet::new(0x81, [7]).encode();
        let mut bad = good.clone();
        *bad.last_mut().unwrap() ^= 0xFF;

        let mut parser = Parser::new();
        parser.feed_bytes(&bad);
        assert_eq!(parser.next_packet(), None);

        parser.feed_bytes(&good);
        assert_eq!(parser.next_packet(), Some(Packet::new(0x81, [7])));
    }

    #[test]
    fn handles_junk_prefix_and_partial_feeds() {
        let packet = Packet::new(0x80, []).encode();
        let mut stream = vec![0xDE, 0xAD];
        stream.extend_from_slice(&packet);

        let mut parser = Parser::new();
        parser.feed_bytes(&stream[..5]);
        assert_eq!(parser.next_packet(), None);

        parser.feed_bytes(&stream[5..]);
        assert_eq!(parser.next_packet(), Some(Packet::new(0x80, vec![])));
    }

    #[test]
    fn supports_ble_identify() {
        let packet = Packet {
            identify: IDENTIFY_BLE,
            function: 0x02,
            data: vec![1],
        };
        let mut parser = Parser::new();
        parser.feed_bytes(&packet.encode());
        assert_eq!(parser.next_packet(), Some(packet));
    }

    #[test]
    fn bootloader_packets_round_trip() {
        let encoded = encode_bootloader(0x04, &[0x00, 0x20, 0xAB, 0xCD]);
        let mut parser = Parser::new();
        for report in to_hid_reports(&encoded) {
            parser.feed_report(&report[1..]);
        }
        assert_eq!(
            parser.next_bootloader_packet(),
            Some(BootloaderPacket {
                function: 0x04,
                data: vec![0x00, 0x20, 0xAB, 0xCD],
            })
        );
    }
}
