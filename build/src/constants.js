import * as THREE from 'three';

export const GRASS_Y = 0;
export const PLATEAU_R = 5.1;
export const ISLAND_R = 5.4;
export const FLOOR = GRASS_Y - 9;
export const LAKE_R = 1.2;
export const LAKE_X = 3.8;
export const LAKE_Z = 0.7;
export const LAKE_Y = GRASS_Y + 0.32;
export const LITTER_CAP = 700;
export const GRASS_N = 8000;

export const SUN_DIR = new THREE.Vector3(-0.62, 0.10, -0.52).normalize();
export const WIND_DIR = new THREE.Vector3(0.85, 0, 0.22).normalize();

export const LEAF_TONES = [
  { base: '#7cbf52', edge: '#4f8a30' },
  { base: '#6aa83f', edge: '#467c2a' },
  { base: '#8fc55d', edge: '#5c9a38' },
  { base: '#5d9836', edge: '#3c6b25' },
  { base: '#c9a84a', edge: '#9c7e2e' },
];

export const FLOWER_COLOURS = [
  '#ffffff', '#fff3a0', '#ff9ec2', '#ff6f6f',
  '#b58cff', '#fff7d6', '#ff7fb0',
];

export const SEDIMENT_COLOURS = ['#8d8478', '#756d61', '#9a9184'];

export const HOUSE_POSITIONS = [
  { x: 2.9, z: 2.4, rotY: 0.8 },
  { x: 0.8, z: -3.6, rotY: -2.1 },
];

export function domeY(x, z) {
  const r2 = x * x + z * z;
  return 0.35 * Math.max(0, 1 - r2 / (ISLAND_R * ISLAND_R));
}

export function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function windSway(px, py, pz, flex, t, w, out) {
  const phase = px * 0.6 + pz * 0.6 + py * 0.25;
  const osc = Math.sin(t * 1.4 + phase) * 0.6 + Math.sin(t * 2.3 + phase * 1.3) * 0.4;
  const amp = flex * w * 0.5;
  const amount = amp * (0.5 + 0.5 * osc);
  const x = WIND_DIR.x * amount;
  const y = -amp * 0.12;
  const z = WIND_DIR.z * amount;
  if (out) {
    out.x = x; out.y = y; out.z = z;
    return out;
  }
  return { x, y, z };
}
