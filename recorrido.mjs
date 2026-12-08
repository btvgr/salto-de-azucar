import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const material = (color, roughness = 0.76) => new THREE.MeshStandardMaterial({ color, roughness });
const cloudMaterial = material(0xfff6fd);
const cookieMaterial = material(0xeaa456, 0.65);
const chipMaterial = material(0x60354a);
const pastry = material(0xd99761);
const violet = material(0x8f61c1);
const cream = material(0xfff3d1);
const coral = material(0xeb6386);
const sphere = new THREE.SphereGeometry(1, 18, 12);
const tiny = new THREE.SphereGeometry(1, 7, 5);
let seed = 1789;
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}

function mesh(parent, geometry, finish, x = 0, y = 0, z = 0) {
  const part = new THREE.Mesh(geometry, finish);
  part.position.set(x, y, z);
  parent.add(part);
  return part;
}

function block(parent, finish, x, y, z, width, height, depth, radius = 0.15) {
  return mesh(parent, new RoundedBoxGeometry(width, height, depth, 2, radius), finish, x, y, z);
}

function puff(parent, finish, x, y, z, sx, sy, sz, geometry = sphere) {
  const part = mesh(parent, geometry, finish, x, y, z);
  part.scale.set(sx, sy, sz);
  return part;
}

const checkpointMaterial = material(0xffd96f);
const sprinkleMaterial = material(0xffffff);
const sprinkleColors = [0xfff2ba, 0xffffff, 0xcf81db, 0x64cfc0, 0xfe8aab].map(color => new THREE.Color(color));
const instance = new THREE.Object3D();

function makeCookie(radius) {
  const token = new THREE.Group();
  const disc = mesh(token, new THREE.CylinderGeometry(radius, radius * 0.97, radius * 0.35, 22), cookieMaterial);
  disc.rotation.x = Math.PI / 2;
  for (const side of [-1, 1]) {
    for (const [x, y, size] of [[-0.43, 0.28, 0.15], [0.31, 0.33, 0.14], [0.41, -0.25, 0.13], [-0.25, -0.36, 0.12], [0.01, 0.04, 0.11]]) {
      puff(token, chipMaterial, x * radius, y * radius, side * radius * 0.176, size * radius, size * radius, size * radius * 0.43, tiny);
    }
  }
  return token;
}

function label(text, color = '#5a366b') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const paint = canvas.getContext('2d');
  paint.fillStyle = '#fff6de';
  paint.beginPath();
  paint.roundRect(11, 12, 490, 134, 43);
  paint.fill();
  paint.strokeStyle = '#e5a96c';
  paint.lineWidth = 10;
  paint.stroke();
  paint.font = '900 66px system-ui';
  paint.textAlign = 'center';
  paint.textBaseline = 'middle';
  paint.fillStyle = color;
  paint.fillText(text, 256, 82);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.55, 0.8),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, toneMapped: false })
  );
  return sign;
}

