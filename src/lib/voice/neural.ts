// Main-thread side of the neural voice: plays Kokoro's audio and feeds the microphone to Whisper.
import { useApp } from "../store";
import { emitFinal } from "./speech";

const VOICE = "bm_george";
const MIN_SPEECH = 0.35; // seconds of voice before an utterance counts
const END_SILENCE = 0.75; // seconds of quiet that end it
const MAX_UTTERANCE = 9;

let worker: Worker | null = null;
const ready = { tts: false, stt: false };
const loading = { tts: 0, stt: 0 };
let nextId = 1;

// ---- playback ----
let out: AudioContext | null = null;
let playId = 0;
let playAt = 0;
const sources = new Set<AudioBufferSourceNode>();
let lastSourceOf = 0;

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("./neural.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (e) => {
    const m = e.data;
    const s = useApp.getState();
    if (m.type === "progress") {
      loading[m.what as "tts" | "stt"] = m.frac;
      const total = (loading.tts + loading.stt) / (s.neural ? 2 : 1);
      s.set({ neuralProgress: Math.min(0.99, total) });
    } else if (m.type === "ready") {
      ready[m.what as "tts" | "stt"] = true;
      if (ready.tts && ready.stt) {
        s.set({ neuralProgress: 1 });
        s.flash(`Neural voice online · ${m.device === "webgpu" ? "GPU" : "CPU"}`);
      }
      if (m.what === "stt" && s.listening && !mic) startMic();
    } else if (m.type === "audio") {
      if (m.id !== playId) return;
      play(m.audio, m.rate, m.last);
    } else if (m.type === "text") {
      s.set({ transcript: "" });
      const text = String(m.text).replace(/\[[^\]]*\]|\([^)]*\)/g, "").trim();
      if (text && !/^(you|thank you\.?|bye\.?)$/i.test(text)) emitFinal(text);
    } else if (m.type === "error") {
      s.flash(`Neural ${m.what === "tts" ? "voice" : "hearing"} failed: ${m.message}`);
      if (m.what === "tts") ready.tts = false;
    }
  };
  return worker;
}

function play(samples: Float32Array, rate: number, last: boolean) {
  out ??= new AudioContext();
  const buf = out.createBuffer(1, samples.length, rate);
  buf.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
  const src = out.createBufferSource();
  src.buffer = buf;
  src.connect(out.destination);
  const at = Math.max(out.currentTime + 0.02, playAt);
  src.start(at);
  playAt = at + buf.duration;
  sources.add(src);
  const mine = ++lastSourceOf;
  useApp.getState().set({ speaking: true });
  src.onended = () => {
    sources.delete(src);
    if (last && mine === lastSourceOf) useApp.getState().set({ speaking: false });
  };
}

export const neuralReady = () => ready.tts;
export const neuralHearing = () => ready.stt;

export function neuralSpeak(text: string) {
  neuralHush();
  playId = nextId++;
  out ??= new AudioContext();
  void out.resume();
  useApp.getState().set({ speaking: true });
  getWorker().postMessage({ type: "speak", id: playId, text, voice: VOICE });
}

export function neuralHush() {
  playId = nextId++;
  for (const s of sources) { try { s.stop(); } catch { /* already stopped */ } }
  sources.clear();
  playAt = 0;
  useApp.getState().set({ speaking: false });
}

/** Turn the neural voice on or off. Turning it on downloads both models (about 130 MB, once). */
export function toggleNeural(on?: boolean) {
  const s = useApp.getState();
  const next = on ?? !s.neural;
  s.set({ neural: next });
  if (!next) { stopMic(); return s.flash("System voice"); }
  if (!(ready.tts && ready.stt)) {
    s.set({ neuralProgress: 0 });
    s.flash("Loading neural voice · about 130 MB, once");
    const w = getWorker();
    w.postMessage({ type: "load", what: "tts" });
    w.postMessage({ type: "load", what: "stt" });
  }
}

// ---- microphone: a simple energy gate cuts speech into utterances for Whisper ----
let mic: { stop: () => void } | null = null;

export async function startMic() {
  if (mic) return;
  const s = useApp.getState();
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  } catch {
    s.flash("Microphone permission was refused.");
    s.set({ listening: false });
    return;
  }
  const ctx = new AudioContext({ sampleRate: 16000 });
  const node = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(1024, 1, 1);
  const rate = ctx.sampleRate;
  let floor = 0.004, chunks: Float32Array[] = [], voiced = 0, quiet = 0, active = false;
  const pre: Float32Array[] = [];

  proc.onaudioprocess = (ev) => {
    const x = ev.inputBuffer.getChannelData(0);
    const frame = new Float32Array(x);
    const dur = frame.length / rate;
    // Never transcribe ARC's own voice.
    if (useApp.getState().speaking) { active = false; chunks = []; voiced = 0; return; }
    let sum = 0;
    for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
    const rms = Math.sqrt(sum / frame.length);
    const loud = rms > Math.max(0.012, floor * 3.2);
    if (!active) {
      floor = floor * 0.97 + rms * 0.03;
      pre.push(frame);
      if (pre.length > 8) pre.shift();
      if (loud) { active = true; chunks = [...pre]; voiced = 0; quiet = 0; useApp.getState().set({ transcript: "…" }); }
      return;
    }
    chunks.push(frame);
    if (loud) { voiced += dur; quiet = 0; } else quiet += dur;
    const total = chunks.length * dur;
    if (quiet > END_SILENCE || total > MAX_UTTERANCE) {
      active = false;
      if (voiced >= MIN_SPEECH) {
        const audio = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
        let at = 0;
        for (const c of chunks) { audio.set(c, at); at += c.length; }
        useApp.getState().set({ transcript: "transcribing…" });
        getWorker().postMessage({ type: "hear", id: nextId++, audio }, [audio.buffer]);
      } else useApp.getState().set({ transcript: "" });
      chunks = [];
    }
  };
  node.connect(proc);
  proc.connect(ctx.destination);
  mic = {
    stop: () => {
      proc.disconnect();
      node.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
    },
  };
  s.set({ listening: true });
}

export function stopMic() {
  mic?.stop();
  mic = null;
}
