"use client";
import { useEffect, useState } from "react";
import { Boxes, Layers, Library, Mic, PenLine, RotateCcw, Tag, FlaskConical, Rotate3d, Focus } from "lucide-react";
import { actions } from "@/lib/actions";
import { useApp } from "@/lib/store";

type AppFx = ReturnType<typeof useApp.getState>["fx"];
import { toggleListening } from "@/lib/voice/speech";

/* ---------- boot: the sky clears and the lab comes online ---------- */
const LINES = ["optics", "hand tracking", "voice", "model archive", "ARC"];

export function Boot() {
  const booted = useApp((s) => s.booted);
  const [n, setN] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setN((v) => v + 1), 180);
    const done = setTimeout(() => useApp.getState().set({ booted: true }), LINES.length * 180 + 700);
    return () => { clearInterval(t); clearTimeout(done); };
  }, []);
  if (booted) return null;
  const leaving = n > LINES.length + 1;
  return (
    <div className="absolute inset-0 z-[60] grid place-items-center transition-opacity duration-500"
      style={{ background: "linear-gradient(180deg,#cfe5f6,#f4f9fd 70%)", opacity: leaving ? 0 : 1 }}>
      <div className="w-64 text-center">
        <div className="text-3xl font-light tracking-[0.5em]">AIR<span className="text-[var(--accent)]">LAB</span></div>
        <div className="mt-6 h-px w-full overflow-hidden bg-[var(--line)]">
          <div className="h-full bg-[var(--accent)] transition-all duration-200" style={{ width: `${Math.min(1, n / LINES.length) * 100}%` }} />
        </div>
        <div className="mono mt-3 h-4 text-[10px] uppercase tracking-[0.25em] text-[var(--dim)]">{LINES[Math.min(n, LINES.length - 1)]} · online</div>
      </div>
    </div>
  );
}

/* ---------- radial quick menu, opened by holding an open palm ---------- */
export function Radial() {
  const at = useApp((s) => s.radial);
  const set = useApp((s) => s.set);
  if (!at) return null;
  const done = (fn: () => void) => () => { fn(); set({ radial: null }); };
  const items = [
    { l: "Separate", i: <Boxes size={18} />, f: actions.toggleExplode },
    { l: "Cutaway", i: <Layers size={18} />, f: () => actions.cutaway() },
    { l: "Labels", i: <Tag size={18} />, f: () => actions.labels() },
    { l: "Isolate", i: <Focus size={18} />, f: () => actions.isolate() },
    { l: "Write", i: <PenLine size={18} />, f: () => actions.mode("write") },
    { l: "Quiz", i: <FlaskConical size={18} />, f: () => actions.mode("quiz") },
    { l: "Archive", i: <Library size={18} />, f: () => actions.library(true) },
    { l: "Voice", i: <Mic size={18} />, f: toggleListening },
    { l: "Spin", i: <Rotate3d size={18} />, f: () => actions.autoSpin() },
    { l: "Reset", i: <RotateCcw size={18} />, f: actions.reset },
  ];
  return (
    <div className="pointer-events-none absolute inset-0 z-40" style={{ background: `radial-gradient(circle at ${at[0]}px ${at[1]}px, rgba(244,249,253,.7), transparent 50%)` }}>
      <div className="absolute" style={{ left: at[0], top: at[1] }}>
        <svg className="absolute -left-[170px] -top-[170px]" width="340" height="340" viewBox="-170 -170 340 340" style={{ animation: "spin 40s linear infinite" }}>
          <circle r="150" fill="none" stroke="#2b7fff" strokeOpacity="0.35" strokeDasharray="1 7" strokeLinecap="round" />
        </svg>
        {items.map((it, k) => {
          const a = (k / items.length) * Math.PI * 2 - Math.PI / 2;
          return (
            <button key={it.l} data-g onClick={done(it.f)} className="btn panel pointer-events-auto fade-up absolute !flex-col !gap-1 !p-0 grid h-[72px] w-[72px] place-items-center !rounded-full"
              style={{ left: Math.cos(a) * 142 - 36, top: Math.sin(a) * 142 - 36, animationDelay: k * 22 + "ms", justifyItems: "center" }}>
              {it.i}<span className="text-[10px]">{it.l}</span>
            </button>
          );
        })}
        <div className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--sun)]" />
      </div>
    </div>
  );
}

