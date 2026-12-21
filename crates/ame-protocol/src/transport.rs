//! USB HID transport for the AME 200 Pro.
//!
//! Synchronous request/response API: send a packet, wait for the matching
//! device event. The vendor app runs this asynchronously with a reader
//! thread; the event-driven loop is added when the Tauri layer needs it.

use std::collections::VecDeque;
use std::time::{Duration, Instant};

use hidapi::{HidApi, HidDevice};

use crate::error::{Error, Result};
use crate::packet::{BootloaderPacket, Packet, Parser, encode_bootloader, to_hid_reports};

pub const VENDOR_ID: u16 = 0x0483;
pub const PRODUCT_ID: u16 = 0x0004;
/// Update/bootloader mode, observed on firmware V1.3.7 (`HID MOOER STUDIO`).
pub const BOOTLOADER_PRODUCT_ID: u16 = 0x5703;
/// Bootloader id named in the vendor analysis notes; kept as a fallback.
pub const BOOTLOADER_PRODUCT_ID_ALT: u16 = 0x570F;

/// Default time to wait for a device response.
pub const DEFAULT_TIMEOUT: Duration = Duration::from_secs(5);

/// An open HID connection to the device.
pub struct Connection {
    device: HidDevice,
    parser: Parser,
    /// Packets received while waiting for a different response.
    pending: VecDeque<Packet>,
    debug: bool,
}

impl Connection {
    /// Opens the first connected AME 200 Pro (normal mode).
    pub fn open() -> Result<Self> {
        Self::open_with_ids(VENDOR_ID, PRODUCT_ID)
    }

    /// Opens the device in firmware-update (bootloader) mode.
    pub fn open_bootloader() -> Result<Self> {
        match Self::open_with_ids(VENDOR_ID, BOOTLOADER_PRODUCT_ID) {
            Ok(conn) => Ok(conn),
            Err(_) => Self::open_with_ids(VENDOR_ID, BOOTLOADER_PRODUCT_ID_ALT),
        }
    }

    /// Opens the first device matching `vendor_id`/`product_id`.
    pub fn open_with_ids(vendor_id: u16, product_id: u16) -> Result<Self> {
        let api = HidApi::new()?;
        if !api
            .device_list()
            .any(|info| info.vendor_id() == vendor_id && info.product_id() == product_id)
        {
            return Err(Error::DeviceNotFound {
                vid: vendor_id,
                pid: product_id,
            });
        }
        let device = api.open(vendor_id, product_id)?;
        Ok(Self {
            device,
            parser: Parser::new(),
            pending: VecDeque::new(),
            debug: false,
        })
    }

    /// Logs raw incoming reports to stderr when enabled.
    pub fn set_debug(&mut self, debug: bool) {
        self.debug = debug;
    }

    /// Writes one packet as one or more HID reports.
    pub fn send(&mut self, packet: &Packet) -> Result<()> {
        let encoded = packet.encode();
        for report in to_hid_reports(&encoded) {
            self.device.write(&report)?;
        }
        Ok(())
    }

    /// Convenience: sends `function` with `data`.
    pub fn send_function(&mut self, function: u8, data: impl Into<Vec<u8>>) -> Result<()> {
        self.send(&Packet::new(function, data))
    }

    /// Sends a bootloader packet (no identify byte) as HID reports.
    pub fn send_bootloader(&mut self, function: u8, data: &[u8]) -> Result<()> {
        let encoded = encode_bootloader(function, data);
        for report in to_hid_reports(&encoded) {
            self.device.write(&report)?;
        }
        Ok(())
    }

    /// Blocks until a complete bootloader packet arrives or the timeout
    /// elapses.
    pub fn read_bootloader_packet(
        &mut self,
        timeout: Duration,
    ) -> Result<Option<BootloaderPacket>> {
        let deadline = Instant::now() + timeout;
        let mut buf = [0u8; 65];
        loop {
            if let Some(packet) = self.parser.next_bootloader_packet() {
                return Ok(Some(packet));
            }
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return Ok(None);
            }
            let timeout_ms = remaining.as_millis().min(i32::MAX as u128) as i32;
            let read = self.device.read_timeout(&mut buf, timeout_ms)?;
            if read == 0 {
                continue;
            }
            if self.debug {
                eprintln!("rx report ({read} bytes): {}", hex(&buf[..read]));
            }
            self.parser.feed_report(&buf[..read]);
        }
    }

    /// Blocks until a complete packet arrives or the timeout elapses.
    pub fn read_packet(&mut self, timeout: Duration) -> Result<Option<Packet>> {
        let deadline = Instant::now() + timeout;
        let mut buf = [0u8; 65];
        loop {
            if let Some(packet) = self.parser.next_packet() {
                return Ok(Some(packet));
            }
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return Ok(None);
            }
            let timeout_ms = remaining.as_millis().min(i32::MAX as u128) as i32;
            let read = self.device.read_timeout(&mut buf, timeout_ms)?;
            if read == 0 {
                continue;
            }
            if self.debug {
                eprintln!("rx report ({read} bytes): {}", hex(&buf[..read]));
            }
            self.parser.feed_report(&buf[..read]);
        }
    }

    /// Sends a request and waits for a response with the expected function
    /// code. Unrelated packets are kept for later [`Self::next_event`] calls;
    /// they are never used to satisfy a newer request.
    pub fn request(
        &mut self,
        function: u8,
        data: impl Into<Vec<u8>>,
        expected: u8,
        timeout: Duration,
    ) -> Result<Packet> {
        self.send_function(function, data)?;
        let deadline = Instant::now() + timeout;
        loop {
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return Err(Error::Timeout(expected));
            }
            match self.read_packet(remaining)? {
                Some(packet) if packet.function == expected => return Ok(packet),
                Some(packet) => self.pending.push_back(packet),
                None => return Err(Error::Timeout(expected)),
            }
        }
    }

    /// Returns the next packet received asynchronously, if any.
    pub fn next_event(&mut self, timeout: Duration) -> Result<Option<Packet>> {
        if let Some(packet) = self.pending.pop_front() {
            return Ok(Some(packet));
        }
        self.read_packet(timeout)
    }
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}
