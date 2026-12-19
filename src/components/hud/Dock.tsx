"use client";
import { Boxes, Camera, Eraser, Focus, Layers, Library, Mic, PenLine, RotateCcw, ScanEye, Tag, Rotate3d, HelpCircle, FlaskConical, AudioWaveform } from "lucide-react";
import { actions } from "@/lib/actions";
import { useInk } from "@/lib/ink";
import { useApp } from "@/lib/store";
import { toggleListening } from "@/lib/voice/speech";

type Item = { id: string; label: string; icon: React.ReactNode; on?: boolean; run: () => void; key: string };

export function Dock({ startCamera }: { startCamera: () => void }) {
  const s = useApp();
  const items: Item[] = [
    { id: "explode", label: "Separate", key: "E", icon: <Boxes size={16} />, on: s.explode > 0.5, run: actions.toggleExplode },
    { id: "cut", label: "Cutaway", key: "C", icon: <Layers size={16} />, on: s.cutaway, run: () => actions.cutaway() },
    { id: "labels", label: "Labels", key: "L", icon: <Tag size={16} />, on: s.labels, run: () => actions.labels() },
    { id: "isolate", label: "Isolate", key: "I", icon: <Focus size={16} />, on: s.isolate, run: () => actions.isolate() },
    { id: "spin", label: "Auto spin", key: "␣", icon: <Rotate3d size={16} />, on: s.autoSpin, run: () => actions.autoSpin() },
    { id: "write", label: "Write", key: "W", icon: <PenLine size={16} />, on: s.mode === "write", run: () => actions.mode(s.mode === "write" ? "explore" : "write") },
    { id: "quiz", label: "Quiz", key: "Q", icon: <FlaskConical size={16} />, on: s.mode === "quiz", run: () => actions.mode(s.mode === "quiz" ? "explore" : "quiz") },
    { id: "reset", label: "Reset", key: "R", icon: <RotateCcw size={16} />, run: actions.reset },
  ];
  const camOn = s.camera === "on" || s.camera === "loading";
  return (
    <>
      <nav className="panel absolute left-5 top-1/2 z-20 flex -translate-y-1/2 flex-col p-1.5" aria-label="Controls">
        {items.map((i) => (
          <button key={i.id} data-g className="btn" aria-pressed={i.on ?? false} onClick={i.run} title={`${i.label} (${i.key})`}>
            {i.icon}
            <span className="hidden w-20 text-left xl:block">{i.label}</span>
          </button>
        ))}
        {useInk.getState().strokes[s.model().id]?.length ? (
          <button data-g className="btn" onClick={() => useInk.getState().clear(s.model().id)}><Eraser size={16} /><span className="hidden w-20 text-left xl:block">Clear ink</span></button>
        ) : null}
      </nav>
      <nav className="panel absolute bottom-5 left-1/2 z-20 flex -translate-x-1/2 gap-1 !rounded-full p-1.5" aria-label="Systems">
        <button data-g className="btn !rounded-full" aria-pressed={s.libraryOpen} onClick={() => actions.library()}><Library size={16} /> Archive</button>
        <button data-g className="btn !rounded-full" aria-pressed={camOn} onClick={() => (camOn ? s.set({ camera: "off" }) : startCamera())}>
          <Camera size={16} /> {s.camera === "loading" ? "Starting…" : camOn ? "Hands on" : "Enable hands"}
        </button>
        <button data-g className="btn !rounded-full" aria-pressed={s.listening} onClick={toggleListening}><Mic size={16} /> Voice</button>
        <button data-g className="btn !rounded-full" aria-pressed={s.neural} title="Small speech models that run in your browser" onClick={() => import("@/lib/voice/neural").then((m) => m.toggleNeural())}><AudioWaveform size={16} /> Neural</button>
        <button data-g className="btn !rounded-full" aria-pressed={s.arMode} onClick={() => actions.passthrough()}><ScanEye size={16} /> Passthrough</button>
        <button data-g className="btn !rounded-full" aria-pressed={s.guide} onClick={() => s.set({ guide: !s.guide })}><HelpCircle size={16} /> Gestures</button>
      </nav>
    </>
  );
}
