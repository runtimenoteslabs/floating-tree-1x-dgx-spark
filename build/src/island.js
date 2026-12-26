import * as THREE from 'three';
import {
  GRASS_N, GRASS_Y, PLATEAU_R, ISLAND_R, LAKE_R, LAKE_X, LAKE_Z, LAKE_Y,
  FLOWER_COLOURS, SEDIMENT_COLOURS, HOUSE_POSITIONS, LEAF_TONES,
  domeY, makeRng,
} from './constants.js';
import {
  buildRockTextures, makeLeafTexture, makeSmokeTexture,
} from './textures.js';
import { buildGrass } from './grass.js';
import { makeLeafGeometry } from './leaves.js';

function buildIslandRockGeometry() {
  const radialSegments = 64;
  const heightSegments = 40;
  const radiusTop = 5.4;
  const radiusBottom = 0.26;
  const height = 7.4;
  const geometry = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments, heightSegments, false);
  const pos = geometry.attributes.position;
  const sideCount = (radialSegments + 1) * (heightSegments + 1);
  const halfHeight = height * 0.5;
  const cliffDepth = 7.4 * 0.40;
  const cliffBase = 5.02;

  for (let i = 0; i < sideCount; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const rOrig = Math.sqrt(x * x + z * z);
    if (rOrig < 1e-5) continue;
    const theta = Math.atan2(z, x);
    const depth = halfHeight - pos.getY(i);

    let rBase;
    if (depth <= cliffDepth) {
      const k = depth / cliffDepth;
      rBase = 5.52 - 0.47 * k - 0.08 * k * k;
      const columns = 0.15 * Math.sin(theta * 9 + 0.35)
        + 0.10 * Math.sin(theta * 17 + 1.15)
        + 0.07 * Math.sin(theta * 25 + 0.7);
      const shelfPeriod = 0.58;
      const shelfFrac = (depth % shelfPeriod) / shelfPeriod;
      const ledge = shelfFrac < 0.26 ? 0.15 : -0.08;
      rBase += columns + ledge;
    } else {
      const t = Math.min(1, (depth - cliffDepth) / (7.4 - cliffDepth));
      const taper = 1 - Math.pow(t, 1.38);
      rBase = 0.10 + (cliffBase - 0.10) * taper;

      const rugged = 0.56 * Math.pow(t, 0.72) * (1 - 0.62 * t);
      const bump = rugged * (
        0.55 * Math.sin(theta * 3 + depth * 1.35)
        + 0.35 * Math.sin(theta * 7 - depth * 1.90 + 0.7)
        + 0.25 * Math.sin(depth * 4.7 + theta * 2.0)
      );
      const shelfPeriod = 0.74;
      const shelfFrac = ((depth - cliffDepth) % shelfPeriod) / shelfPeriod;
      const ledge = shelfFrac < 0.22 ? rugged * 0.30 : -rugged * 0.12;
      rBase += bump + ledge;
      if (rBase < 0.07) rBase = 0.07;
    }

    const scale = rBase / rOrig;
    pos.setX(i, x * scale);
    pos.setZ(i, z * scale);
  }

  geometry.translate(0, -halfHeight, 0);
  geometry.computeVertexNormals();
  return geometry;
}

