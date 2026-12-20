# Reverse Engineering Workspace

Folder khusus untuk kegiatan reverse engineering pada proyek ini.

## Struktur

| Folder       | Kegunaan                                                        |
| ------------ | --------------------------------------------------------------- |
| `artifacts/` | File target asli (binary, firmware, APK, dump, dsb.)             |
| `extracted/` | Hasil ekstraksi/decoding (string, section, resource, source)     |
| `notes/`     | Catatan analisis, temuan, hipotesis, alur eksekusi               |
| `scripts/`   | Script bantu (python, rust, shell) untuk parsing/otomasi         |
| `reports/`   | Laporan akhir, diagram, ringkasan hasil analisis                 |

## Tips

- Jangan menyimpan target berukuran besar atau rahasia di git; tambahkan ke `.gitignore` bila perlu.
- Simpan hash (sha256) file target di `notes/` agar versi yang dianalisis terlacak.
- Beri nama file di `extracted/` sesuai asalnya, mis. `libame200_proguard_decompiled/`.

## Hasil analisis (AME 200 Pro Studio v1.3.8)

| Dokumen | Isi |
| --- | --- |
| `notes/01-overview.md` | Identitas target, arsitektur Electron, daftar IPC |
| `notes/02-usb-protocol.md` | Protokol HID: framing, CRC, semua perintah & event |
| `notes/03-preset-data-model.md` | Preset 852 byte, struktur efek, file `.ame200pro`/`.ameprobk` |
| `notes/04-device-settings.md` | Struct setting perangkat 94 byte |
| `notes/05-ir-adt-nam.md` | IR WAV, ADT/GNR, konversi NAM |
| `notes/06-firmware-update.md` | Format `.mr`, isi firmware, alur update |
| `notes/07-catalogs.md` | 71 efek, 99 amp, 56 kabinet, 11 mic |
| `notes/08-binaries-and-artifacts.md` | Installer, nam_to_adt_cli, hash |
| `notes/09-hardware-verification.md` | Verifikasi protokol di perangkat nyata (firmware V1.3.7) |
| `reports/final-report.md` | Ringkasan lengkap + implikasi port Tauri |

Script bantu: `scripts/extract_catalogs.py` (katalog renderer -> JSON) dan
`scripts/protocol_reference.py` (implementasi protokol + self-test).