export function createCourse(layout) {
  const root = new THREE.Group();
  const colors = layout.colors.map(pair => pair.map(color => material(color)));

  const obstacles = [];
  const tokens = [];
  const checkpoints = [];
  const platforms = layout.platforms.map(([x, z, y, width, depth, type], index) => {
    const area = Math.min(3, Math.floor(index / 4));
    const group = new THREE.Group();
    group.position.set(x, y, z);
    root.add(group);
    const [icing, trim] = colors[area];
    block(group, pastry, 0, -0.57, 0, width - 0.14, 0.88, depth - 0.14, 0.25);
    block(group, trim, 0, -0.36, 0, width + 0.07, 0.18, depth + 0.07, 0.08);
    block(group, icing, 0, -0.14, 0, width, 0.28, depth, 0.13);
    const sprinkles = new THREE.InstancedMesh(tiny, sprinkleMaterial, 15);
    group.add(sprinkles);
    for (let i = 0; i < sprinkles.count; i++) {
      const spotX = (random() - 0.5) * (width - 0.36);
      const spotZ = (random() - 0.5) * (depth - 0.35);
      instance.position.set(spotX, 0.014, spotZ);
      instance.scale.set(0.135, 0.027, 0.043);
      instance.rotation.y = random() * Math.PI;
      instance.updateMatrix();
      sprinkles.setMatrixAt(i, instance.matrix);
      sprinkles.setColorAt(i, sprinkleColors[i % sprinkleColors.length]);
    }
    const platform = { originX: x, originY: y, x, z, y, width, depth, type, group, dx: 0, previousY: y, index };
    if (type === 'checkpoint' || type === 'start') {
      platform.checkpoint = checkpoints.length;
      checkpoints.push(platform);
      if (type === 'checkpoint') {
        const pad = mesh(group, new THREE.CylinderGeometry(1.08, 1.08, 0.028, 36), checkpointMaterial, 0, 0.01);
        pad.material = checkpointMaterial.clone();
        platform.pad = pad;
        const flagX = width / 2 - 0.6;
        mesh(group, new THREE.CylinderGeometry(0.048, 0.06, 1.86, 10), cream, flagX, 0.93, -0.85);
        puff(group, checkpointMaterial, flagX, 1.88, -0.85, 0.1, 0.1, 0.1);
        block(group, violet, flagX - 0.37, 1.52, -0.85, 0.7, 0.43, 0.12, 0.05);
        puff(group, cream, flagX - 0.37, 1.52, -0.78, 0.11, 0.11, 0.027);
      }
    } else if (type !== 'finish') {
      const token = makeCookie(0.29);
      token.position.set(0, 0.88, type === 'sweeper' ? -depth * 0.32 : -0.16);
      group.add(token);
      tokens.push({ token, platform });
    }
    if (type === 'lift') {
      for (const side of [-1, 1]) {
        puff(group, cream, side * (width / 2 - 0.33), -0.12, 0, 0.16, 0.16, 0.16);
        puff(group, violet, side * (width / 2 - 0.33), -0.9, 0, 0.26, 0.22, 0.26);
      }
    }
    if (type === 'sweeper') {
      const rotor = new THREE.Group();
      group.add(rotor);
      const length = Math.min(width, depth) * 0.86;
      block(rotor, coral, 0, 0.47, 0, length, 0.30, 0.37, 0.14);
      for (const side of [-1, 1]) {
        block(rotor, cream, side * (length * 0.38), 0.47, 0, 0.19, 0.31, 0.38, 0.10);
      }
      puff(group, violet, 0, 0.45, 0, 0.30, 0.51, 0.30);
      obstacles.push({ rotor, platform, halfLength: length * 0.5, speed: index === 9 ? 1.25 : -1.9 });
    }
    return platform;
  });

  const finish = platforms.at(-1);
  for (const side of [-1, 1]) {
    block(finish.group, cream, side * 1.62, 1.28, -0.95, 0.48, 2.56, 0.52, 0.18);
    for (let band = 0; band < 4; band++) {
      block(finish.group, coral, side * 1.62, 0.48 + band * 0.49, -0.95, 0.53, 0.18, 0.57, 0.08);
    }
  }
  block(finish.group, violet, 0, 2.5, -0.95, 3.7, 0.48, 0.55, 0.22);
  const finishLabel = label('META');
  finishLabel.position.set(0, 2.57, -0.62);
  finish.group.add(finishLabel);
  const trophy = makeCookie(0.67);
  trophy.position.set(0, 3.4, -0.95);
  finish.group.add(trophy);
  mesh(finish.group, new THREE.CylinderGeometry(1.1, 1.1, 0.03, 36), checkpointMaterial, 0, 0.015, -0.95);

  const cloudCount = 43;
  const clouds = new THREE.InstancedMesh(sphere, cloudMaterial, cloudCount * 3);
  root.add(clouds);
  instance.rotation.y = 0;
  for (let i = 0; i < cloudCount; i++) {
    const side = i % 2 ? -1 : 1;
    const x = side * (5.5 + random() * 29);
    const y = -2.0 - random() * 9.5 + (i % 7 === 0 ? 9.5 : 0);
    const z = 15 - random() * 140;
    const size = 1.15 + random() * 2.5;
    for (let lump = -1; lump <= 1; lump++) {
      instance.position.set(x + lump * size * 0.86, y + (lump === 0 ? size * 0.28 : 0), z);
      instance.scale.set(size, size * (lump === 0 ? 0.65 : 0.45), size * 0.84);
      instance.updateMatrix();
      clouds.setMatrixAt(i * 3 + lump + 1, instance.matrix);
    }
  }

  function advance(time) {
    for (const platform of platforms) {
      const { type, index } = platform;
      platform.previousY = platform.y;
      if (type === 'moving') {
        const x = platform.originX + Math.sin(time * (index === 5 ? 1.15 : 1.38) + index) * 1.72;
        platform.dx = x - platform.x;
        platform.x = x;
        platform.group.position.x = x;
      }
      if (type === 'lift') {
        platform.y = platform.originY + Math.sin(time * 1.65 + index) * 0.43;
        platform.group.position.y = platform.y;
      }
    }
    for (const obstacle of obstacles) {
      obstacle.rotor.rotation.y = time * obstacle.speed + obstacle.platform.index * 0.25;
    }
    for (const [index, item] of tokens.entries()) {
      item.token.rotation.y = time * 1.8 + index * 0.53;
      item.token.position.y = 0.94 + Math.sin(time * 3.1 + index) * 0.12;
    }
    trophy.rotation.y = time * 0.7;
  }

  function showPlayerProgress(player) {
    for (const [index, item] of tokens.entries()) item.token.visible = !player?.cookies.has(index);
    for (const checkpoint of checkpoints.slice(1)) {
      checkpoint.pad.material.color.setHex(checkpoint.checkpoint <= (player?.progress ?? 0) ? 0x79dfb6 : 0xffd96f);
    }
  }

  return { root, platforms, checkpoints, tokens, obstacles, finish, advance, showPlayerProgress };
}