function buildGrassCapGeometry() {
  const rings = 16;
  const segments = 72;
  const R = ISLAND_R;
  const positions = [];
  const indices = [];
  const pondReach = LAKE_R + 0.20;

  const pushVertex = (x, z) => {
    let y = domeY(x, z);
    if (Math.hypot(x - LAKE_X, z - LAKE_Z) < pondReach) {
      y = Math.min(y, 0.055);
    }
    positions.push(x, y, z);
  };

  pushVertex(0, 0); // centre dome vertex

  for (let ring = 1; ring <= rings; ring++) {
    const r = R * ring / rings;
    for (let j = 0; j < segments; j++) {
      const angle = (j / segments) * Math.PI * 2;
      pushVertex(Math.cos(angle) * r, Math.sin(angle) * r);
    }
  }

  // centre fan
  for (let j = 0; j < segments; j++) {
    const a = 0;
    const b = 1 + (j + 1) % segments;
    const c = 1 + j;
    indices.push(a, b, c);
  }

  // rings
  for (let ring = 1; ring < rings; ring++) {
    const innerBase = 1 + (ring - 1) * segments;
    const outerBase = 1 + ring * segments;
    for (let j = 0; j < segments; j++) {
      const jn = (j + 1) % segments;
      const A = innerBase + j;
      const B = innerBase + jn;
      const C = outerBase + j;
      const D = outerBase + jn;
      indices.push(A, D, C);
      indices.push(A, B, D);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function pickMeadowSpot(rng, minR, maxR, avoidLake, avoidHouse, avoidTrunk, placed, spacing) {
  for (let tries = 0; tries < 80; tries++) {
    const r = minR + Math.sqrt(rng()) * (maxR - minR);
    const a = rng() * Math.PI * 2;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (avoidTrunk && r < avoidTrunk) continue;
    if (avoidLake > 0 && Math.hypot(x - LAKE_X, z - LAKE_Z) < avoidLake) continue;
    if (avoidHouse > 0) {
      let nearHouse = false;
      for (const h of HOUSE_POSITIONS) {
        if (Math.hypot(x - h.x, z - h.z) < avoidHouse) { nearHouse = true; break; }
      }
      if (nearHouse) continue;
    }
    let crowded = false;
    if (placed) {
      for (const p of placed) {
        if (Math.hypot(x - p.x, z - p.z) < spacing) { crowded = true; break; }
      }
    }
    if (crowded) continue;
    return { x, z, r };
  }
  // deterministic fallback on the rim
  const a = rng() * Math.PI * 2;
  return { x: Math.cos(a) * maxR, z: Math.sin(a) * maxR, r: maxR };
}

function buildVines(scene, rng) {
  const vines = [];
  const material = new THREE.MeshStandardMaterial({ color: 0x4a6b2e, roughness: 0.88, metalness: 0 });
  const angles = [-1.75, -0.72, 0.28, 1.02, 1.88, 2.74];
  for (let v = 0; v < 6; v++) {
    const a = angles[v] + (rng() - 0.5) * 0.16;
    const length = 1.35 + rng() * 1.45;
    const startR = 5.31 + rng() * 0.12;
    const points = [
      new THREE.Vector3(Math.cos(a) * startR, -0.04, Math.sin(a) * startR),
      new THREE.Vector3(Math.cos(a + 0.03) * (startR + 0.10), -0.45, Math.sin(a + 0.03) * (startR + 0.10)),
      new THREE.Vector3(Math.cos(a - 0.02) * (startR + 0.04), -length * 0.72, Math.sin(a - 0.02) * (startR + 0.04)),
      new THREE.Vector3(Math.cos(a + 0.05) * (startR - 0.06), -length, Math.sin(a + 0.05) * (startR - 0.06)),
    ];
    const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.5);
    const geometry = new THREE.TubeGeometry(curve, 10, 0.045, 5, false);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    vines.push(mesh);
  }
  return vines;
}

function buildFlowers(scene, rng) {
  const flowers = [];
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x4f7a2e, roughness: 0.9, metalness: 0 });
  const centerMat = new THREE.MeshStandardMaterial({
    color: 0xf4c430, emissive: 0x3a2c00, emissiveIntensity: 0.7, roughness: 0.55, metalness: 0,
  });
  const petalMats = FLOWER_COLOURS.map((hex) => new THREE.MeshStandardMaterial({
    color: hex, roughness: 0.72, metalness: 0,
  }));
  const petalGeo = new THREE.SphereGeometry(1, 8, 6);
  const centerGeo = new THREE.SphereGeometry(0.042, 8, 6);
  const placed = [];
  const count = 18;

  for (let f = 0; f < count; f++) {
    const spot = pickMeadowSpot(rng, 1.85, 4.95, LAKE_R + 0.35, 1.05, 1.8, placed, 0.36);
    placed.push(spot);
    const stemHeight = 0.42 + rng() * 0.32;
    const group = new THREE.Group();
    group.position.set(spot.x, domeY(spot.x, spot.z) - 0.01, spot.z);
    group.rotation.y = rng() * Math.PI * 2;

    const stemGeo = new THREE.CylinderGeometry(0.018, 0.027, stemHeight, 5);
    const stem = new THREE.Mesh(stemGeo, stemMat);
    stem.position.y = stemHeight / 2;
    stem.castShadow = false;
    group.add(stem);

    const headY = stemHeight + 0.035;
    const petals = 5 + Math.floor(rng() * 3);
    const offset = rng() * Math.PI * 2;
    const petalMat = petalMats[Math.floor(rng() * petalMats.length)];
    for (let p = 0; p < petals; p++) {
      const angle = offset + (p / petals) * Math.PI * 2;
      const petal = new THREE.Mesh(petalGeo, petalMat);
      petal.scale.set(0.105, 0.026, 0.058);
      petal.position.set(Math.cos(angle) * 0.078, headY, Math.sin(angle) * 0.078);
      petal.rotation.y = -angle;
      petal.rotation.z = (rng() - 0.5) * 0.18;
      petal.castShadow = false;
      group.add(petal);
    }
    const centre = new THREE.Mesh(centerGeo, centerMat);
    centre.position.y = headY + 0.012;
    centre.scale.set(1, 0.75, 1);
    group.add(centre);

    scene.add(group);
    flowers.push(group);
  }
  return flowers;
}

