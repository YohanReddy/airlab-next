import * as THREE from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { ModelDef, Part, Vec3 } from "../types";
import { clean, type Entry } from "./catalogue";
import { UNNAMED_DESCRIPTION, loadLabels, modelDomain, partLabel, wholeLabel } from "./labels";

const MAX_EXPANDED = 180 * 1024 * 1024;
const MAX_PARTS = 400;

let loader: GLTFLoader | null = null;
function gltfLoader() {
  if (loader) return loader;
  loader = new GLTFLoader(new THREE.LoadingManager());
  const draco = new DRACOLoader();
  draco.setDecoderPath("https://www.gstatic.com/draco/versioned/decoders/1.5.6/");
  loader.setDRACOLoader(draco);
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}

const toBuffer = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

export async function parse(bytes: Uint8Array): Promise<GLTF> {
  const L = gltfLoader();
  if (String.fromCharCode(...bytes.slice(0, 4)) === "glTF") return L.parseAsync(toBuffer(bytes), "");
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error("The provider returned no supported 3D scene.");
  const { unzipSync } = await import("fflate");
  let expanded = 0;
  const files = unzipSync(bytes, { filter: (f) => { expanded += f.originalSize; if (expanded > MAX_EXPANDED) throw new Error("The unpacked model is too large."); return !f.name.endsWith("/"); } });
  const names = Object.keys(files);
  const scene = names.find((n) => /(^|\/)scene\.(glb|gltf)$/i.test(n)) || names.find((n) => /\.glb$/i.test(n)) || names.find((n) => /\.gltf$/i.test(n));
  if (!scene) throw new Error("The archive has no GLB or glTF scene.");
  if (scene.toLowerCase().endsWith(".glb")) return L.parseAsync(toBuffer(files[scene]), "");
  // Serve the archive's own buffers and textures from memory; nothing outside the archive is fetched.
  const base = scene.includes("/") ? scene.slice(0, scene.lastIndexOf("/") + 1) : "";
  const urls = new Map<string, string>();
  for (const n of names) urls.set(n, URL.createObjectURL(new Blob([toBuffer(files[n])])));
  L.manager.setURLModifier((url) => {
    if (url.startsWith("data:") || url.startsWith("blob:")) return url;
    const path = decodeURIComponent(url.replace(/^\.\//, ""));
    return urls.get(base + path) || urls.get(path) || "data:,";
  });
  try { return await L.parseAsync(new TextDecoder().decode(files[scene]), ""); }
  finally { L.manager.setURLModifier(undefined as never); setTimeout(() => urls.forEach((u) => URL.revokeObjectURL(u)), 30000); }
}

function flipWinding(g: THREE.BufferGeometry) {
  if (!g.index) return;
  const a = g.index.array as Uint32Array;
  for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; }
}

/** Build a model from downloaded glTF bytes. Every mesh node becomes a selectable part. */
export async function loadModel(bytes: Uint8Array, entry: Entry): Promise<ModelDef> {
  const [gltf] = await Promise.all([parse(bytes), loadLabels()]);
  const domain = modelDomain(entry), whole = wholeLabel(entry);
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty() || ![...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite)) throw new Error("This asset contains no measurable 3D geometry.");
  const center = box.getCenter(new THREE.Vector3());
  const extent = Math.max(...box.getSize(new THREE.Vector3()).toArray());
  if (extent < 1e-9) throw new Error("This model has no measurable size.");
  const scale = 2.35 / extent;
  const meshes: THREE.Object3D[] = [];
  let skinned = false;
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine) {
      meshes.push(o);
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned = true;
    }
  });
  if (!meshes.length) throw new Error("This asset contains no triangle meshes.");
  const emptyMesh = { positions: new Float32Array(3), normals: new Float32Array(3), indices: new Uint32Array(0) };
  const parts: Part[] = [];
  let triangles = 0;
  for (const m of meshes) { const g = (m as THREE.Mesh).geometry; triangles += (g.index ? g.index.count : g.attributes.position.count) / 3; }

  if (skinned || meshes.length > MAX_PARTS) {
    // Rigged or very busy scenes stay whole, in their rest pose, as one part.
    const inner = new THREE.Group(); inner.add(root); inner.position.copy(center).negate();
    const holder = new THREE.Group(); holder.add(inner); holder.scale.setScalar(scale);
    const outer = new THREE.Group(); outer.add(holder);
    parts.push({ id: "whole", ...whole, shell: false, color: [0.72, 0.78, 0.81], center: [0, 0, 0], spread: [0, 0, 0], object: outer, mesh: emptyMesh });
  } else {
    meshes.forEach((o, index) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const g = m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      g.translate(-center.x, -center.y, -center.z);
      g.scale(scale, scale, scale);
      g.computeBoundingBox();
      const anchor = g.boundingBox!.getCenter(new THREE.Vector3());
      g.translate(-anchor.x, -anchor.y, -anchor.z);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (m.matrixWorld.determinant() < 0) flipWinding(g);
      const src = Array.isArray(m.material) ? m.material : [m.material];
      const materials = src.map((x) => { const c = x.clone(); c.side = THREE.DoubleSide; c.transparent = c.transparent || false; return c; });
      const mesh = new THREE.Mesh(g, Array.isArray(m.material) ? materials : materials[0]);
      const col = (materials[0] as THREE.MeshStandardMaterial)?.color;
      const color = (col ? col.clone().convertLinearToSRGB().toArray() : [0.72, 0.78, 0.81]) as Vec3;
      const dir = anchor.clone();
      const len = dir.length();
      if (len < 0.01) { const a = index * 2.39996; dir.set(Math.cos(a), Math.sin(a), 0.25); } else dir.divideScalar(len);
      const ancestors: string[] = [];
      for (let p = m.parent; p && p !== root && ancestors.length < 4; p = p.parent) if (p.name) ancestors.push(p.name);
      const label = partLabel(entry, domain, [m.name, ...materials.map((x) => x.name), ...ancestors]);
      const positions = g.attributes.position.array as Float32Array;
      const indices = (g.index ? g.index.array : Uint32Array.from({ length: g.attributes.position.count }, (_, i) => i)) as Uint32Array;
      parts.push({
        id: `node_${index}`, name: clean(label?.name, 80), description: label?.description || "", unnamed: !label, color, shell: false,
        center: anchor.toArray() as Vec3, spread: dir.multiplyScalar(meshes.length > 1 ? 0.65 : 0).toArray() as Vec3,
        object: mesh, mesh: { positions, normals: emptyMesh.normals, indices },
      });
    });
    if (!parts.length) throw new Error("This asset contains no triangle meshes.");
    if (parts.length === 1 || parts.every((p) => p.unnamed)) {
      const largest = parts.reduce((a, b) => (b.mesh.indices.length > a.mesh.indices.length ? b : a));
      Object.assign(largest, whole, { unnamed: false });
    }
    let n = 0;
    for (const p of parts) if (p.unnamed) Object.assign(p, { name: `Unnamed piece ${++n}`, description: UNNAMED_DESCRIPTION });
  }
  return {
    id: entry.id, name: entry.name, subtitle: "Imported model / labels checked by AirLab", question: "", answer: "", parts, zoom: 1,
    imported: true, triangles: Math.round(triangles),
    attribution: Object.fromEntries(["name", "provider", "source", "author", "license", "license_url"].map((k) => [k, String((entry as unknown as Record<string, unknown>)[k] || "")])),
  };
}
