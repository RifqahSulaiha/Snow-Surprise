import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { FaceExpression, createHeroModel } from '../diorama/characterModels';
import { HeroId } from '../game/characters';

interface HeroPreview3DProps {
  heroId: HeroId;
}

const EXPRESSION_LABELS: Record<FaceExpression, string> = {
  neutral: 'Ready',
  happy: 'Happy',
  wink: 'Wink',
  surprised: 'Surprised',
  determined: 'Focused',
  laugh: 'Laugh',
  cool: 'Cool',
};

export function HeroPreview3D({ heroId }: HeroPreview3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<ReturnType<typeof createHeroModel> | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const userYawRef = useRef(0);
  const dragRef = useRef<{ x: number; y: number; startX: number; startY: number; dragging: boolean } | null>(null);
  const lastClickYawResetRef = useRef(0);
  const [expressionLabel, setExpressionLabel] = useState<string | null>(null);
  const badgeTimerRef = useRef<number | null>(null);

  const triggerHeroReaction = () => {
    const expr = rigRef.current?.triggerReaction?.();
    if (!expr) return;
    lastClickYawResetRef.current = performance.now();
    userYawRef.current = 0;
    setExpressionLabel(EXPRESSION_LABELS[expr]);
    if (badgeTimerRef.current !== null) window.clearTimeout(badgeTimerRef.current);
    badgeTimerRef.current = window.setTimeout(() => setExpressionLabel(null), 1350);
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(container.clientWidth || 220, container.clientHeight || 200);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      34,
      (container.clientWidth || 220) / Math.max(1, container.clientHeight || 200),
      0.1,
      40
    );
    camera.position.set(0, 1.66, 4.1);
    camera.lookAt(0, 1.24, 0);

    const hemi = new THREE.HemisphereLight('#a5d8ff', '#2a2234', 1.32);
    scene.add(hemi);
    const key = new THREE.DirectionalLight('#f8fcff', 1.85);
    key.position.set(3.2, 5.2, 4.8);
    scene.add(key);
    const rim = new THREE.DirectionalLight('#67e8f9', 0.95);
    rim.position.set(-4, 3, -3.5);
    scene.add(rim);

    // Compact frosted pedestal
    const pedGeo = new THREE.CylinderGeometry(1.05, 1.18, 0.22, 24);
    const pedMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.72 });
    const ped = new THREE.Mesh(pedGeo, pedMat);
    ped.position.y = -0.11;
    scene.add(ped);

    const snowGeo = new THREE.CylinderGeometry(1.02, 1.05, 0.08, 24);
    const snowMat = new THREE.MeshStandardMaterial({ color: '#e2f1ff', roughness: 0.55 });
    const snow = new THREE.Mesh(snowGeo, snowMat);
    snow.position.y = 0.03;
    scene.add(snow);

    const ringGeo = new THREE.TorusGeometry(0.98, 0.028, 8, 36).rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.07;
    scene.add(ring);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    const resize = () => {
      if (!container) return;
      const w = Math.max(120, container.clientWidth);
      const h = Math.max(120, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const animate = () => {
      if (disposed) return;
      if (!document.hidden) {
        const elapsed = clock.elapsedTime;
        const rig = rigRef.current;
        if (rig) {
          const recentlyClicked = performance.now() - lastClickYawResetRef.current < 1500;
          const targetYaw = recentlyClicked
            ? Math.sin(elapsed * 2.1) * 0.14
            : userYawRef.current + Math.sin(elapsed * 0.6) * 0.42;
          rig.group.rotation.y = THREE.MathUtils.lerp(rig.group.rotation.y, targetYaw, 0.1);
          rig.update(elapsed, 'idle', 1);
        }
        renderer.render(scene, camera);
      }
      frameId = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      if (badgeTimerRef.current !== null) window.clearTimeout(badgeTimerRef.current);
      ro.disconnect();
      if (rigRef.current) {
        rigRef.current.dispose();
        scene.remove(rigRef.current.group);
        rigRef.current = null;
      }
      pedGeo.dispose();
      pedMat.dispose();
      snowGeo.dispose();
      snowMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (rigRef.current) {
      scene.remove(rigRef.current.group);
      rigRef.current.dispose();
      rigRef.current = null;
    }
    const nextRig = createHeroModel(heroId);
    nextRig.group.position.set(0, 0.07, 0);
    nextRig.group.scale.setScalar(1.08);
    scene.add(nextRig.group);
    rigRef.current = nextRig;
    userYawRef.current = 0;
  }, [heroId]);

  return (
    <div
      ref={containerRef}
      role="button"
      tabIndex={0}
      onPointerDown={(e) => {
        dragRef.current = { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, dragging: true };
      }}
      onPointerMove={(e) => {
        const d = dragRef.current;
        if (!d?.dragging) return;
        const dx = e.clientX - d.x;
        d.x = e.clientX;
        d.y = e.clientY;
        userYawRef.current += dx * 0.014;
      }}
      onPointerUp={(e) => {
        const d = dragRef.current;
        dragRef.current = null;
        if (!d) return;
        if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 8) {
          triggerHeroReaction();
        }
      }}
      onPointerCancel={() => {
        dragRef.current = null;
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerHeroReaction();
        }
      }}
      className="relative h-44 w-full cursor-pointer overflow-hidden rounded-xl border border-cyan-400/20 bg-[radial-gradient(circle_at_50%_38%,#152b54_0%,#060d1e_78%)] select-none"
      aria-label="3D Hero Preview — click to animate and change expression"
    >
      <div className="pointer-events-none absolute bottom-1.5 right-2 rounded bg-[#050b18]/75 px-2 py-0.5 text-[10px] font-medium text-cyan-200/90">
        {expressionLabel ?? 'Click to react'}
      </div>
    </div>
  );
}
