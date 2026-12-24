import * as THREE from 'three';
import { DioramaTextures } from './textures';

export const ISLAND_HALF = 5.0; // Total island size: 10 x 10 units
export const BASE_BOTTOM_Y = -2.25;

// Deterministic heightfield for the three-tier mystic forest diorama
// Coordinate orientation for default camera at (+14, +11, +14):
//   -X, -Z = Rear/Top Summit Peak
//   -X, +Z = Left Terrace (Portal Arch)
//   +X, -Z = Right Terrace (Rune Circle)
//   +X, +Z = Front-Bottom Cutaway Corner
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function gaussian(
  x: number,
  z: number,
  cx: number,
  cz: number,
  rx: number,
  rz: number
): number {
  const dx = (x - cx) / rx;
  const dz = (z - cz) / rz;
  return Math.exp(-(dx * dx + dz * dz));
}

export function getTerrainHeight(x: number, z: number): number {
  // Base lower snow plateau
  let h = 0.55;

  // Gentle organic surface undulation
  h +=
    Math.sin(x * 0.65 + 0.4) * Math.cos(z * 0.62 - 0.3) * 0.1 +
    Math.sin((x + z) * 0.9) * 0.05;

  // Left mid terrace (Portal Arch side: -X, +Z)
  const leftMask = smoothstep(-0.3, -2.1, x) * smoothstep(-1.4, 0.5, z);
  h = Math.max(h, 0.55 + leftMask * 1.45);
  h += gaussian(x, z, -3.5, 2.0, 2.2, 2.6) * 0.25;

  // Front-left lower cliff step for small pine
  const flBump = gaussian(x, z, -2.1, 4.1, 1.5, 1.3) * 0.55;
  h += flBump;

  // Right terrace (Rune Circle side: +X, -Z)
  const rightMask = smoothstep(1.2, 2.7, x) * smoothstep(1.4, -0.5, z);
  h = Math.max(h, 0.55 + rightMask * 1.4);
  h += gaussian(x, z, 3.6, -2.2, 2.3, 2.4) * 0.2;

  // Dramatic rear-central Summit Peak (-X, -Z)
  const summitRidge =
    gaussian(x, z, -2.2, -2.1, 2.9, 2.7) * 3.6 +
    gaussian(x, z, -3.9, -1.0, 1.7, 1.8) * 1.9 +
    gaussian(x, z, -0.4, -3.3, 1.8, 1.6) * 1.75;
  h = Math.max(h, 0.55 + summitRidge);

  // Flatten the summit sanctuary top slightly so the hero tree & stairs sit cleanly
  const summitFlat = gaussian(x, z, -2.2, -2.2, 1.3, 1.25);
  h = THREE.MathUtils.lerp(h, 4.05, summitFlat * 0.55);

  // Flat central stair landing behind the portal
  const midLanding = gaussian(x, z, -1.6, 1.4, 1.2, 1.2);
  h = THREE.MathUtils.lerp(h, 1.85, midLanding * 0.62);

  // Flat right rune terrace landing
  const runeLanding = gaussian(x, z, 3.2, -2.0, 1.5, 1.5);
  h = THREE.MathUtils.lerp(h, 1.95, runeLanding * 0.72);

  // Carve central icy stream channel running under the arched bridge toward front-right waterfall (+X edge at z=2.2)
  const mainChannelDist = Math.abs(
    z - (0.35 + (x - 0.1) * 0.42 + Math.sin(x * 0.9) * 0.28)
  );
  if (x > -0.8 && x < 5.3) {
    const channelBlend = smoothstep(-0.8, 0.2, x);
    const carve = (1 - smoothstep(0.42, 1.32, mainChannelDist)) * channelBlend;
    h = THREE.MathUtils.lerp(h, -0.05, carve * 0.96);
  }

  // Central tranquil pond basin between summit cliff and bridge
  const pond = gaussian(x, z, 0.8, 0.6, 1.35, 1.3);
  h = THREE.MathUtils.lerp(h, -0.08, pond * 0.95);

  // Secondary front-left icy tributary carving out to +Z edge near x = -0.35
  const tribDist = Math.abs(x - (-0.25 + (z - 2.2) * 0.08));
  if (z > 1.8 && z < 5.3) {
    const tribBlend = smoothstep(1.8, 2.7, z);
    const carve = (1 - smoothstep(0.32, 0.95, tribDist)) * tribBlend;
    h = THREE.MathUtils.lerp(h, -0.04, carve * 0.92);
  }

  // Ensure front-right waterfall spout edge (x ≈ 5.0, z ≈ 2.2..3.1) stays cleanly open below water
  const wfLip = gaussian(x, z, 4.9, 2.5, 1.0, 0.95);
  h = THREE.MathUtils.lerp(h, -0.1, wfLip * 0.95);

  // Small snowy corner mound at front-right corner (x=3.9, z=3.9) so rune stone & mound frame waterfall
  h += gaussian(x, z, 3.6, 4.0, 1.4, 1.3) * 0.35;

  return Math.max(-0.15, h);
}

