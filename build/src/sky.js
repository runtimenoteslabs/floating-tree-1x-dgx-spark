import * as THREE from 'three';
import { SUN_DIR, makeRng } from './constants.js';
import {
  makeSunGlowTexture, makeSunCoreTexture,
  makeMoonGlowTexture, makeMoonDiscTexture,
} from './textures.js';

function srgbLinearColor(r, g, b) {
  const c = new THREE.Color();
  c.setRGB(r, g, b, THREE.SRGBColorSpace);
  return c;
}

const KEYFRAMES = [
  {
    tod: 0.0,
    top: [0.27, 0.50, 0.86],
    mid: [0.56, 0.72, 0.92],
    low: [0.82, 0.90, 0.97],
    fog: [0.82, 0.90, 0.97],
    glow: 0.45, star: 0.0, moon: 0.0,
    sun: '#fff4d4', sunI: 1.35,
    hemiSky: '#bfd6ff', hemiGround: '#55503f', hemiI: 0.90,
    fill: '#9fb3df', fillI: 0.34,
  },
  {
    tod: 0.22,
    top: [0.10, 0.12, 0.30],
    mid: [0.45, 0.34, 0.52],
    low: [0.98, 0.66, 0.40],
    fog: [0.97, 0.69, 0.43],
    glow: 1.0, star: 0.12, moon: 0.0,
    sun: '#ffd49a', sunI: 1.20,
    hemiSky: '#ffd9a0', hemiGround: '#261d33', hemiI: 0.62,
    fill: '#6878b8', fillI: 0.32,
  },
  {
    tod: 0.50,
    top: [0.015, 0.02, 0.07],
    mid: [0.05, 0.07, 0.17],
    low: [0.10, 0.13, 0.27],
    fog: [0.05, 0.07, 0.16],
    glow: 0.0, star: 1.0, moon: 1.0,
    sun: '#9fb4e8', sunI: 0.22,
    hemiSky: '#2a3568', hemiGround: '#06080f', hemiI: 0.30,
    fill: '#3550a0', fillI: 0.18,
  },
  {
    tod: 0.78,
    top: [0.12, 0.12, 0.32],
    mid: [0.50, 0.36, 0.46],
    low: [0.98, 0.72, 0.50],
    fog: [0.98, 0.74, 0.52],
    glow: 0.90, star: 0.12, moon: 0.25,
    sun: '#ffdca6', sunI: 1.10,
    hemiSky: '#ffe0b0', hemiGround: '#2a2238', hemiI: 0.60,
    fill: '#7080c0', fillI: 0.30,
  },
];

const DAY_LOOP = {
  ...KEYFRAMES[0],
  tod: 1.0,
  top: [...KEYFRAMES[0].top],
  mid: [...KEYFRAMES[0].mid],
  low: [...KEYFRAMES[0].low],
  fog: [...KEYFRAMES[0].fog],
};
const ALL_KEYS = [...KEYFRAMES, DAY_LOOP];

for (const kf of ALL_KEYS) {
  kf.fogLinear = srgbLinearColor(kf.fog[0], kf.fog[1], kf.fog[2]);
  kf.sunColor = new THREE.Color(kf.sun);
  kf.hemiSkyColor = new THREE.Color(kf.hemiSky);
  kf.hemiGroundColor = new THREE.Color(kf.hemiGround);
  kf.fillColor = new THREE.Color(kf.fill);
}

const DOME_VERTEX = `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const DOME_FRAGMENT = `
  precision highp float;
  varying vec3 vDir;
  uniform vec3 cTop;
  uniform vec3 cMid;
  uniform vec3 cLow;
  uniform vec3 sunDir;
  uniform float uGlow;

  void main() {
    vec3 dir = normalize(vDir);
    float y = dir.y;
    vec3 col = mix(cLow, cMid, smoothstep(0.0, 0.11, y));
    col = mix(col, cTop, smoothstep(0.11, 0.42, y));
    if (y < 0.0) {
      float depth = smoothstep(0.0, 0.32, -y);
      vec3 lower = mix(cMid * 0.72, cTop * 0.50, smoothstep(0.0, 0.42, -y));
      col = mix(col, lower, depth);
    }

    float sd = max(dot(dir, sunDir), 0.0);
    float horizonBand = exp(-pow((dir.y - 0.02) / 0.06, 2.0));
    float glow = pow(sd, 8.0) * horizonBand * uGlow;
    col += vec3(1.0, 0.34, 0.14) * glow * 0.80;

    gl_FragColor = vec4(col, 1.0);
  }
`;

const STAR_VERTEX = `
  precision highp float;
  attribute float aPhase;
  attribute float aSize;
  uniform float uTime;
  varying float vTwinkle;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float dist = max(1.0, length(mvPosition.xyz));
    vTwinkle = 0.55 + 0.45 * sin(uTime * 2.3 + aPhase);
    gl_PointSize = aSize * (310.0 / dist) * (0.88 + 0.22 * vTwinkle);
  }