/* ---------- gesture guide ---------- */
type G = [string, string, string, string];
const GESTURES: G[] = [
  ["🤏", "Pinch", "Press a button, pick a part. Pinch empty space to let go", "thumb taps index"],
  ["🤏🤏", "Double pinch", "Isolate a part. On empty space, recentre", "two quick taps"],
  ["🤏➰", "Pinch + move", "Spin the model. Let go mid-swing and it coasts", "like turning a globe"],
  ["🤏⏸", "Pinch, hold, move", "Pick a part up and pull it out", "hold still a beat first"],
  ["✊", "Fist", "Grab the hologram: move it, pull it closer, twist it", "close your hand on it"],
  ["✊💨", "Throw", "Grab and fling sideways for the next model", "fast, then open"],
  ["🤏 🤏", "Two hands", "Pinch or grab with both: stretch, twist, move", "like a real object"],
  ["🙌", "Two open palms", "Pull apart to separate, push together to assemble", "both hands open"],
  ["🖐️", "Palm to the screen", "Menu opens at your hand", "hold still a moment"],
  ["✋💥", "Repulsor", "Thrust your palm at the camera: blast it apart", "fast, toward the screen"],
  ["🫰", "Snap", "Isolate the selected part, or cut it open", "thumb off the middle finger"],
];

export function Guide() {
  const open = useApp((s) => s.guide);
  const set = useApp((s) => s.set);
  if (!open) return null;
  return (
    <div className="absolute inset-0 z-[45] grid place-items-center bg-[rgba(230,240,250,.5)] backdrop-blur-sm" onClick={() => set({ guide: false })}>
      <div className="panel fade-up max-h-[86vh] w-[min(900px,94vw)] overflow-y-auto p-7" data-scroll onClick={(e) => e.stopPropagation()}>
        <div className="mb-5 flex items-end justify-between">
          <div><div className="eyebrow">Interface</div><h2 className="text-2xl font-light">Gestures & voice</h2></div>
          <button data-g className="btn" onClick={() => set({ guide: false })}>Close · Esc</button>
        </div>
        <div className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
          {GESTURES.map(([e, g, d, h]) => (
            <div key={g} className="flex items-center gap-3 border-b border-[var(--line)] py-2">
              <div className="w-12 shrink-0 text-center text-xl">{e}</div>
              <div className="min-w-0">
                <div className="text-[13px] font-medium">{g} <span className="mono ml-1 text-[10px] font-normal text-[var(--dim)]">{h}</span></div>
                <div className="text-[13px] text-[var(--dim)]">{d}</div>
              </div>
            </div>
          ))}
        </div>
        <p className="mono mt-5 text-[11px] leading-relaxed text-[var(--dim)]">
          VOICE — “separate”, “cutaway”, “isolate this”, “show the heart”, “open the archive”, “find a brain”, “where is the nucleus”, “quiz me”, “zoom in”, or ask anything. With wake word on, start with “ARC” (or Jarvis, Friday, Edith).<br />
          MOUSE — drag to spin, shift-drag a part to pull it out, wheel to zoom, double-click to isolate.<br />
          KEYS — E separate · C cutaway · L labels · I isolate · W write · Q quiz · B archive · R reset · V voice · H hands · A passthrough · ← → model · 1–9 open
        </p>
      </div>
    </div>
  );
}

export function Toast() {
  const [shown, setShown] = useState<{ id: number; text: string } | null>(null);
  useEffect(() => {
    let timer = 0;
    const unsub = useApp.subscribe((s, prev) => {
      if (!s.toast || s.toast === prev.toast) return;
      setShown(s.toast);
      clearTimeout(timer);
      timer = window.setTimeout(() => setShown(null), 2200);
    });
    return () => { unsub(); clearTimeout(timer); };
  }, []);
  if (!shown) return null;
  return <div key={shown.id} className="panel fade-up pointer-events-none absolute left-1/2 top-24 z-40 -translate-x-1/2 !rounded-full px-4 py-2 text-[12px] font-medium">{shown.text}</div>;
}

