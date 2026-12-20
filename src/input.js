// Kamera und Steuerung für Maus, Tastatur und Touch.
import * as THREE from 'three';
import { MAP, BUILDINGS, SPECIAL } from './config.js';
import { heightAt } from './terrain.js';

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.target = new THREE.Vector3(0, 0, 0);
    this.goal = new THREE.Vector3(0, 0, 0);
    this.yaw = 0; this.yawGoal = 0;
    this.dist = 70; this.distGoal = 70;
    this.minDist = 28; this.maxDist = 150;
    this.shake = 0;
  }
  jumpTo(x, z) { this.goal.set(x, 0, z); this.target.set(x, 0, z); }
  moveTo(x, z) { this.goal.set(x, 0, z); }
  pan(dx, dz) {
    // dx/dz in Bildschirmrichtung (rechts/unten), umgerechnet auf Kartenrichtung
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    this.goal.x += dx * c + dz * s;
    this.goal.z += -dx * s + dz * c;
  }
  zoom(f) { this.distGoal = Math.max(this.minDist, Math.min(this.maxDist, this.distGoal * f)); }
  rotate(a) { this.yawGoal += a; }
  update(dt, shake = 0) {
    const lim = MAP.half - 10;
    this.goal.x = Math.max(-lim, Math.min(lim, this.goal.x));
    this.goal.z = Math.max(-lim, Math.min(lim, this.goal.z));
    const k = 1 - Math.exp(-dt * 12);
    this.target.lerp(this.goal, k);
    this.yaw += (this.yawGoal - this.yaw) * k;
    this.dist += (this.distGoal - this.dist) * k;
    const t = (this.dist - this.minDist) / (this.maxDist - this.minDist);
    const pitch = 0.78 + t * 0.32;
    const gy = Math.max(0, heightAt(this.target.x, this.target.z));
    this.target.y += (gy - this.target.y) * k;
    const cp = Math.cos(pitch);
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * cp * this.dist,
      this.target.y + Math.sin(pitch) * this.dist,
      this.target.z + Math.cos(this.yaw) * cp * this.dist
    );
    this.camera.lookAt(this.target);
    if (shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * shake;
      this.camera.position.y += (Math.random() - 0.5) * shake;
    }
  }
}

const ghostOk = new THREE.MeshBasicMaterial({ color: 0x4cff7a, transparent: true, opacity: 0.35, depthWrite: false });
const ghostBad = new THREE.MeshBasicMaterial({ color: 0xff4040, transparent: true, opacity: 0.35, depthWrite: false });

export class Input {
  constructor(game, rig, renderer, ui) {
    this.game = game; this.rig = rig; this.renderer = renderer; this.ui = ui;
    this.el = renderer.domElement;
    this.selected = [];
    this.mode = null; // null | {type:'place', building} | {type:'special'} | {type:'attackMove'} | {type:'rally'}
    this.pointers = new Map();
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, inside: false };
    this.groups = {};
    this.boxMode = false;
    this.raycaster = new THREE.Raycaster();
    this.boxEl = document.getElementById('boxsel');
    this.lastTap = { t: 0, x: 0, y: 0 };

