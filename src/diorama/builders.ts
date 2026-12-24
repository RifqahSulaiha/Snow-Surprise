import * as THREE from 'three';
import { DioramaTextures } from './textures';
import { getTerrainHeight } from './terrain';
import { LandmarkId } from './types';

export interface PortalVortexHandle {
  update: (elapsed: number) => void;
  setColor: (hex: string) => void;
  dispose: () => void;
}

export interface MaterialBank {
  bark: THREE.MeshStandardMaterial;
  snow: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  darkWood: THREE.MeshStandardMaterial;
  pineNeedles: THREE.MeshStandardMaterial;
  runeStone: THREE.MeshStandardMaterial;
  icicle: THREE.MeshPhysicalMaterial;
  crystalCyan: THREE.MeshPhysicalMaterial;
  crystalLilac: THREE.MeshPhysicalMaterial;
  flagstone: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createMaterialBank(textures: DioramaTextures): MaterialBank {
  const bark = new THREE.MeshStandardMaterial({
    map: textures.barkColor,
    bumpMap: textures.barkBump,
    bumpScale: 0.08,
    roughness: 0.9,
    metalness: 0.02,
  });

  const snow = new THREE.MeshStandardMaterial({
    map: textures.snowColor,
    bumpMap: textures.snowBump,
    bumpScale: 0.03,
    color: new THREE.Color('#f0f7ff'),
    roughness: 0.5,
    metalness: 0.04,
  });

  const stone = new THREE.MeshStandardMaterial({
    map: textures.cliffColor,
    bumpMap: textures.cliffBump,
    bumpScale: 0.07,
    color: new THREE.Color('#8091ad'),
    roughness: 0.82,
    metalness: 0.08,
  });

  const flagstone = new THREE.MeshStandardMaterial({
    map: textures.flagstoneColor,
    bumpMap: textures.flagstoneBump,
    bumpScale: 0.06,
    color: new THREE.Color('#95a8c4'),
    roughness: 0.78,
    metalness: 0.06,
  });

  const darkWood = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#5a4033'),
    roughness: 0.88,
    metalness: 0.04,
  });

  const pineNeedles = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2d6b7d'),
    roughness: 0.84,
    metalness: 0.02,
  });

  const runeStone = new THREE.MeshStandardMaterial({
    map: textures.runeColor,
    emissive: new THREE.Color('#42f5ff'),
    emissiveMap: textures.runeEmissive,
    emissiveIntensity: 1.35,
    roughness: 0.68,
    metalness: 0.14,
  });

  const icicle = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#b6f2ff'),
    emissive: new THREE.Color('#1f6e94'),
    emissiveIntensity: 0.25,
    roughness: 0.12,
    metalness: 0.06,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.84,
  });

  const crystalCyan = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#66f0ff'),
    emissive: new THREE.Color('#1cbcd4'),
    emissiveIntensity: 0.8,
    roughness: 0.14,
    metalness: 0.12,
    clearcoat: 1.0,
  });

  const crystalLilac = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#d29eff'),
    emissive: new THREE.Color('#9656e6'),
    emissiveIntensity: 0.78,
    roughness: 0.16,
    metalness: 0.1,
    clearcoat: 1.0,
  });

  const list = [
    bark,
    snow,
    stone,
    darkWood,
    pineNeedles,
    runeStone,
    icicle,
    crystalCyan,
    crystalLilac,
    flagstone,
  ];
  return {
    bark,
    snow,
    stone,
    darkWood,
    pineNeedles,
    runeStone,
    icicle,
    crystalCyan,
    crystalLilac,
    flagstone,
    dispose: () => list.forEach((m) => m.dispose()),
  };
}

function tagLandmark(obj: THREE.Object3D, id: LandmarkId) {
  obj.traverse((child) => {
    child.userData.landmarkId = id;
  });
}

