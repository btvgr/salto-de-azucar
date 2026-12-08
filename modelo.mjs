import * as THREE from 'three';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { ellipsoid, blend, smoothGeometry } from './geometria.mjs';

export function createCooky() {
  const model = new THREE.Group();
  model.name = 'Cooky';

  const pink = new THREE.MeshStandardMaterial({ name: 'Rosa', color: 0xed8ab9, roughness: 0.59 });
  const ivory = new THREE.MeshStandardMaterial({ name: 'Crema', color: 0xf5dfad, roughness: 0.72 });
  const ink = new THREE.MeshStandardMaterial({ name: 'Negro del rostro', color: 0x100b10, roughness: 0.62 });
  const sphere = new THREE.SphereGeometry(1, 36, 24);

  function mesh(name, geometry, material) {
    const result = new THREE.Mesh(geometry, material);
    result.name = name;
    model.add(result);
    return result;
  }

  function oval(name, material, x, y, z, sx, sy, sz, tilt = 0) {
    const result = mesh(name, sphere, material);
    result.position.set(x, y, z);
    result.scale.set(sx, sy, sz);
    result.rotation.z = tilt;
    return result;
  }

  function profile(points) {
    return new THREE.SplineCurve(points.map(p => new THREE.Vector2(...p))).getPoints(60);
  }

  function profileRadius(points, y) {
    const upper = points.findIndex(point => point.y >= y);
    const a = points[upper - 1];
    const b = points[upper];
    return THREE.MathUtils.lerp(a.x, b.x, (y - a.y) / (b.y - a.y));
  }

  const tessellate = new TessellateModifier(0.029, 7);
  function projectShape(outline, scaleX, scaleY, project) {
    const flat = new THREE.ShapeGeometry(outline, 16);
    flat.scale(scaleX, scaleY, 1);
    const geometry = tessellate.modify(flat);
    flat.dispose();
    const positions = geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      positions.setXYZ(i, ...project(positions.getX(i), positions.getY(i)));
    }
    geometry.deleteAttribute('uv');
    geometry.computeVertexNormals();
    return geometry;
  }

  const referenceUnit = 0.0093;
  const referenceHeight = pixelY => 0.015 + (472 - pixelY) * referenceUnit;
  const headProfile = profile([
    [0, 333], [30, 331], [57, 325], [82, 315], [97, 302], [108, 285], [116, 264],
    [120, 245], [118, 225], [113, 207], [104, 188], [91, 172], [73, 158],
    [51, 149], [26, 144], [0, 143]
  ].map(([radius, y]) => [radius * referenceUnit, referenceHeight(y)]));
  function headDepth(y) {
    return 0.91 + 0.025 * THREE.MathUtils.smoothstep(y, 1.4, 2.85);
  }
  function headCenter(y) {
    return -0.065 - 0.045 * Math.exp(-((y - 2.46) ** 2) / 0.38);
  }
  const head = mesh('Cabeza', new THREE.LatheGeometry(headProfile, 64), pink);
  const headPositions = head.geometry.getAttribute('position');
  const headNormals = head.geometry.getAttribute('normal');
  const normal = new THREE.Vector3();
  const slopeStep = 0.001;
  for (let i = 0; i < headPositions.count; i++) {
    const y = headPositions.getY(i);
    const z = headPositions.getZ(i);
    const depth = headDepth(y);
    const slope = (
      z * (headDepth(y + slopeStep) - headDepth(y - slopeStep)) +
      headCenter(y + slopeStep) - headCenter(y - slopeStep)
    ) / (2 * slopeStep);
    const nz = headNormals.getZ(i) / depth;
    normal.set(headNormals.getX(i), headNormals.getY(i) - slope * nz, nz).normalize();
    headNormals.setXYZ(i, normal.x, normal.y, normal.z);
    headPositions.setZ(i, z * depth + headCenter(y));
  }

  function bodyField(x, y, z) {
    const torso = ellipsoid(x, y - 0.92, z + 0.075, 0.61, 0.68, 0.49);
    const legX = Math.abs(x) - 0.30;
    const leg = ellipsoid(legX, y - 0.43, z + 0.065, 0.258, 0.39, 0.29);
    const footHeight = (y - 0.155) / 0.175;
    const foot = (Math.hypot(legX / 0.284, Math.abs(footHeight) ** 1.7, (z - 0.023) / 0.35) - 1) * 0.175;
    const distance = blend(torso, blend(leg, foot, 0.13), 0.16);
    return Math.max(distance, 0.015 - y);
  }
  mesh('Cuerpo y patas', smoothGeometry(bodyField, [0, 0.76, -0.07], [0.80, 0.88, 0.66], pink, 64), pink);

  const armProfile = profile([
    [0, -0.397], [0.136, -0.363], [0.194, -0.265], [0.201, -0.155],
    [0.177, 0.045], [0.136, 0.235], [0, 0.365]
  ]);
  const armGeometry = new THREE.LatheGeometry(armProfile, 40);
  armGeometry.normalizeNormals();
  const cuffRings = armProfile.findIndex(point => point.y > -0.15) - 1;
  const armIndices = armGeometry.index.array;
  const cuff = [];
  const sleeve = [];
  for (let i = 0; i < armIndices.length; i += 6) {
    const ring = (i / 6) % (armProfile.length - 1);
    const part = ring < cuffRings ? cuff : sleeve;
    part.push(...armIndices.subarray(i, i + 6));
  }
  armGeometry.setIndex([...cuff, ...sleeve]);
  armGeometry.addGroup(0, cuff.length, 0);
  armGeometry.addGroup(cuff.length, sleeve.length, 1);
  for (const side of [-1, 1]) {
    const label = side === -1 ? 'izquierda' : 'derecha';
    const arm = mesh('Brazo ' + label, armGeometry, [ivory, pink]);
    arm.position.set(side * 0.65, 1.02, -0.015);
    arm.rotation.z = side * 0.46;
  }

  const earProfile = profile([
    [0, -0.70], [0.24, -0.605], [0.35, -0.53], [0.39, -0.39],
    [0.42, -0.20], [0.442, 0.10], [0.426, 0.25], [0.382, 0.39],
    [0.298, 0.52], [0.184, 0.61], [0.078, 0.647], [0, 0.653]
  ]);
  const ear = mesh('Oreja larga', new THREE.LatheGeometry(earProfile, 56), pink);
  ear.geometry.normalizeNormals();
  ear.position.set(-0.34, 3.52, -0.021);
  ear.scale.z = 0.6;
  ear.rotation.set(-0.07, 0, 0.017);

  const lining = new THREE.Shape();
  lining.moveTo(-0.095, -0.449);
  lining.bezierCurveTo(-0.119, -0.309, -0.181, -0.135, -0.173, 0.092);
  lining.bezierCurveTo(-0.171, 0.266, -0.135, 0.381, 0.009, 0.381);
  lining.bezierCurveTo(0.14, 0.381, 0.17, 0.251, 0.161, 0.075);
  lining.bezierCurveTo(0.155, -0.102, 0.184, -0.251, 0.166, -0.403);
  lining.bezierCurveTo(0.084, -0.411, -0.018, -0.431, -0.095, -0.449);
  const liningGeometry = projectShape(lining, 1, 1, (x, y) => {
    const radius = profileRadius(earProfile, y);
    return [x, y, Math.sqrt(radius * radius - x * x) + 0.009];
  });
  const innerEar = new THREE.Mesh(liningGeometry, ivory);
  innerEar.name = 'Interior de la oreja';
  ear.add(innerEar);

  function foldedEarField(x, y, z) {
    const stemY = y - 3.27;
    const stem = ellipsoid(x - 0.455 - 0.15 * stemY, stemY, z + 0.06, 0.325, 0.465, 0.243);
    const tipY = y - 3.365;
    const tipZ = z - 0.225;
    // The rounded tip turns forward and down, away from the upright base.
    const tip = ellipsoid(
      x - 0.61 + 0.31 * tipY,
      0.866 * tipY - 0.5 * tipZ,
      0.866 * tipZ + 0.5 * tipY,
      0.345, 0.426, 0.263
    );
    return blend(stem, tip, 0.125);
  }
  mesh('Oreja doblada', smoothGeometry(foldedEarField, [0.52, 3.29, 0.09], [0.53, 0.61, 0.52], pink, 64), pink);

  function backSurface(x, y) {
    let exterior = -0.75;
    let interior = -0.10;
    for (let i = 0; i < 14; i++) {
      const z = (exterior + interior) / 2;
      if (bodyField(x, y, z) > 0) exterior = z;
      else interior = z;
    }
    return exterior;
  }

  const heart = new THREE.Shape();
  heart.moveTo(0, 0.08);
  heart.bezierCurveTo(-0.17, 0.245, -0.36, 0.095, -0.22, -0.075);
  heart.bezierCurveTo(-0.15, -0.154, -0.047, -0.19, 0, -0.21);
  heart.bezierCurveTo(0.047, -0.19, 0.15, -0.154, 0.22, -0.075);
  heart.bezierCurveTo(0.36, 0.095, 0.17, 0.245, 0, 0.08);
  const outline = heart.getPoints(12).slice(0, -1);
  const heartY = 0.72;
  const heartPositions = [0, heartY, backSurface(0, heartY) - 0.014];
  const heartIndices = [];
  const rings = 7;
  for (let ring = 1; ring <= rings; ring++) {
    const scale = ring / rings;
    for (const point of outline) {
      const x = scale * point.x;
      const y = heartY + scale * point.y;
      heartPositions.push(x, y, backSurface(x, y) - 0.014);
    }
    for (let i = 0; i < outline.length; i++) {
      const start = 1 + (ring - 1) * outline.length;
      const current = start + i;
      const next = start + (i + 1) % outline.length;
      if (ring === 1) heartIndices.push(0, next, current);
      else {
        const inner = current - outline.length;
        const innerNext = next - outline.length;
        heartIndices.push(inner, next, current, inner, innerNext, next);
      }
    }
  }
  const heartGeometry = new THREE.BufferGeometry();
  heartGeometry.setAttribute('position', new THREE.Float32BufferAttribute(heartPositions, 3));
  heartGeometry.setIndex(heartIndices);
  heartGeometry.computeVertexNormals();
  mesh('Corazón trasero', heartGeometry, ivory);
  oval('Colita', pink, 0, 0.677, backSurface(0, 0.677) - 0.033, 0.147, 0.132, 0.124);

  function faceDepth(x, y) {
    const r = profileRadius(headProfile, y);
    return headCenter(y) + headDepth(y) * Math.sqrt(r * r - x * x);
  }

  // The outlines use the enlarged reference crop at (180, 166), at four times its original size.
  const faceScale = referenceUnit / 4;
  function addFaceDetail(name, outline, relief = () => 0) {
    const geometry = projectShape(outline, faceScale, faceScale, (cropX, cropY) => {
      const x = cropX - 332 * faceScale;
      const y = cropY + referenceHeight(166);
      return [x, y, faceDepth(x, y) + 0.005 + relief(x, y)];
    });
    mesh(name, geometry, ink);
  }

  const leftEye = new THREE.Shape();
  leftEye.absellipse(235, -291, 32.5, 32.5, 0, 2 * Math.PI);
  addFaceDetail('Ojo izquierdo', leftEye);
  const rightEye = new THREE.Shape();
  rightEye.absellipse(418, -306, 33, 33, 0, 2 * Math.PI);
  addFaceDetail('Ojo derecho', rightEye);

  const leftBrow = new THREE.Shape();
  leftBrow.moveTo(131, -137);
  leftBrow.lineTo(158, -107);
  leftBrow.quadraticCurveTo(167, -98, 175, -108);
  leftBrow.lineTo(269, -220);
  leftBrow.quadraticCurveTo(279, -239, 261, -233);
  leftBrow.lineTo(136, -155);
  leftBrow.quadraticCurveTo(123, -148, 131, -137);
  addFaceDetail('Ceja inclinada', leftBrow);

  const rightBrow = new THREE.Shape();
  rightBrow.moveTo(397, -212);
  rightBrow.lineTo(446, -216);
  rightBrow.bezierCurveTo(462, -217, 463, -241, 447, -241);
  rightBrow.lineTo(396, -237);
  rightBrow.bezierCurveTo(381, -236, 381, -211, 397, -212);
  addFaceDetail('Ceja derecha', rightBrow);

  const muzzle = new THREE.Shape();
  muzzle.moveTo(302, -389);
  muzzle.bezierCurveTo(289, -385, 277, -370, 279, -354);
  muzzle.bezierCurveTo(280, -336, 301, -326, 322, -327);
  muzzle.bezierCurveTo(344, -327, 364, -337, 364, -354);
  muzzle.bezierCurveTo(365, -370, 350, -385, 333, -389);
  muzzle.bezierCurveTo(331, -408, 329, -426, 343, -438);
  muzzle.bezierCurveTo(355, -448, 370, -440, 382, -426);
  muzzle.bezierCurveTo(393, -414, 411, -426, 404, -443);
  muzzle.bezierCurveTo(388, -469, 342, -480, 314, -445);
  muzzle.bezierCurveTo(276, -481, 239, -453, 228, -433);
  muzzle.bezierCurveTo(217, -415, 239, -399, 250, -419);
  muzzle.bezierCurveTo(261, -437, 277, -443, 293, -430);
  muzzle.bezierCurveTo(303, -421, 304, -403, 302, -389);
  addFaceDetail('Nariz y boca', muzzle, (x, y) => {
    const noseX = (322 - 332) * faceScale;
    const noseY = referenceHeight(166) - 354 * faceScale;
    const radius = Math.hypot((x - noseX) / 0.103, (y - noseY) / 0.076);
    return 0.024 * Math.max(1 - radius * radius, 0) ** 2;
  });

  const bounds = new THREE.Box3().setFromObject(model, true);
  model.position.y -= bounds.min.y;
  return model;
}
