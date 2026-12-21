import { useDeviceStore } from "../store/device";

export function DeviceBar() {
  const status = useDeviceStore((state) => state.status);
  const firmwareVersion = useDeviceStore((state) => state.firmwareVersion);
  const error = useDeviceStore((state) => state.error);
  const connect = useDeviceStore((state) => state.connect);
  const disconnect = useDeviceStore((state) => state.disconnect);

  const dot =
    status === "connected"
      ? "bg-emerald-400"
      : status === "connecting"
        ? "animate-pulse bg-amber-400"
        : "bg-neutral-600";

  const label =
    status === "connected"
      ? `Connected${firmwareVersion ? ` · firmware ${firmwareVersion}` : ""}`
      : status === "connecting"
        ? "Connecting…"
        : "Disconnected";

  return (
    <header className="flex items-center gap-3 border-b border-neutral-800 bg-neutral-900/80 px-4 py-2">
      <h1 className="text-sm font-semibold tracking-wide">AME200 Pro Cross</h1>
      <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden />
      <span className="text-xs text-neutral-400">{label}</span>
      {error ? (
        <span className="max-w-md truncate text-xs text-red-400" title={error}>
          {error}
        </span>
      ) : null}
      <div className="ml-auto">
        {status === "connected" ? (
          <button
            type="button"
            onClick={() => void disconnect()}
            className="rounded-md border border-neutral-700 px-3 py-1 text-xs text-neutral-300 transition-colors hover:border-red-500/60 hover:text-red-300"
          >
            Disconnect
          </button>
        ) : (
          <button
            type="button"
            disabled={status === "connecting"}
            onClick={() => void connect()}
            className="rounded-md bg-amber-500 px-4 py-1.5 text-sm font-semibold text-black shadow transition-colors hover:bg-amber-400 disabled:cursor-wait disabled:opacity-60"
          >
            {status === "connecting" ? "Connecting…" : "Connect device"}
          </button>
        )}
      </div>
    </header>
  );
}
