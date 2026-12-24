import * as THREE from 'three';

export interface DioramaTextures {
  earthColor: THREE.CanvasTexture;
  earthBump: THREE.CanvasTexture;
  cliffColor: THREE.CanvasTexture;
  cliffBump: THREE.CanvasTexture;
  snowColor: THREE.CanvasTexture;
  snowBump: THREE.CanvasTexture;
  barkColor: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  flagstoneColor: THREE.CanvasTexture;
  flagstoneBump: THREE.CanvasTexture;
  runeColor: THREE.CanvasTexture;
  runeEmissive: THREE.CanvasTexture;
  iceCutawayColor: THREE.CanvasTexture;
  waterSurfaceColor: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  snowSprite: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  disposeAll: () => void;
}

// Deterministic pseudo-random helper for repeatable procedural textures
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  wrap: THREE.Wrapping = THREE.RepeatWrapping
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function buildEarthTextures(anisotropy: number) {
  const w = 512;
  const h = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const c = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const b = bumpCanvas.getContext('2d')!;

  const rng = mulberry32(101);

  const grad = c.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#6d4c35');
  grad.addColorStop(0.28, '#7a553a');
  grad.addColorStop(0.55, '#593c28');
  grad.addColorStop(0.82, '#4a3222');
  grad.addColorStop(1.0, '#322015');
  c.fillStyle = grad;
  c.fillRect(0, 0, w, h);

  b.fillStyle = '#808080';
  b.fillRect(0, 0, w, h);

  // Flowing horizontal geological strata
  const strataCount = 26;
  for (let i = 0; i < strataCount; i++) {
    const baseY = (i / strataCount) * h;
    const thickness = 5 + rng() * 14;
    const isLight = rng() > 0.45;
    const shade = isLight
      ? `rgba(154, 114, 78, ${0.12 + rng() * 0.16})`
      : `rgba(42, 26, 16, ${0.18 + rng() * 0.22})`;

    c.beginPath();
    b.beginPath();
    const phase = rng() * Math.PI * 2;
    const freq = 2 + Math.floor(rng() * 3);
    const amp = 4 + rng() * 10;

    c.moveTo(0, baseY);
    b.moveTo(0, baseY);
    for (let x = 0; x <= w; x += 8) {
      const y =
        baseY +
        Math.sin((x / w) * Math.PI * 2 * freq + phase) * amp +
        Math.cos((x / w) * Math.PI * 4 - phase * 0.5) * (amp * 0.4);
      c.lineTo(x, y);
      b.lineTo(x, y);
    }
    for (let x = w; x >= 0; x -= 8) {
      const y =
        baseY +
        thickness +
        Math.sin((x / w) * Math.PI * 2 * freq + phase + 0.3) * amp;
      c.lineTo(x, y);
      b.lineTo(x, y);
    }
    c.closePath();
    b.closePath();
    c.fillStyle = shade;
    c.fill();
    b.fillStyle = isLight ? 'rgba(210,210,210,0.22)' : 'rgba(50,50,50,0.26)';
    b.fill();
  }

  // Embedded rounded pebbles & fine soil grain
  for (let i = 0; i < 240; i++) {
    const px = rng() * w;
    const py = 12 + rng() * (h - 24);
    const rx = 2 + rng() * 7;
    const ry = 1.5 + rng() * 3.5;
    c.beginPath();
    c.ellipse(px, py, rx, ry, (rng() - 0.5) * 0.4, 0, Math.PI * 2);
    c.fillStyle =
      rng() > 0.5
        ? `rgba(116, 86, 62, ${0.22 + rng() * 0.25})`
        : `rgba(54, 36, 24, ${0.25 + rng() * 0.28})`;
    c.fill();

    b.beginPath();
    b.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
    b.fillStyle = rng() > 0.5 ? 'rgba(220,220,220,0.28)' : 'rgba(40,40,40,0.25)';
    b.fill();
  }

  // Dark upper overhang contact shadow beneath snow lip
  const lipGrad = c.createLinearGradient(0, 0, 0, 40);
  lipGrad.addColorStop(0, 'rgba(22, 16, 20, 0.52)');
  lipGrad.addColorStop(1, 'rgba(22, 16, 20, 0)');
  c.fillStyle = lipGrad;
  c.fillRect(0, 0, w, 40);

  return {
    color: finalizeTexture(colorCanvas, true, anisotropy, 1, 1),
    bump: finalizeTexture(bumpCanvas, false, anisotropy, 1, 1),
  };
}

