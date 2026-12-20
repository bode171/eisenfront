// 3D-Modelle, aus einfachen Grundformen zusammengesetzt (keine fremden Grafiken).
import * as THREE from 'three';
import { fogPatch } from './fog.js';
import { drawFlag } from './flags.js';

const matCache = new Map();
function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) {
    matCache.set(key, fogPatch(new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.15, ...opts })));
  }
  return matCache.get(key);
}

const flagCache = new Map();
function flagMaterial(code) {
  if (!flagCache.has(code)) {
    const tex = new THREE.CanvasTexture(drawFlag(code, 96, 64));
    tex.colorSpace = THREE.SRGBColorSpace;
    flagCache.set(code, fogPatch(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, side: THREE.DoubleSide })));
  }
  return flagCache.get(code);
}

export function teamMaterials(teamColor, flagCode) {
  const team = new THREE.Color(teamColor);
  const body = new THREE.Color(0x59603f).lerp(team, 0.18);
  return {
    team: mat(team.getHex(), { roughness: 0.5, metalness: 0.2 }),
    body: mat(body.getHex(), { roughness: 0.8, metalness: 0.25 }),
    bodyDark: mat(body.clone().multiplyScalar(0.7).getHex(), { roughness: 0.85, metalness: 0.25 }),
    track: mat(0x24231f, { roughness: 0.95 }),
    metal: mat(0x4a4c4e, { roughness: 0.45, metalness: 0.7 }),
    glass: mat(0x1d2a33, { roughness: 0.1, metalness: 0.5 }),
    concrete: mat(0x9a978e, { roughness: 0.95 }),
    concreteDark: mat(0x6f6c66, { roughness: 0.95 }),
    roof: mat(0x4f5550, { roughness: 0.7, metalness: 0.3 }),
    skin: mat(0xb08a6a, { roughness: 0.9 }),
    sand: mat(0x9c8b63, { roughness: 1 }),
    ore: mat(0xd39a3a, { roughness: 0.4, metalness: 0.5, emissive: 0x2a1600 }),
    light: mat(0xffe9a8, { emissive: 0xffd27a, emissiveIntensity: 1.5 }),
    flag: flagCode ? flagMaterial(flagCode) : mat(team.getHex(), { roughness: 0.5, metalness: 0.2 }),
  };
}

function box(w, h, d, m, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}
function cyl(rt, rb, h, m, x = 0, y = 0, z = 0, seg = 12) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}
function wheel(m, x, y, z, r = 0.45, w = 0.35) {
  const c = cyl(r, r, w, m, x, y, z, 12);
  c.rotation.z = Math.PI / 2;
  return c;
}

