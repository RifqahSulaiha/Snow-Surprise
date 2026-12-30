import * as THREE from 'three';
import { DioramaTextures } from './textures';

export interface ParticleRig {
  group: THREE.Group;
  update: (elapsed: number, delta: number) => void;
  setSnowVisible: (visible: boolean) => void;
  dispose: () => void;
}

export function createParticleRig(
  textures: DioramaTextures,
  options: { compact?: boolean } = {}
): ParticleRig {
  const compact = Boolean(options.compact);
  const group = new THREE.Group();

  // 1. Floating bioluminescent firefly motes / spores (cyan, lavender, soft pink, starlight white)
  const moteCount = compact ? 70 : 110;
  const motePositions = new Float32Array(moteCount * 3);
  const moteBase = new Float32Array(moteCount * 3);
  const moteColors = new Float32Array(moteCount * 3);
  const motePhases = new Float32Array(moteCount);

  const palette = [
    new THREE.Color('#66f6ff'),
    new THREE.Color('#b695ff'),
    new THREE.Color('#ffa6ef'),
    new THREE.Color('#e6f6ff'),
  ];

  for (let i = 0; i < moteCount; i++) {
    const r = Math.random() < 0.72 ? Math.random() * 5.6 : 5.6 + Math.random() * 5.2;
    const ang = Math.random() * Math.PI * 2;
    const bx = Math.cos(ang) * r;
    const bz = Math.sin(ang) * r;
    const by = 0.6 + Math.random() * 7.8;

    moteBase[i * 3] = bx;
    moteBase[i * 3 + 1] = by;
    moteBase[i * 3 + 2] = bz;
    motePositions[i * 3] = bx;
    motePositions[i * 3 + 1] = by;
    motePositions[i * 3 + 2] = bz;

    const c = palette[i % palette.length];
    moteColors[i * 3] = c.r;
    moteColors[i * 3 + 1] = c.g;
    moteColors[i * 3 + 2] = c.b;
    motePhases[i] = Math.random() * Math.PI * 2;
  }

  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  moteGeo.setAttribute('color', new THREE.BufferAttribute(moteColors, 3));

  const moteMat = new THREE.PointsMaterial({
    map: textures.glowSprite,
    size: 0.28,
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });

  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  group.add(motes);

  // 2. Crisp gentle drifting snowfall across the floating island
  const snowCount = compact ? 110 : 190;
  const snowPositions = new Float32Array(snowCount * 3);
  const snowSpeeds = new Float32Array(snowCount);
  const snowPhases = new Float32Array(snowCount);

  for (let i = 0; i < snowCount; i++) {
    snowPositions[i * 3] = (Math.random() - 0.5) * 14;
    snowPositions[i * 3 + 1] = -2.2 + Math.random() * 13;
    snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 14;
    snowSpeeds[i] = 0.45 + Math.random() * 0.65;
    snowPhases[i] = Math.random() * Math.PI * 2;
  }

  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));

  const snowMat = new THREE.PointsMaterial({
    map: textures.snowSprite,
    size: 0.14,
    color: new THREE.Color('#eef7ff'),
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    sizeAttenuation: true,
  });

  const snow = new THREE.Points(snowGeo, snowMat);
  snow.frustumCulled = false;
  group.add(snow);

  // 3. Soft distant night starfield scattered behind the aurora sky
  const starCount = compact ? 120 : 180;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const radius = 32 + Math.random() * 16;
    starPos[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = Math.abs(radius * Math.cos(phi)) - 4;
    starPos[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    map: textures.glowSprite,
    size: 0.24,
    color: new THREE.Color('#d6e8ff'),
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  group.add(stars);

  let frameParity = 0;
  let snowDtAcc = 0;

  return {
    group,
    update: (elapsed: number, delta: number) => {
      frameParity = (frameParity + 1) & 1;
      snowDtAcc += Math.min(delta, 0.1);
      if (compact && frameParity === 1) return;

      const dt = Math.min(snowDtAcc, 0.15);
      snowDtAcc = 0;

      // Gentle bobbing & orbit drift for bioluminescent motes
      const mArr = moteGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < moteCount; i++) {
        const p = motePhases[i];
        mArr[i * 3] = moteBase[i * 3] + Math.sin(elapsed * 0.45 + p) * 0.35;
        mArr[i * 3 + 1] = moteBase[i * 3 + 1] + Math.cos(elapsed * 0.6 + p * 1.3) * 0.4;
        mArr[i * 3 + 2] = moteBase[i * 3 + 2] + Math.sin(elapsed * 0.38 + p * 0.7) * 0.35;
      }
      moteGeo.attributes.position.needsUpdate = true;

      // Diagonal snowfall recycle loop
      if (snow.visible) {
        const sArr = snowGeo.attributes.position.array as Float32Array;
        for (let i = 0; i < snowCount; i++) {
          const p = snowPhases[i];
          sArr[i * 3] += Math.sin(elapsed * 0.6 + p) * 0.18 * dt;
          sArr[i * 3 + 1] -= snowSpeeds[i] * dt;
          sArr[i * 3 + 2] += Math.cos(elapsed * 0.5 + p) * 0.14 * dt;
          if (sArr[i * 3 + 1] < -2.4) {
            sArr[i * 3 + 1] = 10.6;
            sArr[i * 3] = (Math.random() - 0.5) * 14;
            sArr[i * 3 + 2] = (Math.random() - 0.5) * 14;
          }
        }
        snowGeo.attributes.position.needsUpdate = true;
      }
    },
    setSnowVisible: (visible: boolean) => {
      snow.visible = visible;
    },
    dispose: () => {
      moteGeo.dispose();
      moteMat.dispose();
      snowGeo.dispose();
      snowMat.dispose();
      starGeo.dispose();
      starMat.dispose();
    },
  };
}
