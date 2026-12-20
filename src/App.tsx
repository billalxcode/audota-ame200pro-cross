import { useEffect } from "react";

import "./App.css";
import { events } from "./bindings";
import { DeviceBar } from "./components/DeviceBar";
import { PresetEditor } from "./components/PresetEditor";
import { PresetList } from "./components/PresetList";
import { useDeviceStore } from "./store/device";

function App() {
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

  return (
    <div className="flex h-full flex-col bg-neutral-950 text-neutral-100">
      <DeviceBar />
      <div className="flex min-h-0 flex-1">
        <PresetList />
        <PresetEditor />
      </div>
    </div>
  );
}

export default App;
