import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WIND_DIR, makeRng, domeY } from './constants.js';
import { buildBarkTextures } from './textures.js';

const UP = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const CROWN_CENTER = new THREE.Vector3(0, 7.9, 0);
const MAX_DEPTH = 4;
const HEAVY_PUFFS = 60;

function buildTrunkGeometry() {
  const radialSegments = 48;
  const heightSegments = 30;
  const radiusTop = 0.62;
  const radiusBottom = 1.55;
  const height = 4.6;
  const geometry = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments, heightSegments, false);
  const pos = geometry.attributes.position;
  const sideCount = (radialSegments + 1) * (heightSegments + 1);

  for (let i = 0; i < sideCount; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const worldY = pos.getY(i) + height * 0.5;
    const r = Math.sqrt(x * x + z * z);
    if (r < 1e-5) continue;
    const theta = Math.atan2(z, x);

    const flute = 1
      + 0.10 * Math.sin(theta * 5 + worldY * 0.55)
      + 0.055 * Math.sin(theta * 11 - worldY * 0.8)
      + 0.03 * Math.sin(theta * 17 + worldY * 0.3);
    const flare = 1
      + 0.45 * Math.exp(-worldY * 1.5)
      * (0.56 + 0.44 * Math.sin(theta * 6 + 0.7) + 0.20 * Math.cos(theta * 3 - 0.4));
    const twist = worldY * 0.12 + 0.10 * Math.sin(worldY * 0.7);
    const newTheta = theta + twist;
    const newR = r * flute * flare;
    pos.setX(i, Math.cos(newTheta) * newR);
    pos.setZ(i, Math.sin(newTheta) * newR);
  }

  geometry.translate(0, height * 0.5, 0);
  geometry.computeVertexNormals();
  return geometry;
}

