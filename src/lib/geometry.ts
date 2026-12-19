import type { MeshData, Vec3 } from "./types";

const linspace = (a: number, b: number, n: number) =>
  Array.from({ length: n }, (_, i) => (n === 1 ? a : a + ((b - a) * i) / (n - 1)));
const norm = (v: Vec3) => Math.hypot(v[0], v[1], v[2]);
const normalize = (v: Vec3): Vec3 => {
  const l = Math.max(norm(v), 1e-9);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

export { linspace };

/** Seeded random numbers so scattered parts land in the same places every visit. */
export function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mesh = (pos: number[], nrm: number[], idx: number[]): MeshData => ({
  positions: Float32Array.from(pos),
  normals: Float32Array.from(nrm),
  indices: Uint32Array.from(idx),
});

/** Superellipsoid: exponent 1 is an ellipsoid, below 1 is boxier. */
export function ellipsoid(scale: Vec3 = [1, 1, 1], exponent = 1, rings = 22, sides = 40): MeshData {
  const pos: number[] = [], nrm: number[] = [], idx: number[] = [];
  for (const phi of linspace(0, Math.PI, rings + 1)) {
    for (const theta of linspace(0, 2 * Math.PI, sides + 1)) {
      const xyz = [Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta)];
      const p = xyz.map((v, k) => Math.sign(v) * Math.abs(v) ** exponent * scale[k]);
      const n = p.map(
        (v, k) => (Math.sign(v) * Math.max(Math.abs(v / scale[k]), 1e-8) ** (2 / exponent - 1)) / scale[k],
      );
      const l = Math.max(Math.hypot(n[0], n[1], n[2]), 1e-8);
      pos.push(p[0], p[1], p[2]);
      nrm.push(n[0] / l, n[1] / l, n[2] / l);
    }
  }
  for (let j = 0; j < rings; j++)
    for (let i = 0; i < sides; i++) {
      const a = j * (sides + 1) + i, b = a + sides + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  return mesh(pos, nrm, idx);
}

/** A tube along a path. Ends stay open, like the vessels and airways they show. */
export function tube(path: Vec3[], radius = 0.08, sides = 12): MeshData {
  const pos: number[] = [], nrm: number[] = [], idx: number[] = [];
  path.forEach((p, i) => {
    const dir = normalize(sub(path[Math.min(i + 1, path.length - 1)], path[Math.max(0, i - 1)]));
    const helper: Vec3 = Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = normalize(cross(dir, helper)), v = cross(dir, u);
    for (let k = 0; k < sides; k++) {
      const t = (2 * Math.PI * k) / sides;
      const n = [0, 1, 2].map((c) => Math.cos(t) * u[c] + Math.sin(t) * v[c]);
      pos.push(p[0] + radius * n[0], p[1] + radius * n[1], p[2] + radius * n[2]);
      nrm.push(n[0], n[1], n[2]);
    }
    if (i)
      for (let k = 0; k < sides; k++) {
        const a = (i - 1) * sides + k, b = (i - 1) * sides + ((k + 1) % sides);
        const c = i * sides + k, d = i * sides + ((k + 1) % sides);
        idx.push(a, c, b, b, c, d);
      }
  });
  return mesh(pos, nrm, idx);
}

export function ring(radius = 0.28, thickness = 0.045): MeshData {
  return tube(linspace(0, 2 * Math.PI, 45).map((t): Vec3 => [radius * Math.cos(t), 0, radius * Math.sin(t)]), thickness);
}

export function shifted(m: MeshData, o: Vec3): MeshData {
  const p = Float32Array.from(m.positions);
  for (let i = 0; i < p.length; i += 3) {
    p[i] += o[0];
    p[i + 1] += o[1];
    p[i + 2] += o[2];
  }
  return { positions: p, normals: Float32Array.from(m.normals), indices: Uint32Array.from(m.indices) };
}

export function combine(...meshes: MeshData[]): MeshData {
  let vertexCount = 0, indexCount = 0;
  for (const m of meshes) {
    vertexCount += m.positions.length;
    indexCount += m.indices.length;
  }
  const positions = new Float32Array(vertexCount), normals = new Float32Array(vertexCount), indices = new Uint32Array(indexCount);
  let vo = 0, io = 0;
  for (const m of meshes) {
    positions.set(m.positions, vo);
    normals.set(m.normals, vo);
    const base = vo / 3;
    for (let i = 0; i < m.indices.length; i++) indices[io + i] = m.indices[i] + base;
    vo += m.positions.length;
    io += m.indices.length;
  }
  return { positions, normals, indices };
}

/** Face-averaged normals that keep the original outward direction. */
export function recomputeNormals(m: MeshData): MeshData {
  const p = m.positions, old = m.normals, n = new Float32Array(p.length);
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [m.indices[t], m.indices[t + 1], m.indices[t + 2]];
    const A: Vec3 = [p[a * 3], p[a * 3 + 1], p[a * 3 + 2]];
    const B: Vec3 = [p[b * 3], p[b * 3 + 1], p[b * 3 + 2]];
    const C: Vec3 = [p[c * 3], p[c * 3 + 1], p[c * 3 + 2]];
    let f = cross(sub(B, A), sub(C, A));
    if (f[0] * old[a * 3] + f[1] * old[a * 3 + 1] + f[2] * old[a * 3 + 2] < 0) f = [-f[0], -f[1], -f[2]];
    for (const v of [a, b, c]) {
      n[v * 3] += f[0];
      n[v * 3 + 1] += f[1];
      n[v * 3 + 2] += f[2];
    }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.max(Math.hypot(n[i], n[i + 1], n[i + 2]), 1e-8);
    n[i] /= l;
    n[i + 1] /= l;
    n[i + 2] /= l;
  }
  return { positions: p, normals: n, indices: m.indices };
}
