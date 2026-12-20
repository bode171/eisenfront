// Einheiten, Gebäude und Geschosse.
import * as THREE from 'three';
import { MAP } from './config.js';
import { heightAt } from './terrain.js';
import { buildUnitModel, buildBuildingModel, buildScaffold } from './models.js';

let nextId = 1;
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// --- gemeinsame Anzeigen: Auswahlring und Lebensbalken
const ringGeo = new THREE.RingGeometry(0.85, 1, 32).rotateX(-Math.PI / 2);
const ringMatOwn = new THREE.MeshBasicMaterial({ color: 0x6dff8a, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
const ringMatEnemy = new THREE.MeshBasicMaterial({ color: 0xff5a4a, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
const barGeo = new THREE.PlaneGeometry(1, 1);
const barBgMat = new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.75, depthTest: false });
const barMats = [0x4cd964, 0xffcc00, 0xff3b30].map(c => new THREE.MeshBasicMaterial({ color: c, depthTest: false, toneMapped: false, transparent: true }));
const wreckMat = new THREE.MeshStandardMaterial({ color: 0x1e1c1a, roughness: 1 });

function makeBar(width) {
  const g = new THREE.Group();
  const bg = new THREE.Mesh(barGeo, barBgMat); bg.scale.set(width + 0.2, 0.42, 1);
  const fill = new THREE.Mesh(barGeo, barMats[0]); fill.scale.set(width, 0.26, 1); fill.position.z = 0.01;
  bg.renderOrder = 10; fill.renderOrder = 11;
  g.add(bg, fill);
  g.userData = { fill, width };
  g.visible = false;
  return g;
}

class Entity {
  constructor(game, owner, type) {
    this.id = nextId++;
    this.game = game;
    this.owner = owner;
    this.type = type;
    this.dead = false;
    this.selected = false;
    this.pos = new THREE.Vector3();
    this.lastAttacked = -100;
  }
  get isUnit() { return false; }
  get isBuilding() { return false; }
  get alive() { return !this.dead; }

  setSelected(s) {
    this.selected = s;
    this.ring.visible = s;
  }

  updateBar(camera, show) {
    const bar = this.bar;
    const ratio = Math.max(0, this.hp / this.maxHp);
    bar.visible = show && (this.selected || ratio < 0.999 || this.isConstructing);
    if (!bar.visible) return;
    bar.position.set(this.pos.x, this.pos.y + this.barHeight, this.pos.z);
    bar.quaternion.copy(camera.quaternion);
    const f = bar.userData.fill;
    const w = bar.userData.width;
    const shown = this.isConstructing ? this.progress : ratio;
    f.scale.x = Math.max(0.001, w * shown);
    f.position.x = -w / 2 + (w * shown) / 2;
    f.material = this.isConstructing ? barMats[1] : barMats[ratio > 0.6 ? 0 : ratio > 0.3 ? 1 : 2];
  }
}

export class Unit extends Entity {
  constructor(game, owner, type, x, z) {
    super(game, owner, type);
    this.def = owner.defs.units[type];
    this.weapon = this.def.weapon ? owner.defs.weapons[this.def.weapon] : null;
    this.hp = this.maxHp = this.def.hp;
    this.radius = this.def.radius;
    this.armor = this.def.armor;
    this.isInfantry = this.def.kind === 'infantry';
    this.pos.set(x, heightAt(x, z), z);
    this.heading = owner.startHeading ?? 0;
    this.speed = 0;
    this.order = null;
    this.path = [];
    this.pathIdx = 0;
    this.target = null;
    this.cooldown = Math.random() * 0.5;
    this.burstLeft = 0;
    this.burstTimer = 0;
    this.scanTimer = Math.random() * 0.4;
    this.repathTimer = 0;
    this.stuckTimer = 0;
    this.lastProgressPos = new THREE.Vector3(x, 0, z);
    this.turretYaw = 0;
    this.recoil = 0;
    this.load = 0;
    this.harvestMode = type === 'sammler';
    this.hstate = 'seek';
    this.htimer = 0;
    this.walkPhase = Math.random() * 6;

    this.parts = buildUnitModel(type, owner.materials);
    this.mesh = this.parts.root;
    this.mesh.position.copy(this.pos);
    game.scene.add(this.mesh);
    this.ring = new THREE.Mesh(ringGeo, owner.isPlayer ? ringMatOwn : ringMatEnemy);
    this.ring.scale.setScalar(this.radius * 1.4);
    this.ring.visible = false;
    game.scene.add(this.ring);
    this.bar = makeBar(this.isInfantry ? 1.4 : 2.6);
    this.barHeight = this.isInfantry ? 3.0 : 4.0;
    game.scene.add(this.bar);
  }
  get isUnit() { return true; }

  // --- Befehle
  moveTo(x, z, attackMove = false) {
    this.order = { type: 'move', x, z, attackMove };
    this.target = null;
    if (this.type === 'sammler') this.harvestMode = false;
    this.computePath(x, z);
  }
  attack(target) {
    this.order = { type: 'attack', target };
    this.target = target;
    this.repathTimer = 0;
  }
  stop() {
    this.order = null; this.target = null; this.path = []; this.pathIdx = 0;
  }
  startHarvest(node) {
    if (this.type !== 'sammler') return;
    this.harvestMode = true;
    this.order = null;
    this.hstate = node ? 'toNode' : 'seek';
    this.node = node || null;
    if (node) this.computePath(node.x, node.z);
  }
  computePath(x, z) {
    this.path = this.game.nav.findPath(this.pos.x, this.pos.z, x, z);
    this.pathIdx = 0;
    this.stuckTimer = 0;
    this.lastProgressPos.copy(this.pos);
  }

  inRange(t) {
    const d = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z) - (t.radius || 0);
    return d <= this.weapon.range && d >= (this.weapon.minRange || 0) - (t.radius || 0);
  }

  update(dt) {
    if (this.dead) return;
    this.cooldown -= dt;
    const g = this.game;

    if (this.type === 'sammler') this.updateHarvester(dt);

    // Ziel wählen
    if (this.weapon) {
      if (this.order?.type === 'attack') {
        const t = this.order.target;
        if (!t || t.dead || (t.owner !== this.owner && !g.canSee(this.owner, t))) { this.order = null; this.target = null; }
        else this.target = t;
      } else {
        if (this.target && (this.target.dead || !g.canSee(this.owner, this.target) ||
            this.dist(this.target) > this.def.sight + 6)) this.target = null;
        this.scanTimer -= dt;
        if (this.scanTimer <= 0) {
          this.scanTimer = 0.4 + Math.random() * 0.2;
          const moving = this.order?.type === 'move' && !this.order.attackMove;
          // Bei reinem Marschbefehl nur Ziele in Reichweite (Fahrzeuge mit Turm schießen im Fahren)
          const radius = moving ? this.weapon.range : this.def.sight;
          if (!moving || this.parts.turret) {
            const best = g.findEnemy(this, radius);
            if (best && (!this.target || this.dist(best) < this.dist(this.target) - 3)) this.target = best;
          }
        }
      }
    }

    // Bewegung
    let wantMove = false;
    const t = this.target;
    const marching = this.order?.type === 'move' && !this.order.attackMove;
    if (t && !marching) {
      if (!this.inRange(t)) {
        const tooClose = this.weapon.minRange && this.dist(t) < this.weapon.minRange;
        this.repathTimer -= dt;
        if (!tooClose && (this.repathTimer <= 0 || this.pathIdx >= this.path.length)) {
          this.repathTimer = 1.0;
          this.computePath(t.pos.x, t.pos.z);
        }
        wantMove = !tooClose;
      } else {
        this.path = []; this.pathIdx = 0;
      }
    } else if (this.pathIdx < this.path.length) {
      wantMove = true;
    } else if (this.order?.type === 'move') {
      this.order = null;
    }
    if (wantMove) this.followPath(dt); else this.speed = Math.max(0, this.speed - dt * 20);

    // Zielen und schießen
    if (t && !t.dead && this.weapon && this.inRange(t)) {
      const aim = Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z);
      let aimed;
      if (this.parts.turret) {
        const rel = angleDiff(this.heading, aim);
        const d = angleDiff(this.turretYaw, rel);
        const rate = (this.type === 'kampfpanzer' ? 1.8 : 3.5) * dt;
        this.turretYaw += Math.max(-rate, Math.min(rate, d));
        aimed = Math.abs(d) < 0.08;
      } else {
        if (!wantMove) {
          const d = angleDiff(this.heading, aim);
          const rate = (this.isInfantry ? 8 : this.def.turn) * dt;
          this.heading += Math.max(-rate, Math.min(rate, d));
          aimed = Math.abs(d) < 0.15;
        } else aimed = false;
      }
      if (aimed && this.cooldown <= 0 && (!wantMove || this.parts.turret)) this.fire(t);
    } else if (this.parts.turret) {
      const rate = 1.5 * dt;
      this.turretYaw += Math.max(-rate, Math.min(rate, angleDiff(this.turretYaw, 0)));
    }
    if (this.burstLeft > 0) {
      this.burstTimer -= dt;
      if (this.burstTimer <= 0 && this.burstTarget) this.fireShot(this.burstTarget);
    }

    this.syncMesh(dt);
  }

  dist(e) { return Math.hypot(e.pos.x - this.pos.x, e.pos.z - this.pos.z); }

  followPath(dt) {
    const wp = this.path[this.pathIdx];
    if (!wp) return;
    const dx = wp.x - this.pos.x, dz = wp.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    const last = this.pathIdx === this.path.length - 1;
    if (d < (last ? 0.6 : Math.max(1.5, this.radius * 1.2))) {
      this.pathIdx++;
      if (this.pathIdx >= this.path.length) { this.path = []; this.pathIdx = 0; }
      return;
    }
    const want = Math.atan2(dx, dz);
    const diff = angleDiff(this.heading, want);
    let sp = this.def.speed;
    if (this.isInfantry) {
      this.heading += diff * Math.min(1, dt * 10);
    } else {
      const rate = this.def.turn * dt;
      this.heading += Math.max(-rate, Math.min(rate, diff));
      const c = Math.cos(Math.min(Math.abs(diff), Math.PI / 2));
      sp *= Math.abs(diff) > 1.0 ? 0.1 : c * c;
    }
    // Steigung bremst
    const ahead = heightAt(this.pos.x + Math.sin(this.heading) * 2, this.pos.z + Math.cos(this.heading) * 2);
    const slope = (ahead - this.pos.y) / 2;
    sp *= Math.max(0.45, Math.min(1.15, 1 - slope * 0.9));
    if (last) sp = Math.min(sp, d * 2.5 + 0.5);
    this.speed += (sp - this.speed) * Math.min(1, dt * (this.isInfantry ? 10 : 2.5));
    const nx = this.pos.x + Math.sin(this.heading) * this.speed * dt;
    const nz = this.pos.z + Math.cos(this.heading) * this.speed * dt;
    this.tryMove(nx, nz);

    // Festgefahren? Dann neuen Weg suchen
    this.stuckTimer += dt;
    if (this.stuckTimer > 1.5) {
      const moved = Math.hypot(this.pos.x - this.lastProgressPos.x, this.pos.z - this.lastProgressPos.z);
      if (moved < 1.0) {
        const end = this.path[this.path.length - 1];
        if (end) {
          const g = this.game;
          // Ziel wird von anderen Einheiten belegt: dann reicht „fast da“
          if (Math.hypot(end.x - this.pos.x, end.z - this.pos.z) < 4 + this.radius * 2) { this.path = []; this.pathIdx = 0; }
          else this.path = g.nav.findPath(this.pos.x, this.pos.z, end.x, end.z), this.pathIdx = 0;
        }
      }
      this.stuckTimer = 0;
      this.lastProgressPos.copy(this.pos);
    }
  }

  tryMove(nx, nz) {
    const nav = this.game.nav;
    if (!nav.blockedWorld(nx, nz)) { this.pos.x = nx; this.pos.z = nz; }
    else if (!nav.blockedWorld(nx, this.pos.z)) this.pos.x = nx;
    else if (!nav.blockedWorld(this.pos.x, nz)) this.pos.z = nz;
    const lim = MAP.half - 4;
    this.pos.x = Math.max(-lim, Math.min(lim, this.pos.x));
    this.pos.z = Math.max(-lim, Math.min(lim, this.pos.z));
  }

  fire(t) {
    const w = this.weapon;
    this.cooldown = w.cooldown * (0.9 + Math.random() * 0.2);
    if (w.burst) { this.burstLeft = w.burst; this.burstTarget = t; this.burstTimer = 0; }
    else this.fireShot(t);
  }

  fireShot(t) {
    const w = this.weapon;
    if (w.burst) { this.burstLeft--; this.burstTimer = w.burstGap; if (this.burstLeft <= 0) this.burstTarget = null; }
    this.mesh.updateMatrixWorld(true);
    const from = this.parts.muzzle.getWorldPosition(new THREE.Vector3());
    this.game.spawnProjectile(this, w, from, t);
    this.recoil = 1;
    if (w.projectile === 'shell') {
      // Rückstoß der Kanone spürbar machen
      this.speed -= 1.5;
    }
  }

  // --- Sammler-Logik
  updateHarvester(dt) {
    if (!this.harvestMode) return;
    const g = this.game;
    const cargo = this.parts.cargo;
    cargo.visible = this.load > 0;
    cargo.scale.y = Math.max(0.01, this.load / this.def.capacity);
    cargo.position.y = 0.5 * cargo.scale.y + 0.05;
    if (this.order) return;
    switch (this.hstate) {
      case 'seek': {
        if (this.load >= this.def.capacity) { this.hstate = 'toRef'; this.refinery = null; break; }
        this.node = g.findOreNode(this.pos, this);
        if (this.node) { this.hstate = 'toNode'; this.computePath(this.node.x, this.node.z); }
        else if (this.load > 0) this.hstate = 'toRef';
        break;
      }
      case 'toNode': {
        if (!this.node || this.node.amount <= 0) { this.hstate = 'seek'; break; }
        const d = Math.hypot(this.node.x - this.pos.x, this.node.z - this.pos.z);
        if (d < 3.2) { this.hstate = 'harvest'; this.htimer = 0; this.path = []; }
        else if (this.pathIdx >= this.path.length) {
          if (d < 6) { this.hstate = 'harvest'; this.htimer = 0; }
          else this.computePath(this.node.x, this.node.z);
        } else this.followPath(dt);
        break;
      }
      case 'harvest': {
        this.htimer += dt;
        if (Math.random() < 0.3) g.effects.dust(this.pos.x + Math.sin(this.heading) * 3, this.pos.y, this.pos.z + Math.cos(this.heading) * 3, 0.7);
        if (this.htimer > 0.6) {
          this.htimer = 0;
          const take = Math.min(20, this.node.amount, this.def.capacity - this.load);
          this.node.amount -= take; this.load += take;
          g.oreDirty = true;
          if (this.load >= this.def.capacity) { this.hstate = 'toRef'; this.refinery = null; }
          else if (this.node.amount <= 0) this.hstate = 'seek';
        }
        break;
      }
      case 'toRef': {
        if (!this.refinery || this.refinery.dead) {
          this.refinery = g.findRefinery(this.owner, this.pos);
          if (!this.refinery) break;
          const dp = this.refinery.dockPoint();
          this.computePath(dp.x, dp.z);
        }
        const dp = this.refinery.dockPoint();
        const d = Math.hypot(dp.x - this.pos.x, dp.z - this.pos.z);
        if (d < 3.5) { this.hstate = 'unload'; this.htimer = 0; this.path = []; }
        else if (this.pathIdx >= this.path.length) {
          if (d < 7) { this.hstate = 'unload'; this.htimer = 0; } else this.computePath(dp.x, dp.z);
        } else this.followPath(dt);
        break;
      }
      case 'unload': {
        this.htimer += dt;
        const step = Math.min(this.load, dt * 160);
        this.load -= step;
        g.addCredits(this.owner, step);
        if (this.load <= 0.01) { this.load = 0; this.hstate = 'seek'; }
        break;
      }
    }
  }

  syncMesh(dt) {
    const g = this.game;
    this.pos.y = heightAt(this.pos.x, this.pos.z);
    const m = this.mesh;
    m.position.copy(this.pos);
    if (this.isInfantry) {
      m.rotation.set(0, this.heading, 0);
      if (this.speed > 0.5) {
        this.walkPhase += dt * this.speed * 2.6;
        this.parts.body.position.y = Math.abs(Math.sin(this.walkPhase)) * 0.12;
        this.parts.body.rotation.z = Math.sin(this.walkPhase) * 0.06;
      } else { this.parts.body.position.y = 0; this.parts.body.rotation.z = 0; }
    } else {
      // Fahrzeug an Gelände anpassen (Neigung)
      const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
      const L = 1.8, W = 1.1;
      const hf = heightAt(this.pos.x + fx * L, this.pos.z + fz * L);
      const hb = heightAt(this.pos.x - fx * L, this.pos.z - fz * L);
      const hl = heightAt(this.pos.x + fz * W, this.pos.z - fx * W);
      const hr = heightAt(this.pos.x - fz * W, this.pos.z + fx * W);
      const pitch = Math.atan2(hb - hf, 2 * L);
      const roll = Math.atan2(hl - hr, 2 * W);
      m.rotation.set(0, 0, 0);
      m.rotation.order = 'YXZ';
      m.rotation.y = this.heading;
      m.rotation.x += (pitch - m.rotation.x) * 0.3;
      m.rotation.x = pitch; m.rotation.z = roll;
      m.position.y = Math.max(this.pos.y, (hf + hb + hl + hr) / 4);
      if (this.parts.turret) this.parts.turret.rotation.y = this.turretYaw;
      if (this.parts.barrel && this.type !== 'raketenwerfer') {
        this.recoil = Math.max(0, this.recoil - dt * 3);
        this.parts.barrel.position.z = (this.type === 'kampfpanzer' ? 1.2 : 0.2) - this.recoil * 0.5;
      }
      if (this.speed > 1.5 && Math.random() < dt * 14 && g.isVisibleToPlayer(this)) {
        g.effects.dust(this.pos.x - fx * 2.2, this.pos.y, this.pos.z - fz * 2.2, this.type === 'spaehwagen' ? 0.8 : 1.2);
      }
      if (this.hp < this.maxHp * 0.35 && Math.random() < dt * 8 && g.isVisibleToPlayer(this)) {
        g.effects.fire(tmpV.set(this.pos.x, this.pos.y + 1.6, this.pos.z), 0.5);
      }
    }
    this.ring.position.set(this.pos.x, this.pos.y + 0.15, this.pos.z);
  }

  die() {
    if (this.dead) return;
    this.dead = true;
    this.setSelected(false);
    this.bar.visible = false;
    const g = this.game;
    this.deathTime = 0;
    if (this.isInfantry) {
      g.effects.impact(this.pos, true);
    } else {
      g.effects.explosion(tmpV2.copy(this.pos).setY(this.pos.y + 1), this.type === 'spaehwagen' ? 1.0 : 1.5);
      // Ausgebranntes Wrack
      this.mesh.traverse(o => { if (o.isMesh) o.material = wreckMat; });
      if (this.parts.turret && Math.random() < 0.5) {
        this.flyingTurret = { vel: new THREE.Vector3((Math.random() - 0.5) * 4, 9 + Math.random() * 5, (Math.random() - 0.5) * 4), spin: (Math.random() - 0.5) * 8 };
        const tw = this.parts.turret;
        tw.updateMatrixWorld(true);
        const wp = tw.getWorldPosition(new THREE.Vector3());
        g.scene.attach(tw);
        tw.position.copy(wp);
      }
    }
  }

  // Rückgabe false = kann entfernt werden
  updateDead(dt) {
    this.deathTime += dt;
    const g = this.game;
    if (this.isInfantry) {
      const k = Math.min(1, this.deathTime / 0.45);
      this.parts.body.rotation.x = -k * Math.PI / 2;
      this.parts.body.position.y = 0.3 * k;
      if (this.deathTime > 4) this.mesh.position.y -= dt * 0.8;
      return this.deathTime < 6;
    }
    if (this.flyingTurret) {
      const tw = this.parts.turret, f = this.flyingTurret;
      f.vel.y -= 25 * dt;
      tw.position.addScaledVector(f.vel, dt);
      tw.rotation.x += f.spin * dt; tw.rotation.z += f.spin * 0.5 * dt;
      const gh = heightAt(tw.position.x, tw.position.z);
      if (tw.position.y < gh + 0.4) { tw.position.y = gh + 0.4; f.vel.set(0, 0, 0); f.spin = 0; }
      if (f.vel.lengthSq() > 1 && Math.random() < 0.7) g.effects.trail(tw.position, true);
    }
    if (this.deathTime < 14 && Math.random() < dt * 12) g.effects.fire(tmpV.set(this.pos.x, this.pos.y + 1.4, this.pos.z), 0.7);
    if (this.deathTime > 18) {
      this.mesh.position.y -= dt * 0.6;
      if (this.parts.turret && this.flyingTurret) this.parts.turret.position.y -= dt * 0.6;
    }
    return this.deathTime < 22;
  }

  dispose() {
    const s = this.game.scene;
    s.remove(this.mesh, this.ring, this.bar);
    if (this.flyingTurret) s.remove(this.parts.turret);
  }
}