function buildCliffTextures(anisotropy: number) {
  const s = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = s;
  colorCanvas.height = s;
  const c = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = s;
  bumpCanvas.height = s;
  const b = bumpCanvas.getContext('2d')!;

  const rng = mulberry32(202);

  c.fillStyle = '#4e5b73';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, s, s);

  // Chiseled vertical rock facets
  for (let i = 0; i < 120; i++) {
    const x = rng() * s;
    const y = rng() * s;
    const fw = 24 + rng() * 68;
    const fh = 48 + rng() * 140;
    const lum = Math.floor(rng() * 3);
    const cols = ['#384358', '#56647d', '#6e7e99'];
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + fw * (0.4 + rng() * 0.5), y + fh * 0.12);
    c.lineTo(x + fw, y + fh * 0.65);
    c.lineTo(x + fw * 0.72, y + fh);
    c.lineTo(x - fw * 0.15, y + fh * 0.85);
    c.closePath();
    c.fillStyle = cols[lum];
    c.globalAlpha = 0.28 + rng() * 0.22;
    c.fill();

    b.beginPath();
    b.moveTo(x, y);
    b.lineTo(x + fw * 0.6, y + fh * 0.12);
    b.lineTo(x + fw, y + fh * 0.65);
    b.lineTo(x + fw * 0.72, y + fh);
    b.lineTo(x - fw * 0.15, y + fh * 0.85);
    b.closePath();
    b.fillStyle = lum === 2 ? '#c8c8c8' : lum === 0 ? '#444444' : '#808080';
    b.globalAlpha = 0.35;
    b.fill();
  }
  c.globalAlpha = 1;
  b.globalAlpha = 1;

  // Vertical cracks & frost streaks
  for (let i = 0; i < 42; i++) {
    let cx = rng() * s;
    let cy = rng() * s;
    c.beginPath();
    c.moveTo(cx, cy);
    b.beginPath();
    b.moveTo(cx, cy);
    const steps = 6 + Math.floor(rng() * 6);
    for (let k = 0; k < steps; k++) {
      cx += (rng() - 0.5) * 16;
      cy += 18 + rng() * 26;
      c.lineTo(cx, cy);
      b.lineTo(cx, cy);
    }
    const isFrost = rng() > 0.62;
    c.strokeStyle = isFrost
      ? 'rgba(195, 224, 250, 0.28)'
      : 'rgba(26, 33, 48, 0.45)';
    c.lineWidth = isFrost ? 2.2 : 1.8;
    c.stroke();
    b.strokeStyle = isFrost ? 'rgba(210,210,210,0.25)' : 'rgba(20,20,20,0.5)';
    b.lineWidth = 2.5;
    b.stroke();
  }

  return {
    color: finalizeTexture(colorCanvas, true, anisotropy, 2, 1),
    bump: finalizeTexture(bumpCanvas, false, anisotropy, 2, 1),
  };
}

function buildSnowTextures(anisotropy: number) {
  const s = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = s;
  colorCanvas.height = s;
  const c = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = s;
  bumpCanvas.height = s;
  const b = bumpCanvas.getContext('2d')!;

  const rng = mulberry32(303);

  c.fillStyle = '#dceaf9';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, s, s);

  // Soft pillowy snow drifts
  for (let i = 0; i < 65; i++) {
    const x = rng() * s;
    const y = rng() * s;
    const r = 36 + rng() * 88;
    const g = c.createRadialGradient(x, y, 4, x, y, r);
    const cool = rng() > 0.48;
    g.addColorStop(
      0,
      cool ? 'rgba(162, 192, 232, 0.22)' : 'rgba(244, 250, 255, 0.36)'
    );
    g.addColorStop(1, 'rgba(220, 234, 249, 0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();

    const gb = b.createRadialGradient(x, y, 4, x, y, r);
    gb.addColorStop(0, cool ? 'rgba(90,90,90,0.22)' : 'rgba(190,190,190,0.25)');
    gb.addColorStop(1, 'rgba(128,128,128,0)');
    b.fillStyle = gb;
    b.beginPath();
    b.arc(x, y, r, 0, Math.PI * 2);
    b.fill();
  }

  // Subtle crystalline frost glints
  for (let i = 0; i < 420; i++) {
    const x = rng() * s;
    const y = rng() * s;
    c.fillStyle = `rgba(255, 255, 255, ${0.35 + rng() * 0.5})`;
    c.fillRect(x, y, 1.5, 1.5);
  }

  return {
    color: finalizeTexture(colorCanvas, true, anisotropy, 2.5, 2.5),
    bump: finalizeTexture(bumpCanvas, false, anisotropy, 2.5, 2.5),
  };
}

