//! CRC-16 as used by the AME 200 Pro packet format.
//!
//! Polynomial `0x1021`, initial value `0x0000`, no reflection, final XOR
//! `0xFFFF` - i.e. CRC-16/XMODEM with an inverted output. The check value for
//! `"123456789"` is `0xCE3C` (XMODEM's `0x31C3` XOR `0xFFFF`).
//!
//! The CRC is transmitted big-endian (high byte first), computed over the
//! packet bytes from `len_lo` through the last data byte.

const fn build_table() -> [u16; 256] {
    let mut table = [0u16; 256];
    let mut i = 0;
    while i < 256 {
        let mut crc = (i as u16) << 8;
        let mut bit = 0;
        while bit < 8 {
            crc = if crc & 0x8000 != 0 {
                (crc << 1) ^ 0x1021
            } else {
                crc << 1
            };
            bit += 1;
        }
        table[i] = crc;
        i += 1;
    }
    table
}

const CRC_TABLE: [u16; 256] = build_table();

/// Computes the packet CRC over `data`.
pub fn crc16(data: &[u8]) -> u16 {
    let mut crc: u16 = 0;
    for &byte in data {
        crc = CRC_TABLE[((crc >> 8) as u8 ^ byte) as usize] ^ (crc << 8);
    }
    crc ^ 0xFFFF
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn check_value() {
        assert_eq!(crc16(b"123456789"), 0xCE3C);
    }

    #[test]
    fn empty_input_is_inverted_zero() {
        assert_eq!(crc16(&[]), 0xFFFF);
    }
}
