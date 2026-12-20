# 03 - Model data preset (852 byte) & format file

Sumber: `PresetStore` (renderer), `iUsb` (main), `out/main/index.js` baris 1441+.

## Layout preset (852 byte)

| Offset | Ukuran | Isi |
| --- | --- | --- |
| 0 | 28 | Nama preset, ASCII, NUL-terminated |
| 28 | 4 | BPM preset, `float32 LE` ternormalisasi `(bpm-40)/(260-40)` |
| 32 | 1 | `effectNum` (jumlah efek aktif, 0..12) |
| 33 | 3 | padding |
| 36 | 12 x 68 | Array efek (selalu 12 slot; slot >= effectNum di-nol-kan) |

Total: `36 + 12*68 = 852`.

## Layout satu efek (68 byte)

| Offset | Ukuran | Isi |
| --- | --- | --- |
| 0 | 2 | `effectIndex` (`u16 LE`, nilai FxIndex, lihat 07) |
| 2 | 1 | `effectParamNum` (jumlah parameter efektif) |
| 3 | 1 | `effectStatus` (1 = on) |
| 4 | 1 | `effectSubStatus` |
| 5 | 3 | tidak dipakai (di-nol-kan) |
| 8 | 15 x 4 | `effectParamVal[15]`, `float32 LE` ternormalisasi 0..1 |

Konstanta di main process: `PRESET_DATA_SIZE=852`, `EFFECT_SIZE=68`, `EFFECT_OFFSET=36`,
`EFFECT_PARAM0_OFFSET=8`, `PRESET_VERSION=1`.

## Normalisasi nilai parameter

Device menyimpan float 0..1 untuk setiap parameter:

```
float = (nilai_UI - min) / (max - min)      // FxParamValToEffectParamVal
nilai_UI = min + float * (max - min)
```

`min`/`max`/`step`/`type` per parameter berasal dari katalog efek (lihat 07).
Tipe khusus di UI: `ratio`, `mic` (indeks MIC_TYPE), `bpm` (enum), `type` (enum),
`mode` (boolean), `ms`.

## Ruang indeks amp / kabinet

- Amp: 99 model (`AMP_TYPE_LIST`) + 10 slot ADT = 109 entri.
  `float = index / (99 + 10 - 1) = index / 108`.
- Kabinet: 56 model (`CAB_TYPE`) + 20 slot IR = 76 entri.
  `float = index / (56 + 20 - 1) = index / 75`.
- Amp+Cab (FxIndex 1500): param[0]=amp, param[7]=kabinet, param[13]=mic.
- Amp (1501): param[0]=amp. Cab (1502): param[0]=kabinet.
- Migrasi preset lama (versi 0): nilai amp `index/98` dikali 98 lalu dibagi 108
  (`migrateOldPreset`, hanya untuk effectIndex 1500/1501).

## File preset lokal (`.ame200pro`)

```
852 byte data preset + u32 LE versi (1)
```

- Versi tidak ada (852 byte) = format lama (v0) -> dimigrasikan saat impor.
- `parsePresetBuffer` menerima 852 atau 856 byte.
- Disimpan di `<appData>/local_preset/`, nama file = nama preset + `.ame200pro`.

## Backup penuh (`.ameprobk`)

JSON (file `AME200-PRO-BACKUP-<tanggal>.ameprobk`):

```json
{
  "version": 1,
  "presetList": [[852 byte] x 200],
  "irList":   [{"status": 0|1, "buffer": [float x 2048], "name": "..."} x 20],
  "adtList":  [{"status": 0|1, "buffer": [byte x 10240], "name": "..."} x 10],
  "config":   [94 byte setting perangkat]
}
```

Backup tanpa `version` = format lama; saat impor preset diproses sebagai versi 0
(migrasi amp). Restore: preset 0..199, IR 0..19, ADT yang status=1, lalu
`import-system-setting` (cmd `0x3C`) + reset (`0x3D`). Device di-`lock` selama proses.
Jumlah preset perangkat: 200 (`MAX_PRESET_COUNT`).

## Alur data preset

- Baca preset aktif: cmd `0x80` -> event 128 -> 852 byte -> `parsePreset`.
- Baca preset ke-i: cmd `0x81 [i]` -> event 45 -> `data[4..]` (852 byte).
- Tulis preset: cmd `0x3B [i,0,0,0, ...852 byte]` -> event 65.
- Simpan preset aktif: cmd `0x01 [i, name[28]]` -> event 1.
- Nama preset: cmd `0x2F [i, name[28]]`.
- Daftar nama: cmd `0x83 [i]` -> event 47 (200 kali).
