import * as THREE from 'three';
import { createCooky } from './modelo.mjs';
import { createTata } from './tata.mjs';
import { levels } from './niveles.mjs';
import { createCourse } from './recorrido.mjs';

const main = document.querySelector('main');
const byId = id => document.getElementById(id);
const world = byId('mundo');
const startButton = byId('jugar');
const homeCard = document.querySelector('.home-card');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch (error) {
  byId('error').hidden = false;
  startButton.textContent = 'WebGL no disponible';
  throw error;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
const canvas = renderer.domElement;
canvas.setAttribute('aria-label', 'Circuito 3D de Salto de azúcar');
canvas.tabIndex = -1;
world.append(canvas);

const scene = new THREE.Scene();
scene.background = new THREE.Color();
scene.fog = new THREE.FogExp2(0xffffff, 0.019);
scene.add(new THREE.HemisphereLight(0xfff4f4, 0xbd99c7, 2.1));
for (const [color, intensity, x, y, z] of [[0xffeed8, 2.65, -7, 12, 4], [0xf4eaff, 1.1, 6, 4, -11]]) {
  const light = new THREE.DirectionalLight(color, intensity);
  light.position.set(x, y, z);
  scene.add(light);
}

const courses = new Map();
let course;
let layout;
let levelIndex = 0;
let mode = 'solo';
let state = 'menu';
let elapsed = 0;
let accumulator = 0;
let width = 1;
let height = 1;
let homeRight = 0;
let audio;

const step = 1 / 120;
const radius = 0.24;
const compact = matchMedia('(max-width: 700px), (orientation: portrait)');
const directions = ['up', 'left', 'down', 'right'];
const arrows = ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'];
const controlLayouts = [
  {
    normal: { label: 'WASD', move: ['KeyW', 'KeyA', 'KeyS', 'KeyD'], jump: ['Space'], jumpLabel: 'Espacio' },
    alternativa: { label: 'ESDF', move: ['KeyE', 'KeyS', 'KeyD', 'KeyF'], jump: ['KeyV'], jumpLabel: 'V' }
  },
  {
    normal: { label: 'Flechas', move: arrows, jump: ['Enter', 'NumpadEnter', 'ShiftRight'], jumpLabel: 'Enter' },
    alternativa: { label: 'IJKL', move: ['KeyI', 'KeyJ', 'KeyK', 'KeyL'], jump: ['KeyO'], jumpLabel: 'O' }
  }
];
const keyboardOwners = new Map();
const names = { cooky: 'Cooky', tata: 'Tata' };
const characters = { cooky: createCooky(), tata: createTata() };
for (const model of Object.values(characters)) model.scale.setScalar(0.4);

const shadowCanvas = document.createElement('canvas');
shadowCanvas.width = shadowCanvas.height = 64;
const shadowPaint = shadowCanvas.getContext('2d');
const ink = shadowPaint.createRadialGradient(32, 32, 5, 32, 32, 32);
ink.addColorStop(0, '#38254475');
ink.addColorStop(1, '#38254400');
shadowPaint.fillStyle = ink;
shadowPaint.fillRect(0, 0, 64, 64);
const shadowTexture = new THREE.CanvasTexture(shadowCanvas);
const shadowGeometry = new THREE.PlaneGeometry(1.28, 1.08);

function makePlayer(index) {
  const avatar = new THREE.Group();
  const pose = new THREE.Group();
  avatar.add(pose);
  scene.add(avatar);
  const shadow = new THREE.Mesh(shadowGeometry, new THREE.MeshBasicMaterial({
    map: shadowTexture, transparent: true, depthWrite: false
  }));
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);

  const hud = byId('vista').content.firstElementChild.cloneNode(true);
  byId('vistas').append(hud);
  const player = {
    index, avatar, pose, shadow, hud,
    name: hud.querySelector('[data-name]'),
    stage: hud.querySelector('[data-stage]'),
    count: hud.querySelector('[data-cookies]'),
    notice: hud.querySelector('.notice'),
    keys: new Set(),
    touch: new Map(),
    cookies: new Set(),
    position: new THREE.Vector3(),
    direction: new THREE.Vector3(),
    camera: new THREE.PerspectiveCamera(56, 1, 0.08, 150),
    cameraTarget: new THREE.Vector3(),
    zoom: 1
  };
  for (const button of hud.querySelectorAll('[data-move]')) {
    const direction = button.dataset.move;
    button.addEventListener('pointerdown', event => {
      if (state !== 'playing') return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      if (!player.touch.has(direction)) player.touch.set(direction, new Set());
      player.touch.get(direction).add(event.pointerId);
    });
    function release(event) {
      const pointers = player.touch.get(direction);
      if (!pointers) return;
      pointers.delete(event.pointerId);
      if (pointers.size === 0) player.touch.delete(direction);
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, release);
    }
  }
  hud.querySelector('[data-jump]').addEventListener('pointerdown', event => {
    event.preventDefault();
    if (state === 'playing') player.jumpBuffer = 0.14;
  });
  return player;
}