function buildPebbles(scene, rng) {
  const pebbles = [];
  const mats = SEDIMENT_COLOURS.map((hex) => new THREE.MeshStandardMaterial({
    color: hex, roughness: 1, metalness: 0, flatShading: true,
  }));
  const placed = [];
  const count = 9;
  for (let i = 0; i < count; i++) {
    const spot = pickMeadowSpot(rng, 2.2, 4.9, LAKE_R + 0.25, 1.0, 2.0, placed, 0.45);
    placed.push(spot);
    const radius = 0.12 + rng() * 0.15;
    const geo = new THREE.DodecahedronGeometry(radius, 0);
    const mesh = new THREE.Mesh(geo, mats[Math.floor(rng() * mats.length)]);
    mesh.position.set(spot.x, domeY(spot.x, spot.z) + radius * 0.15, spot.z);
    mesh.rotation.set(rng() * Math.PI, rng() * Math.PI * 2, rng() * Math.PI);
    mesh.scale.set(1.12, 0.36, 0.92);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    pebbles.push(mesh);
  }
  return pebbles;
}

function buildShrubs(scene, rng) {
  const shrubs = [];
  const leafGeo = makeLeafGeometry();
  const toneMats = LEAF_TONES.map((tone, i) => new THREE.MeshStandardMaterial({
    map: makeLeafTexture(tone.base, tone.edge, i),
    alphaTest: 0.28,
    side: THREE.DoubleSide,
    roughness: 0.72,
    metalness: 0,
    color: 0xffffff,
    emissive: new THREE.Color(tone.base).multiplyScalar(0.03),
    emissiveIntensity: 1.0,
  }));
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.95, metalness: 0, flatShading: true });
  const rockPebbleMat = new THREE.MeshStandardMaterial({ color: 0x8d8478, roughness: 1, metalness: 0, flatShading: true });
  const UP = new THREE.Vector3(0, 1, 0);
  const dummy = new THREE.Object3D();

  const addShrub = (group, trunkHeight) => {
    const trunkGeo = new THREE.CylinderGeometry(0.045, 0.085, trunkHeight, 6);
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = trunkHeight / 2;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    group.add(trunk);

    const clusterCount = 2 + Math.floor(rng() * 2);
    for (let c = 0; c < clusterCount; c++) {
      const ca = rng() * Math.PI * 2;
      const cr = rng() * 0.26;
      const centre = new THREE.Vector3(
        Math.cos(ca) * cr,
        trunkHeight * (0.86 + rng() * 0.20),
        Math.sin(ca) * cr
      );
      const leafCount = 7 + Math.floor(rng() * 6);
      const toneIdx = Math.floor(rng() * toneMats.length);
      const instMesh = new THREE.InstancedMesh(leafGeo, toneMats[toneIdx], leafCount);
      instMesh.frustumCulled = false;
      instMesh.castShadow = true;
      instMesh.receiveShadow = true;
      for (let l = 0; l < leafCount; l++) {
        const theta = rng() * Math.PI * 2;
        const cphi = 2 * rng() - 1;
        const sphi = Math.sqrt(Math.max(0, 1 - cphi * cphi));
        const dir = new THREE.Vector3(sphi * Math.cos(theta), cphi, sphi * Math.sin(theta));
        const pos = centre.clone().addScaledVector(dir, 0.16 + rng() * 0.24);
        const outward = pos.clone();
        outward.y += 0.12;
        outward.normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(UP, outward);
        const yaw = new THREE.Quaternion().setFromAxisAngle(UP, rng() * Math.PI * 2);
        quat.multiply(yaw);
        const size = 0.14 + rng() * 0.14;
        dummy.position.copy(pos);
        dummy.quaternion.copy(quat);
        dummy.scale.setScalar(size);
        dummy.updateMatrix();
        instMesh.setMatrixAt(l, dummy.matrix);
      }
      instMesh.instanceMatrix.needsUpdate = true;
      group.add(instMesh);
    }
    group.userData.shrub = true;
    scene.add(group);
    shrubs.push(group);
  };

  // plateau shrubs near the rim
  const placed = [];
  let plateauCount = 0;
  let guard = 0;
  while (plateauCount < 9 && guard < 300) {
    guard++;
    const spot = pickMeadowSpot(rng, 3.7, 4.95, LAKE_R + 0.6, 1.25, 2.0, placed, 0.95);
    placed.push(spot);
    const group = new THREE.Group();
    group.position.set(spot.x, domeY(spot.x, spot.z) - 0.02, spot.z);
    group.rotation.y = rng() * Math.PI * 2;
    addShrub(group, 0.60 + rng() * 0.35);
    plateauCount++;
  }

  // a few shrubs on cliff ledges
  const ledgeAngles = [1.03, 2.42, -2.55];
  const ledgeDepths = [-1.05, -1.75, -2.35];
  for (let i = 0; i < 3; i++) {
    const angle = ledgeAngles[i];
    const ledgeY = ledgeDepths[i];
    const ledgeR = 4.98 + i * 0.05;
    const ledgeGeo = new THREE.BoxGeometry(0.92, 0.18, 0.72);
    const ledge = new THREE.Mesh(ledgeGeo, rockPebbleMat);
    ledge.position.set(Math.cos(angle) * ledgeR, ledgeY - 0.09, Math.sin(angle) * ledgeR);
    ledge.rotation.y = -angle;
    ledge.rotation.z = (rng() - 0.5) * 0.06;
    ledge.castShadow = true;
    ledge.receiveShadow = true;
    scene.add(ledge);

    const group = new THREE.Group();
    const shrubR = ledgeR + 0.32;
    group.position.set(Math.cos(angle) * shrubR, ledgeY, Math.sin(angle) * shrubR);
    group.rotation.y = angle + Math.PI;
    addShrub(group, 0.52 + rng() * 0.28);
  }

  return shrubs;
}

