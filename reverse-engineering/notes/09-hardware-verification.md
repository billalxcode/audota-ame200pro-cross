# 09 - Verifikasi di perangkat nyata

Tanggal: 2026-12-20
Perangkat: AME 200 Pro, USB HID `0483:0004` (`/dev/hidraw4`)
Firmware perangkat: **V1.3.7** (aplikasi Studio v1.3.8 membundel firmware V1.3.8)
Alat: `ame-probe` (`crates/ame-probe`), transport hidapi (hidraw), akses via udev rule.

Semua temuan di bawah adalah observasi langsung, bukan inferensi statis.

## Yang terverifikasi

| Uji | Status | Catatan |
| --- | --- | --- |
| `0x87` -> event 135 | OK | `V1.3.7` |
| `0x80` -> event 128 | OK | preset aktif, 852 byte |
| `0x81` -> event 45 | OK | `data[4..]` = 852 byte, identik dengan event 128 |
| `0x82` -> event 130 | OK | **100 byte** (lihat di bawah) |
| `0x83` -> event 47 | OK | 200 nama preset, `data[1..]` = nama |
| `0x3A` -> event 58 | OK | IR 16 frame data + frame nama; ADT 20 frame data + frame nama |
| `0x3B` -> event 65 | OK | import preset; verifikasi read-back cocok |
| `0x08` (set param) | OK | parameter aktif berubah di perangkat |
| `0x01` (save preset) | OK | preset aktif tersimpan ke slot + nama baru |
| `0x2F` (set name) | OK | hanya nama slot tersimpan yang berubah |
| Backup penuh -> restore -> backup ulang | OK | 200 preset, IR, ADT identik; config hanya beda `currentPresetIndex` |

## Temuan baru (melengkapi notes 01-08)

1. **Framing report masuk terkonfirmasi.** Byte pertama report dari hidraw adalah
   panjang valid, persis seperti asumsi parser vendor. Contoh respons versi:
   `0f aa 55 09 00 0b 87 56 31 2e 33 2e 37 00 eb 68 ...`
   (`0f` = 15 byte valid; CRC `eb 68` valid).

2. **Perintah tulis dari host tidak di-echo sebagai event.** Setelah `0x08`
   (ubah param) tidak ada event 8, setelah `0x01` (save) tidak ada event 1.
   UI harus memperbarui state secara optimistis dan memverifikasi lewat read-back,
   bukan menunggu echo.

3. **Read-back tepat setelah tulis bisa basi.** Pembacaan segera setelah
   `import-preset` pernah mengembalikan isi lama (verifikasi "MISMATCH"), padahal
   data akhirnya benar. Beri jeda/retry singkat sebelum verifikasi.

4. **Event saat ganti preset aktif:** event 67 `[0]` (sibuk), event 67 `[1]`
   (siap), lalu event 3 (device-setting-save).

5. **Struct setting perangkat panjangnya 100 byte, bukan 94.** Enam byte terakhir
   (offset 94..99) belum diketahui maknanya. Offset 0 (`currentPresetIndex`)
   terkonfirmasi: nilainya berubah mengikuti preset aktif.

6. **Offset `tunerBaseFreq` di aplikasi vendor tampak bergeser satu byte.**
   Data mentah ujung struct: offset 84..99 =
   `00 01 00 00 b8 01 01 00 00 01 00 07 01 02 01 00`.
   Di offset 88-89 ada `b8 01` = 440 Hz (nada A standar), sementara vendor membaca
   `u16` di offset 89 (hasil: 257) lalu membaca byte 90 lagi sebagai `cabSw`.
   Ini mendukung dugaan bahwa kejanggalan di notes/04 adalah bug offset.

7. **Perangkat uji tidak memakai slot IR/ADT** (semua nama `Empty`), tetapi
   pembacaan 20 slot IR (2048 float) dan 10 slot ADT (10240 byte) berjalan normal.

8. **Versi firmware berbeda**: perangkat V1.3.7, aplikasi membundel V1.3.8,
   sehingga fitur update firmware memang relevan.

## Data contoh

