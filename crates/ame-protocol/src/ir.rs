//! IR (impulse response) and ADT (neural model) slot data.
//!
//! - IR slots hold 2048 float32 samples (8192 bytes), decoded from a WAV file
//!   at 44.1 kHz.
//! - ADT slots hold an opaque 10240-byte neural model (e.g. a NAM conversion),
//!   wrapped in a RIFF-like container with a `DATA` chunk.

use crate::error::{Error, Result};

pub const IR_SLOT_COUNT: usize = 20;
pub const ADT_SLOT_COUNT: usize = 10;
pub const IR_SAMPLE_COUNT: usize = 2048;
pub const FRAME_DATA_SIZE: usize = 512;
pub const IR_DATA_FRAMES: usize = 16;
pub const ADT_DATA_FRAMES: usize = 20;
/// First transfer frame of an IR transfer.
pub const IR_FRAME_START: u8 = 0;
/// First transfer frame of an ADT transfer.
pub const ADT_FRAME_START: u8 = 18;
/// Position offset of ADT slots in transfer commands.
pub const ADT_POSITION_OFFSET: u8 = 20;
pub const SAMPLE_RATE: u32 = 44_100;

/// Serializes IR samples as little-endian float32 bytes.
pub fn samples_to_bytes(samples: &[f32]) -> Vec<u8> {
    samples
        .iter()
        .flat_map(|sample| sample.to_le_bytes())
        .collect()
}

/// Wraps IR samples in a 44.1 kHz mono IEEE-float WAV file.
pub fn ir_samples_to_wav(samples: &[f32]) -> Vec<u8> {
    let data = samples_to_bytes(samples);
    let mut out = Vec::with_capacity(44 + data.len());
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&(36 + data.len() as u32).to_le_bytes());
    out.extend_from_slice(b"WAVE");
    out.extend_from_slice(b"fmt ");
    out.extend_from_slice(&16u32.to_le_bytes());
    out.extend_from_slice(&3u16.to_le_bytes()); // IEEE float
    out.extend_from_slice(&1u16.to_le_bytes()); // mono
    out.extend_from_slice(&SAMPLE_RATE.to_le_bytes());
    out.extend_from_slice(&(SAMPLE_RATE * 4).to_le_bytes()); // byte rate
    out.extend_from_slice(&4u16.to_le_bytes()); // block align
    out.extend_from_slice(&32u16.to_le_bytes()); // bits per sample
    out.extend_from_slice(b"data");
    out.extend_from_slice(&(data.len() as u32).to_le_bytes());
    out.extend_from_slice(&data);
    out
}

/// Parses the first channel of a WAV file, resamples to 44.1 kHz and
/// pads/truncates to exactly [`IR_SAMPLE_COUNT`] samples.
///
/// Supports PCM 8/16/24/32-bit and IEEE float32. Resampling is linear
/// interpolation (the vendor app delegates to the browser's AudioContext).
pub fn wav_to_ir_samples(bytes: &[u8]) -> Result<[f32; IR_SAMPLE_COUNT]> {
    if bytes.len() < 12 || &bytes[0..4] != b"RIFF" || &bytes[8..12] != b"WAVE" {
        return Err(Error::InvalidWav("not a RIFF/WAVE file".into()));
    }

    let mut format = None;
    let mut data = None;
    let mut offset = 12;
    while offset + 8 <= bytes.len() {
        let id = &bytes[offset..offset + 4];
        let size = u32::from_le_bytes(
            bytes[offset + 4..offset + 8]
                .try_into()
                .expect("8 bytes available"),
        ) as usize;
        let body_start = offset + 8;
        let body_end = body_start.saturating_add(size).min(bytes.len());
        let body = &bytes[body_start..body_end];
        match id {
            b"fmt " => format = Some(parse_format(body)?),
            b"data" => data = Some(body),
            _ => {}
        }
        // Chunks are word-aligned.
        offset = body_start + size + (size & 1);
    }

    let format = format.ok_or_else(|| Error::InvalidWav("missing fmt chunk".into()))?;
    let data = data.ok_or_else(|| Error::InvalidWav("missing data chunk".into()))?;
    let channels = usize::from(format.channels.max(1));
    let sample_size = usize::from(format.bits).div_ceil(8);
    let frame_size = sample_size * channels;
    if sample_size == 0 || frame_size == 0 {
        return Err(Error::InvalidWav(format!(
            "unsupported sample format {} bits, {} channels",
            format.bits, format.channels
        )));
    }
    if format.sample_rate == 0 {
        return Err(Error::InvalidWav("sample rate is zero".into()));
    }

    // First channel only.
    let mono: Vec<f32> = data
        .chunks_exact(frame_size)
        .map(|frame| decode_sample(&frame[..sample_size], format.format, format.bits))
        .collect();

    let resampled = resample_linear(&mono, format.sample_rate, SAMPLE_RATE);
    let mut out = [0.0f32; IR_SAMPLE_COUNT];
    let count = resampled.len().min(IR_SAMPLE_COUNT);
    out[..count].copy_from_slice(&resampled[..count]);
    Ok(out)
}

