# Laporan Reverse Engineering - AME 200 Pro Studio v1.3.8

Tanggal: 2026-12-20
Target: `AME-200 Pro_Studio_V1.3.8_Win_Setup.exe` (Electron) + `nam_to_adt_cli.exe`
+ firmware `AME-200.mr`
Metode: analisis statis (asar unpack, renderer JS, REA/Hopper untuk PE x64,
parsing firmware, entropi/string), tanpa menjalankan aplikasi atau perangkat.

## 1. Ringkasan eksekutif

- Aplikasi aslinya adalah **Electron + Vue 3** (bukan aplikasi native), dengan semua
  komunikasi perangkat di main process memakai **node-hid**.
- Perangkat adalah perangkat audio gitar "AME 200 Pro" berbasis teknologi **Mooer**
  (tag firmware `Mooer_TAG`, format update `.mr`). USB HID `0x0483:0x0004`
  (STMicroelectronics), bootloader `0x0483:0x570F`.
- Protokolnya **paket biner kustom** di atas HID report 64 byte:
  `AA 55 | len | identify | function | data | CRC16`. Berhasil direkonstruksi penuh
  dan diimplementasikan ulang dengan self-test
  (`scripts/protocol_reference.py`).
- Model data utama: **preset 852 byte** berisi nama, BPM, dan 12 slot efek
  (masing-masing 68 byte: indeks, status, 15 parameter float ternormalisasi).
- Ada **71 efek**, **99 model amp**, **56 kabinet**, **11 mic**, **20 slot IR**,
  **10 slot ADT** (model neural hasil training, mis. NAM), dan **200 preset**.
- Konversi NAM -> ADT dilakukan helper Windows `nam_to_adt_cli.exe` yang
  menghasilkan file **GNR**; format GNR berhasil didekode (magic `mooerst\0`,
  chunk `info` + `data` 10240 byte = 2560 float = 20 frame ADT).
- Firmware perangkat (`.mr`) berisi dua blok: MCU utama ARM Cortex-M (USB audio,
  protokol HID, v1.3.8) dan firmware modul audio Bluetooth (v1.0.0, berisi AT command).

## 2. Sumber bukti

| Bukti | Lokasi |
| --- | --- |
| Main process (driver USB, firmware, IPC) | `extracted/app-asar/out/main/index.js` |
| Preload | `extracted/app-asar/out/preload/index.js` |
| Renderer (UI, model data, katalog) | `extracted/app-asar/out/renderer/assets/index-D_h6bSgy.js` |
| Slice kode aplikasi renderer (baris 17100+) | `extracted/app-renderer-app-slice.js` |
| Katalog JSON hasil ekstraksi | `extracted/catalogs/*.json` |
| Referensi protokol teruji | `scripts/protocol_reference.py` |
| Firmware mentah & blok | `extracted/app/resources/app.asar.unpacked/resources/AME-200.mr`, `extracted/firmware/block*.bin` |
| Asar & installer | `extracted/app/resources/app.asar`, `extracted/installer/$PLUGINSDIR/app-64.7z` |
| REA/Hopper (nam_to_adt_cli) | `open_binary` -> `sub_14006bea0`, `sub_14006c4d0` (sesi sudah ditutup) |

Catatan kepercayaan: semua temuan di bawah adalah **observasi statis** dari
artefak yang dikirim; tidak ada eksekusi perangkat/aplikasi. Bagian yang
ditandai *inferensi* belum diverifikasi pada hardware.

## 3. Arsitektur aplikasi

- Entry: `out/main/index.js`; kelas `iApp` (window, dialog, path preset lokal) dan
  `iUsb` (perangkat), registrasi IPC otomatis via decorator `@IpcHandler`.
- Renderer Vue 3 dengan store singleton manual (`SystemStore`, `DeviceSetting`,
  `PresetStore`) dan i18n zh/en.
- Data lokal di `%APPDATA%`: `app_config.json` (path simpan terakhir),
  `local_preset/*.ame200pro`.
- 60+ channel IPC; daftar lengkap di `notes/01-overview.md` dan `notes/02-usb-protocol.md`.
- `sandbox:false` tetapi `contextIsolation` aktif; preload hanya mengekspos
  `@electron-toolkit/preload`.
- Update feed: `http://127.0.0.1:12580` (generic) - konfigurasi build internal.

## 4. Protokol USB HID

```
AA 55 | len_lo len_hi | identify | function | data[len-2] | crc_hi crc_lo
identify: 0x0B PC/USB, 0x0A BLE
CRC: poly 0x1021, init 0x0000, no reflection, xorout 0xFFFF (big-endian)
```

- HID: report 64 byte; tulis `[0, n, ...n]` (maks 63 payload/frame),
  baca diawali byte panjang.
- Perintah host 0x00-0xFF dan event device (1..137) dipetakan lengkap di
  `notes/02-usb-protocol.md`.
- Transfer IR/ADT memakai `function 0x38` dengan nomor frame: IR 0..17,
  ADT 18..39, 512 byte/frame, ACK per frame.
- Update firmware lewat bootloader HID dengan file `.mr` (perintah erase/write
  dan verifikasi respon `byte[5]==REC_CMD && byte[6]==1`).

Referensi Python `scripts/protocol_reference.py` lulus self-test: pack/parse
round-trip, penolakan CRC salah + resync, paket multi-frame, nilai cek CRC
`0xCE3C` untuk "123456789".

## 5. Model data preset

| Offset | Isi |
| --- | --- |
| 0..27 | nama ASCII |
| 28 | BPM f32 ternormalisasi `(bpm-40)/220` |
| 32 | jumlah efek |
| 36 + i*68 | 12 slot efek |

