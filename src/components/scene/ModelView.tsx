"use client";
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import { pointer, tags, useApp, view } from "@/lib/store";
import { useInk } from "@/lib/ink";
import { PartMesh } from "./PartMesh";

const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const tmp = new THREE.Vector3();
const inv = new THREE.Quaternion();

export function ModelView() {
  const model = useApp((s) => s.models[s.modelIndex]);
  const root = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const parts = useRef(new Map<string, THREE.Group>());
  const ex = useRef(0);
  const scale = useRef(1);
  const { camera, size } = useThree();
  const lastRay = useRef(0);
  const drawing = useRef(false);

  const register = useMemo(() => (id: string, g: THREE.Group | null) => { if (g) parts.current.set(id, g); else parts.current.delete(id); }, []);
  useEffect(() => { ex.current = 0; scale.current = 0.2; }, [model.id]);

  useFrame((state, dt) => {
    const g = spin.current, r = root.current;
    if (!g || !r) return;
    const s = useApp.getState();
    dt = Math.min(dt, 0.05);

    // ---- view: inertia, auto spin, zoom, pan ----
    view.yaw += view.vYaw * dt + (s.autoSpin ? 0.5 * dt : 0);
    view.vYaw *= Math.exp(-dt * 1.6);
    view.pitch = THREE.MathUtils.clamp(view.pitch + view.vPitch * dt, -1.45, 1.45);
    view.vPitch *= Math.exp(-dt * 2.4);
    g.rotation.set(view.pitch, view.yaw, view.roll, "YXZ");
    const tz = view.zoom * model.zoom * 0.8;
    scale.current += (tz - scale.current) * (1 - Math.exp(-dt * 9));
    g.scale.setScalar(scale.current);
    r.position.x += (view.panX - r.position.x) * (1 - Math.exp(-dt * 10));
    r.position.y += (view.panY - r.position.y) * (1 - Math.exp(-dt * 10));
    r.position.y += Math.sin(state.clock.elapsedTime * 0.8) * 0.0009; // idle float

    // ---- explode and pull ----
    ex.current += (s.explode - ex.current) * (1 - Math.exp(-dt * 6));
    const cam = camera as THREE.PerspectiveCamera;
    const h = 2 * Math.tan((cam.fov * Math.PI) / 360) * cam.position.z, w = h * cam.aspect;
    g.updateWorldMatrix(true, false);
    inv.copy(g.getWorldQuaternion(new THREE.Quaternion())).invert();
    for (const p of model.parts) {
      const o = parts.current.get(p.id);
      if (!o) continue;
      let x = p.spread[0] * ex.current * 1.5, y = p.spread[1] * ex.current * 1.5, z = p.spread[2] * ex.current * 1.5;
      const pull = view.pull?.id === p.id ? view.pull : null;
      if (pull) {
        tmp.set(pull.x * w, -pull.y * h, 0).applyQuaternion(inv).divideScalar(scale.current);
        x += tmp.x; y += tmp.y; z += tmp.z;
      }
      const k = pull ? 1 : 1 - Math.exp(-dt * 7);
      o.position.x += (x - o.position.x) * k;
      o.position.y += (y - o.position.y) * k;
      o.position.z += (z - o.position.z) * k;
    }

    // ---- label anchors in screen space ----
    for (const p of model.parts) {
      const o = parts.current.get(p.id);
      if (!o) continue;
      tmp.set(p.center[0] + o.position.x, p.center[1] + o.position.y, p.center[2] + o.position.z).applyMatrix4(g.matrixWorld).project(camera);
      tags.set(p.id, { x: (tmp.x * 0.5 + 0.5) * size.width, y: (-tmp.y * 0.5 + 0.5) * size.height, show: tmp.z < 1 });
    }

    // ---- hover: what is the pointer over? ----
    if (pointer.active && !(pointer.pinch && !view.pull) && state.clock.elapsedTime - lastRay.current > 0.03) {
      lastRay.current = state.clock.elapsedTime;
      ndc.set((pointer.x / size.width) * 2 - 1, -(pointer.y / size.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hits = ray.intersectObjects(g.children[0]?.children ?? [], true);
      const shown = (o: THREE.Object3D) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        return !m || (Array.isArray(m) ? m.some((x) => x.visible) : m.visible);
      };
      hits.splice(0, hits.length, ...hits.filter((i) => shown(i.object)));
      const pick = hits.find((i) => !model.parts.find((p) => p.id === i.object.userData.partId)?.shell) ?? hits[0];
      const id = (pick?.object.userData.partId as string | undefined) ?? null;
      pointer.overPart = !!id;
      const over = pointer.hoverUi;
      if (!view.pull && s.hovered !== (over ? null : id)) s.set({ hovered: over ? null : id });
    } else if (!pointer.active && s.hovered) s.set({ hovered: null });

    // ---- write mode: pinch draws on a plane through the model ----
    if (s.mode === "write" && pointer.active && pointer.pinch) {
      ndc.set((pointer.x / size.width) * 2 - 1, -(pointer.y / size.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const origin = g.getWorldPosition(new THREE.Vector3());
      const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -origin.z);
      const hit = ray.ray.intersectPlane(plane, new THREE.Vector3());
      if (hit) {
        g.worldToLocal(hit);
        const ink = useInk.getState(), list = ink.strokes[model.id] ?? [];
        if (!drawing.current) { ink.begin(model.id); drawing.current = true; }
        const last = list[list.length - 1]?.at(-1);
        if (!last || Math.hypot(hit.x - last[0], hit.y - last[1], hit.z - last[2]) > 0.025) ink.add(model.id, [hit.x, hit.y, hit.z]);
      }
    } else drawing.current = false;
  });

  const strokes = useInk((s) => s.strokes[model.id]) ?? [];
  return (
    <group ref={root}>
      <group ref={spin}>
        <group>
          {model.parts.map((p) => (
            <PartMesh key={model.id + p.id} part={p} group={register} />
          ))}
        </group>
        {strokes.filter((s) => s.length > 1).map((s, i) => (
          <Line key={i} points={s} color="#ff8a3d" lineWidth={2.4} transparent opacity={0.95} />
        ))}
      </group>
    </group>
  );
}
