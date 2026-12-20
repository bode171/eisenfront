// Effekte: Feuer, Rauch, Funken, Trümmer, Brandflecken, Lichtblitze.
import * as THREE from 'three';
import { heightAt, normalAt } from './terrain.js';

const vert = `
  attribute float size;
  attribute vec4 pcolor;
  varying vec4 vColor;
  uniform float uScale;
  void main() {
    vColor = pcolor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
const fragAdd = `
  varying vec4 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = pow(max(0.0, 1.0 - d), 1.6) * vColor.a;
    gl_FragColor = vec4(vColor.rgb * a, a);
  }`;
const fragNorm = `
  varying vec4 vColor;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p) * 2.0;
    float n = sin(p.x * 17.0 + vColor.a * 9.0) * sin(p.y * 13.0 - vColor.a * 7.0) * 0.12;
    float a = smoothstep(1.0, 0.25, d + n) * vColor.a;
    gl_FragColor = vec4(vColor.rgb, a);
  }`;

class ParticleSystem {
  constructor(scene, max, additive) {
    this.max = max;
    this.count = 0;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.base = new Float32Array(max * 4); // r g b alpha
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.s0 = new Float32Array(max);
    this.s1 = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.uniforms = { uScale: { value: 500 } };
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: additive ? fragAdd : fragNorm, uniforms: this.uniforms,
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
    this.geo = geo;
    scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav = 0, drag = 0) {
    if (this.count >= this.max) return;
    const i = this.count++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.base[i * 4] = r; this.base[i * 4 + 1] = g; this.base[i * 4 + 2] = b; this.base[i * 4 + 3] = a;
    this.life[i] = 0; this.maxLife[i] = life; this.s0[i] = s0; this.s1[i] = s1;
    this.grav[i] = grav; this.drag[i] = drag;
  }
  update(dt) {
    let i = 0;
    while (i < this.count) {
      this.life[i] += dt;
      if (this.life[i] >= this.maxLife[i]) { this.kill(i); continue; }
      const t = this.life[i] / this.maxLife[i];
      const d = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i * 3] *= d; this.vel[i * 3 + 2] *= d;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * Math.sqrt(t);
      const fade = t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9;
      this.col[i * 4] = this.base[i * 4]; this.col[i * 4 + 1] = this.base[i * 4 + 1]; this.col[i * 4 + 2] = this.base[i * 4 + 2];
      this.col[i * 4 + 3] = this.base[i * 4 + 3] * fade;
      i++;
    }
    this.geo.setDrawRange(0, this.count);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.pcolor.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
  }
  kill(i) {
    const j = --this.count;
    if (i === j) return;
    for (let k = 0; k < 3; k++) { this.pos[i * 3 + k] = this.pos[j * 3 + k]; this.vel[i * 3 + k] = this.vel[j * 3 + k]; }
    for (let k = 0; k < 4; k++) { this.base[i * 4 + k] = this.base[j * 4 + k]; this.col[i * 4 + k] = this.col[j * 4 + k]; }
    this.size[i] = this.size[j]; this.life[i] = this.life[j]; this.maxLife[i] = this.maxLife[j];
    this.s0[i] = this.s0[j]; this.s1[i] = this.s1[j]; this.grav[i] = this.grav[j]; this.drag[i] = this.drag[j];
  }
}

function scorchTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(10,8,6,0.95)'); grad.addColorStop(0.5, 'rgba(25,20,15,0.7)'); grad.addColorStop(1, 'rgba(30,25,20,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 30; i++) {
    g.fillStyle = 'rgba(0,0,0,0.25)';
    const a = Math.random() * 6.28, r = 20 + Math.random() * 35;
    g.beginPath(); g.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 2 + Math.random() * 7, 0, 6.28); g.fill();
  }
  return new THREE.CanvasTexture(c);
}

const rnd = (a, b) => a + Math.random() * (b - a);

export class Effects {
  constructor(scene, audio) {
    this.scene = scene;
    this.audio = audio;
    this.add = new ParticleSystem(scene, 5000, true);
    this.smoke = new ParticleSystem(scene, 5000, false);
    this.shakeAmount = 0;
    // Trümmerteile
    this.debris = [];
    const dGeo = new THREE.BoxGeometry(1, 1, 1);
    const dMat = new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: 0.9 });
    for (let i = 0; i < 120; i++) {
      const m = new THREE.Mesh(dGeo, dMat); m.visible = false; m.castShadow = true;
      scene.add(m);
      this.debris.push({ mesh: m, vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0, active: false });
    }
    this.debrisIdx = 0;
    // Brandflecken
    const sTex = scorchTexture();
    this.scorches = [];
    for (let i = 0; i < 60; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
        map: sTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
      }));
      m.visible = false; m.renderOrder = 1;
      scene.add(m);
      this.scorches.push({ mesh: m, life: 0 });
    }
    this.scorchIdx = 0;
    // Lichtblitze (feste Anzahl, damit keine Shader neu gebaut werden)
    this.lights = [];
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xffa040, 0, 30, 1.6);
      scene.add(l);
      this.lights.push({ light: l, life: 0, max: 1, power: 0 });
    }
    this.lightIdx = 0;
  }

  setScale(px) { this.add.uniforms.uScale.value = px; this.smoke.uniforms.uScale.value = px; }

  flash(pos, power, dur = 0.25) {
    const L = this.lights[this.lightIdx++ % this.lights.length];
    L.light.position.set(pos.x, pos.y + 2, pos.z);
    L.life = 0; L.max = dur; L.power = power;
  }

  muzzle(pos, dir, big = false) {
    const s = big ? 2.2 : 0.8;
    for (let i = 0; i < (big ? 6 : 2); i++) {
      const k = rnd(2, big ? 14 : 6);
      this.add.emit(pos.x, pos.y, pos.z, dir.x * k, dir.y * k, dir.z * k, rnd(0.05, 0.12), s, s * 0.4, 1, 0.75, 0.35, 1);
    }
    if (big) {
      for (let i = 0; i < 6; i++) {
        const k = rnd(2, 8);
        this.smoke.emit(pos.x, pos.y, pos.z, dir.x * k + rnd(-1, 1), dir.y * k + rnd(0, 1), dir.z * k + rnd(-1, 1), rnd(1, 2), 1.2, 4, 0.55, 0.53, 0.5, 0.5, -0.4, 2);
      }
      this.flash(pos, 6, 0.12);
    }
  }

  impact(pos, soft = true) {
    for (let i = 0; i < 3; i++) {
      this.smoke.emit(pos.x, pos.y + 0.2, pos.z, rnd(-1, 1), rnd(1, 3), rnd(-1, 1), rnd(0.4, 0.8), 0.4, 1.4, 0.55, 0.47, 0.35, 0.6, 2, 2);
    }
    if (!soft) for (let i = 0; i < 4; i++) {
      this.add.emit(pos.x, pos.y + 0.3, pos.z, rnd(-6, 6), rnd(2, 7), rnd(-6, 6), rnd(0.15, 0.35), 0.25, 0.1, 1, 0.8, 0.4, 1, 18);
    }
  }

  dust(x, y, z, amount = 1) {
    this.smoke.emit(x + rnd(-0.6, 0.6), y + 0.2, z + rnd(-0.6, 0.6), rnd(-0.5, 0.5), rnd(0.3, 1), rnd(-0.5, 0.5), rnd(1, 2), 0.8 * amount, 3 * amount, 0.62, 0.55, 0.42, 0.35, -0.1, 1);
  }

  trail(pos, dark = false) {
    const c = dark ? 0.35 : 0.75;
    this.smoke.emit(pos.x, pos.y, pos.z, rnd(-0.3, 0.3), rnd(0.1, 0.6), rnd(-0.3, 0.3), rnd(0.8, 1.6), 0.5, 2.2, c, c, c * 0.97, 0.55, -0.2, 1);
    this.add.emit(pos.x, pos.y, pos.z, 0, 0, 0, 0.06, 0.9, 0.3, 1, 0.7, 0.3, 1);
  }

  fire(pos, scale = 1) {
    this.add.emit(pos.x + rnd(-0.5, 0.5) * scale, pos.y, pos.z + rnd(-0.5, 0.5) * scale, rnd(-0.4, 0.4), rnd(2, 4), rnd(-0.4, 0.4), rnd(0.3, 0.6), 1.4 * scale, 0.4 * scale, 1, rnd(0.45, 0.6), 0.15, 0.9, -1);
    if (Math.random() < 0.5) this.smoke.emit(pos.x, pos.y + 1, pos.z, rnd(-0.5, 0.5) + 0.6, rnd(2, 3.5), rnd(-0.5, 0.5) + 0.3, rnd(2.5, 4), 1.2 * scale, 5 * scale, 0.12, 0.11, 0.1, 0.6, -0.3, 0.5);
  }

  steam(pos) {
    this.smoke.emit(pos.x + rnd(-0.4, 0.4), pos.y, pos.z + rnd(-0.4, 0.4), rnd(-0.2, 0.2) + 0.5, rnd(1.5, 2.5), rnd(-0.2, 0.2) + 0.3, rnd(3, 5), 1.5, 6, 0.9, 0.9, 0.92, 0.35, -0.2, 0.3);
  }

  explosion(pos, size = 1, opts = {}) {
    const s = size;
    for (let i = 0; i < 14 * s + 6; i++) {
      const a = Math.random() * 6.28, up = rnd(0.2, 1), k = rnd(2, 9) * Math.sqrt(s);
      this.add.emit(pos.x, pos.y + 0.5, pos.z, Math.cos(a) * k * (1 - up * 0.5), up * k * 1.2, Math.sin(a) * k * (1 - up * 0.5), rnd(0.25, 0.6), rnd(2, 4) * s, rnd(0.5, 1.5) * s, 1, rnd(0.5, 0.75), rnd(0.1, 0.3), 1, 2, 3);
    }
    for (let i = 0; i < 10 * s + 4; i++) {
      const a = Math.random() * 6.28, k = rnd(0.5, 3.5) * Math.sqrt(s);
      const c = rnd(0.12, 0.25);
      this.smoke.emit(pos.x + rnd(-1, 1) * s, pos.y + rnd(0.5, 2) * s, pos.z + rnd(-1, 1) * s, Math.cos(a) * k, rnd(1, 4), Math.sin(a) * k, rnd(2.5, 5) * Math.sqrt(s), rnd(1.5, 3) * s, rnd(5, 9) * s, c, c * 0.95, c * 0.9, 0.8, -0.3, 0.8);
    }
    for (let i = 0; i < 12 * s; i++) {
      const a = Math.random() * 6.28, k = rnd(6, 20);
      this.add.emit(pos.x, pos.y + 0.5, pos.z, Math.cos(a) * k * 0.6, rnd(5, 18), Math.sin(a) * k * 0.6, rnd(0.5, 1.2), 0.35, 0.15, 1, 0.75, 0.35, 1, 22);
    }
    // Erdfontäne
    if (!opts.noDirt) for (let i = 0; i < 8 * s; i++) {
      const a = Math.random() * 6.28, k = rnd(1, 4);
      this.smoke.emit(pos.x, pos.y, pos.z, Math.cos(a) * k, rnd(6, 12) * Math.sqrt(s), Math.sin(a) * k, rnd(0.8, 1.5), 0.8 * s, 2.5 * s, 0.4, 0.33, 0.24, 0.9, 14, 0.5);
    }
    if (opts.debris !== false) this.spawnDebris(pos, Math.round(4 * s + 2), s, opts.debrisColor);
    if (opts.scorch !== false) this.scorch(pos, 2.5 + 2.5 * s);
    this.flash(pos, 10 * s, 0.35 + 0.1 * s);
    this.shakeAmount = Math.min(1.5, this.shakeAmount + 0.15 * s);
    this.audio?.play(s > 1.5 ? 'bigboom' : 'boom', pos);
  }

  spawnDebris(pos, n, s, color) {
    for (let i = 0; i < n; i++) {
      const d = this.debris[this.debrisIdx++ % this.debris.length];
      d.active = true; d.life = rnd(3, 6);
      d.mesh.visible = true;
      d.mesh.position.set(pos.x, pos.y + 1, pos.z);
      const sc = rnd(0.15, 0.5) * Math.min(2, s);
      d.mesh.scale.set(sc * rnd(0.6, 1.6), sc, sc * rnd(0.6, 1.6));
      if (color) d.mesh.material = color;
      const a = Math.random() * 6.28, k = rnd(3, 10) * Math.sqrt(s);
      d.vel.set(Math.cos(a) * k, rnd(6, 16), Math.sin(a) * k);
      d.spin.set(rnd(-10, 10), rnd(-10, 10), rnd(-10, 10));
      d.smoking = Math.random() < 0.4;
    }
  }

  scorch(pos, size) {
    const sc = this.scorches[this.scorchIdx++ % this.scorches.length];
    sc.life = 40;
    const m = sc.mesh;
    m.visible = true;
    m.scale.set(size, size, 1);
    const n = normalAt(pos.x, pos.z);
    m.position.set(pos.x, heightAt(pos.x, pos.z) + 0.08, pos.z);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    m.rotateZ(Math.random() * 6.28);
    m.material.opacity = 0.9;
  }

  update(dt) {
    this.add.update(dt);
    this.smoke.update(dt);
    for (const d of this.debris) {
      if (!d.active) continue;
      d.life -= dt;
      d.vel.y -= 25 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += d.spin.x * dt; d.mesh.rotation.y += d.spin.y * dt; d.mesh.rotation.z += d.spin.z * dt;
      const g = heightAt(d.mesh.position.x, d.mesh.position.z);
      if (d.mesh.position.y < g + 0.1) {
        d.mesh.position.y = g + 0.1;
        if (Math.abs(d.vel.y) > 2) { d.vel.y *= -0.35; d.vel.x *= 0.6; d.vel.z *= 0.6; d.spin.multiplyScalar(0.5); }
        else { d.vel.set(0, 0, 0); d.spin.set(0, 0, 0); }
      }
      if (d.smoking && d.vel.lengthSq() > 4 && Math.random() < 0.6) this.smoke.emit(d.mesh.position.x, d.mesh.position.y, d.mesh.position.z, 0, 0.5, 0, 0.8, 0.4, 1.4, 0.15, 0.14, 0.13, 0.6);
      if (d.life < 1) d.mesh.position.y -= dt * 0.4;
      if (d.life <= 0) { d.active = false; d.mesh.visible = false; }
    }
    for (const s of this.scorches) {
      if (!s.mesh.visible) continue;
      s.life -= dt;
      if (s.life < 8) s.mesh.material.opacity = Math.max(0, s.life / 8) * 0.9;
      if (s.life <= 0) s.mesh.visible = false;
    }
    for (const L of this.lights) {
      if (L.life < L.max) { L.life += dt; L.light.intensity = L.power * 40 * Math.max(0, 1 - L.life / L.max); }
      else L.light.intensity = 0;
    }
    this.shakeAmount = Math.max(0, this.shakeAmount - dt * 2.5);
  }
}
