# Brainstorming: CLI untuk MCP (AI membuat preset)

Tanggal: 2026-12-21
Status: keputusan fitur awal sudah disepakati; implementasi awal ada di `crates/ame-cli`.

## Tujuan

Membuat CLI yang bisa dipakai server MCP, sehingga AI bisa:
- membaca keadaan perangkat (preset aktif, daftar preset, model yang tersedia),
- membuat/mengubah preset sendiri (efek, urutan, parameter),
- mengambil contoh data (sample record) untuk dianalisa,
- dan menulis hasilnya ke perangkat / file `.ame200pro`.

Prinsip: AI tidak boleh menebak-nebak format biner. CLI harus menyediakan
level tinggi (nama model, nilai parameter dalam satuan UI) dengan validasi,
plus akses mentah untuk eksplorasi.

## Yang sudah ada di repo

- `crates/ame-protocol`: HID transport, packet/CRC, model preset (852 byte,
  12 slot efek x 68 byte, 15 parameter float ter-normalisasi), settings,
  IR/ADT, backup, firmware.
- `crates/ame-probe`: CLI eksperimen (`info`, `current`, `preset`, `names`,
  `backup`, `restore`, `dump`, `write-preset`, `param`, `save`, IR/ADT,
  firmware, `raw`).
- Katalog lengkap (amp/cab/efek), termasuk nama asli dari manual
  (`src/catalogs/manual_tone_settings.json`).
- Aplikasi Tauri + UI faceplate.

`ame-probe` adalah alat debug, bukan CLI publik: outputnya untuk manusia,
argumennya belum stabil, dan tidak ada kontrak JSON.

## Kandidat fitur

### Baca
- Info perangkat + firmware.
- Preset aktif / preset per slot (0..199), daftar 200 nama.
- Settings perangkat (100 byte, termasuk index preset aktif).
- Daftar IR/ADT + status slot.
- Backup penuh ke JSON.
- Dump preset ke file `.ame200pro`.

### Tulis
- Tulis preset ke slot (`0x3B` import preset) dari file atau dari JSON spesifikasi.
- Ubah nama preset / BPM.
- Tambah, hapus, ganti, pindah efek pada preset aktif (`0x04`/`0x01`/`0x0A`/`0x07`...).
- Ubah parameter efek.
- Simpan preset aktif ke slot.
- Import/remove IR/ADT (opsional).
- Restore backup (opsional, destruktif).

### Sample record
- Belum jelas maksudnya: bisa berarti merekam audio dari USB audio perangkat,
  atau mengambil "record" data mentah (preset/settings/efek) sebagai contoh.
- USB audio: perangkat punya jalur USB wet/dry + playback (terlihat di
  settings). Merekam butuh ALSA/PipeWire (`arecord`/`pw-record`) dan jalur
  audio yang aktif.

### Untuk AI / MCP
- Output JSON yang stabil (schema), plus mode ringkas untuk manusia.
- `--json` di semua subcommand; error juga JSON di stderr.
- Kode keluar yang bermakna.
- Tanpa prompt interaktif.
- Validasi: nama model / index, jumlah efek, rentang parameter, urutan.
- Idempoten: `preset set --slot 3 --file x` bisa diulang.

## Keputusan

- Binary: **`ame-cli`** di workspace (`crates/ame-cli`), parsing argumen pakai **clap**.
- Cakupan awal: preset baca/tulis, settings perangkat, IR/ADT, backup/restore.
  Firmware flashing **tidak** masuk cakupan.
- "Sample record" = **rekam audio USB** dari AME 200 Pro ke WAV
  (`record --out file.wav --seconds N`).
- Output: **JSON saja** di stdout; error sebagai `{"error": ...}` di stderr.
- MCP server menyusul; CLI dulu.
- Komunikasi: **langsung HID** (`ame-protocol`), tidak lewat aplikasi Tauri.
- Keamanan tulis: slot eksplisit untuk preset; `--yes` untuk operasi destruktif
  (restore); otomatis menyimpan slot lama ke `.ame-backups/` sebelum ditimpa
  (`--no-backup` untuk melewati).
- Input preset: **JSON level tinggi** (nama model + nilai UI) atau file
  `.ame200pro`; `--dry-run` memvalidasi spec tanpa menyentuh perangkat.
- Tidak ada mode mock; validasi tanpa hardware lewat `--dry-run`.

## Desain awal yang diusulkan (belum final)

```
ame <command> [options]

ame info [--json]
ame presets list [--json]
ame preset get [--slot N | --current] [--json]
ame preset set --slot N --file <json|ame200pro>
ame preset dump --slot N --out file.ame200pro
ame effects add --preset <slot> --effect <index|name> [--at POS]
ame effects move --preset <slot> --from A --to B
ame effects param --preset <slot> --effect N --param P --value V
ame settings get|set ...
ame ir list|import|export|remove
ame adt list|import|export|remove
ame backup export|restore <file>
ame raw --function 0x80 --data ...
```

Spesifikasi preset level tinggi (JSON) kira-kira:
```json
{
  "name": "AI Lead",
  "bpm": 120,
  "effects": [
    { "model": "Green Drive", "params": { "Drive": 6.0, "Tone": 4.0, "Level": 5.0 } },
    { "model": "JMC800 Higain", "params": { "Presence": 5.0 } },
    { "model": "Cave", "params": { "Time": 5.0, "Mix": 2.2 } }
  ]
}
```
CLI akan memetakan nama model ke index katalog dan satuan UI ke nilai
ternormalisasi perangkat.

## Pertanyaan terbuka

1. Nama dan lokasi binary baru? (`ame`, `ame-cli`, atau perluas `ame-probe`)
2. Cakupan fitur: preset saja, atau juga settings/IR/ADT/backup/firmware?
3. Maksud "sample record": rekaman audio USB, atau contoh data mentah?
4. Format output untuk AI: JSON saja, atau JSON + tabel manusia?
5. MCP server: disertakan di repo ini atau dibuat terpisah?
6. CLI bicara langsung ke perangkat (HID) atau lewat aplikasi Tauri?
7. Tingkat keamanan: apakah tulis selalu ke slot eksplisit, perlu `--yes`,
   dan otomatis backup sebelum menimpa?
8. Model input preset: JSON level tinggi saja, atau juga bytes mentah?
9. Apakah firmware flashing masuk cakupan (berisiko)?
10. Apakah perlu mode mock/offline untuk uji tanpa perangkat?
