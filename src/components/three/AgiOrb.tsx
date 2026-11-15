import { Float } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { DPR, REDUCED_MOTION } from '../../lib/perf.ts';
import { useTokens } from '../../lib/tokens.ts';

const RING_SEGMENTS = 220;

/** Ring geometry with a per-vertex arc position (0..1), so one mesh can be revealed progressively. */
function ringGeometry(tube: number, radial: number) {
  const g = new THREE.TorusGeometry(1.6, tube, radial, RING_SEGMENTS, Math.PI * 2);
  const n = g.attributes.position.count;
  const arc = new Float32Array(n);
  // TorusGeometry lays vertices out ring by ring: index = j * (tubular + 1) + i, u = i / tubular.
  for (let v = 0; v < n; v++) arc[v] = (v % (RING_SEGMENTS + 1)) / RING_SEGMENTS;
  g.setAttribute('arcT', new THREE.BufferAttribute(arc, 1));
  return g;
}

const RING_VERT = /* glsl */ `
  attribute float arcT;
  varying float vT;
  void main() {
    vT = arcT;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const RING_FRAG = /* glsl */ `
  uniform float uProgress;
  uniform float uOpacity;
  uniform vec3 uA;
  uniform vec3 uB;
  uniform vec3 uC;
  varying float vT;
  void main() {
    if (vT > uProgress) discard;
    float k = vT / max(uProgress, 0.0001);
    vec3 col = k < 0.5 ? mix(uA, uB, k * 2.0) : mix(uB, uC, (k - 0.5) * 2.0);
    gl_FragColor = vec4(col, uOpacity);
    #include <colorspace_fragment>
  }`;

/**
 * Progress arc whose colour sweeps glow-a → glow-b → accent along the filled length.
 * One geometry + a fragment discard: the fill animation is a single uniform update per frame
 * (it used to pre-build 202 torus geometries, a ~650 ms main-thread stall).
 */
function ProgressRing({ value, colors }: { value: number; colors: [string, string, string] }) {
  const progress = useRef(0);
  const [core, halo] = useMemo(() => [ringGeometry(0.075, 24), ringGeometry(0.22, 12)], []);
  const mats = useMemo(() => {
    const make = (opacity: number, additive: boolean) =>
      new THREE.ShaderMaterial({
        vertexShader: RING_VERT,
        fragmentShader: RING_FRAG,
        transparent: opacity < 1,
        depthWrite: !additive,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        uniforms: {
          uProgress: { value: 0 },
          uOpacity: { value: opacity },
          uA: { value: new THREE.Color(colors[0]) },
          uB: { value: new THREE.Color(colors[1]) },
          uC: { value: new THREE.Color(colors[2]) },
        },
      });
    return [make(1, false), make(0.18, true)];
  }, [colors]);
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats]);
  useEffect(() => () => [core, halo].forEach((g) => g.dispose()), [core, halo]);

  useFrame((_, dt) => {
    if (progress.current >= value) return;
    progress.current = Math.min(value, progress.current + dt * 45);
    for (const m of mats) m.uniforms.uProgress.value = progress.current / 100;
  });

  return (
    <group rotation={[0, 0, Math.PI / 2]} scale={[-1, 1, 1]}>
      <mesh geometry={core} material={mats[0]} />
      {/* Soft additive halo in place of post-processing bloom (keeps the canvas transparent). */}
      <mesh geometry={halo} material={mats[1]} />
    </group>
  );
}

function Core({ color, value }: { color: string; value: number }) {
  const ref = useRef<THREE.Group>(null);
  const pts = useMemo(() => {
    const n = 420;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = 1.05 + Math.random() * 0.25;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      arr.set([r * Math.sin(ph) * Math.cos(th), r * Math.sin(ph) * Math.sin(th), r * Math.cos(ph)], i * 3);
    }
    return arr;
  }, []);
  useFrame((s, dt) => {
    const g = ref.current;
    if (!g) return;
    g.rotation.y += dt * 0.25;
    g.rotation.x += dt * 0.07;
    const pulse = 1 + Math.sin(s.clock.elapsedTime * 1.6) * 0.03 * (value / 100);
    g.scale.setScalar(pulse);
  });
  return (
    <group ref={ref}>
      <mesh>
        <icosahedronGeometry args={[0.72, 1]} />
        <meshBasicMaterial color={color} wireframe transparent opacity={0.35} toneMapped={false} />
      </mesh>
      <mesh>
        <icosahedronGeometry args={[0.42, 0]} />
        <meshBasicMaterial color={color} transparent opacity={0.9} toneMapped={false} />
      </mesh>
      <points>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[pts, 3]} />
        </bufferGeometry>
        <pointsMaterial size={0.018} color={color} transparent opacity={0.8} toneMapped={false} />
      </points>
    </group>
  );
}

function Ticks({ color }: { color: string }) {
  const geo = useMemo(() => {
    const segs: number[] = [];
    for (let i = 0; i < 100; i++) {
      const a = Math.PI / 2 - (i / 100) * Math.PI * 2;
      const r0 = i % 10 === 0 ? 1.84 : 1.88;
      const r1 = 1.95;
      segs.push(Math.cos(a) * r0, Math.sin(a) * r0, 0, Math.cos(a) * r1, Math.sin(a) * r1, 0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
    return g;
  }, []);
  return (
    <lineSegments geometry={geo}>
      <lineBasicMaterial color={color} transparent opacity={0.45} />
    </lineSegments>
  );
}

export default function AgiOrb({ value, active = true }: { value: number; active?: boolean }) {
  const t = useTokens();
  const colors = useMemo(() => [t.glowA, t.glowB, t.accent] as [string, string, string], [t.glowA, t.glowB, t.accent]);
  return (
    <Canvas camera={{ position: [0, 0, 5.2], fov: 45 }} dpr={DPR} frameloop={active ? 'always' : 'never'} gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}>
      <Float speed={REDUCED_MOTION ? 0 : 1.4} rotationIntensity={0.35} floatIntensity={0.4}>
        <group rotation={[-0.18, 0.28, 0]}>
          <mesh rotation={[0, 0, 0]}>
            <torusGeometry args={[1.6, 0.03, 12, 200]} />
            <meshBasicMaterial color={t.text3} transparent opacity={0.25} />
          </mesh>
          <ProgressRing value={value} colors={colors} />
          <Ticks color={t.text3} />
          <Core color={t.accent} value={value} />
        </group>
      </Float>
    </Canvas>
  );
}
