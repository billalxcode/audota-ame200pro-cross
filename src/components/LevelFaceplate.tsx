import type { EffectDto } from "../bindings";
import {
  effectDef,
  paramLabel,
  paramToUi,
  uiToParam,
} from "../catalogs";
import { useDeviceStore } from "../store/device";
import { Knob } from "./Knob";

interface LevelFaceplateProps {
  chainIndex: number;
  effect: EffectDto;
}

/**
 * Hardware-style editor for the level effect: a brushed graphite volume
 * pedal with one large output knob, a dB scale and the usual LED/footswitch.
 */
export function LevelFaceplate({ chainIndex, effect }: LevelFaceplateProps) {
  const updateEffectParam = useDeviceStore((state) => state.updateEffectParam);
  const toggleEffect = useDeviceStore((state) => state.toggleEffect);

  const def = effectDef(effect.effectIndex);
  if (!def) return null;

  const powered = effect.status === 1;
  const normalized = effect.params[0] ?? 0;
  const param = def.effect_param_list[0];
  const uiValue = param ? paramToUi(param, normalized) : 0;
  const minDb = param?.min ?? -60;
  const maxDb = param?.max ?? 0;
  const position =
    ((uiValue - minDb) / Math.max(1, maxDb - minDb)) * 100;

  return (
    <section className="overflow-hidden rounded-[2px] border border-[var(--at-line)] bg-[var(--at-panel)] shadow-[0_2px_10px_rgba(0,0,0,0.5)]">
      <div className="flex items-center gap-2 border-b border-[var(--at-line)] bg-[var(--at-panel-2)] px-2.5 py-1.5 text-[11px]">
        <span className="rounded-[2px] border border-[var(--at-line)] bg-[#111] px-1.5 py-0.5 font-mono text-[10px] text-[var(--at-orange)]">
          SLOT {chainIndex}
        </span>
        <span className="truncate text-[var(--at-muted)]">Level</span>
        <span
          className={`ml-auto flex items-center gap-1.5 text-[10px] ${
            powered ? "text-[#9fd06a]" : "text-[var(--at-dim)]"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              powered
                ? "bg-[#9fd06a] shadow-[0_0_5px_rgba(159,208,106,0.9)]"
                : "bg-[#555]"
            }`}
          />
          {powered ? "on" : "off"}
        </span>
      </div>

      <div className="flex justify-center bg-[#0f0f0f] p-4">
        <div
          className="relative w-full max-w-sm rounded-[3px] border border-black/70 px-6 pb-4 pt-4 shadow-[0_8px_18px_rgba(0,0,0,0.6)]"
          style={{
            background:
              "linear-gradient(180deg,#3a3d40,#26282a 55%,#171819)",
            color: "#eceff0",
          }}
        >
          {["left-1.5 top-1.5", "right-1.5 top-1.5", "bottom-1.5 left-1.5", "bottom-1.5 right-1.5"].map(
            (pos) => (
              <span
                key={pos}
                className={`absolute ${pos} h-2 w-2 rounded-full border border-black/50 bg-neutral-400/70`}
              />
            ),
          )}

          <div className="flex items-start justify-between">
            <div>
              <div className="at-label text-[8px] font-bold tracking-[0.3em] opacity-70">
                AME · Utility
              </div>
              <div className="at-wordmark text-xl leading-tight">Level</div>
            </div>
            <span className="flex flex-col items-center gap-0.5">
              <span
                className="h-2.5 w-2.5 rounded-full border border-black/60"
                style={{
                  background: powered ? "#9fd06a" : "#3f3f46",
                  boxShadow: powered ? "0 0 8px #9fd06a" : "none",
                }}
              />
              <span className="at-label text-[7px]">On</span>
            </span>
          </div>

          <div className="mt-3 flex justify-center">
            {param ? (
              <Knob
                label={paramLabel(param.label)}
                value={normalized}
                display={`${uiValue.toFixed(1)} dB`}
                defaultValue={uiToParam(param, param.default)}
                textColor="#eceff0"
                finish="black"
                size={92}
                onChange={(value) => updateEffectParam(chainIndex, 0, value)}
              />
            ) : null}
          </div>

          {/* dB scale */}
          <div className="mt-3">
            <div className="relative h-2 overflow-hidden rounded-full border border-black/50 bg-[#0c0d0d]">
              <div
                className="absolute inset-y-0 left-0"
                style={{
                  width: `${position}%`,
                  background:
                    "linear-gradient(90deg,rgba(231,138,46,0.25),rgba(231,138,46,0.75))",
                }}
              />
              <div
                className="absolute inset-y-[-2px] w-[2px] bg-[#f0d6a8]"
                style={{ left: `calc(${position}% - 1px)` }}
              />
            </div>
            <div className="mt-1 flex justify-between font-mono text-[8px] text-[var(--at-dim)]">
              <span>{minDb} dB</span>
              <span>0 dB</span>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between">
            <span className="at-label text-[7px] opacity-60">Input</span>
            <button
              type="button"
              title={powered ? "Turn off" : "Turn on"}
              aria-pressed={powered}
              onClick={() => void toggleEffect(chainIndex)}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-black/50 shadow-lg transition-transform active:translate-y-0.5"
              style={{
                background:
                  "radial-gradient(circle at 35% 30%,#f4f4f5,#a1a1aa 55%,#52525b)",
              }}
            >
              <span
                className="flex h-5 w-5 items-center justify-center rounded-full border border-black/30"
                style={{
                  background:
                    "radial-gradient(circle at 40% 35%,#fafafa,#d4d4d8 60%,#a1a1aa)",
                }}
              />
            </button>
            <span className="at-label text-[7px] opacity-60">Output</span>
          </div>
        </div>
      </div>
    </section>
  );
}
