import * as THREE from 'three';
import { createWorld } from './world.js';
import { buildSky } from './sky.js';
import { buildIsland, tickGoblins } from './island.js';
import { buildTree } from './tree.js';
import { buildLeaves } from './leaves.js';
import { tickGrass } from './grass.js';

export const state = {
  wind: 0.38,
  activeLeaves: 1.0,
  fallAmt: 0.25,
  autoRotate: true,
  skyMode: 'auto',
};

const app = document.getElementById('app');

const style = document.createElement('style');
style.textContent = `
  #ft-ui {
    position: fixed;
    left: 16px;
    top: 18px;
    width: 236px;
    padding: 13px 15px 14px;
    border-radius: 14px;
    background: rgba(11, 14, 25, 0.66);
    border: 1px solid rgba(255, 205, 144, 0.24);
    box-shadow: 0 10px 32px rgba(0, 0, 0, 0.42);
    backdrop-filter: blur(7px);
    color: #f7f0e5;
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
    font-size: 12px;
    line-height: 1.2;
    user-select: none;
    z-index: 20;
  }
  #ft-ui h1 {
    margin: 0 0 7px;
    font-size: 14px;
    font-weight: 650;
    letter-spacing: 0.03em;
    color: #ffe0b2;
  }
  .ft-row {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 7px 0;
  }
  .ft-row label {
    width: 54px;
    color: #f2e9d9;
  }
  .ft-row input[type="range"] {
    flex: 1;
    min-width: 0;
    accent-color: #ffcf86;
    cursor: pointer;
  }
  .ft-val {
    width: 40px;
    text-align: right;
    color: #ffd79d;
    font-variant-numeric: tabular-nums;
  }
  .ft-buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 10px;
  }
  .ft-buttons button {
    flex: 1 1 64px;
    padding: 7px 6px;
    border: 1px solid rgba(255, 218, 164, 0.28);
    border-radius: 8px;
    background: rgba(255, 209, 141, 0.10);
    color: #f5eddf;
    font-size: 11px;
    cursor: pointer;
    transition: background 0.18s ease, border-color 0.18s ease;
  }
  .ft-buttons button:hover {
    background: rgba(255, 209, 141, 0.20);
    border-color: rgba(255, 218, 164, 0.55);
  }
  .ft-buttons button.on {
    background: rgba(255, 194, 108, 0.24);
    border-color: rgba(255, 212, 145, 0.72);
    color: #ffe6bd;
  }
  #ft-hint {
    position: fixed;
    left: 50%;
    bottom: 22px;
    transform: translateX(-50%);
    padding: 7px 13px;
    border-radius: 20px;
    background: rgba(10, 13, 23, 0.48);
    border: 1px solid rgba(255, 213, 156, 0.18);
    color: #f3ebdd;
    font-family: ui-sans-serif, system-ui, sans-serif;
    font-size: 12px;
    letter-spacing: 0.02em;
    pointer-events: none;
    transition: opacity 0.65s ease;
    z-index: 20;
  }
  #ft-loader {
    position: fixed;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    background: #10131a;
    color: #f7efdf;
    font-family: ui-serif, Georgia, serif;
    z-index: 40;
    transition: opacity 1.0s ease;
    pointer-events: none;
  }
  #ft-loader .title {
    font-size: 30px;
    letter-spacing: 0.06em;
    color: #ffdca2;
  }
  #ft-loader .subtitle {
    font-family: ui-sans-serif, system-ui, sans-serif;
    font-size: 12px;
    letter-spacing: 0.08em;
    color: #9aa3b8;
  }
`;
document.head.appendChild(style);

const loader = document.createElement('div');
loader.id = 'ft-loader';
loader.innerHTML = '<div class="title">Floating Tree</div><div class="subtitle">growing the canopy...</div>';
document.body.appendChild(loader);

const ui = document.createElement('div');
ui.id = 'ft-ui';
ui.innerHTML = `
  <h1>Floating Tree</h1>
  <div class="ft-row"><label for="ft-wind">Wind</label><input id="ft-wind" type="range" min="0" max="1.2" step="0.01" value="0.38"><span id="ft-wind-val" class="ft-val">0.38</span></div>
  <div class="ft-row"><label for="ft-leaves">Leaves</label><input id="ft-leaves" type="range" min="0.20" max="1" step="0.01" value="1"><span id="ft-leaves-val" class="ft-val">100%</span></div>
  <div class="ft-row"><label for="ft-falling">Falling</label><input id="ft-falling" type="range" min="0" max="1" step="0.01" value="0.25"><span id="ft-falling-val" class="ft-val">0.25</span></div>
  <div class="ft-buttons">
    <button id="ft-auto" class="on">Auto-rotate</button>
    <button id="ft-reset">Reset view</button>
    <button id="ft-sky">Sky: Auto</button>
  </div>
`;
document.body.appendChild(ui);

