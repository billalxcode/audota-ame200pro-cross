import { useEffect, useState } from "react";

import "./App.css";
import { events } from "./bindings";
import { DeviceBar } from "./components/DeviceBar";
import { IrAdtPanel } from "./components/IrAdtPanel";
import { PresetEditor } from "./components/PresetEditor";
import { PresetList } from "./components/PresetList";
import { SettingsPanel } from "./components/SettingsPanel";
import { useDeviceStore } from "./store/device";

type View = "presets" | "ir" | "settings";

function App() {
  const [view, setView] = useState<View>("presets");

  useEffect(() => {
    const unlisten = events.deviceEvent.listen(({ payload }) => {
      const store = useDeviceStore.getState();
      // Event 2: the active preset index changed on the device.
      if (payload.function === 2 && payload.data.length >= 1) {
        const index = payload.data[0];
        if (index !== store.currentIndex) {
          store.setCurrentIndex(index);
          void store.refreshPreset();
        }
      }
    });
    return () => {
      void unlisten.then((stop) => stop());
    };
  }, []);

  // Try to connect once on startup; the Connect button in the header stays
  // available as a manual retry when no device answers.
  useEffect(() => {
    void useDeviceStore.getState().connect();
  }, []);

  return (
    <div className="flex h-full flex-col bg-neutral-950 text-neutral-100">
      <DeviceBar />
      <nav className="flex items-center gap-1 border-b border-neutral-800 bg-neutral-900/40 px-2 py-1">
        <TabButton active={view === "presets"} onClick={() => setView("presets")}>
          Presets
        </TabButton>
        <TabButton active={view === "ir"} onClick={() => setView("ir")}>
          IR / ADT
        </TabButton>
        <TabButton
          active={view === "settings"}
          onClick={() => setView("settings")}
        >
          Settings
        </TabButton>
      </nav>
      <div className="flex min-h-0 flex-1">
        {view === "presets" ? (
          <>
            <PresetList />
            <PresetEditor />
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

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded px-3 py-1 text-xs transition-colors ${
        active
          ? "bg-neutral-800 text-amber-300"
          : "text-neutral-400 hover:bg-neutral-800/60"
      }`}
    >
      {children}
    </button>
  );
}

export default App;