// Lower cutaway height of the soil/rock dividing line along the outer walls
function getSoilTopHeight(x: number, z: number): number {
  const terrainY = getTerrainHeight(x, z);
  const wave = Math.sin(x * 0.85 + z * 0.72) * 0.14;
  return Math.min(terrainY - 0.18, -0.35 + wave);
}

export interface IslandTerrain {
  group: THREE.Group;
  update: (elapsed: number) => void;
  dispose: () => void;
}

export function createIslandTerrain(
  textures: DioramaTextures
): IslandTerrain {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const soilMat = new THREE.MeshStandardMaterial({
    map: textures.earthColor,
    bumpMap: textures.earthBump,
    bumpScale: 0.08,
    roughness: 0.94,
    metalness: 0.02,
  });
  materials.push(soilMat);

  const cliffMat = new THREE.MeshStandardMaterial({
    map: textures.cliffColor,
    bumpMap: textures.cliffBump,
    bumpScale: 0.14,
    roughness: 0.86,
    metalness: 0.06,
    flatShading: true,
  });
  materials.push(cliffMat);

  // Top terrain material using vertex colors to blend crisp billowy snow with exposed cool blue cliff risers
  const terrainTopMat = new THREE.MeshStandardMaterial({
    map: textures.snowColor,
    bumpMap: textures.snowBump,
    bumpScale: 0.04,
    vertexColors: true,
    roughness: 0.56,
    metalness: 0.04,
  });
  materials.push(terrainTopMat);

  const snowRimMat = new THREE.MeshStandardMaterial({
    map: textures.snowColor,
    bumpMap: textures.snowBump,
    bumpScale: 0.035,
    color: new THREE.Color('#eef6ff'),
    roughness: 0.52,
    metalness: 0.04,
  });
  materials.push(snowRimMat);

  // 1. Sculpted Top Surface Mesh (high segment density for smooth cliffs + snow contours)
  const seg = 64;
  const topGeo = new THREE.PlaneGeometry(
    ISLAND_HALF * 2,
    ISLAND_HALF * 2,
    seg,
    seg
  );
  topGeo.rotateX(-Math.PI / 2);
  const topPos = topGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < topPos.count; i++) {
    const vx = topPos.getX(i);
    const vz = topPos.getZ(i);
    topPos.setY(i, getTerrainHeight(vx, vz));
  }
  topPos.needsUpdate = true;
  topGeo.computeVertexNormals();

  // Assign vertex colors: pillowy white-blue snow on flat tops, cool slate rock on steep faces, aqua tint near stream bed
  const topNorm = topGeo.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(topPos.count * 3);
  const colSnowTop = new THREE.Color('#f2f8ff');
  const colSnowShade = new THREE.Color('#bdd4ee');
  const colCliff = new THREE.Color('#4a5872');
  const colCliffDark = new THREE.Color('#2f3a50');
  const colStreamBed = new THREE.Color('#2c7fa1');
  const tempCol = new THREE.Color();

  for (let i = 0; i < topPos.count; i++) {
    const vx = topPos.getX(i);
    const vy = topPos.getY(i);
    const vz = topPos.getZ(i);
    const ny = topNorm.getY(i);

    if (vy < 0.28) {
      tempCol.copy(colStreamBed).lerp(colSnowShade, smoothstep(0.02, 0.28, vy));
    } else if (ny < 0.72) {
      const rockT = smoothstep(0.72, 0.36, ny);
      const shadeT = smoothstep(0.8, 3.6, vy);
      tempCol
        .copy(colSnowShade)
        .lerp(colCliff.clone().lerp(colCliffDark, shadeT * 0.35), rockT);
    } else {
      const highGlow = smoothstep(0.55, 4.0, vy);
      const rimShade = Math.sin(vx * 0.8) * Math.cos(vz * 0.8) * 0.5 + 0.5;
      tempCol.copy(colSnowShade).lerp(colSnowTop, 0.55 + rimShade * 0.25 + highGlow * 0.2);
    }
    colors[i * 3] = tempCol.r;
    colors[i * 3 + 1] = tempCol.g;
    colors[i * 3 + 2] = tempCol.b;
  }
  topGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometries.push(topGeo);

  const topMesh = new THREE.Mesh(topGeo, terrainTopMat);
  topMesh.receiveShadow = true;
  topMesh.castShadow = true;
  group.add(topMesh);

  // 2. Sculpted Cutaway Side Walls (Split visually into upper rocky cliff skirt + lower warm-brown earth strata)
  const buildSideWall = (
    samplePoint: (t: number) => [number, number],
    outwardNormal: [number, number]
  ) => {
    const wallSeg = 48;
    // Upper cliff band (from soilTopHeight up to terrainHeight)
    const cliffGeo = new THREE.BufferGeometry();
    const soilGeo = new THREE.BufferGeometry();
    const cPos: number[] = [];
    const cUv: number[] = [];
    const cIdx: number[] = [];
    const sPos: number[] = [];
    const sUv: number[] = [];
    const sIdx: number[] = [];

    for (let i = 0; i <= wallSeg; i++) {
      const t = i / wallSeg;
      const [wx, wz] = samplePoint(t);
      const ty = getTerrainHeight(wx, wz);
      const sy = getSoilTopHeight(wx, wz);

      // Add subtle rocky outward relief on cliff band
      const relief =
        Math.sin(t * Math.PI * 10 + wx * 0.4 + wz * 0.4) * 0.08 *
        smoothstep(-0.2, 1.5, ty - sy);

      // Upper cliff vertices (top then bottom)
      cPos.push(wx, ty, wz);
      cPos.push(
        wx + outwardNormal[0] * relief,
        sy,
        wz + outwardNormal[1] * relief
      );
      cUv.push(t * 2, ty * 0.45);
      cUv.push(t * 2, sy * 0.45);

      // Lower soil vertices (top then bottom with slight inward taper like a diorama block)
      const bottomTaper = 0.0;
      sPos.push(
        wx + outwardNormal[0] * (relief * 0.5),
        sy,
        wz + outwardNormal[1] * (relief * 0.5)
      );
      sPos.push(
        wx * (1 - bottomTaper),
        BASE_BOTTOM_Y + Math.sin(t * Math.PI) * -0.05,
        wz * (1 - bottomTaper)
      );
      sUv.push(t, 0.98);
      sUv.push(t, 0.02);

      if (i < wallSeg) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        cIdx.push(a, b, c, b, d, c);
        sIdx.push(a, b, c, b, d, c);
      }
    }

    cliffGeo.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3));
    cliffGeo.setAttribute('uv', new THREE.Float32BufferAttribute(cUv, 2));
    cliffGeo.setIndex(cIdx);
    cliffGeo.computeVertexNormals();
    geometries.push(cliffGeo);

    const cliffMesh = new THREE.Mesh(cliffGeo, cliffMat);
    cliffMesh.receiveShadow = true;
    cliffMesh.castShadow = true;
    group.add(cliffMesh);

    soilGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
    soilGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sUv, 2));
    soilGeo.setIndex(sIdx);
    soilGeo.computeVertexNormals();
    geometries.push(soilGeo);

    const soilMesh = new THREE.Mesh(soilGeo, soilMat);
    soilMesh.receiveShadow = true;
    soilMesh.castShadow = true;
    group.add(soilMesh);
  };

  // Correct winding for outward-facing side walls
  const H = ISLAND_HALF;
  buildSideWall((t) => [THREE.MathUtils.lerp(-H, H, t), H], [0, 1]); // +Z front-left face
  buildSideWall((t) => [H, THREE.MathUtils.lerp(H, -H, t)], [1, 0]); // +X front-right face
  buildSideWall((t) => [THREE.MathUtils.lerp(H, -H, t), -H], [0, -1]); // -Z back-right face
  buildSideWall((t) => [-H, THREE.MathUtils.lerp(-H, H, t)], [-1, 0]); // -X back-left face

  // Solid dark earth underside cap
  const bottomGeo = new THREE.PlaneGeometry(H * 2, H * 2);
  bottomGeo.rotateX(Math.PI / 2);
  geometries.push(bottomGeo);
  const bottomMesh = new THREE.Mesh(
    bottomGeo,
    new THREE.MeshStandardMaterial({ color: '#2b1b12', roughness: 1.0 })
  );
  materials.push(bottomMesh.material as THREE.Material);
  bottomMesh.position.y = BASE_BOTTOM_Y;
  group.add(bottomMesh);

  // 3. Thick Frosted Overhanging Snow Lip along the front-left (+Z) and front-right (+X) rims (matches diorama icing look!)
  const rimCurvePts: Array<[number, number]> = [];
  const addEdgeSnowPuffs = (
    sample: (t: number) => [number, number],
    skipCheck: (x: number, z: number) => boolean
  ) => {
    const puffGeo = new THREE.SphereGeometry(0.42, 12, 10);
    puffGeo.scale(1.15, 0.44, 0.9);
    geometries.push(puffGeo);
    const count = 24;
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const [px, pz] = sample(t);
      if (skipCheck(px, pz)) continue;
      const py = getTerrainHeight(px, pz);
      if (py < 0.25) continue;
      rimCurvePts.push([px, pz]);
      const mesh = new THREE.Mesh(puffGeo, snowRimMat);
      const jitter = Math.sin(i * 4.1) * 0.14;
      mesh.position.set(px, py - 0.06, pz);
      mesh.scale.set(
        0.78 + Math.abs(Math.sin(i * 2.7)) * 0.42,
        0.85 + Math.abs(Math.cos(i * 3.3)) * 0.55,
        0.85 + jitter
      );
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  };
  addEdgeSnowPuffs(
    (t) => [THREE.MathUtils.lerp(-H, H, t), H - 0.06],
    (x) => Math.abs(x + 0.1) < 0.72 // Leave front-left icy stream opening clear
  );
  addEdgeSnowPuffs(
    (t) => [H - 0.06, THREE.MathUtils.lerp(H, -H, t)],
    (_x, z) => z > 1.7 && z < 3.25 // Leave front-right waterfall cutaway clear
  );

  // 4. Sculpted Exposed Rocky Cliff Buttresses protruding cleanly around the central summit & flanks
  const cliffButtressSpecs = [
    { x: -0.9, z: -0.8, sx: 1.45, sy: 2.35, sz: 1.15, ry: 0.4 },
    { x: -0.1, z: -1.6, sx: 1.25, sy: 1.95, sz: 1.1, ry: 1.1 },
    { x: -3.2, z: 3.85, sx: 1.15, sy: 1.35, sz: 0.9, ry: -0.35 },
    { x: 3.7, z: 0.35, sx: 1.1, sy: 1.25, sz: 0.95, ry: 0.75 },
    { x: 4.1, z: -1.1, sx: 0.95, sy: 1.35, sz: 0.85, ry: 0.15 },
    { x: -4.2, z: 1.2, sx: 0.95, sy: 1.45, sz: 1.1, ry: 0.5 },
  ];
  const rockBaseGeo = new THREE.DodecahedronGeometry(1, 1);
  geometries.push(rockBaseGeo);
  for (const s of cliffButtressSpecs) {
    const rMesh = new THREE.Mesh(rockBaseGeo, cliffMat);
    const groundY = getTerrainHeight(s.x, s.z);
    rMesh.scale.set(s.sx, s.sy, s.sz);
    rMesh.position.set(s.x, Math.max(0.5, groundY - s.sy * 0.55), s.z);
    rMesh.rotation.set(0.08, s.ry, -0.05);
    rMesh.castShadow = true;
    rMesh.receiveShadow = true;
    group.add(rMesh);

    // Snow cap perched on top of buttress
    const capGeo = new THREE.SphereGeometry(s.sx * 0.76, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
    geometries.push(capGeo);
    const cap = new THREE.Mesh(capGeo, snowRimMat);
    cap.position.set(s.x, Math.max(0.5, groundY - s.sy * 0.55) + s.sy * 0.62, s.z);
    cap.scale.set(1.0, 0.42, (s.sz / s.sx) * 0.98);
    cap.receiveShadow = true;
    group.add(cap);
  }

  // 5. Glacial Water Surface + Translucent Scrolling Ice Cutaway Falls
  const waterTex = textures.waterSurfaceColor;
  const waterMat = new THREE.MeshPhysicalMaterial({
    map: waterTex,
    color: new THREE.Color('#6fe6ff'),
    emissive: new THREE.Color('#13587a'),
    emissiveIntensity: 0.42,
    roughness: 0.14,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.88,
  });
  materials.push(waterMat);

  // Main continuous icy water plane covering central pond, stream under bridge, and both edge exits
  const waterPlaneGeo = new THREE.PlaneGeometry(6.65, 5.88, 24, 24);
  waterPlaneGeo.rotateX(-Math.PI / 2);
  geometries.push(waterPlaneGeo);
  const waterMesh = new THREE.Mesh(waterPlaneGeo, waterMat);
  waterMesh.position.set(1.66, 0.3, 2.04);
  waterMesh.receiveShadow = true;
  waterMesh.userData.landmarkId = 'waterfall';
  group.add(waterMesh);

  // Front-right dramatic frozen/flowing Waterfall Cutaway Block (visible on +X face near corner)
  const fallTex = textures.iceCutawayColor;
  const fallMat = new THREE.MeshPhysicalMaterial({
    map: fallTex,
    color: new THREE.Color('#7cf0ff'),
    emissive: new THREE.Color('#146a94'),
    emissiveIntensity: 0.52,
    roughness: 0.12,
    metalness: 0.08,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.9,
  });
  materials.push(fallMat);

  const waterfallGeo = new THREE.BoxGeometry(0.45, 2.45, 1.55, 2, 12, 6);
  geometries.push(waterfallGeo);
  const waterfallMesh = new THREE.Mesh(waterfallGeo, fallMat);
  waterfallMesh.position.set(H - 0.12, -0.92, 2.52);
  waterfallMesh.userData.landmarkId = 'waterfall';
  group.add(waterfallMesh);

  // Frosted white foam crest along the waterfall lip
  const foamMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#eefcff'),
    emissive: new THREE.Color('#42b8e8'),
    emissiveIntensity: 0.25,
    roughness: 0.45,
  });
  materials.push(foamMat);
  const foamGeo = new THREE.CylinderGeometry(0.16, 0.18, 1.55, 12);
  foamGeo.rotateX(Math.PI / 2);
  geometries.push(foamGeo);
  const foamLip = new THREE.Mesh(foamGeo, foamMat);
  foamLip.position.set(H + 0.06, 0.28, 2.52);
  group.add(foamLip);

  // Small splashing pool disk right at the bottom edge of the waterfall cutaway
  const poolBaseGeo = new THREE.BoxGeometry(0.65, 0.25, 1.65);
  geometries.push(poolBaseGeo);
  const poolBase = new THREE.Mesh(poolBaseGeo, fallMat);
  poolBase.position.set(H + 0.1, -2.08, 2.52);
  group.add(poolBase);

  // Front-left icy stream cutaway slice (visible on +Z face)
  const leftIceGeo = new THREE.BoxGeometry(1.38, 0.92, 0.4);
  geometries.push(leftIceGeo);
  const leftIceMesh = new THREE.Mesh(leftIceGeo, fallMat);
  leftIceMesh.position.set(-0.08, -0.16, H - 0.12);
  group.add(leftIceMesh);

  const leftFoam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.14, 1.38, 10).rotateZ(Math.PI / 2),
    foamMat
  );
  geometries.push(leftFoam.geometry);
  leftFoam.position.set(-0.08, 0.28, H + 0.05);
  group.add(leftFoam);

  return {
    group,
    update: (elapsed: number) => {
      // Gently animate icy caustics & downward waterfall shimmer
      waterTex.offset.x = (elapsed * 0.03) % 1;
      waterTex.offset.y = (elapsed * 0.025) % 1;
      fallTex.offset.y = (elapsed * 0.18) % 1;
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