// Tapered organic branch built along a CatmullRom spline
function buildTaperedBranch(
  points: THREE.Vector3[],
  rStart: number,
  rEnd: number,
  tubularSegs: number,
  radialSegs: number,
  material: THREE.Material
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, tubularSegs, 1, radialSegs, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const center = new THREE.Vector3();
  const vertex = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const radius = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.78));
    curve.getPointAt(t, center);
    for (let j = 0; j <= radialSegs; j++) {
      const idx = i * (radialSegs + 1) + j;
      vertex.fromBufferAttribute(pos, idx);
      vertex.sub(center).multiplyScalar(radius).add(center);
      pos.setXYZ(idx, vertex.x, vertex.y, vertex.z);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export interface MysticTreeOptions {
  height: number;
  spread: number;
  trunkRadius: number;
  palette: 'cyan' | 'lavender' | 'mixed';
  seed: number;
  landmarkId?: LandmarkId;
}

// Composite gnarled ancient tree with flared roots, curving branches, multi-lobed colored foliage, and thick pillowy snow caps
export function createMysticTree(
  mats: MaterialBank,
  opts: MysticTreeOptions
): THREE.Group {
  const group = new THREE.Group();
  const { height, spread, trunkRadius, palette, seed } = opts;

  const s = (n: number) => Math.sin(seed * 17.3 + n * 31.7);

  // Flared twisting roots gripping the snow bank
  const rootCount = 4;
  for (let i = 0; i < rootCount; i++) {
    const ang = (i / rootCount) * Math.PI * 2 + s(i) * 0.45;
    const rLen = trunkRadius * (3.2 + Math.abs(s(i + 5)) * 1.4);
    const pts = [
      new THREE.Vector3(Math.cos(ang) * trunkRadius * 0.4, height * 0.24, Math.sin(ang) * trunkRadius * 0.4),
      new THREE.Vector3(Math.cos(ang + 0.22) * rLen * 0.55, height * 0.08, Math.sin(ang + 0.22) * rLen * 0.55),
      new THREE.Vector3(Math.cos(ang) * rLen, -0.18, Math.sin(ang) * rLen),
    ];
    group.add(buildTaperedBranch(pts, trunkRadius * 0.52, trunkRadius * 0.14, 12, 7, mats.bark));
  }

  // Main gnarled S-curve trunk
  const leanX = s(1) * 0.35;
  const leanZ = s(2) * 0.32;
  const trunkPts = [
    new THREE.Vector3(0, -0.12, 0),
    new THREE.Vector3(leanX * 0.7, height * 0.3, leanZ * 0.6),
    new THREE.Vector3(-leanX * 0.45, height * 0.62, leanZ * 0.9),
    new THREE.Vector3(leanX * 0.2, height * 0.88, -leanZ * 0.2),
  ];
  group.add(
    buildTaperedBranch(trunkPts, trunkRadius, trunkRadius * 0.34, 16, 9, mats.bark)
  );

  // Choose foliage color gradients matching the painting
  const colorSets = {
    cyan: { low: '#2a9bc9', mid: '#56d7f2', high: '#a8efff', emissive: '#105478' },
    lavender: { low: '#735cb8', mid: '#a98af0', high: '#e0c6ff', emissive: '#3e2378' },
    mixed: { low: '#4389c9', mid: '#89a2f5', high: '#c9c4ff', emissive: '#233b7a' },
  };
  const pal = colorSets[palette];

  // Shared puff geometries with organic scalloping
  const makeLeafCluster = (
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    subTint: 'cyan' | 'lavender' | 'mixed'
  ) => {
    const cSet = colorSets[subTint];
    const puffGeo = new THREE.IcosahedronGeometry(radius, 2);
    const pos = puffGeo.attributes.position as THREE.BufferAttribute;
    const colArr = new Float32Array(pos.count * 3);
    const cLow = new THREE.Color(cSet.low);
    const cMid = new THREE.Color(cSet.mid);
    const cHigh = new THREE.Color(cSet.high);
    const tc = new THREE.Color();

    for (let k = 0; k < pos.count; k++) {
      let x = pos.getX(k);
      let y = pos.getY(k);
      let z = pos.getZ(k);
      const lobe =
        1 +
        0.16 * Math.sin(x * 6.5 + y * 4.2 + seed) * Math.cos(z * 5.8 - seed);
      x *= lobe * 1.18;
      y *= lobe * 0.68;
      z *= lobe * 1.15;
      pos.setXYZ(k, x, y, z);

      const hNorm = THREE.MathUtils.clamp((y / (radius * 0.72) + 1) * 0.5, 0, 1);
      if (hNorm < 0.55) {
        tc.copy(cLow).lerp(cMid, hNorm / 0.55);
      } else {
        tc.copy(cMid).lerp(cHigh, (hNorm - 0.55) / 0.45);
      }
      colArr[k * 3] = tc.r;
      colArr[k * 3 + 1] = tc.g;
      colArr[k * 3 + 2] = tc.b;
    }
    pos.needsUpdate = true;
    puffGeo.computeVertexNormals();
    puffGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));

    const leafMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      emissive: new THREE.Color(cSet.emissive),
      emissiveIntensity: 0.28,
      roughness: 0.62,
      metalness: 0.04,
    });
    const cluster = new THREE.Group();
    cluster.position.set(cx, cy, cz);

    const mainPuff = new THREE.Mesh(puffGeo, leafMat);
    mainPuff.castShadow = true;
    mainPuff.receiveShadow = true;
    cluster.add(mainPuff);

    // Secondary surrounding petal lobes for fuller illustrated canopy silhouette
    for (let j = 0; j < 3; j++) {
      const a = (j / 3) * Math.PI * 2 + seed;
      const mini = new THREE.Mesh(puffGeo, leafMat);
      mini.scale.set(0.62, 0.72, 0.62);
      mini.position.set(
        Math.cos(a) * radius * 0.72,
        -radius * 0.14,
        Math.sin(a) * radius * 0.72
      );
      mini.castShadow = true;
      mini.receiveShadow = true;
      cluster.add(mini);
    }

    // Thick pillowy snow blanket resting on top of the canopy lobe
    const capGeo = new THREE.SphereGeometry(
      radius * 0.94,
      14,
      10,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.46
    );
    const cp = capGeo.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < cp.count; k++) {
      const x = cp.getX(k);
      const y = cp.getY(k);
      const z = cp.getZ(k);
      const bump = 1 + 0.11 * Math.sin(x * 5.2 + z * 5.2 + seed);
      cp.setXYZ(k, x * 1.15 * bump, y * 0.48, z * 1.12 * bump);
    }
    cp.needsUpdate = true;
    capGeo.computeVertexNormals();
    const snowCap = new THREE.Mesh(capGeo, mats.snow);
    snowCap.position.set(0, radius * 0.36, 0);
    snowCap.receiveShadow = true;
    snowCap.castShadow = true;
    cluster.add(snowCap);

    // Save material for tidy traversal disposal if needed
    cluster.userData.ownsLeafMat = leafMat;
    group.add(cluster);
  };

  // Top crown + radiating curving branches with sub-canopies
  makeLeafCluster(
    leanX * 0.2,
    height * 0.94,
    -leanZ * 0.2,
    spread * 0.56,
    palette
  );

  const branchCount = 4;
  for (let i = 0; i < branchCount; i++) {
    const ang = (i / branchCount) * Math.PI * 2 + seed * 0.7;
    const dist = spread * (0.78 + Math.abs(s(i + 9)) * 0.3);
    const startH = height * (0.48 + (i % 2) * 0.14);
    const endH = height * (0.72 + Math.abs(s(i + 12)) * 0.18);
    const endX = Math.cos(ang) * dist;
    const endZ = Math.sin(ang) * dist;

    const bPts = [
      new THREE.Vector3(leanX * 0.1, startH, leanZ * 0.1),
      new THREE.Vector3(endX * 0.52, (startH + endH) * 0.52 - 0.12, endZ * 0.52),
      new THREE.Vector3(endX, endH, endZ),
    ];
    group.add(
      buildTaperedBranch(bPts, trunkRadius * 0.46, trunkRadius * 0.16, 10, 6, mats.bark)
    );

    const subPalette: 'cyan' | 'lavender' | 'mixed' =
      palette === 'mixed'
        ? i % 3 === 0
          ? 'cyan'
          : i % 3 === 1
            ? 'lavender'
            : 'mixed'
        : palette;

    makeLeafCluster(
      endX,
      endH + 0.12,
      endZ,
      spread * (0.38 + Math.abs(s(i + 15)) * 0.14),
      subPalette
    );
  }

  // Ground subtle emissive hint via metadata if needed
  void pal;

  if (opts.landmarkId) tagLandmark(group, opts.landmarkId);
  return group;
}

