// Spielzustand: Spieler, Einheiten, Gebäude, Wirtschaft, Kampf, Sieg/Niederlage.
import * as THREE from 'three';
import { MAP, UNITS, BUILDINGS, DIFFICULTY } from './config.js';
import { nationByCode, nationDefs, contrastColor, NATIONS } from './nations.js';
import { Terrain, BASES, heightAt } from './terrain.js';
import { NavGrid } from './nav.js';
import { FogOfWar } from './fog.js';
import { Effects } from './effects.js';
import { teamMaterials } from './models.js';
import { Unit, Building, Projectile } from './entities.js';
import { AI } from './ai.js';

const HASH = 6;

export class Game {
  constructor(scene, audio, opts = {}) {
    this.scene = scene;
    this.audio = audio;
    this.time = 0;
    this.difficulty = DIFFICULTY[opts.difficulty || 'normal'];
    this.terrain = opts.terrain || new Terrain(scene);
    this.nav = new NavGrid(this.terrain);
    this.fog = new FogOfWar();
    this.effects = new Effects(scene, audio);
    this.units = [];
    this.buildings = [];
    this.projectiles = [];
    this.dying = [];
    this.pending = []; // geplante Einschläge (Spezialwaffe)
    this.listeners = {};
    this.oreDirty = false;
    this.oreTimer = 0;
    this.fogTimer = 0;
    this.over = null;
    this.hash = new Map();

    const mk = (id, nation, color, isPlayer, base, heading) => {
      const defs = nationDefs(nation);
      return {
        id, nation, defs, isPlayer, isAI: !isPlayer, base, startHeading: heading,
        name: nation.name, color, css: '#' + color.toString(16).padStart(6, '0'),
        materials: teamMaterials(color, nation.code),
        credits: defs.startCredits, construction: null,
        specialTimer: defs.special.firstReady,
        power: { made: 0, used: 0 },
        stats: { built: 0, lost: 0, killed: 0 },
      };
    };
    const pn = nationByCode(opts.playerNation) || nationByCode('DEU');
    let en = nationByCode(opts.enemyNation);
    if (!en || en === pn) { const others = NATIONS.filter(n => n !== pn); en = others[Math.floor(Math.random() * others.length)]; }
    const pc = opts.playerColor ?? pn.color;
    this.player = mk(0, pn, pc, true, BASES[0], Math.PI);
    this.enemy = mk(1, en, contrastColor(pc, en.color), false, BASES[1], 0);
    this.players = [this.player, this.enemy];

    for (const p of this.players) {
      const hq = p.defs.buildings.hq;
      const c = this.nav.toCell(p.base.x, p.base.z);
      const b = this.addBuilding(p, 'hq', c.x - Math.floor(hq.w / 2), c.z - Math.floor(hq.h / 2), true);
      const dir = p.isPlayer ? -1 : 1;
      const ex = b.pos.x + 10 * -dir, ez = b.pos.z + 10 * -dir;
      this.addUnit(p, 'schuetze', ex - 2, ez);
      this.addUnit(p, 'schuetze', ex + 1, ez + 1);
      this.addUnit(p, 'schuetze', ex + 3, ez - 1);
      this.addUnit(p, 'spaehwagen', ex + 6 * -dir, ez + 2);
    }
    this.updatePower();
    this.ai = new AI(this, this.enemy, this.player, this.difficulty);
  }

  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
  emit(ev, ...a) { (this.listeners[ev] || []).forEach(f => f(...a)); }
  notify(text, kind = 'info', pos = null) { this.emit('notify', text, kind, pos); }

  addUnit(owner, type, x, z) {
    const c = this.nav.toCell(x, z);
    const f = this.nav.nearestFree(c.x, c.z, 10) || c;
    const w = this.nav.toWorld(f.x, f.z);
    const u = new Unit(this, owner, type, w.x + (Math.random() - 0.5), w.z + (Math.random() - 0.5));
    this.units.push(u);
    return u;
  }

  addBuilding(owner, type, cx, cz, instant = false) {
    const b = new Building(this, owner, type, cx, cz, instant);
    this.buildings.push(b);
    // Einheiten, die im Weg stehen, weichen aus
    for (const u of this.units) {
      if (this.nav.blockedWorld(u.pos.x, u.pos.z)) {
        const c = this.nav.toCell(u.pos.x, u.pos.z);
        const f = this.nav.nearestFree(c.x, c.z, 10);
        if (f) { const w = this.nav.toWorld(f.x, f.z); u.pos.x = w.x; u.pos.z = w.z; }
      }
    }
    return b;
  }