const hint = document.createElement('div');
hint.id = 'ft-hint';
hint.textContent = 'Drag to orbit  ·  Scroll to zoom  ·  Pinch on touch';
document.body.appendChild(hint);

const windSlider = document.getElementById('ft-wind');
const leavesSlider = document.getElementById('ft-leaves');
const fallingSlider = document.getElementById('ft-falling');
const windVal = document.getElementById('ft-wind-val');
const leavesVal = document.getElementById('ft-leaves-val');
const fallingVal = document.getElementById('ft-falling-val');
const autoBtn = document.getElementById('ft-auto');
const resetBtn = document.getElementById('ft-reset');
const skyBtn = document.getElementById('ft-sky');

const world = createWorld();
const { scene, camera, renderer, controls } = world;

renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
app.appendChild(renderer.domElement);
camera.aspect = window.innerWidth / window.innerHeight;
camera.updateProjectionMatrix();

controls.connect(renderer.domElement);

const sky = buildSky(scene);
const island = buildIsland(scene);
const tree = buildTree(scene);
const leaves = buildLeaves(scene, tree.leafSlots);

window.__ft = { world, sky, island, tree, leaves, controls, state };

let hintHidden = false;
const hideHint = () => {
  if (!hintHidden) {
    hintHidden = true;
    hint.style.opacity = '0';
  }
};
setTimeout(hideHint, 3600);
renderer.domElement.addEventListener('pointerdown', hideHint);
renderer.domElement.addEventListener('wheel', hideHint, { passive: true });
renderer.domElement.addEventListener('touchstart', hideHint, { passive: true });

windSlider.addEventListener('input', () => {
  state.wind = parseFloat(windSlider.value);
  windVal.textContent = state.wind.toFixed(2);
});
leavesSlider.addEventListener('input', () => {
  state.activeLeaves = parseFloat(leavesSlider.value);
  leavesVal.textContent = Math.round(state.activeLeaves * 100) + '%';
});
fallingSlider.addEventListener('input', () => {
  state.fallAmt = parseFloat(fallingSlider.value);
  fallingVal.textContent = state.fallAmt.toFixed(2);
});
autoBtn.addEventListener('click', () => {
  state.autoRotate = !state.autoRotate;
  controls.autoRotate = state.autoRotate;
  autoBtn.classList.toggle('on', state.autoRotate);
});
resetBtn.addEventListener('click', () => {
  controls.reset();
  state.autoRotate = true;
  controls.autoRotate = true;
  autoBtn.classList.add('on');
});
skyBtn.addEventListener('click', () => {
  if (state.skyMode === 'auto') state.skyMode = 'day';
  else if (state.skyMode === 'day') state.skyMode = 'night';
  else state.skyMode = 'auto';
  skyBtn.textContent = 'Sky: ' + (state.skyMode === 'auto' ? 'Auto' : state.skyMode === 'day' ? 'Day' : 'Night');
});

const onResize = () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
};
window.addEventListener('resize', onResize);

let tod = 0.22;
let elapsed = 0;
let lastTime = performance.now();
let firstFrame = true;

function easeTowardDayNight(current, target, dt) {
  let delta = target - current;
  if (delta > 0.5) delta -= 1;
  if (delta < -0.5) delta += 1;
  const step = delta * Math.min(1, dt * 1.45);
  let next = current + step;
  if (next < 0) next += 1;
  if (next >= 1) next -= 1;
  return next;
}

function tickPond(lake, lilyPads, t) {
  if (lake && lake.geometry) {
    const posAttr = lake.geometry.attributes.position;
    const base = lake.userData.basePositions;
    for (let i = 0; i < posAttr.count; i++) {
      const x = base[i * 3];
      const z = base[i * 3 + 2];
      const r = Math.hypot(x, z);
      const shore = 0.45 + 0.55 * Math.min(1, r / 1.2);
      const waveY = shore * (
        0.022 * Math.sin(x * 2.8 + z * 1.8 + t * 1.6)
        + 0.012 * Math.sin(x * 4.2 - z * 2.4 + t * 2.3)
      );
      posAttr.setY(i, waveY);
    }
    posAttr.needsUpdate = true;
  }

  if (lilyPads) {
    for (const pad of lilyPads) {
      const d = pad.userData;
      pad.position.y = d.baseY + Math.sin(t * d.bobSpeed + d.phase) * 0.018;
      pad.rotation.x = d.tiltX + Math.sin(t * d.bobSpeed + d.phase) * 0.026;
      pad.rotation.z = d.tiltZ + Math.cos(t * d.bobSpeed * 0.9 + d.phase) * 0.022;
      pad.rotation.y = d.yaw + Math.sin(t * 0.5 + d.phase) * 0.05;
    }
  }
}

