import * as THREE from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export function ellipsoid(x, y, z, rx, ry, rz) {
  return (Math.hypot(x / rx, y / ry, z / rz) - 1) * Math.min(rx, ry, rz);
}

export function blend(a, b, radius) {
  const overlap = Math.max(radius - Math.abs(a - b), 0) / radius;
  return Math.min(a, b) - overlap * overlap * radius * 0.25;
}

export function smoothGeometry(field, center, extent, material, resolution) {
  const surface = new MarchingCubes(resolution, material, false, false, resolution ** 2 * 12);
  surface.isolation = 0;
  let index = 0;
  for (let z = 0; z < resolution; z++) {
    for (let y = 0; y < resolution; y++) {
      for (let x = 0; x < resolution; x++) {
        surface.field[index++] = -field(
          center[0] + extent[0] * (2 * x / resolution - 1),
          center[1] + extent[1] * (2 * y / resolution - 1),
          center[2] + extent[2] * (2 * z / resolution - 1)
        );
      }
    }
  }
  surface.update();
  const geometry = new THREE.BufferGeometry();
  for (const name of ['position', 'normal']) {
    const data = surface.geometry.getAttribute(name).array.slice(0, surface.count * 3);
    geometry.setAttribute(name, new THREE.BufferAttribute(data, 3));
  }
  geometry.scale(...extent);
  geometry.translate(...center);
  geometry.normalizeNormals();
  surface.geometry.dispose();
  return mergeVertices(geometry);
}

