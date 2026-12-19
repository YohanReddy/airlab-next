/// <reference lib="webworker" />
// Runs the two small speech models off the main thread, so hand tracking and rendering never stutter.
//   Voice out: Kokoro-82M (Apache-2.0), British male voice.
//   Voice in:  Whisper tiny.en (MIT).
// Both download once from the Hugging Face Hub and are then served from the browser cache.
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";
import { KokoroTTS } from "kokoro-js";

env.allowLocalModels = false;

type In =
  | { type: "load"; what: "tts" | "stt" }
  | { type: "speak"; id: number; text: string; voice: string }
  | { type: "hear"; id: number; audio: Float32Array };

const post = (m: unknown, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

let tts: Promise<KokoroTTS> | null = null;
let stt: Promise<AutomaticSpeechRecognitionPipeline> | null = null;
let speakId = 0;

async function device(): Promise<"webgpu" | "wasm"> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  try { if (gpu && (await gpu.requestAdapter())) return "webgpu"; } catch { /* no adapter */ }
  return "wasm";
}

function progress(what: "tts" | "stt") {
  const files = new Map<string, [number, number]>();
  return (p: { status: string; file?: string; loaded?: number; total?: number }) => {
    if (p.status !== "progress" || !p.file) return;
    files.set(p.file, [p.loaded ?? 0, p.total ?? 0]);
    let got = 0, all = 0;
    for (const [l, t] of files.values()) { got += l; all += t; }
    if (all) post({ type: "progress", what, frac: got / all, bytes: all });
  };
}

function loadTts() {
  return (tts ??= (async () => {
    const dev = await device();
    const model = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
      dtype: dev === "webgpu" ? "fp32" : "q8",
      device: dev,
      progress_callback: progress("tts") as never,
    });
    post({ type: "ready", what: "tts", device: dev });
    return model;
  })());
}

function loadStt() {
  return (stt ??= (async () => {
    const dev = await device();
    const asr = (await pipeline("automatic-speech-recognition", "onnx-community/whisper-tiny.en", {
      device: dev,
      dtype: dev === "webgpu" ? { encoder_model: "fp32", decoder_model_merged: "q4" } : "q8",
      progress_callback: progress("stt") as never,
    })) as AutomaticSpeechRecognitionPipeline;
    post({ type: "ready", what: "stt", device: dev });
    return asr;
  })());
}

/** Short sentences first, so the first words play while the rest is still being made. */
function sentences(text: string) {
  return (text.match(/[^.!?;:]+[.!?;:]*/g) ?? [text]).map((s) => s.trim()).filter(Boolean);
}

self.onmessage = async (e: MessageEvent<In>) => {
  const m = e.data;
  try {
    if (m.type === "load") {
      await (m.what === "tts" ? loadTts() : loadStt());
    } else if (m.type === "speak") {
      speakId = m.id;
      const model = await loadTts();
      const parts = sentences(m.text);
      for (let i = 0; i < parts.length; i++) {
        if (speakId !== m.id) return; // interrupted
        const out = await model.generate(parts[i], { voice: m.voice as never, speed: 1.02 });
        if (speakId !== m.id) return;
        const audio = out.audio as Float32Array;
        post({ type: "audio", id: m.id, audio, rate: out.sampling_rate, last: i === parts.length - 1 }, [audio.buffer]);
      }
    } else if (m.type === "hear") {
      const asr = await loadStt();
      const out = (await asr(m.audio)) as { text: string };
      post({ type: "text", id: m.id, text: (out.text || "").trim() });
    }
  } catch (err) {
    post({ type: "error", what: m.type === "load" ? m.what : m.type === "speak" ? "tts" : "stt", message: (err as Error).message });
  }
};