function tickFireflies(fireflies, t, nightFactor) {
  if (!fireflies) return;
  for (const fly of fireflies) {
    const d = fly.userData;
    const b = d.base;
    fly.position.set(
      b.x + Math.sin(t * d.speed + d.phase) * d.drift,
      b.y + Math.sin(t * d.speed * 1.3 + d.phase * 2.0) * 0.28,
      b.z + Math.cos(t * d.speed * 0.9 + d.phase * 1.4) * d.drift * 0.85
    );
    const twinkle = 0.68 + 0.32 * Math.sin(t * d.twinkleSpeed + d.phase);
    const brightness = 0.06 + 0.92 * nightFactor;
    fly.material.opacity = Math.min(1, Math.max(0.03, brightness * twinkle));
  }
}

function tickHouses(houses, t, nightFactor) {
  if (!houses) return;
  for (const house of houses) {
    const winMats = house.userData.windowMaterials || [];
    const phase = house.userData.windowPhase || 0;
    const glow = 0.30 + 1.25 * nightFactor;
    const twinkle = 0.78 + 0.22 * Math.sin(t * 4.2 + phase) + 0.06 * Math.sin(t * 7.7 + phase * 1.9);
    for (const mat of winMats) {
      mat.emissiveIntensity = glow * Math.max(0.5, twinkle);
    }
    const smokes = house.smokes || [];
    for (const sprite of smokes) {
      const d = sprite.userData;
      const progress = (t * d.speed + d.phase) % 1;
      const rise = progress * d.maxHeight;
      const drift = progress * d.drift;
      sprite.position.set(
        d.baseX + Math.sin(t * 0.8 + d.phase * 6.0) * drift,
        d.baseY + rise,
        d.baseZ + Math.cos(t * 0.7 + d.phase * 5.0) * drift * 0.6
      );
      const sc = d.baseScale * (0.55 + progress * 1.85);
      sprite.scale.set(sc, sc, 1);
      sprite.material.opacity = Math.sin(Math.min(1, progress) * Math.PI) * 0.44;
    }
  }
}

function frame(now) {
  const dt = Math.min(Math.max((now - lastTime) / 1000, 0), 0.05);
  lastTime = now;
  elapsed += dt;
  const t = elapsed;

  // day/night cycle
  if (state.skyMode === 'auto') {
    tod = (tod + dt / 55) % 1;
  } else if (state.skyMode === 'day') {
    tod = easeTowardDayNight(tod, 0.0, dt);
  } else {
    tod = easeTowardDayNight(tod, 0.5, dt);
  }
  sky.applyDayNight(tod);
  sky.stars.material.uniforms.uTime.value = t;

  const nightFactor = sky.stars.material.uniforms.uOpacity.value;
  const gust = 0.72 + 0.25 * Math.sin(t * 0.65) + 0.10 * Math.sin(t * 1.7 + 1.1) + 0.06 * Math.sin(t * 3.1 + 0.4);
  const wind = state.wind * Math.max(0.20, gust);

  tickGoblins(island.goblins, t, dt);

  const branchUniforms = tree.branchMesh.material.userData.uniforms;
  if (branchUniforms) {
    branchUniforms.uTime.value = t;
    branchUniforms.uWind.value = wind;
  }

  controls.autoRotate = state.autoRotate;
  controls.update(dt);

  const activeCount = Math.floor(leaves.leaves.length * state.activeLeaves);
  leaves.tick(dt, t, {
    wind,
    activeCount,
    fallRate: state.fallAmt,
    render: true,
  });
  tickGrass(island.blades, island.grassMesh, t, wind);

  tickPond(island.lake, island.lilyPads, t);
  tickFireflies(island.fireflies, t, nightFactor);
  tickHouses(island.houses, t, nightFactor);

  renderer.render(scene, camera);

  if (firstFrame) {
    firstFrame = false;
    loader.style.opacity = '0';
    setTimeout(() => {
      if (loader.parentNode) loader.parentNode.removeChild(loader);
    }, 1050);
  }

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
