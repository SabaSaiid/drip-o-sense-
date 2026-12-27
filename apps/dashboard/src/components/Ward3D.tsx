import type { BedSnapshot } from "@drip-sense/contracts";
import { STATE_META, formatEta, formatVolume, type StateMeta } from "@drip-sense/ui";
import { ContactShadows, Environment, Html, Lightformer, OrbitControls, useGLTF } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { MeshPhysicalMaterial, type Group, type Mesh, type Object3D } from "three";

// Modelled in Blender (blender/ward.py). No Draco or Meshopt, so nothing is fetched from the internet.
const MODEL = `${import.meta.env.BASE_URL}models/ward.glb`;
const FLOOR = { width: 38, depth: 25 };
const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Liquid colour, floor mat colour and label classes for each tone. */
const TONE: Record<StateMeta["tone"], { liquid: string; mat: string; chip: string }> = {
  critical: { liquid: "#ff3d4f", mat: "#ff6b6b", chip: "border-[var(--ds-crit-border)] bg-[var(--ds-crit-soft)] text-[var(--ds-crit)]" },
  warning: { liquid: "#ffa91f", mat: "#ffc53d", chip: "border-[var(--ds-warn-border)] bg-[var(--ds-warn-soft)] text-[var(--ds-warn)]" },
  disturbed: { liquid: "#8e7bff", mat: "#b9a5ff", chip: "border-[var(--ds-disturbed)] bg-[var(--ds-disturbed-soft)] text-[var(--ds-disturbed)]" },
  offline: { liquid: "#94a3b8", mat: "#b6c2cf", chip: "border-dashed border-[var(--ds-offline)] bg-[var(--ds-offline-soft)] text-[var(--ds-offline)]" },
  ok: { liquid: "#19bdf2", mat: "#8fe3c0", chip: "border-[var(--ds-border-strong)] bg-[var(--ds-surface)] text-[var(--ds-ok)]" },
  idle: { liquid: "#19bdf2", mat: "#d5e0ea", chip: "border-[var(--ds-border-strong)] bg-[var(--ds-surface)] text-[var(--ds-text-muted)]" },
};

function usePiece(name: string): Object3D {
  const { scene } = useGLTF(MODEL, false, false);
  return useMemo(() => {
    const piece = scene.getObjectByName(name)!.clone(true);
    piece.traverse((o) => {
      o.castShadow = o.receiveShadow = name !== "glass";
      if (name === "glass" && "material" in o) {
        (o as Mesh).material = new MeshPhysicalMaterial({
          color: "#eaf7ff", roughness: 0.06, clearcoat: 1, transparent: true, opacity: 0.32, depthWrite: false,
        });
        o.renderOrder = 2;
      }
    });
    return piece;
  }, [scene, name]);
}

function Fluid({ fill, color }: { fill: number; color: string }) {
  const piece = usePiece("fluid");
  const material = useMemo(() => new MeshPhysicalMaterial({ roughness: 0.1, clearcoat: 1, transparent: true, opacity: 0.88 }), []);
  useEffect(() => {
    piece.traverse((o) => {
      if ("material" in o) (o as Mesh).material = material;
    });
  }, [piece, material]);
  material.color.set(color);
  piece.scale.y = Math.max(0.02, fill);
  piece.visible = fill > 0.005;
  return <primitive object={piece} />;
}

