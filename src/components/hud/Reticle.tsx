"use client";
import { useEffect, useRef } from "react";
import { pointer } from "@/lib/store";

const BLUE = "#2b7fff", SUN = "#ff8a3d";

/**
 * The hand cursor. The ring closes as your fingers come together, so you see a pinch before it lands;
 * brackets lock on when you grab; an arc charges while an open palm summons the menu;
 * and a line of text says what your hand would do right now.
 */
export function Reticle() {
  const el = useRef<HTMLDivElement>(null);
  const ring = useRef<SVGCircleElement>(null);
  const core = useRef<SVGCircleElement>(null);
  const arc = useRef<SVGCircleElement>(null);
  const brackets = useRef<SVGGElement>(null);
  const hint = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0, size = 36, lock = 0, lastHint = "";
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const e = el.current;
      if (!e) return;
      const hand = pointer.active && pointer.source === "hand";
      e.style.opacity = hand ? "1" : "0";
      if (hand !== (document.body.dataset.hand === "1")) { if (hand) document.body.dataset.hand = "1"; else delete document.body.dataset.hand; }
      e.style.transform = `translate3d(${pointer.x}px, ${pointer.y}px, 0)`;

      const grabbing = pointer.mode === "grab";
      const hot = !!pointer.hoverUi || pointer.overPart;
      const open = pointer.hoverUi ? 44 : pointer.overPart ? 32 : 36;
      // The ring tracks how close the fingers are: fully closed is a pinch.
      const target = grabbing ? 20 : pointer.pinch ? 12 : open - (open - 16) * Math.pow(pointer.pinchStrength, 1.6);
      size += (target - size) * 0.35;
      ring.current?.setAttribute("r", String(size / 2));
      const c = pointer.pinch || grabbing ? SUN : hot ? SUN : BLUE;
      ring.current?.setAttribute("stroke", c);
      ring.current?.setAttribute("stroke-width", pointer.pinch ? "2.4" : "1.3");
      core.current?.setAttribute("fill", c);
      core.current?.setAttribute("r", pointer.pinch ? "3.2" : "2");

      lock += ((grabbing ? 1 : 0) - lock) * 0.3;
      const b = brackets.current;
      if (b) {
        b.style.opacity = String(lock);
        b.setAttribute("transform", `scale(${1.5 - lock * 0.5}) rotate(${45 * (1 - lock)})`);
      }
      const circ = 2 * Math.PI * 26;
      arc.current?.setAttribute("stroke-dasharray", `${pointer.charge * circ} ${circ}`);

      const h = hint.current;
      if (h && pointer.hint !== lastHint) {
        lastHint = pointer.hint;
        h.textContent = pointer.hint;
        h.style.animation = "none";
        void h.offsetWidth;
        h.style.animation = "hint-in .25s ease-out both";
      }
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div ref={el} className="pointer-events-none fixed left-0 top-0 z-50 opacity-0" style={{ willChange: "transform", transition: "opacity .2s" }}>
      <svg width="80" height="80" viewBox="-40 -40 80 80" style={{ position: "absolute", left: -40, top: -40, overflow: "visible" }}>
        <circle ref={ring} r="18" fill="rgba(255,255,255,.18)" strokeWidth="1.3" stroke={BLUE} style={{ filter: "drop-shadow(0 2px 6px rgba(43,127,255,.45))" }} />
        <circle ref={arc} r="26" fill="none" stroke={SUN} strokeWidth="2.4" strokeLinecap="round" strokeDasharray="0 200" transform="rotate(-90)" />
        <circle ref={core} r="2" fill={BLUE} />
        <g ref={brackets} style={{ opacity: 0 }} stroke={SUN} strokeWidth="2" fill="none" strokeLinecap="round">
          {[0, 90, 180, 270].map((a) => <path key={a} d="M -22 -12 L -22 -22 L -12 -22" transform={`rotate(${a})`} />)}
        </g>
      </svg>
      <div ref={hint} className="mono absolute left-0 top-7 -translate-x-1/2 whitespace-nowrap rounded-full bg-white/70 px-2 py-0.5 text-[10px] tracking-wide text-[var(--ink)] shadow-sm backdrop-blur-md" />
    </div>
  );
}
