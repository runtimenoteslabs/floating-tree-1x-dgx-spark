import * as THREE from 'three';
import {
  GRASS_N, ISLAND_R, LAKE_R, LAKE_X, LAKE_Z,
  HOUSE_POSITIONS, WIND_DIR, domeY, makeRng,
} from './constants.js';

export { GRASS_N };

export function buildGrass(scene) {
  const height = 0.55;
  const width = 0.11;
  const geo = new THREE.PlaneGeometry(width, height, 1, 6);
  geo.translate(0, height / 2, 0);

  const posAttr = geo.attributes.position;
  const colours = new Float32Array(posAttr.count * 3);
  const baseColour = new THREE.Color('#35631f');
  const tipColour = new THREE.Color('#82c247');
  const tmpColour = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const t = Math.max(0, Math.min(1, y / height));
    // taper to a narrow tip
    posAttr.setX(i, x * (1 - 0.86 * t));
    // forward bow
    posAttr.setZ(i, 0.14 * t * t);
    tmpColour.copy(baseColour).lerp(tipColour, Math.min(1, t * 1.18));
    colours[i * 3] = tmpColour.r;
    colours[i * 3 + 1] = tmpColour.g;
    colours[i * 3 + 2] = tmpColour.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geo.computeVertexNormals();

  const uniforms = {
    uTime: { value: 0 },
    uWind: { value: 0.4 },
    uWindDir: { value: new THREE.Vector2(WIND_DIR.x, WIND_DIR.z) },
  };

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0,
    color: 0xffffff,
  });
  mat.userData.uniforms = uniforms;
  mat.customProgramCacheKey = () => 'floatingTreeGrassWind';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWind = uniforms.uWind;
    shader.uniforms.uWindDir = uniforms.uWindDir;
    shader.vertexShader = `
      uniform float uTime;
      uniform float uWind;
      uniform vec2 uWindDir;
      attribute float aPhase;
    ` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `
        vec4 mvPosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          vec4 worldPos = modelMatrix * instanceMatrix * mvPosition;
        #else
          vec4 worldPos = modelMatrix * mvPosition;
        #endif
        float bendT = clamp(position.y / 0.55, 0.0, 1.0);
        float bend = uWind * aPhase * 0.30 * bendT * bendT
          * (0.68 + 0.32 * sin(uTime * 2.1 + aPhase * 6.283185));
        worldPos.xz += uWindDir * bend;
        mvPosition = viewMatrix * worldPos;
        gl_Position = projectionMatrix * mvPosition;
      `
    );
  };

  const mesh = new THREE.InstancedMesh(geo, mat, GRASS_N);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;

  const phases = new Float32Array(GRASS_N);
  const blades = [];
  const rng = makeRng(7707);
  const dummy = new THREE.Object3D();
  let idx = 0;
  let guard = 0;

  while (idx < GRASS_N && guard < GRASS_N * 60) {
    guard++;
    const radius = Math.sqrt(rng()) * 5.16;
    const angle = rng() * Math.PI * 2;
    const x = radius * Math.cos(angle);
    const z = radius * Math.sin(angle);

    if (radius < 1.55) continue; // clearing at the trunk
    if (Math.hypot(x - LAKE_X, z - LAKE_Z) < LAKE_R + 0.15) continue; // clear pond ring
    let nearHouse = false;
    for (const h of HOUSE_POSITIONS) {
      if (Math.hypot(x - h.x, z - h.z) < 0.88) { nearHouse = true; break; }
    }
    if (nearHouse) continue;

    const y = domeY(x, z) - 0.015;
    const scaleH = 0.72 + rng() * 0.50;
    const scaleW = 0.78 + rng() * 0.36;
    const yaw = rng() * Math.PI * 2;
    const leanX = (rng() - 0.5) * 0.16;
    const leanZ = (rng() - 0.5) * 0.16;
    const phase = 0.45 + rng() * 1.0;
    phases[idx] = phase;

    dummy.position.set(x, y, z);
    dummy.rotation.set(leanX, yaw, leanZ);
    dummy.scale.set(scaleW, scaleH, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(idx, dummy.matrix);
    blades.push({ x, y, z, phase, height: scaleH, width: scaleW, yaw });
    idx++;
  }

  geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
  mesh.instanceMatrix.needsUpdate = true;
  scene.add(mesh);

  return { blades, grassMesh: mesh };
}

export function tickGrass(blades, grassMesh, t, wind) {
  if (!grassMesh || !grassMesh.material) return;
  const uniforms = grassMesh.material.userData && grassMesh.material.userData.uniforms;
  if (!uniforms) return;
  uniforms.uTime.value = t;
  uniforms.uWind.value = wind;
}