/* ---------- one-shot effects: repulsor ripple, snap dust, portal ring, clap flash ---------- */
export function Fx() {
  const [list, setList] = useState<(NonNullable<AppFx> & { dust: [number, number][] })[]>([]);
  useEffect(() => {
    const timers = new Set<number>();
    const unsub = useApp.subscribe((s, prev) => {
      const fx = s.fx;
      if (!fx || fx === prev.fx) return;
      const dust = Array.from({ length: 22 }, (): [number, number] => { const a = Math.random() * Math.PI * 2, d = 60 + Math.random() * 160; return [Math.cos(a) * d, Math.sin(a) * d - 80]; });
      setList((l) => [...l, { ...fx, dust }]);
      const t = window.setTimeout(() => { timers.delete(t); setList((l) => l.filter((x) => x.id !== fx.id)); }, 1400);
      timers.add(t);
    });
    return () => { unsub(); timers.forEach(clearTimeout); };
  }, []);
  return (
    <div className="pointer-events-none fixed inset-0 z-[35] overflow-hidden">
      {list.map((f) => {
        if (f.kind === "grab")
          return <span key={f.id} className="absolute h-24 w-24 rounded-full border-2 border-[var(--accent)]" style={{ left: f.x, top: f.y, animation: "grip .45s cubic-bezier(.2,.8,.3,1) both" }} />;
        if (f.kind === "throw")
          return <span key={f.id} className="absolute h-[70vh] w-40 rounded-full" style={{ left: f.x, top: f.y, background: "radial-gradient(closest-side, rgba(43,127,255,.35), transparent)", animation: "ripple .7s ease-out both" }} />;
        if (f.kind === "push" || f.kind === "clap")
          return [0, 1, 2].map((k) => (
            <span key={f.id + "-" + k} className="absolute rounded-full" style={{
              left: f.x, top: f.y, width: f.kind === "clap" ? 1400 : 700, height: f.kind === "clap" ? 1400 : 700,
              border: `${3 - k}px solid ${f.kind === "clap" ? "rgba(255,138,61,.6)" : "rgba(43,127,255,.55)"}`,
              boxShadow: f.kind === "push" ? "0 0 60px rgba(43,127,255,.25) inset" : undefined,
              animation: `ripple ${0.9 + k * 0.15}s cubic-bezier(.15,.7,.3,1) ${k * 0.08}s both`,
            }} />
          ));
        if (f.kind === "portal")
          return (
            <svg key={f.id} className="absolute" width="520" height="520" viewBox="-260 -260 520 520" style={{ left: f.x, top: f.y, animation: "drift 1.3s ease-out both" }}>
              {Array.from({ length: 36 }, (_, i) => {
                const a = (i / 36) * Math.PI * 2;
                return <circle key={i} cx={Math.cos(a) * 200} cy={Math.sin(a) * 200} r={i % 3 ? 2 : 4} fill={i % 2 ? "#ff8a3d" : "#ffb070"} />;
              })}
              <circle r="200" fill="none" stroke="#ff8a3d" strokeWidth="2" strokeDasharray="30 12 4 12" />
              <circle r="170" fill="none" stroke="#ff8a3d" strokeOpacity=".5" strokeWidth="1" />
            </svg>
          );
        // snap: a puff of dust drifting up and away
        return f.dust.map(([dx, dy], i) => {
          return (
            <span key={f.id + "-" + i} className="absolute h-1.5 w-1.5 rounded-full" style={{
              left: f.x, top: f.y, background: i % 3 ? "#8aa4ba" : "#ff8a3d",
              animation: `dust-${f.id}-${i} 1.1s ease-out both`,
            }}>
              <style>{`@keyframes dust-${f.id}-${i}{from{transform:translate(-50%,-50%)}to{transform:translate(${dx}px,${dy}px) scale(.3);opacity:0}}`}</style>
            </span>
          );
        });
      })}
    </div>
  );
}
