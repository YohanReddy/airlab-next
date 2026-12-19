/** Adaptive low-pass filter: steady when you move slowly, responsive when you move fast. */
export class OneEuro {
  private t: number | null = null;
  private x = 0;
  private dx = 0;
  constructor(public minCutoff = 1.6, public beta = 0.02, private dCutoff = 1) {}
  reset() {
    this.t = null;
    this.dx = 0;
  }
  private static alpha(cutoff: number, dt: number) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }
  filter(x: number, t: number) {
    if (this.t === null) {
      this.t = t;
      this.x = x;
      this.dx = 0;
      return x;
    }
    const dt = Math.max(t - this.t, 1e-3);
    const ad = OneEuro.alpha(this.dCutoff, dt);
    this.dx = ad * ((x - this.x) / dt) + (1 - ad) * this.dx;
    const a = OneEuro.alpha(this.minCutoff + this.beta * Math.abs(this.dx), dt);
    this.x = a * x + (1 - a) * this.x;
    this.t = t;
    return this.x;
  }
}

/** A boolean that only flips after reading the new value for a few frames in a row. */
export class Steady {
  value = false;
  private count = 0;
  constructor(private on = 2, private off = 2) {}
  update(raw: boolean) {
    if (raw === this.value) this.count = 0;
    else if (++this.count >= (raw ? this.on : this.off)) {
      this.value = raw;
      this.count = 0;
    }
    return this.value;
  }
}

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
