import { OneEuro, Steady, clamp } from "./filters";

/*
 * Hand gestures, designed around direct manipulation rather than poses to memorise.
 *
 *   Aim         the cursor follows the thumb and index knuckles, which barely move as you pinch.
 *   Pinch       quick pinch = tap. Pinch and move = drag. Two quick pinches = double tap.
 *   Grab        a fist grabs the hologram: move it, pull it closer, twist it, throw it.
 *   Two hands   both pinching or both grabbing: scale, twist and move. Two open palms: pull apart.
 *   Palm        an open palm facing the screen, held still, summons the menu.
 *   Push, snap  a palm thrust at the camera, and a finger snap.
 *
 * The engine turns landmarks into these intents; the controller decides what they mean in context.
 */

export type Pt = [number, number];
type LM = { x: number; y: number; z: number };

/** Camera landmark in, screen position out: the part of the picture that maps onto the whole screen. */
const REACH_X: Pt = [0.16, 0.84];
const REACH_Y: Pt = [0.16, 0.8];
export const toScreen = (x: number, y: number): Pt => [
  clamp((x - REACH_X[0]) / (REACH_X[1] - REACH_X[0]), -0.02, 1.02),
  clamp((y - REACH_Y[0]) / (REACH_Y[1] - REACH_Y[0]), -0.02, 1.02),
];

/** What a hand is doing right now. */
export type HandMode = "hover" | "pinch" | "drag" | "grab" | "palm";

export interface HandState {
  id: string;
  /** Smoothed landmarks, mirrored, in camera space (0..1). */
  lm: LM[];
  cursor: Pt;
  palm: Pt;
  mode: HandMode;
  /** 0 = fingers apart, 1 = touching: lets the cursor show a pinch coming. */
  pinchStrength: number;
  /** 0..1 while an open palm charges the menu. */
  menu: number;
  /** Palm toward the screen? null when the handedness is unknown. */
  facing: boolean | null;
}

export type GestureEvent =
  | { type: "tap"; hand: string; at: Pt }
  | { type: "double-tap"; hand: string; at: Pt }
  /** held: the pinch was held still before moving (pick up), rather than moved straight away (spin). */
  | { type: "drag-start"; hand: string; at: Pt; held: boolean }
  | { type: "drag-end"; hand: string; v: Pt }
  | { type: "grab-start"; hand: string; at: Pt }
  | { type: "grab-end"; hand: string; v: Pt }
  | { type: "throw"; hand: string; dir: "left" | "right" }
  | { type: "two-start"; kind: "pinch" | "grab" }
  | { type: "two-end" }
  | { type: "menu"; hand: string; at: Pt }
  | { type: "push"; at: Pt }
  | { type: "snap"; at: Pt };

export interface GestureFrame {
  hands: HandState[];
  events: GestureEvent[];
  /** Where the primary hand is aiming, in screen fractions. */
  cursor: Pt | null;
  cursorHand: string | null;
  /** The primary hand is pinching (pending or dragging). */
  pinching: boolean;
  /** One-hand pinch drag this frame, in screen fractions. */
  drag: Pt | null;
  /** One-hand grab this frame: movement, size ratio (pull closer > 1) and wrist twist. */
  grab: { move: Pt; scale: number; roll: number } | null;
  /** Two-hand manipulation this frame. */
  two: { kind: "pinch" | "grab"; scale: number; roll: number; pan: Pt } | null;
  /** Two open palms: change in how far apart they are (screen widths). */
  spread: number;
}

// ---- tuning ----
const PINCH_ON = 0.26; // thumb-index gap / palm size
const PINCH_OFF = 0.42;
const TAP_TIME = 0.32; // a pinch released faster than this, without moving, is a tap
const TAP_SLOP = 0.02; // screen fraction a tap may wander
const DOUBLE_TIME = 0.42;
const MENU_HOLD = 0.65;
const THROW_SPEED = 1.7; // screen widths per second

