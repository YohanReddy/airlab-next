import { create } from "zustand";

/** Air-written strokes, stored in each model's own space so they turn with it. */
interface InkState {
  strokes: Record<string, [number, number, number][][]>;
  rev: number;
  begin: (model: string) => void;
  add: (model: string, p: [number, number, number]) => void;
  clear: (model: string) => void;
  undo: (model: string) => void;
}

export const useInk = create<InkState>((set) => ({
  strokes: {},
  rev: 0,
  begin: (m) => set((s) => ({ strokes: { ...s.strokes, [m]: [...(s.strokes[m] ?? []), []] }, rev: s.rev + 1 })),
  add: (m, p) =>
    set((s) => {
      const list = [...(s.strokes[m] ?? [])];
      if (!list.length) list.push([]);
      list[list.length - 1] = [...list[list.length - 1], p];
      return { strokes: { ...s.strokes, [m]: list }, rev: s.rev + 1 };
    }),
  clear: (m) => set((s) => ({ strokes: { ...s.strokes, [m]: [] }, rev: s.rev + 1 })),
  undo: (m) => set((s) => ({ strokes: { ...s.strokes, [m]: (s.strokes[m] ?? []).slice(0, -1) }, rev: s.rev + 1 })),
}));
