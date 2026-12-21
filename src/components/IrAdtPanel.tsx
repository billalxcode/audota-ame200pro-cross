import { useCallback, useEffect, useState } from "react";
import { confirm, open } from "@tauri-apps/plugin-dialog";

import { commands, type IrSlotInfo } from "../bindings";
import { useDeviceStore } from "../store/device";

type SlotKind = "IR" | "ADT";

export function IrAdtPanel() {
  const status = useDeviceStore((state) => state.status);
  const [irList, setIrList] = useState<IrSlotInfo[]>([]);
  const [adtList, setAdtList] = useState<IrSlotInfo[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (status !== "connected") return;
    setBusy("Loading slots…");
    try {
      const [irs, adts] = await Promise.all([
        commands.getIrList(),
        commands.getAdtList(),
      ]);
      setIrList(irs);
      setAdtList(adts);
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBusy(null);
    }
  }, [status]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function importSlot(kind: SlotKind, position: number) {
    const path = await open({
      multiple: false,
      filters:
        kind === "IR"
          ? [{ name: "WAV", extensions: ["wav"] }]
          : [{ name: "ADT/GNR", extensions: ["gnr", "adt"] }],
    });
    if (typeof path !== "string") return;
    setBusy(`Importing ${kind} slot ${position + 1}…`);
    try {
      if (kind === "IR") {
        await commands.importIrFile(position, path);
      } else {
        await commands.importAdtFile(position, path);
      }
      await refresh();
      setMessage(`${kind} slot ${position + 1} imported from ${path}`);
    } catch (error) {
      setBusy(null);
      setMessage(String(error));
    }
  }

  async function removeSlot(kind: SlotKind, slot: IrSlotInfo) {
    const ok = await confirm(
      `Remove ${kind} slot ${slot.index + 1} (${slot.name || "Empty"})?`,
      { title: "Confirm removal", kind: "warning" },
    );
    if (!ok) return;
    setBusy(`Removing ${kind} slot ${slot.index + 1}…`);
    try {
      if (kind === "IR") {
        await commands.removeIr(slot.index);
      } else {
        await commands.removeAdt(slot.index);
      }
      await refresh();
      setMessage(`${kind} slot ${slot.index + 1} removed`);
    } catch (error) {
      setBusy(null);
      setMessage(String(error));
    }
  }

  if (status !== "connected") {
    return (
      <section className="flex flex-1 items-center justify-center p-6 text-sm text-[var(--at-dim)]">
        Connect to manage IR and ADT slots.
      </section>
    );
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
      {busy ? (
        <p className="mb-2 animate-pulse text-xs text-[var(--at-orange)]">{busy}</p>
      ) : null}
      {message ? (
        <p className="mb-2 truncate text-xs text-[var(--at-muted)]" title={message}>
          {message}
        </p>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <SlotCard
          title="IR slots"
          subtitle="20 impulse-response slots (WAV → 2048 samples)"
          kind="IR"
          slots={irList}
          onImport={importSlot}
          onRemove={removeSlot}
        />
        <SlotCard
          title="ADT slots"
          subtitle="10 neural model slots (ADT/GNR, 10240 bytes)"
          kind="ADT"
          slots={adtList}
          onImport={importSlot}
          onRemove={removeSlot}
        />
      </div>
    </section>
  );
}

interface SlotCardProps {
  title: string;
  subtitle: string;
  kind: SlotKind;
  slots: IrSlotInfo[];
  onImport: (kind: SlotKind, position: number) => Promise<void>;
  onRemove: (kind: SlotKind, slot: IrSlotInfo) => Promise<void>;
}

function SlotCard({
  title,
  subtitle,
  kind,
  slots,
  onImport,
  onRemove,
}: SlotCardProps) {
  return (
    <article className="rounded-[2px] border border-[var(--at-line)] bg-[var(--at-panel)]">
      <header className="border-b border-[var(--at-line)] px-3 py-2">
        <h3 className="text-sm font-medium">{title}</h3>
        <p className="text-[11px] text-[var(--at-dim)]">{subtitle}</p>
      </header>
      <ul className="divide-y divide-neutral-800/60">
        {slots.map((slot) => (
          <li
            key={slot.index}
            className="flex items-center gap-2 px-3 py-1.5 text-xs"
          >
            <span className="w-6 text-right font-mono text-[11px] text-[var(--at-dim)]">
              {slot.index + 1}
            </span>
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                slot.status ? "bg-emerald-400" : "bg-neutral-700"
              }`}
            />
            <span className="min-w-0 flex-1 truncate text-[var(--at-ink)]">
              {slot.name || "Empty"}
            </span>
            <button
              type="button"
              onClick={() => void onImport(kind, slot.index)}
              className="rounded border border-[var(--at-line)] px-1.5 py-0.5 text-[11px] text-[var(--at-muted)] transition-colors hover:border-[var(--at-orange)]/60 hover:text-[var(--at-orange)]"
            >
              Import
            </button>
            <button
              type="button"
              disabled={!slot.status}
              onClick={() => void onRemove(kind, slot)}
              className="rounded border border-[var(--at-line)] px-1.5 py-0.5 text-[11px] text-[var(--at-muted)] transition-colors hover:border-red-500/60 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-30"
            >
              Remove
            </button>
          </li>
        ))}
        {slots.length === 0 ? (
          <li className="px-3 py-2 text-xs text-[var(--at-dim)]">No slots loaded.</li>
        ) : null}
      </ul>
    </article>
  );
}
