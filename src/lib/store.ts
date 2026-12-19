import { create } from "zustand";
import { builtinModels } from "./builtin";
import type { ModelDef } from "./types";

export type Mode = "explore" | "write" | "quiz";
export type CameraState = "off" | "loading" | "on" | "error";

export interface LogLine {
  id: number;
  who: "you" | "ai" | "sys";
  text: string;
}

interface AppState {
  models: ModelDef[];
  modelIndex: number;
  hovered: string | null;
  selected: string | null;
  explode: number;
  cutaway: boolean;
  labels: boolean;
  mode: Mode;
  autoSpin: boolean;
  quiz: { asked: boolean; result: "right" | "wrong" | null };
  camera: CameraState;
  cameraError: string;
  arMode: boolean;
  showSkeleton: boolean;
  listening: boolean;
  speaking: boolean;
  thinking: boolean;
  voiceOn: boolean;
  wake: boolean;
  transcript: string;
  log: LogLine[];
  toast: { id: number; text: string } | null;
  radial: [number, number] | null;
  guide: boolean;
  booted: boolean;
  libraryOpen: boolean;
  /** Show only the selected part. */
  isolate: boolean;
  /** A one-shot visual effect at a screen position. */
  fx: { id: number; kind: "push" | "snap" | "portal" | "clap" | "grab" | "throw"; x: number; y: number } | null;
  /** Use small neural models in the browser for speech in and out. */
  neural: boolean;
  /** 0..1 while the neural voice downloads; 1 when ready. */
  neuralProgress: number;
  /** Bumped to ask the camera to start (keyboard, voice). */
  camRequest: number;
  /** Text typed or spoken into the archive search. */
  libraryQuery: string;
  set: (p: Partial<AppState>) => void;
  say: (who: LogLine["who"], text: string) => void;
  flash: (text: string) => void;
  model: () => ModelDef;
  selectModel: (i: number) => void;
  burst: (kind: NonNullable<AppState["fx"]>["kind"], x: number, y: number) => void;
  addModel: (m: ModelDef) => number;
  nextModel: (d: number) => void;
}

let uid = 1;

export const useApp = create<AppState>((set, get) => ({
  models: builtinModels(),
  modelIndex: 0,
  hovered: null,
  selected: null,
  explode: 0,
  // Models open as a cross-section, so solid outer layers never hide what is inside.
  cutaway: true,
  labels: true,
  mode: "explore",
  autoSpin: false,
  quiz: { asked: false, result: null },
  camera: "off",
  cameraError: "",
  arMode: false,
  showSkeleton: true,
  listening: false,
  speaking: false,
  thinking: false,
  voiceOn: true,
  wake: false,
  transcript: "",
  log: [],
  toast: null,
  radial: null,
  guide: false,
  booted: false,
  libraryOpen: false,
  isolate: false,
  fx: null,
  neural: false,
  neuralProgress: 0,
  // Hands start as soon as the page opens; the camera button can still turn them off.
  camRequest: 1,
  libraryQuery: "",
  set: (p) => set(p),
  say: (who, text) => set((s) => ({ log: [...s.log.slice(-40), { id: uid++, who, text }] })),
  flash: (text) => set({ toast: { id: uid++, text } }),
  model: () => get().models[get().modelIndex],
  selectModel: (i) => {
    const n = get().models.length;
    set({ modelIndex: ((i % n) + n) % n, selected: null, hovered: null, explode: 0, cutaway: true, isolate: false, quiz: { asked: false, result: null } });
    view.reset();
  },
  nextModel: (d) => get().selectModel(get().modelIndex + d),
  burst: (kind, x, y) => set({ fx: { id: uid++, kind, x, y } }),
  addModel: (m) => {
    const at = get().models.findIndex((x) => x.id === m.id);
    if (at >= 0) return at;
    set((s) => ({ models: [...s.models, m] }));
    return get().models.length - 1;
  },
}));

/** Per-frame view state. Mutated directly so gestures never trigger React renders. */
export const view = {
  yaw: 0.4,
  pitch: 0.15,
  roll: 0,
  vYaw: 0,
  vPitch: 0,
  zoom: 1,
  panX: 0,
  panY: 0,
  /** A part being pulled out by hand: its id and screen-space offset. */
  pull: null as null | { id: string; x: number; y: number },
  reset() {
    this.yaw = 0.4; this.pitch = 0.15; this.roll = 0; this.vYaw = 0; this.vPitch = 0;
    this.zoom = 1; this.panX = 0; this.panY = 0; this.pull = null;
  },
};

/** Where the user is pointing: hand or mouse, in screen pixels. */
export const pointer = {
  x: -1000,
  y: -1000,
  active: false,
  source: "none" as "none" | "hand" | "mouse",
  pinch: false,
  /** What the hand is doing: hover, pinch, drag, grab or palm. */
  mode: "hover" as "hover" | "pinch" | "drag" | "grab" | "palm",
  /** 0..1 how close thumb and index are, so the cursor can show a pinch coming. */
  pinchStrength: 0,
  /** 0..1 while an open palm charges the menu. */
  charge: 0,
  /** What a pinch or a grab would do right now, shown under the cursor. */
  hint: "",
  /** Set by the scene each frame: is the pointer over a part? */
  overPart: false,
  hoverUi: null as HTMLElement | null,
};

/** Screen position of each part's label anchor, written by the scene every frame. */
export const tags = new Map<string, { x: number; y: number; show: boolean }>();