function buildBarkTextures(anisotropy: number) {
  const w = 256;
  const h = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const c = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const b = bumpCanvas.getContext('2d')!;

  const rng = mulberry32(404);

  c.fillStyle = '#53392c';
  c.fillRect(0, 0, w, h);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, w, h);

  // Flowing gnarled grooves
  for (let i = 0; i < 72; i++) {
    let x = rng() * w;
    c.beginPath();
    b.beginPath();
    c.moveTo(x, 0);
    b.moveTo(x, 0);
    const freq = 1 + rng() * 2;
    const phase = rng() * Math.PI * 2;
    for (let y = 0; y <= h; y += 16) {
      const dx = Math.sin((y / h) * Math.PI * 2 * freq + phase) * 8;
      c.lineTo(x + dx, y);
      b.lineTo(x + dx, y);
    }
    const mode = rng();
    c.strokeStyle =
      mode > 0.72
        ? 'rgba(130, 102, 86, 0.35)'
        : mode < 0.14
          ? 'rgba(182, 208, 238, 0.25)'
          : 'rgba(34, 22, 16, 0.48)';
    c.lineWidth = 2 + rng() * 3.5;
    c.stroke();

    b.strokeStyle = mode > 0.6 ? 'rgba(200,200,200,0.4)' : 'rgba(30,30,30,0.5)';
    b.lineWidth = 3;
    b.stroke();
  }

  return {
    color: finalizeTexture(colorCanvas, true, anisotropy, 1, 2),
    bump: finalizeTexture(bumpCanvas, false, anisotropy, 1, 2),
  };
}

function buildFlagstoneTextures(anisotropy: number) {
  const s = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = s;
  colorCanvas.height = s;
  const c = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = s;
  bumpCanvas.height = s;
  const b = bumpCanvas.getContext('2d')!;

  const rng = mulberry32(505);

  c.fillStyle = '#5e6d82';
  c.fillRect(0, 0, s, s);
  b.fillStyle = '#404040';
  b.fillRect(0, 0, s, s);

  for (let i = 0; i < 42; i++) {
    const x = rng() * s;
    const y = rng() * s;
    const w = 18 + rng() * 34;
    const h = 14 + rng() * 24;
    c.fillStyle =
      rng() > 0.5 ? 'rgba(128, 146, 174, 0.42)' : 'rgba(72, 84, 104, 0.48)';
    c.beginPath();
    c.roundRect(x, y, w, h, 5);
    c.fill();

    b.fillStyle = 'rgba(210, 210, 210, 0.35)';
    b.beginPath();
    b.roundRect(x, y, w, h, 5);
    b.fill();
  }

  return {
    color: finalizeTexture(colorCanvas, true, anisotropy, 1, 1),
    bump: finalizeTexture(bumpCanvas, false, anisotropy, 1, 1),
  };
}

function drawRuneGlyph(
  ctx: CanvasRenderingContext2D,
  glyphIndex: number,
  cx: number,
  cy: number,
  scale: number
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.beginPath();
  switch (glyphIndex % 5) {
    case 0: // S / Sowilo-style mystic curve
      ctx.moveTo(0.35, -0.8);
      ctx.lineTo(-0.35, -0.25);
      ctx.lineTo(0.35, 0.25);
      ctx.lineTo(-0.35, 0.8);
      break;
    case 1: // R / Raido
      ctx.moveTo(-0.3, 0.85);
      ctx.lineTo(-0.3, -0.85);
      ctx.lineTo(0.38, -0.4);
      ctx.lineTo(-0.28, 0.05);
      ctx.lineTo(0.4, 0.82);
      break;
    case 2: // D / Dagaz-inspired rune
      ctx.moveTo(-0.35, 0.82);
      ctx.lineTo(-0.35, -0.82);
      ctx.lineTo(0.38, -0.25);
      ctx.lineTo(0.38, 0.32);
      ctx.closePath();
      break;
    case 3: // Algiz-like crystal fork
      ctx.moveTo(0, 0.85);
      ctx.lineTo(0, -0.85);
      ctx.moveTo(-0.42, -0.45);
      ctx.lineTo(0, 0.0);
      ctx.lineTo(0.42, -0.45);
      break;
    default: // Othala diamond rune
      ctx.moveTo(-0.36, 0.82);
      ctx.lineTo(0.35, -0.18);
      ctx.lineTo(0, -0.78);
      ctx.lineTo(-0.35, -0.18);
      ctx.lineTo(0.36, 0.82);
      break;
  }
  ctx.stroke();
  ctx.restore();
}