const players = [makePlayer(0), makePlayer(1)];
const menuCamera = new THREE.PerspectiveCamera(49, 1, 0.08, 150);
const cameraDestination = new THREE.Vector3();
const target = new THREE.Vector3();
const wasdSelect = byId('teclas-wasd');
const arrowsSelect = byId('teclas-flechas');
const activePlayers = () => mode === 'duo' ? players : players.slice(0, 1);
const otherCharacter = name => name === 'cooky' ? 'tata' : 'cooky';
const distribution = index => controlLayouts[index][byId('distribucion-' + (index + 1)).value];

function updateControlLabels() {
  for (const [index] of players.entries()) {
    const { label, jumpLabel } = distribution(index);
    byId('nombre-teclas-' + (index + 1)).textContent = label + ' · ' + jumpLabel;
  }
}

function configureControls() {
  keyboardOwners.clear();
  for (const player of activePlayers()) {
    const { index } = player;
    const layout = mode === 'duo' ? distribution(index) : controlLayouts[0].normal;
    const movementKeys = layout.move.map((code, direction) => mode === 'solo' ? [code, arrows[direction]] : [code]);
    const bind = (codes, action) => {
      for (const code of codes) keyboardOwners.set(code, { player, action });
    };
    player.movementKeys = movementKeys;
    bind(movementKeys.flat());
    bind(mode === 'solo' ? [...layout.jump, 'Enter', 'NumpadEnter'] : layout.jump, 'jump');
    bind([index === 0 ? 'KeyR' : 'KeyM'], 'respawn');
    if (index === 0) {
      bind(['KeyC'], 'center');
      if (layout === controlLayouts[0].normal) bind(['KeyQ', 'KeyE']);
    }
    player.hud.querySelector('.control-note').textContent = mode === 'solo'
      ? 'WASD o flechas · Espacio para saltar · R para volver · Arrastra para girar · Rueda para zoom'
      : layout.label + ' · ' + layout.jumpLabel + ' para saltar · ' + (index === 0 ? 'R' : 'M') + ' para volver · Rueda para zoom';
  }
}

function updateMenu() {
  mode = document.querySelector('input[name="modo"]:checked').value;
  const solo = document.querySelector('input[name="personaje"]:checked').value;
  const first = mode === 'solo' ? solo : wasdSelect.value;
  byId('personaje-solo').hidden = mode === 'duo';
  byId('personajes-duo').hidden = mode === 'solo';
  for (const player of players) player.pose.clear();
  for (const [index, character] of [first, otherCharacter(first)].entries()) {
    const player = players[index];
    const model = characters[character];
    player.character = character;
    player.pose.add(model);
    player.arms = model.children.filter(child => child.name.startsWith('Brazo'));
  }
}

function loadLevel(index) {
  if (course) scene.remove(course.root);
  levelIndex = index;
  layout = levels[index];
  if (!courses.has(index)) courses.set(index, createCourse(layout));
  course = courses.get(index);
  scene.add(course.root);
  scene.background.setHex(layout.sky);
  scene.fog.color.copy(scene.background);
  course.advance(0);
  byId('nivel').textContent = 'Nivel ' + (index + 1) + ' · ' + layout.name;
}

function tone(frequency, duration = 0.13) {
  if (audio?.state !== 'running') return;
  const wave = audio.createOscillator();
  const volume = audio.createGain();
  const now = audio.currentTime;
  wave.frequency.setValueAtTime(frequency, now);
  wave.frequency.exponentialRampToValueAtTime(frequency * 1.18, now + duration);
  volume.gain.setValueAtTime(0.042, now);
  volume.gain.exponentialRampToValueAtTime(0.001, now + duration);
  wave.connect(volume).connect(audio.destination);
  wave.start();
  wave.stop(now + duration);
}

