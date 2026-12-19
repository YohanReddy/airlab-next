"use client";
import { useEffect, useRef } from "react";
import { tags, useApp } from "@/lib/store";

/** Part labels with a small leader dot, positioned from the scene every frame (no React renders). */
export function PartTags() {
  const model = useApp((s) => s.models[s.modelIndex]);
  const labels = useApp((s) => s.labels);
  const refs = useRef(new Map<string, HTMLDivElement>());
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const s = useApp.getState();
      for (const [id, el] of refs.current) {
        const t = tags.get(id);
        if (!t || !t.show) { el.style.opacity = "0"; continue; }
        const active = s.hovered === id || s.selected === id;
        el.style.transform = `translate3d(${t.x}px, ${t.y}px, 0)`;
        el.style.opacity = active ? "1" : s.labels ? "0.7" : "0";
        el.dataset.active = active ? "1" : "";
      }
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [model.id, labels]);
  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {model.parts.filter((p) => !p.shell || p.center.some((c) => c !== 0)).map((p) => (
        <div key={model.id + p.id} ref={(el) => { if (el) refs.current.set(p.id, el); else refs.current.delete(p.id); }} className="part-tag absolute left-0 top-0 opacity-0">
          <i /><span>{p.name}</span>
        </div>
      ))}
    </div>
  );
}
