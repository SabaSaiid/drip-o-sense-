// The CAD parts, prepared in Blender (blender/web.py), pulled apart with a slider.
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Slider } from '@astryxdesign/core/Slider';
import { Suspense, useState } from 'react';
import Model from './Model.tsx';

export default function Device3D() {
  const [spread, setSpread] = useState(0.5);
  return (
    <div className="stage">
      <Canvas camera={{ position: [260, 140, 300], fov: 35, far: 3000 }} dpr={[1, 2]}>
        <ambientLight intensity={1.3} />
        <directionalLight position={[200, 300, 200]} intensity={2} />
        <Suspense fallback={null}>
          <group position={[0, -70, 0]}><Model spread={spread} bag={false} /></group>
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
