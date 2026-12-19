"use client";
import { Canvas, useFrame } from "@react-three/fiber";
import { ContactShadows } from "@react-three/drei";
import { useRef } from "react";
import * as THREE from "three";
import { ModelView } from "./ModelView";
import { CloudSky } from "./Sky";
import { useApp } from "@/lib/store";

/** Two hairline rings turning slowly under the model: the projector, drawn like ink on paper. */
function Halo() {
  const a = useRef<THREE.Group>(null), b = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (a.current) a.current.rotation.z += dt * 0.12;
    if (b.current) b.current.rotation.z -= dt * 0.07;
  });
  const arc = (r: number, len: number, w: number, color: string, op: number) => (
    <mesh>
      <ringGeometry args={[r, r + w, 160, 1, 0, len]} />
      <meshBasicMaterial color={color} transparent opacity={op} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  );
  return (
    <group position={[0, -1.9, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <group ref={a}>
        {arc(2.3, Math.PI * 1.5, 0.008, "#2b7fff", 0.55)}
        <group rotation={[0, 0, Math.PI * 1.62]}>{arc(2.3, Math.PI * 0.3, 0.02, "#ff8a3d", 0.8)}</group>
      </group>
      <group ref={b}>{arc(2.75, Math.PI * 2, 0.004, "#0d1b2a", 0.18)}</group>
    </group>
  );
}

export function Stage() {
  const ar = useApp((s) => s.arMode);
  return (
    <Canvas
      camera={{ position: [0, 0, 5.6], fov: 45 }}
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => { gl.localClippingEnabled = true; gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = 1; }}
    >
      {!ar && <fog attach="fog" args={["#e8f2fb", 12, 34]} />}
      {!ar && <CloudSky />}
      <hemisphereLight args={["#ffffff", "#c9d9e8", 1.4]} />
      <directionalLight position={[4, 6, 5]} intensity={2} color="#fff4e6" />
      <directionalLight position={[-5, 1, 3]} intensity={0.9} color="#a8cfff" />
      <Halo />
      <ContactShadows position={[0, -1.92, 0]} opacity={0.32} scale={7} blur={2.6} far={3.5} color="#4a6a88" frames={Infinity} resolution={256} />
      <ModelView />
    </Canvas>
  );
}