class Track {
  seen = -100;
  wrist: Pt = [0, 0];
  filters = Array.from({ length: 42 }, () => new OneEuro(1.2, 4));
  pinchRaw = false;
  pinch = new Steady(2, 2);
  fist = new Steady(3, 3);
  pinchState: "none" | "pending" | "drag" = "none";
  pinchStart = { t: 0, at: [0, 0] as Pt };
  noTap = false;
  lastTap = { t: -10, at: [0, 0] as Pt };
  grabbing = false;
  grabPrev = { palm: [0, 0] as Pt, size: 1, roll: 0 };
  cursorTrail: { t: number; p: Pt }[] = [];
  palmTrail: { t: number; p: Pt }[] = [];
  sizeTrail: { t: number; s: number; p: Pt }[] = [];
  menuSince = -1;
  menuFired = false;
  midTouch = -10;
  midTouching = false;
  lastPush = -10;
  /** Speed at the last moment the pinch / grip was really closed (release is debounced). */
  dragV: Pt = [0, 0];
  grabV: Pt = [0, 0];
  constructor(public id: string) {}
}

const velocity = (trail: { t: number; p: Pt }[], now: number, span = 0.12): Pt => {
  const recent = trail.filter((s) => now - s.t <= span);
  if (recent.length < 2) return [0, 0];
  const a = recent[0], b = recent[recent.length - 1];
  const dt = Math.max(b.t - a.t, 1e-3);
  return [(b.p[0] - a.p[0]) / dt, (b.p[1] - a.p[1]) / dt];
};

export class GestureEngine {
  private tracks: Track[] = [];
  private next = 1;
  private two: { kind: "pinch" | "grab" | "spread"; d: number; angle: number; mid: Pt } | null = null;
  private lastSnap = -10;
  /** Video aspect ratio (w/h), so distances are isotropic. */
  aspect = 16 / 9;

  reset() {
    this.tracks = [];
    this.two = null;
  }

  private match(wrists: Pt[], now: number) {
    const free = this.tracks.filter((t) => now - t.seen < 0.5);
    return wrists.map((w) => {
      let best: Track | null = null, bestD = 0.25;
      for (const t of free) {
        const dd = Math.hypot(t.wrist[0] - w[0], t.wrist[1] - w[1]);
        if (dd < bestD) { best = t; bestD = dd; }
      }
      if (best) {
        free.splice(free.indexOf(best), 1);
        if (now - best.seen > 0.25) best.filters.forEach((f) => f.reset());
        return best;
      }
      const t = new Track("h" + this.next++);
      this.tracks.push(t);
      return t;
    });
  }

  private dist(a: LM, b: LM) {
    return Math.hypot((a.x - b.x) * this.aspect, a.y - b.y);
  }
  private palmSize(lm: LM[]) {
    return Math.max(this.dist(lm[5], lm[17]), this.dist(lm[0], lm[9]), 0.02);
  }
  /** Is a finger straight? Its tip is well past its middle joint, seen from the wrist. */
  private ext(lm: LM[], tip: number, pip: number) {
    return this.dist(lm[tip], lm[0]) > this.dist(lm[pip], lm[0]) * 1.1;
  }

