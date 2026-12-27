// The real CAD parts (hardware/cad/model.py), pulled apart with a slider.
import { Canvas, useLoader } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Slider } from '@astryxdesign/core/Slider';
import { Suspense, useState } from 'react';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';

// name, colour, offset (mm) when fully exploded
const PARTS: [string, string, [number, number, number]][] = [
  ['body', '#d9dee6', [0, 0, -50]], ['lid', '#3373bf', [0, 0, 90]], ['spine', '#8d9299', [-55, 0, 0]],
  ['pole_hook', '#aab0b6', [0, 45, 0]], ['bag_hook', '#aab0b6', [0, -45, 0]], ['bag_link', '#8d9299', [0, -25, 0]],
  ['load_cell', '#c0c2c7', [0, -12, 30]], ['pcb', '#0d6633', [0, 0, 30]], ['esp32', '#3a3a40', [0, 0, 50]],
  ['hx711', '#3a3a40', [0, 0, 50]], ['battery', '#1a4099', [30, 0, 45]], ['oled', '#2a2a30', [0, 0, 65]],
  ['screen', '#0d1a26', [0, 0, 115]], ['buzzer', '#2a2a30', [0, 25, 105]], ['led_ok', '#1fbf45', [0, 0, 120]],
  ['led_alarm', '#e0241c', [0, 0, 120]],
];

function Part({ name, color, offset, spread }: { name: string; color: string; offset: [number, number, number]; spread: number }) {
  const geometry = useLoader(STLLoader, `${import.meta.env.BASE_URL}models/${name}.stl`);
  return (
    <mesh geometry={geometry} position={offset.map((v) => v * spread) as [number, number, number]}>
      <meshStandardMaterial color={color} metalness={0.25} roughness={0.55} />
    </mesh>
  );
}

export default function Device3D() {
  const [spread, setSpread] = useState(0.5);
  return (
    <div className="stage">
      <Canvas camera={{ position: [260, 140, 300], fov: 35, far: 3000 }} dpr={[1, 2]}>
        <ambientLight intensity={1.3} />
        <directionalLight position={[200, 300, 200]} intensity={2} />
        <Suspense fallback={null}>
          <group position={[0, -70, 0]}>{PARTS.map(([name, color, offset]) => <Part key={name} name={name} color={color} offset={offset} spread={spread} />)}</group>
        </Suspense>
        <OrbitControls />
      </Canvas>
      <div className="viewer-controls">
        <Slider label="Pull apart" value={spread} min={0} max={1} step={0.01} onChange={setSpread} valueDisplay="none" />
        <p className="soft">Concept CAD. Nothing has been built yet.</p>
      </div>
    </div>
  );
}