function buildRuneTextures(anisotropy: number) {
  const w = 256;
  const h = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const c = colorCanvas.getContext('2d')!;

  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const e = emCanvas.getContext('2d')!;

  const rng = mulberry32(606);

  // Carved stone monolith base
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#72829e');
  g.addColorStop(0.5, '#596782');
  g.addColorStop(1, '#3e4a61');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);

  for (let i = 0; i < 60; i++) {
    c.fillStyle =
      rng() > 0.5 ? 'rgba(180,200,226,0.08)' : 'rgba(26,34,48,0.14)';
    c.fillRect(rng() * w, rng() * h, 14 + rng() * 44, 6 + rng() * 20);
  }

  e.fillStyle = '#000000';
  e.fillRect(0, 0, w, h);

  // Engraved vertical border frame
  c.strokeStyle = 'rgba(28, 36, 52, 0.55)';
  c.lineWidth = 6;
  c.strokeRect(24, 24, w - 48, h - 48);

  // Glowing cyan rune pair
  const paintGlow = (ctx: CanvasRenderingContext2D, idx: number, cy: number) => {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = '#28f3ff';
    ctx.shadowBlur = 24;
    ctx.strokeStyle = '#38f6ff';
    ctx.lineWidth = 14;
    drawRuneGlyph(ctx, idx, w / 2, cy, 70);

    ctx.shadowBlur = 8;
    ctx.strokeStyle = '#d4ffff';
    ctx.lineWidth = 6;
    drawRuneGlyph(ctx, idx, w / 2, cy, 70);
    ctx.shadowBlur = 0;
  };

  paintGlow(c, 0, 165);
  paintGlow(c, 1, 355);
  paintGlow(e, 0, 165);
  paintGlow(e, 1, 355);

  return {
    color: finalizeTexture(colorCanvas, true, anisotropy, 1, 1, THREE.ClampToEdgeWrapping),
    emissive: finalizeTexture(emCanvas, true, anisotropy, 1, 1, THREE.ClampToEdgeWrapping),
  };
}

function buildIceCutawayTexture(anisotropy: number) {
  const s = 256;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const c = canvas.getContext('2d')!;

  const g = c.createLinearGradient(0, 0, 0, s);
  g.addColorStop(0.0, '#b5f7ff');
  g.addColorStop(0.14, '#56d6f5');
  g.addColorStop(0.55, '#1d93bd');
  g.addColorStop(1.0, '#0e4c73');
  c.fillStyle = g;
  c.fillRect(0, 0, s, s);

  const rng = mulberry32(707);
  // Vertical falling streaks & icy crystal facets
  for (let i = 0; i < 48; i++) {
    const x = rng() * s;
    const width = 3 + rng() * 14;
    const sg = c.createLinearGradient(0, 0, 0, s);
    sg.addColorStop(0, 'rgba(235, 255, 255, 0.55)');
    sg.addColorStop(0.5, 'rgba(130, 236, 255, 0.22)');
    sg.addColorStop(1, 'rgba(20, 108, 148, 0)');
    c.fillStyle = sg;
    c.fillRect(x, 0, width, s * (0.4 + rng() * 0.6));
  }

  // Frosted white crest foam
  c.fillStyle = 'rgba(238, 252, 255, 0.72)';
  c.fillRect(0, 0, s, 14);
  for (let i = 0; i < 24; i++) {
    c.beginPath();
    c.arc((i / 24) * s + rng() * 8, 14 + rng() * 10, 6 + rng() * 8, 0, Math.PI * 2);
    c.fill();
  }

  return finalizeTexture(canvas, true, anisotropy, 1, 1);
}