// Vorwärts ist +Z. Rückgabe: { root, turret, barrel, muzzle, cargo }
export function buildUnitModel(type, M) {
  const root = new THREE.Group();
  const parts = { root };
  if (type === 'schuetze' || type === 'panzerjaeger') {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 0.75, 4, 8), M.body);
    body.position.y = 1.0; body.castShadow = true;
    const legs = box(0.42, 0.6, 0.26, M.bodyDark, 0, 0.35, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), M.skin); head.position.y = 1.62;
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.23, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.bodyDark); helmet.position.y = 1.66;
    const band = box(0.56, 0.1, 0.32, M.team, 0, 1.25, 0);
    const pack = box(0.38, 0.45, 0.2, M.bodyDark, 0, 1.1, -0.27);
    g.add(body, legs, head, helmet, band, pack);
    if (type === 'schuetze') {
      const rifle = box(0.07, 0.09, 0.9, M.metal, 0.22, 1.15, 0.35);
      g.add(rifle);
    } else {
      const tube = cyl(0.09, 0.09, 1.3, M.bodyDark, 0.2, 1.5, 0.05, 8);
      tube.rotation.x = Math.PI / 2;
      g.add(tube);
    }
    g.scale.setScalar(1.3);
    root.add(g);
    parts.body = g;
    parts.muzzle = new THREE.Object3D(); parts.muzzle.position.set(0.3, 1.6, 1.0); root.add(parts.muzzle);
    return parts;
  }

  if (type === 'kampfpanzer') {
    root.add(box(2.4, 0.75, 4.5, M.body, 0, 0.95, 0));
    const glacis = box(2.4, 0.5, 1.0, M.body, 0, 1.05, 2.3); glacis.rotation.x = -0.5; root.add(glacis);
    root.add(box(0.7, 0.9, 4.8, M.track, -1.3, 0.55, 0), box(0.7, 0.9, 4.8, M.track, 1.3, 0.55, 0));
    root.add(box(0.75, 0.12, 4.6, M.bodyDark, -1.3, 1.05, 0), box(0.75, 0.12, 4.6, M.bodyDark, 1.3, 1.05, 0));
    for (let i = -2; i <= 2; i++) { root.add(wheel(M.metal, -1.3, 0.45, i * 0.95, 0.38, 0.75)); root.add(wheel(M.metal, 1.3, 0.45, i * 0.95, 0.38, 0.75)); }
    const turret = new THREE.Group(); turret.position.set(0, 1.4, -0.2);
    turret.add(box(1.9, 0.65, 2.4, M.body, 0, 0.3, 0));
    const tf = box(1.9, 0.5, 0.7, M.body, 0, 0.3, 1.35); tf.rotation.x = 0.35; turret.add(tf);
    turret.add(box(1.6, 0.12, 0.5, M.team, 0, 0.66, -0.5));
    turret.add(cyl(0.3, 0.3, 0.25, M.bodyDark, 0.45, 0.72, -0.3, 10));
    const barrel = new THREE.Group(); barrel.position.set(0, 0.35, 1.2);
    const tube = cyl(0.11, 0.13, 3.6, M.metal, 0, 0, 1.8, 10); tube.rotation.x = Math.PI / 2;
    const brake = cyl(0.17, 0.17, 0.4, M.metal, 0, 0, 3.5, 10); brake.rotation.x = Math.PI / 2;
    barrel.add(tube, brake);
    turret.add(barrel);
    root.add(turret);
    Object.assign(parts, { turret, barrel });
    parts.muzzle = new THREE.Object3D(); parts.muzzle.position.set(0, 0, 3.8); barrel.add(parts.muzzle);
    return parts;
  }

  if (type === 'spaehwagen') {
    root.add(box(2.0, 0.8, 3.8, M.body, 0, 0.95, 0));
    const hood = box(1.9, 0.4, 1.2, M.body, 0, 1.2, 1.4); hood.rotation.x = -0.15; root.add(hood);
    root.add(box(1.8, 0.6, 1.6, M.bodyDark, 0, 1.65, -0.3));
    root.add(box(1.6, 0.4, 0.06, M.glass, 0, 1.7, 0.52));
    root.add(box(2.02, 0.12, 0.6, M.team, 0, 1.36, -1.4));
    for (const [x, z] of [[-1.0, 1.2], [1.0, 1.2], [-1.0, -1.2], [1.0, -1.2]]) root.add(wheel(M.track, x, 0.5, z, 0.5, 0.4));
    const turret = new THREE.Group(); turret.position.set(0, 2.0, -0.3);
    turret.add(cyl(0.4, 0.45, 0.3, M.bodyDark, 0, 0.1, 0, 10));
    const barrel = new THREE.Group(); barrel.position.set(0, 0.25, 0.2);
    const tube = cyl(0.05, 0.05, 1.3, M.metal, 0, 0, 0.6, 6); tube.rotation.x = Math.PI / 2;
    barrel.add(tube, box(0.25, 0.25, 0.5, M.metal, 0, 0, 0));
    turret.add(barrel);
    root.add(turret);
    Object.assign(parts, { turret, barrel });
    parts.muzzle = new THREE.Object3D(); parts.muzzle.position.set(0, 0, 1.3); barrel.add(parts.muzzle);
    return parts;
  }

  if (type === 'raketenwerfer') {
    root.add(box(2.2, 0.6, 5.0, M.bodyDark, 0, 0.9, 0));
    root.add(box(2.1, 1.2, 1.5, M.body, 0, 1.75, 1.9));
    root.add(box(1.9, 0.45, 0.06, M.glass, 0, 2.05, 2.66));
    root.add(box(2.12, 0.14, 1.0, M.team, 0, 2.4, 1.9));
    for (const z of [1.8, 0, -1.6]) { root.add(wheel(M.track, -1.05, 0.5, z, 0.5, 0.42)); root.add(wheel(M.track, 1.05, 0.5, z, 0.5, 0.42)); }
    const turret = new THREE.Group(); turret.position.set(0, 1.4, -0.9);
    turret.add(box(1.4, 0.3, 1.4, M.metal, 0, 0.1, 0));
    const barrel = new THREE.Group(); barrel.position.set(0, 0.5, 0); barrel.rotation.x = -0.45;
    barrel.add(box(1.9, 0.9, 2.8, M.body, 0, 0.3, 0.2));
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
      const t = cyl(0.2, 0.2, 0.05, M.track, -0.6 + i * 0.6, 0.1 + j * 0.42, 1.62, 8); t.rotation.x = Math.PI / 2; barrel.add(t);
    }
    turret.add(barrel);
    root.add(turret);
    Object.assign(parts, { turret, barrel });
    parts.muzzle = new THREE.Object3D(); parts.muzzle.position.set(0, 0.4, 1.8); barrel.add(parts.muzzle);
    return parts;
  }

  if (type === 'sammler') {
    root.add(box(2.6, 0.7, 5.4, M.bodyDark, 0, 0.95, 0));
    root.add(box(2.4, 1.3, 1.5, M.body, 0, 1.9, 1.9));
    root.add(box(2.1, 0.5, 0.06, M.glass, 0, 2.2, 2.66));
    root.add(box(2.42, 0.15, 1.52, M.team, 0, 2.62, 1.9));
    const bin = new THREE.Group(); bin.position.set(0, 1.3, -0.9);
    bin.add(box(2.6, 0.12, 3.2, M.metal, 0, 0, 0));
    bin.add(box(0.12, 1.2, 3.2, M.body, -1.25, 0.6, 0), box(0.12, 1.2, 3.2, M.body, 1.25, 0.6, 0));
    bin.add(box(2.6, 1.2, 0.12, M.body, 0, 0.6, -1.55), box(2.6, 1.2, 0.12, M.body, 0, 0.6, 1.55));
    const cargo = box(2.3, 1.0, 2.9, M.ore, 0, 0.5, 0); cargo.scale.y = 0.01; cargo.visible = false;
    bin.add(cargo);
    root.add(bin);
    const scoop = box(2.8, 0.5, 0.6, M.metal, 0, 0.5, 3.0); scoop.rotation.x = 0.4; root.add(scoop);
    for (const z of [1.8, -0.2, -1.8]) { root.add(wheel(M.track, -1.25, 0.55, z, 0.55, 0.45)); root.add(wheel(M.track, 1.25, 0.55, z, 0.55, 0.45)); }
    parts.cargo = cargo;
    parts.muzzle = new THREE.Object3D(); parts.muzzle.position.set(0, 1, 3); root.add(parts.muzzle);
    return parts;
  }
  throw new Error('Unbekannte Einheit ' + type);
}

