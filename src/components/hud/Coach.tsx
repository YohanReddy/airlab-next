"use client";
import { useEffect, useState } from "react";
import { onGesture } from "@/lib/controller";
import type { GestureEvent } from "@/lib/gestures/engine";
import { useApp } from "@/lib/store";

const STEPS: { icon: string; say: string; sub: string; done: (e: GestureEvent) => boolean }[] = [
  { icon: "🤏", say: "Pinch to press", sub: "Tap thumb and index together, anywhere", done: (e) => e.type === "tap" || e.type === "double-tap" },
  { icon: "🤏➰", say: "Pinch and move to spin", sub: "Let go mid-swing and it keeps turning", done: (e) => e.type === "drag-end" },
  { icon: "✊", say: "Make a fist to grab it", sub: "Move it, pull it toward you, twist your wrist", done: (e) => e.type === "grab-end" },
  { icon: "🙌", say: "Use both hands", sub: "Pinch or grab with both, then stretch and twist", done: (e) => e.type === "two-end" },
  { icon: "🖐️", say: "Show your palm for the menu", sub: "Hold it still, facing the screen", done: (e) => e.type === "menu" },
];
const KEY = "airlab.coach.v2";

/** First time the hands come on: five moves, each ticked off as you do it. */
export function Coach() {
  const camera = useApp((s) => s.camera);
  const [step, setStep] = useState<number | null>(null);

  useEffect(() => {
    if (camera !== "on" || localStorage.getItem(KEY)) return;
    let i = 0;
    const show = () => setStep(i);
    const t = window.setTimeout(show, 600);
    const off = onGesture((e) => {
      if (!STEPS[i]?.done(e)) return;
      i++;
      if (i >= STEPS.length) { localStorage.setItem(KEY, "1"); window.setTimeout(() => setStep(null), 900); setStep(STEPS.length); }
      else setStep(i);
    });
    return () => { clearTimeout(t); off(); };
  }, [camera]);

  if (step === null || camera !== "on") return null;
  const finish = () => { localStorage.setItem(KEY, "1"); setStep(null); };
  const done = step >= STEPS.length;
  const s = STEPS[Math.min(step, STEPS.length - 1)];
  return (
    <div className="panel fade-up absolute bottom-28 left-1/2 z-40 flex w-[min(440px,92vw)] -translate-x-1/2 items-center gap-4 !rounded-[22px] px-5 py-4">
      <div key={step} className="fade-up grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/70 text-2xl shadow-sm">{done ? "✨" : s.icon}</div>
      <div className="min-w-0 flex-1">
        <div className="eyebrow">{done ? "You're set" : `Hands · ${step + 1} of ${STEPS.length}`}</div>
        <div key={"t" + step} className="fade-up text-[15px] font-medium">{done ? "That's the whole language." : s.say}</div>
        {!done && <div className="text-[12px] text-[var(--dim)]">{s.sub}</div>}
        <div className="mt-2 flex gap-1">
          {STEPS.map((_, i) => <span key={i} className="h-1 flex-1 rounded-full transition-colors" style={{ background: i < step ? "var(--accent)" : "rgba(13,27,42,.1)" }} />)}
        </div>
      </div>
      {!done && <button data-g className="btn shrink-0 !px-3 !py-1.5 text-[11px]" onClick={finish}>Skip</button>}
    </div>
  );
}
