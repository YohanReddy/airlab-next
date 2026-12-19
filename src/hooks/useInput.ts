"use client";
import { useEffect } from "react";
import { actions } from "@/lib/actions";
import { useInk } from "@/lib/ink";
import { pointer, useApp, view } from "@/lib/store";
import { toggleListening } from "@/lib/voice/speech";

const isUi = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.("[data-g],button,input,a,[data-ui]");

/** Mouse and keyboard fallback, so every control also works without a camera. */
export function useInput() {
  useEffect(() => {
    let down: { x: number; y: number; moved: boolean; shift: boolean } | null = null;
    let last = { x: 0, y: 0 };
    let flick = { vx: 0, vy: 0 };
    const app = useApp.getState;

    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch" && !down) return;
      if (pointer.source === "hand" && pointer.active) return;
      pointer.source = "mouse";
      pointer.active = true;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      if (down) {
        const dx = e.clientX - last.x, dy = e.clientY - last.y;
        if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) down.moved = true;
        const s = app();
        if (down.moved && s.mode !== "write") {
          if (down.shift && view.pull) { view.pull.x += dx / innerWidth; view.pull.y += dy / innerHeight; }
          else if (!view.pull) {
            view.yaw += dx * 0.008; view.pitch = Math.max(-1.45, Math.min(1.45, view.pitch + dy * 0.008));
            view.vYaw = 0;
            flick = { vx: dx * 0.008 * 60, vy: dy * 0.008 * 60 };
          }
        }
      }
      last = { x: e.clientX, y: e.clientY };
    };
    const downFn = (e: PointerEvent) => {
      if (isUi(e.target) || e.button !== 0) return;
      down = { x: e.clientX, y: e.clientY, moved: false, shift: e.shiftKey };
      last = { x: e.clientX, y: e.clientY };
      pointer.pinch = true;
      pointer.source = "mouse";
      const s = app();
      if (e.shiftKey && s.hovered && s.mode === "explore") view.pull = { id: s.hovered, x: 0, y: 0 };
    };
    const up = () => {
      if (!down) return;
      const s = app();
      if (!down.moved && s.mode !== "write" && s.hovered) actions.selectPart(s.hovered);
      else if (!down.moved && !s.hovered && s.mode !== "write") actions.selectPart(null, false);
      if (down.moved && !view.pull) { view.vYaw = flick.vx; view.vPitch = flick.vy * 0.6; }
      flick = { vx: 0, vy: 0 };
      view.pull = null;
      down = null;
      if (pointer.source === "mouse") pointer.pinch = false;
    };
    const dbl = (e: MouseEvent) => {
      if (isUi(e.target)) return;
      const s = app();
      if (s.mode !== "explore") return;
      if (s.hovered) { actions.selectPart(s.hovered, false); actions.isolate(!(s.isolate && s.selected === s.hovered)); }
      else actions.reset();
    };
    const leave = () => { if (pointer.source === "mouse") { pointer.active = false; useApp.getState().set({ hovered: null }); } };
    const wheel = (e: WheelEvent) => {
      if (isUi(e.target)) return;
      actions.zoom(Math.exp(-e.deltaY * 0.0012));
    };
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT" || e.metaKey || e.ctrlKey) return;
      const s = app();
      switch (e.key.toLowerCase()) {
        case "arrowright": case "]": actions.next(1); break;
        case "arrowleft": case "[": actions.next(-1); break;
        case "e": actions.toggleExplode(); break;
        case "c": actions.cutaway(); break;
        case "l": actions.labels(); break;
        case "r": actions.reset(); break;
        case "w": actions.mode(s.mode === "write" ? "explore" : "write"); break;
        case "q": actions.mode(s.mode === "quiz" ? "explore" : "quiz"); break;
        case "z": useInk.getState().undo(s.model().id); break;
        case "x": useInk.getState().clear(s.model().id); break;
        case " ": e.preventDefault(); actions.autoSpin(); break;
        case "v": toggleListening(); break;
        case "g": case "?": s.set({ guide: !s.guide }); break;
        case "a": actions.passthrough(); break;
        case "h": actions.camera(); break;
        case "b": case "/": e.preventDefault(); actions.library(); break;
        case "i": actions.isolate(); break;
        case "escape": s.set({ guide: false, radial: null, libraryOpen: false }); actions.hush(); break;
        default: if (/^[1-9]$/.test(e.key)) actions.openModel(Number(e.key) - 1);
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerdown", downFn);
    window.addEventListener("pointerup", up);
    document.addEventListener("pointerleave", leave);
    window.addEventListener("wheel", wheel, { passive: true });
    window.addEventListener("dblclick", dbl);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", downFn);
      window.removeEventListener("pointerup", up);
      document.removeEventListener("pointerleave", leave);
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("dblclick", dbl);
      window.removeEventListener("keydown", key);
    };
  }, []);
}