/// Extracts the `DATA` chunk from an ADT/GNR container.
///
/// Layout: 8-byte header, `i32` file size, then `{chunk id[4], i32 size, data}`
/// chunks (the vendor app returns the first `DATA` chunk case-insensitively).
pub fn adt_data_from_container(bytes: &[u8]) -> Result<Vec<u8>> {
    if bytes.len() < 12 {
        return Err(Error::InvalidWav("container too short".into()));
    }
    let file_size = i32::from_le_bytes(bytes[8..12].try_into().expect("4 bytes")) as usize;
    if file_size == 0 || file_size > bytes.len() {
        return Err(Error::InvalidWav(format!(
            "invalid container size {file_size} (file is {} bytes)",
            bytes.len()
        )));
    }
    let mut position = 12;
    while position < file_size {
        if position + 8 > bytes.len() {
            break;
        }
        let id = &bytes[position..position + 4];
        let size = i32::from_le_bytes(
            bytes[position + 4..position + 8]
                .try_into()
                .expect("8 bytes available"),
        );
        position += 8;
        if size < 0 || position + size as usize > bytes.len() {
            return Err(Error::InvalidWav(format!(
                "invalid chunk size {size} at offset {}",
                position - 8
            )));
        }
        if id.eq_ignore_ascii_case(b"data") {
            return Ok(bytes[position..position + size as usize].to_vec());
        }
        position += size as usize;
    }
    Err(Error::InvalidWav("no DATA chunk found".into()))
}

struct WavFormat {
    format: u16,
    channels: u16,
    sample_rate: u32,
    bits: u16,
}

fn parse_format(body: &[u8]) -> Result<WavFormat> {
    if body.len() < 16 {
        return Err(Error::InvalidWav("fmt chunk too short".into()));
    }
    let mut format = u16::from_le_bytes([body[0], body[1]]);
    let channels = u16::from_le_bytes([body[2], body[3]]);
    let sample_rate = u32::from_le_bytes(body[4..8].try_into().expect("4 bytes"));
    let bits = u16::from_le_bytes([body[14], body[15]]);
    if format == 0xFFFE && body.len() >= 26 {
        // WAVE_FORMAT_EXTENSIBLE: the real format is the first word of the
        // sub-format GUID.
        format = u16::from_le_bytes([body[24], body[25]]);
    }
    Ok(WavFormat {
        format,
        channels,
        sample_rate,
        bits,
    })
}

fn decode_sample(bytes: &[u8], format: u16, bits: u16) -> f32 {
    match (format, bits) {
        (3, 32) => f32::from_le_bytes(bytes[..4].try_into().expect("4 bytes")),
        (_, 8) => (f32::from(bytes[0]) - 128.0) / 128.0,
        (_, 16) => f32::from(i16::from_le_bytes([bytes[0], bytes[1]])) / 32768.0,
        (_, 24) => {
            let value = i32::from_le_bytes([0, bytes[0], bytes[1], bytes[2]]) >> 8;
            value as f32 / 8_388_608.0
        }
        (_, 32) => {
            i32::from_le_bytes(bytes[..4].try_into().expect("4 bytes")) as f32 / 2_147_483_648.0
        }
        _ => 0.0,
    }
}