// Composite snow-dusted pine / spruce tree with layered drooping tiers
export function createSnowPine(
  mats: MaterialBank,
  scale = 1
): THREE.Group {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1 * scale, 0.16 * scale, 0.7 * scale, 8),
    mats.bark
  );
  trunk.position.y = 0.25 * scale;
  trunk.castShadow = true;
  group.add(trunk);

  const tiers = 4;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const radius = THREE.MathUtils.lerp(0.78, 0.28, t) * scale;
    const h = THREE.MathUtils.lerp(0.72, 0.56, t) * scale;
    const y = (0.62 + i * 0.42) * scale;

    const coneGeo = new THREE.ConeGeometry(radius, h, 10, 1);
    const pos = coneGeo.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < pos.count; k++) {
      const py = pos.getY(k);
      if (py < 0) {
        const a = Math.atan2(pos.getZ(k), pos.getX(k));
        const scallop = 1 + 0.18 * Math.sin(a * 5 + i);
        pos.setX(k, pos.getX(k) * scallop);
        pos.setZ(k, pos.getZ(k) * scallop);
      }
    }
    pos.needsUpdate = true;
    coneGeo.computeVertexNormals();

    const pineTier = new THREE.Mesh(coneGeo, mats.pineNeedles);
    pineTier.position.y = y;
    pineTier.rotation.y = i * 0.45;
    pineTier.castShadow = true;
    pineTier.receiveShadow = true;
    group.add(pineTier);

    // Thick frosted snow cap skirt
    const capGeo = new THREE.ConeGeometry(radius * 0.94, h * 0.62, 10, 1);
    const snowTier = new THREE.Mesh(capGeo, mats.snow);
    snowTier.position.y = y + h * 0.22;
    snowTier.rotation.y = i * 0.45;
    snowTier.receiveShadow = true;
    group.add(snowTier);
  }
  return group;
}

