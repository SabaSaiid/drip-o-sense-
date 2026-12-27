import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CanvasTexture, SRGBColorSpace, type Mesh } from 'three';
import { toneOf, type Bed } from './urgency.ts';

const COLORS = { alarm: '#b3261e', offline: '#9a6200', normal: '#0f7c8c' };

function useReducedMotion() {
  const [still, setStill] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setStill(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return still;
}

// Drawn on a canvas so no font has to be fetched: the ward has no internet.
function Label({ text }: { text: string }) {
  const map = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256, canvas.height = 96;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(), ctx.roundRect(4, 4, 248, 88, 16), ctx.fill();
    ctx.fillStyle = '#16212b';
    ctx.font = '600 56px system-ui, sans-serif';
    ctx.textAlign = 'center', ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 52, 224);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  }, [text]);
  useEffect(() => () => map.dispose(), [map]);
  return <sprite position={[-0.2, 2.8, 0]} scale={[0.8, 0.3, 1]}><spriteMaterial map={map} depthTest={false} /></sprite>;
}

function Drop({ rate }: { rate: number }) {
  const ref = useRef<Mesh>(null);
  // Drop speed on screen follows the flow rate, so a blocked line visibly stops.
  useFrame(({ clock }) => {
    if (ref.current) ref.current.position.y = 1.55 - ((clock.elapsedTime * rate) / 90 % 1) * 0.9;
  });
  return <mesh ref={ref}><sphereGeometry args={[0.035, 8, 8]} /><meshStandardMaterial color={COLORS.normal} /></mesh>;
}

function Station({ bed, selected, onSelect, position, still }: { bed: Bed; selected: boolean; onSelect: () => void; position: [number, number, number]; still: boolean }) {
  const tone = toneOf(bed);
  const color = COLORS[tone];
  const fill = bed.live && bed.nominalMl ? Math.max(0.02, Math.min(1, bed.live.volumeMl / bed.nominalMl)) : 0;
  return (
    <group position={position} onClick={(e) => (e.stopPropagation(), onSelect())}>
      <mesh position={[0.55, 0.3, 0.2]} castShadow><boxGeometry args={[0.8, 0.18, 1.7]} /><meshStandardMaterial color="#e3e8eb" /></mesh>
      <mesh position={[0.55, 0.44, -0.45]}><boxGeometry args={[0.62, 0.1, 0.3]} /><meshStandardMaterial color="#ffffff" /></mesh>
      <mesh position={[-0.2, 1.2, 0]}><cylinderGeometry args={[0.025, 0.025, 2.4, 10]} /><meshStandardMaterial color="#9aa5ad" metalness={0.7} roughness={0.3} /></mesh>
      <mesh position={[-0.2, 2.4, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.02, 0.02, 0.35, 8]} /><meshStandardMaterial color="#9aa5ad" /></mesh>
      <mesh position={[-0.2, 2.27, 0]}><boxGeometry args={[0.18, 0.24, 0.09]} /><meshStandardMaterial color={bed.online ? '#2f4a63' : '#8a8f94'} /></mesh>
      <group position={[-0.2, 1.8, 0]}>
        <mesh><boxGeometry args={[0.36, 0.62, 0.14]} /><meshPhysicalMaterial color="#ffffff" transparent opacity={0.28} roughness={0.1} /></mesh>
        {fill > 0 && (
          <mesh position={[0, -0.3 + (fill * 0.6) / 2, 0]}>
            <boxGeometry args={[0.32, fill * 0.6, 0.1]} /><meshStandardMaterial color={color} />
          </mesh>
        )}
      </group>
      <mesh position={[-0.2, 0.95, 0]}><cylinderGeometry args={[0.008, 0.008, 1.1, 6]} /><meshStandardMaterial color="#c3ced4" /></mesh>
      {!still && bed.online && !!bed.live?.rateMlH && <group position={[-0.2, 0, 0]}><Drop rate={bed.live.rateMlH} /></group>}
      <mesh position={[0.2, 0.01, 0.2]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.05, 1.13, 48]} />
        <meshBasicMaterial color={tone === 'normal' ? (selected ? COLORS.normal : '#d9dfe3') : color} />
      </mesh>
      <Label text={bed.label} />
    </group>
  );
}

export default function Ward3D({ beds, selected, onSelect }: { beds: Bed[]; selected: number | null; onSelect: (id: number) => void }) {
  const still = useReducedMotion();
  const ordered = [...beds].sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  const cols = Math.min(5, Math.max(1, Math.ceil(ordered.length / 2)));
  return (
    <Canvas camera={{ position: [0, 9.5, 12.5], fov: 42 }} shadows="percentage" dpr={[1, 2]}>
      <color attach="background" args={['#f4f6f7']} />
      <ambientLight intensity={1.4} />
      <directionalLight position={[4, 8, 5]} intensity={1.6} castShadow />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[30, 20]} /><meshStandardMaterial color="#f4f6f7" /></mesh>
      {ordered.map((bed, i) => (
        <Station key={bed.id} bed={bed} selected={bed.id === selected} onSelect={() => onSelect(bed.id)} still={still}
          position={[((i % cols) - (cols - 1) / 2) * 2.4, 0, Math.floor(i / cols) * 3 - 1.5]} />
      ))}
      <OrbitControls target={[0, 1, 0]} maxPolarAngle={Math.PI / 2.1} minDistance={4} maxDistance={18} />
    </Canvas>
  );
}
