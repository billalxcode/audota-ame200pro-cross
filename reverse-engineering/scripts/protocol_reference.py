#!/usr/bin/env python3
"""Reference implementation of the AME-200 Pro HID wire protocol.

Recovered from out/main/index.js of AME-200 Pro Studio 1.3.8.

Packet layout (host -> device and device -> host):
    0xAA 0x55 | len_lo len_hi | identify | function | data[len-2] | crc_hi crc_lo

* len counts identify + function + data.
* identify is 0x0B for PC (USB) traffic, 0x0A for BLE traffic.
* CRC is polynomial 0x1021, init 0x0000, no reflection, final XOR 0xFFFF,
  computed over len_lo..last data byte, transmitted big-endian.
* HID transport frames the packet as: [0x00 report id, n, ...n bytes],
  max 63 payload bytes per frame.
* Device -> host reports start with a length byte, followed by the bytes.
"""
import struct
import sys

CRC_TABLE = []
for byte in range(256):
    crc = byte << 8
    for _ in range(8):
        crc = ((crc << 1) ^ 0x1021) & 0xFFFF if crc & 0x8000 else (crc << 1) & 0xFFFF
    CRC_TABLE.append(crc)

MARKER = bytes((0xAA, 0x55))
IDENTIFY_PC = 0x0B
IDENTIFY_BLE = 0x0A


def crc16(data):
    """CRC-16/CCITT (poly 0x1021, init 0, no reflection) with final XOR 0xFFFF."""
    crc = 0
    for b in data:
        crc = (CRC_TABLE[((crc >> 8) ^ b) & 0xFF] ^ (crc << 8)) & 0xFFFF
    crc ^= 0xFFFF
    return crc


def pack(command, data=b"", identify=IDENTIFY_PC):
    """Build a full packet. `command` is the function byte (int or bytes)."""
    cmd = bytes((command,)) if isinstance(command, int) else bytes(command)
    body = cmd + bytes(data)
    if identify is not None:
        body = bytes((identify,)) + body
    length = len(body)
    framed = struct.pack("<H", length) + body
    crc = crc16(framed)
    return MARKER + framed + bytes((crc >> 8, crc & 0xFF))


class Parser:
    """Incremental parser mirroring the iParse state machine."""

    def __init__(self):
        self.buf = b""

    def push(self, report):
        """Feed one HID input report (first byte = valid length)."""
        valid = report[0]
        self.buf += report[1:valid + 1]
        while True:
            head = self.buf.find(MARKER)
            if head < 0 or len(self.buf) < head + 4:
                return None
            (length,) = struct.unpack_from("<H", self.buf, head + 2)
            total = head + 2 + 2 + length + 2
            if len(self.buf) < total:
                return None
            identify, function = self.buf[head + 4], self.buf[head + 5]
            data = self.buf[head + 6:head + 4 + length]
            want = crc16(self.buf[head + 2:head + 4 + length])
            got = struct.unpack_from(">H", self.buf, head + 4 + length)[0]
            if want != got:
                # parser resynchronises on the next marker after a bad CRC
                self.buf = self.buf[head + 2:]
                continue
            self.buf = self.buf[total:]
            return {"identify": identify, "function": function, "data": data}


def hid_frames(packet, report_size=64):
    """Split a packet into node-hid write frames ([0, n, ...payload])."""
    payload_max = report_size - 1
    return [bytes((0, len(packet[i:i + payload_max]))) + packet[i:i + payload_max]
            for i in range(0, len(packet), payload_max)]


if __name__ == "__main__":
    # Round-trip: build a 68-byte effect struct command and parse it back.
    effect = bytes(range(68))
    pkt = pack(0x08, bytes((3, 7, 0, 0)) + struct.pack("<f", 0.25) + effect[:56])
    frames = hid_frames(pkt)
    parser = Parser()
    result = None
    for frame in frames:
        result = parser.push(frame[1:]) or result
    assert result is not None, "packet did not round-trip"
    assert result["function"] == 0x08, result
    assert result["identify"] == IDENTIFY_PC
    assert result["data"] == bytes((3, 7, 0, 0)) + struct.pack("<f", 0.25) + effect[:56]

    # Corrupted CRC must be rejected, then recovery on the next valid packet.
    bad = bytearray(pkt)
    bad[-1] ^= 0xFF
    assert parser.push(bytes((len(bad),)) + bytes(bad)) is None
    assert parser.push(bytes((len(pkt),)) + pkt) is not None

    # Multi-frame packet (> 63 bytes).
    long_pkt = pack(0x38, bytes(1024))
    assert len(hid_frames(long_pkt)) == (len(long_pkt) + 62) // 63
    parser2 = Parser()
    out = None
    for frame in hid_frames(long_pkt):
        out = parser2.push(frame[1:]) or out
    assert out is not None and out["function"] == 0x38 and len(out["data"]) == 1024

    # Known check value: CRC-16/XMODEM ("123456789" -> 0x31C3) XOR 0xFFFF
    assert crc16(b"123456789") == 0xCE3C, hex(crc16(b"123456789"))

    print("protocol reference self-test OK")
    print("example packet for cmd 0x43 (lock):", pack(0x43, b"\x00").hex())
    sys.exit(0)