function buildRootMesh(trunkMat, index, rng) {
  const angle = (index / 7) * Math.PI * 2 + (rng() - 0.5) * 0.25;
  const cx = Math.cos(angle), cz = Math.sin(angle);
  const tx = -cz, tz = cx;
  const pts = [
    new THREE.Vector3(cx * 0.85, 0.72, cz * 0.85),
    new THREE.Vector3(cx * 1.75 + tx * 0.16, domeY(cx * 1.75, cz * 1.75) + 0.18, cz * 1.75 + tz * 0.16),
    new THREE.Vector3(cx * 2.45 - tx * 0.18, domeY(cx * 2.45, cz * 2.45) + 0.12, cz * 2.45 - tz * 0.18),
    new THREE.Vector3(cx * 3.15 + tx * 0.10, domeY(cx * 3.15, cz * 3.15) + 0.07, cz * 3.15 + tz * 0.10),
  ];
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.55);
  const geometry = new THREE.TubeGeometry(curve, 12, 0.16, 6, false);
  const mesh = new THREE.Mesh(geometry, trunkMat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makeBarkMaterial(textures, withWind = false) {
  const material = new THREE.MeshStandardMaterial({
    map: textures.color,
    normalMap: textures.normal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughness: 0.96,
    metalness: 0,
    color: 0xffffff,
  });

  if (withWind) {
    const uniforms = {
      uTime: { value: 0 },
      uWind: { value: 0.35 },
      uWindDir: { value: WIND_DIR.clone().normalize() },
    };
    material.userData.uniforms = uniforms;
    material.customProgramCacheKey = () => 'floatingTreeBranchWindSway';
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uniforms.uTime;
      shader.uniforms.uWind = uniforms.uWind;
      shader.uniforms.uWindDir = uniforms.uWindDir;
      shader.vertexShader = `
        uniform float uTime;
        uniform float uWind;
        uniform vec3 uWindDir;
        attribute float aFlex;
      ` + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
          vec3 transformed = vec3(position);
          float swayPhase = position.x * 0.6 + position.z * 0.6 + position.y * 0.25;
          float swayOsc = sin(uTime * 1.4 + swayPhase) * 0.6 + sin(uTime * 2.3 + swayPhase * 1.3) * 0.4;
          float swayAmp = aFlex * uWind * 0.5;
          vec3 swayOffset = uWindDir * (swayAmp * (0.5 + 0.5 * swayOsc));
          swayOffset.y -= swayAmp * 0.12;
          transformed += swayOffset;
        `
      );
    };
  }
  return material;
}

export function buildTree(scene) {
  const rng = makeRng(314159);

  const barkTextures = buildBarkTextures();
  if (barkTextures.color && barkTextures.color.repeat) {
    barkTextures.color.repeat.set(2, 4);
    barkTextures.normal.repeat.set(2, 4);
  }

  const trunkMaterial = makeBarkMaterial(barkTextures, false);
  const branchMaterial = makeBarkMaterial(barkTextures, true);

  // trunk
  const trunkGeometry = buildTrunkGeometry();
  const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  trunk.name = 'floatingTreeTrunk';
  scene.add(trunk);

  // surface roots
  for (let r = 0; r < 7; r++) {
    const root = buildRootMesh(trunkMaterial, r, rng);
    scene.add(root);
  }

  // recursive branch skeleton
  const segmentGeometries = [];
  const nodes = [];
  const tips = [];
  const TWO_PI = Math.PI * 2;
  const ONE = new THREE.Vector3(1, 1, 1);
  const upQuat = new THREE.Quaternion();
  const transformMatrix = new THREE.Matrix4();

  const addSegment = (start, end, radiusStart, radiusEnd, flexStart, flexEnd, dir) => {
    const length = start.distanceTo(end);
    if (length < 1e-4) return;
    const geometry = new THREE.CylinderGeometry(radiusEnd, radiusStart, length, 8, 3, true);
    geometry.translate(0, length * 0.5, 0);
    const posAttr = geometry.attributes.position;
    const flexArr = new Float32Array(posAttr.count);
    for (let i = 0; i < posAttr.count; i++) {
      const t = Math.max(0, Math.min(1, posAttr.getY(i) / length));
      flexArr[i] = flexStart + (flexEnd - flexStart) * t;
    }
    geometry.setAttribute('aFlex', new THREE.BufferAttribute(flexArr, 1));

    upQuat.setFromUnitVectors(UP, dir);
    transformMatrix.compose(start, upQuat, ONE);
    geometry.applyMatrix4(transformMatrix);
    segmentGeometries.push(geometry);
  };

  const grow = (start, dir, radius, length, depth, rootAngle) => {
    const end = start.clone().addScaledVector(dir, length);
    const radiusEnd = radius * 0.86;
    const flexStart = Math.min(0.88, 0.12 + depth * 0.18);
    const flexEnd = Math.min(1, flexStart + (depth >= MAX_DEPTH ? 1 - flexStart : 0.18));
    addSegment(start, end, radius, radiusEnd, flexStart, flexEnd, dir);

    const node = {
      pos: end.clone(),
      dir: dir.clone(),
      radius: radiusEnd,
      flex: flexEnd,
      depth,
    };
    nodes.push(node);

    if (depth >= MAX_DEPTH) {
      tips.push(node);
      return node;
    }

    let childCount;
    if (depth === 0) {
      childCount = 3;
    } else {
      const roll = rng();
      childCount = roll < 0.55 ? 2 : roll < 0.94 ? 3 : 4;
    }

    const hr = Math.hypot(end.x, end.z);
    let commonRadial = null;
    if (hr > 0.4) commonRadial = new THREE.Vector3(end.x, 0, end.z).normalize();
    const baseAngle = rootAngle != null ? rootAngle : Math.atan2(dir.z, dir.x);
    const parentHoriz = new THREE.Vector3(dir.x, 0, dir.z);

    for (let c = 0; c < childCount; c++) {
      let radial;
      if (commonRadial) {
        radial = commonRadial.clone();
        // keep a subtle angular separation for neighbouring children
        const sep = (c - (childCount - 1) / 2) * 0.10;
        radial.applyAxisAngle(UP, sep);
      } else {
        const ang = baseAngle + (c / childCount) * TWO_PI + (rng() - 0.5) * 0.4;
        radial = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang));
      }
      const tangent = new THREE.Vector3(-radial.z, 0, radial.x);
      const out = (depth === 0 ? 0.42 : 0.33) + rng() * 0.20 - (depth >= 3 ? 0.08 : 0);
      const tanSpread = (c - (childCount - 1) / 2) * 0.26 + (rng() - 0.5) * 0.36;
      const lift = 0.58 + depth * 0.28 + (rng() - 0.5) * 0.16;

      // steer back toward the crown centre once a branch reaches the crown shell
      const radialNow = Math.hypot(end.x, end.z);
      const inward = radialNow > 4.7 ? (radialNow - 4.7) * 0.78 : 0;

      const childDir = new THREE.Vector3(
        dir.x * 0.34 + parentHoriz.x * 0.05 + radial.x * (out - inward) + tangent.x * tanSpread,
        dir.y * 0.28 + lift,
        dir.z * 0.34 + parentHoriz.z * 0.05 + radial.z * (out - inward) + tangent.z * tanSpread
      ).normalize();

      const childLen = length * (0.63 + rng() * 0.07);
      const childRadius = radius * 0.74;
      const childRootAngle = commonRadial ? null : baseAngle;
      grow(end, childDir, childRadius, childLen, depth + 1, childRootAngle);
    }
    return node;
  };

  // 5 primary branches around the upper trunk
  const primaryLowPoints = [];
  for (let p = 0; p < 5; p++) {
    const angle = (p / 5) * TWO_PI + 0.38 + (rng() - 0.5) * 0.18;
    const radial = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
    const startY = 4.05 + (rng() - 0.5) * 0.35;
    const start = new THREE.Vector3(radial.x * 0.35, startY, radial.z * 0.35);
    const dir = new THREE.Vector3(radial.x * 0.86, 0.38, radial.z * 0.86).normalize();
    const primaryLength = 2.75 + rng() * 0.25;
    grow(start, dir, 0.47, primaryLength, 0, null);
    primaryLowPoints.push(start.clone().addScaledVector(dir, primaryLength * 0.56));
  }

  // central leader
  const leaderDir = new THREE.Vector3((rng() - 0.5) * 0.10, 1.0, (rng() - 0.5) * 0.10).normalize();
  grow(new THREE.Vector3(0, 4.25, 0), leaderDir, 0.45, 2.55, 0, 0.35);

  const merged = mergeGeometries(segmentGeometries, false);
  for (const g of segmentGeometries) g.dispose();
  merged.computeBoundingSphere();
  merged.computeBoundingBox();

  const branchMesh = new THREE.Mesh(merged, branchMaterial);
  branchMesh.castShadow = true;
  branchMesh.receiveShadow = true;
  branchMesh.name = 'floatingTreeBranches';
  scene.add(branchMesh);

  // pick heavy puff centres spread across the twig tips (farthest point sampling)
  const heavySet = new Set();
  const heavyTarget = Math.min(HEAVY_PUFFS, tips.length);
  if (tips.length > 0) {
    let first = 0;
    let bestD = -1;
    for (let i = 0; i < tips.length; i++) {
      const d = tips[i].pos.distanceToSquared(CROWN_CENTER);
      if (d > bestD) { bestD = d; first = i; }
    }
    heavySet.add(first);
    const minDist = tips.map((tip) => tip.pos.distanceToSquared(tips[first].pos));
    while (heavySet.size < heavyTarget) {
      let next = -1;
      let best = -1;
      for (let i = 0; i < tips.length; i++) {
        if (!heavySet.has(i) && minDist[i] > best) { best = minDist[i]; next = i; }
      }
      if (next < 0) break;
      heavySet.add(next);
      for (let i = 0; i < tips.length; i++) {
        if (!heavySet.has(i)) {
          const d = tips[i].pos.distanceToSquared(tips[next].pos);
          if (d < minDist[i]) minDist[i] = d;
        }
      }
    }
  }

  const leafSlots = [];

  const addCluster = (centre, flex, count, spread, sizeMin, sizeMax) => {
    for (let l = 0; l < count; l++) {
      const theta = rng() * TWO_PI;
      const cosPhi = 2 * rng() - 1;
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      const dir = new THREE.Vector3(sinPhi * Math.cos(theta), cosPhi, sinPhi * Math.sin(theta));
      // slightly favour the outer half of each puff so the crown silhouette is leafy
      const rr = spread * (0.30 + 0.70 * Math.cbrt(rng()));
      const pos = centre.clone().addScaledVector(dir, rr);
      const size = sizeMin + rng() * (sizeMax - sizeMin);

      const outward = pos.clone().sub(CROWN_CENTER);
      if (outward.lengthSq() < 0.06) outward.copy(dir);
      outward.normalize();

      const quat = new THREE.Quaternion().setFromUnitVectors(UP, outward);
      const yaw = new THREE.Quaternion().setFromAxisAngle(UP, rng() * TWO_PI);
      quat.multiply(yaw);
      const tilt = new THREE.Quaternion().setFromAxisAngle(X_AXIS, (rng() - 0.5) * 0.62);
      quat.multiply(tilt);

      leafSlots.push({ pos, quat, size, flex });
    }
  };

  // heavy puffs at the selected twig tips
  const heavyLeaves = 120;
  for (let i = 0; i < tips.length; i++) {
    if (heavySet.has(i)) {
      addCluster(tips[i].pos, tips[i].flex, heavyLeaves, 0.66, 0.36, 0.58);
    }
  }

  // low foliage near the crown base on the primary branches
  for (const point of primaryLowPoints) {
    addCluster(point, 0.16, 6, 0.24, 0.30, 0.42);
  }

  // smaller clusters along finer branches (and a little low foliage on primaries)
  let nonTipSpreads = 0;
  for (const node of nodes) {
    if (node.depth >= MAX_DEPTH) continue;
    if (node.depth === 0) {
      addCluster(node.pos, node.flex, 10, 0.50, 0.30, 0.48);
      nonTipSpreads += 10;
    } else if (node.depth === 1) {
      addCluster(node.pos, node.flex, 14, 0.44, 0.30, 0.49);
      nonTipSpreads += 14;
    } else if (node.depth === 2) {
      addCluster(node.pos, node.flex, 9, 0.40, 0.28, 0.47);
      nonTipSpreads += 9;
    } else {
      addCluster(node.pos, node.flex, 6, 0.34, 0.26, 0.45);
      nonTipSpreads += 6;
    }
    const axisDist = Math.hypot(node.pos.x, node.pos.z);
    if (axisDist < 1.35 && node.pos.y > 5.4 && node.pos.y < 9.1) {
      addCluster(node.pos, node.flex, 24, 0.58, 0.28, 0.46);
      nonTipSpreads += 24;
    }
  }

  // remaining tips get modest clusters; keep the total in the 8k-12k target band
  const remainingTips = tips.length - heavyTarget;
  const already = heavyTarget * heavyLeaves + nonTipSpreads;
  let tipLeaves = 12;
  if (remainingTips > 0) {
    const budget = 11800;
    const affordable = Math.floor((budget - already) / remainingTips);
    tipLeaves = Math.max(6, Math.min(12, affordable));
    const minNeeded = Math.ceil((8000 - already) / remainingTips);
    if (tipLeaves < minNeeded) tipLeaves = Math.max(6, minNeeded);
  }
  for (let i = 0; i < tips.length; i++) {
    if (!heavySet.has(i)) {
      addCluster(tips[i].pos, tips[i].flex, tipLeaves, 0.34, 0.30, 0.49);
    }
  }

  return { trunk, branchMesh, leafSlots };
}
