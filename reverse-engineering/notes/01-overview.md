# 01 - Overview: apa yang kita hadapi

## Identitas target

| Item | Nilai |
| --- | --- |
| Installer | `AME-200 Pro_Studio_V1.3.8_Win_Setup.exe` (NSIS, payload `app-64.7z` 83 MB) |
| Aplikasi | `AME-200 Pro Studio` v1.3.8, Electron (electron-builder), penulis `2bhacker.com` |
| Package | `ame-200-pro`, main `out/main/index.js`, preload `out/preload/index.js`, renderer Vue 3 (`out/renderer/assets/index-D_h6bSgy.js`) |
| Dependensi inti | `node-hid` 3.1.2 (USB HID), `vuedraggable`/`sortablejs` (UI), `@electron-toolkit/*` |
| Helper | `nam_to_adt_cli.exe` (PE32+ x64, 3.5 MB) - konverter NAM -> GNR |
| Firmware bawaan | `resources/AME-200.mr` (2.147.968 byte), `resources/version.txt` = `{"version":"v1.3.8"}` |
| AppUserModelId | `com.2bhacker.ame200pro` |
| Update feed | `app-update.yml`: `http://127.0.0.1:12580` (generic), cache `ame-200-pro-updater` |

## Arsitektur runtime

```
Renderer (Vue 3, Pinia-like stores buatan sendiri)
   |  window.electron.ipcRenderer.invoke/send  (contextIsolation, sandbox:false)
   v
Preload  (hanya mengekspos @electron-toolkit/preload)
   v
Main process
   - iApp   : window, dialog file, path preset lokal, IPC registrasi otomatis (@IpcHandler)
   - iUsb   : driver perangkat (node-hid), protokol paket, firmware update
   v
Perangkat AME 200 Pro  (HID 0x0483:0x0004; bootloader 0x0483:0x570F)
```

- Registrasi IPC otomatis lewat decorator `@IpcHandler(channel, "handle"|"on")` + `AutoRegesterIPC`.
- Semua logika perangkat ada di main process; renderer hanya memanggil IPC.
- `node-hid` dibundel untuk banyak platform (win32 x64/ia32, linux x64/arm/arm64/musl, darwin x64/arm64) - jadi aplikasi aslinya secara teknis multi-platform, walau installer hanya Windows.

## Permukaan IPC (main -> renderer)

Perangkat: `find-device`, `find-boot-device`, `get-device-list`, `open-device`, `close-device`,
`get-device-version-info`, `render-is-ready`, `toggle-device-status`, `lock-device`,
`unlock-device`, `reset-device`, `get-cpu-occupancy-rate`, `get-device-setting`,
`get-device-preset-list`, `get-current-preset`, `set-current-preset-index`,
`get-ir-list`, `get-adt-list`, `get-ir-name-by-index`, `remove-ir`, `remove-adt`,
`import-ir-to-device`, `import-adt-to-device`, `convert-nam-to-adt`,
`get-preset-by-index`, `import-preset`, `import-local-preset`, `save-preset-to-local`,
`paste-preset-by-index`, `save-preset`, `set-preset-name`, `delete-effect`,
`add-new-effect`, `change-effect`, `set-effect-status`, `set-effect-param`,
`set-effect-position`, `change-amp-mode`, `change-cab-mode`, `change-mic`,
`set-device-setting-*`, `set-preset-bpm`, `set-global-bpm*`,
`export-backup`, `import-backup`, `update-firmware`.

App: `get-app-version`, `get-fimware-version`, `read-file-buffer`, `delete-file`,
`show-save-dialog`, `show-file-select-dialog`, `get-local-preset-list`,
`open-local-preset-dir`, `window-*`.

Renderer juga mendengarkan event: `usb-error`, `device-status-change`,
`current-preset-*`, `device-setting-*`, `preset-save`, `update-progress/error/complete`,
`nam-convert-progress`, `window-state-change`, dll (peta lengkap di 02).

## Titik masuk analisis

- Main process: `reverse-engineering/extracted/app-asar/out/main/index.js` (2635 baris, tidak di-minify).
- Renderer: `reverse-engineering/extracted/app-asar/out/renderer/assets/index-D_h6bSgy.js`
  - bagian aplikasi mulai baris ~17100 (sebelumnya runtime Vue/vuedraggable).
  - slice untuk memudahkan baca: `reverse-engineering/extracted/app-renderer-app-slice.js`.
- Katalog data diekstrak ulang oleh `reverse-engineering/scripts/extract_catalogs.py`
  ke `reverse-engineering/extracted/catalogs/*.json`.
- Referensi protokol yang sudah diuji: `reverse-engineering/scripts/protocol_reference.py`.
