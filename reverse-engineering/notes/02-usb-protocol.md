# 02 - Protokol USB HID

Sumber: `out/main/index.js` (iHID, iParse, iUsbHelper, iUsb, renderEventMap) dan
`scripts/protocol_reference.py` (implementasi referensi yang sudah lulus self-test).

## Perangkat USB

| Mode | VID | PID | Catatan |
| --- | --- | --- | --- |
| Normal | `0x0483` (1155) | `0x0004` (4) | STMicroelectronics; dipakai `find-device` |
| Bootloader | `0x0483` | `0x570F` (22275) | `find-boot-device`; dipakai saat update firmware |

`node-hid` membuka perangkat berdasarkan `path` (bukan VID/PID). Aplikasi mencari
path lewat `HID.devices()` yang cocok dengan VID/PID di atas.

## Framing HID

- Report size 64 byte.
- Tulis (host -> device): `[0x00 (report id), n, ...n byte]`, maksimum 63 byte payload
  per frame; paket yang lebih panjang dipecah (`Math.ceil(len/63)` frame).
- Baca (device -> host): report pertama diawali 1 byte panjang valid, lalu byte-byte data.

## Format paket

```
AA 55 | len_lo len_hi | identify | function | data[len-2] | crc_hi crc_lo
```

- `len` = panjang `identify + function + data`.
- `identify`: `0x0B` untuk PC/USB, `0x0A` untuk BLE.
- `function`: kode perintah/event (tabel di bawah).
- CRC: polinomial `0x1021`, init `0x0000`, tanpa refleksi, XOR akhir `0xFFFF`,
  dihitung atas `len_lo..byte data terakhir`, dikirim big-endian.
  (Setara CRC-16/XMODEM lalu di-XOR `0xFFFF`; check "123456789" = `0xCE3C`.)
- Parser: mencari marker `AA 55`, membaca length, identify, function, data,
  memvalidasi CRC; bila CRC salah buffer resync ke marker berikutnya.

Contoh paket jadi (cmd lock): `aa5503000b4300b943`.

## Perintah host -> device (function)

| Kode | Nama di app | Payload | Keterangan |
| --- | --- | --- | --- |
| `0x00` | get version (bootloader) | - | dipakai saat update firmware |
| `0x01` | save-preset | `index u8 + name[28]` | simpan preset |
| `0x02` | set-current-preset-index | `index u8` | pindah preset |
| `0x04` | add-new-effect | `effect[68]` | tambah efek |
| `0x05` | set-effect-status | `index u8, status u8` | on/off efek |
| `0x06` | delete-effect | `index u8` | hapus efek |
| `0x07` | set-effect-position | `from u8, to u8` | urut ulang chain |
| `0x08` | set-effect-param | `index, param, 0, 0, f32` | ubah parameter |
| `0x09` | change-effect | `index, 0, effect_index u16, effect[68]` | ganti jenis efek |
| `0x0A` | change-amp-mode | `index, 0,0,0, effect[68]` | ganti model amp |
| `0x0B` | change-cab-mode | `index, param, 0,0, f32` | ganti kabinet |
| `0x0C` | change-mic | `index, param, 0,0, f32` | ganti mikrofon |
| `0x0D` | set-global-bpm | `f32 bpm mentah` | BPM global |
| `0x18` | usb-record-left-volume | `f32 0..1` | nilai UI /100 |
| `0x19` | usb-record-right-volume | `f32 0..1` | |
| `0x1C` | usb-playback-left-volume | `f32 0..1` | |
| `0x1D` | usb-playback-right-volume | `f32 0..1` | |
| `0x25` | set-preset-bpm | `f32` | BPM preset |
| `0x26` | global-bpm-status | `0/1` | |
| `0x27` | global-cab | `0/1` | |
| `0x2A` | reset-device | `[0]` | factory reset |
| `0x2F` | set-preset-name | `index + name[28]` | |
| `0x35` | set-language | `0/1` (zh/en) | |
| `0x37` | remove-ir / remove-adt | `index` / `20+index` | |
| `0x38` | IR/ADT transfer | `frame u8, position u8, ...data` | lihat alur transfer |
| `0x3A` | get-IR/ADT data | `index u8, frame u8` | |
| `0x3B` | import-preset | `index, 0,0,0, preset[852]` | |
| `0x3C` | import-system-setting | `setting[...]` | restore backup |
| `0x3D` | reset setelah setting | - | |
| `0x43` | lock/unlock device | `0=lock, 1=unlock` | saat backup/restore |
| `0x44` | render-is-ready | `[0]` | UI siap |
| `0x46` | ctrl function state | `state u8` | 1 tempo, 2 tuner, 3 looper, 4 drum |
| `0x47` | ctrl effect state | `u16 mask` | 12 efek |
| `0x80` | get-current-preset | - | jawab `0x80` |
| `0x81` | get-preset-by-index | `index u8` | jawab `0x2D` (45) |
| `0x82` | get-device-setting | - | jawab `0x82` (130) |
| `0x83` | get-preset-list-entry | `index u8` | jawab `0x2F` (47) |
| `0x87` | get-device-version-info | - | jawab `0x87` (135), string versi |
| `0x88` | toggle-device-status | `[1]` | dipakai sebelum update firmware |
| `0x89` | get-ir-name-by-index | `index u8` | jawab `0x89` (137) |
| `0xFF` | selesai update firmware | `[0]` | akhir flashing |

