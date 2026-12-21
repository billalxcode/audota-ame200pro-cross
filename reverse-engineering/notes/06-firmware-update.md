# 06 - Update firmware: format `.mr` dan citra firmware AME-200.mr

## Mode bootloader

- Normal: `0x0483:0x0004`. Bootloader: `0x0483:0x570F`.
  (Verifikasi hardware: PID yang benar-benar muncul adalah `0x5703` -
  lihat `09-hardware-verification.md`.)
- Alur: cmd `0x88 [1]` (toggle-device-status) -> tutup HID -> tunggu ±2 dtk ->
  buka HID bootloader -> flashing (lihat 02).

## Format file firmware `.mr`

Diparse `FirmwareFile` di main process.

Header (128 byte):

| Offset | Ukuran | Field |
| --- | --- | --- |
| 0 | 9 | TAG (`Mooer_TAG`) |
| 9 | 32 | PRODUCT_TAG (nama produk, NUL padded) |
| 41 | 1 | SEND_CMD (perintah erase/setup) |
| 42 | 1 | REC_CMD |
| 43 | 4 | TIMEOUT (u32 LE, ms) |
| 47 | 1 | UPDATE_BLOCK (jumlah blok) |
| 48 | 4 | UPDATE_ADDR |
| 52 | 1 | VERSION (0 = format lama) |
| 53 | 75 | padding |

Per blok, mulai offset 128 (deskriptor 512 byte + data):

| Offset | Ukuran | Field |
| --- | --- | --- |
| 0 | 9 | BAR_TAG |
| 9 | 4 | START_ADDR |
| 13 | 4 | STOP_ADDR |
| 17 | 4 | BLOCK_SIZE (panjang data setelah deskriptor) |
| 21 | 1 | SEND_CMD (bit7 = port baru, page 1024 byte) |
| 22 | 1 | REC_CMD |
| 23 | 4 | TIME_OUT |
| 27 | 4 | START_PAGE |
| 31 | 1 | ROM_ID |
| 32 | 480 | padding |
| - | BLOCK_SIZE | data blok |

- VERSION 0 (lama): perintah erase = `pack(SEND_CMD, UPDATE_ADDR)`.
- VERSION >= 1: erase = `pack(SEND_CMD, [ROM_ID, START_PAGE, BLOCK_SIZE] per blok)`.
- Tulis per halaman: `pack(SEND_CMD, [start_page+page (2 byte, dibalik), ...data])`.
- Respon write valid bila `byte[5] == REC_CMD && byte[6] == 1`;
  respon erase valid bila `byte[5] == 3 && byte[6] == 1`.

## Hasil parse `resources/AME-200.mr` (2.147.968 byte)

Header: TAG `Mooer_TAG`, PRODUCT `AME-200pro`, SEND_CMD 2, REC_CMD 3,
TIMEOUT 2000, UPDATE_BLOCK 2, UPDATE_ADDR `03 00 00 00`, VERSION 0 (format lama).

| Blok | start | stop | size | SEND/REC | start_page | isi |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 0x00000281 | 0x00099480 | 627.200 | 0x04 / 0x05 | 32 | firmware MCU utama |
| 1 | 0x00099681 | 0x0020C680 | 1.519.616 | 0x06 / 0x07 | 0 | firmware audio/DSP |

Total data 2.146.816 = 2.147.968 - 128 (header) - 2x512 (deskriptor).

### Identifikasi isi blok

Blok 0 (entropy 4.85, banyak kode ARM):
- Vektor: initial SP `0x20017ad8`, reset `0x080042c0` -> ARM Cortex-M, flash di
  `0x08000000`, RAM `0x20000000` (STM32-style; VID USB memang ST 0x0483).
- String: `AME-200pro`, `Common_Usb_Audio`, `Usb Audio`,
  `Usb_Audio_Left/Right/Playback/Record`, `DSP ERROR`, `System_Version`, `V1.3.8`.
- Artefak `extracted/firmware/block0.bin`.

Blok 1 (entropy 7.65):
- Vektor: initial SP `0x20048000`, reset `0x600104d9` (region kode `0x60000000`).
- String: `AME-200 Pro Audio`, `V1.0.0`, perintah AT (`AT+BD`, `AT+CN00`,
  `AT+B501`, `AT+B400`, `AT+CZ`) -> firmware modul audio Bluetooth.
- Artefak `extracted/firmware/block1.bin`.

Kesimpulan: perangkat berisi minimal dua MCU - MCU utama yang mengekspos protokol
HID kustom + USB audio, dan modul audio nirkabel yang dikendalikan lewat AT.
Keduanya di-flash melalui jalur HID bootloader yang sama (blok berbeda).

## Versi

- `resources/version.txt` = `{"version":"v1.3.8"}` - dibandingkan dengan versi
  perangkat (event 135) untuk menawarkan update (string compare).
- Citra firmware menyimpan `V1.3.8` (blok 0) dan `V1.0.0` (blok 1).
