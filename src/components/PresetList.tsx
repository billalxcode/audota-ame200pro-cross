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
          String(index + 1).includes(needle),
      );
  }, [names, query]);

  return (
    <aside className="flex w-[228px] shrink-0 flex-col border-r border-[var(--at-line)] bg-[var(--at-bg-2)]">
      <div className="flex items-center justify-between border-b border-[var(--at-line)] px-3 py-2">
        <span className="at-label text-[10px] font-semibold text-[var(--at-muted)]">
          Presets
        </span>
        <span className="font-mono text-[10px] text-[var(--at-dim)]">
          {names.length ? `${names.length} slots` : "—"}
        </span>
      </div>

      <div className="border-b border-[var(--at-line)] p-2">
        <div className="flex items-center gap-2 rounded-[2px] border border-[var(--at-line)] bg-[#111] px-2">
          <SearchGlyph />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search presets"
            className="w-full bg-transparent py-1.5 text-[12px] text-[var(--at-ink)] outline-none placeholder:text-[var(--at-dim)]"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="text-[10px] text-[var(--at-dim)] hover:text-[var(--at-ink)]"
              aria-label="Clear search"
            >
              ✕
            </button>
          ) : null}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {status !== "connected" ? (
          <p className="px-3 py-6 text-[11px] leading-5 text-[var(--at-dim)]">
            Connect the AME200 Pro to load the 200 preset slots.
          </p>
        ) : namesLoading && names.length === 0 ? (
          <p className="px-3 py-6 text-[11px] text-[var(--at-dim)]">
            Loading presets…
          </p>
        ) : filtered.length === 0 ? (
          <p className="px-3 py-6 text-[11px] text-[var(--at-dim)]">
            No matches.
          </p>
        ) : (
          <ul>
            {filtered.map(({ name, index }) => {
              const selected = index === currentIndex;
              return (
                <li key={index}>
                  <button
                    type="button"
                    onClick={() => void selectPreset(index)}
                    className={`at-focus flex w-full items-center gap-2 border-b border-[#222] px-3 py-[5px] text-left transition-colors ${
                      selected
                        ? "bg-[#2c2417] text-[#f0d6a8]"
                        : "text-[var(--at-muted)] hover:bg-[#222] hover:text-[var(--at-ink)]"
                    }`}
                  >
                    <span
                      className={`w-7 shrink-0 font-mono text-[10px] ${
                        selected ? "text-[var(--at-orange)]" : "text-[var(--at-dim)]"
                      }`}
                    >
                      {String(index + 1).padStart(3, "0")}
                    </span>
                    <span
                      className={`h-3 w-px shrink-0 ${
                        selected ? "bg-[var(--at-orange)]" : "bg-[#333]"
                      }`}
                    />
                    <span className="truncate text-[11.5px]">
                      {name || <em className="text-[var(--at-dim)]">empty</em>}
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

function SearchGlyph() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="shrink-0 text-[var(--at-dim)]">
      <circle cx="5" cy="5" r="3.6" stroke="currentColor" strokeWidth="1.2" />
      <path d="m8 8 3 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}