// Ancient carved stone portal archway with shimmering aqua GLSL vortex
export function createPortalArch(mats: MaterialBank): {
  group: THREE.Group;
  vortex: PortalVortexHandle;
} {
  const group = new THREE.Group();

  // Left & Right carved stone pillars
  const pillarGeo = new THREE.BoxGeometry(0.42, 1.48, 0.48);
  const leftPillar = new THREE.Mesh(pillarGeo, mats.stone);
  leftPillar.position.set(-0.58, 0.72, 0);
  leftPillar.rotation.z = -0.05;
  leftPillar.castShadow = true;
  leftPillar.receiveShadow = true;
  group.add(leftPillar);

  const rightPillar = new THREE.Mesh(pillarGeo, mats.stone);
  rightPillar.position.set(0.58, 0.72, 0);
  rightPillar.rotation.z = 0.05;
  rightPillar.castShadow = true;
  rightPillar.receiveShadow = true;
  group.add(rightPillar);

  // Curved carved stone arch ring
  const archGeo = new THREE.TorusGeometry(0.58, 0.2, 10, 20, Math.PI);
  const archMesh = new THREE.Mesh(archGeo, mats.stone);
  archMesh.position.set(0, 1.32, 0);
  archMesh.scale.set(1, 1.05, 1.25);
  archMesh.castShadow = true;
  archMesh.receiveShadow = true;
  group.add(archMesh);

  // Keystone crown
  const keyGeo = new THREE.BoxGeometry(0.36, 0.42, 0.56);
  const keystone = new THREE.Mesh(keyGeo, mats.stone);
  keystone.position.set(0, 1.92, 0);
  keystone.castShadow = true;
  group.add(keystone);

  // Pillowy snow cap across top of the archway
  const snowTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.56, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
    mats.snow
  );
  snowTop.scale.set(1.32, 0.42, 0.65);
  snowTop.position.set(0, 1.98, 0);
  group.add(snowTop);

  // Base stepping stone plinth
  const stepBase = new THREE.Mesh(
    new THREE.BoxGeometry(1.72, 0.2, 0.88),
    mats.flagstone
  );
  stepBase.position.set(0, 0.05, 0);
  stepBase.receiveShadow = true;
  group.add(stepBase);

  // Small glowing rune insets on pillars
  const insetMat = new THREE.MeshStandardMaterial({
    color: '#9bfaff',
    emissive: '#3ef6ff',
    emissiveIntensity: 1.5,
    roughness: 0.25,
  });
  for (const sx of [-0.58, 0.58]) {
    const inset = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.64, 0.5), insetMat);
    inset.position.set(sx, 0.78, 0);
    group.add(inset);
  }

  // Shimmering glowing vortex plane inside the arch
  const vortexMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#4bf2ff') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        p.y -= 0.08;
        float r = length(p * vec2(1.15, 0.9));
        float angle = atan(p.y, p.x);
        float swirl = sin(r * 10.0 - uTime * 2.4 + angle * 2.0) * 0.5 + 0.5;
        float core = 1.0 - smoothstep(0.05, 0.92, r);
        float glow = core * (0.55 + swirl * 0.45);
        vec3 col = mix(uColor * 0.45, vec3(0.86, 1.0, 1.0), pow(core, 2.2));
        float alpha = clamp(glow * 0.92, 0.0, 0.92);
        if (alpha < 0.03) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const vortexGeo = new THREE.CircleGeometry(0.55, 24);
  vortexGeo.scale(1.0, 1.65, 1.0);
  const vortexMesh = new THREE.Mesh(vortexGeo, vortexMat);
  vortexMesh.position.set(0, 0.96, 0);
  group.add(vortexMesh);

  // Subtle localized point light so the portal splashes aqua light on surrounding snow
  const portalLight = new THREE.PointLight('#47f3ff', 2.4, 5.2, 1.7);
  portalLight.position.set(0, 1.0, 0.35);
  group.add(portalLight);

  tagLandmark(group, 'portal');

  return {
    group,
    vortex: {
      update: (elapsed: number) => {
        vortexMat.uniforms.uTime.value = elapsed;
        portalLight.intensity = 2.1 + Math.sin(elapsed * 2.2) * 0.45;
      },
      setColor: (hex: string) => {
        vortexMat.uniforms.uColor.value.set(hex);
        portalLight.color.set(hex);
        insetMat.emissive.set(hex);
      },
      dispose: () => {
        vortexMat.dispose();
        insetMat.dispose();
      },
    },
  };
}

// Single beveled standing rune monolith
export function createRuneStone(
  mats: MaterialBank,
  width = 0.56,
  height = 1.12,
  depth = 0.24,
  landmarkId?: LandmarkId
): THREE.Group {
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-width * 0.48, 0);
  shape.lineTo(width * 0.5, 0);
  shape.lineTo(width * 0.42, height * 0.82);
  shape.lineTo(0, height);
  shape.lineTo(-width * 0.4, height * 0.78);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  geo.center();
  // Normalize UVs onto front face so the carved rune texture centers cleanly
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(
      i,
      (pos.getX(i) + width * 0.5) / width,
      (pos.getY(i) + height * 0.5) / height
    );
  }
  uv.needsUpdate = true;

  const stoneMesh = new THREE.Mesh(geo, mats.runeStone);
  stoneMesh.position.y = height * 0.5 - 0.06;
  stoneMesh.castShadow = true;
  stoneMesh.receiveShadow = true;
  group.add(stoneMesh);

  // Small snow cap tucked on top
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(width * 0.44, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
    mats.snow
  );
  cap.scale.set(0.95, 0.36, 0.7);
  cap.position.set(0, height - 0.06, 0);
  group.add(cap);

  if (landmarkId) tagLandmark(group, landmarkId);
  return group;
}