function buildHouseGroup(position, rotY, smokeTexture, geos, mats) {
  const house = new THREE.Group();
  house.position.copy(position);
  house.rotation.y = rotY;

  const walls = new THREE.Mesh(geos.walls, mats.wall);
  walls.position.y = 0.35;
  walls.castShadow = true;
  walls.receiveShadow = true;
  house.add(walls);

  const roofAngle = Math.atan2(0.28, 0.505);
  const roofRight = new THREE.Mesh(geos.roof, mats.roof);
  roofRight.position.set(0.2525, 0.84, 0);
  roofRight.rotation.z = -roofAngle;
  roofRight.castShadow = true;
  roofRight.receiveShadow = true;
  house.add(roofRight);

  const roofLeft = new THREE.Mesh(geos.roof, mats.roof);
  roofLeft.position.set(-0.2525, 0.84, 0);
  roofLeft.rotation.z = roofAngle;
  roofLeft.castShadow = true;
  roofLeft.receiveShadow = true;
  house.add(roofLeft);

  const door = new THREE.Mesh(geos.door, mats.door);
  door.position.set(-0.10, 0.22, 0.455);
  house.add(door);

  const windowMat = mats.window.clone();
  windowMat.emissiveIntensity = 0.65;
  const windowMesh = new THREE.Mesh(geos.window, windowMat);
  windowMesh.position.set(0.17, 0.45, 0.46);
  house.add(windowMesh);

  const chimney = new THREE.Mesh(geos.chimney, mats.chimney);
  chimney.position.set(-0.20, 1.02, -0.18);
  chimney.castShadow = true;
  house.add(chimney);

  const smokes = [];
  const chimneyTop = new THREE.Vector3(-0.20, 1.31, -0.18);
  const puffCount = 7;
  for (let s = 0; s < puffCount; s++) {
    const smokeMat = new THREE.SpriteMaterial({
      map: smokeTexture,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      fog: false,
    });
    const sprite = new THREE.Sprite(smokeMat);
    const baseScale = 0.22 + Math.random() * 0.16;
    sprite.userData = {
      baseX: chimneyTop.x + (Math.random() - 0.5) * 0.08,
      baseY: chimneyTop.y,
      baseZ: chimneyTop.z + (Math.random() - 0.5) * 0.08,
      phase: Math.random(),
      speed: 0.28 + Math.random() * 0.18,
      maxHeight: 1.25 + Math.random() * 0.55,
      baseScale,
      drift: (Math.random() - 0.5) * 0.35,
    };
    sprite.scale.set(baseScale * 0.65, baseScale * 0.65, 1);
    sprite.position.copy(chimneyTop);
    house.add(sprite);
    smokes.push(sprite);
  }
  house.smokes = smokes;
  house.userData.windowMaterials = [windowMat];
  house.userData.windowPhase = Math.random() * Math.PI * 2;
  return house;
}

