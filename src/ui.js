// Bedienoberfläche: Leisten, Bau-Menü, Minikarte, Meldungen.
import * as THREE from 'three';
import { UNITS, BUILDINGS, MAP } from './config.js';
import { flagUrl } from './flags.js';
import { buildUnitModel, buildBuildingModel, teamMaterials } from './models.js';
import { setFogAll } from './fog.js';
import { heightAt, ORE_FIELDS } from './terrain.js';

const $ = (s) => document.querySelector(s);
const BUILD_LIST = ['kraftwerk', 'raffinerie', 'kaserne', 'fahrzeugwerk', 'geschuetzturm'];
const UNIT_LIST = ['schuetze', 'panzerjaeger', 'spaehwagen', 'kampfpanzer', 'raketenwerfer', 'sammler'];

// Vorschaubilder der Modelle einmalig rendern
export function makeThumbnails(color, flagCode) {
  const out = {};
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 160;
  let r;
  try {
    r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch { return out; }
  r.toneMapping = THREE.ACESFilmicToneMapping;
  setFogAll(255);
  const M = teamMaterials(color, flagCode);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdde8ff, 0x554433, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.6); sun.position.set(5, 10, 7); scene.add(sun);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  const render = (obj, size, key) => {
    scene.add(obj);
    const d = size * 2.2;
    cam.position.set(d * 0.8, d * 0.62, d * 1.0);
    cam.lookAt(0, size * 0.25, 0);
    r.setClearColor(0x000000, 0);
    r.render(scene, cam);
    out[key] = canvas.toDataURL();
    scene.remove(obj);
  };
  for (const t of UNIT_LIST) {
    const p = buildUnitModel(t, M);
    p.root.rotation.y = -0.5;
    render(p.root, UNITS[t].kind === 'infantry' ? 1.6 : 3.6, t);
  }
  for (const t of BUILD_LIST.concat('hq')) {
    const d = BUILDINGS[t];
    const p = buildBuildingModel(t, M, d.w * MAP.cell, d.h * MAP.cell);
    render(p.root, Math.max(d.w, d.h) * MAP.cell * 0.65, t);
  }
  r.dispose();
  r.forceContextLoss?.();
  return out;
}

