import * as THREE from 'three';
import { SUN_DIR } from './constants.js';

const DEFAULT_THETA = 0.55;
const DEFAULT_PHI = (78 * Math.PI) / 180;
const DEFAULT_RADIUS = 21;
const DEFAULT_TARGET = new THREE.Vector3(0, 5.0, 0);

function makeControls(camera) {
  const controls = {
    target: DEFAULT_TARGET.clone(),
    radius: DEFAULT_RADIUS,
    theta: DEFAULT_THETA,
    phi: DEFAULT_PHI,
    minRadius: 9,
    maxRadius: 45,
    minPhi: (20 * Math.PI) / 180,
    maxPhi: (100 * Math.PI) / 180,
    autoRotate: true,
    autoRotateSpeed: 0.045,
    dragging: false,

    update(dt = 0) {
      if (this.autoRotate && dt > 0) this.theta += this.autoRotateSpeed * dt;
      if (this.phi < this.minPhi) this.phi = this.minPhi;
      if (this.phi > this.maxPhi) this.phi = this.maxPhi;
      if (this.radius < this.minRadius) this.radius = this.minRadius;
      if (this.radius > this.maxRadius) this.radius = this.maxRadius;
      const sinPhi = Math.sin(this.phi);
      camera.position.set(
        this.target.x + this.radius * sinPhi * Math.sin(this.theta),
        this.target.y + this.radius * Math.cos(this.phi),
        this.target.z + this.radius * sinPhi * Math.cos(this.theta)
      );
      camera.lookAt(this.target);
      return this;
    },

    reset() {
      this.target.copy(DEFAULT_TARGET);
      this.radius = DEFAULT_RADIUS;
      this.theta = DEFAULT_THETA;
      this.phi = DEFAULT_PHI;
      this.update(0);
      return this;
    },

    connect(el) {
      if (!el || !el.addEventListener) return () => {};
      if (el.style) el.style.touchAction = 'none';

      let lastX = 0, lastY = 0, pointerId = null;
      let touchLast = null, pinchDist = 0;

      const onPointerDown = (e) => {
        if (e.pointerType === 'touch') return;
        this.dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
        pointerId = e.pointerId;
        if (el.setPointerCapture && pointerId != null) {
          try { el.setPointerCapture(pointerId); } catch (_) {}
        }
      };
      const onPointerMove = (e) => {
        if (!this.dragging) return;
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        this.theta -= dx * 0.006;
        this.phi -= dy * 0.006;
        if (this.phi < this.minPhi) this.phi = this.minPhi;
        if (this.phi > this.maxPhi) this.phi = this.maxPhi;
      };
      const onPointerUp = () => {
        this.dragging = false;
        if (el.releasePointerCapture && pointerId != null) {
          try { el.releasePointerCapture(pointerId); } catch (_) {}
        }
        pointerId = null;
      };
      const onWheel = (e) => {
        e.preventDefault();
        this.radius *= Math.exp(e.deltaY * 0.001);
        if (this.radius < this.minRadius) this.radius = this.minRadius;
        if (this.radius > this.maxRadius) this.radius = this.maxRadius;
      };
      const onTouchStart = (e) => {
        if (e.touches.length === 1) {
          touchLast = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        } else if (e.touches.length >= 2) {
          const a = e.touches[0], b = e.touches[1];
          pinchDist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        }
      };
      const onTouchMove = (e) => {
        if (e.touches.length === 1 && touchLast) {
          const t0 = e.touches[0];
          const dx = t0.clientX - touchLast.x;
          const dy = t0.clientY - touchLast.y;
          touchLast.x = t0.clientX;
          touchLast.y = t0.clientY;
          this.theta -= dx * 0.006;
          this.phi -= dy * 0.006;
          if (this.phi < this.minPhi) this.phi = this.minPhi;
          if (this.phi > this.maxPhi) this.phi = this.maxPhi;
          e.preventDefault();
        } else if (e.touches.length >= 2) {
          const a = e.touches[0], b = e.touches[1];
          const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
          if (pinchDist > 0 && d > 0) {
            this.radius *= pinchDist / d;
            if (this.radius < this.minRadius) this.radius = this.minRadius;
            if (this.radius > this.maxRadius) this.radius = this.maxRadius;
          }
          pinchDist = d;
          e.preventDefault();
        }
      };
      const onTouchEnd = (e) => {
        if (e.touches.length === 0) touchLast = null;
        pinchDist = 0;
      };

      el.addEventListener('pointerdown', onPointerDown);
      el.addEventListener('pointermove', onPointerMove);
      el.addEventListener('pointerup', onPointerUp);
      el.addEventListener('pointercancel', onPointerUp);
      el.addEventListener('wheel', onWheel, { passive: false });
      el.addEventListener('touchstart', onTouchStart, { passive: false });
      el.addEventListener('touchmove', onTouchMove, { passive: false });
      el.addEventListener('touchend', onTouchEnd);
      el.addEventListener('touchcancel', onTouchEnd);

      return () => {
        el.removeEventListener('pointerdown', onPointerDown);
        el.removeEventListener('pointermove', onPointerMove);
        el.removeEventListener('pointerup', onPointerUp);
        el.removeEventListener('pointercancel', onPointerUp);
        el.removeEventListener('wheel', onWheel);
        el.removeEventListener('touchstart', onTouchStart);
        el.removeEventListener('touchmove', onTouchMove);
        el.removeEventListener('touchend', onTouchEnd);
        el.removeEventListener('touchcancel', onTouchEnd);
      };
    },
  };
  controls.update(0);
  return controls;
}

export function createWorld(options = {}) {
  const headless = Boolean(options.headless);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xf7b06e, 34, 165);
  scene.background = new THREE.Color(0x10131a);

  const camera = new THREE.PerspectiveCamera(48, 1280 / 800, 0.1, 600);
  camera.aspect = 1280 / 800;
  camera.updateProjectionMatrix();

  let renderer;
  if (headless) {
    renderer = {
      render() {},
      setSize() {},
      shadowMap: {},
      domElement: {
        addEventListener() {},
        removeEventListener() {},
        style: {},
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 1, height: 1 }),
        clientWidth: 1,
        clientHeight: 1,
      },
    };
  } else {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.toneMappingExposure = 1.0;
  }

  const controls = makeControls(camera);

  // Light intensities listed in the r128-authored table are multiplied by PI so
  // they land with the same visual energy under Three r160's physical light scale.
  const intensityScale = Math.PI;

  const hemi = new THREE.HemisphereLight(0xffd9a0, 0x261d33, 0.62 * intensityScale);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffd49a, 1.20 * intensityScale);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -13;
  sun.shadow.camera.right = 13;
  sun.shadow.camera.top = 14;
  sun.shadow.camera.bottom = -14;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 140;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.025;
  sun.shadow.camera.updateProjectionMatrix();
  sun.position.copy(SUN_DIR).multiplyScalar(72);
  sun.target.position.set(0, 5.0, 0);
  scene.add(sun.target);
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0x6878b8, 0.32 * intensityScale);
  fill.position.set(0.55, 0.42, 0.72).normalize().multiplyScalar(45);
  fill.target.position.set(0, 4.5, 0);
  scene.add(fill.target);
  scene.add(fill);

  const lights = { hemi, sun, fill };
  scene.userData.lights = lights;
  scene.userData.intensityScale = intensityScale;

  return { scene, camera, renderer, controls, lights };
}
