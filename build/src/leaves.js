import * as THREE from 'three';
import {
  GRASS_Y, PLATEAU_R, FLOOR, LAKE_R, LAKE_X, LAKE_Z, LAKE_Y,
  LITTER_CAP, WIND_DIR, LEAF_TONES, domeY, makeRng,
} from './constants.js';
import { makeLeafTexture } from './textures.js';

export const ATTACHED = 0;
export const FALLING = 1;
export const LANDED = 2;
export const REGROW = 3;

const GRAVITY = 3.2;
const TERMINAL = 1.5;
const WIND_PUSH = 1.3;
const AIR_DRAG = 0.8;
const TONE_WEIGHTS = [0.28, 0.25, 0.22, 0.17, 0.08];

export function makeLeafGeometry() {
  const geometry = new THREE.PlaneGeometry(0.6, 1.2, 4, 8);
  geometry.translate(0, 0.6, 0);
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = Math.max(0, Math.min(1, y / 1.2));
    const cup = -0.085 * Math.pow(x / 0.3, 2);
    const bow = 0.16 * t * t;
    pos.setZ(i, cup + bow);
  }
  geometry.attributes.position.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

function pickTone(rng) {
  let r = rng();
  for (let i = 0; i < TONE_WEIGHTS.length; i++) {
    r -= TONE_WEIGHTS[i];
    if (r <= 0) return i;
  }
  return TONE_WEIGHTS.length - 1;
}

function surfaceHeight(x, z) {
  if (Math.hypot(x - LAKE_X, z - LAKE_Z) < LAKE_R) return LAKE_Y + 0.015;
  return domeY(x, z) + 0.025;
}