function timeLabel(seconds) {
  const whole = Math.floor(seconds);
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}

function updateHud(player) {
  player.name.textContent = names[player.character];
  player.stage.textContent = player.finished ? 'En la meta' : layout.stages[player.progress];
  player.count.textContent = player.cookies.size + '/' + course.tokens.length;
}

function notify(player, message, duration = 2.1) {
  player.notice.textContent = message;
  player.notice.hidden = false;
  player.noticeTime = elapsed + duration;
}

function respawn(player, message) {
  const stop = player.checkpoint;
  const offset = mode === 'duo' ? (player.index === 0 ? -0.7 : 0.7) : 0;
  player.ground = stop;
  player.position.set(stop.x + offset, stop.y, stop.z + (stop.index === 0 ? 0.87 : 0));
  player.velocityY = 0;
  player.jumpBuffer = 0;
  player.coyote = 0;
  player.yaw = 0;
  player.pitch = 0.43;
  player.stride = 0;
  player.cameraReady = false;
  player.avatar.rotation.y = Math.PI;
  if (message) notify(player, message);
}

function resetLevel({ resetZoom = false } = {}) {
  elapsed = accumulator = 0;
  configureControls();
  byId('tiempo').textContent = '0:00';
  for (const player of players) {
    const isActive = mode === 'duo' || player.index === 0;
    player.hud.hidden = !isActive;
    player.finished = false;
    player.checkpoint = course.checkpoints[0];
    player.progress = 0;
    player.cookies.clear();
    player.notice.hidden = true;
    player.noticeTime = 0;
    if (resetZoom) player.zoom = 1;
    respawn(player);
    updateHud(player);
  }
}

function clearInputs() {
  for (const player of players) {
    player.keys.clear();
    player.touch.clear();
    player.jumpBuffer = 0;
  }
}

function changeState(next) {
  state = next;
  main.dataset.state = next;
  main.dataset.mode = mode;
  byId('menu').hidden = next !== 'menu';
  if (next === 'menu') homeRight = homeCard.getBoundingClientRect().right;
  byId('vistas').hidden = next === 'menu';
  byId('barra').hidden = next === 'menu';
  byId('pausa').hidden = next !== 'playing';
  byId('dialogo').hidden = next === 'menu' || next === 'playing';
  clearInputs();
  if (next === 'playing') canvas.focus({ preventScroll: true });
  else if (next !== 'menu') byId('continuar').focus();
}

function start() {
  updateMenu();
  loadLevel(0);
  resetLevel({ resetZoom: true });
  changeState('playing');
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  try {
    audio ??= new Audio();
    audio.resume().catch(() => {});
  } catch { /* The game still works without audio. */ }
}

function togglePause() {
  if (state === 'playing') {
    byId('resultado').textContent = 'En pausa';
    byId('detalle').textContent = 'Pueden continuar desde el mismo lugar.';
    byId('continuar').textContent = 'Continuar';
    changeState('paused');
  } else if (state === 'paused') changeState('playing');
}

function saveBest() {
  const key = levelIndex === 0 && mode === 'solo'
    ? 'cooky-mejor-tiempo'
    : 'salto-azucar-' + mode + '-nivel-' + (levelIndex + 1);
  let best = elapsed;
  try {
    const previous = Number(localStorage.getItem(key));
    if (previous > 0) best = Math.min(previous, elapsed);
    localStorage.setItem(key, String(best));
  } catch { /* Play continues when browser storage is unavailable. */ }
  return best;
}

function finishPlayer(player) {
  player.finished = true;
  updateHud(player);
  tone(620, 0.25);
  const group = activePlayers();
  if (group.some(partner => !partner.finished)) {
    notify(player, '¡En la meta! Esperando al otro jugador', Infinity);
    return;
  }
  const next = levelIndex + 1 < levels.length;
  const cookies = group.map(partner => names[partner.character] + ': ' + partner.cookies.size + '/' + course.tokens.length);
  byId('resultado').textContent = next ? '¡Nivel superado!' : '¡Circuito completo!';
  byId('detalle').textContent = 'Tiempo ' + timeLabel(elapsed) + ' · ' + cookies.join(' · ') + ' · Récord ' + timeLabel(saveBest());
  byId('continuar').textContent = next ? 'Jugar nivel ' + (levelIndex + 2) : 'Volver a jugar';
  changeState(next ? 'next' : 'won');
}