- Paket `lock` (self-test Rust & Python): `aa5503000b4300b943`
- Respons versi: `0f aa 55 09 00 0b 87 56 31 2e 33 2e 37 00 eb 68`
- Setting mentah 100 byte (saat preset aktif = 0):
  `000100008c2eba3e8c2eba3e9a99993e0000000000000000000000000000000000000000cdcc4c3fcdcc4c3f000000000000003f0000003f0000003f0000003f48e17a3f0000803f01010514c701e107e608016400010000b80101000001000701020100`

## Uji tulis lanjutan dan observasi keadaan perangkat

- `0x07` (set-effect-position) dengan payload `[from, to]` seperti vendor diuji
  lewat `raw 07 00 01` dan `raw 07 04 00` pada preset aktif: rantai bergeser dan
  efek di indeks `from` **hilang** (slot terakhir terisi duplikat atau kosong),
  bukan berpindah posisi. (Observasi awal; lihat uji ulang 2026-12-21 di bawah.)
- Saat perangkat sedang aktif/sibuk, satu bacaan bisa mengembalikan data tak
  konsisten (mis. `0x82` berisi potongan data preset, `0x83`/`0x81` kosong atau
  biner). Bacaan sejenis setelahnya kembali normal. Aplikasi perlu retry dan
  validasi, bukan percaya pada satu bacaan.
- Perbandingan backup penuh (awal vs setelah uji tulis): 200 preset identik
  kecuali 4 byte terakhir (offset 848..851) pada 109 slot yang berubah dari
  `00 00 00 00` menjadi `ff ff ff ff`. Bagian aktif preset (nama, effectNum,
  parameter efek yang dipakai) tidak berubah; makna 4 byte itu belum diketahui.
- Indeks preset aktif pada setting sempat berbeda dari preset yang dimuat
  (32 vs "6505 Lead") ketika perangkat sibuk; belum dipastikan penyebabnya.

## Audit perintah: aplikasi asli vs implementasi kita

Dibandingkan byte-per-byte dengan `out/main/index.js` dan slice renderer:

- **Semua payload perintah identik** dengan vendor: `0x01` `[index, name28]`,
  `0x02` `[index]`, `0x07` `[from, to]`, `0x08` `[fx, param, 0, 0, f32]`,
  `0x2F` `[index, name28]`, `0x3B` `[index, 0, 0, 0, preset852]`,
  `0x43` `[0/1]`, `0x44` `[0]`, `0x0A` `[index, 0, 0, 0, effect68]`,
  `0x0B`/`0x0C` `[index, param, 0, 0, f32]`.
  Jadi `0x07` yang merusak rantai bukan karena payload kita salah.
- Perbedaan perilaku host (bukan isi perintah):
  - Vendor **tanpa timeout**: `createReadPromise(event)` menunggu sampai event
    yang tepat tiba; saat perangkat sibuk UI hanya menampilkan loader dari
    event 67. Implementasi awal kita memakai timeout 3-5 dtk.
  - Vendor memasang listener **per request** (`once`), sehingga respons yang
    telat tidak pernah dipakai untuk request berikutnya. Implementasi awal kita
    bisa mengonsumsi paket pending lama untuk request baru - **bug ini sudah
    diperbaiki** di `ame-protocol`/`transport.rs`.
  - Vendor memberi jeda **100 ms per preset** dan **200 ms per frame IR/ADT**
    pada pembacaan bulk. Probe sekarang memakai jeda yang sama secara default
    (`AME_PROBE_FAST=1` untuk mematikannya).
  - Vendor mengirim `0x44` sekali saat renderer siap; probe mengirimnya setiap
    koneksi dibuka.
- Kesimpulan: ketidakstabilan pembacaan paling mungkin diperparah oleh
  timeout + korelasi respons kita yang keliru, ditambah pacing yang terlalu
  cepat. Apakah isi flash benar-benar berubah masih belum bisa disimpulkan
  selama perangkat tidak stabil; perlu power cycle lalu bandingkan backup.

## Pemulihan perangkat dan update firmware (V1.3.7 -> V1.3.8)

