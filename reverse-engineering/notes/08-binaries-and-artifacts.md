# 08 - Binari, artefak dan hash

## Installer

`AME-200 Pro_Studio_V1.3.8_Win_Setup.exe` - NSIS (UAC, nsDialogs, nsis7z, StdUtils,
System, nsExec, WinShell). Payload aplikasi: `$PLUGINSDIR/app-64.7z` (83.302.503 byte)
berisi direktori aplikasi Electron lengkap. `$R0` = uninstaller.
Tidak ditemukan driver USB tambahan di installer; perangkat memakai HID bawaan
Windows (VID/PID ST). Instalasi menaruh app di Program Files dan firmware di
`resources/app.asar.unpacked/resources/`.

## Hash SHA-256

| Artefak | SHA-256 |
| --- | --- |
| Installer setup | `afefa0f9f2cfd79e3153bdae67d6a57f299303538a08b7b201d99eadaa03132e` |
| `app-64.7z` | `4d9631a64a2f05be96a6204ec5472902b4a9b955d1ee636780180d5ad8e788a1` |
| `app.asar` | `d11c46f75e9c3614862c6d2c33f01097dd1e33188374b9e9028d1b452a81a674` |
| `out/main/index.js` | `51eb233d845dd2c6ca4eb84926d644a2ce37b6da13d6501f6970696c0a120b41` |
| `out/renderer/assets/index-D_h6bSgy.js` | `1e0afeded83177c6e6c83a3df098d6a2c962a5399095708d56ea704f9606860b` |
| `nam_to_adt_cli.exe` | `80604d05e7ec7669742805c39b104101ec2787908e94ff8cba6345c3fb718d64` |
| `AME-200.mr` | `2c872c82928f9b545ec8f5391f27a0a3d2242639677f6b5993e74df255d6e5bd` |
| firmware blok 0 | `aa01382d6d16ca56788fc11ef28ef67a9477a8c9d24171ad8052853f522cc41a` |
| firmware blok 1 | `adc473549b5aa953395e63a3cec108bf401784761d659f02691ad92e3bbf1a42` |

## `nam_to_adt_cli.exe`

- PE32+ console x64, 8 section, 3.540.992 byte, tanpa simbol.
- Dibuka di REA dengan provider Hopper (`open_binary`).
- 6363 prosedur, 1175 string (inventaris provider).
- Fungsi penting:
  - `sub_14006bea0` - serializer GNR (magic `mooerst\0`, chunk `info` + `data`).
  - `sub_14006c4d0` - caller serializer; menyiapkan struct model
    (u32, u16, u16, u32, u32, u32, std::string) + 2560 float bobot,
    lalu memanggil serializer dan menulis file.
  - Error GNR: "GNR file is too large", "Internal GNR serialization size mismatch",
    "GNR device ID is too large", "Cannot create/write GNR file",
    "Cannot write a non-finite GNR parameter".
- Loader NAM: mendukung arsitektur `WaveNet`, `SlimmableWavenet`, `A2FastModel`,
  `ContainerModel`; pesan konfigurasi JSON (`layers`, `head`, `kernel_sizes`,
  `dilations`, `condition_size`, `channels`, `head_size`, ...).
- Penggunaan: `nam_to_gnr_cli --input model.nam --output model.gnr`.
- Tidak ada simbol yang menunjukkan perangkat keras; murni konversi model.

## Struktur paket aplikasi

```
AME-200 Pro Studio.exe        Electron shell
resources/
  app.asar                    kode aplikasi (main, preload, renderer)
  app.asar.unpacked/
    node_modules/node-hid/... binari node-hid per platform
    resources/AME-200.mr      firmware perangkat
    resources/version.txt     {"version":"v1.3.8"}
    resources/icon.png
  app-update.yml              update feed http://127.0.0.1:12580
  elevate.exe
```

## Catatan keamanan / perilaku

- `sandbox:false` pada BrowserWindow; preload hanya mengekspos API
  `@electron-toolkit/preload` (tanpa `nodeIntegration`).
- Main process membuka perangkat HID via `node-hid` tanpa driver tambahan.
- Update feed mengarah ke localhost (`http://127.0.0.1:12580`) - konfigurasi build
  internal/khusus, bukan server publik.
- String firmware berasal dari target dan diperlakukan sebagai data, bukan instruksi.
