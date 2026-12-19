import { actions, respond } from "./actions";
import type { GestureEvent, GestureFrame } from "./gestures/engine";
import { clamp } from "./gestures/filters";
import { pointer, useApp, view } from "./store";

/*
 * What each hand gesture means, depending on what is under the cursor.
 *
 *   pinch (tap)          press a button, pick a part, or let go of the selection
 *   double pinch         isolate a part; on empty space, recentre everything
 *   pinch + move         spin the model, and fling it to let it coast; scroll lists
 *   pinch, hold, move    pick a part up and pull it out of the model
 *   fist                 grab the hologram: move it, pull it closer, twist, throw it to change model
 *   two pinches / fists  scale, twist and move with both hands
 *   two open palms       pull apart to separate the parts, push together to assemble
 *   palm to the screen   menu at your hand
 *   palm thrust, snap    separate or assemble; isolate or open a cutaway
 */

const app = () => useApp.getState();

export const live = { frame: null as GestureFrame | null, fps: 0 };

type Listener = (e: GestureEvent) => void;
const listeners = new Set<Listener>();
/** Hear every gesture event (the coach uses this). */
export function onGesture(l: Listener) {
  listeners.add(l);
  return () => void listeners.delete(l);
}

let drag: "none" | "spin" | "pull" | "scroll" | "draw" | "ui" = "none";
let grab: "none" | "model" | "scroll" = "none";
let lastT = 0;
let scrollV = 0;

/* ---- magnetic targets: the cursor is drawn to buttons near it, so small controls are easy to hit ---- */
let targets: { el: HTMLElement; r: DOMRect }[] = [];
let targetsAt = 0;
function nearestTarget(x: number, y: number, reach = 34): { el: HTMLElement; cx: number; cy: number } | null {
  const now = performance.now();
  if (now - targetsAt > 300) {
    targetsAt = now;
    targets = [...document.querySelectorAll<HTMLElement>("[data-g]")]
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && r.height > 0);
  }
  let best: { el: HTMLElement; cx: number; cy: number } | null = null, bestD = reach;
  for (const { el, r } of targets) {
    const dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom);
    const d = Math.hypot(dx, dy);
    if (d < bestD || (d === 0 && bestD === 0)) {
      // Only take an element that is on top at its centre (not under a panel).
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const top = document.elementFromPoint(clamp(x, r.left + 1, r.right - 1), clamp(y, r.top + 1, r.bottom - 1))?.closest<HTMLElement>("[data-g]");
      if (top !== el) continue;
      bestD = d;
      best = { el, cx, cy };
      if (d === 0) break;
    }
  }
  return best;
}

function setHover(el: HTMLElement | null) {
  if (pointer.hoverUi === el) return;
  pointer.hoverUi?.removeAttribute("data-hot");
  el?.setAttribute("data-hot", "");
  pointer.hoverUi = el;
}

const scroller = () => document.querySelector<HTMLElement>("[data-scroll]");

function hintFor(f: GestureFrame): string {
  const s = app();
  if (!f.cursor) return "";
  if (f.two) return f.two.kind === "pinch" ? "stretch · twist · move" : "stretch · twist · move";
  if (pointer.mode === "grab") return grab === "scroll" ? "move to scroll" : "move · pull closer · twist · throw";
  if (pointer.mode === "drag") return drag === "pull" ? "release to drop it back" : drag === "spin" ? "release fast to fling" : drag === "scroll" ? "flick to scroll" : "";
  if (pointer.mode === "palm") return "hold for menu";
  if (s.radial) return pointer.hoverUi ? "pinch" : "pinch outside to close";
  if (pointer.hoverUi) return "pinch";
  if (s.libraryOpen) return "pinch + drag to scroll";
  if (s.mode === "write") return "pinch + drag to draw";
  if (s.hovered) {
    const name = s.model().parts.find((p) => p.id === s.hovered)?.name ?? "";
    return s.mode === "quiz" ? `pinch · is it the ${name.toLowerCase()}?` : `pinch · ${name}  ·  hold to pull out`;
  }
  return "pinch + drag · spin   fist · grab";
}