class Minimap {
  constructor(canvas, game, input, rig) {
    this.c = canvas; this.g = canvas.getContext('2d');
    this.game = game; this.input = input; this.rig = rig;
    this.pings = [];
    this.bg = document.createElement('canvas');
    const N = MAP.n;
    this.bg.width = this.bg.height = N;
    const bg = this.bg.getContext('2d');
    const img = bg.createImageData(N, N);
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const w = game.nav.toWorld(x, z);
      const h = heightAt(w.x, w.z);
      let col;
      if (h < MAP.waterLevel) col = [50, 95, 120];
      else if (game.nav.static[z * N + x]) col = [95, 92, 84];
      else { const k = Math.max(0, Math.min(1, (h + 2) / 12)); col = [74 + k * 40, 98 + k * 25, 56 + k * 20]; }
      const i = (z * N + x) * 4;
      img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]; img.data[i + 3] = 255;
    }
    bg.putImageData(img, 0, 0);
    this.fogC = document.createElement('canvas'); this.fogC.width = this.fogC.height = N;
    this.fogImg = this.fogC.getContext('2d').createImageData(N, N);
    this.bind();
  }
  toWorld(e) {
    const r = this.c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * MAP.size - MAP.half, z: ((e.clientY - r.top) / r.height) * MAP.size - MAP.half };
  }
  bind() {
    let down = false;
    this.c.addEventListener('contextmenu', e => e.preventDefault());
    this.c.addEventListener('pointerdown', e => {
      e.stopPropagation();
      const w = this.toWorld(e);
      if (e.button === 2) {
        const units = this.input.ownUnits();
        if (units.length) this.game.issueMove(units, w.x, w.z, this.input.mode?.type === 'attackMove');
        return;
      }
      down = true; this.c.setPointerCapture(e.pointerId);
      this.rig.moveTo(w.x, w.z);
    });
    this.c.addEventListener('pointermove', e => { if (down) { const w = this.toWorld(e); this.rig.moveTo(w.x, w.z); } });
    this.c.addEventListener('pointerup', () => { down = false; });
  }
  ping(pos) { this.pings.push({ x: pos.x, z: pos.z, t: 0 }); }
  draw(dt) {
    const c = this.c, g = this.g, game = this.game;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(c.clientWidth * dpr), H = Math.round(c.clientHeight * dpr);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    g.imageSmoothingEnabled = true;
    g.drawImage(this.bg, 0, 0, W, H);
    const s = W / MAP.size;
    const P = (x, z) => [(x + MAP.half) * s, (z + MAP.half) * s];
    g.fillStyle = '#d8a440';
    for (const f of ORE_FIELDS) {
      const left = game.terrain.oreNodes.filter(n => n.field === f && n.amount > 0).length;
      if (!left || !game.fog.isExplored(f.x, f.z)) continue;
      const [x, y] = P(f.x, f.z); g.beginPath(); g.arc(x, y, 3.5 * s * (0.4 + left / 22), 0, 6.28); g.fill();
    }
    for (const b of game.buildings) {
      if (!b.owner.isPlayer && !b.seenByPlayer && game.fog.enabled) continue;
      g.fillStyle = b.owner.css;
      const [x, y] = P(b.pos.x - b.sizeX / 2, b.pos.z - b.sizeZ / 2);
      g.fillRect(x, y, b.sizeX * s, b.sizeZ * s);
    }
    for (const u of game.units) {
      if (!u.owner.isPlayer && !game.isVisibleToPlayer(u)) continue;
      g.fillStyle = u.selected ? '#ffffff' : u.owner.css;
      const [x, y] = P(u.pos.x, u.pos.z);
      const r = (u.isInfantry ? 1.6 : 2.4) * dpr;
      g.fillRect(x - r / 2, y - r / 2, r, r);
    }
    // Nebel
    if (game.fog.enabled) {
      const fd = this.fogImg.data, ex = game.fog.explored, vi = game.fog.visible;
      for (let i = 0; i < ex.length; i++) { fd[i * 4 + 3] = vi[i] ? 0 : ex[i] ? 120 : 235; }
      this.fogC.getContext('2d').putImageData(this.fogImg, 0, 0);
      g.drawImage(this.fogC, 0, 0, W, H);
    }
    // Sichtbereich der Kamera
    const corners = [[0, 0], [innerWidth, 0], [innerWidth, innerHeight], [0, innerHeight]].map(([x, y]) => this.input.groundAt(x, y));
    if (corners.every(Boolean)) {
      g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 1.2 * dpr;
      g.beginPath();
      corners.forEach((p, i) => { const [x, y] = P(p.x, p.z); i ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.closePath(); g.stroke();
    }
    this.pings = this.pings.filter(p => {
      p.t += dt;
      const [x, y] = P(p.x, p.z);
      g.strokeStyle = `rgba(255,70,50,${1 - p.t / 3})`; g.lineWidth = 2 * dpr;
      g.beginPath(); g.arc(x, y, (4 + (p.t % 1) * 14) * dpr, 0, 6.28); g.stroke();
      return p.t < 3;
    });
  }
}

export class UI {
  constructor(game, rig, thumbs) {
    this.game = game; this.rig = rig; this.thumbs = thumbs;
    this.addMode = false;
    this.edgeScroll = matchMedia('(pointer: fine)').matches;
    this.tab = 'bauen';
    this.selection = [];
    this.timer = 0;
    this.shownCredits = game.player.credits;
    this.buttons = {};
  }

  attach(input) {
    this.input = input;
    const g = this.game;
    this.minimap = new Minimap($('#minimap'), g, input, this.rig);
    const nat = $('#nation');
    nat.innerHTML = `<img src="${flagUrl(g.player.nation.code)}" alt=""><span>${g.player.nation.name}</span>`;
    nat.title = `${g.player.nation.bonus}: ${g.player.nation.text} – Gegner: ${g.enemy.name}`;
    this.buildButtons();
    document.querySelectorAll('#tabs button').forEach(b => b.addEventListener('click', () => this.setTab(b.dataset.tab)));
    $('#btn-special').addEventListener('click', () => {
      if (!g.specialReady(g.player)) { this.toast(g.has(g.player, 'hq') ? 'Artillerieschlag lädt noch' : 'Hauptquartier benötigt', 'bad'); return; }
      input.setMode(input.mode?.type === 'special' ? null : { type: 'special' });
    });
    $('#btn-pause').addEventListener('click', () => this.emit('pause'));
    $('#btn-build-toggle').addEventListener('click', () => document.body.classList.toggle('panel-open'));
    $('#act-stop').addEventListener('click', () => input.ownUnits().forEach(u => u.stop()));
    $('#act-amove').addEventListener('click', () => input.setMode(input.mode?.type === 'attackMove' ? null : { type: 'attackMove' }));
    $('#act-sell').addEventListener('click', () => { const b = input.selectedBuilding(); if (b) { g.sell(b); input.clearSelection(); } });
    $('#act-rally').addEventListener('click', () => input.setMode({ type: 'rally' }));
    $('#act-army').addEventListener('click', () => input.selectAllArmy());
    $('#act-box').addEventListener('click', () => this.setBoxMode(!input.boxMode));
    $('#act-clear').addEventListener('click', () => input.clearSelection());
    $('#act-home').addEventListener('click', () => { const hq = g.buildings.find(b => b.owner.isPlayer && b.type === 'hq') || g.buildings.find(b => b.owner.isPlayer); if (hq) this.rig.moveTo(hq.pos.x, hq.pos.z); });
    $('#hint-cancel').addEventListener('click', () => input.setMode(null));
    $('#hint-ok').addEventListener('click', () => { if (input.mode?.type === 'place') input.tryPlace(); });
    g.on('notify', (text, kind, pos) => { this.toast(text, kind); if (pos) this.minimap.ping(pos); });
    g.on('changed', () => this.refresh(true));
    this.refresh(true);
  }

  emit(name) { this.handlers?.[name]?.(); }
  onAction(name, fn) { (this.handlers ||= {})[name] = fn; }

  setBoxMode(on) {
    this.input.boxMode = on;
    $('#act-box').classList.toggle('active', on);
    if (on) this.toast('Ziehe mit dem Finger einen Rahmen um deine Einheiten');
  }

  setTab(t) {
    this.tab = t;
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
    document.querySelectorAll('.grid').forEach(gr => gr.classList.toggle('hidden', gr.dataset.tab !== t));
  }

  buildButtons() {
    const g = this.game, input = this.input;
    const make = (list, container, isUnit) => {
      for (const t of list) {
        const def = isUnit ? g.player.defs.units[t] : g.player.defs.buildings[t];
        const b = document.createElement('button');
        b.className = 'item';
        b.innerHTML = `<img src="${this.thumbs[t] || ''}" alt=""><span class="nm">${def.name}</span><span class="cost">${def.cost}</span><span class="badge"></span><span class="prog"></span><span class="lock"></span>`;
        b.title = def.desc;
        let pressTimer = null, longPressed = false;
        b.addEventListener('pointerdown', (e) => {
          g.audio.unlock();
          longPressed = false;
          if (isUnit && e.pointerType === 'touch') pressTimer = setTimeout(() => { longPressed = true; if (g.dequeue(g.player, t)) { g.audio.play('ui'); navigator.vibrate?.(20); } this.refresh(); }, 500);
        });
        b.addEventListener('pointerup', () => clearTimeout(pressTimer));
        b.addEventListener('pointerleave', () => clearTimeout(pressTimer));
        b.addEventListener('contextmenu', (e) => { e.preventDefault(); if (isUnit && g.dequeue(g.player, t)) g.audio.play('ui'); this.refresh(); });
        b.addEventListener('click', () => {
          if (longPressed) return;
          if (isUnit) {
            const r = g.enqueue(g.player, t);
            if (r === true) g.audio.play('ui');
            else { g.audio.play('error'); this.toast({ money: 'Nicht genug Credits', req: `Benötigt ${BUILDINGS[def.from].name}`, full: 'Warteschlange voll' }[r], 'bad'); }
          } else {
            const p = g.player;
            if (p.construction) { g.audio.play('error'); this.toast('Es wird bereits ein Gebäude errichtet', 'bad'); return; }
            const miss = g.missingRequirement(p, t);
            if (miss) { g.audio.play('error'); this.toast(`Benötigt ${miss}`, 'bad'); return; }
            if (p.credits < def.cost) { g.audio.play('error'); this.toast('Nicht genug Credits', 'bad'); return; }
            g.audio.play('ui');
            input.setMode({ type: 'place', building: t });
            if (innerWidth < 760) document.body.classList.remove('panel-open');
          }
          this.refresh();
        });
        container.appendChild(b);
        this.buttons[t] = { el: b, isUnit, def };
      }
    };
    make(BUILD_LIST, $('#grid-bauen'), false);
    make(UNIT_LIST, $('#grid-truppen'), true);
  }

  refresh() {
    const g = this.game, p = g.player;
    for (const [t, btn] of Object.entries(this.buttons)) {
      const el = btn.el;
      let locked = null, prog = 0, badge = '';
      if (btn.isUnit) {
        if (!g.producersFor(p, t).length) locked = BUILDINGS[btn.def.from].name;
        const q = g.queueInfo(p, t);
        if (q.count) badge = q.count;
        prog = q.progress;
      } else {
        locked = g.missingRequirement(p, t);
        if (p.construction && p.construction.type === t) { prog = p.construction.progress; badge = '⚒'; }
        else if (p.construction) el.classList.add('busy');
        if (!p.construction) el.classList.remove('busy');
        const n = g.buildings.filter(b => b.owner === p && b.type === t && !b.isConstructing).length;
        if (!badge && n) badge = '×' + n;
      }
      el.classList.toggle('locked', !!locked);
      el.querySelector('.lock').textContent = locked ? `benötigt ${locked}` : '';
      el.classList.toggle('poor', p.credits < btn.def.cost);
      el.querySelector('.badge').textContent = badge;
      el.querySelector('.prog').style.height = prog > 0 ? `${(1 - prog) * 100}%` : '0';
      el.classList.toggle('working', prog > 0);
    }
  }

  onSelection(sel) {
    this.selection = sel;
    const box = $('#selinfo');
    const own = sel.filter(e => e.owner.isPlayer);
    document.body.classList.toggle('has-units', own.some(e => e.isUnit));
    const b = this.input.selectedBuilding();
    document.body.classList.toggle('has-building', !!b);
    document.body.classList.toggle('has-producer', !!b && ['kaserne', 'fahrzeugwerk', 'hq'].includes(b.type));
    document.body.classList.toggle('can-sell', !!b && b.type !== 'hq');
    if (!sel.length) { box.innerHTML = ''; box.classList.add('empty'); return; }
    box.classList.remove('empty');
    if (sel.length === 1) {
      const e = sel[0];
      const enemy = !e.owner.isPlayer ? ` <span class="enemy">(${e.owner.name})</span>` : '';
      box.innerHTML = `<img src="${this.thumbs[e.type] || ''}"><div><b>${e.def.name}</b>${enemy}<div class="hp"><i></i></div><small class="detail"></small></div>`;
    } else {
      const counts = {};
      for (const e of sel) counts[e.type] = (counts[e.type] || 0) + 1;
      box.innerHTML = Object.entries(counts).map(([t, n]) => `<span class="chip" data-type="${t}"><img src="${this.thumbs[t] || ''}">${n}</span>`).join('');
      box.querySelectorAll('.chip').forEach(c => c.addEventListener('click', () => this.input.select(sel.filter(e => e.type === c.dataset.type))));
    }
    this.updateSelInfo();
  }

  updateSelInfo() {
    if (this.selection.length !== 1) return;
    const e = this.selection[0];
    const box = $('#selinfo');
    const hp = box.querySelector('.hp i');
    if (hp) {
      const r = e.isConstructing ? e.progress : e.hp / e.maxHp;
      hp.style.width = `${Math.max(0, r * 100)}%`;
      hp.style.background = e.isConstructing ? '#ffcc00' : r > 0.6 ? '#4cd964' : r > 0.3 ? '#ffcc00' : '#ff3b30';
    }
    const d = box.querySelector('.detail');
    if (!d) return;
    let txt = e.isConstructing ? `Im Bau: ${Math.round(e.progress * 100)} %` : `${Math.ceil(Math.max(0, e.hp))} / ${e.maxHp}`;
    if (e.type === 'sammler') txt += ` · Ladung ${Math.round(e.load)}/${e.def.capacity}`;
    if (e.isBuilding && e.queue?.length) txt += ` · baut ${UNITS[e.queue[0]].name} (${Math.round(e.prodProgress * 100)} %)`;
    d.textContent = txt;
  }

  onMode(mode) {
    const hint = $('#hint');
    const touch = matchMedia('(pointer: coarse)').matches;
    let text = '';
    if (mode?.type === 'place') text = touch ? `${BUILDINGS[mode.building].name}: Tippe auf einen Bauplatz, dann ✓` : `${BUILDINGS[mode.building].name}: Linksklick zum Bauen · Rechtsklick bricht ab`;
    if (mode?.type === 'special') text = touch ? 'Tippe auf das Ziel für den Artillerieschlag' : 'Ziel für den Artillerieschlag anklicken';
    if (mode?.type === 'attackMove') text = 'Angriffsmarsch: Ziel wählen – Einheiten bekämpfen alles auf dem Weg';
    if (mode?.type === 'rally') text = 'Sammelpunkt: Ziel auf der Karte wählen';
    hint.classList.toggle('show', !!text);
    hint.classList.toggle('placing', mode?.type === 'place' && touch);
    $('#hint-text').textContent = text;
    $('#act-amove').classList.toggle('active', mode?.type === 'attackMove');
    $('#btn-special').classList.toggle('active', mode?.type === 'special');
  }

  unitVoice() { /* Platz für spätere Sprachrückmeldungen */ }

  toast(text, kind = 'info') {
    if (!text) return;
    const t = document.createElement('div');
    t.className = 'toast ' + kind;
    t.textContent = text;
    const box = $('#toasts');
    box.appendChild(t);
    while (box.children.length > 4) box.firstChild.remove();
    setTimeout(() => t.classList.add('out'), 2800);
    setTimeout(() => t.remove(), 3400);
  }

  update(dt) {
    const g = this.game, p = g.player;
    this.shownCredits += (p.credits - this.shownCredits) * Math.min(1, dt * 8);
    $('#credits').textContent = Math.round(this.shownCredits).toLocaleString('de-DE');
    const pw = p.power;
    const powerEl = $('#power');
    powerEl.textContent = `${pw.used} / ${pw.made}`;
    powerEl.parentElement.classList.toggle('low', g.lowPower(p));
    const sp = $('#btn-special');
    const ready = g.specialReady(p);
    sp.classList.toggle('ready', ready);
    const frac = ready ? 1 : Math.max(0, 1 - p.specialTimer / p.defs.special.cooldown);
    sp.style.setProperty('--p', `${frac * 360}deg`);
    $('#special-time').textContent = ready ? 'bereit' : g.has(p, 'hq') ? `${Math.ceil(Math.max(0, p.specialTimer))} s` : '—';
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.25;
      this.refresh();
      this.updateSelInfo();
    }
    this.mapTimer = (this.mapTimer || 0) - dt;
    if (this.mapTimer <= 0) { this.mapTimer = 0.2; this.minimap.draw(0.2); }
  }
}