- `0x88 [1]` (toggle-device-status) disambut perangkat dan membuatnya reboot
  ke mode update: PID **`0x5703`** (`HID MOOER STUDIO`), bukan `0x570f` seperti
  tertulis di notes/06.
- Bootloader (V1.0.0) menjawab perintah versi `0x00 [0]` dengan function `0x01`
  dan data berisi `AME-200pro` + tiga string `V1.0.0` + `B`.
- Flashing `AME-200.mr` (format v0, 2 blok) lewat bootloader berhasil penuh:
  4193 halaman / 2.146.816 byte, setiap halaman di-ACK dengan
  `function == REC_CMD` blok dan `data[0] == 1`.
- Perintah akhir `0xFF [0]` tidak dijawab. Bootloader tetap aktif selama ada
  koneksi; setelah idle ia kembali sendiri ke aplikasi (sekarang V1.3.8).
- Setelah update: 200 preset, IR dan ADT identik dengan backup awal (selain 4
  byte ekor dan indeks preset aktif) - tidak ada data pengguna yang hilang.
- `0x07` (reorder): observasi awal (sesi pertama V1.3.8) terlihat destruktif,
  tetapi **uji ulang 2026-12-21** di V1.3.8 (slot 0 "Twin Cave", chain 6 efek)
  menunjukkan perilaku benar untuk kasus yang diuji:
  `raw 07 0001` (swap adjacent 0<->1) dan `raw 07 0003` (pindah 0 ke 3) keduanya
  menghasilkan urutan yang bersih (count tetap, tidak ada drop/duplikat), sesuai
  semantik vendor (`splice(from,1); splice(to,0,item)`). Payload dikonfirmasi
  identik vendor (`packingCommandForPC(7,[from,to])`, tanpa command tambahan).
  Kemungkinan observasi awal dipengaruhi read-back basi/kondisi perangkat sibuk
  (lihat quirk read-back). Tetap perlu uji lebih luas sebelum dianggap aman penuh;
  UI reorder tetap dinonaktifkan default sampai ada konfirmasi lebih banyak kasus.
- Struct setting tetap 100 byte dengan quirk offset yang sama seperti V1.3.7.

## Setter setting (terverifikasi di V1.3.8)

- `0x35 [0/1]` menulis `currentLanguage` (offset 1): 1 -> 0 -> 1 terbukti.
- `0x27 [0/1]` (global cab) menulis **byte 90 (`cabSw`)**, bukan `systemCab`
  (offset 73) yang tetap bernilai 1. Setelah perintah, perangkat mengirim
  event 67 (sibuk) lalu event 3 (setting tersimpan).

## Backup penuh di jalur baru (export terverifikasi, restore belum diuji)

- Export sekarang diorkestrasi di `ame-protocol` (`Connection::export_backup`):
  200 preset (jeda 100 ms antar preset seperti vendor), 20 IR, 10 ADT,
  setting. Probe dan aplikasi Tauri memakai jalur yang sama.
- Bacaan bulk sewaktu-waktu tidak dijawab perangkat (timeout 5 dtk); vendor
  menunggu tanpa timeout. Export menangani ini dengan retry per item
  (maks. 3x, khusus timeout) - tanpa retry backup gagal di preset ~90,
  dengan retry selesai penuh.
- Perangkat juga sesekali putus koneksi (re-enumerasi USB, error hidapi
  "No such device"/"Protocol error") di tengah fase IR/ADT, baik dengan
  maupun tanpa lock. Karena itu export **tidak** memakai lock `0x43`
  (restore masih memakai lock seperti vendor). Putus di tengah export
  mengharuskan mengulang export; data di perangkat tidak berubah.
- Export terverifikasi: isi identik dengan backup `post-firmware`
  (200 preset hanya berbeda pada 4 byte ekor 848..851, IR/ADT identik,
  config hanya berbeda di byte 90).
- Restore (`Connection::restore_backup`, probe `restore`, UI) belum diuji
  di perangkat karena sifatnya menimpa seluruh isi pedal.