  // --- Abfragen
  canSee(viewer, e) {
    if (e.owner === viewer) return true;
    if (viewer.isPlayer) return this.isVisibleToPlayer(e);
    return true; // Die einfache KI sieht vorerst die ganze Karte
  }
  isVisibleToPlayer(e) {
    if (e.owner?.isPlayer) return true;
    if (e.isBuilding) {
      // Gebäude sind sichtbar, wenn irgendein Teil davon gesehen wird
      for (const [dx, dz] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        if (this.fog.isVisible(e.pos.x + dx * e.sizeX * 0.45, e.pos.z + dz * e.sizeZ * 0.45)) return true;
      }
      return false;
    }
    return this.fog.isVisible(e.pos.x, e.pos.z);
  }

  rebuildHash() {
    this.hash.clear();
    for (const u of this.units) {
      const k = (Math.floor(u.pos.x / HASH) + 100) * 1000 + Math.floor(u.pos.z / HASH) + 100;
      let l = this.hash.get(k);
      if (!l) this.hash.set(k, l = []);
      l.push(u);
    }
  }
  unitsNear(x, z, r, out = []) {
    out.length = 0;
    const x0 = Math.floor((x - r) / HASH), x1 = Math.floor((x + r) / HASH);
    const z0 = Math.floor((z - r) / HASH), z1 = Math.floor((z + r) / HASH);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const l = this.hash.get((cx + 100) * 1000 + cz + 100);
      if (l) for (const u of l) out.push(u);
    }
    return out;
  }

  findEnemy(self, radius) {
    let best = null, bestScore = Infinity;
    const near = this.unitsNear(self.pos.x, self.pos.z, radius + 2, this._near ||= []);
    for (const u of near) {
      if (u.dead || u.owner === self.owner) continue;
      const d = Math.hypot(u.pos.x - self.pos.x, u.pos.z - self.pos.z);
      if (d > radius) continue;
      if (self.weapon?.minRange && d < self.weapon.minRange) continue;
      if (!this.canSee(self.owner, u)) continue;
      const score = d + (u.weapon ? 0 : 6) + (self.weapon && self.weapon.vs[u.armor] < 0.5 ? 10 : 0);
      if (score < bestScore) { bestScore = score; best = u; }
    }
    if (best) return best;
    for (const b of this.buildings) {
      if (b.dead || b.owner === self.owner) continue;
      const d = Math.hypot(b.pos.x - self.pos.x, b.pos.z - self.pos.z) - b.radius;
      if (d > radius || !this.canSee(self.owner, b)) continue;
      const score = d + (b.weapon ? 0 : 5);
      if (score < bestScore) { bestScore = score; best = b; }
    }
    return best;
  }

  findOreNode(pos, harvester) {
    let best = null, bd = Infinity;
    for (const n of this.terrain.oreNodes) {
      if (n.amount <= 0) continue;
      let d = Math.hypot(n.x - pos.x, n.z - pos.z);
      for (const u of this.units) if (u !== harvester && u.type === 'sammler' && u.node === n && !u.dead) d += 12;
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }
  findRefinery(owner, pos) {
    let best = null, bd = Infinity;
    for (const b of this.buildings) {
      if (b.dead || b.owner !== owner || b.type !== 'raffinerie' || b.isConstructing) continue;
      const d = Math.hypot(b.pos.x - pos.x, b.pos.z - pos.z);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  addCredits(owner, amount) {
    owner.credits += amount * owner.defs.income * (owner.isAI ? this.difficulty.income : 1);
  }

  // --- Strom
  updatePower() {
    for (const p of this.players) { p.power.made = 0; p.power.used = 0; }
    for (const b of this.buildings) {
      if (b.dead || b.isConstructing) continue;
      const pw = b.def.power || 0;
      if (pw > 0) b.owner.power.made += pw; else b.owner.power.used -= pw;
    }
  }
  lowPower(owner) { return owner.power.used > owner.power.made; }

  // --- Bauen
  has(owner, type) {
    return this.buildings.some(b => !b.dead && b.owner === owner && b.type === type && !b.isConstructing);
  }
  requirementsMet(owner, type) {
    const req = owner.defs.buildings[type]?.requires || [];
    return req.every(r => this.has(owner, r));
  }
  missingRequirement(owner, type) {
    const req = owner.defs.buildings[type]?.requires || [];
    const miss = req.find(r => !this.has(owner, r));
    return miss ? BUILDINGS[miss].name : null;
  }

  canPlace(owner, type, cx, cz) {
    const d = owner.defs.buildings[type];
    if (!this.nav.areaFree(cx - 1, cz - 1, d.w + 2, d.h + 2)) {
      // eine Zelle Abstand zu anderen Gebäuden, damit Wege frei bleiben
      if (!this.nav.areaFree(cx, cz, d.w, d.h)) return false;
      for (let z = cz - 1; z <= cz + d.h; z++) for (let x = cx - 1; x <= cx + d.w; x++) {
        if (this.nav.occupied[z * MAP.n + x]) return false;
      }
    }
    const wx = -MAP.half + (cx + d.w / 2) * MAP.cell, wz = -MAP.half + (cz + d.h / 2) * MAP.cell;
    // Gelände muss halbwegs eben sein
    const hs = [];
    for (let x = 0; x <= 2; x++) for (let z = 0; z <= 2; z++) hs.push(heightAt(wx + (x - 1) * d.w * 0.9, wz + (z - 1) * d.h * 0.9));
    if (Math.max(...hs) - Math.min(...hs) > 3) return false;
    // Nähe zur eigenen Basis
    return this.buildings.some(b => !b.dead && b.owner === owner &&
      Math.hypot(b.pos.x - wx, b.pos.z - wz) < 26 + b.radius);
  }

  placeBuilding(owner, type, cx, cz) {
    const d = owner.defs.buildings[type];
    if (owner.construction && !owner.construction.dead) return 'busy';
    if (!this.requirementsMet(owner, type)) return 'req';
    if (owner.credits < d.cost) return 'money';
    if (!this.canPlace(owner, type, cx, cz)) return 'place';
    owner.credits -= d.cost;
    const b = this.addBuilding(owner, type, cx, cz, false);
    owner.construction = b;
    return b;
  }

  onBuildingComplete(b) {
    const o = b.owner;
    if (o.construction === b) o.construction = null;
    o.stats.built++;
    this.updatePower();
    if (b.type === 'raffinerie') {
      const p = b.exitPoint();
      const h = this.addUnit(o, 'sammler', p.x, p.z);
      h.startHarvest(null);
    }
    if (o.isPlayer) {
      this.notify(`${b.def.name} fertig gebaut`, 'good');
      this.audio.play('ready');
    }
    this.emit('changed');
  }

  sell(b) {
    if (b.dead || b.type === 'hq') return;
    const refund = Math.floor(b.def.cost * (b.isConstructing ? b.progress : 0.5));
    b.owner.credits += refund;
    for (const t of b.queue) b.owner.credits += b.owner.defs.units[t].cost;
    b.queue = [];
    if (b.owner.construction === b) b.owner.construction = null;
    this.kill(b, null, true);
    if (b.owner.isPlayer) this.notify(`${b.def.name} verkauft (+${refund})`, 'info');
  }

  // --- Produktion
  producersFor(owner, unitType) {
    const from = UNITS[unitType].from;
    return this.buildings.filter(b => !b.dead && b.owner === owner && b.type === from && !b.isConstructing);
  }
  enqueue(owner, unitType) {
    const def = owner.defs.units[unitType];
    const list = this.producersFor(owner, unitType);
    if (!list.length) return 'req';
    if (owner.credits < def.cost) return 'money';
    list.sort((a, b) => a.queue.length - b.queue.length);
    if (list[0].queue.length >= 9) return 'full';
    owner.credits -= def.cost;
    list[0].queue.push(unitType);
    return true;
  }
  dequeue(owner, unitType) {
    const list = this.producersFor(owner, unitType);
    for (const b of list) {
      const i = b.queue.lastIndexOf(unitType);
      if (i >= 0) {
        b.queue.splice(i, 1);
        if (i === 0) b.prodProgress = 0;
        owner.credits += owner.defs.units[unitType].cost;
        return true;
      }
    }
    return false;
  }
  queueInfo(owner, unitType) {
    let count = 0, progress = 0;
    for (const b of this.producersFor(owner, unitType)) {
      for (const t of b.queue) if (t === unitType) count++;
      if (b.queue[0] === unitType) progress = Math.max(progress, b.prodProgress);
    }
    return { count, progress };
  }

  spawnFromBuilding(b, type) {
    const p = b.exitPoint();
    const u = this.addUnit(b.owner, type, p.x, p.z);
    u.heading = 0;
    if (type === 'sammler') u.startHarvest(null);
    else {
      const r = b.rally;
      const a = Math.random() * 6.28, k = Math.random() * 3;
      u.moveTo(r.x + Math.cos(a) * k, r.z + Math.sin(a) * k);
      if (b.owner.isAI) this.ai.onUnitBuilt(u);
    }
    if (b.owner.isPlayer) this.emit('unitReady', u);
  }

  // --- Befehle für Gruppen
  issueMove(units, x, z, attackMove = false) {
    units = units.filter(u => u.isUnit && !u.dead);
    if (!units.length) return;
    let cx = 0, cz = 0;
    for (const u of units) { cx += u.pos.x; cz += u.pos.z; }
    cx /= units.length; cz /= units.length;
    let dx = x - cx, dz = z - cz;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    const px = -dz, pz = dx;
    const n = units.length;
    const cols = Math.ceil(Math.sqrt(n * 1.6));
    const spacing = Math.max(...units.map(u => u.radius)) * 2 + 1.6;
    const slots = [];
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / cols), col = i % cols;
      const inRow = Math.min(cols, n - row * cols);
      const lat = (col - (inRow - 1) / 2) * spacing;
      slots.push({ x: x + px * lat - dx * row * spacing, z: z + pz * lat - dz * row * spacing });
    }
    const free = [...units];
    for (const s of slots) {
      let bi = 0, bd = Infinity;
      free.forEach((u, i) => { const d = Math.hypot(u.pos.x - s.x, u.pos.z - s.z); if (d < bd) { bd = d; bi = i; } });
      const u = free.splice(bi, 1)[0];
      u.moveTo(s.x, s.z, attackMove);
    }
  }
  issueAttack(units, target) {
    for (const u of units) if (u.isUnit && !u.dead && u.weapon && target.owner !== u.owner) u.attack(target);
  }

  // --- Kampf
  spawnProjectile(shooter, weapon, from, target) {
    const aim = target.pos.clone();
    aim.y += target.isBuilding ? 2 : target.isInfantry ? 1.1 : 1.3;
    if (weapon.spread) { aim.x += (Math.random() - 0.5) * weapon.spread * 2; aim.z += (Math.random() - 0.5) * weapon.spread * 2; aim.y = heightAt(aim.x, aim.z); }
    else if (weapon.projectile === 'bullet') { aim.x += (Math.random() - 0.5) * 0.6; aim.z += (Math.random() - 0.5) * 0.6; }
    const p = new Projectile(this, shooter, weapon, from, target, aim);
    this.projectiles.push(p);
    const visible = this.isVisibleToPlayer(shooter);
    p.mesh.visible = visible || this.fog.isVisible(aim.x, aim.z);
    if (visible) {
      const dir = aim.clone().sub(from).normalize();
      this.effects.muzzle(from, dir, weapon.projectile === 'shell' || weapon.projectile === 'artillery');
      this.audio.play(weapon.sound, from);
    }
  }

  damage(target, amount, attacker) {
    if (target.dead || amount <= 0) return;
    target.hp -= amount;
    target.lastAttacked = this.time;
    if (attacker && !attacker.dead) {
      target.lastAttacker = attacker;
      // Zurückschlagen, wenn untätig
      if (target.isUnit && target.weapon && !target.target && !target.order && this.canSee(target.owner, attacker)) target.target = attacker;
      if (target.owner.isPlayer && attacker.owner !== target.owner) {
        if (!this.lastAlarm || this.time - this.lastAlarm > 20) {
          this.lastAlarm = this.time;
          this.notify(target.isBuilding ? 'Unsere Basis wird angegriffen!' : 'Unsere Truppen sind unter Beschuss!', 'bad', target.pos.clone());
          this.audio.play('alarm');
        }
      }
      if (target.owner.isAI) this.ai.onAttacked(target, attacker);
    }
    if (target.hp <= 0) this.kill(target, attacker);
  }

  splash(p, r, weapon, shooter, exclude) {
    const near = this.unitsNear(p.x, p.z, r + 2, this._splash ||= []);
    for (const u of near) {
      if (u === exclude || u.dead || u.owner === shooter.owner) continue;
      const d = Math.hypot(u.pos.x - p.x, u.pos.z - p.z);
      if (d < r + u.radius) this.damage(u, weapon.dmg * weapon.vs[u.armor] * (1 - Math.min(1, d / (r + u.radius)) * 0.7), shooter);
    }
    for (const b of this.buildings) {
      if (b === exclude || b.dead || b.owner === shooter.owner) continue;
      const dx = Math.max(0, Math.abs(b.pos.x - p.x) - b.sizeX / 2), dz = Math.max(0, Math.abs(b.pos.z - p.z) - b.sizeZ / 2);
      const d = Math.hypot(dx, dz);
      if (d < r) this.damage(b, weapon.dmg * weapon.vs.bld * (1 - d / r * 0.7), shooter);
    }
  }

  kill(e, attacker, sold = false) {
    if (e.dead) return;
    if (sold) {
      e.dead = true; e.setSelected(false);
      if (e.isBuilding) this.nav.setOccupied(e.cx, e.cz, e.w, e.h, 0);
      this.effects.dust(e.pos.x, e.pos.y, e.pos.z, 4);
      e.dispose();
    } else {
      e.die();
      this.dying.push(e);
    }
    if (e.isUnit) this.units.splice(this.units.indexOf(e), 1);
    else { this.buildings.splice(this.buildings.indexOf(e), 1); this.updatePower(); if (e.owner.construction === e) e.owner.construction = null; }
    if (!sold) { e.owner.stats.lost++; if (attacker) attacker.owner.stats.killed++; }
    if (e.owner.isPlayer && e.isBuilding && !sold) this.notify(`${e.def.name} zerstört!`, 'bad', e.pos.clone());
    this.emit('changed');
  }

  // --- Spezialwaffe
  specialReady(owner) { return owner.specialTimer <= 0 && this.has(owner, owner.defs.special.requires); }
  useSpecial(owner, x, z) {
    if (!this.specialReady(owner)) return false;
    const s = owner.defs.special;
    owner.specialTimer = s.cooldown;
    const from = owner.base;
    for (let i = 0; i < s.shells; i++) {
      const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * s.radius;
      this.pending.push({ at: this.time + 1.2 + Math.random() * s.duration, x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, owner, from });
    }
    if (owner.isPlayer) this.notify('Artillerieschlag angefordert!', 'good');
    else { this.notify('Feindlicher Artillerieschlag!', 'bad', new THREE.Vector3(x, 0, z)); this.audio.play('alarm'); }
    this.emit('strike', x, z, s.radius, owner);
    return true;
  }

  fireStrikeShell(s) {
    const shooter = { owner: s.owner, pos: new THREE.Vector3(s.x, 0, s.z), dead: false };
    const dir = new THREE.Vector3(s.from.x - s.x, 0, s.from.z - s.z).normalize();
    const from = new THREE.Vector3(s.x + dir.x * 60, 70, s.z + dir.z * 60);
    const weapon = { dmg: s.owner.defs.special.dmg, splash: s.owner.defs.special.splash, projectile: 'strike', speed: 60, vs: { inf: 1, veh: 0.8, bld: 0.9 } };
    const target = { pos: new THREE.Vector3(s.x, heightAt(s.x, s.z), s.z), isBuilding: true };
    const p = new Projectile(this, shooter, weapon, from, target, target.pos);
    p.target = null;
    this.projectiles.push(p);
    this.audio.play('rocket', target.pos);
  }

  // --- Hauptschleife
  update(dt) {
    if (this.over) dt *= 0.3;
    this.time += dt;
    this.rebuildHash();

    for (const p of this.players) if (p.specialTimer > 0) p.specialTimer -= dt;

    for (let i = this.units.length - 1; i >= 0; i--) this.units[i]?.update(dt);
    this.separate(dt);
    for (let i = this.buildings.length - 1; i >= 0; i--) this.buildings[i]?.update(dt);

    for (let i = this.pending.length - 1; i >= 0; i--) {
      if (this.pending[i].at <= this.time) { this.fireStrikeShell(this.pending[i]); this.pending.splice(i, 1); }
    }
    for (const p of this.projectiles) p.update(dt);
    this.projectiles = this.projectiles.filter(p => !p.dead);

    this.dying = this.dying.filter(e => { const keep = e.updateDead(dt); if (!keep) e.dispose(); return keep; });

    this.oreTimer -= dt;
    if (this.oreDirty && this.oreTimer <= 0) {
      this.oreTimer = 0.4; this.oreDirty = false;
      // Erz wächst langsam nach
      this.terrain.updateOre();
    }
    this.regrowTimer = (this.regrowTimer || 0) - dt;
    if (this.regrowTimer <= 0) {
      this.regrowTimer = 5;
      for (const n of this.terrain.oreNodes) if (n.amount > 0 && n.amount < n.max) { n.amount = Math.min(n.max, n.amount + 8); this.oreDirty = true; }
    }

    this.fogTimer -= dt;
    if (this.fogTimer <= 0) {
      this.fogTimer = 0.15;
      const src = [];
      for (const u of this.units) if (u.owner.isPlayer) src.push({ x: u.pos.x, z: u.pos.z, sight: u.def.sight });
      for (const b of this.buildings) if (b.owner.isPlayer) src.push({ x: b.pos.x, z: b.pos.z, sight: b.def.sight + b.radius * 0.5 });
      this.fog.recompute(src);
      for (const u of this.units) if (!u.owner.isPlayer) u.mesh.visible = this.fog.isVisible(u.pos.x, u.pos.z) || !this.fog.enabled;
      for (const b of this.buildings) if (!b.owner.isPlayer) { if (this.isVisibleToPlayer(b)) b.seenByPlayer = true; b.mesh.visible = b.seenByPlayer || !this.fog.enabled; if (b.scaffold) b.scaffold.visible = b.mesh.visible && b.isConstructing; }
      for (const e of this.dying) if (!e.owner.isPlayer && e.isUnit) e.mesh.visible = this.fog.isVisible(e.pos.x, e.pos.z);
    }
    this.fog.updateTexture(dt);
    this.effects.update(dt);
    this.ai.update(dt);

    this.checkTimer = (this.checkTimer || 0) - dt;
    if (this.checkTimer <= 0 && !this.over) {
      this.checkTimer = 1;
      const pAlive = this.buildings.some(b => b.owner === this.player);
      const eAlive = this.buildings.some(b => b.owner === this.enemy);
      if (!eAlive) { this.over = 'win'; this.emit('over', 'win'); }
      else if (!pAlive) { this.over = 'lose'; this.emit('over', 'lose'); }
    }
  }

  // Einheiten schieben sich gegenseitig auseinander
  separate(dt) {
    const near = this._sep ||= [];
    for (const u of this.units) {
      if (u.dead) continue;
      this.unitsNear(u.pos.x, u.pos.z, 4, near);
      for (const o of near) {
        if (o === u || o.dead || o.id < u.id) continue;
        const dx = o.pos.x - u.pos.x, dz = o.pos.z - u.pos.z;
        const min = u.radius + o.radius + 0.2;
        const d2 = dx * dx + dz * dz;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2) || 0.01;
        const push = (min - d) * Math.min(1, dt * 8);
        const nx = d > 0.011 ? dx / d : Math.random() - 0.5, nz = d > 0.011 ? dz / d : Math.random() - 0.5;
        const mu = u.speed > 0.5 ? 0.3 : 0.7, mo = o.speed > 0.5 ? 0.3 : 0.7;
        const wu = mu / (mu + mo) * (u.isInfantry && !o.isInfantry ? 1.6 : 1);
        const wo = mo / (mu + mo) * (o.isInfantry && !u.isInfantry ? 1.6 : 1);
        u.tryMove(u.pos.x - nx * push * wu, u.pos.z - nz * push * wu);
        o.tryMove(o.pos.x + nx * push * wo, o.pos.z + nz * push * wo);
      }
      if (this.nav.blockedWorld(u.pos.x, u.pos.z)) {
        const c = this.nav.toCell(u.pos.x, u.pos.z);
        const f = this.nav.nearestFree(c.x, c.z, 6);
        if (f) { const w = this.nav.toWorld(f.x, f.z); u.pos.x += (w.x - u.pos.x) * Math.min(1, dt * 5); u.pos.z += (w.z - u.pos.z) * Math.min(1, dt * 5); }
      }
    }
  }
}