    // Bau-Vorschau
    this.ghost = new THREE.Group();
    this.ghostBox = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), ghostOk);
    this.ghost.add(this.ghostBox);
    this.ghost.visible = false;
    game.scene.add(this.ghost);
    // Zielkreis für Spezialwaffe
    this.strikeRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.8, depthWrite: false }));
    this.strikeRing.scale.setScalar(SPECIAL.artillerie.radius);
    this.strikeRing.visible = false;
    game.scene.add(this.strikeRing);
    // Sammelpunkt-Fahne
    this.rallyMarker = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    pole.position.y = 1.5;
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.7), new THREE.MeshBasicMaterial({ color: 0x6dff8a, side: THREE.DoubleSide }));
    cloth.position.set(0.6, 2.6, 0);
    this.rallyMarker.add(pole, cloth);
    this.rallyMarker.visible = false;
    game.scene.add(this.rallyMarker);
    // Befehls-Markierungen
    this.markers = [];
    const mgeo = new THREE.RingGeometry(0.6, 0.9, 24).rotateX(-Math.PI / 2);
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(mgeo, new THREE.MeshBasicMaterial({ color: 0x6dff8a, transparent: true, depthWrite: false }));
      m.visible = false; game.scene.add(m);
      this.markers.push({ mesh: m, life: 0 });
    }
    this.markerIdx = 0;

    this.bind();
  }

  // --- Hilfsfunktionen
  ndc(x, y) {
    const r = this.el.getBoundingClientRect();
    return new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  }
  groundAt(x, y) {
    this.raycaster.setFromCamera(this.ndc(x, y), this.rig.camera);
    return this.game.terrain.raycast(this.raycaster.ray);
  }
  toScreen(v) {
    const r = this.el.getBoundingClientRect();
    const p = v.clone().project(this.rig.camera);
    return { x: (p.x + 1) / 2 * r.width + r.left, y: (1 - p.y) / 2 * r.height + r.top, z: p.z };
  }

  pickEntity(x, y, touch = false) {
    const g = this.game;
    const cam = this.rig.camera;
    const r = this.el.getBoundingClientRect();
    const focal = r.height / 2 / Math.tan((cam.fov * Math.PI) / 360);
    let best = null, bd = Infinity;
    const tmp = new THREE.Vector3();
    for (const u of g.units) {
      if (!g.isVisibleToPlayer(u)) continue;
      tmp.copy(u.pos); tmp.y += u.isInfantry ? 1.2 : 1.4;
      const s = this.toScreen(tmp);
      if (s.z > 1) continue;
      const depth = cam.position.distanceTo(tmp);
      const rad = Math.max(touch ? 26 : 14, (u.radius + 0.6) * focal / depth);
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < rad && d < bd) { bd = d; best = u; }
    }
    if (best) return best;
    this.raycaster.setFromCamera(this.ndc(x, y), cam);
    const meshes = g.buildings.filter(b => b.mesh.visible).map(b => b.mesh);
    const hits = this.raycaster.intersectObjects(meshes, true);
    if (hits.length) {
      let o = hits[0].object;
      while (o && !o.userData.entity) o = o.parent;
      if (o) return o.userData.entity;
    }
    return null;
  }

  pickOre(p) {
    if (!p) return null;
    let best = null, bd = 3.5;
    for (const n of this.game.terrain.oreNodes) {
      if (n.amount <= 0) continue;
      const d = Math.hypot(n.x - p.x, n.z - p.z);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  // --- Auswahl
  select(list, add = false) {
    if (!add) for (const e of this.selected) e.setSelected(false);
    const set = new Set(add ? this.selected : []);
    for (const e of list) {
      if (add && set.has(e) && list.length === 1) { set.delete(e); e.setSelected(false); continue; }
      set.add(e);
    }
    this.selected = [...set].filter(e => !e.dead);
    for (const e of this.selected) e.setSelected(true);
    this.ui.onSelection(this.selected);
  }
  clearSelection() { this.select([]); }
  ownUnits() { return this.selected.filter(e => e.isUnit && e.owner.isPlayer && !e.dead); }
  selectedBuilding() {
    const b = this.selected.find(e => e.isBuilding && e.owner.isPlayer && !e.dead);
    return this.selected.length === 1 ? b : null;
  }

  selectAllArmy() {
    this.select(this.game.units.filter(u => u.owner.isPlayer && u.weapon));
  }

  selectSameOnScreen(type) {
    const r = this.el.getBoundingClientRect();
    const list = this.game.units.filter(u => {
      if (!u.owner.isPlayer || u.type !== type) return false;
      const s = this.toScreen(u.pos);
      return s.z < 1 && s.x >= r.left && s.x <= r.right && s.y >= r.top && s.y <= r.bottom;
    });
    this.select(list);
  }

  boxSelect(x0, y0, x1, y1, add) {
    const minX = Math.min(x0, x1), maxX = Math.max(x0, x1), minY = Math.min(y0, y1), maxY = Math.max(y0, y1);
    let list = this.game.units.filter(u => {
      if (!u.owner.isPlayer) return false;
      const s = this.toScreen(u.pos);
      return s.z < 1 && s.x >= minX && s.x <= maxX && s.y >= minY && s.y <= maxY;
    });
    if (list.some(u => u.weapon)) list = list.filter(u => u.weapon);
    if (list.length || !add) this.select(list, add);
  }

  // --- Befehle
  marker(p, color) {
    const m = this.markers[this.markerIdx++ % this.markers.length];
    m.mesh.position.set(p.x, heightAt(p.x, p.z) + 0.2, p.z);
    m.mesh.material.color.setHex(color);
    m.life = 0.6; m.mesh.visible = true;
  }

  commandAt(x, y, touch = false) {
    const g = this.game;
    const units = this.ownUnits();
    const ent = this.pickEntity(x, y, touch);
    const p = this.groundAt(x, y);
    const b = this.selectedBuilding();
    if (!units.length) {
      if (b && p && b.def && ['kaserne', 'fahrzeugwerk', 'hq'].includes(b.type)) {
        b.rally = { x: p.x, z: p.z };
        this.marker(p, 0x6dff8a);
        g.audio.play('ui');
        return true;
      }
      return false;
    }
    if (ent && !ent.owner.isPlayer) {
      g.issueAttack(units, ent);
      this.marker(ent.pos, 0xff4a3a);
      g.audio.play('ui');
      this.ui.unitVoice('attack');
      return true;
    }
    const harvesters = units.filter(u => u.type === 'sammler');
    if (harvesters.length) {
      const ore = this.pickOre(p);
      if (ore) { harvesters.forEach(h => h.startHarvest(ore)); this.marker(ore, 0xffc040); return true; }
      if (ent && ent.type === 'raffinerie' && ent.owner.isPlayer) {
        harvesters.forEach(h => { h.harvestMode = true; h.order = null; h.hstate = 'toRef'; h.refinery = ent; const dp = ent.dockPoint(); h.computePath(dp.x, dp.z); });
        return true;
      }
    }
    if (p) {
      const attackMove = this.mode?.type === 'attackMove';
      g.issueMove(units, p.x, p.z, attackMove);
      this.marker(p, attackMove ? 0xff8a3a : 0x6dff8a);
      g.audio.play('ui');
      this.ui.unitVoice('move');
      if (attackMove) this.setMode(null);
      return true;
    }
    return false;
  }

  setMode(mode) {
    this.mode = mode;
    this.ghost.visible = false;
    this.strikeRing.visible = false;
    this.ghostCell = null;
    if (mode?.type === 'place') {
      const d = BUILDINGS[mode.building];
      this.ghostBox.scale.set(d.w * MAP.cell, 3, d.h * MAP.cell);
      this.ghostBox.position.y = 1.5;
    }
    this.ui.onMode(mode);
  }

  updateGhost(x, y) {
    if (this.mode?.type === 'place') {
      const p = this.groundAt(x, y);
      if (!p) return;
      const d = BUILDINGS[this.mode.building];
      const cx = Math.round((p.x + MAP.half) / MAP.cell - d.w / 2), cz = Math.round((p.z + MAP.half) / MAP.cell - d.h / 2);
      this.ghostCell = { x: cx, z: cz };
      const wx = -MAP.half + (cx + d.w / 2) * MAP.cell, wz = -MAP.half + (cz + d.h / 2) * MAP.cell;
      this.ghost.position.set(wx, heightAt(wx, wz), wz);
      this.ghost.visible = true;
      this.ghostBox.material = this.game.canPlace(this.game.player, this.mode.building, cx, cz) ? ghostOk : ghostBad;
    } else if (this.mode?.type === 'special') {
      const p = this.groundAt(x, y);
      if (!p) return;
      this.strikeRing.position.set(p.x, p.y + 0.4, p.z);
      this.strikeRing.visible = true;
    }
  }

  tryPlace() {
    if (!this.ghostCell) return;
    const res = this.game.placeBuilding(this.game.player, this.mode.building, this.ghostCell.x, this.ghostCell.z);
    if (typeof res === 'string') {
      this.game.audio.play('error');
      this.ui.toast({ money: 'Nicht genug Credits', place: 'Hier kann nicht gebaut werden', busy: 'Es wird bereits gebaut', req: 'Voraussetzung fehlt' }[res], 'bad');
      return;
    }
    this.game.audio.play('ui');
    this.setMode(null);
  }

  // Linksklick / Tipp
  primaryAt(x, y, opts = {}) {
    const g = this.game;
    if (this.mode?.type === 'place') {
      if (opts.touch) {
        // Auf Touch: erst Position zeigen, zweites Tippen auf dieselbe Stelle baut
        const prev = this.ghostCell ? { ...this.ghostCell } : null;
        this.updateGhost(x, y);
        if (prev && this.ghostCell && Math.abs(prev.x - this.ghostCell.x) <= 2 && Math.abs(prev.z - this.ghostCell.z) <= 2) {
          this.ghostCell = prev;
          this.tryPlace();
        }
      } else { this.updateGhost(x, y); this.tryPlace(); }
      return;
    }
    if (this.mode?.type === 'special') {
      const p = this.groundAt(x, y);
      if (p && g.useSpecial(g.player, p.x, p.z)) this.setMode(null);
      return;
    }
    if (this.mode?.type === 'attackMove' || this.mode?.type === 'rally') {
      if (this.mode.type === 'rally') {
        const b = this.selectedBuilding(); const p = this.groundAt(x, y);
        if (b && p) { b.rally = { x: p.x, z: p.z }; this.marker(p, 0x6dff8a); }
        this.setMode(null);
        return;
      }
      this.commandAt(x, y, opts.touch);
      return;
    }
    const ent = this.pickEntity(x, y, opts.touch);
    const now = performance.now();
    const dbl = now - this.lastTap.t < 350 && Math.hypot(x - this.lastTap.x, y - this.lastTap.y) < 30;
    this.lastTap = { t: now, x, y };
    if (opts.touch) {
      // Touch: Tippen auf eigene Einheit wählt aus, sonst Befehl an die Auswahl
      if (ent && ent.owner.isPlayer) {
        if (dbl && ent.isUnit) this.selectSameOnScreen(ent.type);
        else if (this.ui.addMode) this.select([ent], true);
        else this.select([ent]);
        g.audio.play('ui');
        if (ent.isUnit) this.ui.unitVoice('select');
        return;
      }
      if (this.ownUnits().length) { this.commandAt(x, y, true); return; }
      if (ent) { this.select([ent]); return; }
      if (this.selected.length) this.clearSelection();
      return;
    }
    if (ent) {
      if (dbl && ent.isUnit && ent.owner.isPlayer) this.selectSameOnScreen(ent.type);
      else this.select([ent], opts.shift);
      if (ent.owner.isPlayer) { g.audio.play('ui'); if (ent.isUnit) this.ui.unitVoice('select'); }
    } else if (!opts.shift) this.clearSelection();
  }

  // --- Ereignisse
  bind() {
    const el = this.el;
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => this.onDown(e));
    window.addEventListener('pointermove', e => this.onMove(e));
    window.addEventListener('pointerup', e => this.onUp(e));
    window.addEventListener('pointercancel', e => this.onUp(e, true));
    el.addEventListener('wheel', e => { e.preventDefault(); this.rig.zoom(e.deltaY > 0 ? 1.12 : 1 / 1.12); }, { passive: false });
    document.addEventListener('mouseleave', () => { this.mouse.inside = false; });
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('keydown', e => this.onKey(e));
    window.addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase()));
  }

  onDown(e) {
    this.game.audio.unlock();
    try { this.el.setPointerCapture(e.pointerId); } catch { /* egal */ }
    this.mouse.x = e.clientX; this.mouse.y = e.clientY;
    const p = { id: e.pointerId, type: e.pointerType, button: e.button, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), moved: false, box: false };
    this.pointers.set(e.pointerId, p);
    if (e.pointerType === 'touch') {
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), ang: Math.atan2(b.y - a.y, b.x - a.x), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        for (const q of this.pointers.values()) q.moved = true; // kein Tippen mehr
        this.hideBox();
      }
      if (this.pointers.size === 1) {
        clearTimeout(this.longPress);
        this.longPress = setTimeout(() => { if (!p.moved && this.pointers.size === 1) { p.box = true; navigator.vibrate?.(15); } }, 380);
        if (this.boxMode) p.box = true;
      }
    }
  }

  onMove(e) {
    this.mouse.x = e.clientX; this.mouse.y = e.clientY;
    if (e.pointerType === 'mouse') this.mouse.inside = true;
    const p = this.pointers.get(e.pointerId);
    if (e.pointerType === 'mouse' && !p) { if (e.target === this.el) this.updateGhost(e.clientX, e.clientY); return; }
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    const total = Math.hypot(p.x - p.x0, p.y - p.y0);
    if (total > (p.type === 'touch' ? 12 : 6)) p.moved = true;

    if (p.type === 'touch') {
      if (this.pointers.size >= 2 && this.pinch) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const ang = Math.atan2(b.y - a.y, b.x - a.x);
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        this.rig.zoom(this.pinch.d / Math.max(10, d));
        let da = ang - this.pinch.ang;
        if (da > Math.PI) da -= Math.PI * 2; if (da < -Math.PI) da += Math.PI * 2;
        this.rig.rotate(-da);
        const s = this.rig.dist / this.el.clientHeight * 1.2;
        this.rig.pan(-(mx - this.pinch.mx) * s, -(my - this.pinch.my) * s);
        this.pinch = { d, ang, mx, my };
        return;
      }
      if (p.box && p.moved) { this.showBox(p.x0, p.y0, p.x, p.y); return; }
      if (p.moved) {
        clearTimeout(this.longPress);
        if (this.mode?.type === 'place' || this.mode?.type === 'special') { this.updateGhost(p.x, p.y); if (this.mode?.type === 'place') return; }
        const s = this.rig.dist / this.el.clientHeight * 1.2;
        this.rig.pan(-dx * s, -dy * s);
      }
      return;
    }
    // Maus
    if (p.button === 0 && p.moved && !this.mode) this.showBox(p.x0, p.y0, p.x, p.y);
    if (p.button === 1 || (p.button === 2 && p.moved && e.altKey)) {
      const s = this.rig.dist / this.el.clientHeight * 1.2;
      this.rig.pan(-dx * s, -dy * s);
    }
    if (p.button === 2 && p.moved && !e.altKey) { this.rig.rotate(dx * 0.006); p.rotated = true; }
    this.updateGhost(e.clientX, e.clientY);
  }

  onUp(e, cancel = false) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    clearTimeout(this.longPress);
    if (this.pointers.size < 2) this.pinch = null;
    if (cancel) { this.hideBox(); return; }
    if (p.type === 'touch') {
      if (p.box && p.moved) { this.hideBox(); this.boxSelect(p.x0, p.y0, p.x, p.y, this.ui.addMode); if (this.boxMode) this.ui.setBoxMode(false); return; }
      if (!p.moved && this.pointers.size === 0) this.primaryAt(p.x, p.y, { touch: true });
      return;
    }
    if (p.button === 0) {
      if (p.moved && !this.mode) { this.hideBox(); this.boxSelect(p.x0, p.y0, p.x, p.y, e.shiftKey); }
      else if (!p.moved || this.mode) this.primaryAt(p.x, p.y, { shift: e.shiftKey });
    } else if (p.button === 2) {
      if (p.rotated) return;
      if (this.mode) { this.setMode(null); return; }
      this.commandAt(p.x, p.y);
    }
  }

  showBox(x0, y0, x1, y1) {
    const s = this.boxEl.style;
    s.display = 'block';
    s.left = Math.min(x0, x1) + 'px'; s.top = Math.min(y0, y1) + 'px';
    s.width = Math.abs(x1 - x0) + 'px'; s.height = Math.abs(y1 - y0) + 'px';
  }
  hideBox() { this.boxEl.style.display = 'none'; }

  onKey(e) {
    if (e.target.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    this.keys.add(k);
    this.game.audio.unlock();
    if (k === 'escape') { if (this.mode) this.setMode(null); else this.clearSelection(); }
    if (k === 'r' && this.ownUnits().length) this.setMode({ type: 'attackMove' });
    if (k === 'x') this.ownUnits().forEach(u => u.stop());
    if (k === 'q' && !e.ctrlKey) this.rig.rotate(-Math.PI / 8);
    if (k === 'e') this.rig.rotate(Math.PI / 8);
    if (k === ' ') { e.preventDefault(); this.centerOnSelection(); }
    if (k === 'h') { const hq = this.game.buildings.find(b => b.owner.isPlayer && b.type === 'hq'); if (hq) this.rig.moveTo(hq.pos.x, hq.pos.z); }
    if (k === 'delete' || k === 'entf') { const b = this.selectedBuilding(); if (b) this.game.sell(b); }
    if (/^[1-9]$/.test(k)) {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); this.groups[k] = this.ownUnits(); this.ui.toast(`Gruppe ${k} gespeichert`); }
      else if (this.groups[k]) {
        const alive = this.groups[k].filter(u => !u.dead);
        if (alive.length) { const again = this.selected.length === alive.length && alive.every(u => u.selected); this.select(alive); if (again) this.centerOnSelection(); }
      }
    }
  }

  centerOnSelection() {
    const s = this.selected.filter(e => !e.dead);
    if (!s.length) return;
    let x = 0, z = 0; for (const e of s) { x += e.pos.x; z += e.pos.z; }
    this.rig.moveTo(x / s.length, z / s.length);
  }

  update(dt) {
    const rig = this.rig;
    const sp = rig.dist * 1.1 * dt;
    const k = this.keys;
    if (k.has('arrowleft') || k.has('a')) rig.pan(-sp, 0);
    if (k.has('arrowright') || k.has('d')) rig.pan(sp, 0);
    if (k.has('arrowup') || k.has('w')) rig.pan(0, -sp);
    if (k.has('arrowdown') || k.has('s')) rig.pan(0, sp);
    if (k.has('+') || k.has('pageup')) rig.zoom(1 - dt * 1.5);
    if (k.has('-') || k.has('pagedown')) rig.zoom(1 + dt * 1.5);
    // Bildrand-Scrollen nur mit echter Maus im Vollbild-Spielbereich
    if (this.mouse.inside && this.ui.edgeScroll && !this.pointers.size) {
      const m = 6, w = window.innerWidth, h = window.innerHeight;
      if (this.mouse.x <= m) rig.pan(-sp, 0);
      if (this.mouse.x >= w - m) rig.pan(sp, 0);
      if (this.mouse.y <= m) rig.pan(0, -sp);
      if (this.mouse.y >= h - m) rig.pan(0, sp);
    }
    for (const m of this.markers) {
      if (m.life <= 0) continue;
      m.life -= dt;
      m.mesh.scale.setScalar(1 + (0.6 - m.life) * 2);
      m.mesh.material.opacity = Math.max(0, m.life / 0.6);
      if (m.life <= 0) m.mesh.visible = false;
    }
    // Ausgewählte, die gestorben sind, entfernen
    if (this.selected.some(e => e.dead)) this.select(this.selected.filter(e => !e.dead));
    const b = this.selectedBuilding();
    if (b && ['kaserne', 'fahrzeugwerk', 'hq'].includes(b.type)) {
      this.rallyMarker.visible = true;
      this.rallyMarker.position.set(b.rally.x, heightAt(b.rally.x, b.rally.z), b.rally.z);
    } else this.rallyMarker.visible = false;
    if (this.strikeRing.visible) this.strikeRing.rotation.y += dt;
  }
}
