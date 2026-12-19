import { useApp } from "../store";
import { neuralHearing, neuralHush, neuralReady, neuralSpeak, startMic, stopMic } from "./neural";

/* ---------- speech out ---------- */

let voice: SpeechSynthesisVoice | null = null;

function pickVoice() {
  if (typeof speechSynthesis === "undefined") return null;
  const all = speechSynthesis.getVoices();
  if (!all.length) return null;
  const rank = (v: SpeechSynthesisVoice) => {
    let s = 0;
    if (/en[-_]GB/i.test(v.lang)) s += 6;
    else if (/^en/i.test(v.lang)) s += 2;
    if (/daniel|arthur|oliver|google uk english male|male/i.test(v.name)) s += 5;
    if (/premium|enhanced|natural/i.test(v.name)) s += 2;
    if (/female|samantha|karen|fiona|zira/i.test(v.name)) s -= 3;
    return s;
  };
  return [...all].sort((a, b) => rank(b) - rank(a))[0];
}

export function speak(text: string, opts: { queue?: boolean } = {}) {
  const { voiceOn } = useApp.getState();
  if (!voiceOn || !text) return;
  if (useApp.getState().neural && neuralReady()) {
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    return neuralSpeak(text);
  }
  if (typeof speechSynthesis === "undefined") return;
  if (!opts.queue) speechSynthesis.cancel();
  voice ??= pickVoice();
  const u = new SpeechSynthesisUtterance(text);
  if (voice) u.voice = voice;
  u.rate = 1.04;
  u.pitch = 0.88;
  u.onstart = () => useApp.getState().set({ speaking: true });
  const done = () => { if (!speechSynthesis.speaking && !speechSynthesis.pending) useApp.getState().set({ speaking: false }); };
  u.onend = done;
  u.onerror = done;
  speechSynthesis.speak(u);
}

export function hush() {
  neuralHush();
  if (typeof speechSynthesis === "undefined") return;
  speechSynthesis.cancel();
  useApp.getState().set({ speaking: false });
}

if (typeof speechSynthesis !== "undefined") {
  speechSynthesis.onvoiceschanged = () => { voice = pickVoice(); };
}

/* ---------- speech in ---------- */

type Rec = {
  continuous: boolean; interimResults: boolean; lang: string;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
  start(): void; stop(): void; abort(): void;
};

let rec: Rec | null = null;
let wantListening = false;
let onFinal: (text: string) => void = () => {};

export const speechInSupported = () =>
  typeof window !== "undefined" && !!((window as unknown as Record<string, unknown>).SpeechRecognition || (window as unknown as Record<string, unknown>).webkitSpeechRecognition);

export function setSpeechHandler(fn: (text: string) => void) { onFinal = fn; }
/** Hand a finished sentence from any recogniser to the command parser. */
export function emitFinal(text: string) { onFinal(text); }

export function startListening() {
  if (useApp.getState().neural && neuralHearing()) {
    rec?.abort(); rec = null; wantListening = false;
    void startMic();
    return;
  }
  if (!speechInSupported()) {
    useApp.getState().flash("This browser has no speech recognition. Use Chrome or Edge.");
    return;
  }
  wantListening = true;
  if (rec) return;
  const w = window as unknown as Record<string, new () => Rec>;
  const R = w.SpeechRecognition || w.webkitSpeechRecognition;
  const r = new R();
  r.continuous = true;
  r.interimResults = true;
  r.lang = "en-US";
  r.onresult = (e) => {
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i];
      const t = res[0].transcript;
      if (res.isFinal) {
        useApp.getState().set({ transcript: "" });
        const text = t.trim();
        if (text) onFinal(text);
      } else interim += t;
    }
    if (interim) useApp.getState().set({ transcript: interim.trim() });
  };
  r.onerror = (e) => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") {
      wantListening = false;
      useApp.getState().flash("Microphone permission was refused.");
    }
  };
  r.onend = () => {
    rec = null;
    if (wantListening) setTimeout(() => startListening(), 250);
    else useApp.getState().set({ listening: false, transcript: "" });
  };
  rec = r;
  try { r.start(); useApp.getState().set({ listening: true }); } catch { rec = null; }
}

export function stopListening() {
  wantListening = false;
  stopMic();
  rec?.stop();
  useApp.getState().set({ listening: false, transcript: "" });
}

export const toggleListening = () => (useApp.getState().listening ? stopListening() : startListening());
