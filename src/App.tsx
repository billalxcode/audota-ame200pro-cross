import { useEffect, useState } from "react";

import "./App.css";
import { events } from "./bindings";
import { DeviceBar } from "./components/DeviceBar";
import { EffectLibrary } from "./components/EffectLibrary";
import { IrAdtPanel } from "./components/IrAdtPanel";
import { PresetEditor } from "./components/PresetEditor";
import { PresetList } from "./components/PresetList";
import { SettingsPanel } from "./components/SettingsPanel";
import { useDeviceStore } from "./store/device";

type View = "presets" | "ir" | "settings";

function App() {
  const [view, setView] = useState<View>("presets");

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unlisten = events.deviceEvent.listen(({ payload }) => {
      const store = useDeviceStore.getState();
      // Event 2: the active preset index changed on the device.
      if (payload.function === 2 && payload.data.length >= 1) {
        const index = payload.data[0];
        if (index !== store.currentIndex) {
          store.setCurrentIndex(index);
          // Debounce like the vendor app (100 ms): browsing quickly must not
          // queue a 0x80 read for every intermediate preset.
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => {
            timer = null;
            void useDeviceStore.getState().refreshPreset();
          }, 100);
        }
      }
    });
    return () => {
      if (timer) clearTimeout(timer);
      void unlisten.then((stop) => stop());
    };
  }, []);

  // Try to connect once on startup; the Connect button in the header stays
  // available as a manual retry when no device answers.
  useEffect(() => {
    void useDeviceStore.getState().connect();
  }, []);

  return (
    <div className="flex h-full flex-col bg-[var(--at-bg)] text-[var(--at-ink)]">
      <DeviceBar view={view} onViewChange={setView} />
      <div className="flex min-h-0 flex-1">
        {view === "presets" ? (
          <>
            <PresetList />
            <main className="flex min-h-0 min-w-0 flex-1 flex-col">
              <PresetEditor />
            </main>
            <EffectLibrary />
          </>
        ) : view === "ir" ? (
          <IrAdtPanel />
        ) : (
          <SettingsPanel />
        )}
      </div>
    </div>
  );
}

export default App;
