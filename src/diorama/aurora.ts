import * as THREE from 'three';

export interface AuroraRig {
  group: THREE.Group;
  update: (elapsed: number) => void;
  setStyle: (
    colorA: string,
    colorB: string,
    colorC: string,
    opacity: number
  ) => void;
  dispose: () => void;
}

const AURORA_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 pos = position;
    float wave = sin(uv.x * 7.5 + uTime * 0.42 + uPhase) * 0.75
               + cos(uv.x * 13.0 - uTime * 0.28 + uPhase * 1.4) * 0.35;
    pos.z += wave * (0.35 + uv.y * 0.65);
    pos.y += sin(uv.x * 5.0 + uTime * 0.22 + uPhase) * 0.25;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const AURORA_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uOpacity;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform vec3 uColorC;
  varying vec2 vUv;

  float hash(float n) {
    return fract(sin(n) * 43758.5453123);
  }

  float noise1D(float x) {
    float i = floor(x);
    float f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(hash(i), hash(i + 1.0), f);
  }

  void main() {
    // Smooth curtain ray bands shimmering vertically
    float n1 = noise1D(vUv.x * 26.0 + uTime * 0.14 + uPhase);
    float n2 = noise1D(vUv.x * 54.0 - uTime * 0.21 + uPhase * 2.1);
    float n3 = sin(vUv.x * 38.0 + uTime * 0.35 + uPhase) * 0.5 + 0.5;
    float rays = mix(n1, n2, 0.45) * 0.7 + n3 * 0.3;
    float crispRays = smoothstep(0.18, 0.88, rays);

    // Subtle secondary bright pillars
    float pillar = pow(max(0.0, sin(vUv.x * 14.0 - uTime * 0.18 + uPhase * 0.7)), 6.0);

    // Vertical ribbon profile: luminous lower edge, dreamy tall upward fade
    float bottomEdge = smoothstep(0.0, 0.16, vUv.y);
    float topFade = 1.0 - smoothstep(0.28, 0.98, vUv.y);
    float verticalMask = bottomEdge * pow(topFade, 1.15);

    // Soft horizontal ends so curtains melt into the midnight sky
    float sideFade = smoothstep(0.0, 0.18, vUv.x) * (1.0 - smoothstep(0.82, 1.0, vUv.x));

    // Blend emerald-cyan -> electric blue -> violet/magenta vertically & across X
    vec3 col = mix(uColorA, uColorB, smoothstep(0.1, 0.55, vUv.y + sin(vUv.x * 6.0 + uPhase) * 0.12));
    col = mix(col, uColorC, smoothstep(0.42, 0.92, vUv.y + 0.15 * cos(vUv.x * 8.5 + uTime * 0.1)));

    // Subtle brightening along lower shimmering lip
    col += uColorA * (1.0 - smoothstep(0.0, 0.26, vUv.y)) * 0.42;
    col += vec3(0.45, 0.95, 1.0) * pillar * 0.28;

    float alpha = verticalMask * sideFade * (0.26 + crispRays * 0.74 + pillar * 0.32) * uOpacity;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
  }
`;

export function createAuroraRig(options: { compact?: boolean } = {}): AuroraRig {
  const compact = Boolean(options.compact);
  const group = new THREE.Group();
  const materials: THREE.ShaderMaterial[] = [];
  const geometries: THREE.BufferGeometry[] = [];

  // Build sweeping curved ribbons behind the rear summit (-X, -Z) so the default 3/4 view frames the aurora dramatically
  const specs = [
    { radius: 13.8, width: 22, height: 10.5, y: 6.2, angle: -Math.PI * 0.75, phase: 0.0, opacity: 0.88 },
    { radius: 16.0, width: 26, height: 12.2, y: 6.8, angle: -Math.PI * 0.72, phase: 1.9, opacity: 0.68 },
    { radius: 11.8, width: 17, height: 8.6, y: 5.8, angle: -Math.PI * 0.82, phase: 3.7, opacity: 0.58 },
    { radius: 14.5, width: 18, height: 9.0, y: 6.0, angle: -Math.PI * 0.6, phase: 5.2, opacity: 0.46 },
  ];

  for (const s of specs) {
    const segX = compact ? 36 : 56;
    const segY = compact ? 6 : 8;
    const geo = new THREE.PlaneGeometry(s.width, s.height, segX, segY);
    const pos = geo.attributes.position as THREE.BufferAttribute;

    // Curve each plane into a graceful arc around the back of the island
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const ly = pos.getY(i);
      const theta = lx / s.radius;
      const cx = Math.sin(theta) * s.radius;
      const cz = Math.cos(theta) * s.radius - s.radius;
      pos.setXYZ(i, cx, ly, cz);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geometries.push(geo);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPhase: { value: s.phase },
        uOpacity: { value: s.opacity },
        uColorA: { value: new THREE.Color('#2df5d6') },
        uColorB: { value: new THREE.Color('#4ea1ff') },
        uColorC: { value: new THREE.Color('#b97aff') },
      },
      vertexShader: AURORA_VERTEX,
      fragmentShader: AURORA_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    mat.userData.baseOpacity = s.opacity;
    materials.push(mat);

    const mesh = new THREE.Mesh(geo, mat);
    // Position behind the summit corner (-X, -Z) facing (+X, +Z) toward camera
    mesh.position.set(
      Math.cos(s.angle) * (s.radius * 0.72),
      s.y,
      Math.sin(s.angle) * (s.radius * 0.72)
    );
    mesh.rotation.y = Math.PI * 0.25 + (s.angle + Math.PI * 0.75) * 0.65;
    mesh.renderOrder = -2;
    group.add(mesh);
  }

  // Soft midnight atmospheric glow dome behind the island summit (matches dark mountain silhouette contrast)
  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = 256;
  haloCanvas.height = 256;
  const hc = haloCanvas.getContext('2d')!;
  const hg = hc.createRadialGradient(128, 145, 12, 128, 145, 128);
  hg.addColorStop(0.0, 'rgba(56, 189, 218, 0.22)');
  hg.addColorStop(0.35, 'rgba(72, 112, 224, 0.14)');
  hg.addColorStop(0.7, 'rgba(92, 60, 178, 0.06)');
  hg.addColorStop(1.0, 'rgba(6, 12, 29, 0.0)');
  hc.fillStyle = hg;
  hc.fillRect(0, 0, 256, 256);
  const haloTex = new THREE.CanvasTexture(haloCanvas);
  haloTex.colorSpace = THREE.SRGBColorSpace;
  const haloMat = new THREE.SpriteMaterial({
    map: haloTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.9,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.set(-4.5, 4.8, -4.5);
  halo.scale.set(22, 15, 1);
  halo.renderOrder = -3;
  group.add(halo);

  return {
    group,
    update: (elapsed: number) => {
      for (const m of materials) {
        m.uniforms.uTime.value = elapsed;
      }
    },
    setStyle: (
      colorA: string,
      colorB: string,
      colorC: string,
      opacity: number
    ) => {
      for (const m of materials) {
        m.uniforms.uColorA.value.set(colorA);
        m.uniforms.uColorB.value.set(colorB);
        m.uniforms.uColorC.value.set(colorC);
        m.uniforms.uOpacity.value = (m.userData.baseOpacity as number) * opacity;
      }
      haloMat.opacity = 0.28 + opacity * 0.65;
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      haloTex.dispose();
      haloMat.dispose();
    },
  };
}