function buildWaterSurfaceTexture(anisotropy: number) {
  const s = 256;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const c = canvas.getContext('2d')!;

  c.fillStyle = '#38b6d9';
  c.fillRect(0, 0, s, s);

  const rng = mulberry32(808);
  // Soft glacial caustic ribbons
  for (let i = 0; i < 55; i++) {
    const x = rng() * s;
    const y = rng() * s;
    const rx = 14 + rng() * 44;
    const ry = 6 + rng() * 18;
    const g = c.createRadialGradient(x, y, 2, x, y, rx);
    g.addColorStop(0, 'rgba(186, 246, 255, 0.42)');
    g.addColorStop(0.5, 'rgba(84, 200, 232, 0.16)');
    g.addColorStop(1, 'rgba(56, 182, 217, 0)');
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(x, y, rx, ry, (rng() - 0.5) * 0.5, 0, Math.PI * 2);
    c.fill();
  }

  return finalizeTexture(canvas, true, anisotropy, 1.5, 1.5);
}

function buildGlowSprite(isSnowflake: boolean): THREE.CanvasTexture {
  const s = 128;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const c = canvas.getContext('2d')!;
  const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  if (isSnowflake) {
    g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    g.addColorStop(0.35, 'rgba(225, 242, 255, 0.85)');
    g.addColorStop(0.7, 'rgba(180, 220, 255, 0.22)');
    g.addColorStop(1.0, 'rgba(180, 220, 255, 0.0)');
  } else {
    g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    g.addColorStop(0.22, 'rgba(235, 252, 255, 0.9)');
    g.addColorStop(0.52, 'rgba(170, 225, 255, 0.34)');
    g.addColorStop(1.0, 'rgba(120, 180, 255, 0.0)');
  }
  c.fillStyle = g;
  c.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildContactShadowTexture(): THREE.CanvasTexture {
  const s = 256;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const c = canvas.getContext('2d')!;
  const g = c.createRadialGradient(s / 2, s / 2, 16, s / 2, s / 2, s / 2);
  g.addColorStop(0.0, 'rgba(2, 5, 14, 0.65)');
  g.addColorStop(0.55, 'rgba(4, 10, 24, 0.26)');
  g.addColorStop(1.0, 'rgba(4, 10, 24, 0.0)');
  c.fillStyle = g;
  c.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createDioramaTextures(
  renderer: THREE.WebGLRenderer
): DioramaTextures {
  const anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);

  const earth = buildEarthTextures(anisotropy);
  const cliff = buildCliffTextures(anisotropy);
  const snow = buildSnowTextures(anisotropy);
  const bark = buildBarkTextures(anisotropy);
  const flagstone = buildFlagstoneTextures(anisotropy);
  const rune = buildRuneTextures(anisotropy);
  const iceCutawayColor = buildIceCutawayTexture(anisotropy);
  const waterSurfaceColor = buildWaterSurfaceTexture(anisotropy);
  const glowSprite = buildGlowSprite(false);
  const snowSprite = buildGlowSprite(true);
  const contactShadow = buildContactShadowTexture();

  const all = [
    earth.color,
    earth.bump,
    cliff.color,
    cliff.bump,
    snow.color,
    snow.bump,
    bark.color,
    bark.bump,
    flagstone.color,
    flagstone.bump,
    rune.color,
    rune.emissive,
    iceCutawayColor,
    waterSurfaceColor,
    glowSprite,
    snowSprite,
    contactShadow,
  ];

  return {
    earthColor: earth.color,
    earthBump: earth.bump,
    cliffColor: cliff.color,
    cliffBump: cliff.bump,
    snowColor: snow.color,
    snowBump: snow.bump,
    barkColor: bark.color,
    barkBump: bark.bump,
    flagstoneColor: flagstone.color,
    flagstoneBump: flagstone.bump,
    runeColor: rune.color,
    runeEmissive: rune.emissive,
    iceCutawayColor,
    waterSurfaceColor,
    glowSprite,
    snowSprite,
    contactShadow,
    disposeAll: () => {
      for (const tex of all) tex.dispose();
    },
  };
}
