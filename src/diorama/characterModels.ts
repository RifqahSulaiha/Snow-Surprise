import * as THREE from 'three';
import { GuardianId, HeroId, getHeroById } from '../game/characters';

export type CharacterAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'action'
  | 'shoot'
  | 'telegraph'
  | 'attack'
  | 'vulnerable'
  | 'defeat'
  | 'death-crush'
  | 'death-blast'
  | 'death-fall'
  | 'celebrate';

export type FaceExpression =
  | 'neutral'
  | 'happy'
  | 'wink'
  | 'surprised'
  | 'determined'
  | 'laugh'
  | 'cool';

export interface AnimatedRig {
  group: THREE.Group;
  update: (elapsed: number, state: CharacterAnimState, moveSpeed?: number) => void;
  setShieldVisible?: (visible: boolean) => void;
  triggerReaction?: () => FaceExpression;
  dispose: () => void;
}

// =============== PROCEDURAL PBR TEXTURES FOR REALISTIC GARMENTS & GEAR ===============

function createQuiltedFabricTexture(
  baseHex: string,
  stitchHex: string,
  trimHex?: string
): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const s = 256;
  const cc = document.createElement('canvas');
  cc.width = s;
  cc.height = s;
  const c = cc.getContext('2d')!;

  const bc = document.createElement('canvas');
  bc.width = s;
  bc.height = s;
  const b = bc.getContext('2d')!;

  c.fillStyle = baseHex;
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#a0a0a0';
  b.fillRect(0, 0, s, s);

  const step = 32;
  c.strokeStyle = stitchHex;
  c.lineWidth = 2.5;
  b.strokeStyle = '#383838';
  b.lineWidth = 4;

  for (let i = -s; i < s * 2; i += step) {
    c.beginPath();
    c.moveTo(i, 0);
    c.lineTo(i + s, s);
    c.moveTo(i + s, 0);
    c.lineTo(i, s);
    c.stroke();

    b.beginPath();
    b.moveTo(i, 0);
    b.lineTo(i + s, s);
    b.moveTo(i + s, 0);
    b.lineTo(i, s);
    b.stroke();
  }

  // Soft fabric weave variation
  for (let y = 0; y < s; y += 4) {
    c.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)';
    c.fillRect(0, y, s, 2);
  }

  if (trimHex) {
    c.fillStyle = trimHex;
    c.fillRect(0, s - 18, s, 10);
  }

  const map = new THREE.CanvasTexture(cc);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const bump = new THREE.CanvasTexture(bc);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  return { map, bump };
}

function createEmbroideredCloakTexture(
  baseHex: string,
  embroideryHex: string,
  accentHex?: string
): THREE.CanvasTexture {
  const s = 256;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const c = canvas.getContext('2d')!;

  const g = c.createLinearGradient(0, 0, 0, s);
  g.addColorStop(0, baseHex);
  g.addColorStop(1, '#182b4d');
  c.fillStyle = g;
  c.fillRect(0, 0, s, s);

  // Delicate frost scrollwork along bottom hem
  c.strokeStyle = embroideryHex;
  c.lineWidth = 3;
  for (let x = 0; x < s; x += 32) {
    c.beginPath();
    c.arc(x + 16, s - 34, 10, Math.PI, 0);
    c.moveTo(x + 6, s - 34);
    c.lineTo(x + 16, s - 18);
    c.lineTo(x + 26, s - 34);
    c.stroke();
  }
  c.strokeRect(0, s - 52, s, 3);
  if (accentHex) {
    c.fillStyle = accentHex;
    c.fillRect(0, s - 16, s, 8);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createLeatherTexture(baseHex = '#624231'): THREE.CanvasTexture {
  const s = 128;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const c = canvas.getContext('2d')!;
  c.fillStyle = baseHex;
  c.fillRect(0, 0, s, s);

  for (let i = 0; i < 90; i++) {
    c.fillStyle = i % 2 === 0 ? 'rgba(255,215,180,0.05)' : 'rgba(20,10,5,0.1)';
    c.fillRect((i * 37) % s, (i * 53) % s, 10, 6);
  }
  // Subtle stitch edge
  c.strokeStyle = 'rgba(220,190,150,0.3)';
  c.setLineDash([4, 4]);
  c.lineWidth = 2;
  c.strokeRect(6, 6, s - 12, s - 12);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createFurTexture(): THREE.CanvasTexture {
  const s = 128;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#dde6f0';
  c.fillRect(0, 0, s, s);
  for (let i = 0; i < 240; i++) {
    const x = (i * 29) % s;
    const y = (i * 47) % s;
    c.strokeStyle = i % 3 === 0 ? 'rgba(255,255,255,0.65)' : 'rgba(130,145,170,0.35)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + ((i % 5) - 2) * 3, y + 10);
    c.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createRuneAxeTexture(): THREE.CanvasTexture {
  const s = 128;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const c = canvas.getContext('2d')!;
  const g = c.createLinearGradient(0, 0, s, s);
  g.addColorStop(0, '#a8fbff');
  g.addColorStop(0.5, '#38d9f5');
  g.addColorStop(1, '#187ca8');
  c.fillStyle = g;
  c.fillRect(0, 0, s, s);

  c.strokeStyle = '#ffffff';
  c.lineWidth = 4;
  c.shadowColor = '#66ffff';
  c.shadowBlur = 10;
  // Carved runes along the frost blade
  c.beginPath();
  c.moveTo(28, 36);
  c.lineTo(44, 58);
  c.lineTo(28, 82);
  c.moveTo(64, 28);
  c.lineTo(64, 96);
  c.moveTo(52, 46);
  c.lineTo(64, 34);
  c.lineTo(76, 46);
  c.moveTo(96, 36);
  c.lineTo(84, 62);
  c.lineTo(98, 88);
  c.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPlaidTexture(): THREE.CanvasTexture {
  const s = 64;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#4c5980';
  c.fillRect(0, 0, s, s);
  c.fillStyle = 'rgba(167, 139, 250, 0.55)';
  c.fillRect(0, 12, s, 10);
  c.fillRect(12, 0, 10, s);
  c.fillStyle = 'rgba(56, 212, 224, 0.45)';
  c.fillRect(0, 38, s, 6);
  c.fillRect(38, 0, 6, s);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeMat(
  color: string,
  roughness = 0.65,
  metalness = 0.05,
  emissive = '#000000',
  emissiveIntensity = 0
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness,
    metalness,
    emissive: new THREE.Color(emissive),
    emissiveIntensity,
  });
}

function disposeGroup(
  group: THREE.Group,
  extraMats: THREE.Material[],
  extraTex: THREE.Texture[]
) {
  const seenGeo = new Set<THREE.BufferGeometry>();
  const seenMat = new Set<THREE.Material>(extraMats);
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      seenGeo.add(child.geometry);
      if (Array.isArray(child.material)) {
        child.material.forEach((m) => seenMat.add(m));
      } else {
        seenMat.add(child.material);
      }
    }
  });
  seenGeo.forEach((g) => g.dispose());
  seenMat.forEach((m) => m.dispose());
  extraTex.forEach((t) => t.dispose());
}

// Reusable expedition backpack matching all 4 turnaround sheets (stitched pack, flap pouch, canteen, rolled bedroll)
function buildExpeditionBackpack(
  leatherMat: THREE.Material,
  bedrollMat: THREE.Material,
  metalMat: THREE.Material
): THREE.Group {
  const pack = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 0.22), leatherMat);
  body.castShadow = true;
  pack.add(body);

  // Outer pocket pouch
  const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.09), leatherMat);
  pouch.position.set(0, -0.09, -0.14);
  pack.add(pouch);

  // Top flap & brass buckles
  const flap = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.14, 0.25), leatherMat);
  flap.position.set(0, 0.16, -0.02);
  pack.add(flap);

  for (const sx of [-0.11, 0.11]) {
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.04), metalMat);
    buckle.position.set(sx, 0.08, -0.15);
    pack.add(buckle);
  }

  // Rolled slate bedroll strapped across top of pack
  const roll = new THREE.Mesh(
    new THREE.CylinderGeometry(0.105, 0.105, 0.5, 14).rotateZ(Math.PI / 2),
    bedrollMat
  );
  roll.position.set(0, 0.28, -0.02);
  roll.castShadow = true;
  pack.add(roll);

  // Leather straps around bedroll
  for (const sx of [-0.15, 0.15]) {
    const strap = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.018, 6, 14).rotateY(Math.PI / 2),
      leatherMat
    );
    strap.position.set(sx, 0.28, -0.02);
    pack.add(strap);
  }

  // Side canteen pouch
  const canteen = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.075, 0.22, 10),
    leatherMat
  );
  canteen.position.set(0.24, -0.02, -0.02);
  pack.add(canteen);

  return pack;
}