function buildHouses(scene) {
  const smokeTexture = makeSmokeTexture();
  const geos = {
    walls: new THREE.BoxGeometry(0.85, 0.70, 0.90),
    roof: new THREE.BoxGeometry(0.58, 0.065, 0.98),
    door: new THREE.BoxGeometry(0.24, 0.44, 0.045),
    window: new THREE.BoxGeometry(0.20, 0.18, 0.045),
    chimney: new THREE.BoxGeometry(0.13, 0.52, 0.13),
  };
  const mats = {
    wall: new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.92, metalness: 0, flatShading: true }),
    roof: new THREE.MeshStandardMaterial({ color: 0x3d2b1f, roughness: 0.86, metalness: 0, flatShading: true }),
    door: new THREE.MeshStandardMaterial({ color: 0x2a1f0f, roughness: 0.9, metalness: 0 }),
    window: new THREE.MeshStandardMaterial({
      color: 0xffc978, emissive: 0xffcf73, emissiveIntensity: 0.65, roughness: 0.35, metalness: 0,
    }),
    chimney: new THREE.MeshStandardMaterial({ color: 0x6b4a35, roughness: 0.9, metalness: 0, flatShading: true }),
  };
  const houses = [];
  for (const h of HOUSE_POSITIONS) {
    const pos = new THREE.Vector3(h.x, domeY(h.x, h.z) - 0.02, h.z);
    const house = buildHouseGroup(pos, h.rotY, smokeTexture, geos, mats);
    scene.add(house);
    houses.push(house);
  }
  return houses;
}

