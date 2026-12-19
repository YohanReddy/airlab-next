"use client";
import dynamic from "next/dynamic";
import { useRef } from "react";
import { Hud } from "./hud/Hud";
import { useApp } from "@/lib/store";
import { useHands } from "@/hooks/useHands";
import { useInput } from "@/hooks/useInput";
import { useVoice } from "@/hooks/useVoice";

const Stage = dynamic(() => import("./scene/Stage").then((m) => m.Stage), { ssr: false });

export function App() {
  const video = useRef<HTMLVideoElement>(null);
  const ar = useApp((s) => s.arMode);
  const cam = useApp((s) => s.camera);
  const { start } = useHands(video);
  useInput();
  useVoice();

  return (
    <main className="fixed inset-0 overflow-hidden">
      {/* camera feed: hidden by default, the room behind the model in passthrough mode */}
      <video
        ref={video}
        playsInline
        muted
        className="absolute inset-0 h-full w-full object-cover transition-opacity duration-700"
        style={{ transform: "scaleX(-1)", opacity: ar && cam === "on" ? 1 : 0 }}
      />
      <div className="absolute inset-0">
        <Stage />
      </div>
      <Hud startCamera={start} video={video} />
    </main>
  );
}
