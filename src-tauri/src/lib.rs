mod commands;
mod device;
mod dto;

use tauri_specta::{Builder, collect_commands, collect_events};

/// Tauri-specta builder: registers every command and event so the TypeScript
/// bindings stay in sync with the Rust API.
pub fn specta_builder() -> Builder<tauri::Wry> {
    Builder::<tauri::Wry>::new()
        .commands(collect_commands![
            commands::device_connect,
            commands::device_disconnect,
            commands::device_reconnect,
            commands::device_status,
            commands::get_firmware_version,
            commands::get_current_preset,
            commands::get_preset,
            commands::get_preset_names,
            commands::get_device_setting,
            commands::import_preset,
            commands::set_effect_param,
            commands::set_effect_status,
            commands::save_preset,
            commands::set_preset_name,
            commands::set_current_preset,
            commands::set_preset_bpm,
            commands::add_effect,
            commands::delete_effect,
            commands::move_effect,
            commands::change_effect,
            commands::change_amp_mode,
            commands::change_cab_mode,
            commands::change_mic,
            commands::export_preset_to_file,
            commands::import_preset_from_file,
            commands::get_ir_list,
            commands::get_adt_list,
            commands::import_ir_file,
            commands::import_adt_file,
            commands::remove_ir,
            commands::remove_adt,
            commands::set_global_bpm,
            commands::set_global_bpm_status,
            commands::set_global_cab,
            commands::set_language,
            commands::export_backup_to_file,
            commands::restore_backup_from_file,
        ])
        .events(collect_events![dto::DeviceEvent, dto::BackupProgressEvent])
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = specta_builder();

    #[cfg(debug_assertions)]
    builder
        .export(
            specta_typescript::Typescript::default(),
            "../src/bindings.ts",
        )
        .expect("failed to export TypeScript bindings");

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(device::DeviceState::default())
        .invoke_handler(builder.invoke_handler())
        .setup(move |app| {
            let _ = builder.mount_events(app);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    #[test]
    fn export_bindings() {
        super::specta_builder()
            .export(
                specta_typescript::Typescript::default(),
                "../src/bindings.ts",
            )
            .expect("failed to export TypeScript bindings");
    }
}
