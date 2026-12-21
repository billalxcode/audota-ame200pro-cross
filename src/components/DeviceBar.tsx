import { useDeviceStore } from "../store/device";

type View = "presets" | "ir" | "settings";

export function DeviceBar({
  view,
  onViewChange,
}: {
  view: View;
  onViewChange: (view: View) => void;
}) {
  const status = useDeviceStore((state) => state.status);
  const firmwareVersion = useDeviceStore((state) => state.firmwareVersion);
  const error = useDeviceStore((state) => state.error);
  const connect = useDeviceStore((state) => state.connect);
  const reconnect = useDeviceStore((state) => state.reconnect);
  const disconnect = useDeviceStore((state) => state.disconnect);
  const currentIndex = useDeviceStore((state) => state.currentIndex);
  const preset = useDeviceStore((state) => state.preset);
  const presetNames = useDeviceStore((state) => state.presetNames);
  const selectPreset = useDeviceStore((state) => state.selectPreset);
  const savePreset = useDeviceStore((state) => state.savePreset);

  const connected = status === "connected";
  const name = preset?.name ?? (currentIndex != null ? presetNames[currentIndex] : "") ?? "";

  function step(delta: number) {
    if (currentIndex == null || presetNames.length === 0) return;
    const next = (currentIndex + delta + presetNames.length) % presetNames.length;
    void selectPreset(next);
  }

  return (
    <header className="at-metal relative flex h-12 shrink-0 items-center gap-2 border-b border-[var(--at-line)] px-2">
      {/* Preset slot + name */}
      <div className="flex h-8 items-center overflow-hidden rounded-[2px] border border-[#3a3a3a] bg-[#111]">
        <span className="flex h-full w-12 items-center justify-center border-r border-[#333] font-mono text-[12px] text-[var(--at-orange)]">
          {String((currentIndex ?? 0) + 1).padStart(3, "0")}
        </span>
        <span className="px-2 text-[var(--at-dim)]" aria-hidden>
          <FolderGlyph />
        </span>
        <input
          readOnly
          value={name}
          className="h-full w-40 bg-transparent text-[12px] text-[var(--at-ink)] outline-none"
          placeholder="No preset"
        />
        <div className="flex h-full flex-col border-l border-[#333]">
          <button
            type="button"
            onClick={() => step(-1)}
            disabled={!connected}
            className="flex h-1/2 w-6 items-center justify-center text-[8px] text-[var(--at-dim)] hover:bg-[#2a2a2a] hover:text-[var(--at-ink)] disabled:opacity-30"
            title="Previous preset"
          >
            ▲
          </button>
          <button
            type="button"
            onClick={() => step(1)}
            disabled={!connected}
            className="flex h-1/2 w-6 items-center justify-center border-t border-[#333] text-[8px] text-[var(--at-dim)] hover:bg-[#2a2a2a] hover:text-[var(--at-ink)] disabled:opacity-30"
            title="Next preset"
          >
            ▼
          </button>
        </div>
      </div>

      <button
        type="button"
        onClick={() => void savePreset(name)}
        disabled={!connected || !preset}
        className="at-btn at-focus flex h-8 w-8 items-center justify-center disabled:opacity-30"
        title="Save preset"
      >
        <SaveGlyph />
      </button>

      {/* Wordmark */}
      <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 select-none">
        <span className="at-wordmark text-[17px] text-[var(--at-ink)]">
          AME200 Pro
        </span>
        <span className="at-wordmark ml-1.5 text-[17px] text-[var(--at-orange)]">
          Cross
        </span>
      </div>

      {/* View tabs */}
      <nav className="ml-auto flex items-center gap-1">
        {(["presets", "ir", "settings"] as const).map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => onViewChange(item)}
            data-active={view === item}
            className="at-tab at-focus"
          >
            {item === "ir" ? "IR/ADT" : item}
          </button>
        ))}
      </nav>

      <span className="mx-1 h-6 w-px bg-[var(--at-line)]" />

      {/* Connection state */}
      <div className="flex items-center gap-2 pr-1">
        <span className="flex items-center gap-1.5 text-[10px] text-[var(--at-dim)]">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              connected
                ? "bg-[#9fd06a] shadow-[0_0_5px_rgba(159,208,106,0.9)]"
                : status === "connecting"
                  ? "animate-pulse bg-[var(--at-orange)]"
                  : "bg-[#555]"
            }`}
            aria-hidden
          />
          {connected
            ? firmwareVersion ?? "connected"
            : status === "connecting"
              ? "connecting…"
              : "offline"}
        </span>
        {connected ? (
          <>
            <button
              type="button"
              onClick={() => void reconnect()}
              title="Reconnect the device"
              aria-label="Reconnect device"
              className="at-btn at-focus flex h-7 w-7 items-center justify-center"
            >
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                <path d="M10.2 5A4.4 4.4 0 1 0 10 7.6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                <path d="M10.4 1.8v3.4H7" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => void disconnect()}
              className="at-btn at-focus px-2.5 py-1 text-[10px] uppercase tracking-[0.08em]"
            >
              Disconnect
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={status === "connecting"}
            onClick={() => void connect()}
            className="at-btn-accent at-focus px-3 py-1 text-[10px] uppercase tracking-[0.08em] disabled:opacity-50"
          >
            {status === "connecting" ? "Connecting…" : "Connect"}
          </button>
        )}
      </div>

      {error ? (
        <span
          className="absolute left-1/2 top-11 z-30 max-w-lg -translate-x-1/2 truncate rounded-sm border border-[#6a2c24] bg-[#2a1512] px-3 py-1 text-[10px] text-[#e0a090]"
          title={error}
        >
          {error}
        </span>
      ) : null}
    </header>
  );
}

function FolderGlyph() {
  return (
    <svg width="14" height="12" viewBox="0 0 14 12" fill="none" aria-hidden="true">
      <path
        d="M1 2.5h4l1.2 1.5H13v6.5H1V2.5Z"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SaveGlyph() {
  return (
    <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true">
      <path
        d="M2 1.5h7l2.5 2.5v7.5H2V1.5Z"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path d="M4 1.5v3h5v-3M4 11.5V8h5v3.5" stroke="currentColor" strokeWidth="1.1" />
    </svg>
  );
}
