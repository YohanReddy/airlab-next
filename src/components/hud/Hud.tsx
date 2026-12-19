"use client";
import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { actions } from "@/lib/actions";
import { live } from "@/lib/controller";
import { useApp } from "@/lib/store";
import { Assistant } from "./Assistant";
import { Dock } from "./Dock";
import { HandOverlay } from "./HandOverlay";
import { PartPanel } from "./PartPanel";
import { PartTags } from "./PartTags";
import { Reticle } from "./Reticle";
import { Boot, Fx, Guide, Radial, Toast } from "./Overlays";
import { Library } from "./Library";
import { Coach } from "./Coach";

function Status({ label, on, warn }: { label: string; on: boolean; warn?: boolean }) {
  return (
    <span className="mono flex items-center gap-2 text-[10px] tracking-[0.18em]" style={{ color: on ? "var(--ink)" : "var(--dim)" }}>
      <i className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: warn ? "var(--red)" : on ? "var(--ok)" : "rgba(13,27,42,.18)", boxShadow: on ? "0 0 0 3px rgba(31,169,113,.18)" : "none" }} />
      {label}
    </span>
  );
}

function Telemetry() {
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const id = setInterval(() => {
      const f = live.frame;
      if (el.current) el.current.textContent = `${live.fps.toString().padStart(2, "0")} FPS · ${f?.hands.length ?? 0} HAND${f?.hands.length === 1 ? "" : "S"}`;
    }, 300);
    return () => clearInterval(id);
  }, []);
  return <span ref={el} className="mono text-[10px] tracking-[0.18em] text-[var(--dim)]" />;
}

export function Hud({ startCamera, video }: { startCamera: () => void; video: React.RefObject<HTMLVideoElement | null> }) {
  void video;
  const model = useApp((s) => s.models[s.modelIndex]);
  const idx = useApp((s) => s.modelIndex);
  const total = useApp((s) => s.models.length);
  const camera = useApp((s) => s.camera);
  const cameraError = useApp((s) => s.cameraError);
  const listening = useApp((s) => s.listening);
  const mode = useApp((s) => s.mode);

  // Wake the hands automatically if the user already granted the camera before.
  useEffect(() => {
    if (camera === "error" && cameraError) useApp.getState().flash(cameraError);
  }, [camera, cameraError]);

  return (
    <>
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between p-5">
        <div>
          <div className="text-lg font-light tracking-[0.45em] text-white [text-shadow:0_1px_12px_rgba(20,60,110,.35)]">AIR<span className="font-semibold">LAB</span></div>
          <div className="mono mt-1 text-[10px] uppercase tracking-[0.22em] text-white/85 [text-shadow:0_1px_8px_rgba(20,60,110,.35)]">a science lab in the sky</div>
        </div>
        <div className="panel pointer-events-auto absolute left-1/2 top-4 flex -translate-x-1/2 items-center gap-1 !rounded-full p-1">
          <button data-g className="btn !rounded-full !p-2" aria-label="Previous model" onClick={() => actions.next(-1)}><ChevronLeft size={18} /></button>
          <div className="min-w-56 max-w-[40vw] px-2 text-center">
            <div className="truncate text-[17px] font-medium tracking-tight">{model.name}</div>
            <div className="mono truncate text-[10px] tracking-[0.14em] text-[var(--dim)]">{String(idx + 1).padStart(2, "0")}/{String(total).padStart(2, "0")} · {model.subtitle.toUpperCase()}</div>
          </div>
          <button data-g className="btn !rounded-full !p-2" aria-label="Next model" onClick={() => actions.next(1)}><ChevronRight size={18} /></button>
        </div>
        <div className="panel flex flex-col items-end gap-1.5 !rounded-2xl px-3 py-2.5">
          <Status label="HANDS" on={camera === "on"} warn={camera === "error"} />
          <Status label="VOICE" on={listening} />
          <Status label={mode.toUpperCase()} on={mode !== "explore"} />
          <Telemetry />
        </div>
      </header>
      <PartTags />
      <Dock startCamera={startCamera} />
      <PartPanel />
      <Assistant />
      <Library />
      <Radial />
      <Guide />
      <Toast />
      <Fx />
      <Coach />
      <HandOverlay />
      <Reticle />
      <Boot />
    </>
  );
}