// Reusable ornate glowing cyan snowflake lantern matching Lyra, Kael, and Torin!
function buildFrostLantern(metalMat: THREE.Material, glassMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(
    new THREE.TorusGeometry(0.075, 0.014, 6, 12, Math.PI),
    metalMat
  );
  handle.position.y = 0.2;
  g.add(handle);

  const topCap = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.09, 6), metalMat);
  topCap.position.y = 0.15;
  g.add(topCap);

  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.068, 0.2, 6), glassMat);
  glass.position.y = 0.02;
  g.add(glass);

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.1, 0.055, 6), metalMat);
  base.position.y = -0.1;
  g.add(base);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.22, 0.018), metalMat);
    bar.position.set(Math.cos(a) * 0.08, 0.02, Math.sin(a) * 0.08);
    g.add(bar);
  }

  return g;
}

interface FaceControls {
  leftEye: THREE.Group;
  rightEye: THREE.Group;
  leftIris: THREE.Group;
  rightIris: THREE.Group;
  leftLid: THREE.Mesh;
  rightLid: THREE.Mesh;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  mouthGroup: THREE.Group;
  mouthInner: THREE.Mesh;
  leftLipCorner: THREE.Mesh;
  rightLipCorner: THREE.Mesh;
  leftCheekMat: THREE.MeshBasicMaterial;
  rightCheekMat: THREE.MeshBasicMaterial;
  baseBrowY: number;
  baseLipColor: string;
}

// Sculpted realistic human-proportioned head with expressive articulated facial features
function buildRealisticHead(
  skinMat: THREE.Material,
  irisColor: string,
  lipColor: string,
  browColor: string,
  scar: boolean
): { head: THREE.Group; face: FaceControls } {
  const head = new THREE.Group();
  // Oval cranial base with soft cheek fullness & subtle jaw narrowing
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.175, 24, 20), skinMat);
  skull.scale.set(0.93, 1.07, 0.98);
  skull.castShadow = true;
  head.add(skull);

  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.132, 18, 14), skinMat);
  jaw.scale.set(0.89, 0.84, 0.84);
  jaw.position.set(0, -0.092, 0.04);
  head.add(jaw);

  // Subtle nose bridge & rounded tip
  const noseBridge = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.056, 0.036), skinMat);
  noseBridge.position.set(0, 0.002, 0.162);
  noseBridge.rotation.x = -0.22;
  head.add(noseBridge);

  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), skinMat);
  noseTip.scale.set(1.1, 0.86, 0.95);
  noseTip.position.set(0, -0.024, 0.181);
  head.add(noseTip);

  // Rosy cold-kissed cheeks that warm up during happy/wink/laugh reactions
  const leftCheekMat = new THREE.MeshBasicMaterial({
    color: '#e8797b',
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const rightCheekMat = leftCheekMat.clone();
  for (const [sx, mat] of [
    [-0.088, leftCheekMat],
    [0.088, rightCheekMat],
  ] as const) {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.032, 14), mat);
    cheek.position.set(sx, -0.032, 0.156);
    cheek.rotation.y = sx < 0 ? -0.42 : 0.42;
    cheek.scale.set(1.25, 0.72, 1);
    head.add(cheek);
  }

  // Ears with subtle inner shape
  for (const sx of [-0.158, 0.158]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 10), skinMat);
    ear.scale.set(0.48, 1.18, 0.78);
    ear.position.set(sx, -0.01, -0.01);
    head.add(ear);
  }

  // Layered realistic eyes (sclera + moving iris/pupil/dual catchlights + lashline + blinking eyelid)
  const scleraMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.18 });
  const irisMat = new THREE.MeshStandardMaterial({ color: irisColor, roughness: 0.15, metalness: 0.08 });
  const pupilMat = new THREE.MeshBasicMaterial({ color: '#090d16' });
  const glintMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const lashMat = new THREE.MeshBasicMaterial({ color: '#1a151c' });
  const browMat = new THREE.MeshStandardMaterial({ color: browColor, roughness: 0.78 });
  const lipMat = new THREE.MeshStandardMaterial({ color: lipColor, roughness: 0.44 });
  const mouthCavityMat = new THREE.MeshBasicMaterial({ color: '#4d1924' });

  const makeEye = (sx: number) => {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(sx, 0.02, 0.145);

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.032, 14, 12), scleraMat);
    sclera.scale.set(1.08, 0.84, 0.56);
    eyeGroup.add(sclera);

    const irisGroup = new THREE.Group();
    irisGroup.position.set(0, 0, 0.018);

    const iris = new THREE.Mesh(new THREE.CircleGeometry(0.019, 14), irisMat);
    irisGroup.add(iris);

    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.0105, 12), pupilMat);
    pupil.position.z = 0.002;
    irisGroup.add(pupil);

    const glint = new THREE.Mesh(new THREE.CircleGeometry(0.0055, 8), glintMat);
    glint.position.set(0.0065, 0.007, 0.004);
    irisGroup.add(glint);

    const glint2 = new THREE.Mesh(new THREE.CircleGeometry(0.0028, 6), glintMat);
    glint2.position.set(-0.006, -0.0055, 0.004);
    irisGroup.add(glint2);

    eyeGroup.add(irisGroup);

    // Curved upper lashline for clearer expression reading
    const lash = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.0085, 0.016), lashMat);
    lash.position.set(0, 0.024, 0.014);
    eyeGroup.add(lash);

    // Animated skin-colored upper eyelid for natural blinks & winks
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.056, 0.024), skinMat);
    lid.position.set(0, 0.028, 0.013);
    lid.scale.y = 0.06;
    eyeGroup.add(lid);

    head.add(eyeGroup);
    return { eyeGroup, irisGroup, lid };
  };

  const left = makeEye(-0.056);
  const right = makeEye(0.056);

  // Articulated 3D eyebrows
  const baseBrowY = 0.068;
  const leftBrow = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.018, 0.022), browMat);
  leftBrow.position.set(-0.056, baseBrowY, 0.15);
  leftBrow.rotation.z = 0.07;
  head.add(leftBrow);

  const rightBrow = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.018, 0.022), browMat);
  rightBrow.position.set(0.056, baseBrowY, 0.15);
  rightBrow.rotation.z = -0.07;
  head.add(rightBrow);

  // Expressive articulated mouth (center lip, upturned corners, expandable inner cavity)
  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(0, -0.076, 0.148);

  const lips = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.015, 0.022), lipMat);
  mouthGroup.add(lips);

  const leftLipCorner = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.012, 0.02), lipMat);
  leftLipCorner.position.set(-0.032, 0.002, -0.002);
  mouthGroup.add(leftLipCorner);

  const rightLipCorner = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.012, 0.02), lipMat);
  rightLipCorner.position.set(0.032, 0.002, -0.002);
  mouthGroup.add(rightLipCorner);

  const mouthInner = new THREE.Mesh(new THREE.CircleGeometry(0.025, 14), mouthCavityMat);
  mouthInner.position.set(0, -0.002, 0.008);
  mouthInner.scale.set(1.0, 0.01, 1.0);
  mouthGroup.add(mouthInner);

  head.add(mouthGroup);

  if (scar) {
    const scarMat = new THREE.MeshBasicMaterial({ color: '#c4867d' });
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.085, 0.012), scarMat);
    mark.position.set(0.088, -0.025, 0.145);
    mark.rotation.z = 0.25;
    head.add(mark);
  }

  return {
    head,
    face: {
      leftEye: left.eyeGroup,
      rightEye: right.eyeGroup,
      leftIris: left.irisGroup,
      rightIris: right.irisGroup,
      leftLid: left.lid,
      rightLid: right.lid,
      leftBrow,
      rightBrow,
      mouthGroup,
      mouthInner,
      leftLipCorner,
      rightLipCorner,
      leftCheekMat,
      rightCheekMat,
      baseBrowY,
      baseLipColor: lipColor,
    },
  };
}

// ======================= ALL 4 EXACT TURNAROUND HEROES =======================