function buildPond(scene) {
  // grassy cap depression is covered by a thin soil bank ring and darker bed disc
  const bankGeo = new THREE.RingGeometry(LAKE_R * 0.92, LAKE_R + 0.16, 40, 1);
  bankGeo.rotateX(-Math.PI / 2);
  const bank = new THREE.Mesh(bankGeo, new THREE.MeshStandardMaterial({
    color: 0x443c29, roughness: 1, metalness: 0, flatShading: true,
  }));
  bank.position.set(LAKE_X, 0.135, LAKE_Z);
  bank.receiveShadow = true;
  scene.add(bank);

  const bedGeo = new THREE.CircleGeometry(LAKE_R * 0.92, 32);
  bedGeo.rotateX(-Math.PI / 2);
  const bed = new THREE.Mesh(bedGeo, new THREE.MeshStandardMaterial({
    color: 0x243c31, roughness: 1, metalness: 0,
  }));
  bed.position.set(LAKE_X, LAKE_Y - 0.20, LAKE_Z);
  bed.receiveShadow = true;
  scene.add(bed);

  const lakeGeo = new THREE.CircleGeometry(LAKE_R, 32);
  lakeGeo.rotateX(-Math.PI / 2);
  const lakePos = lakeGeo.attributes.position;
  const lakeColours = new Float32Array(lakePos.count * 3);
  for (let i = 0; i < lakePos.count; i++) {
    const x = lakePos.getX(i);
    const z = lakePos.getZ(i);
    const r = Math.hypot(x, z);
    const f = 0.52 + 0.48 * Math.pow(Math.min(1, r / LAKE_R), 1.35);
    lakeColours[i * 3] = f * 0.86;
    lakeColours[i * 3 + 1] = f * 0.96;
    lakeColours[i * 3 + 2] = f;
  }
  lakeGeo.setAttribute('color', new THREE.BufferAttribute(lakeColours, 3));

  const lakeMat = new THREE.MeshPhongMaterial({
    color: 0x2a7fff,
    specular: 0x99ddff,
    shininess: 110,
    opacity: 0.93,
    transparent: true,
    side: THREE.DoubleSide,
    vertexColors: true,
  });
  const lake = new THREE.Mesh(lakeGeo, lakeMat);
  lake.position.set(LAKE_X, LAKE_Y, LAKE_Z);
  lake.receiveShadow = true;
  lake.userData.basePositions = new Float32Array(lakePos.array);
  lake.userData.baseY = LAKE_Y;
  scene.add(lake);
  return lake;
}

function buildLilyPads(scene, rng) {
  const pads = [];
  const geo = new THREE.CircleGeometry(1, 6);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x2a5c3a, roughness: 0.82, metalness: 0, side: THREE.DoubleSide, flatShading: true,
  });
  for (let i = 0; i < 11; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * 0.65 * LAKE_R;
    const size = 0.16 + rng() * 0.11;
    const pad = new THREE.Mesh(geo, mat);
    const px = LAKE_X + Math.cos(a) * r;
    const pz = LAKE_Z + Math.sin(a) * r;
    const baseY = LAKE_Y + 0.022 + rng() * 0.006;
    const tiltX = (rng() - 0.5) * 0.08;
    const tiltZ = (rng() - 0.5) * 0.08;
    pad.position.set(px, baseY, pz);
    pad.scale.set(size, 1, size);
    pad.rotation.set(tiltX, rng() * Math.PI * 2, tiltZ);
    pad.userData = {
      baseY,
      tiltX,
      tiltZ,
      yaw: pad.rotation.y,
      phase: rng() * Math.PI * 2,
      bobSpeed: 0.7 + rng() * 0.5,
    };
    scene.add(pad);
    pads.push(pad);
  }
  return pads;
}

function buildFireflies(scene, rng) {
  const fireflies = [];
  const geo = new THREE.SphereGeometry(0.025, 8, 6);
  const baseMat = new THREE.MeshBasicMaterial({
    color: 0xfff066, transparent: true, opacity: 0.16, depthWrite: false, fog: false,
  });
  for (let i = 0; i < 32; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * 4.5;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = 0.8 + rng() * 5.7;
    const mat = baseMat.clone();
    mat.opacity = 0.16;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.userData = {
      base: new THREE.Vector3(x, y, z),
      phase: rng() * Math.PI * 2,
      speed: 0.5 + rng() * 0.8,
      drift: 0.55 + rng() * 0.6,
      twinkleSpeed: 2.0 + rng() * 2.0,
    };
    scene.add(mesh);
    fireflies.push(mesh);
  }
  return fireflies;
}

