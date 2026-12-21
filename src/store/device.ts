import { create } from "zustand";

import { commands, type EffectDto, type PresetDto } from "../bindings";
import {
  AMP_DENOM,
  AMP_TYPES,
  CAB_DENOM,
  FX_INDEX_AMP_CAB,
  FX_INDEX_CAB,
  MIC_DENOM,
  type EffectDef,
} from "../catalogs";
import { effectBufferFromDef, effectBufferFromDto } from "../lib/effect";

export type ConnectionStatus = "disconnected" | "connecting" | "connected";

interface DeviceStore {
  status: ConnectionStatus;
  firmwareVersion: string | null;
  error: string | null;

  presetNames: string[];
  namesLoading: boolean;

  currentIndex: number | null;
  preset: PresetDto | null;
  presetLoading: boolean;

  connect: () => Promise<void>;
  reconnect: () => Promise<void>;
  disconnect: () => Promise<void>;
  refreshNames: () => Promise<void>;
  refreshPreset: () => Promise<void>;
  selectPreset: (index: number) => Promise<void>;
  setCurrentIndex: (index: number) => void;

  updateEffectParam: (
    chainIndex: number,
    paramIndex: number,
    normalized: number,
  ) => void;
  toggleEffect: (chainIndex: number) => Promise<void>;
  removeEffect: (chainIndex: number) => Promise<void>;
  moveEffect: (from: number, to: number) => Promise<void>;
  addEffect: (def: EffectDef) => Promise<void>;
  replaceEffect: (chainIndex: number, def: EffectDef) => Promise<void>;
  setAmpModel: (chainIndex: number, ampIndex: number) => Promise<void>;
  setCabModel: (chainIndex: number, cabIndex: number) => Promise<void>;
  setMicModel: (
    chainIndex: number,
    paramIndex: number,
    micIndex: number,
  ) => Promise<void>;
  setBpm: (bpm: number) => Promise<void>;
  savePreset: (name: string) => Promise<void>;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function patchEffect(
  preset: PresetDto,
  chainIndex: number,
  patch: (effect: EffectDto) => EffectDto,
): PresetDto {
  return {
    ...preset,
    effects: preset.effects.map((effect, index) =>
      index === chainIndex ? patch(effect) : effect,
    ),
  };
}

// The device drops a current-preset read (0x80) while it is still switching
// presets, so retry a few times with a pause instead of surfacing a timeout.
async function readCurrentPresetWithRetry(): Promise<PresetDto> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await commands.getCurrentPreset();
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
  }
  throw lastError;
}

// De-duplicated preset refresh (see refreshPreset). A refresh requested
// while one is running is queued: joining the running read could return the
// preset that was active before a switch.
let refreshInFlight: Promise<void> | null = null;
let refreshAgain = false;

// Throttled parameter writes: sliders fire on every pixel, the device gets the
// latest value at most every 50 ms.
const paramTimers = new Map<string, ReturnType<typeof setTimeout>>();
const paramLatest = new Map<string, number>();

function queueParamWrite(effect: number, param: number, value: number) {
  const key = `${effect}:${param}`;
  paramLatest.set(key, value);
  if (paramTimers.has(key)) return;
  paramTimers.set(
    key,
    setTimeout(() => {
      paramTimers.delete(key);
      const latest = paramLatest.get(key);
      paramLatest.delete(key);
      if (latest !== undefined) {
        void commands.setEffectParam(effect, param, latest).catch((error) => {
          console.error("setEffectParam failed", error);
        });
      }
    }, 50),
  );
}

