// Synthetic-hand tests for the gesture engine. Run: npx tsx scripts/gesture-test.ts
import { GestureEngine, type GestureEvent, type GestureFrame } from "../src/lib/gestures/engine";

type P = { x: number; y: number; z: number };
const ASPECT = 16 / 9;
// Hand shape in "isotropic" units (height = 1). Wrist at origin, fingers point to -y.
// As built (thumb on the left once mirrored) this is a LEFT hand with its palm to the camera.
const BASE: [number, number][] = [
  [0, 0], [-0.04, -0.03], [-0.07, -0.06], [-0.09, -0.09], [-0.11, -0.12],
  [-0.03, -0.10], [-0.03, -0.15], [-0.03, -0.19], [-0.03, -0.23],
  [0, -0.11], [0, -0.16], [0, -0.21], [0, -0.25],
  [0.03, -0.10], [0.03, -0.15], [0.03, -0.19], [0.03, -0.22],
  [0.055, -0.08], [0.055, -0.12], [0.055, -0.15], [0.055, -0.18],
];
type Finger = "index" | "middle" | "ring" | "pinky";
const CURL: Record<Finger, [number, number][]> = {
  index: [[-0.03, -0.13], [-0.03, -0.10], [-0.03, -0.06]],
  middle: [[0, -0.14], [0, -0.11], [0, -0.07]],
  ring: [[0.03, -0.13], [0.03, -0.10], [0.03, -0.06]],
  pinky: [[0.055, -0.11], [0.055, -0.09], [0.055, -0.06]],
};
const IDX = { index: 6, middle: 10, ring: 14, pinky: 18 } as const;
const ALL: Finger[] = ["index", "middle", "ring", "pinky"];

function hand(cx: number, cy: number, o: { curl?: Finger[]; thumb?: "tuck" | "pinch" | "middle" | "out"; scale?: number } = {}): P[] {
  const pts = BASE.map((p) => [...p] as [number, number]);
  for (const f of o.curl ?? []) CURL[f].forEach((c, i) => (pts[IDX[f] + i] = [...c]));
  if (o.thumb === "tuck") { pts[2] = [-0.05, -0.05]; pts[3] = [-0.04, -0.08]; pts[4] = [-0.03, -0.095]; }
  if (o.thumb === "out") { pts[2] = [-0.07, -0.04]; pts[3] = [-0.12, -0.05]; pts[4] = [-0.17, -0.06]; }
  if (o.thumb === "middle") { pts[4] = [pts[12][0] - 0.005, pts[12][1] + 0.005]; pts[3] = [pts[4][0] - 0.02, pts[4][1] + 0.03]; }
  if (o.thumb === "pinch") { pts[4] = [pts[8][0] + 0.005, pts[8][1] + 0.005]; pts[3] = [pts[4][0] - 0.02, pts[4][1] + 0.03]; }
  const k = o.scale ?? 1;
  return pts.map(([x, y]) => ({ x: 1 - (cx + (x * k) / ASPECT), y: cy + y * k, z: 0 }));
}
const open = (cx = 0.5, cy = 0.7, scale = 1) => hand(cx, cy, { scale });
const pinch = (cx = 0.5, cy = 0.7) => hand(cx, cy, { curl: ["middle", "ring", "pinky"], thumb: "pinch" });
const fist = (cx = 0.5, cy = 0.7) => hand(cx, cy, { curl: ALL, thumb: "tuck" });
const PALM_TO_CAMERA = [[{ categoryName: "Right" }]]; // labels are swapped on an unmirrored frame
const BACK_TO_CAMERA = [[{ categoryName: "Left" }]];

/** Feed a sequence of frames at 30 fps; collect events and frames. */
function run(frames: (P[][] | { lm: P[][]; hd?: { categoryName: string }[][] })[]) {
  const e = new GestureEngine();
  const events: GestureEvent[] = [];
  const out: GestureFrame[] = [];
  frames.forEach((f, i) => {
    const r = Array.isArray(f) ? { landmarks: f } : { landmarks: f.lm, handedness: f.hd };
    const fr = e.update(r, i / 30);
    events.push(...fr.events);
    out.push(fr);
  });
  return { events, frames: out, count: (t: GestureEvent["type"]) => events.filter((x) => x.type === t).length };
}
const rep = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));

let fails = 0;
const ok = (name: string, cond: boolean, extra = "") => { console.log(`${cond ? "PASS" : "FAIL"}  ${name} ${extra}`); if (!cond) fails++; };

// ---- pinch: tap, hold, drag ----
{
  const r = run([...rep(5, () => [open()]), ...rep(4, () => [pinch()]), ...rep(5, () => [open()])]);
  ok("quick pinch is one tap", r.count("tap") === 1 && r.count("drag-start") === 0, `(tap ${r.count("tap")}, drag ${r.count("drag-start")})`);
}
{
  const r = run([...rep(5, () => [open()]), ...rep(4, () => [pinch()]), ...rep(3, () => [open()]), ...rep(4, () => [pinch()]), ...rep(5, () => [open()])]);
  ok("two quick pinches are a double tap", r.count("double-tap") === 1 && r.count("tap") === 1, `(tap ${r.count("tap")}, double ${r.count("double-tap")})`);
}
{
  const r = run([...rep(5, () => [open()]), ...rep(20, () => [pinch()]), ...rep(5, () => [open()])]);
  ok("pinch held still becomes a drag, not a tap", r.count("tap") === 0 && r.count("drag-start") === 1 && r.count("drag-end") === 1);
}
{
  const r = run([...rep(5, () => [open(0.4)]), ...rep(25, (i) => [pinch(0.4 + i * 0.008)]), ...rep(3, () => [open(0.6)])]);
  const dx = r.frames.reduce((m, f) => m + (f.drag?.[0] ?? 0), 0);
  const end = r.events.find((x) => x.type === "drag-end") as Extract<GestureEvent, { type: "drag-end" }> | undefined;
  ok("pinch and move drags", r.count("tap") === 0 && r.count("drag-start") === 1 && dx > 0.15, `(dx=${dx.toFixed(3)})`);
  ok("drag-end carries the flick velocity", !!end && end.v[0] > 0.2, `(vx=${end?.v[0].toFixed(2)})`);
}
{
  // While a pinch is undecided the aim must not move, so taps land where you meant.
  const r = run([...rep(5, () => [open()]), [pinch()], [pinch(0.503)], [pinch(0.505)]]);
  const c = r.frames.slice(6).map((f) => f.cursor![0].toFixed(4));
  ok("aim holds still while a pinch is undecided", new Set(c).size === 1, `(${c.join(", ")})`);
}

