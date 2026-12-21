# 07 - Katalog efek, amp, kabinet, mic

Sumber: renderer `index-D_h6bSgy.js` (bagian aplikasi mulai baris ~17100).
Ekstraksi ulang: `python3 reverse-engineering/scripts/extract_catalogs.py`
-> `reverse-engineering/extracted/catalogs/*.json`.

## Grup efek (`group_list`, `GROUP_LIST_INDEX_MAP`)

```
0 G_OD  1 G_COMP  2 G_FILTER  3 G_NOISE_GATE  4 G_AMP_CAB  5 G_EQ
6 G_FX  7 G_DELAY  8 G_REVERB  9 G_LEVEL  10 G_AMP  11 G_CAB
```

`G_AMP` dan `G_CAB` bukan list terpisah: keduanya memakai entri dari list
`G_AMP_CAB` dengan `effect_index` 1501 (amp) / 1502 (cab), dipetakan lewat
`findGroupIndexByEffectIndex`.

## Jumlah efek per grup (total 71)

| List | Jumlah |
| --- | --- |
| `effect_od_list` | 22 |
| `effect_comp_list` | 4 |
| `effect_filter_list` | 5 |
| `effect_ng_list` | 1 |
| `effect_amp_cab_list` | 3 (AMP_CAB 1500, AMP 1501, CAB 1502) |
| `effect_eq_list` | 3 |
| `effect_fx_list` | 19 |
| `effect_delay_list` | 7 |
| `effect_reverb_list` | 6 |
| `effect_level_list` | 1 |

## Skema satu entri efek

```json
{
  "effect_group": "G_OD",
  "effect_name": "E_GREEN_DRIVE",
  "effect_index": 1103,
  "effect_param_num": 4,
  "effect_param_list": [
    { "label": "G_OD_BASS", "default": 3.5, "min": 0, "max": 10, "step": 0.1 },
    { "label": "G_OD_HIGH", "default": 5, "min": 0, "max": 10, "step": 0.1, "unit": "dB" },
    { "label": "P_AMP_CAB_MIC", "default": 0, "min": 0, "max": 10, "step": 1, "type": "mic" },
    { "label": "P_...", "enum": ["..."], "type": "type|bpm|mode|ratio|ms|mode",
      "hidden": true, "trueIndex": 13 }
  ],
  "effect_cpu_while_use": 2.5,
  "effect_cpu_break_use": 1.0,
  "reference": "Green Drive"
}
```

- Label adalah kunci i18n (diterjemahkan lewat `*_PARAM_NAME_EN/ZH`,
  `*_EFFECT_NAME_EN/ZH`, `effect_locale_zh/en`).
- Nilai parameter di perangkat selalu `(value-min)/(max-min)`.
- `hidden: true` = parameter tetap ada di struktur tetapi tidak ditampilkan.
- `trueIndex` = indeks parameter di struct 68 byte (penting karena parameter
  di-hide/di-filter di UI tanpa menggeser indeks).

## Model amp: `AMP_TYPE_LIST` (99)

```json
{ "name": "B 18 Clean", "cab_type": 2, "mic_type": 9,
  "gain": 5.6, "bass": 5, "middle": 5, "treble": 5, "presence": 5, "vonlume": 8 }
```

Dipakai saat memilih model amp: nilai template dikirim ke device lewat
`change-amp-mode` (parameter default per model). Urutan list = indeks amp yang
dipakai untuk normalisasi `/108`.

## Model kabinet: `CAB_TYPE` (56) dan mic: `MIC_TYPE` (11)

```
CAB_TYPE : Bypass, B 18 118, B14RW Portaflex 115, PC 412, 1922 212, ... (56)
MIC_TYPE : Bypass, C414, AT4060, Blue Bird, MXL 2003, KM 84, U87, NTV, MD421, SM57, SM58
```

Indeks kabinet ternormalisasi `/75`; indeks mic `/10`.

## CPU model

Setiap efek punya `effect_cpu_while_use` dan `effect_cpu_break_use` (persen).
UI menghitung perkiraan pemakaian CPU preset:

```
loop = sum(while_use) / 100
it   = sum(break_use) / 100
loop = loop / (1 - it) * 100
it   = it * 100
pemakaian = max(loop, it)
```

Efek ditandai tidak bisa dipakai bila perkiraan > `cpuLimit` (95).

Ini model perkiraan di UI; angka sebenarnya datang dari cmd `0x33` (event 51).

## File katalog hasil ekstraksi

`extracted/catalogs/` berisi juga semua kamus nama/i18n (`*_PARAM_NAME_EN/ZH`,
`*_EFFECT_NAME_EN/ZH`, `*_I18_*`, `label`, `msg`, `zh`, `en`), `MIC_TYPE`,
`CAB_TYPE`, `AMP_TYPE_LIST`, `effect_*_list`, `group_list`, enum mode
(`FILTER_MODE_ENUM`, `FX_MODE_ENUM`, `DELAY_MODE_ENUM`).

## Tone Settings dari manual

Tabel "Tone Settings" di manual resmi (AME_200_Pro_Manual_EN) memetakan
semua model ke gear aslinya, mis. katalog `JMC800 Higain` ->
"based on the Marshall JCM800". Ekstraksi: `scripts/extract_manual_tone_settings.py`
(menggunakan `pdftotext -bbox`) -> `src/catalogs/manual_tone_settings.json`
(98 amp, 55 cabinet, 67 efek + deskripsi + `basedOn`).
