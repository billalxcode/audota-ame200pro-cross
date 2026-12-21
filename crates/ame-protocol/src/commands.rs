//! Host command and device event codes (the packet `function` byte).
//!
//! See `reverse-engineering/notes/02-usb-protocol.md`.

// Host -> device commands.
pub const CMD_GET_VERSION_BOOTLOADER: u8 = 0x00;
pub const CMD_SAVE_PRESET: u8 = 0x01;
pub const CMD_SET_CURRENT_PRESET_INDEX: u8 = 0x02;
pub const CMD_ADD_NEW_EFFECT: u8 = 0x04;
pub const CMD_SET_EFFECT_STATUS: u8 = 0x05;
pub const CMD_DELETE_EFFECT: u8 = 0x06;
pub const CMD_SET_EFFECT_POSITION: u8 = 0x07;
pub const CMD_SET_EFFECT_PARAM: u8 = 0x08;
pub const CMD_CHANGE_EFFECT: u8 = 0x09;
pub const CMD_CHANGE_AMP_MODE: u8 = 0x0A;
pub const CMD_CHANGE_CAB_MODE: u8 = 0x0B;
pub const CMD_CHANGE_MIC: u8 = 0x0C;
pub const CMD_SET_GLOBAL_BPM: u8 = 0x0D;
pub const CMD_USB_RECORD_LEFT_VOLUME: u8 = 0x18;
pub const CMD_USB_RECORD_RIGHT_VOLUME: u8 = 0x19;
pub const CMD_USB_PLAYBACK_LEFT_VOLUME: u8 = 0x1C;
pub const CMD_USB_PLAYBACK_RIGHT_VOLUME: u8 = 0x1D;
pub const CMD_SET_PRESET_BPM: u8 = 0x25;
pub const CMD_GLOBAL_BPM_STATUS: u8 = 0x26;
pub const CMD_GLOBAL_CAB: u8 = 0x27;
pub const CMD_RESET_DEVICE: u8 = 0x2A;
pub const CMD_SET_PRESET_NAME: u8 = 0x2F;
pub const CMD_SET_LANGUAGE: u8 = 0x35;
pub const CMD_REMOVE_IR_ADT: u8 = 0x37;
pub const CMD_TRANSFER_IR_ADT: u8 = 0x38;
pub const CMD_GET_IR_ADT_DATA: u8 = 0x3A;
pub const CMD_IMPORT_PRESET: u8 = 0x3B;
pub const CMD_IMPORT_SYSTEM_SETTING: u8 = 0x3C;
pub const CMD_RESET_AFTER_SETTING: u8 = 0x3D;
pub const CMD_LOCK_DEVICE: u8 = 0x43;
pub const CMD_RENDER_IS_READY: u8 = 0x44;
pub const CMD_CTRL_FUNCTION_STATE: u8 = 0x46;
pub const CMD_CTRL_EFFECT_STATE: u8 = 0x47;
pub const CMD_GET_CURRENT_PRESET: u8 = 0x80;
pub const CMD_GET_PRESET_BY_INDEX: u8 = 0x81;
pub const CMD_GET_DEVICE_SETTING: u8 = 0x82;
pub const CMD_GET_PRESET_LIST_ENTRY: u8 = 0x83;
pub const CMD_GET_DEVICE_VERSION_INFO: u8 = 0x87;
pub const CMD_TOGGLE_DEVICE_STATUS: u8 = 0x88;
pub const CMD_GET_IR_NAME_BY_INDEX: u8 = 0x89;
pub const CMD_FINISH_FIRMWARE_UPDATE: u8 = 0xFF;

// Device -> host events.
pub const EVT_PRESET_SAVE: u8 = 1;
pub const EVT_CURRENT_PRESET_INDEX_CHANGE: u8 = 2;
pub const EVT_DEVICE_SETTING_SAVE: u8 = 3;
pub const EVT_EFFECT_ADD: u8 = 4;
pub const EVT_EFFECT_STATUS_CHANGE: u8 = 5;
pub const EVT_EFFECT_REMOVE: u8 = 6;
pub const EVT_EFFECT_POSITION_CHANGE: u8 = 7;
pub const EVT_EFFECT_PARAM_CHANGE: u8 = 8;
pub const EVT_EFFECT_REPLACE: u8 = 9;
pub const EVT_EFFECT_AMP_MODE_CHANGE: u8 = 10;
pub const EVT_EFFECT_CAB_MODE_CHANGE: u8 = 11;
pub const EVT_EFFECT_MIC_MODE_CHANGE: u8 = 12;
pub const EVT_GLOBAL_BPM_VALUE_CHANGE: u8 = 13;
pub const EVT_DRUMMER_BPM_CHANGE: u8 = 14;
pub const EVT_DRUMMER_VOLUME_CHANGE: u8 = 15;

/// Response carrying a preset read by index (`CMD_GET_PRESET_BY_INDEX`).
/// The first four bytes are an echo/prefix; the preset follows.
pub const EVT_PRESET_BY_INDEX: u8 = 45;
/// Response carrying a preset name for `CMD_GET_PRESET_LIST_ENTRY`.
pub const EVT_PRESET_NAME: u8 = 47;
pub const EVT_CPU_OCCUPANCY: u8 = 51;
pub const EVT_IR_ADT_ACK: u8 = 56;
pub const EVT_IR_ADT_DATA: u8 = 58;
pub const EVT_IMPORT_PRESET_RESULT: u8 = 65;
pub const EVT_IMPORT_SETTING_RESULT: u8 = 66;
pub const EVT_DEVICE_STATUS_CHANGE: u8 = 67;
/// Response carrying the active preset (852 bytes).
pub const EVT_CURRENT_PRESET_DATA: u8 = 128;
/// Response carrying the 94-byte device setting struct.
pub const EVT_DEVICE_SETTING: u8 = 130;
/// Response carrying the firmware version string.
pub const EVT_VERSION_INFO: u8 = 135;
/// Response carrying an IR/ADT slot name (`CMD_GET_IR_NAME_BY_INDEX`).
pub const EVT_IR_NAME: u8 = 137;