export class Building extends Entity {
  constructor(game, owner, type, cx, cz, instant = false) {
    super(game, owner, type);
    this.def = owner.defs.buildings[type];
    this.w = this.def.w; this.h = this.def.h;
    this.cx = cx; this.cz = cz;
    const wx = -MAP.half + (cx + this.w / 2) * MAP.cell;
    const wz = -MAP.half + (cz + this.h / 2) * MAP.cell;
    let hs = 0, n = 0;
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) { hs += heightAt(wx + x * this.w * 0.8, wz + z * this.h * 0.8); n++; }
    this.pos.set(wx, hs / n + 0.1, wz);
    this.sizeX = this.w * MAP.cell; this.sizeZ = this.h * MAP.cell;
    this.radius = Math.max(this.sizeX, this.sizeZ) * 0.5;
    this.maxHp = this.def.hp;
    this.armor = 'bld';
    this.progress = instant ? 1 : 0;
    this.hp = instant ? this.maxHp : this.maxHp * 0.1;
    this.queue = [];
    this.prodProgress = 0;
    // Sammelpunkt: vor dem Gebäude, leicht Richtung Kartenmitte
    const toC = Math.hypot(wx, wz) || 1;
    this.rally = { x: wx - (wx / toC) * (this.radius + 8), z: wz + this.sizeZ / 2 + 4 - (wz / toC) * 6 };
    this.weapon = this.def.weapon ? owner.defs.weapons[this.def.weapon] : null;
    this.cooldown = 0; this.scanTimer = 0; this.target = null; this.turretYaw = 0; this.recoil = 0;
    this.seenByPlayer = owner.isPlayer;
    this.anim = Math.random() * 10;

