// The device, bag and pole modelled in Blender (blender/web.py). Scaled so scene units are mm.
import { useGLTF } from '@react-three/drei';
import { useLayoutEffect } from 'react';
import { MeshPhysicalMaterial, type Mesh, type MeshStandardMaterial } from 'three';

const URL = `${import.meta.env.BASE_URL}models/drip_sense.glb`;

// Glossy studio materials for the website: colour, roughness, metalness, clearcoat, opacity.
const steel = ['#cfd8e0', 0.18, 1, 0.4, 1] as const;
const plastic = ['#e6f6ff', 0.06, 0, 1, 0.3] as const;
const VIVID: Record<string, readonly [string, number, number, number, number]> = {
  body: ['#ffffff', 0.32, 0, 0.7, 1], lid: ['#1e7bff', 0.28, 0, 0.9, 1], spine: steel, pole_hook: steel, bag_hook: steel, bag_link: steel,
  pole: steel, pole_arm: steel, load_cell: ['#ffc53d', 0.25, 0.3, 0.6, 1], pcb: ['#16a06a', 0.35, 0, 0.5, 1], esp32: ['#5b6b7c', 0.3, 0.6, 0.3, 1],
  hx711: ['#8e7bff', 0.35, 0, 0.4, 1], battery: ['#ff7a59', 0.28, 0, 0.8, 1], oled: ['#10243b', 0.3, 0, 0.5, 1], buzzer: ['#10243b', 0.3, 0, 0.5, 1],
  bag: plastic, bag_eye: plastic, bag_port: plastic, bag_chamber: plastic, tubing: ['#e6f6ff', 0.1, 0, 1, 0.55], fluid: ['#0aa5ee', 0.08, 0, 1, 0.92],
};

type Props = { spread?: number; fill?: number; alarm?: boolean; bag?: boolean; vivid?: boolean };

export default function Model({ spread = 0, fill = 1, alarm = false, bag = true, vivid = false }: Props) {
  const { scene } = useGLTF(URL, false, false); // no Draco or Meshopt: nothing is fetched from a CDN

  useLayoutEffect(() => {
    if (!vivid) return;
    scene.traverse((object) => {
      const look = VIVID[object.name];
      if (!look) return;
      const [color, roughness, metalness, clearcoat, opacity] = look;
      (object as Mesh).material = new MeshPhysicalMaterial({
        color, roughness, metalness, clearcoat, clearcoatRoughness: 0.12, opacity, transparent: opacity < 1, depthWrite: opacity === 1,
      });
      object.renderOrder = object.name === 'fluid' ? 1 : opacity < 1 ? 2 : 0;
    });
  }, [scene, vivid]);

  useLayoutEffect(() => {
    scene.traverse((object) => {
      const { spread: offset, pole, bag: isBag } = object.userData;
      if (isBag || pole) object.visible = bag && spread < (pole ? 0.02 : 0.45);
      if (offset) {
        // The liquid's origin is at its own base, so move it relative to where Blender put it.
        object.userData.home ??= object.position.clone();
        object.position.copy(object.userData.home);
        object.position.x += offset[0] * spread;
        object.position.y += offset[1] * spread;
        object.position.z += offset[2] * spread;
      }
    });
    const liquid = scene.getObjectByName('fluid') as Mesh;
    liquid.scale.y = Math.max(0.001, fill);
    liquid.visible = bag && spread < 0.45 && fill > 0.005;
    (liquid.material as MeshStandardMaterial).color.set(alarm ? '#ff3d4f' : vivid ? '#0aa5ee' : '#0f7c8c');
    const led = scene.getObjectByName('led_alarm') as Mesh;
    const light = led.material as MeshStandardMaterial;
    light.emissive.set(alarm ? '#ff2a1f' : '#000000');
    light.emissiveIntensity = 1.5;
  }, [scene, spread, fill, alarm, bag, vivid]);

  return <primitive object={scene} scale={100} />;
}