`;

const STAR_FRAGMENT = `
  precision highp float;
  uniform float uOpacity;
  varying float vTwinkle;

  void main() {
    vec2 c = gl_PointCoord - vec2(0.5);
    float d = length(c);
    if (d > 0.5) discard;
    float glow = smoothstep(0.5, 0.05, d);
    vec3 col = vec3(1.0, 0.96, 0.86) * (0.65 + 0.7 * vTwinkle);
    gl_FragColor = vec4(col, glow * uOpacity);
  }
`;

function buildStars() {
  const count = 650;
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const sizes = new Float32Array(count);
  const rng = makeRng(4201);
  const TWO_PI = Math.PI * 2;

  for (let i = 0; i < count; i++) {
    const azimuth = rng() * TWO_PI;
    const y = 0.03 + rng() * 0.98;
    const horiz = Math.sqrt(Math.max(0, 1 - y * y));
    const radius = 200 + rng() * 48;
    positions[i * 3] = Math.cos(azimuth) * horiz * radius;
    positions[i * 3 + 1] = y * radius;
    positions[i * 3 + 2] = Math.sin(azimuth) * horiz * radius;
    phases[i] = rng() * TWO_PI;
    sizes[i] = 1.2 + rng() * 1.9;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.12 },
    },
    vertexShader: STAR_VERTEX,
    fragmentShader: STAR_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const stars = new THREE.Points(geo, mat);
  stars.frustumCulled = false;
  stars.renderOrder = 1;
  return stars;
}

function buildSun() {
  const group = new THREE.Group();
  const haloMat = new THREE.SpriteMaterial({
    map: makeSunGlowTexture(),
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  const coreMat = new THREE.SpriteMaterial({
    map: makeSunCoreTexture(),
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.set(48, 48, 1);
  const core = new THREE.Sprite(coreMat);
  core.scale.set(15, 15, 1);
  group.add(halo);
  group.add(core);
  group.position.copy(SUN_DIR).multiplyScalar(230);
  group.userData.haloMat = haloMat;
  group.userData.coreMat = coreMat;
  return group;
}

function buildMoon() {
  const group = new THREE.Group();
  const glowMat = new THREE.SpriteMaterial({
    map: makeMoonGlowTexture(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  const discMat = new THREE.SpriteMaterial({
    map: makeMoonDiscTexture(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.scale.set(34, 34, 1);
  const disc = new THREE.Sprite(discMat);
  disc.scale.set(8, 8, 1);
  group.add(glow);
  group.add(disc);
  const moonDir = new THREE.Vector3(-SUN_DIR.x, 0.90, -SUN_DIR.z).normalize();
  group.position.copy(moonDir).multiplyScalar(220);
  group.userData.glowMat = glowMat;
  group.userData.discMat = discMat;
  return group;
}

function buildClouds() {
  const rng = makeRng(8317);
  const blocksGeo = new THREE.BoxGeometry(1, 1, 1);
  const sunHoriz = new THREE.Vector2(SUN_DIR.x, SUN_DIR.z).normalize();
  const sunAngle = Math.atan2(SUN_DIR.z, SUN_DIR.x);
  const offsets = [-1.18, -0.62, -0.08, 0.44, 0.92, 1.55];
  const coolColour = new THREE.Color('#98a7cf');
  const goldColour = new THREE.Color('#ffc47a');
  const tmpColour = new THREE.Color();
  const clouds = [];

  for (let ci = 0; ci < offsets.length; ci++) {
    const angle = sunAngle + offsets[ci];
    const radius = 106 + rng() * 44;
    const cx = Math.cos(angle) * radius;
    const cz = Math.sin(angle) * radius;
    const cy = 18 + rng() * 26;
    const dir = new THREE.Vector2(cx, cz).normalize();
    const dot = Math.max(0, dir.dot(sunHoriz));
    const goldFactor = THREE.MathUtils.smoothstep(dot, 0.48, 0.94);
    tmpColour.copy(coolColour).lerp(goldColour, goldFactor);

    const mat = new THREE.MeshLambertMaterial({
      color: tmpColour.clone(),
      emissive: tmpColour.clone().multiplyScalar(0.40),
      fog: false,
      flatShading: true,
    });

    const cluster = new THREE.Group();
    cluster.position.set(cx, cy, cz);
    cluster.rotation.y = angle + Math.PI * 0.5;
    const blockCount = 7 + Math.floor(rng() * 5);
    for (let b = 0; b < blockCount; b++) {
      const bx = (rng() - 0.5) * 14;
      const by = (rng() - 0.5) * 4.2;
      const bz = (rng() - 0.5) * 7;
      const sx = 3.0 + rng() * 4.5;
      const sy = 1.4 + rng() * 2.6;
      const sz = 2.6 + rng() * 3.8;
      const block = new THREE.Mesh(blocksGeo, mat);
      block.position.set(bx, by, bz);
      block.scale.set(sx, sy, sz);
      cluster.add(block);
    }
    clouds.push(cluster);
    cluster.userData.cloudMat = mat;
  }
  return clouds;
}

function findSceneLights(scene) {
  if (scene.userData && scene.userData.lights) return scene.userData.lights;
  let hemi = null, sun = null, fill = null;
  scene.traverse((o) => {
    if (o.isHemisphereLight) hemi = o;
    else if (o.isDirectionalLight) {
      if (o.castShadow) sun = o;
      else fill = o;
    }
  });
  return { hemi, sun, fill };
}

export function buildSky(scene) {
  const domeUniforms = {
    cTop: { value: new THREE.Color(0.085, 0.10, 0.26) },
    cMid: { value: new THREE.Color(0.42, 0.33, 0.50) },
    cLow: { value: new THREE.Color(0.98, 0.66, 0.40) },
    sunDir: { value: SUN_DIR.clone().normalize() },
    uGlow: { value: 1.0 },
  };

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(280, 64, 40),
    new THREE.ShaderMaterial({
      uniforms: domeUniforms,
      vertexShader: DOME_VERTEX,
      fragmentShader: DOME_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: true,
      fog: false,
    })
  );
  dome.renderOrder = -2;
  scene.add(dome);

  const stars = buildStars();
  scene.add(stars);

  const sun = buildSun();
  scene.add(sun);

  const moonGroup = buildMoon();
  scene.add(moonGroup);

  const clouds = buildClouds();
  for (const cloud of clouds) scene.add(cloud);

  const lights = findSceneLights(scene);
  const intensityScale = (scene.userData && scene.userData.intensityScale) || Math.PI;
  const tmpColour = new THREE.Color();
  const tmpSun = new THREE.Color();
  const tmpHemiSky = new THREE.Color();
  const tmpHemiGround = new THREE.Color();
  const tmpFill = new THREE.Color();

  let current = { tod: 0.22, star: 0, moon: 0, glow: 1 };

  const applyDayNight = (tod) => {
    let t = ((tod % 1) + 1) % 1;
    if (t === 1) t = 0;
    let k0 = ALL_KEYS[0], k1 = ALL_KEYS[ALL_KEYS.length - 1];
    for (let i = 0; i < ALL_KEYS.length - 1; i++) {
      if (t >= ALL_KEYS[i].tod && t <= ALL_KEYS[i + 1].tod) {
        k0 = ALL_KEYS[i];
        k1 = ALL_KEYS[i + 1];
        break;
      }
    }
    const span = k1.tod - k0.tod;
    const alpha = span > 0 ? (t - k0.tod) / span : 0;

    const mixRaw = (out, a, b) => {
      out.setRGB(
        a[0] + (b[0] - a[0]) * alpha,
        a[1] + (b[1] - a[1]) * alpha,
        a[2] + (b[2] - a[2]) * alpha
      );
    };
    mixRaw(domeUniforms.cTop.value, k0.top, k1.top);
    mixRaw(domeUniforms.cMid.value, k0.mid, k1.mid);
    mixRaw(domeUniforms.cLow.value, k0.low, k1.low);

    const glow = k0.glow + (k1.glow - k0.glow) * alpha;
    const star = k0.star + (k1.star - k0.star) * alpha;
    const moonOpacity = k0.moon + (k1.moon - k0.moon) * alpha;
    domeUniforms.uGlow.value = glow;
    stars.material.uniforms.uOpacity.value = star;

    if (scene.fog) {
      tmpColour.copy(k0.fogLinear).lerp(k1.fogLinear, alpha);
      scene.fog.color.copy(tmpColour);
    }

    if (lights.sun) {
      tmpSun.copy(k0.sunColor).lerp(k1.sunColor, alpha);
      lights.sun.color.copy(tmpSun);
      lights.sun.intensity = (k0.sunI + (k1.sunI - k0.sunI) * alpha) * intensityScale;
    }
    if (lights.hemi) {
      tmpHemiSky.copy(k0.hemiSkyColor).lerp(k1.hemiSkyColor, alpha);
      tmpHemiGround.copy(k0.hemiGroundColor).lerp(k1.hemiGroundColor, alpha);
      lights.hemi.color.copy(tmpHemiSky);
      lights.hemi.groundColor.copy(tmpHemiGround);
      lights.hemi.intensity = (k0.hemiI + (k1.hemiI - k0.hemiI) * alpha) * intensityScale;
    }
    if (lights.fill) {
      tmpFill.copy(k0.fillColor).lerp(k1.fillColor, alpha);
      lights.fill.color.copy(tmpFill);
      lights.fill.intensity = (k0.fillI + (k1.fillI - k0.fillI) * alpha) * intensityScale;
    }

    sun.userData.haloMat.opacity = glow * 0.55;
    sun.userData.coreMat.opacity = glow * 0.98;
    moonGroup.userData.glowMat.opacity = moonOpacity * 0.40;
    moonGroup.userData.discMat.opacity = moonOpacity;

    current = { tod: t, star, moon: moonOpacity, glow };
    return current;
  };

  applyDayNight(0.22);

  return { dome, stars, sun, moon: moonGroup, clouds, applyDayNight, current };
}