## Event device -> host (function)

Peta `renderEventMap` di main process (diteruskan ke renderer):

| Kode | Event | Isi |
| --- | --- | --- |
| 1 | `preset-save` | `index u8, name[28]` |
| 2 | `current-preset-index-change` | `index` |
| 3 | `device-setting-save` | - |
| 4 | `current-preset-effect-add` | struct efek 68 byte |
| 5 | `current-preset-effect-status-change` | `index, status` |
| 6 | `current-preset-effect-remove` | `index` |
| 7 | `current-preset-effect-position-change` | `from, to` |
| 8 | `current-preset-effect-param-change` | `index, param, f32 @offset 4` |
| 9 | `current-preset-effect-replace` | `index, effect_type u16 @2, struct @4` |
| 10 | `current-preset-effect-amp-mode-change` | `index, struct @4` |
| 11 | `current-preset-effect-cab-mode-change` | `index, param, f32 @4` |
| 12 | `current-preset-effect-mic-mode-change` | `index, param, f32 @4` |
| 13 | `device-setting-global-bpm-value-change` | `f32` diskalakan 40..260 |
| 14 | `device-drummer-bpm-change` | `f32` diskalakan 40..260 |
| 15 | `device-drummer-volume-change` | `f32` diskalakan 0..100 |
| 17 | `device-drummer-status-change` | `f32` |
| 19 | `device-drummer-style-change` | `f32` diskalakan 0..50 |
| 20 | `device-looper-status-change` | `u8`: NONE, REC, PLAY, DUB, STOP, CLEAR |
| 21/22 | looper playback/record volume | `f32` 0..100 |
| 24/25 | USB record L/R volume | `f32` 0..100 |
| 28/29 | USB playback L/R volume | `f32` 0..100 |
| 32 | `device-volume-change` | `u16` |
| 37 | `device-bpm-change` | `f32` 40..260 |
| 38 | `device-setting-global-bpm-status-change` | `u8` |
| 39 | `device-setting-global-cab-change` | `u8` |
| 45 | (respons preset) | data preset, 4 byte awal dibuang |
| 47 | (respons nama preset) | `[index?] + name` |
| 51 | CPU occupancy | `data[0]` persen |
| 53 | `device-setting-language-change` | `u8` |
| 56 | (ACK transfer IR/ADT) | |
| 58 | (frame data IR/ADT) | |
| 65 | (hasil import preset) | |
| 66 | (hasil import setting) | |
| 67 | `device-status-change` | `u8`; 0 = sibuk, 1 = siap |
| 69 | `current-preset-effect-exp-param-change` | seperti 8 |
| 70/71 | `device-setting-ctrl-function/effect-change` | `u8` / `u16` |
| 128 | (data preset aktif) | 852 byte |
| 130 | (data setting) | 94 byte |
| 135 | (versi firmware) | string, mis. `V1.3.8` |