// Right-side Triple Rune Stone Sanctuary / Trilithon matching the reference painting
export function createRuneCircle(mats: MaterialBank): THREE.Group {
  const group = new THREE.Group();

  // Tall rear-center rune stone
  const center = createRuneStone(mats, 0.64, 1.48, 0.28, 'runes');
  center.position.set(0, 0, -0.35);
  group.add(center);

  // Flanking rune monoliths forming an arch
  const left = createRuneStone(mats, 0.52, 1.18, 0.26, 'runes');
  left.position.set(-0.78, 0, 0.05);
  left.rotation.y = 0.42;
  group.add(left);

  const right = createRuneStone(mats, 0.54, 1.24, 0.26, 'runes');
  right.position.set(0.76, 0, 0.08);
  right.rotation.y = -0.38;
  group.add(right);

  // Secondary tilted glyph stone framing the right edge
  const frontSmall = createRuneStone(mats, 0.42, 0.86, 0.22, 'runes');
  frontSmall.position.set(0.92, 0, 0.92);
  frontSmall.rotation.y = -0.55;
  frontSmall.rotation.z = -0.06;
  group.add(frontSmall);

  // Flagstone dais beneath the circle
  const dais = new THREE.Mesh(
    new THREE.CylinderGeometry(1.42, 1.54, 0.14, 10),
    mats.flagstone
  );
  dais.position.y = 0.02;
  dais.receiveShadow = true;
  group.add(dais);

  // Soft aqua rune illumination pool
  const light = new THREE.PointLight('#38f6ff', 1.8, 4.6, 1.8);
  light.position.set(0, 0.9, 0.35);
  group.add(light);

  tagLandmark(group, 'runes');
  return group;
}

// Arched stone & timber bridge with low curved rails and hanging icicles
export function createArchedBridge(mats: MaterialBank): THREE.Group {
  const group = new THREE.Group();
  const length = 2.65;
  const width = 0.98;
  const archHeight = 0.42;
  const planks = 13;

  // Individual curved stone tread slabs
  const slabGeo = new THREE.BoxGeometry(width, 0.12, length / planks + 0.04);
  for (let i = 0; i < planks; i++) {
    const t = i / (planks - 1);
    const z = THREE.MathUtils.lerp(-length / 2, length / 2, t);
    const y = Math.sin(t * Math.PI) * archHeight;
    const slope = Math.cos(t * Math.PI) * archHeight * Math.PI / length;
    const slab = new THREE.Mesh(slabGeo, mats.flagstone);
    slab.position.set(0, y, z);
    slab.rotation.x = -Math.atan(slope);
    slab.castShadow = true;
    slab.receiveShadow = true;
    group.add(slab);
  }

  // Arched side parapet beams & snow dust
  for (const sx of [-width / 2 - 0.06, width / 2 + 0.06]) {
    const curvePts: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      curvePts.push(
        new THREE.Vector3(
          sx,
          Math.sin(t * Math.PI) * archHeight + 0.24,
          THREE.MathUtils.lerp(-length / 2, length / 2, t)
        )
      );
    }
    group.add(buildTaperedBranch(curvePts, 0.055, 0.055, 16, 6, mats.snow));

    const lowerBeamPts = curvePts.map(
      (p) => new THREE.Vector3(p.x, p.y - 0.24, p.z)
    );
    group.add(buildTaperedBranch(lowerBeamPts, 0.08, 0.08, 16, 6, mats.stone));

    // Rail posts
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const z = THREE.MathUtils.lerp(-length / 2, length / 2, t);
      const y = Math.sin(t * Math.PI) * archHeight;
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, i === 0 || i === 4 ? 0.44 : 0.34, 0.14),
        mats.stone
      );
      post.position.set(sx, y + (i === 0 || i === 4 ? 0.18 : 0.14), z);
      post.castShadow = true;
      group.add(post);
    }

    // Hanging gleaming icicles beneath the bridge arch edge
    for (let i = 1; i <= 6; i++) {
      const t = i / 7;
      const z = THREE.MathUtils.lerp(-length / 2, length / 2, t);
      const y = Math.sin(t * Math.PI) * archHeight - 0.06;
      const icLen = 0.24 + Math.abs(Math.sin(i * 3.1)) * 0.28;
      const ic = new THREE.Mesh(
        new THREE.ConeGeometry(0.045, icLen, 6),
        mats.icicle
      );
      ic.rotation.x = Math.PI;
      ic.position.set(sx, y - icLen * 0.48, z);
      group.add(ic);
    }
  }

  tagLandmark(group, 'bridge');
  return group;
}

// Winding flight of sculpted flagstone stairs ascending between two world points
export function createStairway(
  mats: MaterialBank,
  start: [number, number, number],
  end: [number, number, number],
  steps: number,
  width = 0.96
): THREE.Group {
  const group = new THREE.Group();
  const vStart = new THREE.Vector3(...start);
  const vEnd = new THREE.Vector3(...end);
  const dir = new THREE.Vector3().subVectors(vEnd, vStart);
  const yaw = Math.atan2(dir.x, dir.z);

  const stepDepth = Math.hypot(dir.x, dir.z) / steps;
  const stepGeo = new THREE.BoxGeometry(width, 0.18, stepDepth * 1.18);

  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const p = new THREE.Vector3().lerpVectors(vStart, vEnd, t);
    const step = new THREE.Mesh(stepGeo, mats.flagstone);
    step.position.set(p.x, p.y - 0.02, p.z);
    step.rotation.y = yaw;
    step.castShadow = true;
    step.receiveShadow = true;
    group.add(step);
  }
  return group;
}

