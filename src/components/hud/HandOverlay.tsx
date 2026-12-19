"use client";
import { useEffect, useRef } from "react";
import { live } from "@/lib/controller";
import { toScreen } from "@/lib/gestures/engine";
import { useApp } from "@/lib/store";

const EDGES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[0,17],[17,18],[18,19],[19,20]];
const LABEL = { hover: "", pinch: "PINCH", drag: "HOLD", grab: "GRIP", palm: "MENU" } as const;

/** Your hands, drawn as faint holographic skeletons, with a live thread between thumb and index. */
export function HandOverlay() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!, ctx = c.getContext("2d")!;
    const fit = () => { c.width = innerWidth * devicePixelRatio; c.height = innerHeight * devicePixelRatio; };
    fit();
    addEventListener("resize", fit);
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      const f = live.frame;
      if (!f || !useApp.getState().showSkeleton) return;
      for (const h of f.hands) {
        const pts = h.lm.map((p) => { const [x, y] = toScreen(p.x, p.y); return [x * innerWidth, y * innerHeight] as const; });
        const active = h.mode !== "hover";
        ctx.lineWidth = 1.4;
        ctx.lineCap = "round";
        ctx.strokeStyle = active ? "rgba(255,138,61,0.75)" : "rgba(43,127,255,0.4)";
        ctx.shadowColor = "rgba(30,70,120,.2)";
        ctx.shadowBlur = 6;
        ctx.beginPath();
        for (const [a, b] of EDGES) { ctx.moveTo(pts[a][0], pts[a][1]); ctx.lineTo(pts[b][0], pts[b][1]); }
        ctx.stroke();
        ctx.shadowBlur = 0;

        // The pinch thread: brightens as thumb and index close.
        if (h.pinchStrength > 0.05 && h.mode !== "grab") {
          ctx.strokeStyle = `rgba(255,138,61,${0.25 + h.pinchStrength * 0.7})`;
          ctx.lineWidth = 1 + h.pinchStrength * 2;
          ctx.beginPath();
          ctx.moveTo(pts[4][0], pts[4][1]);
          ctx.lineTo(pts[8][0], pts[8][1]);
          ctx.stroke();
        }
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = active ? "#ff8a3d" : "#2b7fff";
        ctx.lineWidth = 1.4;
        for (const i of [0, 4, 8, 12, 16, 20]) { ctx.beginPath(); ctx.arc(pts[i][0], pts[i][1], i === 8 || i === 4 ? 3.5 : 2.2, 0, 7); ctx.fill(); ctx.stroke(); }

        const label = LABEL[h.mode];
        if (label) {
          ctx.font = "600 10px var(--font-mono), monospace";
          ctx.fillStyle = "#ff8a3d";
          ctx.fillText(label, pts[0][0] + 14, pts[0][1] + 18);
        }
        // Menu charge around the palm.
        if (h.menu > 0.05) {
          ctx.strokeStyle = "#ff8a3d";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(pts[9][0], pts[9][1], 30, -Math.PI / 2, -Math.PI / 2 + h.menu * Math.PI * 2);
          ctx.stroke();
        }
      }
    };
    tick();
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", fit); };
  }, []);
  return <canvas ref={ref} className="pointer-events-none fixed inset-0 z-30 h-full w-full" />;
}