function Station({ bed, selected, onSelect }: { bed: BedSnapshot; selected: boolean; onSelect: () => void }) {
  const [hovered, setHovered] = useState(false);
  const mat = useRef<Mesh>(null);
  const meta = STATE_META[bed.state];
  const tone = TONE[meta.tone];
  const cot = usePiece("bed");
  const patient = usePiece("patient");
  const stand = usePiece("stand");
  const glass = usePiece("glass");
  const marks = usePiece("marks");
  const x = ((bed.layoutX - 48) / 100) * FLOOR.width;
  const z = ((bed.layoutY - 44) / 100) * FLOOR.depth;
  const fill = bed.nominalMl ? Math.min(1, (bed.volumeMl ?? 0) / bed.nominalMl) : 0;

  useFrame(({ clock }) => {
    if (!mat.current || still) return;
    const beat = meta.tone === "critical" ? 1 + 0.035 * Math.sin(clock.elapsedTime * 4) : 1;
    mat.current.scale.set(beat, 1, beat);
  });
  useEffect(() => {
    if (!hovered) return;
    document.body.style.cursor = "pointer";
    return () => {
      document.body.style.cursor = "";
    };
  }, [hovered]);

  return (
    <group position={[x, 0, z]}>
      <group
        onClick={(e) => {
          e.stopPropagation();
          if (e.delta < 6) onSelect(); // not at the end of a camera drag
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <mesh ref={mat} position={[0.35, 0.05, 0]} receiveShadow>
          <cylinderGeometry args={[3.15, 3.25, 0.1, 64]} />
          <meshStandardMaterial color={selected || hovered ? "#38bdf8" : tone.mat} roughness={0.5} />
        </mesh>
        {/* Heads to the wall, feet to the corridor. */}
        <group position={[-0.55, 0.1, 0]} rotation={[0, bed.layoutY < 50 ? -Math.PI / 2 : Math.PI / 2, 0]} scale={0.88}>
          <primitive object={cot} />
          {bed.infusion && <primitive object={patient} />}
        </group>
        <group position={[1.95, 0.1, 0]} scale={0.88}>
          <primitive object={stand} />
          {bed.infusion && <primitive object={glass} />}
          {bed.infusion && <primitive object={marks} />}
          {bed.infusion && <Fluid fill={fill} color={tone.liquid} />}
        </group>
      </group>
      <Html position={[0.35, 0.3, 3.1]} center zIndexRange={[20, 0]}>
        <button
          type="button"
          onClick={onSelect}
          aria-label={`${bed.label}, ${meta.label}, ${formatVolume(bed.volumeMl)}`}
          className={`whitespace-nowrap rounded-lg border-2 px-1 py-0.5 text-center text-[9px] font-semibold leading-tight shadow-md sm:px-2.5 sm:py-1 sm:text-xs ${tone.chip}`}
        >
          <span className="block font-bold">
            {bed.label} <span className="hidden sm:inline">{meta.shortLabel}</span>
          </span>
          <span className="hidden font-mono text-[11px] ds-tabular sm:block">
            {bed.infusion ? `${formatVolume(bed.volumeMl)}, ${formatEta(bed.minutesLeft)}` : "No bag"}
          </span>
        </button>
      </Html>
    </group>
  );
}

function Desk() {
  const desk = usePiece("desk");
  const nurse = usePiece("nurse");
  const ref = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (ref.current && !still) ref.current.rotation.z = 0.025 * Math.sin(clock.elapsedTime * 1.8);
  });
  return (
    <group position={[FLOOR.width / 2 + 2.4, 0, 0]} rotation={[0, -0.75, 0]}>
      <primitive object={desk} />
      <group ref={ref} position={[-0.9, 0, -1.5]}>
        <primitive object={nurse} />
      </group>
    </group>
  );
}

/** Pull the camera back until the whole ward fits the window. */
function Fit() {
  const { camera, size } = useThree();
  useEffect(() => {
    const distance = Math.max(39, 76 / (size.width / size.height));
    camera.position.set(0, distance * 0.66, distance * 0.75);
  }, [camera, size.width, size.height]);
  return null;
}

export interface Ward3DProps {
  beds: BedSnapshot[];
  selectedId: number | null;
  nightMode: boolean;
  onSelect: (bedId: number) => void;
}

export default function Ward3D({ beds, selectedId, nightMode, onSelect }: Ward3DProps) {
  const wall = nightMode ? "#16263c" : "#bfeaff";
  return (
    <div className="ds-card relative h-[22rem] sm:h-[max(26rem,calc(100dvh-15rem))] overflow-hidden">
      <Canvas shadows dpr={[1, 2]} camera={{ fov: 32, near: 1, far: 400, position: [0, 26, 30] }}>
        <color attach="background" args={[wall]} />
        <ambientLight intensity={nightMode ? 0.25 : 1.1} />
        <directionalLight
          position={[-14, 26, 14]}
          intensity={nightMode ? 0.7 : 2}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-28}
          shadow-camera-right={28}
          shadow-camera-top={22}
          shadow-camera-bottom={-22}
          shadow-camera-far={80}
          shadow-bias={-0.0005}
          shadow-normalBias={0.05}
        />
        <Environment resolution={128} frames={1} environmentIntensity={nightMode ? 0.3 : 0.7}>
          <color attach="background" args={["#8fa6b8"]} />
          <Lightformer form="rect" intensity={4} position={[-5, 5, 4]} scale={[4, 6, 1]} />
          <Lightformer form="rect" intensity={3} position={[0, 7, 0]} scale={[8, 5, 1]} />
        </Environment>
        <Fit />
        <Suspense fallback={null}>
          <mesh position={[1.5, -0.25, 0]} receiveShadow>
            <boxGeometry args={[FLOOR.width + 11, 0.5, FLOOR.depth + 1]} />
            <meshStandardMaterial color={nightMode ? "#22395a" : "#f6fbff"} roughness={0.55} />
          </mesh>
          <mesh position={[1.5, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[FLOOR.width + 11, 3.6]} />
            <meshStandardMaterial color={nightMode ? "#2d4a73" : "#ffe08a"} roughness={0.6} />
          </mesh>
          {beds.map((bed) => (
            <Station key={bed.id} bed={bed} selected={bed.id === selectedId} onSelect={() => onSelect(bed.id)} />
          ))}
          <Desk />
        </Suspense>
        <ContactShadows position={[0, -0.6, 0]} scale={70} far={6} blur={2.5} opacity={0.35} frames={1} />
        <OrbitControls target={[1, 0.5, 0]} minDistance={14} maxDistance={110} maxPolarAngle={1.35} enablePan={false} />
      </Canvas>
      <p className="pointer-events-none absolute left-3 top-3 rounded-lg bg-[var(--ds-surface)] px-2.5 py-1.5 text-[11px] text-[var(--ds-text-muted)]">
        Drag to look around. Pick a bed to open it.
      </p>
    </div>
  );
}
