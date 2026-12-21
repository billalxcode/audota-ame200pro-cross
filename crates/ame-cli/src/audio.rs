//! USB audio capture from the AME 200 Pro into a WAV file.

use std::sync::{Arc, Mutex};
use std::time::Duration;

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use serde_json::{Value, json};

/// Records the pedal's USB audio input for `seconds` and writes 16-bit PCM.
pub fn record_wav(out: &str, seconds: f32, device_name: Option<&str>) -> Result<Value, String> {
    let host = cpal::default_host();
    let device = pick_device(&host, device_name)?;
    let name = device.name().map_err(|error| error.to_string())?;
    let supported = device
        .default_input_config()
        .map_err(|error| error.to_string())?;
    let sample_format = supported.sample_format();
    let config: cpal::StreamConfig = supported.into();
    let channels = config.channels;
    let sample_rate = config.sample_rate.0;

    let captured: Arc<Mutex<Vec<f32>>> = Arc::new(Mutex::new(Vec::new()));
    let sink = Arc::clone(&captured);
    let error_fn = |error| eprintln!("audio stream error: {error}");

    let stream = match sample_format {
        cpal::SampleFormat::F32 => device.build_input_stream(
            &config,
            move |data: &[f32], _| {
                if let Ok(mut buffer) = sink.lock() {
                    buffer.extend_from_slice(data);
                }
            },
            error_fn,
            None,
        ),
        cpal::SampleFormat::I16 => device.build_input_stream(
            &config,
            move |data: &[i16], _| {
                if let Ok(mut buffer) = sink.lock() {
                    buffer.extend(data.iter().map(|&v| f32::from(v) / 32768.0));
                }
            },
            error_fn,
            None,
        ),
        cpal::SampleFormat::U16 => device.build_input_stream(
            &config,
            move |data: &[u16], _| {
                if let Ok(mut buffer) = sink.lock() {
                    buffer.extend(data.iter().map(|&v| (f32::from(v) - 32768.0) / 32768.0));
                }
            },
            error_fn,
            None,
        ),
        format => return Err(format!("unsupported sample format {format:?}")),
    }
    .map_err(|error| error.to_string())?;

    stream.play().map_err(|error| error.to_string())?;
    std::thread::sleep(Duration::from_secs_f32(seconds.clamp(0.1, 600.0)));
    drop(stream);

    let samples = captured
        .lock()
        .map_err(|_| "audio buffer poisoned".to_string())?;
    write_wav(out, &samples, sample_rate, channels)?;
    Ok(json!({
        "ok": true,
        "path": out,
        "device": name,
        "seconds": seconds,
        "sampleRate": sample_rate,
        "channels": channels,
        "frames": samples.len() / usize::from(channels),
    }))
}

fn pick_device(host: &cpal::Host, wanted: Option<&str>) -> Result<cpal::Device, String> {
    let devices = host
        .input_devices()
        .map_err(|error| error.to_string())?
        .collect::<Vec<_>>();
    let names = devices
        .iter()
        .filter_map(|device| device.name().ok())
        .collect::<Vec<_>>()
        .join(", ");

    if let Some(wanted) = wanted {
        let needle = wanted.to_lowercase();
        return devices
            .into_iter()
            .find(|device| {
                device
                    .name()
                    .map(|name| name.to_lowercase().contains(&needle))
                    .unwrap_or(false)
            })
            .ok_or_else(|| format!("no input device matching {wanted:?}; found: {names}"));
    }

    // Prefer the pedal over the laptop microphone.
    let pedal = devices.iter().position(|device| {
        device
            .name()
            .map(|name| {
                let lower = name.to_lowercase();
                lower.contains("ame") || lower.contains("200 pro") || lower.contains("mooer")
            })
            .unwrap_or(false)
    });
    if let Some(index) = pedal {
        return Ok(devices.into_iter().nth(index).expect("index from position"));
    }
    host.default_input_device()
        .ok_or_else(|| format!("no input device; found: {names}"))
}

fn write_wav(path: &str, samples: &[f32], sample_rate: u32, channels: u16) -> Result<(), String> {
    let data_len = (samples.len() * 2) as u32;
    let mut out = Vec::with_capacity(44 + samples.len() * 2);
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&(36 + data_len).to_le_bytes());
    out.extend_from_slice(b"WAVEfmt ");
    out.extend_from_slice(&16u32.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes()); // PCM
    out.extend_from_slice(&channels.to_le_bytes());
    out.extend_from_slice(&sample_rate.to_le_bytes());
    let byte_rate = sample_rate * u32::from(channels) * 2;
    out.extend_from_slice(&byte_rate.to_le_bytes());
    out.extend_from_slice(&(channels * 2).to_le_bytes());
    out.extend_from_slice(&16u16.to_le_bytes());
    out.extend_from_slice(b"data");
    out.extend_from_slice(&data_len.to_le_bytes());
    for &sample in samples {
        let value = (sample.clamp(-1.0, 1.0) * 32767.0) as i16;
        out.extend_from_slice(&value.to_le_bytes());
    }
    std::fs::write(path, out).map_err(|error| error.to_string())
}
