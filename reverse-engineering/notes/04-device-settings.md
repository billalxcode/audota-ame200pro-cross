# 04 - Struktur setting perangkat (94 byte)

Sumber: `DeviceSetting` (renderer), dibaca dari respons cmd `0x82` (get-device-setting,
event 130). Disimpan dalam backup sebagai `config`.

## Layout hasil `parseSettingStruct` (yang benar-benar dijalankan)

| Offset | Tipe | Field |
| --- | --- | --- |
| 0 | u8 | `currentPresetIndex` |
| 1 | u8 | `currentLanguage` (0 = zh, 1 = en) |
| 2 | u8 | `globalBpmStatus` (0/1) |
| 3 | u8 | `drumSpeedSyncStatus` |
| 4 | f32 | `globalBpm` (ternormalisasi; UI memakai `(bpm-40)/(260-40)`) |
| 8 | f32 | `drumerBpm` (skala UI 40..200) |
| 12 | f32 | `drumeDrumVol` |
| 16 | f32 | `drumeEffectVol` |
| 20 | f32 | `drumeOn` |
| 24 | f32 | `drumeTypeList` (style) |
| 28 | f32 | `looperRecTime` |
| 32 | f32 | `looperRecordedTime` |
| 36 | f32 | `looperPlaybackVol` |
| 40 | f32 | `looperRecordVol` |
| 44 | f32 | `looperEffectVol` |
| 48 | f32 | `usbAudioWetL` (x100 di UI) |
| 52 | f32 | `usbAudioWetR` |
| 56 | f32 | `usbAudioDryL` |
| 60 | f32 | `usbAudioDryR` |
| 64 | f32 | `usbAudioPlaybackL` |
| 68 | f32 | `usbAudioPlaybackR` |
| 72 | u8 | `tunerVolume` |
| 73 | u8 | `systemCab` |
| 74 | u8 | `looperSetStatus` |
| 75 | u8 | `currentBrightness` |
| 76 | u16 | `expCalibrateHeel` |
| 78 | u16 | `expCalibrateToe` |
| 80 | u8 | `expVolPedal` |
| 81 | u8 | `expVolMax` |
| 82 | u8 | `expVolMin` |
| 83 | u8 | `expWahSwitch` |
| 84 | u8 | `expData.factoryReset` |
| 88 | u8 | `factoryReset` |
| 89 | u16 | `tunerBaseFreq` |
| 90 | u8 | `cabSw` (dibaca ulang - tumpang tindih dengan byte 90 di atas) |
| 91 | u8 | `ctrl_fun_state` |
| 92 | u16 | `ctrl_effect_state` (bitmask 16 bit, 12 efek dipakai) |

## Catatan kejanggalan (penting untuk port)

- Komentar deklarasi `_state` menyebut: `cabSw` di 91, `ctrl_fun_state` di 92,
  `ctrl_effect_state` di 93. Namun kode `parseSettingStruct` membaca
  `tunerBaseFreq` sebagai u16 di 89 (menutupi byte 90), lalu `cabSw` di byte 90,
  `ctrl_fun` di 91, dan `ctrl_effect` u16 di 92-93. Ini tumpang tindih byte 90
  dan kemungkinan bug di aplikasi asli. Untuk kompatibilitas, port harus meniru
  perilaku kode (bukan komentar), atau memverifikasi dengan perangkat nyata.
- Panjang struct yang dikirim balik device ±94 byte.

## Perintah tulis setting (host -> device)

| Setter | Cmd | Payload |
| --- | --- | --- |
| `setGlobalCabStatus` | `0x27` | `0/1` |
| `setGlobalBpmStatus` | `0x26` | `0/1` |
| `setAudioWetL/R` | `0x18`/`0x19` | `f32 nilai/100` |
| `setAudioPlaybackL/R` | `0x1C`/`0x1D` | `f32 nilai/100` |
| `setCtrlFunState` | `0x46` | `u8` (0=off; 1 tempo, 2 tuner, 3 looper, 4 drum) |
| `setCtrlEffectState` | `0x47` | `u16` bitmask |
| `setLanguage` | `0x35` | `0/1` |

Restore backup mengirim seluruh array setting: cmd `0x3C [...]` (event 66),
lalu cmd `0x3D` untuk reset.

## Event perubahan setting (device -> host)

Lihat tabel event di 02: kode 13, 24, 25, 28, 29, 38, 39, 53, 70, 71.
Nilai f32 dari device diskalakan: volume `0..100`, BPM `40..260`,
drummer BPM `40..200`, style `0..50`.

## Verifikasi hardware (2026-12-20)

Dibaca dari perangkat nyata (firmware V1.3.7): respons `0x82` ternyata **100 byte**
(bukan 94), dan 6 byte terakhir belum diketahui. Data mentah di sekitar ujung
struct: offset 84..99 =
`00 01 00 00 b8 01 01 00 00 01 00 07 01 02 01 00` - terlihat `b8 01` (= 440 Hz,
nada A standar) di offset 88-89, mendukung dugaan bahwa `tunerBaseFreq` yang
dibaca vendor di offset 89 sebenarnya bergeser satu byte. Detail:
`09-hardware-verification.md`.
