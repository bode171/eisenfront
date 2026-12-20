// Einfacher KI-Gegner: baut eine Basis, sammelt Erz, stellt Truppen auf und greift in Wellen an.
import { MAP } from './config.js';

const BUILD_ORDER = [
  'kraftwerk', 'raffinerie', 'kaserne', 'kraftwerk', 'fahrzeugwerk', 'geschuetzturm',
  'raffinerie', 'kraftwerk', 'geschuetzturm', 'kaserne', 'kraftwerk', 'fahrzeugwerk',
  'geschuetzturm', 'kraftwerk', 'geschuetzturm',
];

export class AI {
  constructor(game, me, foe, diff) {
    this.game = game; this.me = me; this.foe = foe; this.diff = diff;
    this.timer = 2;
    this.buildDelay = diff.buildDelay;
    this.waveSize = diff.firstWave;
    this.attackers = new Set();
    this.defenders = new Set();
    this.specialDelay = 15 + Math.random() * 20;
    const b = me.base;
    const toCenter = Math.hypot(b.x, b.z);
    this.gather = { x: b.x - (b.x / toCenter) * 20, z: b.z - (b.z / toCenter) * 20 };
  }

  count(type) {
    return this.game.buildings.filter(b => b.owner === this.me && b.type === type).length;
  }
  units(filter) { return this.game.units.filter(u => u.owner === this.me && filter(u)); }

  update(dt) {
    this.timer -= dt;
    this.buildDelay -= dt;
    if (this.me.specialTimer <= 0) this.specialDelay -= dt;
    if (this.timer > 0) return;
    this.timer = this.diff.think;
    if (this.game.over) return;
    if (!this.game.buildings.some(b => b.owner === this.me)) return;
    this.think();
  }

  think() {
    const g = this.game, me = this.me;
    // 1. Bauen
    if (!me.construction && this.buildDelay <= 0) {
      const next = this.nextBuilding();
      if (next && me.credits >= me.defs.buildings[next].cost) {
        const spot = this.findSpot(next);
        if (spot) { g.placeBuilding(me, next, spot.x, spot.z); this.buildDelay = this.diff.buildDelay; }
      }
    }
    // 2. Produktion
    const refineries = this.count('raffinerie');
    const harvesters = this.units(u => u.type === 'sammler').length;
    const reserve = me.construction ? 0 : 400;
    if (harvesters < refineries * 2 && me.credits > me.defs.units.sammler.cost + reserve && this.queued('sammler') === 0) g.enqueue(me, 'sammler');
    const army = this.units(u => !!u.weapon);
    if (army.length < 40) {
      for (const b of g.buildings) {
        if (b.owner !== me || b.isConstructing || b.queue.length >= 2) continue;
        let pick = null;
        if (b.type === 'kaserne') pick = Math.random() < 0.6 ? 'schuetze' : 'panzerjaeger';
        if (b.type === 'fahrzeugwerk') { const r = Math.random(); pick = r < 0.6 ? 'kampfpanzer' : r < 0.8 ? 'raketenwerfer' : 'spaehwagen'; }
        if (pick && me.credits > me.defs.units[pick].cost + reserve) g.enqueue(me, pick);
      }
    }
    // 3. Angriff
    for (const u of [...this.attackers]) if (u.dead) this.attackers.delete(u);
    for (const u of [...this.defenders]) if (u.dead) this.defenders.delete(u);
    const home = army.filter(u => !this.attackers.has(u));
    if (home.length >= this.waveSize && g.time >= (this.diff.firstAttack || 0)) {
      const target = this.pickTarget();
      if (target) {
        home.forEach(u => { this.attackers.add(u); this.defenders.delete(u); });
        g.issueMove(home, target.pos.x, target.pos.z, true);
        this.waveSize += this.diff.waveGrow;
      }
    }
    // Angreifer ohne Aufgabe suchen sich das nächste Ziel
    const idle = [...this.attackers].filter(u => !u.order && !u.target);
    if (idle.length) {
      const target = this.pickTarget(idle[0].pos);
      if (target) g.issueMove(idle, target.pos.x, target.pos.z, true);
    }
    // Verteidiger kehren zum Sammelpunkt zurück
    for (const u of home) {
      if (!u.order && !u.target && Math.hypot(u.pos.x - this.gather.x, u.pos.z - this.gather.z) > 22) {
        u.moveTo(this.gather.x + (Math.random() - 0.5) * 10, this.gather.z + (Math.random() - 0.5) * 10, true);
      }
    }
    // 4. Spezialwaffe
    if (g.specialReady(me) && this.specialDelay <= 0 && g.time >= (this.diff.firstAttack || 0)) {
      const t = this.pickStrikeTarget();
      if (t) { g.useSpecial(me, t.x, t.z); this.specialDelay = 20 + Math.random() * 30; }
    }
  }

