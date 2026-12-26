import * as THREE from 'three';
import { makeRng } from './constants.js';

// Every canvas in the project comes through this helper. In the node test suite
// document is undefined, so this returns null and texture builders return bare textures.
export function makeCanvas(w, h) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function makeTexture(canvas, srgb) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function bareTexture() {
  return new THREE.Texture();
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function hash2(x, y) {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

export function buildBarkTextures() {
  const W = 256, H = 512;
  const hCanvas = makeCanvas(W, H);
  if (!hCanvas) return { color: bareTexture(), normal: bareTexture() };
  const nCanvas = makeCanvas(W, H);
  const cCanvas = makeCanvas(W, H);
  if (!nCanvas || !cCanvas) return { color: bareTexture(), normal: bareTexture() };

  const height = new Float32Array(W * H);
  const TWO_PI = Math.PI * 2;

  for (let y = 0; y < H; y++) {
    const ny = y / H;
    for (let x = 0; x < W; x++) {
      const nx = x / W;
      let v = 0.52
        + 0.15 * Math.sin(nx * TWO_PI * 5 + 1.4 * Math.sin(ny * TWO_PI * 2.1))
        + 0.09 * Math.sin(nx * TWO_PI * 11 + ny * TWO_PI * 3.3)
        + 0.05 * Math.sin(nx * TWO_PI * 2.2 + 0.8);
      height[y * W + x] = v;
    }
  }

  const rng = makeRng(9013);
  const wrapX = (x) => ((x % W) + W) % W;
  const wrapY = (y) => ((y % H) + H) % H;

  // ~5200 fine fibres
  for (let i = 0; i < 5200; i++) {
    let x = Math.floor(rng() * W);
    let y = Math.floor(rng() * H);
    const len = 7 + Math.floor(rng() * 26);
    const drift = (rng() - 0.5) * 0.7;
    const amp = 0.018 + rng() * 0.032;
    for (let s = 0; s < len; s++) {
      x += drift + (rng() - 0.5) * 0.3;
      y += 1;
      const idx = wrapY(y) * W + wrapX(Math.round(x));
      height[idx] += amp * (rng() < 0.5 ? 1 : -1);
    }
  }

  // ~46 deep wandering grooves
  for (let g = 0; g < 46; g++) {
    let x = rng() * W;
    const freq = 0.01 + rng() * 0.03;
    const off = rng() * TWO_PI;
    const wander = 4 + rng() * 12;
    const width = 1 + Math.floor(rng() * 3);
    for (let y = 0; y < H; y += 2) {
      const cx = Math.round(x + Math.sin(y * freq + off) * wander);
      const depth = 0.18 + rng() * 0.14;
      for (let dx = -width; dx <= width; dx++) {
        const fall = Math.exp(-(dx * dx) / (width * width + 1));
        const idx = y * W + wrapX(cx + dx);
        height[idx] -= depth * fall;
      }
    }
  }

  // ~70 short cracks
  for (let c = 0; c < 70; c++) {
    let x = rng() * W;
    let y = rng() * H;
    const len = 5 + Math.floor(rng() * 22);
    const dx = (rng() - 0.5) * 1.1;
    for (let s = 0; s < len; s++) {
      x += dx + (rng() - 0.5) * 0.55;
      y += 0.75;
      height[wrapY(Math.round(y)) * W + wrapX(Math.round(x))] -= 0.10 + rng() * 0.06;
    }
  }

  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < height.length; i++) {
    if (height[i] < lo) lo = height[i];
    if (height[i] > hi) hi = height[i];
  }
  for (let i = 0; i < height.length; i++) height[i] = clamp01((height[i] - lo) / (hi - lo));

  // grayscale height map canvas
  const hCtx = hCanvas.getContext('2d');
  const hImg = hCtx.createImageData(W, H);
  for (let i = 0; i < height.length; i++) {
    const v = Math.round(height[i] * 255);
    hImg.data[i * 4] = v;
    hImg.data[i * 4 + 1] = v;
    hImg.data[i * 4 + 2] = v;
    hImg.data[i * 4 + 3] = 255;
  }
  hCtx.putImageData(hImg, 0, 0);

  // height -> normal map via finite differences
  const nCtx = nCanvas.getContext('2d');
  const nImg = nCtx.createImageData(W, H);
  const strength = 8.5;
  for (let y = 0; y < H; y++) {
    const ym = wrapY(y - 1), yp = wrapY(y + 1);
    for (let x = 0; x < W; x++) {
      const xm = wrapX(x - 1), xp = wrapX(x + 1);
      const gx = height[y * W + xp] - height[y * W + xm];
      const gy = height[yp * W + x] - height[ym * W + x];
      let nx = -gx * strength, ny = -gy * strength, nz = 1;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= inv; ny *= inv; nz *= inv;
      const i4 = (y * W + x) * 4;
      nImg.data[i4] = Math.round((nx * 0.5 + 0.5) * 255);
      nImg.data[i4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nImg.data[i4 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nImg.data[i4 + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  // warm brown colour map derived from height
  const cCtx = cCanvas.getContext('2d');
  const cImg = cCtx.createImageData(W, H);
  const dark = [0.20, 0.13, 0.08];
  const mid = [0.48, 0.34, 0.21];
  const warm = [0.66, 0.49, 0.33];
  const accent = [0.612, 0.545, 0.482]; // #9c8b7b
  for (let i = 0; i < height.length; i++) {
    const h = height[i];
    let r, g, b;
    if (h < 0.5) {
      const t = h * 2;
      r = dark[0] + (mid[0] - dark[0]) * t;
      g = dark[1] + (mid[1] - dark[1]) * t;
      b = dark[2] + (mid[2] - dark[2]) * t;
    } else {
      const t = (h - 0.5) * 2;
      r = mid[0] + (warm[0] - mid[0]) * t;
      g = mid[1] + (warm[1] - mid[1]) * t;
      b = mid[2] + (warm[2] - mid[2]) * t;
    }
    // ridge accent colour
    const acc = h > 0.76 ? (h - 0.76) * 1.3 : 0;
    r = r + (accent[0] - r) * acc;
    g = g + (accent[1] - g) * acc;
    b = b + (accent[2] - b) * acc;
    const grain = (hash2(i % W, Math.floor(i / W)) - 0.5) * 0.04;
    const i4 = i * 4;
    cImg.data[i4] = Math.max(0, Math.min(255, Math.round((r + grain) * 255)));
    cImg.data[i4 + 1] = Math.max(0, Math.min(255, Math.round((g + grain) * 255)));
    cImg.data[i4 + 2] = Math.max(0, Math.min(255, Math.round((b + grain) * 255)));
    cImg.data[i4 + 3] = 255;
  }
  cCtx.putImageData(cImg, 0, 0);

  // sparse grey-green lichen flecks
  cCtx.fillStyle = 'rgba(139, 156, 122, 0.50)';
  for (let i = 0; i < 110; i++) {
    const x = rng() * W;
    const y = rng() * H;
    const rx = 1 + rng() * 3.5;
    const ry = 1 + rng() * 2.5;
    cCtx.beginPath();
    cCtx.ellipse(x, y, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
    cCtx.fill();
  }

  return {
    color: makeTexture(cCanvas, true),
    normal: makeTexture(nCanvas, false),
  };
}

export function buildRockTextures() {
  const W = 512, H = 512;
  const hCanvas = makeCanvas(W, H);
  if (!hCanvas) return { color: bareTexture(), normal: bareTexture() };
  const nCanvas = makeCanvas(W, H);
  const cCanvas = makeCanvas(W, H);
  if (!nCanvas || !cCanvas) return { color: bareTexture(), normal: bareTexture() };

  const palette = [
    '#9a8e7d', '#877e6e', '#a89b84', '#746b5d',
    '#8d8478', '#756d61', '#9a9184',
  ];
  const paletteRGB = palette.map((hex) => {
    const c = new THREE.Color(hex);
    const srgb = c.clone().convertLinearToSRGB();
    return [srgb.r, srgb.g, srgb.b];
  });

  const rng = makeRng(5150);
  const bands = [];
  let y = 0;
  while (y < H) {
    const bh = 14 + Math.floor(rng() * 42);
    bands.push({
      y0: y,
      y1: Math.min(H, y + bh),
      colour: paletteRGB[Math.floor(rng() * paletteRGB.length)],
      level: 0.22 + rng() * 0.34,
    });
    y += bh;
  }

  const height = new Float32Array(W * H);
  const colour = new Float32Array(W * H * 3);
  for (let yy = 0; yy < H; yy++) {
    let band = bands[bands.length - 1];
    for (let b = 0; b < bands.length; b++) {
      if (yy >= bands[b].y0 && yy < bands[b].y1) { band = bands[b]; break; }
    }
    for (let xx = 0; xx < W; xx++) {
      const idx = yy * W + xx;
      const grain = hash2(xx * 0.73 + yy * 0.19, yy * 1.31) - 0.5;
      const speckle = (hash2(xx, yy) - 0.5) * 0.16;
      let lvl = band.level + grain * 0.05;
      let r = band.colour[0] * (1 + speckle * 0.55);
      let g = band.colour[1] * (1 + speckle * 0.55);
      let b = band.colour[2] * (1 + speckle * 0.55);

      const fromTop = yy - band.y0;
      const fromBottom = band.y1 - yy;
      if (fromTop < 3 || fromBottom < 3) {
        const seam = Math.min(fromTop, fromBottom) / 3;
        lvl -= (1 - seam) * 0.20;
        r *= 0.46; g *= 0.45; b *= 0.44;
      }

      height[idx] = clamp01(lvl);
      colour[idx * 3] = clamp01(r);
      colour[idx * 3 + 1] = clamp01(g);
      colour[idx * 3 + 2] = clamp01(b);
    }
  }

  // vertical fractures
  for (let f = 0; f < 22; f++) {
    let x = rng() * W;
    let yy = Math.floor(rng() * H * 0.75);
    const len = 30 + Math.floor(rng() * 180);
    const drift = (rng() - 0.5) * 0.4;
    const w = 1 + Math.floor(rng() * 2);
    for (let s = 0; s < len && yy < H; s++) {
      x += drift + (rng() - 0.5) * 0.35;
      yy++;
      const cx = Math.floor(x);
      for (let dx = -w; dx <= w; dx++) {
        const px = (cx + dx + W) % W;
        const idx = yy * W + px;
        const fade = 1 - Math.abs(dx) / (w + 1);
        height[idx] = clamp01(height[idx] - 0.18 * fade);
        colour[idx * 3] *= 1 - 0.72 * fade;
        colour[idx * 3 + 1] *= 1 - 0.72 * fade;
        colour[idx * 3 + 2] *= 1 - 0.70 * fade;
      }
    }
  }

  const cCtx = cCanvas.getContext('2d');
  const cImg = cCtx.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    cImg.data[i * 4] = Math.round(colour[i * 3] * 255);
    cImg.data[i * 4 + 1] = Math.round(colour[i * 3 + 1] * 255);
    cImg.data[i * 4 + 2] = Math.round(colour[i * 3 + 2] * 255);
    cImg.data[i * 4 + 3] = 255;
  }
  cCtx.putImageData(cImg, 0, 0);

  const nCtx = nCanvas.getContext('2d');
  const nImg = nCtx.createImageData(W, H);
  const strength = 10.0;
  for (let yy = 0; yy < H; yy++) {
    const ym = (yy - 1 + H) % H, yp = (yy + 1) % H;
    for (let xx = 0; xx < W; xx++) {
      const xm = (xx - 1 + W) % W, xp = (xx + 1) % W;
      const gx = height[yy * W + xp] - height[yy * W + xm];
      const gy = height[yp * W + xx] - height[ym * W + xx];
      let nx = -gx * strength, ny = -gy * strength, nz = 1;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= inv; ny *= inv; nz *= inv;
      const i4 = (yy * W + xx) * 4;
      nImg.data[i4] = Math.round((nx * 0.5 + 0.5) * 255);
      nImg.data[i4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nImg.data[i4 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nImg.data[i4 + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  return {
    color: makeTexture(cCanvas, true),
    normal: makeTexture(nCanvas, false),
  };
}

const leafTextureCache = new Map();

export function makeLeafTexture(baseHex, edgeHex, seed = 1) {
  const key = `${baseHex}:${edgeHex}`;
  if (leafTextureCache.has(key)) return leafTextureCache.get(key);
  const canvas = makeCanvas(160, 320);
  if (!canvas) return bareTexture();
  const ctx = canvas.getContext('2d');
  const rng = makeRng(700 + seed * 31);

  ctx.clearRect(0, 0, 160, 320);

  // stem
  ctx.strokeStyle = edgeHex;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(80, 314);
  ctx.lineTo(80, 294);
  ctx.stroke();

  // lanceolate blade silhouette
  ctx.beginPath();
  ctx.moveTo(80, 294);
  ctx.bezierCurveTo(64, 264, 28, 216, 30, 148);
  ctx.bezierCurveTo(32, 86, 58, 44, 80, 10);
  ctx.bezierCurveTo(102, 44, 128, 86, 130, 148);
  ctx.bezierCurveTo(132, 216, 96, 264, 80, 294);
  ctx.closePath();

  ctx.save();
  ctx.clip();
  const grad = ctx.createRadialGradient(80, 146, 8, 80, 146, 114);
  grad.addColorStop(0, baseHex);
  grad.addColorStop(0.58, baseHex);
  grad.addColorStop(1, edgeHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 160, 320);

  // subtle blotches
  for (let i = 0; i < 38; i++) {
    ctx.fillStyle = rng() < 0.45
      ? 'rgba(255,255,210,0.06)'
      : 'rgba(18,36,10,0.07)';
    ctx.beginPath();
    ctx.ellipse(26 + rng() * 108, 46 + rng() * 220, 2 + rng() * 6, 1.5 + rng() * 4, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // midrib
  ctx.strokeStyle = edgeHex;
  ctx.globalAlpha = 0.72;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(80, 292);
  ctx.bezierCurveTo(80, 220, 80, 80, 80, 16);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(244,255,205,0.44)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(80, 286);
  ctx.bezierCurveTo(80, 214, 80, 82, 80, 24);
  ctx.stroke();

  // side veins
  ctx.strokeStyle = edgeHex;
  ctx.globalAlpha = 0.36;
  ctx.lineWidth = 1.3;
  for (let v = 0; v < 9; v++) {
    const vy = 52 + v * 26;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(80, vy);
      ctx.quadraticCurveTo(80 + side * (24 + v * 0.8), vy - 6, 80 + side * (44 - v * 1.1), vy - 26 - rng() * 5);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  const tex = makeTexture(canvas, true);
  leafTextureCache.set(key, tex);
  return tex;
}

export function makeRadialTexture(size, stops) {
  const canvas = makeCanvas(size, size);
  if (!canvas) return bareTexture();
  const ctx = canvas.getContext('2d');
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  for (const [offset, colour] of stops) grad.addColorStop(offset, colour);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = makeTexture(canvas, true);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function makeSunGlowTexture() {
  return makeRadialTexture(256, [
    [0.00, 'rgba(255,246,205,1)'],
    [0.16, 'rgba(255,225,135,0.88)'],
    [0.38, 'rgba(255,166,88,0.50)'],
    [0.66, 'rgba(255,110,60,0.16)'],
    [1.00, 'rgba(255,90,45,0)'],
  ]);
}

export function makeSunCoreTexture() {
  return makeRadialTexture(128, [
    [0.00, 'rgba(255,255,240,1)'],
    [0.34, 'rgba(255,238,168,1)'],
    [0.60, 'rgba(255,196,100,0.55)'],
    [1.00, 'rgba(255,170,80,0)'],
  ]);
}

export function makeMoonGlowTexture() {
  return makeRadialTexture(256, [
    [0.00, 'rgba(205,225,255,0.9)'],
    [0.30, 'rgba(160,190,255,0.45)'],
    [0.65, 'rgba(100,135,220,0.14)'],
    [1.00, 'rgba(70,100,190,0)'],
  ]);
}

export function makeMoonDiscTexture() {
  return makeRadialTexture(128, [
    [0.00, 'rgba(244,248,255,1)'],
    [0.56, 'rgba(230,238,255,1)'],
    [0.72, 'rgba(190,208,245,0.6)'],
    [0.84, 'rgba(160,180,230,0.12)'],
    [1.00, 'rgba(140,170,220,0)'],
  ]);
}

export function makeSmokeTexture() {
  return makeRadialTexture(128, [
    [0.00, 'rgba(224,218,207,0.55)'],
    [0.30, 'rgba(205,199,188,0.35)'],
    [0.60, 'rgba(180,174,165,0.14)'],
    [1.00, 'rgba(160,155,148,0)'],
  ]);
}