export function createHeroModel(heroId: HeroId): AnimatedRig {
  const def = getHeroById(heroId);
  const group = new THREE.Group();
  const root = new THREE.Group();
  group.add(root);

  const extraTex: THREE.Texture[] = [];
  const extraMats: THREE.Material[] = [];

  const leatherTex = createLeatherTexture(
    heroId === 'vex' ? '#5e4032' : heroId === 'torin' ? '#593e30' : '#6e4933'
  );
  const furTex = createFurTexture();
  extraTex.push(leatherTex, furTex);

  const leatherMat = new THREE.MeshStandardMaterial({
    map: leatherTex,
    roughness: 0.72,
    metalness: 0.08,
  });
  const darkPantMat = makeMat(
    heroId === 'vex' ? '#363942' : heroId === 'torin' ? '#32363f' : '#3a3b47',
    0.84,
    0.04
  );
  const furMat = new THREE.MeshStandardMaterial({
    map: furTex,
    color: heroId === 'torin' ? '#c8ccd4' : '#edf4fb',
    roughness: 0.92,
    metalness: 0.0,
  });
  const skinMat = makeMat(
    heroId === 'lyra' ? '#d8a586' : heroId === 'torin' ? '#d49f80' : '#e6b89c',
    0.6,
    0.02
  );
  const steelMat = makeMat('#8d99ae', 0.28, 0.85);
  const bedrollMat = makeMat('#6b7280', 0.86, 0.02);
  const lanternGlassMat = new THREE.MeshStandardMaterial({
    color: '#a8faff',
    emissive: '#38f2ff',
    emissiveIntensity: 1.9,
    roughness: 0.12,
  });

  extraMats.push(leatherMat, darkPantMat, furMat, skinMat, steelMat, bedrollMat, lanternGlassMat);

  // Character-specific garment materials matching turnaround sheets
  let jacketMat: THREE.MeshStandardMaterial;
  let cloakMat: THREE.MeshStandardMaterial | null = null;
  if (heroId === 'vex') {
    const q = createQuiltedFabricTexture('#3a5763', '#23363f', '#a63649');
    extraTex.push(q.map, q.bump);
    jacketMat = new THREE.MeshStandardMaterial({
      map: q.map,
      bumpMap: q.bump,
      bumpScale: 0.025,
      roughness: 0.72,
      metalness: 0.06,
    });
  } else if (heroId === 'lyra') {
    const emb = createEmbroideredCloakTexture('#2c5da3', '#dbeeff', '#5090d4');
    extraTex.push(emb);
    jacketMat = makeMat('#42566e', 0.76, 0.04);
    cloakMat = new THREE.MeshStandardMaterial({
      map: emb,
      roughness: 0.78,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    extraMats.push(cloakMat);
  } else if (heroId === 'kael') {
    const emb = createEmbroideredCloakTexture('#4c598f', '#d5c7ff', '#8b7ec9');
    extraTex.push(emb);
    jacketMat = new THREE.MeshStandardMaterial({
      map: emb,
      roughness: 0.76,
      metalness: 0.04,
    });
  } else {
    const emb = createEmbroideredCloakTexture('#384a59', '#b08962', '#6b533b');
    extraTex.push(emb);
    jacketMat = new THREE.MeshStandardMaterial({
      map: emb,
      roughness: 0.8,
      metalness: 0.06,
    });
    cloakMat = new THREE.MeshStandardMaterial({
      color: '#344554',
      roughness: 0.84,
      side: THREE.DoubleSide,
    });
    extraMats.push(cloakMat);
  }
  extraMats.push(jacketMat);

  // Subtle grounded contact shadow
  const shadowMat = new THREE.MeshBasicMaterial({
    color: '#040814',
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  extraMats.push(shadowMat);
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.46, 20).rotateX(-Math.PI / 2),
    shadowMat
  );
  shadow.position.y = 0.015;
  group.add(shadow);

  // Realistic proportions scale per character
  const bodyScaleX = heroId === 'torin' ? 1.14 : heroId === 'vex' ? 0.98 : 0.96;
  const bodyHeightScale = heroId === 'torin' ? 1.04 : heroId === 'lyra' ? 0.98 : 1.0;

  // 1. Legs + Snow-Dusted Buckled Leather Boots (grounded cleanly at y = 0)
  const buildLeg = (side: number) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.145, 0.78, 0);

    // Thigh & trouser
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.32, 6, 12), darkPantMat);
    thigh.position.y = -0.18;
    thigh.castShadow = true;
    leg.add(thigh);

    // Knee guard for Vex!
    if (heroId === 'vex') {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), leatherMat);
      pad.scale.set(0.95, 1.05, 0.72);
      pad.position.set(0, -0.35, 0.075);
      leg.add(pad);
      const rivet = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.04), steelMat);
      rivet.position.set(0, -0.35, 0.14);
      leg.add(rivet);
    }

    // Boot shaft
    const bootShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.088, 0.36, 12),
      leatherMat
    );
    bootShaft.position.y = -0.54;
    bootShaft.castShadow = true;
    leg.add(bootShaft);

    // Fur cuff on boots for Lyra, Kael, Torin
    if (heroId !== 'vex') {
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.036, 8, 14), furMat);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = -0.37;
      leg.add(cuff);
    }

    // Buckled leather strap
    const strap = new THREE.Mesh(
      new THREE.TorusGeometry(0.092, 0.015, 6, 12),
      steelMat
    );
    strap.rotation.x = Math.PI / 2;
    strap.position.y = -0.52;
    leg.add(strap);

    // Boot foot + tread sole
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.27), leatherMat);
    foot.position.set(0, -0.72, 0.06);
    foot.castShadow = true;
    leg.add(foot);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.035, 0.285), darkPantMat);
    sole.position.set(0, -0.765, 0.06);
    leg.add(sole);

    return leg;
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  root.add(leftLeg, rightLeg);

  // 2. Sculpted Torso, Tailored Coat Skirt, Waist Belt & Cross-body Satchel Strap
  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = 0.78;

  // Tailored upper chest
  const chestPts = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.22, 0.02),
    new THREE.Vector2(0.2, 0.18),
    new THREE.Vector2(0.27 * bodyScaleX, 0.48),
    new THREE.Vector2(0.22 * bodyScaleX, 0.6),
    new THREE.Vector2(0.01, 0.62),
  ];
  const chest = new THREE.Mesh(new THREE.LatheGeometry(chestPts, 18), jacketMat);
  chest.scale.z = 0.76;
  chest.castShadow = true;
  chest.receiveShadow = true;
  torsoGroup.add(chest);

  // Lower coat skirt / flared winter hem
  const skirt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.31, 0.36, 16),
    jacketMat
  );
  skirt.scale.z = 0.78;
  skirt.position.y = -0.05;
  skirt.castShadow = true;
  torsoGroup.add(skirt);

  // Thick fur hem trim on coat skirt
  const hemFur = new THREE.Mesh(
    new THREE.TorusGeometry(0.3, 0.042, 8, 18),
    furMat
  );
  hemFur.rotation.x = Math.PI / 2;
  hemFur.scale.set(1.0, 0.8, 1.0);
  hemFur.position.y = -0.22;
  torsoGroup.add(hemFur);

  // Thick leather waist belt + silver buckle + hip pouches
  const belt = new THREE.Mesh(
    new THREE.TorusGeometry(0.23, 0.032, 8, 18),
    leatherMat
  );
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1.0, 0.8, 1.0);
  belt.position.y = 0.08;
  torsoGroup.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.04), steelMat);
  buckle.position.set(0, 0.08, 0.195);
  torsoGroup.add(buckle);

  // Dual hip pouches / satchel
  const pouchL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.1), leatherMat);
  pouchL.position.set(-0.24, 0.02, 0.06);
  pouchL.rotation.y = -0.35;
  torsoGroup.add(pouchL);

  const pouchR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.09), leatherMat);
  pouchR.position.set(0.23, 0.02, 0.07);
  pouchR.rotation.y = 0.35;
  torsoGroup.add(pouchR);

  // Cross-body leather satchel strap
  const xStrap = new THREE.Mesh(
    new THREE.TorusGeometry(0.29, 0.022, 6, 20),
    leatherMat
  );
  xStrap.position.set(0, 0.32, 0.02);
  xStrap.rotation.y = 0.25;
  xStrap.rotation.z = 0.72;
  xStrap.scale.set(0.95, 1.15, 0.76);
  torsoGroup.add(xStrap);

  // Fluffy fur collar framing the neck
  const collarFur = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.055, 8, 18), furMat);
  collarFur.rotation.x = Math.PI / 2;
  collarFur.position.set(0, 0.57, 0.01);
  torsoGroup.add(collarFur);

  // Flowing scarf for Kael / Vex
  if (heroId === 'kael') {
    const plaid = createPlaidTexture();
    extraTex.push(plaid);
    const scarfMat = new THREE.MeshStandardMaterial({ map: plaid, roughness: 0.85 });
    extraMats.push(scarfMat);
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.048, 8, 16), scarfMat);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.set(0, 0.59, 0.01);
    torsoGroup.add(scarf);
  }

  // Flowing hooded royal-blue Cloak (Lyra) or dark longcoat cape (Torin)
  let capePivot: THREE.Group | null = null;
  if (cloakMat) {
    capePivot = new THREE.Group();
    capePivot.position.set(0, 0.56, -0.06);
    const capeGeo = new THREE.CylinderGeometry(
      0.24,
      heroId === 'lyra' ? 0.58 : 0.48,
      heroId === 'lyra' ? 1.05 : 1.18,
      16,
      1,
      true,
      Math.PI * 0.58,
      Math.PI * 0.84
    );
    const cape = new THREE.Mesh(capeGeo, cloakMat);
    cape.position.y = -0.52;
    cape.castShadow = true;
    capePivot.add(cape);

    // Shoulder mantle cap for Lyra's ornate blue cape
    if (heroId === 'lyra') {
      const mantle = new THREE.Mesh(
        new THREE.ConeGeometry(0.46, 0.28, 18, 1, true),
        cloakMat
      );
      mantle.position.set(0, -0.08, 0.04);
      capePivot.add(mantle);
      const mantleTrim = new THREE.Mesh(
        new THREE.TorusGeometry(0.45, 0.04, 8, 22),
        furMat
      );
      mantleTrim.rotation.x = Math.PI / 2;
      mantleTrim.position.set(0, -0.21, 0.04);
      capePivot.add(mantleTrim);

      // Ornate silver Nordic clasp on collarbone
      const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.04), steelMat);
      clasp.position.set(0, 0.52, 0.2);
      torsoGroup.add(clasp);
    }
    torsoGroup.add(capePivot);
  }

  // Coiled Hemp Rope & Steel Carabiner on Torin's belt!
  if (heroId === 'torin') {
    const ropeMat = makeMat('#9c8664', 0.92, 0.02);
    extraMats.push(ropeMat);
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.028, 8, 16), ropeMat);
    coil.position.set(0.24, 0.0, 0.14);
    coil.rotation.y = 0.55;
    torsoGroup.add(coil);

    const coil2 = coil.clone();
    coil2.scale.setScalar(0.82);
    coil2.position.set(0.25, -0.02, 0.16);
    torsoGroup.add(coil2);

    const biner = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.01, 6, 12), steelMat);
    biner.position.set(-0.08, 0.0, 0.22);
    torsoGroup.add(biner);
  }

  // 3. Stitched Leather Expedition Backpack on back of ALL 4 characters
  const backpack = buildExpeditionBackpack(leatherMat, bedrollMat, steelMat);
  backpack.position.set(0, 0.34, -0.26);
  torsoGroup.add(backpack);

  // Pack Signature Tools:
  let floatingProp: THREE.Object3D | null = null;
  if (heroId === 'torin') {
    // Steel Ice Pickaxe strapped diagonally across Torin's pack!
    const pick = new THREE.Group();
    pick.position.set(0.22, 0.38, -0.34);
    pick.rotation.z = -0.2;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.85, 8), leatherMat);
    pick.add(shaft);
    const headBar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.055, 0.055), steelMat);
    headBar.position.set(-0.05, 0.4, 0);
    headBar.rotation.z = 0.16;
    pick.add(headBar);
    torsoGroup.add(pick);
  }

  // 4. Articulated Arms + Leather Pauldrons (Vex) + Cuffed Gauntlets + Signature Held Items
  const buildArm = (side: number) => {
    const arm = new THREE.Group();
    arm.position.set(side * (0.29 * bodyScaleX), 0.48, 0);

    // Layered leather shoulder pauldrons for Vex!
    if (heroId === 'vex') {
      const p1 = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
        leatherMat
      );
      p1.position.set(side * 0.02, 0.02, 0);
      p1.rotation.z = -side * 0.45;
      p1.castShadow = true;
      arm.add(p1);
      const p2 = p1.clone();
      p2.scale.setScalar(0.82);
      p2.position.set(side * 0.06, -0.09, 0);
      arm.add(p2);
    }

    const sleeve = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.078, 0.24, 6, 10),
      heroId === 'vex' ? makeMat('#cdd5df', 0.8, 0.02) : jacketMat
    );
    sleeve.position.y = -0.15;
    sleeve.castShadow = true;
    arm.add(sleeve);

    // Leather bracer / gauntlet cuff
    const bracer = new THREE.Mesh(
      new THREE.CylinderGeometry(0.076, 0.066, 0.24, 10),
      leatherMat
    );
    bracer.position.y = -0.37;
    bracer.castShadow = true;
    arm.add(bracer);

    // Fur cuff on wrists (Lyra, Kael, Torin)
    if (heroId !== 'vex') {
      const wFur = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.03, 6, 12), furMat);
      wFur.rotation.x = Math.PI / 2;
      wFur.position.y = -0.27;
      arm.add(wFur);
    }

    // Gloved hand / mitten
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), leatherMat);
    hand.position.y = -0.5;
    arm.add(hand);

    return arm;
  };
  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);
  torsoGroup.add(leftArm, rightArm);

  // Signature Handheld Items matching the 3/4 Turnaround Poses!
  if (heroId === 'lyra' || heroId === 'torin') {
    const lantern = buildFrostLantern(steelMat, lanternGlassMat);
    lantern.position.set(0, -0.62, 0.08);
    leftArm.add(lantern);
    floatingProp = lantern;
  } else if (heroId === 'vex') {
    // Glowing Nordic Rune-Carved Frost Battle Axe!
    const axeTex = createRuneAxeTexture();
    extraTex.push(axeTex);
    const bladeMat = new THREE.MeshStandardMaterial({
      map: axeTex,
      emissive: '#22d3ee',
      emissiveIntensity: 1.45,
      roughness: 0.16,
      metalness: 0.2,
    });
    extraMats.push(bladeMat);

    const axe = new THREE.Group();
    axe.position.set(0, -0.48, 0.12);
    axe.rotation.x = Math.PI * 0.42;

    const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.92, 8), leatherMat);
    haft.position.y = 0.24;
    axe.add(haft);

    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0, 0.08);
    bladeShape.quadraticCurveTo(0.28, 0.2, 0.36, 0.32);
    bladeShape.quadraticCurveTo(0.24, 0.0, 0.34, -0.22);
    bladeShape.quadraticCurveTo(0.18, -0.14, 0, -0.06);
    bladeShape.closePath();

    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.035,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 2,
    });
    bladeGeo.center();
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.set(0.16, 0.56, 0);
    axe.add(blade);

    leftArm.add(axe);
    floatingProp = blade;
  } else if (heroId === 'kael') {
    // Glowing cyan crystal compass held in Kael's hand + side pack lantern!
    const compassMat = makeMat('#66f6ff', 0.12, 0.2, '#22d3ee', 1.9);
    extraMats.push(compassMat);
    const compass = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), compassMat);
    compass.position.set(0, -0.52, 0.14);
    rightArm.add(compass);
    floatingProp = compass;

    const packLantern = buildFrostLantern(steelMat, lanternGlassMat);
    packLantern.scale.setScalar(0.85);
    packLantern.position.set(-0.26, -0.12, -0.08);
    backpack.add(packLantern);
  }

  root.add(torsoGroup);

  // 5. Realistic Sculpted Head + Hair / Hoods / Goggles / Beard / Braids
  const { head, face } = buildRealisticHead(
    skinMat,
    heroId === 'vex' ? '#63804d' : heroId === 'lyra' ? '#4a3525' : '#4a3728',
    heroId === 'vex' || heroId === 'lyra' ? '#b86c67' : '#a86f60',
    heroId === 'vex' ? '#9e2629' : '#3a2b22',
    heroId === 'vex' || heroId === 'torin'
  );
  head.position.set(0, 1.56, 0.02);
  root.add(head);

  if (heroId === 'vex') {
    // Fiery spiked crimson-red short hair + brass snow goggles on forehead
    const hairMat = makeMat('#b82838', 0.65, 0.05);
    extraMats.push(hairMat);
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(0.19, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
      hairMat
    );
    crown.position.set(0, 0.03, -0.015);
    crown.rotation.x = -0.16;
    head.add(crown);

    for (let i = 0; i < 6; i++) {
      const a = -0.9 + i * 0.36;
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.16, 5), hairMat);
      tuft.position.set(Math.sin(a) * 0.16, 0.15, Math.cos(a) * 0.08 - 0.04);
      tuft.rotation.set(-0.3 + i * 0.05, 0, -a * 0.7);
      head.add(tuft);
    }

    const brassMat = makeMat('#8d6b4f', 0.32, 0.78);
    const lensMat = makeMat('#4fc9e8', 0.08, 0.25, '#0ea5e9', 0.65);
    extraMats.push(brassMat, lensMat);

    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.024, 6, 18), leatherMat);
    strap.rotation.x = Math.PI / 2 - 0.26;
    strap.position.set(0, 0.12, 0.0);
    head.add(strap);

    for (const sx of [-0.068, 0.068]) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.045, 12), brassMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(sx, 0.125, 0.162);
      head.add(ring);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.04, 12), lensMat);
      lens.position.set(sx, 0.125, 0.187);
      head.add(lens);
    }
  } else if (heroId === 'lyra') {
    // Deep blue fur-trimmed hood + dark hair + two beaded braids draped over shoulders!
    const hairMat = makeMat('#242029', 0.72, 0.04);
    extraMats.push(hairMat);
    const hood = new THREE.Mesh(
      new THREE.SphereGeometry(0.225, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.72),
      cloakMat!
    );
    hood.position.set(0, 0.03, -0.04);
    hood.rotation.x = -0.35;
    head.add(hood);

    const hoodFur = new THREE.Mesh(
      new THREE.TorusGeometry(0.195, 0.042, 8, 18),
      furMat
    );
    hoodFur.position.set(0, 0.035, 0.09);
    hoodFur.rotation.x = -0.1;
    head.add(hoodFur);

    const bang = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 10), hairMat);
    bang.scale.set(0.95, 0.45, 0.72);
    bang.position.set(0, 0.11, 0.04);
    head.add(bang);

    for (const sx of [-0.145, 0.145]) {
      const braid = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.28, 6, 8), hairMat);
      braid.position.set(sx, -0.17, 0.11);
      braid.rotation.z = sx * 0.6;
      head.add(braid);

      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), lanternGlassMat);
      bead.position.set(sx * 1.05, -0.27, 0.12);
      head.add(bead);
    }
  } else if (heroId === 'kael') {
    // Fur-lined grey-purple ushanka trapper hat + messy warm chestnut bangs!
    const hatMat = makeMat('#5a5b75', 0.8, 0.04);
    const hairMat = makeMat('#7d4b31', 0.72, 0.04);
    extraMats.push(hatMat, hairMat);

    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.205, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62),
      hatMat
    );
    cap.position.set(0, 0.055, -0.01);
    head.add(cap);

    const furRim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.048, 8, 18), furMat);
    furRim.rotation.x = Math.PI / 2 - 0.16;
    furRim.position.set(0, 0.11, 0.02);
    head.add(furRim);

    for (const sx of [-0.18, 0.18]) {
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.12), hatMat);
      flap.position.set(sx, -0.01, -0.01);
      head.add(flap);
    }

    // Messy brown fringe peeking under front fur brim
    for (let i = 0; i < 4; i++) {
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.1, 5), hairMat);
      tuft.rotation.x = Math.PI * 0.82;
      tuft.position.set(-0.075 + i * 0.05, 0.085, 0.155);
      head.add(tuft);
    }
  } else {
    // Torin: Dark fur-trimmed hood + thick weathered grey-black beard & mustache!
    const beardMat = makeMat('#3a3e48', 0.9, 0.02);
    extraMats.push(beardMat);

    const hood = new THREE.Mesh(
      new THREE.SphereGeometry(0.225, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.72),
      jacketMat
    );
    hood.position.set(0, 0.03, -0.035);
    hood.rotation.x = -0.3;
    head.add(hood);

    const hoodFur = new THREE.Mesh(
      new THREE.TorusGeometry(0.198, 0.045, 8, 18),
      furMat
    );
    hoodFur.position.set(0, 0.03, 0.095);
    head.add(hoodFur);

    const beard = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14, 1), beardMat);
    beard.scale.set(0.95, 1.0, 0.82);
    beard.position.set(0, -0.11, 0.085);
    head.add(beard);

    const stache = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.042, 0.05), beardMat);
    stache.position.set(0, -0.055, 0.158);
    head.add(stache);
  }

  root.scale.set(bodyScaleX, bodyHeightScale, 1.0);

  // Subtle localized point light so lanterns & rune axe cast real cyan glow on snow!
  const heroLight = new THREE.PointLight(def.accent, 1.1, 3.6, 1.8);
  heroLight.position.set(heroId === 'kael' ? 0.45 : -0.45, 0.9, 0.45);
  group.add(heroLight);

  const reactionSequence: FaceExpression[] = [
    'happy',
    'wink',
    'surprised',
    'determined',
    'laugh',
    'cool',
  ];
  let reactionIdx = 0;
  let activeReaction: FaceExpression | null = null;
  let reactionTimer = 0;
  let blinkCooldown = 1.6 + Math.random() * 2.4;
  let blinkTimer = 0;

  let prevElapsed = 0;
  const damp = (curr: number, target: number, lambda: number, dt: number) =>
    THREE.MathUtils.lerp(curr, target, 1 - Math.exp(-lambda * dt));

  return {
    group,
    triggerReaction: () => {
      const next = reactionSequence[reactionIdx % reactionSequence.length];
      reactionIdx += 1;
      activeReaction = next;
      reactionTimer = 1.25;
      return next;
    },
    update: (elapsed: number, state: CharacterAnimState, moveSpeed = 1) => {
      const dt = Math.min(0.08, Math.max(0.008, elapsed - prevElapsed || 0.016));
      prevElapsed = elapsed;

      if (reactionTimer > 0) {
        reactionTimer = Math.max(0, reactionTimer - dt);
        if (reactionTimer === 0) activeReaction = null;
      }

      // Natural periodic blinking
      blinkCooldown -= dt;
      if (blinkCooldown <= 0) {
        blinkTimer = 0.14;
        blinkCooldown = 2.6 + Math.random() * 2.8;
      }
      if (blinkTimer > 0) blinkTimer = Math.max(0, blinkTimer - dt);
      const isBlinking = blinkTimer > 0;

      let targetLLeg = 0;
      let targetRLeg = 0;
      let targetLArmX = -0.14;
      let targetRArmX = 0.06;
      let targetLArmZ = 0.04;
      let targetRArmZ = -0.04;
      let targetTorsoX = 0;
      let targetTorsoY = 0;
      let targetTorsoZ = 0;
      let targetHeadX = 0;
      let targetHeadY = 0;
      let targetHeadZ = 0;
      let targetRootX = 0;
      let targetRootY = 0;
      let targetRootXRot = 0;
      let targetRootZRot = 0;
      let targetScaleX = bodyScaleX;
      let targetScaleY = bodyHeightScale;
      let targetScaleZ = 1.0;
      let targetCapeX = 0.06;
      let targetLight = 0.95 + Math.sin(elapsed * 2.6) * 0.18;

      if (state === 'run' || (state === 'walk' && moveSpeed > 1.15)) {
        const freq = 11.8 * Math.max(0.85, moveSpeed);
        const swing = Math.sin(elapsed * freq) * 0.72;
        const bounce = Math.abs(Math.sin(elapsed * freq));
        targetLLeg = swing;
        targetRLeg = -swing;
        targetLArmX = -swing * 0.85;
        targetRArmX = swing * 0.85;
        targetTorsoX = 0.19;
        targetTorsoY = -swing * 0.14;
        targetHeadX = -0.1;
        targetRootY = bounce * 0.095;
        targetCapeX = 0.48 + Math.sin(elapsed * freq * 1.35) * 0.14;
      } else if (state === 'walk') {
        const freq = 8.4 * Math.max(0.65, moveSpeed);
        const swing = Math.sin(elapsed * freq) * 0.48;
        targetLLeg = swing;
        targetRLeg = -swing;
        targetLArmX = -swing * 0.58;
        targetRArmX = swing * 0.58;
        targetTorsoX = 0.08;
        targetTorsoY = -swing * 0.08;
        targetRootY = Math.abs(Math.sin(elapsed * freq)) * 0.055;
        targetCapeX = 0.24 + Math.sin(elapsed * freq * 1.2) * 0.09;
      } else if (state === 'jump') {
        targetLLeg = -0.44;
        targetRLeg = 0.48;
        targetLArmX = -0.92;
        targetRArmX = -0.82;
        targetLArmZ = 0.22;
        targetRArmZ = -0.22;
        targetTorsoX = 0.12;
        targetRootY = 0.06;
        targetCapeX = 0.56 + Math.sin(elapsed * 9) * 0.08;
      } else if (state === 'shoot') {
        const recoil = Math.sin(elapsed * 32) * 0.12;
        targetTorsoY = -0.32;
        targetTorsoX = -0.06;
        targetHeadY = 0.3;
        targetRArmX = -1.52 + recoil;
        targetLArmX = -1.35 + recoil * 0.5;
        targetRArmZ = -0.08;
        targetLLeg = -0.28;
        targetRLeg = 0.28;
        targetCapeX = 0.28;
        targetLight = 2.8 + Math.sin(elapsed * 45) * 0.5;
      } else if (state === 'action' || state === 'attack') {
        targetLArmX = -1.32 + Math.sin(elapsed * 16) * 0.26;
        targetRArmX = -0.95 + Math.cos(elapsed * 16) * 0.2;
        targetTorsoY = Math.sin(elapsed * 12) * 0.18;
        targetRootY = Math.abs(Math.sin(elapsed * 7)) * 0.04;
        targetCapeX = 0.3;
        targetLight = 1.9;
      } else if (state === 'death-crush') {
        const shudder = Math.sin(elapsed * 55) * 0.04;
        targetScaleX = bodyScaleX * 2.15;
        targetScaleY = bodyHeightScale * 0.15;
        targetScaleZ = 2.05;
        targetRootY = 0.02 + Math.abs(shudder) * 0.15;
        targetLArmZ = 1.42;
        targetRArmZ = -1.42;
        targetLArmX = 0.15;
        targetRArmX = 0.15;
        targetLLeg = -0.18;
        targetRLeg = 0.18;
        targetLight = 0.18;
      } else if (state === 'death-blast') {
        targetRootXRot = -1.45 - Math.sin(elapsed * 14) * 0.15;
        targetRootZRot = Math.sin(elapsed * 11) * 0.35;
        targetRootY = 0.22 + Math.abs(Math.sin(elapsed * 10)) * 0.12;
        targetLArmX = -1.6 + Math.sin(elapsed * 18) * 0.4;
        targetRArmX = -1.3 - Math.sin(elapsed * 18) * 0.4;
        targetLArmZ = 0.85;
        targetRArmZ = -0.85;
        targetLLeg = 0.65;
        targetRLeg = -0.55;
        targetLight = 0.25;
      } else if (state === 'death-fall') {
        targetRootXRot = elapsed * 5.2;
        targetRootY = -Math.sin(elapsed * 8) * 0.1;
        targetLArmX = -2.2 + Math.sin(elapsed * 26) * 0.65;
        targetRArmX = -2.2 - Math.sin(elapsed * 26) * 0.65;
        targetLLeg = Math.sin(elapsed * 28) * 0.7;
        targetRLeg = -Math.sin(elapsed * 28) * 0.7;
        targetLight = 0.4;
      } else if (state === 'celebrate') {
        targetRootY = Math.abs(Math.sin(elapsed * 7.5)) * 0.14;
        targetLArmX = -2.65 + Math.sin(elapsed * 9) * 0.18;
        targetRArmX = -2.45 - Math.sin(elapsed * 9) * 0.18;
        targetLArmZ = 0.28;
        targetRArmZ = -0.28;
        targetCapeX = 0.32;
        targetLight = 2.0 + Math.sin(elapsed * 8) * 0.4;
      } else {
        // Expressive grounded idle with breathing, gentle weight shift, shoulder roll & look-around
        const breath = Math.sin(elapsed * 2.1);
        const sway = Math.sin(elapsed * 1.15);
        targetRootX = sway * 0.032;
        targetLArmX = -0.22 + Math.sin(elapsed * 1.55) * 0.08;
        targetRArmX = 0.05 - Math.sin(elapsed * 1.55) * 0.07;
        targetLArmZ = 0.05 + breath * 0.025;
        targetRArmZ = -0.05 - breath * 0.025;
        targetTorsoX = breath * 0.03;
        targetTorsoZ = sway * 0.035;
        targetHeadY = Math.sin(elapsed * 0.75) * 0.22;
        targetHeadX = Math.sin(elapsed * 1.2) * 0.055;
        targetHeadZ = sway * 0.04;
        targetRootY = breath * 0.022;
        targetScaleX = bodyScaleX * (1 + breath * 0.015);
        targetCapeX = 0.08 + Math.sin(elapsed * 2.0) * 0.06;
      }

      // Click-triggered lively body reaction overlay when viewing characters
      const rPhase = reactionTimer / 1.25;
      if (activeReaction && reactionTimer > 0 && !state.startsWith('death-')) {
        const wave = Math.sin(elapsed * 18);
        const hop = Math.sin(rPhase * Math.PI);
        if (activeReaction === 'happy') {
          targetRootY += hop * 0.16;
          targetRArmX = -2.5 + wave * 0.32;
          targetRArmZ = -0.35 - Math.abs(wave) * 0.16;
          targetLArmX = -0.45 + Math.sin(elapsed * 8) * 0.12;
          targetHeadZ = 0.16;
          targetHeadX = -0.06;
          targetTorsoY = Math.sin(elapsed * 9) * 0.14;
          targetLight = 2.0;
        } else if (activeReaction === 'wink') {
          targetHeadZ = -0.22;
          targetHeadY = 0.22;
          targetTorsoZ = 0.08;
          targetTorsoY = -0.18;
          targetRArmX = -1.25;
          targetRArmZ = -0.42;
          targetLArmX = -0.25;
          targetRootY += hop * 0.06;
        } else if (activeReaction === 'surprised') {
          targetRootY += hop * 0.2;
          targetTorsoX = -0.16;
          targetLArmX = -1.95;
          targetRArmX = -1.95;
          targetLArmZ = 0.45;
          targetRArmZ = -0.45;
          targetHeadX = -0.18;
          targetScaleY = bodyHeightScale * (1 + hop * 0.05);
          targetLight = 2.4;
        } else if (activeReaction === 'determined') {
          targetTorsoX = 0.16;
          targetTorsoY = -0.26;
          targetHeadY = 0.24;
          targetHeadX = 0.08;
          targetRArmX = -1.45;
          targetLArmX = -1.05;
          targetLLeg = -0.26;
          targetRLeg = 0.26;
          targetLight = 2.3;
        } else if (activeReaction === 'laugh') {
          const chuckle = Math.abs(Math.sin(elapsed * 16));
          targetRootY += chuckle * 0.09;
          targetTorsoX = -0.12 + chuckle * 0.08;
          targetHeadX = -0.16 + chuckle * 0.06;
          targetLArmX = -0.85;
          targetRArmX = -0.85;
          targetLArmZ = 0.28;
          targetRArmZ = -0.28;
          targetCapeX = 0.24;
        } else if (activeReaction === 'cool') {
          targetTorsoZ = -0.09;
          targetTorsoY = 0.24;
          targetHeadY = -0.22;
          targetHeadX = 0.06 + Math.sin(rPhase * Math.PI * 2) * 0.08;
          targetRArmX = -0.5;
          targetLArmX = -0.95;
          targetLight = 1.8;
        }
      }

      // Decide active facial expression (click reaction overrides idle; state sets combat/celebrate/death faces)
      let expr: FaceExpression = activeReaction ?? 'neutral';
      if (!activeReaction) {
        if (state === 'celebrate') expr = 'happy';
        else if (state === 'shoot' || state === 'attack' || state === 'action') expr = 'determined';
        else if (state === 'jump' || state.startsWith('death-')) expr = 'surprised';
      }

      let tLeftLid = isBlinking ? 0.98 : 0.08;
      let tRightLid = isBlinking ? 0.98 : 0.08;
      let tLeftBrowY = face.baseBrowY;
      let tRightBrowY = face.baseBrowY;
      let tLeftBrowRot = 0.07;
      let tRightBrowRot = -0.07;
      let tMouthOpen = 0.02;
      let tCornerY = 0.002;
      let tCornerRotL = 0;
      let tCornerRotR = 0;
      let tMouthScaleX = 1.0;
      let tCheekOpacity = 0.22;
      let tEyeScaleY = 1.0;
      let tGazeX = Math.sin(elapsed * 0.65) * 0.0055;
      let tGazeY = Math.sin(elapsed * 1.1) * 0.0025;

      if (expr === 'happy') {
        tLeftBrowY += 0.012;
        tRightBrowY += 0.012;
        tLeftBrowRot = 0.14;
        tRightBrowRot = -0.14;
        tCornerY = 0.01;
        tCornerRotL = -0.5;
        tCornerRotR = 0.5;
        tMouthOpen = 0.36;
        tMouthScaleX = 1.18;
        tCheekOpacity = 0.52;
        tEyeScaleY = 0.92;
      } else if (expr === 'wink') {
        tLeftLid = 0.96;
        tRightLid = 0.06;
        tLeftBrowY -= 0.006;
        tRightBrowY += 0.018;
        tLeftBrowRot = -0.12;
        tRightBrowRot = -0.22;
        tCornerY = 0.008;
        tCornerRotL = -0.22;
        tCornerRotR = 0.62;
        tMouthScaleX = 1.08;
        tCheekOpacity = 0.45;
        tGazeX = 0.006;
      } else if (expr === 'surprised') {
        tLeftLid = 0.02;
        tRightLid = 0.02;
        tLeftBrowY += 0.024;
        tRightBrowY += 0.024;
        tLeftBrowRot = 0.2;
        tRightBrowRot = -0.2;
        tMouthOpen = 0.85;
        tMouthScaleX = 0.72;
        tCornerY = -0.004;
        tEyeScaleY = 1.18;
        tGazeX = 0;
        tGazeY = 0.003;
      } else if (expr === 'determined') {
        tLeftLid = 0.22;
        tRightLid = 0.22;
        tLeftBrowY -= 0.012;
        tRightBrowY -= 0.012;
        tLeftBrowRot = -0.34;
        tRightBrowRot = 0.34;
        tCornerY = -0.005;
        tCornerRotL = 0.25;
        tCornerRotR = -0.25;
        tMouthOpen = 0.14;
        tMouthScaleX = 0.95;
        tCheekOpacity = 0.18;
      } else if (expr === 'laugh') {
        tLeftLid = 0.85;
        tRightLid = 0.85;
        tLeftBrowY += 0.016;
        tRightBrowY += 0.016;
        tLeftBrowRot = 0.18;
        tRightBrowRot = -0.18;
        tCornerY = 0.012;
        tCornerRotL = -0.6;
        tCornerRotR = 0.6;
        tMouthOpen = 0.95;
        tMouthScaleX = 1.24;
        tCheekOpacity = 0.62;
      } else if (expr === 'cool') {
        tLeftLid = 0.32;
        tRightLid = 0.32;
        tLeftBrowY += 0.004;
        tRightBrowY += 0.016;
        tLeftBrowRot = -0.12;
        tRightBrowRot = -0.04;
        tCornerY = 0.005;
        tCornerRotL = -0.06;
        tCornerRotR = 0.52;
        tCheekOpacity = 0.28;
        tGazeX = -0.004;
      }

      const blend = state.startsWith('death-') ? 22 : state === 'shoot' ? 24 : activeReaction ? 16 : 12;
      leftLeg.rotation.x = damp(leftLeg.rotation.x, targetLLeg, blend, dt);
      rightLeg.rotation.x = damp(rightLeg.rotation.x, targetRLeg, blend, dt);
      leftArm.rotation.x = damp(leftArm.rotation.x, targetLArmX, blend, dt);
      rightArm.rotation.x = damp(rightArm.rotation.x, targetRArmX, blend, dt);
      leftArm.rotation.z = damp(leftArm.rotation.z, targetLArmZ, blend, dt);
      rightArm.rotation.z = damp(rightArm.rotation.z, targetRArmZ, blend, dt);
      torsoGroup.rotation.x = damp(torsoGroup.rotation.x, targetTorsoX, blend, dt);
      torsoGroup.rotation.y = damp(torsoGroup.rotation.y, targetTorsoY, blend, dt);
      torsoGroup.rotation.z = damp(torsoGroup.rotation.z, targetTorsoZ, blend, dt);
      head.rotation.x = damp(head.rotation.x, targetHeadX, blend, dt);
      head.rotation.y = damp(head.rotation.y, targetHeadY, blend, dt);
      head.rotation.z = damp(head.rotation.z, targetHeadZ, blend, dt);
      root.position.x = damp(root.position.x, targetRootX, blend, dt);
      root.position.y = damp(root.position.y, targetRootY, blend, dt);
      root.rotation.x = state === 'death-fall' ? targetRootXRot : damp(root.rotation.x, targetRootXRot, blend, dt);
      root.rotation.z = damp(root.rotation.z, targetRootZRot, blend, dt);
      root.scale.set(
        damp(root.scale.x, targetScaleX, blend, dt),
        damp(root.scale.y, targetScaleY, blend, dt),
        damp(root.scale.z, targetScaleZ, blend, dt)
      );
      if (capePivot) capePivot.rotation.x = damp(capePivot.rotation.x, targetCapeX, 10, dt);

      // Animate facial features smoothly
      const fBlend = isBlinking ? 36 : 16;
      face.leftLid.scale.y = damp(face.leftLid.scale.y, tLeftLid, fBlend, dt);
      face.rightLid.scale.y = damp(face.rightLid.scale.y, tRightLid, fBlend, dt);
      face.leftEye.scale.y = damp(face.leftEye.scale.y, tEyeScaleY, 14, dt);
      face.rightEye.scale.y = damp(face.rightEye.scale.y, tEyeScaleY, 14, dt);
      face.leftIris.position.x = damp(face.leftIris.position.x, tGazeX, 12, dt);
      face.rightIris.position.x = damp(face.rightIris.position.x, tGazeX, 12, dt);
      face.leftIris.position.y = damp(face.leftIris.position.y, tGazeY, 12, dt);
      face.rightIris.position.y = damp(face.rightIris.position.y, tGazeY, 12, dt);
      face.leftBrow.position.y = damp(face.leftBrow.position.y, tLeftBrowY, 16, dt);
      face.rightBrow.position.y = damp(face.rightBrow.position.y, tRightBrowY, 16, dt);
      face.leftBrow.rotation.z = damp(face.leftBrow.rotation.z, tLeftBrowRot, 16, dt);
      face.rightBrow.rotation.z = damp(face.rightBrow.rotation.z, tRightBrowRot, 16, dt);
      face.mouthInner.scale.y = damp(face.mouthInner.scale.y, tMouthOpen, 18, dt);
      face.mouthGroup.scale.x = damp(face.mouthGroup.scale.x, tMouthScaleX, 16, dt);
      face.leftLipCorner.position.y = damp(face.leftLipCorner.position.y, tCornerY, 16, dt);
      face.rightLipCorner.position.y = damp(face.rightLipCorner.position.y, tCornerY, 16, dt);
      face.leftLipCorner.rotation.z = damp(face.leftLipCorner.rotation.z, tCornerRotL, 16, dt);
      face.rightLipCorner.rotation.z = damp(face.rightLipCorner.rotation.z, tCornerRotR, 16, dt);
      face.leftCheekMat.opacity = damp(face.leftCheekMat.opacity, tCheekOpacity, 10, dt);
      face.rightCheekMat.opacity = damp(face.rightCheekMat.opacity, tCheekOpacity, 10, dt);

      if (floatingProp && heroId === 'kael') {
        floatingProp.rotation.y = elapsed * 2.2;
      }
      heroLight.intensity = damp(heroLight.intensity, targetLight, 16, dt);
    },
    dispose: () => disposeGroup(group, extraMats, extraTex),
  };
}

