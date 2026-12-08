import * as THREE from 'three';
import { blend, ellipsoid, smoothGeometry } from './geometria.mjs';

const referenceUnit = 0.0166;
const frontX = pixel => (pixel - 240) * referenceUnit;
const height = pixel => (386 - pixel) * referenceUnit;

function heartGeometry() {
  const outline = new THREE.Path();
  outline.moveTo(239, 185);
  outline.bezierCurveTo(222, 165, 203, 155, 184, 160);
  outline.bezierCurveTo(156, 164, 138, 188, 140, 216);
  outline.bezierCurveTo(142, 257, 179, 286, 204, 301);
  outline.bezierCurveTo(216, 308, 231, 318, 240, 317);
  outline.bezierCurveTo(249, 317, 260, 310, 273, 304);
  outline.bezierCurveTo(316, 282, 346, 238, 348, 200);
  outline.bezierCurveTo(350, 168, 328, 137, 300, 136);
  outline.bezierCurveTo(273, 134, 253, 153, 242, 181);
  outline.quadraticCurveTo(240, 186, 239, 185);

  const centerY = height(231);
  const centerZ = -0.04;
  const contour = outline.getPoints(24).map(point => new THREE.Vector2(frontX(point.x), height(point.y) - centerY));
  const slices = 144;
  const rings = 64;
  const directions = [];
  for (let i = 0; i < slices; i++) {
    const angle = 2 * Math.PI * i / slices;
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    let radius = 0;
    for (let j = 1; j < contour.length; j++) {
      const start = contour[j - 1];
      const edgeX = contour[j].x - start.x;
      const edgeY = contour[j].y - start.y;
      const cross = x * edgeY - y * edgeX;
      if (Math.abs(cross) < 1e-10) continue;
      const alongEdge = (start.x * y - start.y * x) / cross;
      if (alongEdge < 0 || alongEdge > 1) continue;
      radius = Math.max(radius, (start.x * edgeY - start.y * edgeX) / cross);
    }
    const inner = 1 / Math.hypot(x / 1.65, y / 1.30);
    directions.push({ x, y, radius, inner });
  }

  const positions = [0, centerY, centerZ + 0.82];
  const indices = [];
  for (let ring = 1; ring < rings; ring++) {
    const latitude = Math.PI * ring / rings;
    const spread = Math.sin(latitude);
    const depth = Math.cos(latitude);
    for (const { x, y, radius, inner } of directions) {
      // Blend the front and back into a smooth heart-shaped edge.
      const distance = spread * THREE.MathUtils.lerp(inner, radius, spread);
      positions.push(
        x * distance,
        centerY + y * distance,
        centerZ + 0.025 * y * spread + depth * (0.82 + 0.10 * spread * Math.max(y, 0))
      );
    }
    for (let i = 0; i < slices; i++) {
      const current = 1 + (ring - 1) * slices + i;
      const next = 1 + (ring - 1) * slices + (i + 1) % slices;
      if (ring === 1) indices.push(0, current, next);
      else indices.push(current - slices, current, next, current - slices, next, next - slices);
    }
  }
  const pole = positions.length / 3;
  positions.push(0, centerY, centerZ - 0.82);
  for (let i = 0; i < slices; i++) {
    const start = 1 + (rings - 2) * slices;
    indices.push(start + i, pole, start + (i + 1) % slices);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function surfaceMarks(surface) {
  const target = new THREE.Mesh(surface.geometry, surface.material);
  const ray = new THREE.Raycaster();
  return function mark(name, material, x, y, radiusX, radiusY, { side = 1, roundness = 1, rise = () => 0 } = {}) {
    const positions = [];
    const indices = [];
    const rings = 7;
    const slices = 40;
    function place(px, py) {
      ray.ray.origin.set(px, py, 3 * side);
      ray.ray.direction.set(0, 0, -side);
      const hit = ray.intersectObject(target, false)[0];
      if (!hit) throw new Error(`Detalle fuera de la superficie de Tata: ${name} (${px}, ${py})`);
      positions.push(px, py, hit.point.z + side * (0.004 + rise(px, py)));
    }
    place(x, y);
    for (let ring = 1; ring <= rings; ring++) {
      for (let i = 0; i < slices; i++) {
        const angle = 2 * Math.PI * i / slices * side;
        const dx = Math.cos(angle);
        const dy = Math.sin(angle);
        place(
          x + Math.sign(dx) * Math.abs(dx) ** roundness * radiusX * ring / rings,
          y + Math.sign(dy) * Math.abs(dy) ** roundness * radiusY * ring / rings
        );
      }
      for (let i = 0; i < slices; i++) {
        const start = 1 + (ring - 1) * slices;
        const current = start + i;
        const next = start + (i + 1) % slices;
        if (ring === 1) indices.push(0, current, next);
        else indices.push(current - slices, current, next, current - slices, next, next - slices);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const result = new THREE.Mesh(geometry, material);
    result.name = name;
    surface.add(result);
  };
}

export function createTata() {
  const model = new THREE.Group();
  model.name = 'Tata';
  const red = new THREE.MeshStandardMaterial({ name: 'Rojo coral', color: 0xee3139, roughness: 0.52 });
  const blue = new THREE.MeshStandardMaterial({ name: 'Azul del traje', color: 0x2966bf, roughness: 0.63 });
  const yellow = new THREE.MeshStandardMaterial({ name: 'Amarillo', color: 0xf9d22d, roughness: 0.59 });
  const ink = new THREE.MeshStandardMaterial({ name: 'Negro del rostro', color: 0x24151b, roughness: 0.69 });

  const head = new THREE.Mesh(heartGeometry(), red);
  head.name = 'Cabeza de corazón';
  model.add(head);
  const face = surfaceMarks(head);
  for (const [side, pixel] of [['izquierdo', 224], ['derecho', 254]]) {
    face('Ojo ' + side, ink, frontX(pixel), height(260.4), 0.096, 0.090);
    face('Ceja del lado ' + side, ink, frontX(pixel), height(250.1), 0.126, 0.035, { roundness: 0.62 });
  }
  const mouthY = height(280.7);
  const lips = (x, y) => 0.047 * Math.max(0, 1 - (x / 0.346) ** 2 - ((y - mouthY) / 0.229) ** 2);
  face('Contorno amarillo de la boca', yellow, 0, mouthY, 0.346, 0.229, { rise: lips });
  face('Boca', ink, frontX(238), height(282.7), 0.143, 0.035, {
    roundness: 0.63, rise: (x, y) => lips(x, y) + 0.005
  });

  function bodyField(x, y, z) {
    const torso = ellipsoid(x, y - 0.87, z + 0.04, 0.492, 0.675, 0.355);
    const legX = Math.abs(x) - 0.236;
    const leg = ellipsoid(legX, y - 0.34, z + 0.025, 0.235, 0.36, 0.252);
    const foot = ellipsoid(legX, y - 0.155, z - 0.015, 0.233, 0.171, 0.288);
    return Math.max(0.014 - y, blend(torso, blend(leg, foot, 0.13), 0.13));
  }
  const body = new THREE.Mesh(smoothGeometry(bodyField, [0, 0.76, -0.025], [0.65, 0.88, 0.48], blue, 54), blue);
  body.name = 'Traje y piernas';
  model.add(body);
  const dot = surfaceMarks(body);
  const frontDots = [[-0.24, 1.24], [0.275, 0.97], [-0.184, 0.679], [-0.29, 0.174], [0.257, 0.34]];
  const rearDots = [[-0.236, 1.25], [0.28, 0.98], [-0.17, 0.705], [0.235, 0.332], [-0.245, 0.224]];
  for (const [side, dots] of [[1, frontDots], [-1, rearDots]]) {
    for (const [index, [x, y]] of dots.entries()) {
      const size = index === 0 ? 0.076 : 0.092;
      dot(`Lunar ${side === 1 ? 'delantero' : 'trasero'} ${index + 1}`, yellow, x, y, size, size, { side });
    }
  }

  for (const side of [-1, 1]) {
    const label = side === -1 ? 'izquierdo' : 'derecho';
    const pivot = new THREE.Group();
    pivot.name = 'Brazo ' + label;
    pivot.position.set(side * 0.42, 1.30, -0.025);
    const profile = new THREE.SplineCurve([
      [0, -0.425], [0.095, -0.405], [0.153, -0.347], [0.158, -0.223],
      [0.145, -0.085], [0.10, 0.15], [0, 0.228]
    ].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(40);
    const geometry = new THREE.LatheGeometry(profile, 40);
    geometry.rotateZ(side * 0.39);
    geometry.scale(1, 1, 0.91);
    geometry.translate(side * 0.113, -0.32, 0);
    geometry.normalizeNormals();
    const arm = new THREE.Mesh(geometry, blue);
    arm.name = 'Manga del lado ' + label;
    pivot.add(arm);
    model.add(pivot);
    const armDot = surfaceMarks(arm);
    armDot('Lunar frontal de la manga', yellow, side * 0.218, side < 0 ? -0.419 : -0.54, 0.075, 0.095);
    armDot('Lunar trasero de la manga', yellow, side * 0.22, side < 0 ? -0.48 : -0.41, 0.075, 0.092, { side: -1 });
  }

  const bounds = new THREE.Box3().setFromObject(model, true);
  model.position.y -= bounds.min.y;
  return model;
}
