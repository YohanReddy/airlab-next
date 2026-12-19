"use client";
import { useApp } from "@/lib/store";
import { toggleListening } from "@/lib/voice/speech";

/** ARC: a small glass sky-orb that listens, thinks and speaks. */
export function Assistant() {
  const listening = useApp((s) => s.listening);
  const speaking = useApp((s) => s.speaking);
  const thinking = useApp((s) => s.thinking);
  const transcript = useApp((s) => s.transcript);
  const last = useApp((s) => s.log[s.log.length - 1]);
  const neural = useApp((s) => s.neural);
  const np = useApp((s) => s.neuralProgress);
  const state = speaking ? "speaking" : thinking ? "thinking" : listening ? "listening" : "idle";
  const halo = state === "listening" ? "rgba(255,138,61,.45)" : "rgba(43,127,255,.35)";
  return (
    <div className="pointer-events-none absolute bottom-24 left-1/2 z-20 flex w-[min(600px,90vw)] -translate-x-1/2 items-center gap-4">
      <button
        data-g
        aria-label={listening ? "Stop listening" : "Start listening"}
        onClick={toggleListening}
        className="pointer-events-auto relative grid h-16 w-16 shrink-0 place-items-center rounded-full"
      >
        {state !== "idle" &&
          [0, 1].map((k) => (
            <span key={k} className="absolute inset-0 rounded-full" style={{ border: `1.5px solid ${halo}`, animation: `orb ${state === "speaking" ? 0.6 : 1.4}s ease-in-out ${k * 0.3}s infinite` }} />
          ))}
        <svg viewBox="-32 -32 64 64" className="absolute inset-0" style={{ animation: `spin ${state === "thinking" ? 1.2 : 18}s linear infinite` }}>
          <circle r="30" fill="none" stroke="#0d1b2a" strokeOpacity="0.15" strokeWidth="0.8" strokeDasharray="2 4" />
          <circle r="30" fill="none" stroke={state === "listening" ? "#ff8a3d" : "#2b7fff"} strokeWidth="1.6" strokeDasharray="22 200" strokeLinecap="round" />
        </svg>
        <span
          className="block h-9 w-9 rounded-full"
          style={{
            background: "radial-gradient(circle at 34% 28%, #fff 0%, #d8ecff 32%, #6fb0ff 70%, #2b7fff 100%)",
            boxShadow: `0 8px 24px -6px rgba(43,127,255,.6), inset 0 -4px 10px rgba(13,27,42,.12)${state === "listening" ? ", 0 0 0 5px rgba(255,138,61,.25)" : ""}`,
            animation: state === "speaking" ? "orb 0.5s ease-in-out infinite" : undefined,
          }}
        />
      </button>
      <div className="panel min-w-0 flex-1 px-4 py-3">
        <div className="eyebrow mb-1 flex justify-between"><span>ARC · {state}</span><span>{neural ? (np < 1 ? `neural voice ${Math.round(np * 100)}%` : "neural voice") : "system voice"}</span></div>
        {transcript ? (
          <p className="text-[14px] text-[var(--sun)]">“{transcript}”<span style={{ animation: "blink 1s infinite" }}>▍</span></p>
        ) : last ? (
          <p key={last.id} className="fade-up line-clamp-3 text-[14px] leading-snug" style={{ color: last.who === "you" ? "var(--dim)" : "var(--ink)" }}>
            {last.who === "you" ? "“" + last.text + "”" : last.text}
          </p>
        ) : (
          <p className="text-[14px] text-[var(--dim)]">Say “ARC, help”, or show your palm for the menu.</p>
        )}
      </div>
    </div>
  );
}