Catatan: kode 45/47/51/56/58/65/66/128/130/135 ditunggu lewat `createReadPromise(event)`
(once listener `device-event-<n>`); event lain langsung diteruskan ke renderer.

## Alur transfer IR / ADT (function 56)

Ruang frame dibagi dua: IR memakai frame 0..17, ADT 18..39.

- IR (impor): `[0, pos, name[28]]`, lalu `[1..16, pos, 512 byte]`, lalu `[17, pos]`.
  16 frame data x 512 byte = 8192 byte = 2048 float (sampel IR, lihat 05).
- ADT (impor): `[18, 20+pos, name[28]]`, lalu `[19..38, 20+pos, 512 byte]`, lalu `[39, 20+pos]`.
  20 frame x 512 byte = 10240 byte (model neural, lihat 05).
- Setiap frame ditunggu ACK (function 56) dengan timeout 5 dtk, frame terakhir 15 dtk.
- Baca (function 58) memakai urutan frame yang sama: `[index, frame]` ->
  name di frame pertama, data di frame berikutnya.

## Alur update firmware (mode bootloader)

1. `toggle-device-status` (`0x88`, `[1]`) lalu `close-device`.
2. Tunggu ±2 dtk; perangkat reboot ke bootloader `0x0483:0x570F`.
3. Buka HID bootloader; kirim `0x00 [0]` (minta versi), baca respon.
4. Kirim perintah erase (dari file firmware, lihat 06); cek respon `byte[5]==3 && byte[6]==1`.
5. Kirim data per blok: `[SEND_CMD, start_page(2 byte, reversed), 512/1024 data]`;
   cek `byte[5]==REC_CMD && byte[6]==1`.
6. Kirim `0xFF [0]`; tutup perangkat. Progress dikirim ke renderer (`update-progress`).

## Detail perilaku lain

- Nama preset/IR/ADT: field ASCII maksimum 28 byte, diakhiri NUL.
- Volume audio USB dikirim sebagai float `nilai/100`.
- BPM dipertukaran ternormalisasi `(bpm-40)/(260-40)`: renderer mengirim
  `BPM_TO_FLOAT(bpm)` untuk `set-global-bpm` (cmd 13) dan `set-preset-bpm` (cmd 37),
  dan event BPM dari device diskalakan kembali ke 40..260 (lihat 03/04).
- Nilai parameter efek selalu float ternormalisasi 0..1 (lihat 03).

## Perilaku request/response aplikasi asli (analisa ulang)

Dari `out/main/index.js` (Electron main) dan `app-renderer-app-slice.js`:

- `createReadPromise(event)` memasang listener `once("device-event-<event>")`
  **per request** dan default tanpa timeout. Karena EventEmitter memanggil
  semua listener untuk satu event, satu respons perangkat menyelesaikan
  **semua** promise yang menunggu event yang sama sekaligus.
- Pindah preset di UI: kirim `0x02 [index]` (tanpa menunggu balasan), lalu
  `0x80` untuk membaca preset aktif. Event `current-preset-index-change`
  (function 2) memicu refresh tambahan yang **di-debounce 100 ms** dengan
  loader, bukan langsung.
- Tidak ada jalur yang menampilkan error timeout saat pindah preset; UI hanya
  menampilkan loader sampai data datang.

Implikasi untuk kita: dua request `0x80` bersamaan (klik + event) bisa membuat
salah satunya menunggu balasan kedua yang tidak datang. Karena itu worker kita
sekarang **menggabungkan request identik** (function + payload sama): perintah
dikirim sekali dan satu respons dibagikan ke semua pemanggil, meniru semantik
EventEmitter vendor. Refresh preset juga single-flight dan event 2 di-debounce
100 ms seperti vendor.