function flag(M, x, y, z) {
  const g = new THREE.Group();
  g.add(cyl(0.06, 0.06, 5, M.metal, 0, 2.5, 0, 6));
  const f = box(1.5, 1.0, 0.04, M.flag, 0.77, 4.45, 0);
  g.add(f);
  g.position.set(x, y, z);
  return { group: g, cloth: f };
}

// Gebäude: w, d in Metern. Rückgabe { root, turret?, barrel?, muzzle?, smokePoints:[] }
export function buildBuildingModel(type, M, w, d) {
  const root = new THREE.Group();
  const parts = { root, smokePoints: [], lights: [] };
  // Fundament, das in den Boden reicht
  const base = box(w + 0.6, 2.4, d + 0.6, M.concreteDark, 0, -0.9, 0);
  root.add(base);

  if (type === 'hq') {
    root.add(box(w - 1, 3.2, d - 2, M.concrete, 0, 1.9, -0.5));
    root.add(box(w - 3.5, 2.6, d - 4.5, M.concrete, -0.5, 4.8, -1));
    root.add(box(w - 3.4, 0.25, d - 4.4, M.roof, -0.5, 6.2, -1));
    root.add(box(w - 0.9, 0.35, d - 1.9, M.team, 0, 3.65, -0.5));
    for (let i = 0; i < 4; i++) root.add(box(1.2, 0.8, 0.05, M.glass, -3 + i * 2, 2.3, d / 2 - 1.47));
    for (let i = 0; i < 3; i++) root.add(box(1.0, 0.7, 0.05, M.glass, -2.4 + i * 1.8, 5.0, d / 2 - 3.2));
    const mast = cyl(0.12, 0.2, 6, M.metal, 2.4, 9, -2, 6); root.add(mast);
    const dish = new THREE.Group(); dish.position.set(-2.5, 6.8, -2.4);
    const plate = new THREE.Mesh(new THREE.SphereGeometry(1.1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 3), M.metal);
    plate.rotation.x = -Math.PI / 2.4; plate.castShadow = true;
    dish.add(cyl(0.1, 0.1, 0.8, M.metal, 0, -0.4, 0, 6), plate);
    root.add(dish);
    parts.dish = dish;
    // Hubschrauber-Landeplatz
    const pad = cyl(1.8, 1.8, 0.12, M.concreteDark, 3.2, 0.36, d / 2 - 0.8, 20); root.add(pad);
    root.add(box(0.3, 0.05, 1.5, M.light, 2.7, 0.44, d / 2 - 0.8), box(0.3, 0.05, 1.5, M.light, 3.7, 0.44, d / 2 - 0.8), box(1.0, 0.05, 0.3, M.light, 3.2, 0.44, d / 2 - 0.8));
    const fl = flag(M, -w / 2 + 0.8, 0.3, d / 2 - 0.6); root.add(fl.group); parts.flag = fl.cloth;
    parts.lights.push(new THREE.Vector3(2.4, 12, -2));
  } else if (type === 'kraftwerk') {
    root.add(box(w - 1, 2.2, 2.4, M.concrete, 0, 1.3, d / 2 - 1.8));
    root.add(box(w - 0.9, 0.3, 2.5, M.team, 0, 2.5, d / 2 - 1.8));
    for (const x of [-1.3, 1.3]) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.35, 4.6, 16, 1, true), mat(0x9a978e, { roughness: 0.95, side: THREE.DoubleSide }));
      tower.position.set(x, 2.5, -0.8); tower.castShadow = true;
      root.add(tower);
      parts.smokePoints.push(new THREE.Vector3(x, 4.9, -0.8));
    }
    root.add(box(0.6, 1, 0.6, M.metal, 2.2, 0.8, 2.2));
  } else if (type === 'raffinerie') {
    root.add(box(w - 1, 3.4, d / 2 - 0.5, M.concrete, 0, 2, -d / 4));
    root.add(box(w - 0.9, 0.3, d / 2 - 0.4, M.team, 0, 3.8, -d / 4));
    for (const x of [-2, 0, 2]) root.add(cyl(0.7, 0.7, 4.6, M.metal, x, 2.4, -d / 4 - 0.4, 14));
    // Andockplatz (vorne)
    root.add(box(w - 1.5, 0.15, d / 2 - 0.5, M.concreteDark, 0, 0.35, d / 4));
    root.add(box(0.2, 0.06, d / 2 - 1, M.light, -w / 2 + 1.2, 0.45, d / 4), box(0.2, 0.06, d / 2 - 1, M.light, w / 2 - 1.2, 0.45, d / 4));
    const arm = box(0.3, 0.3, 2.6, M.metal, 1.8, 3.6, 0.6); arm.rotation.x = 0.4; root.add(arm);
    parts.smokePoints.push(new THREE.Vector3(2, 4.8, -d / 4 - 0.4));
  } else if (type === 'kaserne') {
    root.add(box(w - 0.8, 2.2, d - 1.2, M.concrete, 0, 1.3, -0.3));
    const roofL = box(w - 0.5, 0.2, (d - 1) / 1.7, M.roof, 0, 2.85, -0.3 - (d - 1) / 4.4); roofL.rotation.x = 0.45; root.add(roofL);
    const roofR = box(w - 0.5, 0.2, (d - 1) / 1.7, M.roof, 0, 2.85, -0.3 + (d - 1) / 4.4); roofR.rotation.x = -0.45; root.add(roofR);
    root.add(box(1.2, 1.6, 0.1, M.bodyDark, 0, 1.0, d / 2 - 0.85));
    root.add(box(w - 0.7, 0.25, 0.1, M.team, 0, 2.2, d / 2 - 0.85));
    for (let i = 0; i < 5; i++) root.add(box(0.9, 0.45, 0.5, M.sand, -2 + i, 0.5, d / 2 + 0.05));
    const fl = flag(M, w / 2 - 0.4, 0.3, d / 2 - 0.4); root.add(fl.group); parts.flag = fl.cloth;
  } else if (type === 'fahrzeugwerk') {
    root.add(box(w - 0.8, 4.2, d - 1.0, M.concrete, 0, 2.3, -0.2));
    const roofGeo = new THREE.CylinderGeometry(d / 2 - 0.4, d / 2 - 0.4, w - 0.6, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2);
    const roof = new THREE.Mesh(roofGeo, M.roof);
    roof.scale.set(1, 0.35, 1);
    roof.position.set(0, 4.4, -0.2); roof.castShadow = true; root.add(roof);
    root.add(box(4.2, 3.2, 0.12, M.bodyDark, 0, 1.8, d / 2 - 0.65));
    for (let i = 0; i < 6; i++) root.add(box(4.0, 0.05, 0.14, M.metal, 0, 0.6 + i * 0.5, d / 2 - 0.6));
    root.add(box(4.6, 0.35, 0.2, M.team, 0, 3.6, d / 2 - 0.6));
    const crane = new THREE.Group(); crane.position.set(-w / 2 + 1.2, 0, -d / 2 + 1);
    crane.add(box(0.35, 7, 0.35, M.team, 0, 3.5, 0), box(0.25, 0.25, 5, M.team, 0, 7, 2));
    root.add(crane);
    parts.lights.push(new THREE.Vector3(-w / 2 + 1.2, 7.3, -d / 2 + 1));
  } else if (type === 'geschuetzturm') {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const s = box(0.9, 0.55, 0.5, M.sand, Math.cos(a) * 1.5, 0.55, Math.sin(a) * 1.5);
      s.rotation.y = -a; root.add(s);
    }
    root.add(cyl(1.1, 1.3, 1.4, M.concrete, 0, 0.9, 0, 14));
    root.add(box(2.4, 0.15, 0.25, M.team, 0, 1.55, 0));
    const turret = new THREE.Group(); turret.position.set(0, 1.7, 0);
    turret.add(cyl(0.6, 0.7, 0.5, M.bodyDark, 0, 0.2, 0, 10));
    turret.add(box(1.0, 0.7, 0.12, M.metal, 0, 0.55, 0.45));
    const barrel = new THREE.Group(); barrel.position.set(0, 0.45, 0.2);
    for (const x of [-0.12, 0.12]) { const t = cyl(0.06, 0.06, 1.6, M.metal, x, 0, 0.9, 6); t.rotation.x = Math.PI / 2; barrel.add(t); }
    turret.add(barrel);
    root.add(turret);
    Object.assign(parts, { turret, barrel });
    parts.muzzle = new THREE.Object3D(); parts.muzzle.position.set(0, 0, 1.8); barrel.add(parts.muzzle);
  }
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return parts;
}

// Bauplatz-Gerüst, das während des Baus sichtbar ist
export function buildScaffold(w, d) {
  const g = new THREE.Group();
  const m = mat(0xc9a227, { roughness: 0.6, metalness: 0.4 });
  const h = 5;
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) g.add(box(0.15, h, 0.15, m, x, h / 2, z));
  for (let y = 1; y <= h; y += 2) {
    g.add(box(w, 0.1, 0.1, m, 0, y, -d / 2), box(w, 0.1, 0.1, m, 0, y, d / 2));
    g.add(box(0.1, 0.1, d, m, -w / 2, y, 0), box(0.1, 0.1, d, m, w / 2, y, 0));
  }
  return g;
}
