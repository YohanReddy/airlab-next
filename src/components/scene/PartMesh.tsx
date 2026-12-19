"use client";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Part } from "@/lib/types";
import { useApp } from "@/lib/store";

const SKY_RIM = new THREE.Color(0.85, 0.93, 1);
const SUN_RIM = new THREE.Color(1, 0.6, 0.28);
const MIST = new THREE.Color(0.86, 0.9, 0.94);
/** Cross-section cut, in world space, so the model is always cut open on the side facing you. */
const clip = [new THREE.Plane(new THREE.Vector3(0, 0, -1), 0.18)];

/** Push a colour toward full, clean saturation so parts read like a painted model. */
function vivid(c: [number, number, number]) {
  const col = new THREE.Color(c[0], c[1], c[2]);
  const hsl = { h: 0, s: 0, l: 0 };
  col.getHSL(hsl);
  return col.setHSL(hsl.h, Math.min(1, hsl.s * 1.35 + 0.08), THREE.MathUtils.clamp(hsl.l, 0.34, 0.7));
}

/** One part of a model: solid, glossy, full colour. Hover and selection light it up; others fade back. */
function ProceduralPart({ part, group }: { part: Part; group: (id: string, g: THREE.Group | null) => void }) {
  const mat = useRef<THREE.MeshPhysicalMaterial>(null);
  const rim = useRef({ value: new THREE.Color() });
  // Outer layers and fluid sacs get cut open in a cross-section.
  const cuttable = part.shell || !!part.glass;
  const base = useMemo(() => vivid(part.color), [part]);
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(part.mesh.positions, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(part.mesh.normals, 3));
    g.setIndex(new THREE.BufferAttribute(part.mesh.indices, 1));
    g.computeBoundingSphere();
    return g;
  }, [part]);

  const onBeforeCompile = useMemo(
    () => (shader: THREE.WebGLProgramParametersWithUniforms) => {
      shader.uniforms.uRim = rim.current;
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", "uniform vec3 uRim;\nvoid main() {")
        .replace(
          "#include <opaque_fragment>",
          `float fres = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 3.0);
           outgoingLight += uRim * fres;
           #include <opaque_fragment>`,
        );
    },
    [],
  );

  const t = useRef({ glow: 0, fade: 0, shown: 1 });
  const col = useRef(new THREE.Color());
  useFrame((_, dt) => {
    const m = mat.current;
    if (!m) return;
    const s = useApp.getState();
    const hot = s.hovered === part.id, sel = s.selected === part.id;
    const other = !!s.selected && !sel;
    const k = 1 - Math.exp(-dt * 8);
    t.current.glow += ((sel ? 1 : hot ? 0.65 : 0) - t.current.glow) * (1 - Math.exp(-dt * 12));
    // Others fade back to a pale mist when a part is selected, and vanish when it is isolated. Never see-through.
    t.current.fade += ((other ? 0.72 : 0) - t.current.fade) * k;
    t.current.shown += ((other && s.isolate ? 0 : 1) - t.current.shown) * k;
    m.visible = t.current.shown > 0.05;
    m.color.copy(col.current.copy(base).lerp(MIST, t.current.fade));
    const pulse = sel ? 0.55 + 0.25 * Math.sin(performance.now() / 260) : 1;
    // A little self-light keeps colours clean in shadow and inside cut-open layers.
    m.emissive.copy(m.color).multiplyScalar(0.16 + t.current.glow * 0.35 * pulse);
    rim.current.value.copy(SKY_RIM).lerp(SUN_RIM, Math.min(1, t.current.glow * 1.2)).multiplyScalar(0.18 + t.current.glow * 0.6);
    const cut = cuttable && s.cutaway;
    m.clippingPlanes = cut ? clip : null;
    // Once cut open you look at the inside of a layer, so draw both faces.
    const side = cut ? THREE.DoubleSide : THREE.FrontSide;
    if (m.side !== side) { m.side = side; m.needsUpdate = true; }
  });

  return (
    <group ref={(g) => group(part.id, g)}>
      <mesh geometry={geometry} userData={{ partId: part.id }}>
        <meshPhysicalMaterial
          ref={mat}
          color={base}
          roughness={0.45}
          metalness={0}
          clearcoat={0.35}
          clearcoatRoughness={0.25}
          onBeforeCompile={onBeforeCompile}
        />
      </mesh>
    </group>
  );
}

/** A downloaded part keeps its own textured materials; hover and selection add an emissive tint. */
function ImportedPart({ part, group }: { part: Part; group: (id: string, g: THREE.Group | null) => void }) {
  const root = useRef<THREE.Group>(null);
  const glow = useRef(0);
  const amber = useMemo(() => new THREE.Color(1, 0.62, 0.2), []);
  useFrame((_, dt) => {
    const g = root.current;
    if (!g) return;
    const s = useApp.getState();
    const target = s.selected === part.id ? 1 : s.hovered === part.id ? 0.6 : 0;
    glow.current += (target - glow.current) * (1 - Math.exp(-dt * 12));
    // Downloaded models stay solid; only isolating hides the other parts.
    const want = s.selected && s.selected !== part.id && s.isolate ? 0 : 1;
    const k = 1 - Math.exp(-dt * 8);
    g.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.userData.partId = part.id;
      for (const x of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        const m = x as THREE.MeshStandardMaterial;
        if (m.emissive) {
          m.userData.baseEmissive ??= m.emissive.clone();
          m.emissive.copy(m.userData.baseEmissive as THREE.Color).lerp(amber, glow.current * 0.45);
        }
        m.userData.baseOpacity ??= m.opacity;
        m.opacity += (want * (m.userData.baseOpacity as number) - m.opacity) * k;
        const fading = m.opacity < (m.userData.baseOpacity as number) - 0.01;
        m.userData.baseTransparent ??= m.transparent;
        m.transparent = fading || (m.userData.baseTransparent as boolean);
        m.visible = m.opacity > 0.01;
      }
    });
  });
  return (
    <group ref={(g) => { root.current = g; group(part.id, g); }}>
      <primitive object={part.object!} />
    </group>
  );
}

export function PartMesh({ part, group }: { part: Part; group: (id: string, g: THREE.Group | null) => void }) {
  return part.object ? <ImportedPart part={part} group={group} /> : <ProceduralPart part={part} group={group} />;
}