// Curved wooden lantern post with glowing violet-amber frost lantern
export function createLanternPost(mats: MaterialBank): {
  group: THREE.Group;
  update: (elapsed: number) => void;
} {
  const group = new THREE.Group();
  const pts = [
    new THREE.Vector3(0, -0.05, 0),
    new THREE.Vector3(0.05, 0.55, 0.04),
    new THREE.Vector3(0.02, 0.95, 0.14),
    new THREE.Vector3(0.18, 1.12, 0.28),
  ];
  group.add(buildTaperedBranch(pts, 0.065, 0.032, 12, 6, mats.darkWood));

  const lanternMat = new THREE.MeshStandardMaterial({
    color: '#ffe4ff',
    emissive: '#c48bff',
    emissiveIntensity: 1.9,
    roughness: 0.25,
  });

  const lantern = new THREE.Group();
  lantern.position.set(0.18, 0.96, 0.28);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.1, 6), mats.darkWood);
  cap.position.y = 0.09;
  lantern.add(cap);

  const bulb = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.09, 0),
    lanternMat
  );
  bulb.scale.set(0.9, 1.25, 0.9);
  lantern.add(bulb);

  const light = new THREE.PointLight('#d2a2ff', 1.4, 3.8, 1.8);
  lantern.add(light);

  group.add(lantern);
  return {
    group,
    update: (elapsed: number) => {
      lantern.rotation.z = Math.sin(elapsed * 1.4) * 0.08;
      light.intensity = 1.25 + Math.sin(elapsed * 3.1) * 0.2;
    },
  };
}

// Bioluminescent glowing mushroom cluster (cyan, magenta-pink, or violet)
export function createMushroomCluster(
  colorHex: string,
  emissiveHex: string,
  count = 3,
  scale = 1
): THREE.Group {
  const group = new THREE.Group();
  const stemMat = new THREE.MeshStandardMaterial({
    color: '#d9d8ec',
    roughness: 0.72,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: emissiveHex,
    emissiveIntensity: 1.15,
    roughness: 0.35,
  });

  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + 0.4;
    const dist = i === 0 ? 0 : 0.18 * scale;
    const h = (i === 0 ? 0.28 : 0.16 + (i % 2) * 0.06) * scale;
    const r = (i === 0 ? 0.14 : 0.09 + (i % 2) * 0.025) * scale;

    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.22, r * 0.32, h, 7),
      stemMat
    );
    stem.position.set(Math.cos(a) * dist, h * 0.45, Math.sin(a) * dist);
    group.add(stem);

    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(r, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.58),
      capMat
    );
    cap.position.set(Math.cos(a) * dist, h * 0.85, Math.sin(a) * dist);
    cap.scale.y = 0.78;
    group.add(cap);
  }
  return group;
}

// Faceted ice crystal cluster emerging from snow/rock
export function createCrystalCluster(
  mat: THREE.Material,
  scale = 1
): THREE.Group {
  const group = new THREE.Group();
  const shards = [
    { x: 0, z: 0, h: 0.46, r: 0.1, rx: 0.1, rz: -0.06 },
    { x: 0.12, z: 0.06, h: 0.32, r: 0.075, rx: 0.28, rz: -0.3 },
    { x: -0.1, z: 0.08, h: 0.28, r: 0.07, rx: 0.24, rz: 0.34 },
  ];
  for (const s of shards) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01 * scale, s.r * scale, s.h * scale, 6),
      mat
    );
    mesh.position.set(s.x * scale, s.h * 0.42 * scale, s.z * scale);
    mesh.rotation.set(s.rx, 0, s.rz);
    group.add(mesh);
  }
  return group;
}

// Rustic dark wooden fence perched along the waterfall cliff rim
export function createRusticFence(mats: MaterialBank): THREE.Group {
  const group = new THREE.Group();
  const posts = 3;
  for (let i = 0; i < posts; i++) {
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.055, 0.56, 6),
      mats.darkWood
    );
    post.position.set((i - 1) * 0.48, 0.24, 0);
    post.castShadow = true;
    group.add(post);
  }
  for (const ry of [0.22, 0.42]) {
    const rail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 1.12, 6),
      mats.darkWood
    );
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, ry, 0.03);
    group.add(rail);
  }
  return group;
}

// Snow-capped rounded boulder
export function createBoulder(
  mats: MaterialBank,
  scale = 1,
  seed = 1
): THREE.Group {
  const group = new THREE.Group();
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42 * scale, 1), mats.stone);
  rock.scale.set(1.15, 0.72, 0.95);
  rock.position.y = 0.2 * scale;
  rock.rotation.y = seed;
  rock.castShadow = true;
  rock.receiveShadow = true;
  group.add(rock);

  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.38 * scale, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.48),
    mats.snow
  );
  cap.scale.set(1.12, 0.42, 0.92);
  cap.position.y = 0.36 * scale;
  cap.rotation.y = seed;
  cap.receiveShadow = true;
  group.add(cap);
  return group;
}

// Place a cluster of grounded props across the diorama following the exact layout of 3D_Diorama__Mystic_Forest.jpg
export interface DioramaPropsHandle {
  group: THREE.Group;
  update: (elapsed: number) => void;
  setPortalColor: (hex: string) => void;
  dispose: () => void;
}