// ---- grab ----
{
  const r = run([...rep(5, () => [open(0.4)]), ...rep(20, (i) => [fist(0.4 + i * 0.006)]), ...rep(5, () => [open(0.52)])]);
  const mx = r.frames.reduce((m, f) => m + (f.grab?.move[0] ?? 0), 0);
  ok("a fist grabs and moves", r.count("grab-start") === 1 && r.count("grab-end") === 1 && mx > 0.08, `(move ${mx.toFixed(3)})`);
  ok("a slow grab is not a throw", r.count("throw") === 0);
}
{
  const r = run([...rep(5, () => [open(0.3)]), ...rep(6, () => [fist(0.3)]), ...rep(6, (i) => [fist(0.3 + i * 0.07)]), ...rep(4, () => [open(0.75)])]);
  const t = r.events.find((x) => x.type === "throw") as Extract<GestureEvent, { type: "throw" }> | undefined;
  ok("a fast grab released is a throw", t?.dir === "right", `(${t?.dir ?? "none"})`);
}
{
  // Closing the hand into a fist passes through a pinch: that must not click.
  const r = run([...rep(5, () => [open()]), ...rep(2, () => [pinch()]), ...rep(10, () => [fist()]), ...rep(5, () => [open()])]);
  ok("pinch that closes into a fist does not tap", r.count("tap") === 0 && r.count("grab-start") === 1, `(tap ${r.count("tap")}, grab ${r.count("grab-start")})`);
}

// ---- two hands ----
{
  const r = run([...rep(3, () => [open(0.3), open(0.7)]), ...rep(30, (i) => [pinch(0.35 - i * 0.004), pinch(0.65 + i * 0.004)]), ...rep(3, () => [open(0.2), open(0.8)])]);
  const zoom = r.frames.reduce((m, f) => m * (f.two?.scale ?? 1), 1);
  ok("two pinches spreading scale up", r.count("two-start") === 1 && zoom > 1.3 && r.count("tap") === 0, `(x${zoom.toFixed(2)}, taps ${r.count("tap")})`);
}
{
  const r = run(rep(30, (i) => [fist(0.35 - i * 0.004), fist(0.65 + i * 0.004)]));
  const zoom = r.frames.reduce((m, f) => m * (f.two?.scale ?? 1), 1);
  ok("two fists stretching scale up", zoom > 1.3, `(x${zoom.toFixed(2)})`);
}
{
  const r = run(rep(30, (i) => [open(0.38 - i * 0.006), open(0.62 + i * 0.006)]));
  const spread = r.frames.reduce((m, f) => m + f.spread, 0);
  ok("two open palms pulled apart spread", spread > 0.25 && r.count("two-start") === 0, `(${spread.toFixed(2)})`);
}

// ---- menu ----
{
  const r = run(rep(40, () => ({ lm: [open()], hd: PALM_TO_CAMERA })));
  ok("palm to the screen, held still, opens the menu once", r.count("menu") === 1, `(${r.count("menu")})`);
}
{
  const r = run(rep(40, () => ({ lm: [open()], hd: BACK_TO_CAMERA })));
  ok("back of the hand never opens the menu", r.count("menu") === 0);
}
{
  const r = run(rep(40, (i) => ({ lm: [open(0.3 + i * 0.012)], hd: PALM_TO_CAMERA })));
  ok("a moving palm never opens the menu", r.count("menu") === 0);
}

// ---- push and snap ----
{
  const r = run(rep(30, (i) => ({ lm: [open(0.5, 0.55, i < 12 ? 1 : Math.min(1.9, 1 + (i - 12) * 0.12))], hd: PALM_TO_CAMERA })));
  ok("palm thrust at the camera is one push", r.count("push") === 1, `(${r.count("push")})`);
}
{
  const r = run(rep(60, (i) => [open(0.5, 0.55, 1 + i * 0.006)]));
  ok("a slow approach is not a push", r.count("push") === 0);
}
{
  const r = run([...rep(10, () => [hand(0.5, 0.7, { thumb: "middle", curl: ["index", "ring", "pinky"] })]), ...rep(10, () => [hand(0.5, 0.7, { curl: ALL, thumb: "out" })])]);
  ok("thumb-middle snap", r.count("snap") === 1, `(${r.count("snap")})`);
}

// ---- nothing fires from just holding a hand up ----
{
  const r = run(rep(90, (i) => [open(0.5 + Math.sin(i / 20) * 0.03, 0.65)]));
  const any = r.events.filter((x) => x.type !== "menu");
  ok("an idle, relaxed hand fires nothing", any.length === 0, `(${any.map((x) => x.type).join(",")})`);
}

console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
