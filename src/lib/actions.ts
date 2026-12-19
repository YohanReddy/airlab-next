import { clamp } from "./gestures/filters";
import { useApp, view } from "./store";
import { ask, bestPart } from "./tutor";
import { hush, speak } from "./voice/speech";

const app = () => useApp.getState();
const currentPart = () => {
  const s = app();
  return s.model().parts.find((p) => p.id === s.selected) ?? null;
};

/** Say a line out loud and keep it in the log. */
export function respond(text: string) {
  app().say("ai", text);
  speak(text);
}

export const actions = {
  selectPart(id: string | null, narrate = true) {
    const s = app();
    if (s.mode === "quiz" && s.quiz.asked && id) return actions.answerQuiz(id);
    s.set({ selected: id });
    const part = s.model().parts.find((p) => p.id === id);
    if (part && narrate) respond(`${part.name}. ${part.description}`);
  },
  explode(v: number) { app().set({ explode: clamp(v, 0, 1) }); },
  toggleExplode() { app().set({ explode: app().explode > 0.5 ? 0 : 1 }); },
  cutaway(on?: boolean) { app().set({ cutaway: on ?? !app().cutaway }); },
  labels(on?: boolean) { app().set({ labels: on ?? !app().labels }); },
  autoSpin(on?: boolean) { app().set({ autoSpin: on ?? !app().autoSpin }); },
  isolate(on?: boolean) {
    const s = app();
    const next = on ?? !s.isolate;
    if (next && !s.selected) { s.flash("Select a part first"); return; }
    s.set({ isolate: next });
    s.flash(next ? "Isolated" : "All parts");
  },
  library(open?: boolean) { app().set({ libraryOpen: open ?? !app().libraryOpen, radial: null }); },
  passthrough(on?: boolean) {
    const s = app();
    const next = on ?? !s.arMode;
    s.set({ arMode: next });
    if (next && s.camera !== "on") s.set({ camRequest: s.camRequest + 1 });
  },
  camera(on?: boolean) {
    const s = app();
    const next = on ?? !(s.camera === "on" || s.camera === "loading");
    if (next) s.set({ camRequest: s.camRequest + 1 });
    else s.set({ camera: "off" });
  },
  reset() {
    view.reset();
    app().set({ selected: null, explode: 0, cutaway: true, autoSpin: false, isolate: false });
    app().flash("View reset");
  },
  zoom(f: number) { view.zoom = clamp(view.zoom * f, 0.45, 2.6); },
  spin(dir: number) { view.vYaw += dir * 2.2; },
  next(d: number) {
    app().nextModel(d);
    const m = app().model();
    respond(`${m.name}. ${m.subtitle}.`);
  },
  openModel(i: number) {
    app().selectModel(i);
    const m = app().model();
    respond(`Loading ${m.name}.`);
  },
  mode(m: "explore" | "write" | "quiz") {
    app().set({ mode: m, selected: null });
    app().flash(m === "write" ? "Write mode: pinch and draw on the model" : m === "quiz" ? "Quiz mode" : "Explore mode");
    if (m === "quiz") actions.askQuiz();
  },
  askQuiz() {
    const m = app().model();
    app().set({ quiz: { asked: true, result: null } });
    respond(m.question + " Aim at it and pinch, or say its name.");
  },
  answerQuiz(id: string) {
    const m = app().model();
    const part = m.parts.find((p) => p.id === id);
    if (id === m.answer) {
      app().set({ quiz: { asked: false, result: "right" }, selected: id });
      respond(`Correct. That is the ${part?.name.toLowerCase()}. ${part?.description}`);
    } else {
      app().set({ quiz: { asked: true, result: "wrong" } });
      respond(`Not quite. That is the ${part?.name.toLowerCase()}. Try again.`);
    }
  },
  async tutor(question: string) {
    const s = app();
    s.set({ thinking: true });
    try {
      const reply = await ask(question, { model: s.model(), selected: currentPart() });
      respond(reply);
    } finally {
      app().set({ thinking: false });
    }
  },
  explainSelected() {
    const p = currentPart();
    if (p) respond(`${p.name}. ${p.description}`);
    else respond("Nothing is selected. Aim at a part and pinch it.");
  },
  hush,
  partFromText: (t: string) => bestPart(app().model(), t),
};