function contains(platform, x, z, margin = 0) {
  return Math.abs(x - platform.x) <= platform.width / 2 + margin &&
    Math.abs(z - platform.z) <= platform.depth / 2 + margin;
}

function movement(player, index) {
  return player.touch.has(directions[index]) || player.movementKeys[index].some(code => player.keys.has(code));
}

function movePlayer(player, dt) {
  if (player.finished) return;
  const { position, direction } = player;
  if (player.ground) {
    position.x += player.ground.dx;
    position.y = player.ground.y;
  }
  if (player.keys.has('KeyQ')) player.yaw += dt * 1.95;
  if (player.keys.has('KeyE') && !player.movementKeys[0].includes('KeyE')) player.yaw -= dt * 1.95;
  const forward = +movement(player, 0) - movement(player, 2);
  const side = +movement(player, 3) - movement(player, 1);
  direction.set(side, 0, -forward).normalize().applyAxisAngle(THREE.Object3D.DEFAULT_UP, player.yaw);
  position.addScaledVector(direction, dt * 6.6);
  if (direction.lengthSq() > 0) {
    const heading = Math.atan2(direction.x, direction.z);
    const difference = heading - player.avatar.rotation.y;
    player.avatar.rotation.y += Math.atan2(Math.sin(difference), Math.cos(difference)) * Math.min(dt * 16, 1);
    player.stride += dt * (player.ground ? 16 : 9);
  } else {
    const resting = Math.round(player.stride / Math.PI) * Math.PI;
    player.stride = THREE.MathUtils.lerp(player.stride, resting, dt * 9);
  }

  if (player.ground && !contains(player.ground, position.x, position.z, radius * 0.65)) player.ground = null;
  player.coyote = player.ground ? 0.10 : Math.max(0, player.coyote - dt);
  player.jumpBuffer = Math.max(0, player.jumpBuffer - dt);
  if (player.jumpBuffer > 0 && player.coyote > 0) {
    player.velocityY = 9.55;
    player.ground = null;
    player.coyote = 0;
    player.jumpBuffer = 0;
    tone(330);
  }
  if (!player.ground) {
    const previous = position.y;
    player.velocityY -= 23 * dt;
    position.y += player.velocityY * dt;
    if (player.velocityY <= 0) {
      for (const platform of course.platforms) {
        if (previous + 0.001 < platform.previousY || position.y > platform.y ||
            !contains(platform, position.x, position.z, radius * 0.65)) continue;
        if (!player.ground || platform.y > player.ground.y) player.ground = platform;
      }
      if (player.ground) {
        position.y = player.ground.y;
        player.velocityY = 0;
      }
    }
  }

  if (position.y < player.checkpoint.y - 5.8) {
    tone(154, 0.19);
    respawn(player, 'De vuelta al punto de control');
    return;
  }
  if (player.ground?.type === 'checkpoint' && player.ground.checkpoint > player.progress) {
    player.checkpoint = player.ground;
    player.progress = player.checkpoint.checkpoint;
    notify(player, 'Punto de control guardado');
    tone(530, 0.22);
    updateHud(player);
  }
  for (const { platform, rotor, halfLength } of course.obstacles) {
    const y = position.y - platform.y;
    if (y > 0.66 || y < -0.94) continue;
    const x = position.x - platform.x;
    const z = position.z - platform.z;
    const sin = Math.sin(rotor.rotation.y);
    const cos = Math.cos(rotor.rotation.y);
    if (Math.abs(x * cos - z * sin) < halfLength + radius && Math.abs(x * sin + z * cos) < 0.165 + radius) {
      tone(156, 0.19);
      respawn(player, '¡Cuidado con el batidor!');
      return;
    }
  }
  for (const [index, { platform, token }] of course.tokens.entries()) {
    if (player.cookies.has(index)) continue;
    const dx = position.x - platform.x - token.position.x;
    const dz = position.z - platform.z - token.position.z;
    const dy = position.y + 0.65 - platform.y - token.position.y;
    if (Math.hypot(dx, dz) < 0.61 && Math.abs(dy) < 0.84) {
      player.cookies.add(index);
      tone(560 + player.cookies.size * 16);
      updateHud(player);
    }
  }
  const { finish } = course;
  if (player.ground === finish && position.z < finish.z - 0.64 && Math.abs(position.x) < 1.41) finishPlayer(player);
}

