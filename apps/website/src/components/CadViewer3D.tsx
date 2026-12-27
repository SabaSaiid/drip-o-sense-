"use client";

import { Layers, RotateCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";

interface PartSpec {
  id: string;
  label: string;
  url: string;
  color: number;
  explodeVec: [number, number, number];
}

const PARTS: PartSpec[] = [
  { id: "pole_hook", label: "Pole Hook", url: "/cad/print/pole_hook.stl", color: 0x64748b, explodeVec: [0, 38, 0] },
  { id: "body", label: "Case Body", url: "/cad/print/body.stl", color: 0x0b6e99, explodeVec: [0, 0, -24] },
  { id: "lid", label: "Front Lid", url: "/cad/print/lid.stl", color: 0x38bdf8, explodeVec: [0, 0, 32] },
  { id: "bag_hook", label: "Bag Hook", url: "/cad/print/bag_hook.stl", color: 0x0f766e, explodeVec: [0, -38, 0] },
];

export function CadViewer3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const meshesRef = useRef<Array<{ part: PartSpec; mesh: THREE.Mesh; basePos: THREE.Vector3 }>>([]);
  const [explode, setExplode] = useState(0.25);
  const [autoRotate, setAutoRotate] = useState(true);
  const [visible, setVisible] = useState<Record<string, boolean>>({
    pole_hook: true,
    body: true,
    lid: true,
    bag_hook: true,
  });
  const [status, setStatus] = useState<"loading" | "ready" | "fallback">("loading");
  const autoRotateRef = useRef(true);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setStatus("fallback");
      return;
    }

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 420;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 2000);
    camera.position.set(160, 110, 210);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 1.4;

    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.3);
    keyLight.position.set(140, 200, 180);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.7);
    rimLight.position.set(-150, -80, -120);
    scene.add(rimLight);

    const group = new THREE.Group();
    scene.add(group);

    const loader = new STLLoader();
    meshesRef.current = [];
    let cancelled = false;

    Promise.all(
      PARTS.map(
        (part) =>
          new Promise<void>((resolve, reject) => {
            loader.load(
              part.url,
              (geom) => {
                if (cancelled) {
                  geom.dispose();
                  return resolve();
                }
                geom.computeVertexNormals();
                const mat = new THREE.MeshStandardMaterial({
                  color: part.color,
                  roughness: 0.42,
                  metalness: 0.22,
                });
                const mesh = new THREE.Mesh(geom, mat);
                group.add(mesh);
                meshesRef.current.push({ part, mesh, basePos: new THREE.Vector3(0, 0, 0) });
                resolve();
              },
              undefined,
              reject,
            );
          }),
      ),
    )
      .then(() => {
        if (cancelled) return;
        const box = new THREE.Box3().setFromObject(group);
        const center = box.getCenter(new THREE.Vector3());
        group.position.sub(center);
        const size = box.getSize(new THREE.Vector3()).length();
        const dist = Math.max(120, size * 1.15);
        camera.position.set(dist * 0.72, dist * 0.45, dist * 0.9);
        controls.target.set(0, 0, 0);
        controls.update();
        setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("fallback");
      });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    let raf = 0;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      controls.autoRotate = autoRotateRef.current;
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      for (const entry of meshesRef.current) {
        entry.mesh.geometry.dispose();
        if (Array.isArray(entry.mesh.material)) entry.mesh.material.forEach((m) => m.dispose());
        else entry.mesh.material.dispose();
      }
      meshesRef.current = [];
      controls.dispose();
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    for (const entry of meshesRef.current) {
      const [dx, dy, dz] = entry.part.explodeVec;
      entry.mesh.position.set(
        entry.basePos.x + dx * explode,
        entry.basePos.y + dy * explode,
        entry.basePos.z + dz * explode,
      );
      entry.mesh.visible = visible[entry.part.id] ?? true;
    }
  }, [explode, visible, status]);

  return (
    <div className="site-card overflow-hidden">
      <div className="relative h-[430px] w-full bg-gradient-to-br from-slate-900 via-slate-950 to-sky-950">
        {status === "fallback" ? (
          <img
            src="/assets/render-assembled.png"
            alt="Drip-Sense nominal 3D concept render"
            className="h-full w-full object-contain p-6"
          />
        ) : (
          <div ref={mountRef} className="h-full w-full" />
        )}

        {status === "loading" && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/75 text-sm text-slate-300">
            Loading CAD geometry (`hardware/cad/print/*.stl`)…
          </div>
        )}

        <div className="pointer-events-none absolute left-4 top-4 rounded-md bg-black/55 px-2.5 py-1 text-[11px] font-medium text-slate-200 backdrop-blur">
          Drag to orbit · Scroll to zoom · Real STL concept parts
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--ds-border)] bg-[var(--ds-surface)] px-5 py-4 text-xs">
        <label className="flex min-w-[220px] flex-1 items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Layers className="h-4 w-4 text-[var(--ds-accent)]" /> Explode
          </span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={explode}
            onChange={(e) => setExplode(Number(e.target.value))}
            className="flex-1 accent-[var(--ds-accent)]"
          />
          <span className="w-9 text-right font-mono ds-tabular">{Math.round(explode * 100)}%</span>
        </label>

        <div className="flex flex-wrap items-center gap-2">
          {PARTS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setVisible((prev) => ({ ...prev, [p.id]: !prev[p.id] }))}
              className={`rounded-md border px-2.5 py-1 font-medium transition-colors ${
                visible[p.id]
                  ? "border-[var(--ds-accent)]/40 bg-[var(--ds-accent-soft)] text-[var(--ds-accent)]"
                  : "border-[var(--ds-border)] text-[var(--ds-text-subtle)] line-through"
              }`}
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setAutoRotate((a) => !a)}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--ds-border)] px-2.5 py-1 font-medium hover:bg-[var(--ds-surface-muted)]"
          >
            <RotateCw className="h-3.5 w-3.5" /> {autoRotate ? "Pause" : "Spin"}
          </button>
        </div>
      </div>
    </div>
  );
}