export const useDeviceStore = create<DeviceStore>()((set, get) => ({
  status: "disconnected",
  firmwareVersion: null,
  error: null,

  presetNames: [],
  namesLoading: false,

  currentIndex: null,
  preset: null,
  presetLoading: false,

  connect: async () => {
    // Guard against double invocation (initial auto-connect plus a click,
    // or React StrictMode's double effect in development).
    if (get().status !== "disconnected") return;
    set({ status: "connecting", error: null });
    try {
      const status = await commands.deviceConnect();
      set({
        status: "connected",
        firmwareVersion: status.firmwareVersion ?? null,
      });
      await Promise.all([get().refreshNames(), get().refreshPreset()]);
    } catch (error) {
      set({ status: "disconnected", error: errorMessage(error) });
    }
  },

  reconnect: async () => {
    set({ status: "connecting", error: null });
    try {
      const status = await commands.deviceReconnect();
      set({
        status: "connected",
        firmwareVersion: status.firmwareVersion ?? null,
      });
      await Promise.all([get().refreshNames(), get().refreshPreset()]);
    } catch (error) {
      set({
        status: "disconnected",
        firmwareVersion: null,
        error: errorMessage(error),
      });
    }
  },

  disconnect: async () => {
    try {
      await commands.deviceDisconnect();
    } catch (error) {
      set({ error: errorMessage(error) });
    } finally {
      set({
        status: "disconnected",
        firmwareVersion: null,
        presetNames: [],
        currentIndex: null,
        preset: null,
      });
    }
  },

  refreshNames: async () => {
    set({ namesLoading: true });
    try {
      const presetNames = await commands.getPresetNames();
      set({ presetNames, namesLoading: false });
    } catch (error) {
      set({ error: errorMessage(error), namesLoading: false });
    }
  },

  refreshPreset: async () => {
    // Single-flight: the device event handler and a command both refresh
    // after a write. Two concurrent settings reads (0x82) leave the second
    // request unanswered and it times out.
    if (refreshInFlight) {
      refreshAgain = true;
      return refreshInFlight;
    }
    refreshInFlight = (async () => {
      set({ presetLoading: true });
      try {
        do {
          refreshAgain = false;
          const preset = await readCurrentPresetWithRetry();
          set({ preset });
          // The index normally arrives from the preset-change event or the
          // click that switched presets. Read the settings struct only once
          // on startup: after a switch the device may be busy and 0x82 can
          // time out (which made the window look unresponsive).
          if (get().currentIndex == null) {
            try {
              const setting = await commands.getDeviceSetting();
              if (setting.currentPresetIndex != null) {
                set({ currentIndex: setting.currentPresetIndex });
              }
            } catch {
              // Keep going; the next preset event will provide the index.
            }
          }
          if (refreshAgain) {
            await new Promise((resolve) => setTimeout(resolve, 80));
          }
        } while (refreshAgain);
      } catch (error) {
        set({ error: errorMessage(error) });
      } finally {
        refreshInFlight = null;
        refreshAgain = false;
        set({ presetLoading: false });
      }
    })();
    return refreshInFlight;
  },

  selectPreset: async (index) => {
    // Ignore clicks while a preset switch is loading (the vendor app shows a
    // blocking loader); overlapping switches would read the wrong preset.
    if (get().presetLoading) return;
    set({ presetLoading: true, currentIndex: index });
    try {
      await commands.setCurrentPreset(index);
      // The pedal is busy for a few hundred ms after a switch and drops a
      // 0x80 sent in that window; let it settle first.
      await new Promise((resolve) => setTimeout(resolve, 350));
      // Share the single-flight read with the event-driven refresh so the
      // device never gets two 0x80 requests for one preset switch.
      await get().refreshPreset();
    } catch (error) {
      set({ error: errorMessage(error), presetLoading: false });
    }
  },

  setCurrentIndex: (index) => set({ currentIndex: index }),

  updateEffectParam: (chainIndex, paramIndex, normalized) => {
    set((state) =>
      state.preset
        ? {
            preset: patchEffect(state.preset, chainIndex, (effect) => ({
              ...effect,
              params: effect.params.map((value, index) =>
                index === paramIndex ? normalized : value,
              ),
            })),
          }
        : state,
    );
    queueParamWrite(chainIndex, paramIndex, normalized);
  },

  toggleEffect: async (chainIndex) => {
    const effect = get().preset?.effects[chainIndex];
    if (!effect) return;
    const status = effect.status ? 0 : 1;
    set((state) =>
      state.preset
        ? {
            preset: patchEffect(state.preset, chainIndex, (current) => ({
              ...current,
              status,
            })),
          }
        : state,
    );
    try {
      await commands.setEffectStatus(chainIndex, status);
    } catch (error) {
      set({ error: errorMessage(error) });
      await get().refreshPreset();
    }
  },

  removeEffect: async (chainIndex) => {
    try {
      await commands.deleteEffect(chainIndex);
      await get().refreshPreset();
    } catch (error) {
      set({ error: errorMessage(error) });
    }
  },

  moveEffect: async (from, to) => {
    const preset = get().preset;
    if (!preset || from === to) return;
    if (
      from < 0 ||
      to < 0 ||
      from >= preset.effects.length ||
      to >= preset.effects.length
    ) {
      return;
    }
    // Reorder locally right away so the chain never looks stuck; the
    // read-back below reconciles with what the device actually did.
    const effects = [...preset.effects];
    const [moved] = effects.splice(from, 1);
    effects.splice(to, 0, moved);
    set({ preset: { ...preset, effects } });
    try {
      await commands.moveEffect(from, to);
      // The device applies the move asynchronously and an immediate 0x80
      // read can still return the old order.
      await new Promise((resolve) => setTimeout(resolve, 350));
      await get().refreshPreset();
    } catch (error) {
      set({ error: errorMessage(error) });
      await get().refreshPreset();
    }
  },

  addEffect: async (def) => {
    try {
      await commands.addEffect(effectBufferFromDef(def));
      await get().refreshPreset();
    } catch (error) {
      set({ error: errorMessage(error) });
    }
  },

  replaceEffect: async (chainIndex, def) => {
    const effect = get().preset?.effects[chainIndex];
    if (!effect) return;
    try {
      await commands.changeEffect(
        chainIndex,
        def.effect_index,
        effectBufferFromDef(def, effect.status),
      );
      await get().refreshPreset();
    } catch (error) {
      set({ error: errorMessage(error) });
    }
  },

  setAmpModel: async (chainIndex, ampIndex) => {
    const effect = get().preset?.effects[chainIndex];
    const template = AMP_TYPES[ampIndex];
    if (!effect || !template) return;
    const params = [...effect.params];
    params[0] = ampIndex / AMP_DENOM;
    params[1] = template.gain / 10;
    params[2] = template.bass / 10;
    params[3] = template.middle / 10;
    params[4] = template.treble / 10;
    params[5] = template.presence / 10;
    params[6] = template.vonlume / 10;
    if (effect.effectIndex === FX_INDEX_AMP_CAB) {
      params[7] = template.cab_type / CAB_DENOM;
    }
    try {
      await commands.changeAmpMode(
        chainIndex,
        effectBufferFromDto({ ...effect, params }),
      );
      // Let the device settle the new amp model before reading it back.
      await new Promise((resolve) => setTimeout(resolve, 300));
      await get().refreshPreset();
    } catch (error) {
      set({ error: errorMessage(error) });
    }
  },

  setCabModel: async (chainIndex, cabIndex) => {
    const effect = get().preset?.effects[chainIndex];
    if (!effect) return;
    const paramIndex = effect.effectIndex === FX_INDEX_CAB ? 0 : 7;
    const normalized = cabIndex / CAB_DENOM;
    try {
      await commands.changeCabMode(chainIndex, paramIndex, normalized);
      set((state) =>
        state.preset
          ? {
              preset: patchEffect(state.preset, chainIndex, (current) => ({
                ...current,
                params: current.params.map((value, index) =>
                  index === paramIndex ? normalized : value,
                ),
              })),
            }
          : state,
      );
    } catch (error) {
      set({ error: errorMessage(error) });
    }
  },

  setMicModel: async (chainIndex, paramIndex, micIndex) => {
    const normalized = micIndex / MIC_DENOM;
    try {
      await commands.changeMic(chainIndex, paramIndex, normalized);
      set((state) =>
        state.preset
          ? {
              preset: patchEffect(state.preset, chainIndex, (current) => ({
                ...current,
                params: current.params.map((value, index) =>
                  index === paramIndex ? normalized : value,
                ),
              })),
            }
          : state,
      );
    } catch (error) {
      set({ error: errorMessage(error) });
    }
  },

  setBpm: async (bpm) => {
    set((state) =>
      state.preset ? { preset: { ...state.preset, bpm } } : state,
    );
    try {
      await commands.setPresetBpm(bpm);
    } catch (error) {
      set({ error: errorMessage(error) });
    }
  },

  savePreset: async (name) => {
    const index = get().currentIndex;
    if (index === null) return;
    try {
      await commands.savePreset(index, name);
      set((state) =>
        state.preset ? { preset: { ...state.preset, name } } : state,
      );
      await get().refreshNames();
    } catch (error) {
      set({ error: errorMessage(error) });
    }
  },
}));