function drawAvatar(player, menu, clock) {
  if (menu) {
    player.avatar.position.set(player.index === 0 ? -0.91 : 0.91, 0, 0.25);
    player.avatar.rotation.y = -0.14 + Math.sin(clock * 1.15 + player.index) * 0.20;
  } else {
    player.avatar.position.copy(player.position);
  }
  const swing = menu || player.finished ? 0 : Math.sin(player.stride);
  const onGround = menu || !!player.ground;
  player.pose.position.y = onGround ? Math.abs(swing) * 0.075 : 0.035;
  player.arms[0].rotation.x = swing * 0.25 + (onGround ? 0 : -0.46);
  player.arms[1].rotation.x = -swing * 0.25 + (onGround ? 0 : -0.46);

  const { x, y, z } = player.avatar.position;
  let surface;
  for (const platform of course.platforms) {
    if (platform.y <= y + 0.03 && contains(platform, x, z) && (!surface || platform.y > surface.y)) surface = platform;
  }
  player.shadow.visible = player.avatar.visible && Boolean(surface);
  if (surface) {
    player.shadow.position.set(x, surface.y + 0.022, z);
    player.shadow.material.opacity = Math.max(0.17, 1 - (y - surface.y) * 0.38);
  }
}

function viewports() {
  if (mode !== 'duo') return [{ x: 0, y: 0, w: width, h: height }];
  if (compact.matches) {
    const bottom = Math.floor(height / 2);
    return [{ x: 0, y: bottom, w: width, h: height - bottom }, { x: 0, y: 0, w: width, h: bottom }];
  }
  const left = Math.floor(width / 2);
  return [{ x: 0, y: 0, w: left, h: height }, { x: left, y: 0, w: width - left, h: height }];
}

function frameCamera(player, rect, dt) {
  const { camera, position, cameraTarget } = player;
  camera.aspect = rect.w / Math.max(rect.h, 1);
  camera.updateProjectionMatrix();
  target.set(position.x, position.y + 1.12, position.z);
  const pan = 1 - Math.exp(-dt * 10);
  if (player.cameraReady) cameraTarget.lerp(target, pan);
  else cameraTarget.copy(target);
  const distance = (camera.aspect < 0.87 ? (mode === 'solo' ? 7.65 : 7.0) : 6.65) * player.zoom;
  const horizontal = distance * Math.cos(player.pitch);
  cameraDestination.set(
    cameraTarget.x + Math.sin(player.yaw) * horizontal,
    cameraTarget.y + distance * Math.sin(player.pitch),
    cameraTarget.z + Math.cos(player.yaw) * horizontal
  );
  if (player.cameraReady) camera.position.lerp(cameraDestination, pan);
  else camera.position.copy(cameraDestination);
  camera.lookAt(cameraTarget);
  player.cameraReady = true;
}

function render(dt, clock) {
  const menu = state === 'menu';
  for (const player of players) {
    player.avatar.visible = menu || player.index === 0 || mode === 'duo';
    drawAvatar(player, menu, clock);
  }
  if (menu) {
    course.advance(clock);
    course.showPlayerProgress();
    menuCamera.aspect = width / Math.max(height, 1);
    if (compact.matches) {
      menuCamera.clearViewOffset();
      menuCamera.position.set(0.28, 2.65, Math.max(7.7, 4.04 / menuCamera.aspect));
      menuCamera.lookAt(0.10, -0.66, -0.4);
    } else {
      const available = width - homeRight;
      const setback = Math.max(0, height * 0.55 / Math.max(available, 1) - 1) * 6.8;
      menuCamera.position.set(0.5, 2.85, 6.8 + setback);
      menuCamera.lookAt(0.1, 1.09, -0.35);
      menuCamera.setViewOffset(width, height, -homeRight / 2, 0, width, height);
    }
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, width, height);
    renderer.render(scene, menuCamera);
    return;
  }
  renderer.setScissorTest(mode === 'duo');
  for (const [index, rect] of viewports().entries()) {
    const player = players[index];
    course.showPlayerProgress(player);
    frameCamera(player, rect, dt);
    renderer.setViewport(rect.x, rect.y, rect.w, rect.h);
    renderer.setScissor(rect.x, rect.y, rect.w, rect.h);
    renderer.render(scene, player.camera);
  }
}

new ResizeObserver(() => {
  width = Math.max(1, world.clientWidth);
  height = Math.max(1, world.clientHeight);
  if (state === 'menu') homeRight = homeCard.getBoundingClientRect().right;
  renderer.setSize(width, height, false);
}).observe(world);

