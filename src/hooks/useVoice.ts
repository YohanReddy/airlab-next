"use client";
import { useEffect } from "react";
import { useApp } from "@/lib/store";
import { handleSpeech } from "@/lib/voice/commands";
import { setSpeechHandler } from "@/lib/voice/speech";

/** Route recognised speech into the command parser. */
export function useVoice() {
  useEffect(() => {
    setSpeechHandler((t) => handleSpeech(t, useApp.getState().wake));
  }, []);
}