  update(
    result: { landmarks?: LM[][]; handedness?: { categoryName: string }[][]; handednesses?: { categoryName: string }[][] },
    now: number,
  ): GestureFrame {
    const events: GestureEvent[] = [];
    const raws = (result.landmarks ?? []).map((r) => r.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z })));
    const labels = result.handedness ?? result.handednesses ?? [];
    const tracks = this.match(raws.map((r): Pt => [r[0].x, r[0].y]), now);

    const hands: HandState[] = raws.map((raw, i) => {
      const tr = tracks[i];
      tr.seen = now;
      tr.wrist = [raw[0].x, raw[0].y];
      const lm = raw.map((p, k) => ({ x: tr.filters[2 * k].filter(p.x, now), y: tr.filters[2 * k + 1].filter(p.y, now), z: p.z }));
      const size = this.palmSize(lm);

      // ---- pinch, read from raw landmarks so taps feel instant ----
      const rawSize = this.palmSize(raw);
      const ratio = this.dist(raw[4], raw[8]) / rawSize;
      // A fist also brings thumb and index together, so a pinch needs the index finger at least half out.
      const indexOut = this.dist(raw[8], raw[0]) / Math.max(this.dist(raw[6], raw[0]), 1e-3) > 0.85;
      tr.pinchRaw = indexOut && ratio < (tr.pinchRaw ? PINCH_OFF : PINCH_ON);
      const pinch = tr.pinch.update(tr.pinchRaw);
      const pinchStrength = indexOut ? clamp((0.62 - ratio) / (0.62 - PINCH_ON), 0, 1) : 0;

      // ---- hand shape ----
      const fingers = [this.ext(lm, 8, 6), this.ext(lm, 12, 10), this.ext(lm, 16, 14), this.ext(lm, 20, 18)];
      const out = fingers.filter(Boolean).length;
      const fist = tr.fist.update(out === 0 && !tr.pinchRaw);
      const open = out === 4 && !pinch;
      const spreadOk = this.dist(lm[8], lm[20]) > size * 0.85;

      // Palm toward the screen: the knuckle triangle's winding, corrected for which hand it is.
      // MediaPipe labels assume a mirrored picture; the raw camera frame is not, so its labels are swapped.
      const label = labels[i]?.[0]?.categoryName;
      const cross = (lm[5].x - lm[0].x) * (lm[17].y - lm[0].y) - (lm[5].y - lm[0].y) * (lm[17].x - lm[0].x);
      const facing = label ? (label === "Left" ? cross < 0 : cross > 0) : null;

      // Aim from the knuckles at the base of thumb and index: fingertips move when you pinch, knuckles hardly do.
      const aim = toScreen((lm[2].x + lm[5].x) / 2, (lm[2].y + lm[5].y) / 2);
      const palm = toScreen(lm[9].x, lm[9].y);
      const roll = Math.atan2(lm[9].y - lm[0].y, (lm[9].x - lm[0].x) * this.aspect);

      tr.palmTrail.push({ t: now, p: palm });
      while (tr.palmTrail.length && now - tr.palmTrail[0].t > 0.4) tr.palmTrail.shift();

      // ---- pinch state machine: pending → tap, or pending → drag ----
      let cursor = aim;
      if (pinch && !tr.grabbing) {
        if (tr.pinchState === "none") {
          tr.pinchState = "pending";
          tr.pinchStart = { t: now, at: aim };
          tr.noTap = false;
          tr.dragV = [0, 0];
        } else if (tr.pinchState === "pending") {
          const moved = Math.hypot(aim[0] - tr.pinchStart.at[0], aim[1] - tr.pinchStart.at[1]);
          if (moved > TAP_SLOP || now - tr.pinchStart.t > TAP_TIME) {
            tr.pinchState = "drag";
            tr.cursorTrail = [{ t: now, p: tr.pinchStart.at }];
            events.push({ type: "drag-start", hand: tr.id, at: tr.pinchStart.at, held: moved <= TAP_SLOP });
          } else cursor = tr.pinchStart.at; // hold the aim still while the tap is undecided
        }
      } else if (tr.pinchState !== "none") {
        // Fingers all curling as the pinch opens means the hand is closing into a fist: not a tap.
        if (tr.pinchState === "pending" && !tr.noTap && !fist && out > 0) {
          const at = tr.pinchStart.at;
          const again = now - tr.lastTap.t < DOUBLE_TIME && Math.hypot(at[0] - tr.lastTap.at[0], at[1] - tr.lastTap.at[1]) < 0.05;
          events.push(again ? { type: "double-tap", hand: tr.id, at } : { type: "tap", hand: tr.id, at });
          tr.lastTap = again ? { t: -10, at } : { t: now, at };
        } else if (tr.pinchState === "drag") {
          events.push({ type: "drag-end", hand: tr.id, v: tr.dragV });
        }
        tr.pinchState = "none";
      }
      if (tr.pinchState === "drag") {
        tr.cursorTrail.push({ t: now, p: aim });
        while (tr.cursorTrail.length && now - tr.cursorTrail[0].t > 0.25) tr.cursorTrail.shift();
        if (tr.pinchRaw) tr.dragV = velocity(tr.cursorTrail, now);
      }

      // ---- grab ----
      if (fist && !tr.grabbing) {
        if (tr.pinchState === "drag") events.push({ type: "drag-end", hand: tr.id, v: [0, 0] });
        tr.pinchState = "none";
        tr.grabbing = true;
        tr.grabPrev = { palm, size, roll };
        tr.palmTrail = [{ t: now, p: palm }];
        tr.grabV = [0, 0];
        events.push({ type: "grab-start", hand: tr.id, at: palm });
      } else if (!fist && tr.grabbing) {
        tr.grabbing = false;
        const v = tr.grabV;
        events.push({ type: "grab-end", hand: tr.id, v });
        if (Math.abs(v[0]) > THROW_SPEED && Math.abs(v[0]) > Math.abs(v[1]) * 1.5) events.push({ type: "throw", hand: tr.id, dir: v[0] < 0 ? "left" : "right" });
      }

      if (tr.grabbing && out === 0) tr.grabV = velocity(tr.palmTrail, now);

      // ---- menu: an open palm facing the screen, held still ----
      const speed = Math.hypot(...velocity(tr.palmTrail, now, 0.2));
      let menu = 0;
      if (open && spreadOk && facing !== false && speed < 0.35) {
        if (tr.menuSince < 0) tr.menuSince = now;
        menu = clamp((now - tr.menuSince) / MENU_HOLD, 0, 1);
        if (menu >= 1 && !tr.menuFired) { tr.menuFired = true; events.push({ type: "menu", hand: tr.id, at: palm }); }
      } else { tr.menuSince = -1; tr.menuFired = false; }

      // ---- repulsor push: an open palm that grows fast while staying in place ----
      tr.sizeTrail.push({ t: now, s: size, p: palm });
      while (tr.sizeTrail.length && now - tr.sizeTrail[0].t > 0.35) tr.sizeTrail.shift();
      if (open && facing !== false && now - tr.lastPush > 1.2 && tr.sizeTrail.length > 4) {
        const first = tr.sizeTrail[0];
        if (size / first.s > 1.38 && Math.hypot(palm[0] - first.p[0], palm[1] - first.p[1]) < 0.12) {
          tr.lastPush = now;
          tr.sizeTrail = [];
          tr.menuSince = -1;
          events.push({ type: "push", at: palm });
        }
      }

      // ---- snap: thumb on middle finger, index clear of the thumb, then a fast release ----
      const mid = this.dist(raw[4], raw[12]) / rawSize, idx = this.dist(raw[4], raw[8]) / rawSize;
      if (mid < 0.32 && idx > 0.45) { tr.midTouching = true; tr.midTouch = now; }
      else if (tr.midTouching && mid > 0.75) {
        tr.midTouching = false;
        if (now - tr.midTouch < 0.2 && now - this.lastSnap > 1) { this.lastSnap = now; events.push({ type: "snap", at: palm }); }
      } else if (now - tr.midTouch > 0.4) tr.midTouching = false;

      const mode: HandMode = tr.grabbing ? "grab" : tr.pinchState === "drag" ? "drag" : tr.pinchState === "pending" ? "pinch" : menu > 0 ? "palm" : "hover";
      return { id: tr.id, lm, cursor, palm, mode, pinchStrength: pinch ? 1 : pinchStrength, menu, facing };
    });
    this.tracks = this.tracks.filter((t) => now - t.seen < 1);
    // Forget hands that vanished mid-gesture, so they can't leave a drag hanging.
    for (const t of this.tracks) if (now - t.seen > 0.2 && (t.pinchState !== "none" || t.grabbing)) {
      if (t.pinchState === "drag") events.push({ type: "drag-end", hand: t.id, v: [0, 0] });
      if (t.grabbing) events.push({ type: "grab-end", hand: t.id, v: [0, 0] });
      t.pinchState = "none"; t.grabbing = false;
    }

    const frame: GestureFrame = { hands, events, cursor: null, cursorHand: null, pinching: false, drag: null, grab: null, two: null, spread: 0 };

    // ---- two hands ----
    const byId = (id: string) => this.tracks.find((t) => t.id === id)!;
    let twoKind: "pinch" | "grab" | "spread" | null = null;
    if (hands.length === 2) {
      const [a, b] = hands, ta = byId(a.id), tb = byId(b.id);
      if (ta.pinchState !== "none" && tb.pinchState !== "none") twoKind = "pinch";
      else if (ta.grabbing && tb.grabbing) twoKind = "grab";
      else if (this.isOpen(a) && this.isOpen(b)) twoKind = "spread";
      if (twoKind) {
        const iso = (p: Pt): Pt => [p[0] * this.aspect, p[1]];
        const pa = iso(twoKind === "pinch" ? a.cursor : a.palm), pb = iso(twoKind === "pinch" ? b.cursor : b.palm);
        const d = Math.hypot(pa[0] - pb[0], pa[1] - pb[1]);
        const angle = Math.atan2(pb[1] - pa[1], pb[0] - pa[0]);
        const mid: Pt = [(pa[0] + pb[0]) / 2 / this.aspect, (pa[1] + pb[1]) / 2];
        if (this.two && this.two.kind === twoKind) {
          if (twoKind === "spread") frame.spread = clamp((d - this.two.d) / this.aspect, -0.1, 0.1);
          else {
            let da = angle - this.two.angle;
            if (da > Math.PI) da -= 2 * Math.PI;
            if (da < -Math.PI) da += 2 * Math.PI;
            frame.two = { kind: twoKind, scale: clamp(d / Math.max(this.two.d, 1e-3), 0.9, 1.1), roll: clamp(da, -0.25, 0.25), pan: [mid[0] - this.two.mid[0], mid[1] - this.two.mid[1]] };
          }
        } else if (twoKind !== "spread") {
          if (this.two && this.two.kind !== "spread") events.push({ type: "two-end" });
          events.push({ type: "two-start", kind: twoKind });
          // Two hands take over: neither pinch may end as a tap, and single-hand drags stop.
          for (const t of [ta, tb]) {
            t.noTap = true;
            if (t.pinchState === "pending") t.pinchState = "drag";
          }
        }
        this.two = { kind: twoKind, d, angle, mid };
      }
    }
    if (!twoKind && this.two) {
      if (this.two.kind !== "spread") events.push({ type: "two-end" });
      this.two = null;
    }

    // ---- primary hand: the one doing something, else the first ----
    const primary = hands.find((h) => h.mode === "drag" || h.mode === "pinch") ?? hands.find((h) => h.mode === "grab") ?? hands[0] ?? null;
    if (primary) {
      frame.cursor = primary.cursor;
      frame.cursorHand = primary.id;
      frame.pinching = primary.mode === "pinch" || primary.mode === "drag";
    }
    if (!twoKind || twoKind === "spread") {
      for (const h of hands) {
        const t = byId(h.id);
        if (t.pinchState === "drag" && !frame.drag && t.cursorTrail.length > 1) {
          const n = t.cursorTrail.length;
          frame.drag = [t.cursorTrail[n - 1].p[0] - t.cursorTrail[n - 2].p[0], t.cursorTrail[n - 1].p[1] - t.cursorTrail[n - 2].p[1]];
        }
        if (t.grabbing && !frame.grab) {
          const size = this.palmSize(h.lm);
          const roll = Math.atan2(h.lm[9].y - h.lm[0].y, (h.lm[9].x - h.lm[0].x) * this.aspect);
          let dr = roll - t.grabPrev.roll;
          if (dr > Math.PI) dr -= 2 * Math.PI;
          if (dr < -Math.PI) dr += 2 * Math.PI;
          frame.grab = {
            move: [h.palm[0] - t.grabPrev.palm[0], h.palm[1] - t.grabPrev.palm[1]],
            scale: clamp(size / t.grabPrev.size, 0.94, 1.06),
            roll: clamp(dr, -0.2, 0.2),
          };
          t.grabPrev = { palm: h.palm, size, roll };
        }
      }
    } else {
      // Keep each hand's grab reference current so leaving two-hand mode doesn't jump.
      for (const h of hands) {
        const t = byId(h.id);
        if (t.grabbing) t.grabPrev = { palm: h.palm, size: this.palmSize(h.lm), roll: Math.atan2(h.lm[9].y - h.lm[0].y, (h.lm[9].x - h.lm[0].x) * this.aspect) };
      }
    }
    return frame;
  }

  private isOpen(h: HandState) {
    const lm = h.lm;
    return h.mode !== "pinch" && h.mode !== "drag" && h.mode !== "grab" &&
      this.ext(lm, 8, 6) && this.ext(lm, 12, 10) && this.ext(lm, 16, 14) && this.ext(lm, 20, 18);
  }
}