export function buildLeaves(scene, leafSlots) {
  const leafGeometry = makeLeafGeometry();
  const toneTextures = [];
  const toneMaterials = [];
  const depthMaterials = [];

  for (let i = 0; i < LEAF_TONES.length; i++) {
    const tone = LEAF_TONES[i];
    const texture = makeLeafTexture(tone.base, tone.edge, i);
    toneTextures.push(texture);

    const emissive = new THREE.Color(tone.base).multiplyScalar(0.05);
    const material = new THREE.MeshStandardMaterial({
      map: texture,
      alphaTest: 0.28,
      side: THREE.DoubleSide,
      roughness: 0.70,
      metalness: 0,
      color: 0xffffff,
      emissive,
      emissiveIntensity: 1.0,
    });
    toneMaterials.push(material);

    const depthMat = new THREE.MeshDepthMaterial({
      map: texture,
      alphaTest: 0.34,
      depthPacking: THREE.RGBADepthPacking,
    });
    depthMaterials.push(depthMat);
  }

  const rng = makeRng(9291);
  const leaves = [];
  const toneCounts = new Array(LEAF_TONES.length).fill(0);
  const TWO_PI = Math.PI * 2;

  for (let i = 0; i < leafSlots.length; i++) {
    const slot = leafSlots[i];
    const tone = pickTone(rng);
    toneCounts[tone]++;
    const home = slot.pos.clone();
    const phase = rng() * TWO_PI;
    const swayPhase = home.x * 0.6 + home.z * 0.6 + home.y * 0.25;
    leaves.push({
      state: ATTACHED,
      home,
      p: home.clone(),
      v: new THREE.Vector3(),
      hidden: false,
      grow: 1,
      quat: slot.quat.clone(),
      size: slot.size,
      flex: slot.flex,
      phase,
      swayPhase,
      swayF: 0.72 + rng() * 0.55,
      timer: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      rRx: 0,
      rRy: 0,
      rRz: 0,
      rvx: 0,
      rvy: 0,
      rvz: 0,
      tone,
      meshIndex: tone,
      instanceIndex: 0,
      landedAt: -1,
    });
  }

  const meshes = [];
  const instanceCounters = new Array(LEAF_TONES.length).fill(0);
  const dummyMatrix = new THREE.Matrix4();
  const dummyScale = new THREE.Vector3();
  const dummyPosition = new THREE.Vector3();
  const jitterColour = new THREE.Color();

  for (let ti = 0; ti < LEAF_TONES.length; ti++) {
    const count = toneCounts[ti];
    const mesh = new THREE.InstancedMesh(leafGeometry, toneMaterials[ti], Math.max(1, count));
    mesh.count = count;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.customDepthMaterial = depthMaterials[ti];
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    meshes.push(mesh);
    scene.add(mesh);
  }

  // initial transforms + slight per-leaf tone jitter
  for (let i = 0; i < leaves.length; i++) {
    const leaf = leaves[i];
    const ti = leaf.meshIndex;
    const inst = instanceCounters[ti]++;
    leaf.instanceIndex = inst;
    dummyScale.setScalar(leaf.size * leaf.grow);
    dummyMatrix.compose(leaf.p, leaf.quat, dummyScale);
    meshes[ti].setMatrixAt(inst, dummyMatrix);
    const r = rng();
    const g = rng();
    const b = rng();
    jitterColour.setRGB(
      0.88 + r * 0.17,
      0.89 + g * 0.17,
      0.84 + b * 0.18
    );
    meshes[ti].setColorAt(inst, jitterColour);
  }

  for (let ti = 0; ti < meshes.length; ti++) {
    meshes[ti].instanceMatrix.needsUpdate = true;
    if (meshes[ti].instanceColor) meshes[ti].instanceColor.needsUpdate = true;
  }

  const landedQueue = [];
  const tempQuat = new THREE.Quaternion();
  const tempFlutterA = new THREE.Quaternion();
  const tempFlutterB = new THREE.Quaternion();
  const tempEuler = new THREE.Euler();
  const tempScale = new THREE.Vector3();
  const tempMatrix = new THREE.Matrix4();
  const X_AXIS = new THREE.Vector3(1, 0, 0);
  const Y_AXIS = new THREE.Vector3(0, 1, 0);

  const tick = (dt, t, opts = {}) => {
    dt = Math.min(Math.max(dt, 0), 0.1);
    const wind = opts.wind != null ? opts.wind : 0.35;
    const activeCount = opts.activeCount != null ? opts.activeCount : leaves.length;
    const fallRate = opts.fallRate != null ? opts.fallRate : 0;
    const render = opts.render === true;
    const windX = WIND_DIR.x;
    const windZ = WIND_DIR.z;
    const pushX = windX * wind * WIND_PUSH;
    const pushZ = windZ * wind * WIND_PUSH;
    const perpX = windZ;
    const perpZ = -windX;

    for (let i = 0; i < leaves.length; i++) {
      const leaf = leaves[i];
      leaf.hidden = i >= activeCount;
      const state = leaf.state;

      if (state === ATTACHED) {
        if (leaf.grow < 1) leaf.grow = Math.min(1, leaf.grow + dt * 0.95);
        const phase = leaf.swayPhase;
        const osc = Math.sin(t * 1.4 + phase) * 0.6 + Math.sin(t * 2.3 + phase * 1.3) * 0.4;
        const amp = leaf.flex * wind * 0.5;
        const amount = amp * (0.5 + 0.5 * osc);
        leaf.p.x = leaf.home.x + windX * amount;
        leaf.p.y = leaf.home.y - amp * 0.12;
        leaf.p.z = leaf.home.z + windZ * amount;

        if (!leaf.hidden && leaf.grow > 0.65) {
          const prob = (fallRate * 0.02 + wind * 0.003) * dt;
          if (Math.random() < prob) {
            leaf.state = FALLING;
            leaf.rvx = (Math.random() - 0.5) * 6.0;
            leaf.rvy = (Math.random() - 0.5) * 4.5;
            leaf.rvz = (Math.random() - 0.5) * 4.5;
            leaf.rx = Math.random() * TWO_PI;
            leaf.ry = Math.random() * TWO_PI;
            leaf.rz = Math.random() * TWO_PI;
            leaf.v.set(
              windX * wind * 0.38 + (Math.random() - 0.5) * 0.4,
              -0.12 - Math.random() * 0.18,
              windZ * wind * 0.38 + (Math.random() - 0.5) * 0.4
            );
            leaf.timer = 0;
          }
        }
      } else if (state === FALLING) {
        leaf.v.y -= GRAVITY * dt;
        leaf.v.x += pushX * dt;
        leaf.v.z += pushZ * dt;
        const flutter = Math.sin(t * 2.7 + leaf.phase) * 0.85 * dt;
        leaf.v.x += perpX * flutter;
        leaf.v.z += perpZ * flutter;
        leaf.v.y += Math.sin(t * 3.6 + leaf.phase * 1.3) * 0.18 * dt;
        leaf.v.multiplyScalar(Math.max(0, 1 - AIR_DRAG * dt));
        if (leaf.v.y < -TERMINAL) leaf.v.y = -TERMINAL;

        leaf.p.x += leaf.v.x * dt;
        leaf.p.y += leaf.v.y * dt;
        leaf.p.z += leaf.v.z * dt;
        leaf.rx += leaf.rvx * dt;
        leaf.ry += leaf.rvy * dt;
        leaf.rz += leaf.rvz * dt;

        const r2 = leaf.p.x * leaf.p.x + leaf.p.z * leaf.p.z;
        if (r2 <= PLATEAU_R * PLATEAU_R) {
          const surf = surfaceHeight(leaf.p.x, leaf.p.z);
          if (leaf.p.y <= surf + 0.025 && leaf.p.y >= -0.5) {
            leaf.state = LANDED;
            leaf.p.y = surf + 0.012 + Math.random() * 0.015;
            leaf.v.set(0, 0, 0);
            leaf.rRx = -Math.PI / 2 + (Math.random() - 0.5) * 0.26;
            leaf.rRy = Math.random() * TWO_PI;
            leaf.rRz = (Math.random() - 0.5) * 0.24;
            leaf.landedAt = t;
            landedQueue.push(i);
          }
        }
        if (leaf.state === FALLING && leaf.p.y < FLOOR) {
          leaf.state = REGROW;
          leaf.timer = 2 + Math.random() * 3;
          leaf.v.set(0, 0, 0);
          leaf.grow = 0;
          leaf.rx = leaf.ry = leaf.rz = 0;
          leaf.p.copy(leaf.home);
        }
      } else if (state === LANDED) {
        if (leaf.hidden && leaf.grow > 0) leaf.grow = Math.max(0, leaf.grow - dt * 3.0);
      } else if (state === REGROW) {
        leaf.timer -= dt;
        if (leaf.timer <= 0) {
          leaf.state = ATTACHED;
          leaf.grow = 0;
          leaf.timer = 0;
          leaf.v.set(0, 0, 0);
          leaf.rx = leaf.ry = leaf.rz = 0;
          leaf.p.copy(leaf.home);
        }
      }
    }

    // quiet litter cap: oldest landed leaves cycle back into regrow
    while (landedQueue.length > LITTER_CAP) {
      const oldIdx = landedQueue.shift();
      const oldLeaf = leaves[oldIdx];
      if (oldLeaf && oldLeaf.state === LANDED) {
        oldLeaf.state = REGROW;
        oldLeaf.timer = 1.8 + Math.random() * 2.2;
        oldLeaf.v.set(0, 0, 0);
        oldLeaf.grow = 0;
        oldLeaf.rx = oldLeaf.ry = oldLeaf.rz = 0;
        oldLeaf.p.copy(oldLeaf.home);
        oldLeaf.landedAt = -1;
      }
    }

    if (render) {
      for (let i = 0; i < leaves.length; i++) {
        const leaf = leaves[i];
        let scale = 0;
        if (!leaf.hidden && leaf.state !== REGROW) {
          if (leaf.state === ATTACHED) {
            scale = leaf.size * leaf.grow;
            tempQuat.copy(leaf.quat);
            tempFlutterA.setFromAxisAngle(X_AXIS, Math.sin(t * 3.0 + leaf.phase) * 0.18 * wind * leaf.swayF);
            tempQuat.multiply(tempFlutterA);
            tempFlutterB.setFromAxisAngle(Y_AXIS, Math.sin(t * 1.9 + leaf.phase * 1.7) * 0.10 * wind * leaf.swayF);
            tempQuat.multiply(tempFlutterB);
          } else if (leaf.state === FALLING) {
            scale = leaf.size;
            tempEuler.set(leaf.rx, leaf.ry, leaf.rz, 'XYZ');
            tempQuat.setFromEuler(tempEuler);
          } else {
            scale = leaf.size;
            tempEuler.set(leaf.rRx, leaf.rRy, leaf.rRz, 'YXZ');
            tempQuat.setFromEuler(tempEuler);
          }
        } else {
          tempQuat.identity();
        }
        tempScale.setScalar(scale);
        tempMatrix.compose(leaf.p, tempQuat, tempScale);
        meshes[leaf.meshIndex].setMatrixAt(leaf.instanceIndex, tempMatrix);
      }
      for (let ti = 0; ti < meshes.length; ti++) {
        meshes[ti].instanceMatrix.needsUpdate = true;
      }
    }
  };

  return { leaves, meshes, tick };
}