export function buildDioramaProps(
  mats: MaterialBank
): DioramaPropsHandle {
  const group = new THREE.Group();
  const placeOnTerrain = (obj: THREE.Object3D, x: number, z: number, yOffset = 0) => {
    obj.position.set(x, getTerrainHeight(x, z) + yOffset, z);
    group.add(obj);
  };

  // --- HERO & SECONDARY TWISTED MYSTIC TREES ---
  // 1. Central Summit Great Tree (tallest hero focal point)
  placeOnTerrain(
    createMysticTree(mats, {
      height: 3.15,
      spread: 1.55,
      trunkRadius: 0.24,
      palette: 'mixed',
      seed: 1.2,
      landmarkId: 'summit',
    }),
    -2.55,
    -2.65,
    -0.06
  );

  // 2. Left Portal Guardian Tree (vibrant cyan)
  placeOnTerrain(
    createMysticTree(mats, {
      height: 2.35,
      spread: 1.18,
      trunkRadius: 0.17,
      palette: 'cyan',
      seed: 3.4,
      landmarkId: 'portal',
    }),
    -3.95,
    3.55,
    -0.06
  );

  // 3. Upper-Left Summit Flanking Tree (cyan-periwinkle)
  placeOnTerrain(
    createMysticTree(mats, {
      height: 2.45,
      spread: 1.12,
      trunkRadius: 0.16,
      palette: 'cyan',
      seed: 5.7,
    }),
    -4.05,
    -1.25,
    -0.05
  );

  // 4. Mid-Left Lavender-Pink Tree beside upper stairs
  placeOnTerrain(
    createMysticTree(mats, {
      height: 2.15,
      spread: 1.05,
      trunkRadius: 0.15,
      palette: 'lavender',
      seed: 7.1,
    }),
    -3.5,
    0.45,
    -0.05
  );

  // 5. Upper-Right Summit Tree (soft periwinkle-lavender)
  placeOnTerrain(
    createMysticTree(mats, {
      height: 2.25,
      spread: 1.05,
      trunkRadius: 0.15,
      palette: 'lavender',
      seed: 9.2,
    }),
    -0.45,
    -3.55,
    -0.05
  );

  // 6. Far-Right Lavender Weeping Tree behind Rune Circle
  placeOnTerrain(
    createMysticTree(mats, {
      height: 2.38,
      spread: 1.16,
      trunkRadius: 0.16,
      palette: 'lavender',
      seed: 11.4,
      landmarkId: 'runes',
    }),
    3.95,
    -3.85,
    -0.06
  );

  // 7. Delicate Center Pond / Bridge Tree (matching the iconic small glowing tree left of the bridge!)
  placeOnTerrain(
    createMysticTree(mats, {
      height: 1.65,
      spread: 0.85,
      trunkRadius: 0.11,
      palette: 'mixed',
      seed: 13.8,
      landmarkId: 'bridge',
    }),
    0.42,
    1.88,
    -0.04
  );

  // --- SNOW-DUSTED PINES ---
  placeOnTerrain(createSnowPine(mats, 0.92), -1.85, 4.15, -0.05);
  placeOnTerrain(createSnowPine(mats, 0.85), -0.35, -1.65, -0.04);
  placeOnTerrain(createSnowPine(mats, 0.72), -1.75, -3.95, -0.04);
  placeOnTerrain(createSnowPine(mats, 0.68), 0.72, -2.55, -0.04);

  // --- ANCIENT STONE PORTAL ARCH ---
  const portal = createPortalArch(mats);
  portal.group.rotation.y = Math.PI * 0.25;
  placeOnTerrain(portal.group, -3.1, 1.8, -0.02);

  // --- TRIPLE RUNE CIRCLE (RIGHT TERRACE) ---
  const runeCircle = createRuneCircle(mats);
  runeCircle.rotation.y = Math.PI * 0.18;
  placeOnTerrain(runeCircle, 3.25, -2.05, -0.02);

  // --- FRONT EDGE STANDING RUNE STONES ---
  const flRune = createRuneStone(mats, 0.42, 0.82, 0.2, 'runes');
  flRune.rotation.y = Math.PI * 0.2;
  placeOnTerrain(flRune, 0.75, 4.35, -0.04);

  const fcRune = createRuneStone(mats, 0.44, 0.86, 0.2, 'runes');
  fcRune.rotation.y = Math.PI * 0.3;
  placeOnTerrain(fcRune, 3.55, 4.05, -0.04);

  const midRune = createRuneStone(mats, 0.34, 0.66, 0.16, 'runes');
  midRune.rotation.y = Math.PI * 0.15;
  placeOnTerrain(midRune, -0.45, 2.85, -0.04);

  // --- ARCHED STONE BRIDGE ---
  const bridge = createArchedBridge(mats);
  bridge.position.set(2.38, 0.48, 1.38);
  bridge.rotation.y = Math.PI * 0.16;
  group.add(bridge);

  // --- THREE WINDING STONE STAIRWAYS ---
  // Lower stairs: front-center plaza up to mid-left terrace
  group.add(
    createStairway(mats, [-0.55, 0.72, 3.35], [-1.7, 1.88, 2.15], 10, 0.92)
  );
  // Upper stairs: mid-left terrace straight up to summit sanctuary
  group.add(
    createStairway(mats, [-1.55, 1.9, 0.75], [-2.1, 3.92, -1.35], 12, 0.92)
  );
  // Right stairs: bridge landing up to Rune Circle terrace
  group.add(
    createStairway(mats, [2.75, 0.88, 0.05], [3.05, 1.92, -0.95], 7, 0.88)
  );

  // --- WINDING FLAGSTONE PATH TILES ---
  const tileGeo = new THREE.CylinderGeometry(0.32, 0.36, 0.08, 8);
  const pathPoints: Array<[number, number]> = [
    [-2.1, 1.85], [-2.55, 1.9], [-1.35, 1.4], [-1.45, 1.0],
    [-0.1, 3.65], [0.55, 3.35], [1.25, 2.9], [1.85, 2.45],
    [3.15, -1.35], [3.2, -1.75],
  ];
  for (const [px, pz] of pathPoints) {
    const tile = new THREE.Mesh(tileGeo, mats.flagstone);
    tile.position.set(px, getTerrainHeight(px, pz) + 0.02, pz);
    tile.receiveShadow = true;
    group.add(tile);
  }

  // --- HANGING LANTERN POST ---
  const lanternPost = createLanternPost(mats);
  lanternPost.group.rotation.y = Math.PI * 0.25;
  placeOnTerrain(lanternPost.group, -1.15, 1.15, -0.02);

  // --- RUSTIC WOODEN FENCE NEAR WATERFALL ---
  const fence = createRusticFence(mats);
  fence.rotation.y = Math.PI * 0.28;
  placeOnTerrain(fence, 4.05, 3.45, -0.04);

  // --- HANGING ICICLES ON CENTRAL SUMMIT CLIFF FACE ---
  for (let i = 0; i < 6; i++) {
    const ix = -0.9 + i * 0.22;
    const iz = -0.35 - (i % 2) * 0.28;
    const icLen = 0.42 + (i % 3) * 0.22;
    const ic = new THREE.Mesh(
      new THREE.ConeGeometry(0.065, icLen, 6),
      mats.icicle
    );
    ic.rotation.x = Math.PI;
    ic.position.set(ix, getTerrainHeight(ix, iz) - 0.12 - icLen * 0.3, iz);
    group.add(ic);
  }

  // --- BIOLUMINESCENT MUSHROOM CLUSTERS ---
  const mushrooms: Array<[number, number, string, string, number, number]> = [
    [-2.55, 2.45, '#ff8ee2', '#d946ef', 3, 0.95],
    [-2.2, 2.95, '#66f6ff', '#06b6d4', 3, 0.8],
    [-3.1, 3.15, '#c48bff', '#9333ea', 2, 0.85],
    [-1.4, 4.2, '#66f6ff', '#06b6d4', 3, 0.9],
    [-2.2, -1.7, '#ff8ee2', '#d946ef', 3, 0.85],
    [1.8, -0.5, '#ff8ee2', '#d946ef', 3, 0.9],
    [2.1, -1.1, '#66f6ff', '#06b6d4', 3, 0.85],
    [2.3, -2.5, '#c48bff', '#9333ea', 3, 0.92],
    [1.3, 4.2, '#66f6ff', '#06b6d4', 3, 0.82],
    [3.85, 3.9, '#ff8ee2', '#d946ef', 2, 0.82],
    [0.2, 2.4, '#c48bff', '#9333ea', 2, 0.72],
  ];
  for (const [mx, mz, col, em, cnt, sc] of mushrooms) {
    placeOnTerrain(createMushroomCluster(col, em, cnt, sc), mx, mz, -0.02);
  }

  // --- GLOWING ICE CRYSTALS ---
  const crystalSpots: Array<[number, number, 'cyan' | 'lilac', number]> = [
    [-3.55, 1.45, 'cyan', 0.95],
    [-2.65, 1.15, 'lilac', 0.75],
    [2.45, -1.75, 'cyan', 0.9],
    [3.95, -0.85, 'cyan', 0.8],
    [0.95, 3.95, 'cyan', 0.72],
    [4.2, 1.6, 'cyan', 0.65],
    [-1.15, 3.8, 'lilac', 0.7],
  ];
  for (const [cx, cz, kind, sc] of crystalSpots) {
    placeOnTerrain(
      createCrystalCluster(kind === 'cyan' ? mats.crystalCyan : mats.crystalLilac, sc),
      cx,
      cz,
      -0.02
    );
  }

  // --- SNOW-CAPPED BOULDERS ---
  const boulderSpots: Array<[number, number, number]> = [
    [2.8, 3.8, 0.95],
    [0.15, 3.1, 0.72],
    [4.1, 0.4, 0.85],
    [-4.1, 2.6, 0.8],
    [-0.9, 1.9, 0.65],
    [1.4, -1.9, 0.78],
  ];
  boulderSpots.forEach(([bx, bz, sc], idx) => {
    placeOnTerrain(createBoulder(mats, sc, idx * 1.3), bx, bz, -0.06);
  });

  return {
    group,
    update: (elapsed: number) => {
      portal.vortex.update(elapsed);
      lanternPost.update(elapsed);
    },
    setPortalColor: (hex: string) => portal.vortex.setColor(hex),
    dispose: () => {
      group.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
        }
        if (child.userData.ownsLeafMat) {
          (child.userData.ownsLeafMat as THREE.Material).dispose();
        }
      });
      portal.vortex.dispose();
    },
  };
}