// ======================= 4 UNIQUE WORLD GUARDIAN BUILDERS =======================

export function createGuardianModel(id: GuardianId): AnimatedRig {
  const group = new THREE.Group();
  const root = new THREE.Group();
  group.add(root);

  const shieldMat = new THREE.MeshPhysicalMaterial({
    color: id === 'eternal-frost-spirit' ? '#c084fc' : '#56e6ff',
    emissive: id === 'eternal-frost-spirit' ? '#7c3aed' : '#0ea5e9',
    emissiveIntensity: 0.45,
    roughness: 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const shieldSphere = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.78, 1),
    shieldMat
  );
  shieldSphere.position.y = 1.65;
  group.add(shieldSphere);

  const shadowMat = new THREE.MeshBasicMaterial({
    color: '#040916',
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.35, 24).rotateX(-Math.PI / 2),
    shadowMat
  );
  shadow.position.y = 0.03;
  group.add(shadow);

  let animUpdate: (t: number, state: CharacterAnimState, reactPower: number) => void = () => {};
  const extraMats: THREE.Material[] = [shieldMat, shadowMat];

  if (id === 'snow-golem') {
    const snowMat = makeMat('#eaf4ff', 0.56, 0.04);
    const iceMat = makeMat('#7dd3fc', 0.18, 0.15, '#38bdf8', 0.8);
    const barkMat = makeMat('#5a3d2b', 0.9, 0.02);
    const eyeMat = makeMat('#38f6ff', 0.12, 0.2, '#22d3ee', 2.0);
    extraMats.push(snowMat, iceMat, barkMat, eyeMat);

    const baseBall = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 2), snowMat);
    baseBall.scale.set(1.08, 0.88, 1.0);
    baseBall.position.y = 0.8;
    baseBall.castShadow = true;
    root.add(baseBall);

    const torso = new THREE.Mesh(new THREE.DodecahedronGeometry(0.76, 2), snowMat);
    torso.position.y = 1.78;
    torso.castShadow = true;
    root.add(torso);

    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5, 2), snowMat);
    head.position.y = 2.66;
    head.castShadow = true;
    root.add(head);

    for (const sx of [-0.18, 0.18]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), eyeMat);
      eye.position.set(sx, 2.7, 0.44);
      root.add(eye);
    }
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.34, 6), iceMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 2.58, 0.58);
    root.add(nose);

    const crown = new THREE.Group();
    crown.position.y = 3.22;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.34, 5), iceMat);
      spike.position.set(Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42);
      crown.add(spike);
    }
    root.add(crown);

    const buildArm = (dir: number) => {
      const arm = new THREE.Group();
      arm.position.set(dir * 0.85, 1.92, 0);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 1.0, 6), barkMat);
      upper.position.set(dir * 0.35, -0.35, 0.08);
      upper.rotation.z = dir * 0.65;
      arm.add(upper);
      const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 1), iceMat);
      fist.position.set(dir * 0.72, -0.82, 0.2);
      fist.castShadow = true;
      arm.add(fist);
      return arm;
    };
    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);
    root.add(leftArm, rightArm);

    animUpdate = (t, state, reactPower) => {
      crown.rotation.y = t * (1.1 + reactPower * 4.2);
      eyeMat.emissiveIntensity = 2.0 + reactPower * 2.2;
      if (reactPower > 0.01 && state !== 'defeat') {
        const hop = Math.sin(reactPower * Math.PI);
        const pound = Math.sin(t * 20) * 0.45 * reactPower;
        root.rotation.x = -0.12 * hop;
        root.position.y = hop * 0.48;
        leftArm.rotation.x = -1.75 * hop + pound;
        rightArm.rotation.x = -1.75 * hop - pound;
      } else if (state === 'telegraph') {
        root.position.y = Math.abs(Math.sin(t * 8)) * 0.18;
        leftArm.rotation.x = -1.6;
        rightArm.rotation.x = -1.6;
      } else if (state === 'attack') {
        leftArm.rotation.x = 0.75;
        rightArm.rotation.x = 0.75;
        root.position.y = 0;
      } else if (state === 'vulnerable') {
        root.position.y = -0.15;
        root.rotation.x = 0.24;
      } else if (state === 'defeat') {
        root.scale.setScalar(Math.max(0.1, root.scale.x * 0.96));
        root.rotation.y += 0.08;
      } else {
        root.rotation.x = 0;
        root.position.y = Math.abs(Math.sin(t * 1.6)) * 0.1;
        leftArm.rotation.x = Math.sin(t * 1.6) * 0.22;
        rightArm.rotation.x = -Math.sin(t * 1.6) * 0.22;
      }
    };
  } else if (id === 'crystal-ice-dragon') {
    const scaleMat = makeMat('#226ea8', 0.34, 0.25);
    const crystalMat = makeMat('#66f0ff', 0.14, 0.18, '#0ea5e9', 0.65);
    const wingMat = makeMat('#93e7ff', 0.2, 0.1, '#38bdf8', 0.4);
    const eyeMat = makeMat('#e0faff', 0.1, 0.2, '#67e8f9', 2.2);
    extraMats.push(scaleMat, crystalMat, wingMat, eyeMat);

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.54, 1.3, 6, 10), scaleMat);
    body.rotation.x = Math.PI * 0.42;
    body.position.set(0, 1.65, 0);
    body.castShadow = true;
    root.add(body);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 0.95, 7), scaleMat);
    neck.position.set(0, 2.22, 0.72);
    neck.rotation.x = 0.55;
    root.add(neck);

    const head = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.95, 6), scaleMat);
    head.rotation.x = Math.PI * 0.54;
    head.position.set(0, 2.58, 1.24);
    head.castShadow = true;
    root.add(head);

    for (const sx of [-0.17, 0.17]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), eyeMat);
      eye.position.set(sx, 2.68, 1.2);
      root.add(eye);
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.58, 5), crystalMat);
      horn.position.set(sx * 1.4, 2.95, 0.85);
      horn.rotation.x = -0.65;
      root.add(horn);
    }

    const buildWing = (dir: number) => {
      const wing = new THREE.Group();
      wing.position.set(dir * 0.45, 1.88, 0.1);
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.lineTo(dir * 1.85, 0.78);
      shape.lineTo(dir * 1.45, -0.35);
      shape.lineTo(dir * 0.78, -0.18);
      shape.lineTo(dir * 0.35, -0.58);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: false });
      const mesh = new THREE.Mesh(geo, wingMat);
      mesh.castShadow = true;
      wing.add(mesh);
      return wing;
    };
    const leftWing = buildWing(-1);
    const rightWing = buildWing(1);
    root.add(leftWing, rightWing);

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.65, 6), scaleMat);
    tail.rotation.x = -Math.PI * 0.56;
    tail.position.set(0, 1.25, -1.25);
    root.add(tail);

    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.36, 5), crystalMat);
      sp.position.set(0, 2.1 - i * 0.12, 0.55 - i * 0.42);
      root.add(sp);
    }

    animUpdate = (t, state, reactPower) => {
      const flapSpeed = reactPower > 0.01 ? 15 : state === 'telegraph' ? 8.5 : state === 'attack' ? 11 : 4.2;
      const flapAmp = 0.42 + reactPower * 0.42;
      const flap = Math.sin(t * flapSpeed) * flapAmp;
      leftWing.rotation.z = flap;
      rightWing.rotation.z = -flap;
      root.rotation.x = -Math.sin(reactPower * Math.PI) * 0.28;
      root.position.y =
        (state === 'vulnerable' ? -0.45 : 0.25) +
        Math.sin(t * 2.2) * 0.18 +
        Math.sin(reactPower * Math.PI) * 0.55;
      crystalMat.emissiveIntensity = 0.65 + reactPower * 1.45;
      eyeMat.emissiveIntensity = 2.2 + reactPower * 2.0;
      if (state === 'defeat') root.scale.setScalar(Math.max(0.1, root.scale.x * 0.96));
    };
  } else if (id === 'ancient-rune-guardian') {
    const slateMat = makeMat('#4d5a73', 0.78, 0.24);
    const runeMat = makeMat('#58f7ff', 0.15, 0.1, '#22d3ee', 2.0);
    const goldMat = makeMat('#c9a259', 0.28, 0.85);
    extraMats.push(slateMat, runeMat, goldMat);

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.56, 0), runeMat);
    core.position.y = 1.95;
    root.add(core);

    const ring = new THREE.Group();
    ring.position.y = 1.95;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.38, 0.22), slateMat);
      slab.position.set(Math.cos(a) * 1.02, 0, Math.sin(a) * 1.02);
      slab.rotation.y = -a + Math.PI / 2;
      slab.castShadow = true;
      ring.add(slab);

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.88, 0.25), runeMat);
      stripe.position.set(Math.cos(a) * 1.02, 0, Math.sin(a) * 1.02);
      stripe.rotation.y = -a + Math.PI / 2;
      ring.add(stripe);
    }
    root.add(ring);

    const halo = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.06, 8, 28), goldMat);
    halo.position.y = 1.95;
    halo.rotation.x = Math.PI * 0.35;
    root.add(halo);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.58, 0.72, 4), slateMat);
    cap.position.y = 3.12;
    cap.rotation.y = Math.PI / 4;
    root.add(cap);

    animUpdate = (t, state, reactPower) => {
      ring.rotation.y = t * (state === 'telegraph' ? 2.4 : 0.7) + reactPower * Math.PI * 2;
      halo.rotation.z = -t * (0.9 + reactPower * 3.8);
      core.rotation.y = -t * (1.6 + reactPower * 4.5);
      core.scale.setScalar(1 + Math.sin(reactPower * Math.PI) * 0.38);
      runeMat.emissiveIntensity = 2.0 + reactPower * 2.6;
      root.position.y =
        (state === 'vulnerable' ? -0.5 : 0.1) +
        Math.sin(t * 2.0) * 0.16 +
        Math.sin(reactPower * Math.PI) * 0.42;
      if (state === 'defeat') root.scale.setScalar(Math.max(0.1, root.scale.x * 0.96));
    };
  } else {
    const cloakMat = makeMat('#5a46a8', 0.45, 0.15, '#4c1d95', 0.55);
    const auroraMat = makeMat('#38f2d8', 0.15, 0.1, '#2dd4bf', 1.45);
    const violetMat = makeMat('#d89eff', 0.15, 0.1, '#a855f7', 1.6);
    const heartMat = makeMat('#e0faff', 0.08, 0.15, '#7dd3fc', 2.4);
    const headMat = makeMat('#e8f6ff', 0.28, 0.12);
    extraMats.push(cloakMat, auroraMat, violetMat, heartMat, headMat);

    const robe = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.55, 16, 1, true), cloakMat);
    robe.position.y = 1.62;
    robe.castShadow = true;
    root.add(robe);

    const heart = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), heartMat);
    heart.position.set(0, 1.98, 0.25);
    root.add(heart);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 14), headMat);
    head.position.y = 2.95;
    root.add(head);

    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.06, 10, 32), auroraMat);
    halo.position.set(0, 3.05, -0.15);
    root.add(halo);

    const orbiter = new THREE.Group();
    orbiter.position.y = 2.0;
    const colors = [auroraMat, heartMat, violetMat, auroraMat];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), colors[i]);
      shard.scale.set(0.75, 1.45, 0.75);
      shard.position.set(Math.cos(a) * 1.42, 0.15, Math.sin(a) * 1.42);
      orbiter.add(shard);
    }
    root.add(orbiter);

    for (const sx of [-1, 1]) {
      const ribbon = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.16, 0.08),
        sx < 0 ? auroraMat : violetMat
      );
      ribbon.position.set(sx * 1.02, 2.35, -0.2);
      ribbon.rotation.z = sx * 0.42;
      root.add(ribbon);
    }

    animUpdate = (t, state, reactPower) => {
      orbiter.rotation.y = t * (state === 'telegraph' ? 2.6 : 1.15) + reactPower * Math.PI * 2.5;
      orbiter.scale.setScalar(1 + Math.sin(reactPower * Math.PI) * 0.28);
      halo.rotation.z = t * (0.4 + reactPower * 2.8);
      heart.rotation.y = t * (2.0 + reactPower * 4.5);
      heart.scale.setScalar(1 + Math.sin(t * 3.8) * 0.12 + Math.sin(reactPower * Math.PI) * 0.36);
      heartMat.emissiveIntensity = 2.4 + reactPower * 2.2;
      root.position.y =
        (state === 'vulnerable' ? -0.35 : 0.25) +
        Math.sin(t * 2.1) * 0.2 +
        Math.sin(reactPower * Math.PI) * 0.42;
      if (state === 'defeat') root.scale.setScalar(Math.max(0.1, root.scale.x * 0.96));
    };
  }

  const guardianReactions: FaceExpression[] = ['determined', 'surprised', 'cool', 'happy'];
  let reactionIdx = 0;
  let reactionTimer = 0;
  let prevElapsed = 0;

  return {
    group,
    triggerReaction: () => {
      reactionTimer = 1.05;
      const expr = guardianReactions[reactionIdx % guardianReactions.length];
      reactionIdx += 1;
      return expr;
    },
    update: (elapsed: number, state: CharacterAnimState) => {
      const dt = Math.min(0.08, Math.max(0.008, elapsed - prevElapsed || 0.016));
      prevElapsed = elapsed;
      if (reactionTimer > 0) reactionTimer = Math.max(0, reactionTimer - dt);
      const reactPower = reactionTimer / 1.05;
      shieldSphere.rotation.y = elapsed * 0.55;
      animUpdate(elapsed, state, reactPower);
    },
    setShieldVisible: (visible: boolean) => {
      shieldSphere.visible = visible;
    },
    dispose: () => disposeGroup(group, extraMats, []),
  };
}
