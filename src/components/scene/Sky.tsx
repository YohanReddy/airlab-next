"use client";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

/**
 * A full-screen cloud shader drawn behind everything: a gradient sky with soft,
 * layered fbm clouds drifting slowly across it. Tunable by speed, cover and colours.
 */
export function CloudSky({
  speed = 0.018,
  cover = 0.62,
  top = "#4f9be3",
  horizon = "#dcedfb",
  cloud = "#ffffff",
  shade = "#a9bfd6",
}: { speed?: number; cover?: number; top?: string; horizon?: string; cloud?: string; shade?: string }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        fog: false,
        uniforms: {
          uTime: { value: 0 },
          uAspect: { value: 1 },
          uCover: { value: cover },
          uTop: { value: new THREE.Color(top) },
          uHorizon: { value: new THREE.Color(horizon) },
          uCloud: { value: new THREE.Color(cloud) },
          uShade: { value: new THREE.Color(shade) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }`,
        fragmentShader: /* glsl */ `
          precision highp float;
          varying vec2 vUv;
          uniform float uTime, uAspect, uCover;
          uniform vec3 uTop, uHorizon, uCloud, uShade;

          float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
          float noise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
          }
          float fbm(vec2 p) {
            float v = 0.0, a = 0.5;
            mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
            for (int i = 0; i < 6; i++) { v += a * noise(p); p = r * p * 2.02 + 3.1; a *= 0.5; }
            return v;
          }
          // One layer of clouds: density from domain-warped fbm, lit from above.
          vec4 layer(vec2 p, float t, float scale, float cover) {
            vec2 q = p * scale + vec2(t, t * 0.15);
            vec2 warp = vec2(fbm(q + vec2(1.7, 9.2)), fbm(q + vec2(8.3, 2.8)));
            float d = fbm(q + warp * 1.2);
            float density = smoothstep(1.0 - cover, 1.0 - cover + 0.32, d);
            // Sample a little higher: where the cloud continues upward the underside is in shade.
            float above = fbm(q + warp * 1.2 + vec2(0.0, 0.18));
            float light = clamp(0.55 + (d - above) * 3.0, 0.0, 1.0);
            vec3 col = mix(uShade, uCloud, light);
            return vec4(col, density);
          }
          void main() {
            vec2 uv = vUv;
            vec2 p = vec2(uv.x * uAspect, uv.y);
            vec3 sky = mix(uHorizon, uTop, smoothstep(0.05, 1.0, uv.y));
            // A warm haze low on one side, like late-morning sun.
            sky = mix(sky, vec3(1.0, 0.93, 0.84), 0.35 * exp(-length(vec2(uv.x - 0.82, uv.y - 0.18) * vec2(1.4, 2.2)) * 3.0));
            float t = uTime;
            // Far, thin, slow layer high up; nearer, fuller layer lower down.
            vec4 far = layer(p, t * 0.6, 1.4, uCover * 0.8);
            far.a *= smoothstep(0.25, 0.75, uv.y) * 0.65;
            vec4 near = layer(p + 7.0, t, 2.2, uCover);
            near.a *= mix(1.0, 0.55, smoothstep(0.3, 1.0, uv.y));
            vec3 c = mix(sky, far.rgb, far.a);
            c = mix(c, near.rgb, near.a * 0.92);
            // Soft brightening at the horizon so the model floats above a sea of light.
            c = mix(c, uHorizon, smoothstep(0.22, 0.0, uv.y) * 0.5);
            gl_FragColor = vec4(c, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    // Colours and cover are read once; change them by remounting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const mesh = useRef<THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>>(null);
  useFrame((state, dt) => {
    const u = mesh.current?.material.uniforms;
    if (!u) return;
    u.uTime.value += Math.min(dt, 0.05) * speed * 10;
    u.uAspect.value = state.size.width / Math.max(state.size.height, 1);
  });
  return (
    <mesh ref={mesh} material={material} frustumCulled={false} renderOrder={-100}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
}
