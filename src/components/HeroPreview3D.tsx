import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { createHeroModel } from '../diorama/characterModels';
import { HeroId } from '../game/characters';

interface HeroPreview3DProps {
  heroId: HeroId;
}

export function HeroPreview3D({ heroId }: HeroPreview3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<ReturnType<typeof createHeroModel> | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(container.clientWidth || 220, container.clientHeight || 200);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      34,
      (container.clientWidth || 220) / Math.max(1, container.clientHeight || 200),
      0.1,
      40
    );
    camera.position.set(0, 1.8, 4.9);
    camera.lookAt(0, 1.15, 0);

    const hemi = new THREE.HemisphereLight('#a5d8ff', '#2a2234', 1.25);
    scene.add(hemi);
    const key = new THREE.DirectionalLight('#f0f9ff', 1.75);
    key.position.set(3.5, 5.5, 4.5);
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
          rig.group.rotation.y = Math.sin(elapsed * 0.55) * 0.65 + elapsed * 0.32;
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
    nextRig.group.scale.setScalar(1.06);
    scene.add(nextRig.group);
    rigRef.current = nextRig;
  }, [heroId]);

  return (
    <div
      ref={containerRef}
      className="h-44 w-full overflow-hidden rounded-xl border border-cyan-400/20 bg-[radial-gradient(circle_at_50%_38%,#152b54_0%,#060d1e_78%)]"
      aria-label="3D Hero Preview"
    />
  );
}
