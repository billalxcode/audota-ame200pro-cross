import { useCallback, useEffect, useState } from "react";
import { confirm, open, save } from "@tauri-apps/plugin-dialog";

import { commands, events, type SettingsDto } from "../bindings";
import { useDeviceStore } from "../store/device";

export function SettingsPanel() {
  const status = useDeviceStore((state) => state.status);
  const [settings, setSettings] = useState<SettingsDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupProgress, setBackupProgress] = useState<string | null>(null);

  useEffect(() => {
    const unlisten = events.backupProgressEvent.listen(({ payload }) => {
      setBackupProgress(`${payload.stage}: ${payload.done}/${payload.total}`);
    });
    return () => {
      void unlisten.then((stop) => stop());
    };
  }, []);

  const refresh = useCallback(async () => {
    if (status !== "connected") return;
    setBusy(true);
    try {
      setSettings(await commands.getDeviceSetting());
      setMessage(null);
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBusy(false);
    }
  }, [status]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function apply(action: () => Promise<unknown>, label: string) {
    setBusy(true);
    try {
      await action();
      setMessage(`${label} applied`);
      await refresh();
    } catch (error) {
      setBusy(false);
      setMessage(String(error));
    }
  }

  async function handleExportBackup() {
    const path = await save({
      defaultPath: "AME200-PRO-BACKUP.ameprobk",
      filters: [{ name: "AME 200 Pro backup", extensions: ["ameprobk"] }],
    });
    if (typeof path !== "string") return;
    setBackupBusy(true);
    setBackupProgress("preset: 0/200");
    try {
      await commands.exportBackupToFile(path);
      setMessage(`Backup exported to ${path}`);
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBackupBusy(false);
      setBackupProgress(null);
    }
  }

  async function handleRestoreBackup() {
    const path = await open({
      multiple: false,
      filters: [{ name: "AME 200 Pro backup", extensions: ["ameprobk"] }],
    });
    if (typeof path !== "string") return;
    const ok = await confirm(
      "Restore this backup? ALL presets, IR/ADT slots and device settings on the pedal will be overwritten.",
      { title: "Restore backup", kind: "warning" },
    );
    if (!ok) return;
    setBackupBusy(true);
    setBackupProgress("preset: 0/200");
    try {
      await commands.restoreBackupFromFile(path);
      setMessage(
        "Restore finished. If the pedal rebooted, reconnect the device.",
      );
      await refresh();
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBackupBusy(false);
      setBackupProgress(null);
    }
  }

  if (status !== "connected") {
    return (
      <section className="flex flex-1 items-center justify-center p-6 text-sm text-[var(--at-dim)]">
        Connect to view device settings.
      </section>
    );
  }

  if (!settings) {
    return (
      <section className="flex flex-1 items-center justify-center p-6 text-sm text-[var(--at-dim)]">
        {busy ? "Loading settings…" : "No settings loaded."}
      </section>
    );
  }

  const usb = (value: number | null) => `${((value ?? 0) * 100).toFixed(0)}%`;

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
      {message ? (
        <p className="mb-2 truncate text-xs text-[var(--at-muted)]" title={message}>
          {message}
        </p>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Global">
          <Row label="Global BPM">
            <BpmField
              value={settings.globalBpmValue ?? 120}
              onCommit={(bpm) =>
                void apply(() => commands.setGlobalBpm(bpm), "Global BPM")
              }
            />
          </Row>
          <Row label="Global BPM status">
            <Toggle
              checked={settings.globalBpmStatus === 1}
              onChange={(enabled) =>
                void apply(
                  () => commands.setGlobalBpmStatus(enabled),
                  "BPM status",
                )
              }
            />
          </Row>
          <Row label="Global cab">
            <Toggle
              checked={settings.cabSw === 1}
              onChange={(enabled) =>
                void apply(() => commands.setGlobalCab(enabled), "Global cab")
              }
            />
          </Row>
          <Row label="Language">
            <select
              value={settings.language}
              onChange={(event) =>
                void apply(
                  () => commands.setLanguage(Number(event.target.value)),
                  "Language",
                )
              }
              className="rounded border border-[var(--at-line)] bg-[var(--at-panel)] px-2 py-1 text-xs focus:border-[var(--at-orange)] focus:outline-none"
            >
              <option value={1}>English</option>
              <option value={0}>Chinese</option>
            </select>
          </Row>
        </Card>

        <Card title="Device state">
          <Info label="Active preset" value={`#${settings.currentPresetIndex}`} />
          <Info label="System cab" value={String(settings.systemCab)} />
          <Info label="Brightness" value={String(settings.brightness)} />
          <Info
            label="Ctrl function"
            value={String(settings.ctrlFunState)}
          />
          <Info
            label="Ctrl effect mask"
            value={`0x${settings.ctrlEffectState.toString(16).padStart(4, "0")}`}
          />
          <Info label="USB wet L/R" value={`${usb(settings.usbWetL)} / ${usb(settings.usbWetR)}`} />
          <Info
            label="USB playback L/R"
            value={`${usb(settings.usbPlaybackL)} / ${usb(settings.usbPlaybackR)}`}
          />
        </Card>

        <Card title="Backup">
          <p className="text-[11px] text-[var(--at-dim)]">
            Export restores the full device contents (200 presets, IR/ADT
            slots, settings) to a .ameprobk file. Restore overwrites all of
            them and can take several minutes.
          </p>
          {backupProgress ? (
            <p className="animate-pulse font-mono text-[11px] text-[var(--at-orange)]">
              {backupProgress}
            </p>
          ) : null}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={backupBusy}
              onClick={() => void handleExportBackup()}
              className="rounded-[2px] border border-[#8a5a1c] bg-[#2a2418] px-3 py-1 text-xs text-[var(--at-orange)] transition-colors hover:bg-[#3a3020] disabled:opacity-50"
            >
              Export backup
            </button>
            <button
              type="button"
              disabled={backupBusy}
              onClick={() => void handleRestoreBackup()}
              className="rounded-[2px] border border-red-500/50 bg-red-500/10 px-3 py-1 text-xs text-red-300 transition-colors hover:bg-red-500/20 disabled:opacity-50"
            >
              Restore backup
            </button>
          </div>
        </Card>

        <Card title={`Raw struct (${settings.raw.length} bytes)`}>
          <code className="block break-all font-mono text-[10px] leading-4 text-[var(--at-dim)]">
            {settings.raw.map((b) => b.toString(16).padStart(2, "0")).join(" ")}
          </code>
          {busy ? (
            <p className="mt-1 animate-pulse text-[11px] text-[var(--at-orange)]">
              talking to device…
            </p>
          ) : null}
        </Card>
      </div>
    </section>
  );
}

function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <article className="rounded-[2px] border border-[var(--at-line)] bg-[var(--at-panel)]">
      <header className="border-b border-[var(--at-line)] px-3 py-2 text-sm font-medium">
        {title}
      </header>
      <div className="space-y-2 p-3">{children}</div>
    </article>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 text-xs">
      <span className="text-[var(--at-muted)]">{label}</span>
      {children}
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-xs">
      <span className="text-[var(--at-muted)]">{label}</span>
      <span className="font-mono text-[var(--at-ink)]">{value}</span>
    </div>
  );
}

function Toggle({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative h-5 w-9 rounded-full transition-colors ${
        checked ? "bg-emerald-500/70" : "bg-neutral-700"
      }`}
    >
      <span
        className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${
          checked ? "left-[18px]" : "left-0.5"
        }`}
      />
    </button>
  );
}

function BpmField({
  value,
  onCommit,
}: {
  value: number;
  onCommit: (value: number) => void;
}) {
  const [text, setText] = useState(value.toFixed(1));

  useEffect(() => {
    setText(value.toFixed(1));
  }, [value]);

  function commit() {
    const parsed = Number.parseFloat(text);
    if (Number.isFinite(parsed) && parsed >= 40 && parsed <= 260) {
      onCommit(parsed);
    } else {
      setText(value.toFixed(1));
    }
  }

  return (
    <input
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") commit();
      }}
      inputMode="decimal"
      className="w-16 rounded border border-[var(--at-line)] bg-[var(--at-panel)] px-2 py-1 text-right font-mono text-xs focus:border-[var(--at-orange)] focus:outline-none"
    />
  );
}