Satu efek: `u16 index, u8 paramNum, u8 status, u8 subStatus, 3 pad, f32[15]`.
Nilai parameter = `(nilai-min)/(max-min)`. Amp ternormalisasi `/108`
(99 amp + 10 ADT), kabinet `/75` (56 kab + 20 IR), mic `/10`.
File lokal: 852 byte + `u32 version`. Backup: JSON `.ameprobk` berisi 200 preset,
20 IR (float), 10 ADT (byte), dan setting perangkat. Detail: `notes/03`.

## 6. Setting perangkat

Struct ±94 byte (cmd `0x82`): indeks preset aktif, bahasa, status BPM/cab global,
BPM global, drummer (bpm/volume/style/on), looper, volume USB audio, tuner,
ekspresi pedal & kalibrasi, factory reset, ctrl function/effect. Detail dan
catatan tumpang tindih offset: `notes/04`.

## 7. IR, ADT dan NAM

- IR: `.wav` di-decode 44.1 kHz, channel pertama, 2048 sampel float
  (8192 byte = 16 frame).
- ADT: model neural opaque 10240 byte (20 frame), dikirim mentah.
- File ADT/GNR: header 8 byte + ukuran + chunk (`data` diambil).
- GNR hasil konversi NAM: `mooerst\0`, `info` (metadata + string "device ID"),
  `data` 10240 byte float. Konverter: `nam_to_adt_cli.exe` (WaveNet/Slimmable/
  A2Fast) - satu-satunya bagian Windows-native yang esensial.
- Detail: `notes/05`.

## 8. Firmware

- File `AME-200.mr`: `Mooer_TAG`, produk `AME-200pro`, v0, 2 blok.
- Blok 0 (627.200 byte): Cortex-M, SP `0x20017ad8`, reset `0x080042c0`;
  "Common_Usb_Audio", "DSP ERROR", "V1.3.8".
- Blok 1 (1.519.616 byte): SP `0x20048000`, reset `0x600104d9`, entropi 7.65;
  "AME-200 Pro Audio", "V1.0.0", AT command Bluetooth.
- Update: bootloader, erase, tulis per 512 byte halaman, progress ke UI.
- Detail: `notes/06`.

## 9. Katalog efek

71 efek dalam 10 grup, 99 amp, 56 kabinet, 11 mic, plus kamus nama EN/ZH.
Contoh parameter per efek (min/max/step/tipe/unit) tersedia lengkap di
`extracted/catalogs/`. CPU usage per efek dimodelkan dan dibatasi 95.
Detail: `notes/07`.

## 10. Implikasi untuk aplikasi pengganti (Tauri, cross-platform)

Yang bisa diimplementasikan ulang dengan keyakinan tinggi:

1. **Driver USB HID**: node-hid -> crate `hidapi` di Rust; VID/PID sama;
   framing & CRC sudah spesifikasi lengkap (referensi Python teruji).
2. **Semua perintah kontrol**: preset CRUD, efek, parameter, amp/cab/mic,
   setting, backup/restore, daftar IR/ADT, lock/unlock, reset.
3. **Format preset & backup**: 852 byte + versi, `.ameprobk` JSON - identik.
4. **IR import**: decode WAV 44.1 kHz -> 2048 float.
5. **Update firmware**: parsing `.mr` + protokol bootloader; perlu hati-hati
   (risiko brick) dan sebaiknya dibatasi/konfirmasi.
6. **Katalog efek/amp/kabinet/mic/i18n** sudah diekstrak ke JSON dan bisa
   digunakan langsung.

Yang belum bisa diport langsung:

- **Konversi NAM -> ADT**: binari Windows x64 + refit neural network.
  Opsi: jalankan binary asli, atau build ulang dari sumber NAM open-source +
  serializer GNR hasil rekayasa ini, atau hanya impor ADT/GNR siap pakai.
- Detail field `info` GNR (u16/u16/u32/u32/u32 + string) belum sepenuhnya
  dipetakan maknanya; tidak dibutuhkan untuk mengirim model ke perangkat,
  hanya untuk menghasilkan GNR yang kompatibel penuh.

## 11. Pertanyaan terbuka / unknowns

- Arti byte 90 yang dibaca ganda pada setting perangkat (bug aplikasi asli?).
- Semantik `effectSubStatus` pada struktur efek (dipakai perangkat untuk apa).
- Arti `identify` BLE (0x0A) - belum ada jalur BLE di aplikasi desktop ini.
- Makna field `info` GNR (kemungkinan: tipe kepala, jumlah channel, ukuran kernel,
  versi model, dan ID perangkat) - butuh verifikasi lebih lanjut di Hopper.
- Nama/asal string "device ID" pada GNR - belum ditemukan asalnya di loader NAM.
- Perilaku perangkat nyata untuk setiap perintah (semua kesimpulan protokol
  berasal dari kode aplikasi, bukan dari sniffing USB).
- Citra blok 1 (Bluetooth) tidak dianalisis lebih dalam (berisi kode ber-entropi
  tinggi; tidak relevan untuk port aplikasi kontrol).

## 12. Peta artefak

```
reverse-engineering/
  AME-200 Pro_Studio_V1.3.8_Win_Setup.exe
  scripts/    extract_asar.py, extract_effects.py, extract_fx_index.py,
              extract_catalogs.py, protocol_reference.py
  extracted/  app/, app-asar/, effects/, catalogs/, firmware/, installer/,
              app-renderer-app-slice.js, fx_index.json
  notes/      01..08 (dokumen ini dirangkum dari notes)
  reports/    laporan ini
```