    this.parts = buildBuildingModel(type, owner.materials, this.sizeX, this.sizeZ);
    this.mesh = this.parts.root;
    this.mesh.position.copy(this.pos);
    this.mesh.traverse(o => { o.userData.entity = this; });
    game.scene.add(this.mesh);
    if (!instant) {
      this.scaffold = buildScaffold(this.sizeX, this.sizeZ);
      this.scaffold.position.copy(this.pos);
      game.scene.add(this.scaffold);
    }
    this.ring = new THREE.Mesh(ringGeo, owner.isPlayer ? ringMatOwn : ringMatEnemy);
    this.ring.scale.setScalar(this.radius * 1.25);
    this.ring.position.set(this.pos.x, this.pos.y + 0.3, this.pos.z);
    this.ring.visible = false;
    game.scene.add(this.ring);
    this.bar = makeBar(Math.min(7, this.sizeX * 0.8));
    this.barHeight = 8;
    game.scene.add(this.bar);
    game.nav.setOccupied(cx, cz, this.w, this.h, this.id);
    this.applyProgress();
  }
  get isBuilding() { return true; }
  get isConstructing() { return this.progress < 1; }

  dockPoint() { return { x: this.pos.x, z: this.pos.z + this.sizeZ / 2 + 2.5 }; }
  exitPoint() {
    const nav = this.game.nav;
    const c = nav.toCell(this.pos.x, this.pos.z + this.sizeZ / 2 + 2);
    const f = nav.nearestFree(c.x, c.z, 8) || c;
    return nav.toWorld(f.x, f.z);
  }

  applyProgress() {
    const k = this.progress;
    this.mesh.scale.set(1, 0.08 + 0.92 * k, 1);
    if (this.scaffold) this.scaffold.visible = k < 1;
  }

  update(dt) {
    if (this.dead) return;
    const g = this.game;
    this.anim += dt;
    if (this.isConstructing) {
      const rate = dt / this.def.time;
      this.progress = Math.min(1, this.progress + rate);
      this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.9 * rate);
      this.applyProgress();
      if (Math.random() < dt * 4) g.effects.dust(this.pos.x + (Math.random() - 0.5) * this.sizeX, this.pos.y, this.pos.z + (Math.random() - 0.5) * this.sizeZ, 1);
      if (this.progress >= 1) {
        if (this.scaffold) { g.scene.remove(this.scaffold); this.scaffold = null; }
        g.onBuildingComplete(this);
      }
      return;
    }

    // Produktion
    if (this.queue.length) {
      const def = this.owner.defs.units[this.queue[0]];
      const speed = (g.lowPower(this.owner) ? 0.5 : 1) * this.owner.defs.prod;
      this.prodProgress += (dt * speed) / def.time;
      if (this.prodProgress >= 1) {
        this.prodProgress = 0;
        const type = this.queue.shift();
        g.spawnFromBuilding(this, type);
      }
    }

    // Verteidigung
    if (this.weapon) {
      this.cooldown -= dt * (g.lowPower(this.owner) ? 0.4 : 1);
      this.scanTimer -= dt;
      if (this.target && (this.target.dead || this.dist(this.target) > this.weapon.range + this.target.radius)) this.target = null;
      if (this.scanTimer <= 0) { this.scanTimer = 0.4; if (!this.target) this.target = g.findEnemy(this, this.weapon.range); }
      if (this.target) {
        const aim = Math.atan2(this.target.pos.x - this.pos.x, this.target.pos.z - this.pos.z);
        const d = angleDiff(this.turretYaw, aim);
        const r = 4 * dt;
        this.turretYaw += Math.max(-r, Math.min(r, d));
        if (Math.abs(d) < 0.1 && this.cooldown <= 0) {
          this.cooldown = this.weapon.cooldown;
          this.mesh.updateMatrixWorld(true);
          g.spawnProjectile(this, this.weapon, this.parts.muzzle.getWorldPosition(new THREE.Vector3()), this.target);
          this.recoil = 1;
        }
      }
      this.parts.turret.rotation.y = this.turretYaw;
      this.recoil = Math.max(0, this.recoil - dt * 8);
      this.parts.barrel.position.z = 0.2 - this.recoil * 0.12;
    }

    // Kleine Animationen
    const visible = g.isVisibleToPlayer(this);
    if (this.parts.dish) this.parts.dish.rotation.y += dt * 0.8;
    if (this.parts.flag) this.parts.flag.rotation.y = Math.sin(this.anim * 2.3) * 0.25;
    if (visible) {
      if (this.parts.smokePoints.length && Math.random() < dt * 6) {
        const p = this.parts.smokePoints[Math.floor(Math.random() * this.parts.smokePoints.length)];
        g.effects.steam(tmpV.copy(p).add(this.pos));
      }
      const ratio = this.hp / this.maxHp;
      if (ratio < 0.55 && Math.random() < dt * (ratio < 0.3 ? 16 : 6)) {
        g.effects.fire(tmpV.set(this.pos.x + (Math.random() - 0.5) * this.sizeX * 0.7, this.pos.y + 2 + Math.random() * 2, this.pos.z + (Math.random() - 0.5) * this.sizeZ * 0.7), 1.1);
      }
    }
  }

  dist(e) { return Math.hypot(e.pos.x - this.pos.x, e.pos.z - this.pos.z); }

  die() {
    if (this.dead) return;
    this.dead = true;
    this.setSelected(false);
    this.bar.visible = false;
    const g = this.game;
    g.nav.setOccupied(this.cx, this.cz, this.w, this.h, 0);
    this.deathTime = 0;
    this.blasts = 5 + Math.floor(this.radius);
    g.effects.explosion(tmpV.copy(this.pos).setY(this.pos.y + 2), 2.2);
    if (this.scaffold) { g.scene.remove(this.scaffold); this.scaffold = null; }
  }

  updateDead(dt) {
    const g = this.game;
    this.deathTime += dt;
    if (this.blasts > 0 && Math.random() < dt * 6) {
      this.blasts--;
      g.effects.explosion(tmpV.set(this.pos.x + (Math.random() - 0.5) * this.sizeX, this.pos.y + 1 + Math.random() * 3, this.pos.z + (Math.random() - 0.5) * this.sizeZ), 1.2 + Math.random(), { scorch: false });
    }
    // Gebäude sackt in sich zusammen
    const k = Math.min(1, this.deathTime / 2.5);
    this.mesh.scale.y = Math.max(0.12, 1 - k * 0.88);
    this.mesh.rotation.z = Math.sin(this.deathTime * 13) * 0.02 * (1 - k);
    if (k >= 1 && !this.charred) {
      this.charred = true;
      this.mesh.traverse(o => { if (o.isMesh) o.material = wreckMat; });
      g.effects.scorch(this.pos, this.radius * 2.8);
    }
    if (this.deathTime < 20 && Math.random() < dt * 10) g.effects.fire(tmpV.set(this.pos.x + (Math.random() - 0.5) * this.sizeX * 0.6, this.pos.y + 0.8, this.pos.z + (Math.random() - 0.5) * this.sizeZ * 0.6), 1.2);
    if (this.deathTime > 30) this.mesh.position.y -= dt * 0.3;
    return this.deathTime < 36;
  }

  dispose() {
    const s = this.game.scene;
    s.remove(this.mesh, this.ring, this.bar);
    if (this.scaffold) s.remove(this.scaffold);
  }
}

