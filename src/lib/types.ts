import type { Object3D } from "three";

export type Vec3 = [number, number, number];

export interface MeshData {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
}

export interface Part {
  id: string;
  name: string;
  description: string;
  color: Vec3;
  center: Vec3;
  /** Offset applied when the model is pulled apart. */
  spread: Vec3;
  mesh: MeshData;
  /** Imported models bring their own textured Three.js object. */
  object?: Object3D;
  unnamed?: boolean;
  /** Outer shells go translucent in cutaway mode. */
  shell: boolean;
  /** Drawn as clear glass (like a fluid-filled sac) without being cut open in cutaway. */
  glass?: boolean;
}

export interface ModelDef {
  id: string;
  name: string;
  subtitle: string;
  question: string;
  answer: string;
  parts: Part[];
  zoom: number;
  imported?: boolean;
  triangles?: number;
  attribution?: Record<string, string>;
}
