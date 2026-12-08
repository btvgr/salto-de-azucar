import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createCooky } from './modelo.mjs';

const stage = document.querySelector('#escena');
const scene = new THREE.Scene();
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x000000, 0);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
stage.prepend(renderer.domElement);
renderer.domElement.setAttribute('aria-label', 'Modelo tridimensional de Cooky');

const camera = new THREE.OrthographicCamera(-3, 3, 3, -3, 0.1, 50);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.enablePan = false;
controls.minZoom = 0.75;
controls.maxZoom = 2.7;
controls.maxPolarAngle = Math.PI * 0.54;
controls.target.set(0, 2.14, 0);

const views = {
  frontal: [0, 2.17, 9],
  lateral: [-9, 2.17, 0],
  costado: [9, 2.55, 1.35],
  trasera: [0, 2.55, -9],
  perspectiva: [4.5, 3.32, 9]
};

function selectView(view) {
  camera.position.set(...views[view]);
  camera.zoom = 1;
  camera.updateProjectionMatrix();
  controls.update();
}

for (const button of document.querySelectorAll('[data-view]')) {
  button.addEventListener('click', () => selectView(button.dataset.view));
}
selectView('perspectiva');

function resize() {
  const { clientWidth: width, clientHeight: height } = stage;
  if (!width || !height) return;
  const aspect = width / height;
  const halfHeight = Math.max(2.66, 1.68 / aspect);
  camera.left = -halfHeight * aspect;
  camera.right = halfHeight * aspect;
  camera.top = halfHeight;
  camera.bottom = -halfHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
}
new ResizeObserver(resize).observe(stage);
resize();

scene.add(createCooky());
scene.add(new THREE.HemisphereLight(0xffeffa, 0xb3a2ba, 1.6));
for (const [position, color, intensity] of [
  [[-3, 6, 4], 0xfff3ea, 2.1],
  [[4, 3, 2], 0xf7daff, 0.62],
  [[2, 5, -4], 0xe8e6ff, 2.0]
]) {
  const light = new THREE.DirectionalLight(color, intensity);
  light.position.set(...position);
  scene.add(light);
}

const shadowCanvas = document.createElement('canvas');
shadowCanvas.width = shadowCanvas.height = 128;
const context = shadowCanvas.getContext('2d');
const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
gradient.addColorStop(0, 'rgba(31, 14, 34, 0.57)');
gradient.addColorStop(0.39, 'rgba(31, 14, 34, 0.28)');
gradient.addColorStop(1, 'rgba(31, 14, 34, 0)');
context.fillStyle = gradient;
context.fillRect(0, 0, 128, 128);
const shadow = new THREE.Mesh(
  new THREE.PlaneGeometry(3.3, 2.5),
  new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, depthWrite: false })
);
shadow.rotation.x = -Math.PI / 2;
shadow.position.y = -0.009;
scene.add(shadow);

function render() {
  controls.update();
  renderer.render(scene, camera);
}
render();
document.documentElement.dataset.renderer = 'ready';
renderer.setAnimationLoop(render);