function buildGoblin(rng) {
  const group = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0x6f8f3f, roughness: 0.8, metalness: 0, flatShading: true,
  });
  const darkSkinMat = new THREE.MeshStandardMaterial({
    color: 0x5a7531, roughness: 0.85, metalness: 0, flatShading: true,
  });
  const loinMat = new THREE.MeshStandardMaterial({
    color: 0x5d3c24, roughness: 0.9, metalness: 0, flatShading: true,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xffd24a, emissive: 0x6a4e00, emissiveIntensity: 1.5, roughness: 0.3, metalness: 0,
  });
  const mouthMat = new THREE.MeshStandardMaterial({
    color: 0x2c1b10, roughness: 0.9, metalness: 0,
  });

  // legs
  const legGeo = new THREE.CylinderGeometry(0.07, 0.095, 0.36, 6);
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, darkSkinMat);
    leg.position.set(side * 0.14, -0.25, 0);
    leg.rotation.z = side * 0.10;
    leg.castShadow = true;
    group.add(leg);
  }

  // body
  const bodyGeo = new THREE.CapsuleGeometry(0.27, 0.34, 4, 8);
  const body = new THREE.Mesh(bodyGeo, skinMat);
  body.position.y = 0.05;
  body.scale.set(1.0, 1.08, 0.82);
  body.castShadow = true;
  group.add(body);

  // loincloth
  const loinGeo = new THREE.CylinderGeometry(0.32, 0.37, 0.20, 8, 1, true);
  const loin = new THREE.Mesh(loinGeo, loinMat);
  loin.position.y = -0.07;
  loin.scale.set(1, 1, 0.85);
  loin.castShadow = true;
  group.add(loin);

  // arms
  const armGeo = new THREE.CapsuleGeometry(0.065, 0.28, 4, 6);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(armGeo, darkSkinMat);
    arm.position.set(side * 0.38, 0.12, 0.04);
    arm.rotation.z = side * 1.02;
    arm.rotation.x = -0.18;
    arm.castShadow = true;
    group.add(arm);
  }

  // head
  const headGeo = new THREE.SphereGeometry(0.235, 10, 8);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = 0.54;
  head.scale.set(1.0, 0.96, 1.06);
  head.castShadow = true;
  group.add(head);

  // ears
  const earGeo = new THREE.ConeGeometry(0.085, 0.30, 5);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(side * 0.20, 0.59, -0.01);
    ear.rotation.z = -side * 1.25;
    ear.rotation.y = side * 0.15;
    ear.castShadow = true;
    group.add(ear);
  }

  // nose
  const noseGeo = new THREE.ConeGeometry(0.06, 0.17, 6);
  const nose = new THREE.Mesh(noseGeo, darkSkinMat);
  nose.position.set(0, 0.49, 0.22);
  nose.rotation.x = Math.PI / 2;
  nose.castShadow = true;
  group.add(nose);

  // glowing eyes
  const eyeGeo = new THREE.SphereGeometry(0.043, 8, 6);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 0.085, 0.56, 0.205);
    eye.scale.set(1, 0.9, 0.65);
    group.add(eye);
  }

  // mouth
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.03, 0.025), mouthMat);
  mouth.position.set(0, 0.43, 0.215);
  mouth.rotation.x = 0.13;
  group.add(mouth);

  return group;
}

function buildGoblins(scene, rng) {
  const goblins = [];
  const starts = [
    new THREE.Vector3(4.6, 9.2, -1.9),
    new THREE.Vector3(-4.2, 9.7, 2.4),
  ];
  for (let i = 0; i < 2; i++) {
    const grp = buildGoblin(rng);
    grp.position.copy(starts[i]);
    grp.scale.setScalar(1.0);
    scene.add(grp);
    goblins.push({
      grp,
      baseY: starts[i].y,
      phase: rng() * Math.PI * 2,
      orbitBase: 3.5,
      orbitAmp: 1.8,
      orbitSpeed: 0.30 + i * 0.06 + rng() * 0.05,
      heightBase: 8.7,
      heightAmp: 1.45,
      scaleBase: 1.0,
      vel: new THREE.Vector3(),
    });
  }
  return goblins;
}