window.addEventListener('keydown', event => {
  if (event.code === 'Escape' && (state === 'playing' || state === 'paused')) {
    event.preventDefault();
    if (!event.repeat) togglePause();
    return;
  }
  const binding = keyboardOwners.get(event.code);
  if (state !== 'playing' || !binding || event.ctrlKey || event.metaKey || event.altKey) return;
  event.preventDefault();
  const { player, action } = binding;
  if (player.finished || event.repeat || player.keys.has(event.code)) return;
  player.keys.add(event.code);
  if (action === 'jump') player.jumpBuffer = 0.14;
  if (action === 'respawn') respawn(player, 'De vuelta al punto de control');
  if (action === 'center') {
    player.yaw = 0;
    player.pitch = 0.43;
    player.zoom = 1;
  }
}, { capture: true });
window.addEventListener('keyup', event => {
  keyboardOwners.get(event.code)?.player.keys.delete(event.code);
}, { capture: true });
window.addEventListener('blur', clearInputs);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === 'playing') togglePause();
});

function playerAt(event) {
  const box = canvas.getBoundingClientRect();
  const secondHalf = compact.matches
    ? event.clientY - box.top >= box.height / 2
    : event.clientX - box.left >= box.width / 2;
  return players[mode === 'duo' && secondHalf ? 1 : 0];
}

const drags = new Map();
canvas.addEventListener('pointerdown', event => {
  if (state !== 'playing') return;
  drags.set(event.pointerId, { player: playerAt(event), x: event.clientX, y: event.clientY });
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', event => {
  const drag = drags.get(event.pointerId);
  if (!drag || state !== 'playing') return;
  drag.player.yaw -= (event.clientX - drag.x) * 0.0065;
  drag.player.pitch = THREE.MathUtils.clamp(drag.player.pitch + (event.clientY - drag.y) * 0.0048, 0.20, 0.95);
  drag.x = event.clientX;
  drag.y = event.clientY;
});
canvas.addEventListener('lostpointercapture', event => drags.delete(event.pointerId));
canvas.addEventListener('contextmenu', event => event.preventDefault());
canvas.addEventListener('wheel', event => {
  if (state !== 'playing') return;
  event.preventDefault();
  const player = playerAt(event);
  const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1;
  const delta = THREE.MathUtils.clamp(event.deltaY * scale, -240, 240);
  player.zoom = THREE.MathUtils.clamp(player.zoom * Math.exp(delta * 0.00135), 0.54, 1.85);
}, { passive: false });

for (const option of document.querySelectorAll('input[name="modo"], input[name="personaje"]')) {
  option.addEventListener('change', updateMenu);
}
for (const id of ['distribucion-1', 'distribucion-2']) {
  byId(id).addEventListener('change', updateControlLabels);
}
for (const [select, other] of [[wasdSelect, arrowsSelect], [arrowsSelect, wasdSelect]]) {
  select.addEventListener('change', () => {
    other.value = otherCharacter(select.value);
    updateMenu();
  });
}
byId('pausa').addEventListener('click', togglePause);
byId('continuar').addEventListener('click', () => {
  if (state === 'next') {
    loadLevel(levelIndex + 1);
    resetLevel();
    changeState('playing');
  } else if (state === 'won') start();
  else togglePause();
});
byId('volver-menu').addEventListener('click', () => {
  loadLevel(0);
  updateMenu();
  resetLevel();
  changeState('menu');
  startButton.focus();
});
startButton.addEventListener('click', start);

updateMenu();
updateControlLabels();
loadLevel(0);
resetLevel();
changeState('menu');
startButton.disabled = false;
startButton.textContent = 'Jugar';
let previousFrame;
renderer.setAnimationLoop(now => {
  const dt = Math.min((now - (previousFrame ?? now)) * 0.001, 0.075);
  previousFrame = now;
  if (state === 'playing') {
    accumulator += dt;
    const group = activePlayers();
    while (accumulator >= step && state === 'playing') {
      accumulator -= step;
      elapsed += step;
      course.advance(elapsed);
      for (const player of group) movePlayer(player, step);
    }
    const time = timeLabel(elapsed);
    if (byId('tiempo').textContent !== time) byId('tiempo').textContent = time;
    for (const player of group) {
      if (elapsed >= player.noticeTime) player.notice.hidden = true;
    }
  } else {
    accumulator = 0;
  }
  render(dt, now * 0.001);
});
