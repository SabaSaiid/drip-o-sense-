// The Blender model, with the live reading drawn on the device screen. Units are mm.
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import { useEffect, useMemo } from 'react';
import { CanvasTexture, SRGBColorSpace } from 'three';
import Model from '../Model.tsx';


function Screen({ ml, minutes, spread }: { ml: number; minutes: number; spread: number }) {
  const { canvas, map } = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 280, canvas.height = 180;
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    return { canvas, map };
  }, []);
  useEffect(() => {
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#0d1a26', ctx.fillRect(0, 0, 280, 180);
    ctx.fillStyle = '#7fe3ee', ctx.textAlign = 'center';
    ctx.font = '600 64px system-ui, sans-serif', ctx.fillText(`${Math.round(ml)} mL`, 140, 82);
    ctx.font = '400 40px system-ui, sans-serif', ctx.fillText(`${minutes} min`, 140, 142);
    map.needsUpdate = true;
  }, [canvas, map, ml, minutes]);
  return (
    <mesh position={[0, 91, 34.6 + 120 * spread]}>
      <planeGeometry args={[28, 18]} />
      <meshBasicMaterial map={map} toneMapped={false} />
    </mesh>
  );
}

// Moves in on the device as it comes apart. There are no drag controls, so touch scrolling is never trapped.
function Rig({ spread }: { spread: number }) {
  const { camera, size } = useThree();
  useFrame(() => {
    const narrow = Math.max(1, 0.72 / (size.width / size.height));
    const distance = (1180 - 420 * spread) * narrow;
    const y = -100 + 160 * spread;
    camera.position.set(distance * 0.27, y + distance * 0.12, distance * 0.95);
    camera.lookAt(-30 + 30 * spread, y, 17);
  });
  return null;
}

export default function Hero3D({ ml, fill, minutes, alarm, spread, turn }: { ml: number; fill: number; minutes: number; alarm: boolean; spread: number; turn: number }) {
  return (
    <Canvas camera={{ position: [330, 50, 1180], fov: 32, near: 10, far: 4000 }} dpr={[1, 2]}
      aria-label="3D model of the monitor with an IV bag hanging below it">
      <ambientLight intensity={0.35} />
      <directionalLight position={[-300, 500, 600]} intensity={1.3} />
      {/* A studio built from light panels, so gloss and metal have something to reflect. Nothing is downloaded. */}
      <Environment resolution={256} frames={1} environmentIntensity={0.5}>
        <color attach="background" args={['#9fb4c4']} />
        <Lightformer form="rect" intensity={5} position={[-5, 4, 4]} scale={[4, 7, 1]} />
        <Lightformer form="rect" intensity={3} position={[5, 1, 4]} scale={[2, 7, 1]} color="#fff1dc" />
        <Lightformer form="rect" intensity={4} position={[0, 7, 0]} scale={[8, 5, 1]} />
        <Lightformer form="ring" intensity={2} position={[2, 2, -6]} scale={5} color="#c9f3ff" />
      </Environment>
      {/* Turns as it opens, so the layers do not hide behind each other. */}
      <group rotation={[0, -turn, 0]}>
        <Model vivid spread={spread} fill={fill} alarm={alarm} />
        <Screen ml={ml} minutes={minutes} spread={spread} />
      </group>
      <Rig spread={spread} />
    </Canvas>
  );
}
