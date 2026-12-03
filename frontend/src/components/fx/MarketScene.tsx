"use client";

import { useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import type { StoreCategory } from "@/lib/data";

const GAP = 9;
const AWNING = ["#F7B500", "#C2274B", "#1D8A9E", "#3D3FA8", "#E4572E", "#2E8B57"];

function Goods({ kind, color }: { kind: number; color: string }) {
  const items = useMemo(() => Array.from({ length: 5 }, (_, i) => i), []);
  return (
    <group position={[0, 1.02, 0.15]}>
      {items.map((i) => {
        const x = (i - 2) * 0.62;
        if (kind === 0) return <RoundedBox key={i} args={[0.34, 0.62, 0.05]} radius={0.04} position={[x, 0.31, 0]} rotation={[-0.25, 0, 0]}><meshStandardMaterial color={i % 2 ? "#0B1F26" : color} metalness={0.4} roughness={0.3} /></RoundedBox>;
        if (kind === 1) return <mesh key={i} position={[x, 0.22, 0]}><cylinderGeometry args={[0.2, 0.24, 0.44, 24]} /><meshStandardMaterial color={i % 2 ? "#DCE6E4" : color} roughness={0.35} /></mesh>;
        if (kind === 2) return <RoundedBox key={i} args={[0.4, 0.8, 0.08]} radius={0.06} position={[x, 0.4, 0]}><meshStandardMaterial color={["#F7B500", "#C2274B", "#F2F6F5", "#3D3FA8", "#1D8A9E"][i]} roughness={0.8} /></RoundedBox>;
        return <mesh key={i} position={[x, 0.24, 0]}><sphereGeometry args={[0.24, 20, 16]} /><meshStandardMaterial color={["#E4572E", "#F7B500", "#2E8B57", "#C2274B", "#F7B500"][i]} roughness={0.6} /></mesh>;
      })}
    </group>
  );
}

function Stall({ x, i, slug }: { x: number; i: number; slug: string }) {
  const color = AWNING[i % AWNING.length];
  const kind = /phone|tablet/.test(slug) ? 0 : /electronic/.test(slug) ? 1 : /fashion/.test(slug) ? 2 : /grocer/.test(slug) ? 3 : i % 4;
  return (
    <group position={[x, 0, 0]}>
      <RoundedBox args={[4.2, 1, 1.5]} radius={0.06} position={[0, 0.5, 0]}><meshStandardMaterial color="#E9DFC9" roughness={0.9} /></RoundedBox>
      {[-2, 2].map((px) => (
        <mesh key={px} position={[px, 1.6, -0.55]}><boxGeometry args={[0.1, 3.2, 0.1]} /><meshStandardMaterial color="#5B4636" /></mesh>
      ))}
      <mesh position={[0, 3.2, 0]} rotation={[0.28, 0, 0]}><boxGeometry args={[4.6, 0.08, 2.4]} /><meshStandardMaterial color={color} roughness={0.7} /></mesh>
      <mesh position={[0, 2.05, -0.65]}><boxGeometry args={[4, 2.1, 0.06]} /><meshStandardMaterial color="#0B3A46" /></mesh>
      <Goods kind={kind} color={color} />
    </group>
  );
}

function Skyline({ width }: { width: number }) {
  const blocks = useMemo(() => {
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    return Array.from({ length: 26 }, (_, i) => ({ x: -10 + i * (width / 26), h: 3 + rnd() * 9, w: 1.6 + rnd() * 1.8 }));
  }, [width]);
  return (
    <group position={[0, 0, -16]}>
      {blocks.map((b, i) => (
        <mesh key={i} position={[b.x, b.h / 2, 0]}><boxGeometry args={[b.w, b.h, 1.5]} /><meshStandardMaterial color={i % 3 ? "#0D4552" : "#115B6D"} /></mesh>
      ))}
    </group>
  );
}

function Rig({ progress, count }: { progress: React.MutableRefObject<number>; count: number }) {
  const look = useRef(new THREE.Vector3());
  useFrame(({ camera }, dt) => {
    const t = progress.current * (count - 1);
    const tx = t * GAP;
    const tz = 7.6 - 2.6 * Math.cos(t * Math.PI * 2);
    camera.position.x = THREE.MathUtils.damp(camera.position.x, tx, 4, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, tz, 4, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, 2.1, 4, dt);
    look.current.set(camera.position.x, 1.5, 0);
    camera.lookAt(look.current);
  });
  return null;
}


export default function MarketScene({
  categories, n, progress, visible,
}: {
  categories: StoreCategory[]; n: number; progress: React.MutableRefObject<number>; visible: boolean;
}) {
  return (
    <Canvas
      dpr={[1, 1.5]}
      frameloop={visible ? "always" : "never"}
      camera={{ position: [0, 2.1, 9], fov: 48 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
    >
      <color attach="background" args={["#072630"]} />
      <fog attach="fog" args={["#072630", 14, 34]} />
      <hemisphereLight args={["#bfe9ef", "#072630", 1.0]} />
      <directionalLight position={[6, 9, 8]} intensity={2.2} color="#fff1c2" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[((n - 1) * GAP) / 2, 0, 2]}>
        <planeGeometry args={[n * GAP + 40, 40]} />
        <meshStandardMaterial color="#0B3A46" roughness={1} />
      </mesh>
      <Skyline width={n * GAP + 24} />
      {categories.slice(0, n).map((c, i) => <Stall key={c.id} x={i * GAP} i={i} slug={c.slug} />)}
      <Rig progress={progress} count={n} />
    </Canvas>
  );
}
