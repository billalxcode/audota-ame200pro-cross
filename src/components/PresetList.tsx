import { useMemo, useState } from "react";

import { useDeviceStore } from "../store/device";

export function PresetList() {
  const status = useDeviceStore((state) => state.status);
  const names = useDeviceStore((state) => state.presetNames);
  const namesLoading = useDeviceStore((state) => state.namesLoading);
  const currentIndex = useDeviceStore((state) => state.currentIndex);
  const selectPreset = useDeviceStore((state) => state.selectPreset);

  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return names
      .map((name, index) => ({ name, index }))
      .filter(
        ({ name, index }) =>
          !needle ||
          name.toLowerCase().includes(needle) ||
          String(index).includes(needle),
      );
  }, [names, query]);

  return (
    <aside className="flex w-72 shrink-0 flex-col border-r border-neutral-800 bg-neutral-900/40">
      <div className="p-2">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search presets…"
          className="w-full rounded-md border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-sm placeholder:text-neutral-500 focus:border-amber-500 focus:outline-none"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pb-2">
        {status !== "connected" ? (
          <p className="px-3 py-4 text-xs text-neutral-500">
            Connect to load the preset list.
          </p>
        ) : namesLoading && names.length === 0 ? (
          <p className="px-3 py-4 text-xs text-neutral-500">
            Loading 200 presets…
          </p>
        ) : filtered.length === 0 ? (
          <p className="px-3 py-4 text-xs text-neutral-500">No matches.</p>
        ) : (
          <ul>
            {filtered.map(({ name, index }) => {
              const selected = index === currentIndex;
              return (
                <li key={index}>
                  <button
                    type="button"
                    onClick={() => void selectPreset(index)}
                    className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm transition-colors ${
                      selected
                        ? "bg-amber-500/15 text-amber-300"
                        : "text-neutral-300 hover:bg-neutral-800/60"
                    }`}
                  >
                    <span className="w-8 shrink-0 text-right font-mono text-[11px] text-neutral-500">
                      {index}
                    </span>
                    <span className="truncate">
                      {name || <em className="text-neutral-600">empty</em>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