  queued(type) {
    let n = 0;
    for (const b of this.game.buildings) if (b.owner === this.me) n += b.queue.filter(t => t === type).length;
    return n;
  }

  nextBuilding() {
    const g = this.game, me = this.me;
    // Bei Strommangel zuerst ein Kraftwerk
    if (me.power.used + 30 > me.power.made) return 'kraftwerk';
    const have = {};
    for (const type of BUILD_ORDER) {
      have[type] = (have[type] || 0) + 1;
      if (this.count(type) < have[type]) {
        if (!g.requirementsMet(me, type)) continue;
        return type;
      }
    }
    return Math.random() < 0.5 ? 'geschuetzturm' : 'kraftwerk';
  }

  findSpot(type) {
    const g = this.game, d = this.me.defs.buildings[type];
    const hq = g.buildings.find(b => b.owner === this.me && b.type === 'hq') || g.buildings.find(b => b.owner === this.me);
    if (!hq) return null;
    const c = g.nav.toCell(hq.pos.x, hq.pos.z);
    // Türme Richtung Gegner, alles andere rund um das Hauptquartier
    const toFoe = Math.atan2(this.foe.base.z - hq.pos.z, this.foe.base.x - hq.pos.x);
    for (let tries = 0; tries < 80; tries++) {
      const ring = 6 + Math.floor(tries / 10) * 1.5 + (type === 'geschuetzturm' ? 5 : 0);
      const a = type === 'geschuetzturm' ? toFoe + (Math.random() - 0.5) * 1.6 : Math.random() * Math.PI * 2;
      const x = Math.round(c.x + Math.cos(a) * ring - d.w / 2), z = Math.round(c.z + Math.sin(a) * ring - d.h / 2);
      if (x < 4 || z < 4 || x + d.w > MAP.n - 4 || z + d.h > MAP.n - 4) continue;
      if (g.canPlace(this.me, type, x, z)) return { x, z };
    }
    return null;
  }

  pickTarget(from = this.me.base) {
    const g = this.game;
    let best = null, bd = Infinity;
    for (const b of g.buildings) {
      if (b.owner !== this.foe) continue;
      const d = Math.hypot(b.pos.x - from.x, b.pos.z - from.z) - (b.weapon ? 0 : 10);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  pickStrikeTarget() {
    const g = this.game;
    let best = null, bestScore = 0;
    const cands = [...g.buildings.filter(b => b.owner === this.foe), ...g.units.filter(u => u.owner === this.foe && u.weapon)];
    for (const c of cands) {
      let score = 0;
      for (const o of cands) {
        const d = Math.hypot(o.pos.x - c.pos.x, o.pos.z - c.pos.z);
        if (d < 12) score += o.isBuilding ? 3 : 1;
      }
      if (score > bestScore) { bestScore = score; best = c; }
    }
    return best ? { x: best.pos.x, z: best.pos.z } : null;
  }

  onUnitBuilt(u) {
    if (!u.weapon) return;
    this.defenders.add(u);
    u.moveTo(this.gather.x + (Math.random() - 0.5) * 10, this.gather.z + (Math.random() - 0.5) * 10, true);
  }

  onAttacked(target, attacker) {
    const g = this.game;
    if (this.lastDefense && g.time - this.lastDefense < 3) return;
    const nearBase = Math.hypot(target.pos.x - this.me.base.x, target.pos.z - this.me.base.z) < 50;
    if (!nearBase && target.type !== 'sammler') return;
    this.lastDefense = g.time;
    const helpers = g.units.filter(u => u.owner === this.me && u.weapon && !this.attackers.has(u) &&
      Math.hypot(u.pos.x - target.pos.x, u.pos.z - target.pos.z) < 60);
    for (const u of helpers) if (!u.target) u.attack(attacker);
  }
}