/** Feed one gesture frame into the app. Called once per camera frame. */
export function applyFrame(f: GestureFrame, now: number) {
  const dt = clamp(now - lastT, 0.001, 0.1);
  lastT = now;
  live.frame = f;
  const s = app();
  const W = window.innerWidth, H = window.innerHeight;
  const primary = f.hands.find((h) => h.id === f.cursorHand);

  // ---- cursor: smooth, faster the further it has to go, pulled onto nearby buttons ----
  if (f.cursor && primary) {
    pointer.source = "hand";
    pointer.active = true;
    let tx = f.cursor[0] * W, ty = f.cursor[1] * H;
    const stuck = primary.mode === "drag" || primary.mode === "grab";
    const near = !stuck && drag === "none" ? nearestTarget(tx, ty) : null;
    if (near) { tx += (near.cx - tx) * 0.45; ty += (near.cy - ty) * 0.45; }
    if (pointer.x < -500) { pointer.x = tx; pointer.y = ty; }
    const dist = Math.hypot(tx - pointer.x, ty - pointer.y);
    const k = 1 - Math.exp(-dt * (16 + Math.min(dist, 240) * 0.35));
    pointer.x += (tx - pointer.x) * k;
    pointer.y += (ty - pointer.y) * k;
    pointer.mode = primary.mode;
    pointer.pinch = primary.mode === "pinch" || primary.mode === "drag";
    pointer.pinchStrength = primary.pinchStrength;
    pointer.charge = Math.max(0, ...f.hands.map((h) => h.menu));
    setHover(stuck ? (drag === "ui" ? pointer.hoverUi : null) : near?.el ?? null);
  } else if (pointer.source === "hand") {
    pointer.active = false;
    pointer.pinch = false;
    pointer.mode = "hover";
    pointer.charge = 0;
    setHover(null);
  }

  // ---- discrete events ----
  for (const e of f.events) {
    listeners.forEach((l) => l(e));
    const s = app();
    switch (e.type) {
      case "tap": {
        const el = pointer.hoverUi;
        if (el) { el.click(); s.burst("portal", pointer.x, pointer.y); break; }
        if (s.radial) { s.set({ radial: null }); break; }
        if (s.libraryOpen || s.mode === "write") break;
        if (s.hovered) actions.selectPart(s.hovered);
        else if (s.selected) actions.selectPart(null, false);
        break;
      }
      case "double-tap": {
        if (pointer.hoverUi || s.libraryOpen || s.radial) break;
        if (s.hovered) {
          if (s.selected !== s.hovered) actions.selectPart(s.hovered, false);
          actions.isolate(!(s.isolate && s.selected === s.hovered));
        } else actions.reset();
        break;
      }
      case "drag-start": {
        if (pointer.hoverUi?.closest("[data-scroll]") || s.libraryOpen) { drag = "scroll"; scrollV = 0; }
        else if (pointer.hoverUi) drag = "ui";
        else if (s.radial) drag = "none";
        else if (s.mode === "write") drag = "draw";
        else if (e.held && s.hovered && s.mode === "explore") {
          drag = "pull";
          view.pull = { id: s.hovered, x: 0, y: 0 };
          actions.selectPart(s.hovered, false);
        } else { drag = "spin"; view.vYaw = 0; view.vPitch = 0; }
        break;
      }
      case "drag-end": {
        if (drag === "spin") {
          // Fling: the model keeps the speed of your hand and coasts to a stop.
          view.vYaw = clamp(e.v[0] * SPIN_X, -14, 14);
          view.vPitch = clamp(e.v[1] * SPIN_Y, -6, 6);
        } else if (drag === "pull" && view.pull) {
          const id = view.pull.id, far = Math.hypot(view.pull.x, view.pull.y) > 0.08;
          view.pull = null;
          const p = app().model().parts.find((q) => q.id === id);
          if (p && far) respond(`${p.name}. ${p.description}`);
        } else if (drag === "scroll") scrollV = -e.v[1] * H * 1.6;
        drag = "none";
        break;
      }
      case "grab-start": {
        grab = s.libraryOpen ? "scroll" : s.radial ? "none" : "model";
        if (s.radial) s.set({ radial: null });
        if (grab === "model") { view.vYaw = 0; view.vPitch = 0; s.burst("grab", e.at[0] * W, e.at[1] * H); }
        break;
      }
      case "grab-end":
        grab = "none";
        break;
      case "throw":
        if (s.libraryOpen || s.radial) break;
        s.burst("throw", e.dir === "left" ? 0 : W, H / 2);
        actions.next(e.dir === "left" ? 1 : -1);
        break;
      case "two-start":
        drag = "none";
        view.pull = null;
        break;
      case "menu":
        if (s.libraryOpen || s.radial || f.hands.length !== 1) break;
        s.set({ radial: [clamp(e.at[0] * W, 240, W - 240), clamp(e.at[1] * H, 220, H - 220)] });
        break;
      case "push":
        if (s.radial || s.libraryOpen) break;
        s.burst("push", e.at[0] * W, e.at[1] * H);
        actions.toggleExplode();
        s.flash(app().explode > 0.5 ? "Repulse · separate" : "Repulse · assemble");
        break;
      case "snap":
        s.burst("snap", e.at[0] * W, e.at[1] * H);
        if (s.selected) actions.isolate();
        else { actions.cutaway(); s.flash(app().cutaway ? "Cutaway" : "Closed"); }
        break;
    }
  }

  // ---- continuous control ----
  if (f.drag) {
    if (drag === "spin") {
      view.yaw += f.drag[0] * SPIN_X;
      view.pitch = clamp(view.pitch + f.drag[1] * SPIN_Y, -1.45, 1.45);
      view.vYaw = 0;
      view.vPitch = 0;
    } else if (drag === "pull" && view.pull) {
      view.pull.x += f.drag[0];
      view.pull.y += f.drag[1];
    } else if (drag === "scroll") {
      scroller()?.scrollBy({ top: -f.drag[1] * H * 1.6 });
    }
  }
  if (f.grab) {
    if (grab === "model") {
      view.panX = clamp(view.panX + f.grab.move[0] * 4.2, -3.5, 3.5);
      view.panY = clamp(view.panY - f.grab.move[1] * 3.2, -2.2, 2.2);
      view.zoom = clamp(view.zoom * Math.pow(f.grab.scale, 2.2), 0.45, 2.6);
      view.roll += f.grab.roll;
    } else if (grab === "scroll") scroller()?.scrollBy({ top: -f.grab.move[1] * H * 2.2 });
  }
  if (f.two) {
    view.zoom = clamp(view.zoom * f.two.scale, 0.45, 2.6);
    view.roll += f.two.roll;
    view.panX = clamp(view.panX + f.two.pan[0] * 4.2, -3.5, 3.5);
    view.panY = clamp(view.panY - f.two.pan[1] * 3.2, -2.2, 2.2);
  }
  if (f.spread && !s.libraryOpen) app().set({ explode: clamp(app().explode + f.spread * 2.6, 0, 1) });

  // A list keeps scrolling after a flick.
  if (scrollV && drag !== "scroll") {
    scroller()?.scrollBy({ top: scrollV * dt });
    scrollV *= Math.exp(-dt * 4);
    if (Math.abs(scrollV) < 20) scrollV = 0;
  }

  // The menu closes when the hand leaves or closes.
  if (s.radial && (f.hands.length === 0 || f.hands.every((h) => h.mode === "grab"))) s.set({ radial: null });

  pointer.hint = hintFor(f);
}

/** Screen widths of hand travel to radians of spin. */
const SPIN_X = 5.2;
const SPIN_Y = 3.4;

export function clearHand() {
  setHover(null);
  drag = "none";
  grab = "none";
  view.pull = null;
  pointer.hint = "";
}
