# 05 - IR, ADT (model neural) dan konversi NAM

## Slot

- IR: 20 slot (indeks 0..19). Nama kosong di UI: `3rd_<n+1> empty`.
- ADT: 10 slot (indeks 20..29 pada perangkat; indeks lokal 0..9).
  Nama kosong: `Empty`.
- Pada perintah transfer, posisi ADT = `20 + index`.

## IR (cabinet capture / impulse response)

Impor (`handleImportIr` -> `importIrToDevice`):

1. File `.wav` dibaca, di-decode dengan `AudioContext({sampleRate:44100})`,
   hanya channel pertama.
2. Diambil/padding sampai tepat **2048 sampel float** (8192 byte).
3. Dikirim sebagai 16 frame x 512 byte (128 float per frame), header:
   `[frame, position, name[28]]` lalu `[frame, position, ...512 byte]`,
   diakhiri frame terminator.

Baca: cmd `0x3A [index, frame]`, frame 0 = nama, frame 1..16 = data float.

## ADT (model hasil training, mis. Neural Amp Modeler)

ADT dikirim/dibaca sebagai **byte mentah** sebanyak 10240 byte
(20 frame x 512), frame 18..38 untuk baca/tulis.

Format file ADT/GNR (RIFF-like, diparse `parseAdtFile`/`parseGnrFile`):

```
8 byte  header ASCII (mis. "mooerst\0")
i32 LE  ukuran file
ulang:
  4 byte  ChunkID (ASCII, mis. "info", "data")
  i32 LE  ukuran chunk
  ...     data chunk
```

Yang dikirim ke perangkat hanya isi chunk `DATA`/`data` (10240 byte).

### Format GNR (hasil konversi NAM) - dari analisis `nam_to_adt_cli.exe`

Fungsi serializer GNR: `sub_14006bea0` (PE x64, Hopper). Struktur yang teramati
dari instruksi dan string di `.rdata`:

```
offset 0 : "mooerst\0"                      (8 byte, magic)
offset 8 : u32 LE ukuran total file         (dihitung: 0x2824 + len(string))
offset 12: "info"                           (4 byte)
offset 16: u32 LE ukuran info               (0x14 + len(string))
          u16, u16, u32, u32, u32           (metadata model dari loader NAM)
          u32 LE len(string)
          string                            ("device ID" per pesan error)
offset ..: "data"                           (4 byte)
          u32 LE 0x2800                    (10240)
          2560 x f32 LE                    (bobot model, 10240 byte)
```

- Data chunk = tepat 10240 byte = 20 frame ADT yang dikirim lewat cmd `0x38`.
- Check "non-finite": setiap float divalidasi sebelum ditulis.
- Header container dibaca aplikasi Electron hanya untuk mengambil chunk DATA,
  jadi detail field `info` tidak diperlukan untuk port dasar, tetapi berguna
  bila ingin membuat file GNR yang kompatibel penuh.
- `nam_to_adt_cli.exe` adalah loader model NAM (WaveNet, arsitektur
  `WaveNet`/`SlimmableWavenet`, dukungan `A2FastModel`) + serializer GNR.
  Penggunaan: `nam_to_gnr_cli --input model.nam --output model.gnr`.
  Ia mencetak JSON progress ke stdout (`{"progress_percent": ...}`,
  `{"status":"success"}` / `{"status":"failure","code":...}`).
- Aplikasi memanggilnya lewat `child_process.spawn` dari `convertNamToAdt`,
  membaca output `.gnr`, mengambil chunk DATA, lalu mengirimkannya seperti ADT.

## Catatan port

- IR: 2048 tap float32 @ 44.1 kHz.
- ADT: 10240 byte opaque; perangkat yang menginterpretasikan bobot.
- NAM -> ADT: satu-satunya komponen yang belum bisa diport langsung (binari
  Windows-x64, logika refit neural network). Opsi: (a) jalankan binary asli,
  (b) bangun ulang dari sumber NAM + port serializer GNR, (c) tawarkan hanya
  impor ADT/GNR siap pakai tanpa konversi NAM.