// --- Geschosse
const tracerGeo = new THREE.BoxGeometry(0.08, 0.08, 2.2);
const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
const shellGeo = new THREE.SphereGeometry(0.18, 6, 4);
const shellMat = new THREE.MeshBasicMaterial({ color: 0xffb060 });
const rocketGeo = new THREE.CylinderGeometry(0.09, 0.09, 1.0, 6).rotateX(Math.PI / 2);
const rocketMat = new THREE.MeshStandardMaterial({ color: 0x555a50, roughness: 0.6 });

export class Projectile {
  constructor(game, shooter, weapon, from, target, aimPoint) {
    this.game = game;
    this.owner = shooter.owner;
    this.shooter = shooter;
    this.weapon = weapon;
    this.kind = weapon.projectile;
    this.target = target;
    this.pos = from.clone();
    this.aim = aimPoint.clone();
    this.dead = false;
    this.age = 0;
    const dir = tmpV.subVectors(this.aim, this.pos);
    const dist = dir.length();
    dir.normalize();
    this.vel = dir.clone().multiplyScalar(weapon.speed);
    if (this.kind === 'artillery' || this.kind === 'strike') {
      const flat = Math.hypot(this.aim.x - this.pos.x, this.aim.z - this.pos.z);
      const gAcc = 22;
      const T = this.kind === 'strike' ? 2.2 : Math.max(1.2, flat / weapon.speed);
      this.vel.set((this.aim.x - this.pos.x) / T, 0, (this.aim.z - this.pos.z) / T);
      this.vel.y = (this.aim.y - this.pos.y + 0.5 * gAcc * T * T) / T;
      this.gravity = gAcc;
    }
    this.maxAge = this.kind === 'bullet' ? dist / weapon.speed + 0.05 : 12;
    let mesh;
    if (this.kind === 'bullet') mesh = new THREE.Mesh(tracerGeo, tracerMat);
    else if (this.kind === 'shell') mesh = new THREE.Mesh(shellGeo, shellMat);
    else mesh = new THREE.Mesh(rocketGeo, rocketMat);
    this.mesh = mesh;
    mesh.position.copy(this.pos);
    mesh.lookAt(tmpV.copy(this.pos).add(this.vel));
    game.scene.add(mesh);
  }