fn resample_linear(samples: &[f32], from_rate: u32, to_rate: u32) -> Vec<f32> {
    if from_rate == to_rate || samples.is_empty() {
        return samples.to_vec();
    }
    let ratio = f64::from(from_rate) / f64::from(to_rate);
    let out_len = (samples.len() as f64 / ratio).ceil() as usize;
    (0..out_len)
        .map(|index| {
            let source = index as f64 * ratio;
            let left = source.floor() as usize;
            let fraction = (source - left as f64) as f32;
            let a = samples.get(left).copied().unwrap_or(0.0);
            let b = samples.get(left + 1).copied().unwrap_or(a);
            a + (b - a) * fraction
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn wav(channels: u16, rate: u32, bits: u16, format: u16, data: &[u8]) -> Vec<u8> {
        let block_align = channels * bits.div_ceil(8);
        let mut out = Vec::new();
        out.extend_from_slice(b"RIFF");
        out.extend_from_slice(&(36 + data.len() as u32).to_le_bytes());
        out.extend_from_slice(b"WAVE");
        out.extend_from_slice(b"fmt ");
        out.extend_from_slice(&16u32.to_le_bytes());
        out.extend_from_slice(&format.to_le_bytes());
        out.extend_from_slice(&channels.to_le_bytes());
        out.extend_from_slice(&rate.to_le_bytes());
        out.extend_from_slice(&(rate * u32::from(block_align)).to_le_bytes());
        out.extend_from_slice(&block_align.to_le_bytes());
        out.extend_from_slice(&bits.to_le_bytes());
        out.extend_from_slice(b"data");
        out.extend_from_slice(&(data.len() as u32).to_le_bytes());
        out.extend_from_slice(data);
        out
    }

    #[test]
    fn decodes_16bit_mono_and_pads() {
        let pcm: Vec<u8> = [0i16, 16384, -16384, 32767]
            .iter()
            .flat_map(|sample| sample.to_le_bytes())
            .collect();
        let samples = wav_to_ir_samples(&wav(1, 44_100, 16, 1, &pcm)).unwrap();
        assert_eq!(samples[0], 0.0);
        assert_eq!(samples[1], 0.5);
        assert_eq!(samples[2], -0.5);
        assert!((samples[3] - 0.999_969_5).abs() < 1e-6);
        assert!(samples[4..].iter().all(|&s| s == 0.0));
    }

    #[test]
    fn takes_first_channel_of_stereo() {
        let pcm: Vec<u8> = [1000i16, -1000, 2000, -2000]
            .iter()
            .flat_map(|sample| sample.to_le_bytes())
            .collect();
        let samples = wav_to_ir_samples(&wav(2, 44_100, 16, 1, &pcm)).unwrap();
        assert_eq!(samples[0], 1000.0 / 32768.0);
        assert_eq!(samples[1], 2000.0 / 32768.0);
    }

    #[test]
    fn resamples_48k_to_44k() {
        let pcm: Vec<u8> = (0..1000i16)
            .flat_map(|sample| sample.to_le_bytes())
            .collect();
        let samples = wav_to_ir_samples(&wav(1, 48_000, 16, 1, &pcm)).unwrap();
        // 1000 samples @ 48k -> ~919 @ 44.1k, then padded with zeros.
        assert!(samples[900] > 0.0);
        assert_eq!(samples[950], 0.0);
        assert_eq!(samples[IR_SAMPLE_COUNT - 1], 0.0);
    }

    #[test]
    fn rejects_invalid_wav() {
        assert!(wav_to_ir_samples(b"not a wav").is_err());
        assert!(wav_to_ir_samples(b"RIFF\x00\x00\x00\x00WAVE").is_err());
    }

    #[test]
    fn extracts_adt_data_chunk() {
        let mut container = Vec::new();
        container.extend_from_slice(b"mooerst\0");
        let payload = vec![0xABu8; 10_240];
        let info = b"infodata";
        let total = 12 + 8 + info.len() + 8 + payload.len();
        container.extend_from_slice(&(total as i32).to_le_bytes());
        container.extend_from_slice(b"info");
        container.extend_from_slice(&(info.len() as i32).to_le_bytes());
        container.extend_from_slice(info);
        container.extend_from_slice(b"data");
        container.extend_from_slice(&(payload.len() as i32).to_le_bytes());
        container.extend_from_slice(&payload);

        assert_eq!(adt_data_from_container(&container).unwrap(), payload);
        assert!(adt_data_from_container(&container[..20]).is_err());
    }

    #[test]
    fn samples_round_trip() {
        let samples = [0.5f32, -0.25, 1.0];
        let bytes = samples_to_bytes(&samples);
        assert_eq!(bytes.len(), 12);
        let back: Vec<f32> = bytes
            .as_chunks::<4>()
            .0
            .iter()
            .map(|chunk| f32::from_le_bytes(*chunk))
            .collect();
        assert_eq!(back, samples);
    }

    #[test]
    fn wav_export_round_trips() {
        let mut samples = [0.0f32; IR_SAMPLE_COUNT];
        samples[0] = 1.0;
        samples[1] = 0.5;
        samples[100] = -0.25;
        let decoded = wav_to_ir_samples(&ir_samples_to_wav(&samples)).unwrap();
        assert_eq!(decoded, samples);
    }
}
