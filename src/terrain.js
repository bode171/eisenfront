// Gelände: Höhen, Farben, Bäume, Felsen, Seen und Erzfelder.
import * as THREE from 'three';
import { MAP } from './config.js';
import { fogPatch } from './fog.js';

// --- kleiner Zufallsgenerator mit festem Startwert, damit die Karte immer gleich ist
export function rng(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(x, z) {
  let h = x * 374761393 + z * 668265263;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function smooth(t) { return t * t * (3 - 2 * t); }
function noise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = smooth(x - xi), zf = smooth(z - zi);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return (a + (b - a) * xf) + ((c + (d - c) * xf) - (a + (b - a) * xf)) * zf;
}
function fbm(x, z) {
  let v = 0, amp = 0.5, f = 1;
  for (let i = 0; i < 5; i++) { v += amp * (noise(x * f, z * f) * 2 - 1); f *= 2.03; amp *= 0.5; }
  return v;
}
function smoothstep(e0, e1, x) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

// Kartenaufbau (punktsymmetrisch, damit beide Seiten fair sind)
// Positionen sind für eine 192er-Karte angegeben und werden auf die echte Größe gestreckt
const S = MAP.size / 192;
const sc = p => ({ ...p, x: p.x * S, z: p.z * S });
export const BASES = [{ x: -62, z: 62 }, { x: 62, z: -62 }].map(sc);
const fieldsHalf = [
  { x: -34, z: 76 }, { x: -76, z: 34 }, { x: -62, z: -12 }, { x: -16, z: 12 },
  { x: -40, z: -70 }, { x: 20, z: 70 },
].map(sc);
export const ORE_FIELDS = [...fieldsHalf, ...fieldsHalf.map(f => ({ x: -f.x, z: -f.z }))];
const lakesHalf = [{ x: -28, z: -42, r: 18 }, { x: -78, z: -60, r: 12 }, { x: 6, z: -84, r: 11 }].map(sc);
const LAKES = [...lakesHalf, ...lakesHalf.map(l => ({ x: -l.x, z: -l.z, r: l.r }))];

const FLAT = [
  ...BASES.map(b => ({ x: b.x, z: b.z, r: 32, h: 1.2 })),
  ...ORE_FIELDS.map(f => ({ x: f.x, z: f.z, r: 11, h: null })),
];

function rawHeight(x, z) {
  let h = fbm(x * 0.022 + 11.3, z * 0.022 - 4.1) * 8;
  h += Math.max(0, fbm(x * 0.05 + 3, z * 0.05 + 7)) * 5; // einzelne Hügel
  return h;
}

export function heightAt(x, z) {
  let h = (rawHeight(x, z) + rawHeight(-x, -z)) * 0.5;
  for (const f of FLAT) {
    const d = Math.hypot(x - f.x, z - f.z);
    if (d < f.r) {
      const target = f.h === null ? Math.max(0.4, Math.min(h, 2.5)) : f.h;
      h += (target - h) * smoothstep(f.r, f.r * 0.55, d);
    }
  }
  for (const l of LAKES) {
    const d = Math.hypot(x - l.x, z - l.z);
    if (d < l.r * 1.4) h -= 5.5 * smoothstep(l.r * 1.4, l.r * 0.4, d);
  }
  const edge = Math.max(Math.abs(x), Math.abs(z));
  const e0 = MAP.half - 18;
  if (edge > e0) { const t = (edge - e0) / 18; h += t * t * 26 + fbm(x * 0.1, z * 0.1) * 3 * t; }
  return h;
}

export function normalAt(x, z, out = new THREE.Vector3()) {
  const e = 0.8;
  out.set(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e));
  return out.normalize();
}

function makeGrainTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const img = g.createImageData(256, 256);
  const r = rng(7);
  for (let i = 0; i < 256 * 256; i++) {
    const v = 200 + r() * 55;
    img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  // ein paar dunkle Flecken für Erdboden-Struktur
  for (let i = 0; i < 400; i++) {
    g.fillStyle = `rgba(60,50,30,${0.04 + r() * 0.06})`;
    g.beginPath(); g.arc(r() * 256, r() * 256, 1 + r() * 6, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(40 * S, 40 * S);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class Terrain {
  constructor(scene) {
    this.scene = scene;
    this.obstacles = []; // {x, z, r} für die Wegfindung
    this.buildMesh();
    this.buildWater();
    this.buildVegetation();
    this.buildOre();
  }

  buildMesh() {
    const seg = MAP.size;
    const geo = new THREE.PlaneGeometry(MAP.size, MAP.size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const col = new THREE.Color();
    const n = new THREE.Vector3();
    const grassA = new THREE.Color(0x56703a), grassB = new THREE.Color(0x7a8048);
    const dirt = new THREE.Color(0x8a7656), rock = new THREE.Color(0x77736b), sand = new THREE.Color(0xb3a27a);
    const ore = new THREE.Color(0x8c5a32), snow = new THREE.Color(0xbfc2c0);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = heightAt(x, z);
      pos.setY(i, h);
      normalAt(x, z, n);
      col.copy(grassA).lerp(grassB, noise(x * 0.07, z * 0.07));
      for (const b of BASES) {
        const d = Math.hypot(x - b.x, z - b.z);
        col.lerp(dirt, smoothstep(30, 14, d) * 0.55);
      }
      for (const f of ORE_FIELDS) {
        const d = Math.hypot(x - f.x, z - f.z);
        col.lerp(ore, smoothstep(10, 3, d) * 0.6);
      }
      for (const l of LAKES) {
        const d = Math.hypot(x - l.x, z - l.z);
        if (d < l.r * 1.7) col.lerp(sand, smoothstep(l.r * 1.7, l.r * 1.1, d) * smoothstep(MAP.waterLevel + 1.6, MAP.waterLevel + 0.2, h));
      }
      const steep = 1 - n.y;
      col.lerp(rock, smoothstep(0.12, 0.3, steep));
      if (h > 22) col.lerp(snow, smoothstep(22, 34, h) * 0.7);
      col.multiplyScalar(0.92 + noise(x * 0.4, z * 0.4) * 0.16);
      colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, map: makeGrainTexture() });
    fogPatch(mat);
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.receiveShadow = true;
    this.scene.add(this.mesh);

    // Umland außerhalb der Karte, damit am Rand keine Leere sichtbar ist
    const big = MAP.size * 3, inner = MAP.half - 1;
    const shape = new THREE.Shape([new THREE.Vector2(-big, -big), new THREE.Vector2(big, -big), new THREE.Vector2(big, big), new THREE.Vector2(-big, big)]);
    shape.holes.push(new THREE.Path([new THREE.Vector2(-inner, -inner), new THREE.Vector2(-inner, inner), new THREE.Vector2(inner, inner), new THREE.Vector2(inner, -inner)]));
    const outer = new THREE.Mesh(
      new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2),
      fogPatch(new THREE.MeshStandardMaterial({ color: 0x5f6352, roughness: 1 }))
    );
    outer.position.y = 10;
    this.scene.add(outer);
    // Ring aus Bergen, der das Umland verdeckt
    const ring = new THREE.Mesh(
      new THREE.CylinderGeometry(MAP.size * 0.75, MAP.size * 0.95, 30, 48, 1, true),
      fogPatch(new THREE.MeshStandardMaterial({ color: 0x5c5f55, roughness: 1, side: THREE.BackSide }))
    );
    ring.position.y = 10;
    this.scene.add(ring);
  }

  buildWater() {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x2b5f74, roughness: 0.12, metalness: 0.2, transparent: true, opacity: 0.82,
    });
    fogPatch(mat);
    this.waterMat = mat;
    for (const l of LAKES) {
      const w = new THREE.Mesh(new THREE.CircleGeometry(l.r * 1.45, 40).rotateX(-Math.PI / 2), mat);
      w.position.set(l.x, MAP.waterLevel, l.z);
      w.receiveShadow = true;
      this.scene.add(w);
    }
  }

  isFreeArea(x, z, r) {
    for (const b of BASES) if (Math.hypot(x - b.x, z - b.z) < 30 + r) return false;
    for (const f of ORE_FIELDS) if (Math.hypot(x - f.x, z - f.z) < 12 + r) return false;
    if (Math.max(Math.abs(x), Math.abs(z)) > MAP.half - 12) return false;
    if (heightAt(x, z) < MAP.waterLevel + 0.4) return false;
    return true;
  }

  buildVegetation() {
    const r = rng(1234);
    const trees = [];
    const rocks = [];
    // Waldstücke in einer Kartenhälfte, dann gespiegelt
    for (let i = 0; i < Math.round(13 * S * S); i++) {
      const cx = (r() * 2 - 1) * (MAP.half - 16), cz = (r() * 2 - 1) * (MAP.half - 16);
      if (cx + cz > 4) continue; // nur eine Hälfte (Diagonale), Rest gespiegelt
      const count = 6 + Math.floor(r() * 12);
      for (let j = 0; j < count; j++) {
        const a = r() * Math.PI * 2, d = r() * 9;
        const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        if (!this.isFreeArea(x, z, 1)) continue;
        const s = 0.8 + r() * 0.7;
        trees.push({ x, z, s, rot: r() * 6.28 }, { x: -x, z: -z, s, rot: r() * 6.28 });
      }
    }
    for (let i = 0; i < Math.round(40 * S * S); i++) {
      const x = (r() * 2 - 1) * (MAP.half - 14), z = (r() * 2 - 1) * (MAP.half - 14);
      if (x + z > 0 || !this.isFreeArea(x, z, 2)) continue;
      const s = 0.8 + r() * 1.8;
      rocks.push({ x, z, s, rot: r() * 6.28 }, { x: -x, z: -z, s, rot: r() * 6.28 });
    }
    this.trees = trees;

    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 2.2, 6).translate(0, 1.1, 0);
    const crownGeo = new THREE.ConeGeometry(1.5, 4.2, 7).translate(0, 3.9, 0);
    const crown2Geo = new THREE.ConeGeometry(1.1, 3, 7).translate(0, 5.6, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 1 });
    const crownMat = new THREE.MeshStandardMaterial({ color: 0x2f4d26, roughness: 0.9, flatShading: true });
    [trunkMat, crownMat].forEach(fogPatch);
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, trees.length);
    const crowns2 = new THREE.InstancedMesh(crown2Geo, crownMat, trees.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    const tint = new THREE.Color();
    trees.forEach((t, i) => {
      p.set(t.x, heightAt(t.x, t.z) - 0.2, t.z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.rot);
      sc.set(t.s, t.s * (0.9 + (i % 5) * 0.06), t.s);
      m.compose(p, q, sc);
      trunks.setMatrixAt(i, m); crowns.setMatrixAt(i, m); crowns2.setMatrixAt(i, m);
      tint.setHSL(0.27 + (i % 7) * 0.012, 0.35, 0.22 + (i % 3) * 0.03);
      crowns.setColorAt(i, tint); crowns2.setColorAt(i, tint);
      this.obstacles.push({ x: t.x, z: t.z, r: 1.1 });
    });
    for (const im of [trunks, crowns, crowns2]) { im.castShadow = true; im.receiveShadow = true; this.scene.add(im); }

    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x7d786f, roughness: 0.95, flatShading: true });
    fogPatch(rockMat);
    const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
    rocks.forEach((k, i) => {
      p.set(k.x, heightAt(k.x, k.z) + k.s * 0.2, k.z);
      q.setFromEuler(new THREE.Euler(k.rot, k.rot * 1.7, k.rot * 0.4));
      sc.set(k.s * 1.3, k.s * 0.8, k.s);
      m.compose(p, q, sc);
      rockMesh.setMatrixAt(i, m);
      this.obstacles.push({ x: k.x, z: k.z, r: k.s * 1.1 });
    });
    rockMesh.castShadow = true; rockMesh.receiveShadow = true;
    this.scene.add(rockMesh);
  }

  buildOre() {
    const r = rng(99);
    this.oreNodes = [];
    for (const f of ORE_FIELDS) {
      const half = [];
      for (let i = 0; i < 11; i++) {
        const a = r() * Math.PI * 2, d = 1.5 + r() * 6.5;
        half.push({ x: f.x + Math.cos(a) * d, z: f.z + Math.sin(a) * d });
      }
      for (const h of half) this.oreNodes.push({ x: h.x, z: h.z, amount: 700, max: 700, field: f });
    }
    const geo = new THREE.OctahedronGeometry(0.9, 0).scale(1, 1.6, 1).translate(0, 0.7, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0xd39a3a, roughness: 0.35, metalness: 0.6, emissive: 0x3a2000, flatShading: true });
    fogPatch(mat);
    this.oreMesh = new THREE.InstancedMesh(geo, mat, this.oreNodes.length * 3);
    this.oreMesh.castShadow = true;
    this.scene.add(this.oreMesh);
    this.oreNodes.forEach((o, i) => { o.index = i; o.seed = r() * 6.28; });
    this.updateOre();
  }

  updateOre() {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    const e = new THREE.Euler();
    this.oreNodes.forEach((o, i) => {
      const k = Math.max(0, o.amount / o.max);
      for (let j = 0; j < 3; j++) {
        const a = o.seed + j * 2.1;
        const s = (0.35 + 0.65 * k) * (1 - j * 0.22) * (k > 0 ? 1 : 0.0001);
        p.set(o.x + Math.cos(a) * 0.7 * j, heightAt(o.x, o.z) - 0.2, o.z + Math.sin(a) * 0.7 * j);
        e.set(Math.sin(a) * 0.3, a, Math.cos(a) * 0.3);
        q.setFromEuler(e);
        sc.set(s, s, s);
        m.compose(p, q, sc);
        this.oreMesh.setMatrixAt(i * 3 + j, m);
      }
    });
    this.oreMesh.instanceMatrix.needsUpdate = true;
  }

  // Strahl (z. B. Mausklick) mit dem Boden schneiden: schrittweise am Strahl entlang
  raycast(ray) {
    const o = ray.origin, d = ray.direction;
    let t = 0, prevT = 0;
    const step = 1.0;
    for (let i = 0; i < 2000; i++) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (y <= heightAt(x, z)) {
        let a = prevT, b = t;
        for (let k = 0; k < 12; k++) {
          const mid = (a + b) / 2;
          const mx = o.x + d.x * mid, my = o.y + d.y * mid, mz = o.z + d.z * mid;
          if (my <= heightAt(mx, mz)) b = mid; else a = mid;
        }
        return new THREE.Vector3(o.x + d.x * b, o.y + d.y * b, o.z + d.z * b);
      }
      prevT = t; t += step;
      if (t > 600) break;
    }
    // Fallback: Schnitt mit Ebene y = 0
    if (d.y < 0) { const tt = -o.y / d.y; return new THREE.Vector3(o.x + d.x * tt, 0, o.z + d.z * tt); }
    return null;
  }
}