  update(dt) {
    const g = this.game;
    this.age += dt;
    if (this.kind === 'rocket' && this.target && !this.target.dead) {
      // Lenkrakete: folgt dem Ziel
      const tp = tmpV.copy(this.target.pos); tp.y += 1;
      const want = tp.sub(this.pos).normalize().multiplyScalar(this.weapon.speed);
      this.vel.lerp(want, Math.min(1, dt * 4));
      this.vel.setLength(this.weapon.speed * Math.min(1.6, 0.6 + this.age * 1.5));
    }
    if (this.gravity) this.vel.y -= this.gravity * dt;
    const step = this.vel.length() * dt;
    this.pos.addScaledVector(this.vel, dt);
    this.mesh.position.copy(this.pos);
    this.mesh.lookAt(tmpV.copy(this.pos).add(this.vel));
    if (this.kind === 'rocket' || this.kind === 'artillery' || this.kind === 'strike') g.effects.trail(this.pos, this.kind === 'strike');

    const ground = heightAt(this.pos.x, this.pos.z);
    if (this.kind === 'artillery' || this.kind === 'strike') {
      if (this.pos.y <= ground + 0.2 && this.age > 0.2) this.hit(null);
    } else if (this.kind === 'bullet') {
      if (this.age >= this.maxAge) this.hit(this.target);
    } else {
      const t = this.target;
      const tp = t && !t.dead ? t.pos : this.aim;
      const d = Math.hypot(tp.x - this.pos.x, tp.z - this.pos.z);
      if (d < Math.max(1.0, (t?.radius || 0) * 0.8) + step) this.hit(t && !t.dead ? t : null);
      else if (this.pos.y < ground) this.hit(null);
    }
    if (this.age > this.maxAge + 0.1 && !this.dead) this.hit(null);
  }

  hit(target) {
    if (this.dead) return;
    this.dead = true;
    const g = this.game;
    const w = this.weapon;
    const p = this.pos.clone();
    if (target && !target.dead) {
      g.damage(target, w.dmg * w.vs[target.armor], this.shooter);
      p.copy(target.pos); p.y += target.isInfantry ? 1 : 1.5;
    }
    if (w.splash) g.splash(p, w.splash, w, this.shooter, target);
    const vis = g.fog.isVisible(p.x, p.z) || !g.fog.enabled;
    if (vis) {
      if (this.kind === 'bullet') g.effects.impact(p, !target || target.isInfantry);
      else if (this.kind === 'strike') g.effects.explosion(p, 1.8);
      else if (this.kind === 'artillery') g.effects.explosion(p, 1.0);
      else if (this.kind === 'shell') g.effects.explosion(p, target ? 0.7 : 0.6, { debris: !!target });
      else g.effects.explosion(p, 0.6, { debris: false });
    }
    g.scene.remove(this.mesh);
  }
}
