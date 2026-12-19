"use client";
import { useCallback, useEffect, useRef } from "react";
import { applyFrame, clearHand, live } from "@/lib/controller";
import { GestureEngine } from "@/lib/gestures/engine";
import { pointer, useApp } from "@/lib/store";

type Recognizer = import("@mediapipe/tasks-vision").GestureRecognizer;

export const engine = new GestureEngine();

// Development only: drive the real engine and controller with synthetic hands from the console.
if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") {
  (window as unknown as { __hands: unknown }).__hands = {
    feed: (landmarks: { x: number; y: number; z: number }[][], handedness?: { categoryName: string }[][]) => {
      const now = performance.now() / 1000;
      applyFrame(engine.update({ landmarks, handedness }, now), now);
    },
  };
}

/** Owns the camera, the MediaPipe model and the frame loop. */
export function useHands(videoRef: React.RefObject<HTMLVideoElement | null>) {
  const camera = useApp((s) => s.camera);
  const stop = useRef<(() => void) | null>(null);
  const starting = useRef(false);

  const start = useCallback(async () => {
    const set = useApp.getState().set;
    const video = videoRef.current;
    if (!video) return;
    if (!navigator.mediaDevices?.getUserMedia) return set({ camera: "error", cameraError: "No camera API here. Open the site on localhost or over https." });
    set({ camera: "loading", cameraError: "" });
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: 960, height: 540, facingMode: "user" }, audio: false });
    } catch (e) {
      const denied = (e as DOMException).name === "NotAllowedError";
      return set({ camera: "error", cameraError: denied ? "Camera permission refused. Allow it in the address bar." : "No camera found, or another app is using it." });
    }
    video.srcObject = stream;
    await video.play();
    engine.aspect = video.videoWidth / Math.max(video.videoHeight, 1) || 16 / 9;

    let recognizer: Recognizer;
    try {
      const { FilesetResolver, GestureRecognizer } = await import("@mediapipe/tasks-vision");
      const files = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
      const make = (delegate: "GPU" | "CPU") =>
        GestureRecognizer.createFromOptions(files, {
          baseOptions: { modelAssetPath: "/models/gesture_recognizer.task", delegate },
          runningMode: "VIDEO", numHands: 2,
          minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
        });
      recognizer = await make("GPU").catch(() => make("CPU"));
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      return set({ camera: "error", cameraError: "Could not load the hand model. " + (e as Error).message });
    }

    let raf = 0, lastVideoTime = -1, frames = 0, tick = performance.now(), alive = true;
    const loop = () => {
      if (!alive) return;
      raf = requestAnimationFrame(loop);
      if (video.readyState < 2 || video.currentTime === lastVideoTime) return;
      lastVideoTime = video.currentTime;
      const now = performance.now() / 1000;
      const result = recognizer.recognizeForVideo(video, performance.now());
      applyFrame(engine.update(result, now), now);
      frames++;
      if (performance.now() - tick > 1000) { live.fps = frames; frames = 0; tick = performance.now(); }
    };
    loop();
    set({ camera: "on" });
    stop.current = () => {
      alive = false;
      cancelAnimationFrame(raf);
      recognizer.close();
      stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
      engine.reset();
      clearHand();
      live.frame = null;
      if (pointer.source === "hand") { pointer.active = false; pointer.source = "none"; }
    };
  }, [videoRef]);

  const request = useApp((s) => s.camRequest);
  useEffect(() => {
    if (request && !stop.current && !starting.current) {
      starting.current = true;
      start().finally(() => { starting.current = false; });
    }
  }, [request, start]);
  useEffect(() => {
    if (camera === "off") { stop.current?.(); stop.current = null; }
  }, [camera]);
  useEffect(() => () => stop.current?.(), []);

  return { start };
}