export function tickGoblins(goblins, t, dt) {
  if (!goblins) return;
  dt = Math.min(Math.max(dt, 0), 0.1);
  for (const g of goblins) {
    const pos = g.grp.position;
    const phase = g.phase;
    const orbitAngle = t * g.orbitSpeed + phase;
    const orbitRadius = g.orbitBase + Math.sin(t * 0.55 + phase * 1.7) * g.orbitAmp;
    const tx = Math.cos(orbitAngle) * orbitRadius;
    const tz = Math.sin(orbitAngle) * orbitRadius;
    const ty = g.heightBase + Math.sin(t * 0.72 + phase) * g.heightAmp;

    g.vel.x += (tx - pos.x) * 1.15 * dt;
    g.vel.y += (ty - pos.y) * 0.90 * dt;
    g.vel.z += (tz - pos.z) * 1.15 * dt;

    if (Math.random() < 0.010) {
      g.vel.x += (Math.random() - 0.5) * 5.0;
      g.vel.y += (Math.random() - 0.35) * 2.1;
      g.vel.z += (Math.random() - 0.5) * 5.0;
    }

    g.vel.x += Math.sin(t * 2.3 + phase) * 1.05 * dt;
    g.vel.y += Math.cos(t * 3.1 + phase * 2.0) * 0.85 * dt;
    g.vel.z += Math.sin(t * 1.7 + phase * 1.3) * 1.05 * dt;

    g.vel.multiplyScalar(Math.max(0.76, 1 - 0.34 * dt));
    pos.addScaledVector(g.vel, dt);

    if (pos.y < 7.1) {
      pos.y = 7.1;
      if (g.vel.y < 0) g.vel.y = 0;
    }

    const pulse = g.scaleBase * (1 + 0.06 * Math.sin(t * 3.0 + phase));
    g.grp.scale.setScalar(pulse);

    const speedXZ = Math.hypot(g.vel.x, g.vel.z);
    if (speedXZ > 0.15) {
      g.grp.rotation.y = Math.atan2(g.vel.x, g.vel.z);
    }
  }
}

export function buildIsland(scene) {
  const rockTextures = buildRockTextures();
  if (rockTextures.color && rockTextures.color.repeat) {
    rockTextures.color.repeat.set(5, 2.2);
    rockTextures.normal.repeat.set(5, 2.2);
  }
  const rockMat = new THREE.MeshStandardMaterial({
    map: rockTextures.color,
    normalMap: rockTextures.normal,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughness: 1,
    metalness: 0,
    color: 0xffffff,
  });

  const island = new THREE.Mesh(buildIslandRockGeometry(), rockMat);
  island.castShadow = true;
  island.receiveShadow = true;
  island.name = 'floatingCliff';
  scene.add(island);

  const grassCap = new THREE.Mesh(
    buildGrassCapGeometry(),
    new THREE.MeshStandardMaterial({ color: 0x4c8a32, roughness: 0.96, metalness: 0, flatShading: true })
  );
  grassCap.receiveShadow = true;
  grassCap.castShadow = false;
  scene.add(grassCap);

  const rimGeo = new THREE.RingGeometry(5.13, 5.45, 72, 1);
  rimGeo.rotateX(-Math.PI / 2);
  const soilRim = new THREE.Mesh(rimGeo, new THREE.MeshStandardMaterial({
    color: 0x4a3826, roughness: 1, metalness: 0, flatShading: true,
  }));
  soilRim.position.y = 0.026;
  soilRim.receiveShadow = true;
  scene.add(soilRim);

  const { blades, grassMesh } = buildGrass(scene);

  const rngVines = makeRng(2101);
  const vines = buildVines(scene, rngVines);

  const rngFlora = makeRng(2207);
  const flowers = buildFlowers(scene, rngFlora);
  const pebbles = buildPebbles(scene, rngFlora);

  const rngShrubs = makeRng(2603);
  const shrubs = buildShrubs(scene, rngShrubs);

  const houses = buildHouses(scene);
  const lake = buildPond(scene);

  const rngPond = makeRng(3301);
  const lilyPads = buildLilyPads(scene, rngPond);

  const rngFireflies = makeRng(4409);
  const fireflies = buildFireflies(scene, rngFireflies);

  const rngGoblins = makeRng(5507);
  const goblins = buildGoblins(scene, rngGoblins);

  return {
    island,
    grassCap,
    blades,
    grassMesh,
    vines,
    flowers,
    pebbles,
    goblins,
    shrubs,
    houses,
    lake,
    lilyPads,
    fireflies,
    GRASS_Y,
    LAKE_R,
  };
}
