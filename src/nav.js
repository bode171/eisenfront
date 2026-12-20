// Wegfindung auf einem Raster (A*-Suche). Jede Zelle ist 2 x 2 Meter.
import { MAP } from './config.js';
import { heightAt } from './terrain.js';

const N = MAP.n;

class Heap {
  constructor() { this.items = []; this.prio = []; }
  get size() { return this.items.length; }
  push(item, p) {
    const it = this.items, pr = this.prio;
    let i = it.length; it.push(item); pr.push(p);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (pr[parent] <= p) break;
      it[i] = it[parent]; pr[i] = pr[parent]; i = parent;
    }
    it[i] = item; pr[i] = p;
  }
  pop() {
    const it = this.items, pr = this.prio;
    const top = it[0];
    const lastI = it.pop(), lastP = pr.pop();
    if (it.length > 0) {
      let i = 0; const n = it.length;
      while (true) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && pr[c + 1] < pr[c]) c++;
        if (pr[c] >= lastP) break;
        it[i] = it[c]; pr[i] = pr[c]; i = c;
      }
      it[i] = lastI; pr[i] = lastP;
    }
    return top;
  }
}

export class NavGrid {
  constructor(terrain) {
    this.static = new Uint8Array(N * N);   // Gelände/Wasser/Bäume
    this.occupied = new Int32Array(N * N); // Gebäude-ID oder 0
    this.cost = new Float32Array(N * N);
    this.g = new Float32Array(N * N);
    this.from = new Int32Array(N * N);
    this.stamp = new Uint32Array(N * N);
    this.closed = new Uint32Array(N * N);
    this.curStamp = 0;

    for (let z = 0; z < N; z++) {
      for (let x = 0; x < N; x++) {
        const wx = -MAP.half + (x + 0.5) * MAP.cell, wz = -MAP.half + (z + 0.5) * MAP.cell;
        const hs = [heightAt(wx - 1, wz - 1), heightAt(wx + 1, wz - 1), heightAt(wx - 1, wz + 1), heightAt(wx + 1, wz + 1), heightAt(wx, wz)];
        const hi = Math.max(...hs), lo = Math.min(...hs);
        let b = 0;
        if (hi - lo > 2.4) b = 1;                       // zu steil
        if (hs[4] < MAP.waterLevel - 0.3) b = 1;        // Wasser
        if (x < 3 || z < 3 || x >= N - 3 || z >= N - 3) b = 1;
        this.static[z * N + x] = b;
      }
    }
    for (const o of terrain.obstacles) this.markCircle(o.x, o.z, o.r);
    this.updateCost();
  }

  markCircle(x, z, r) {
    const c0 = this.toCell(x - r, z - r), c1 = this.toCell(x + r, z + r);
    for (let cz = c0.z; cz <= c1.z; cz++) for (let cx = c0.x; cx <= c1.x; cx++) {
      if (cx < 0 || cz < 0 || cx >= N || cz >= N) continue;
      const w = this.toWorld(cx, cz);
      if (Math.hypot(w.x - x, w.z - z) < r + 0.6) this.static[cz * N + cx] = 1;
    }
  }

  // Zellen neben Hindernissen etwas „teurer“, damit Einheiten nicht an Kanten kleben
  updateCost() {
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      let c = 1;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (this.blocked(x + dx, z + dz)) c = 2.2;
      }
      this.cost[z * N + x] = c;
    }
  }

  toCell(x, z) {
    return { x: Math.floor((x + MAP.half) / MAP.cell), z: Math.floor((z + MAP.half) / MAP.cell) };
  }
  toWorld(cx, cz) {
    return { x: -MAP.half + (cx + 0.5) * MAP.cell, z: -MAP.half + (cz + 0.5) * MAP.cell };
  }
  blocked(cx, cz) {
    if (cx < 0 || cz < 0 || cx >= N || cz >= N) return true;
    const i = cz * N + cx;
    return this.static[i] === 1 || this.occupied[i] !== 0;
  }
  blockedWorld(x, z) { const c = this.toCell(x, z); return this.blocked(c.x, c.z); }

  // Gebäude belegt Zellen (cx, cz = linke obere Zelle)
  setOccupied(cx, cz, w, h, id) {
    for (let z = cz; z < cz + h; z++) for (let x = cx; x < cx + w; x++) {
      if (x >= 0 && z >= 0 && x < N && z < N) this.occupied[z * N + x] = id;
    }
    this.updateCost();
  }

  areaFree(cx, cz, w, h) {
    for (let z = cz; z < cz + h; z++) for (let x = cx; x < cx + w; x++) if (this.blocked(x, z)) return false;
    return true;
  }

  nearestFree(cx, cz, maxR = 12) {
    if (!this.blocked(cx, cz)) return { x: cx, z: cz };
    for (let r = 1; r <= maxR; r++) {
      let best = null, bd = Infinity;
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        if (!this.blocked(cx + dx, cz + dz)) {
          const d = dx * dx + dz * dz;
          if (d < bd) { bd = d; best = { x: cx + dx, z: cz + dz }; }
        }
      }
      if (best) return best;
    }
    return null;
  }

  lineFree(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az);
    const steps = Math.ceil(d / (MAP.cell * 0.35));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const c = this.toCell(ax + (bx - ax) * t, az + (bz - az) * t);
      if (this.blocked(c.x, c.z) || this.cost[c.z * N + c.x] > 1.5) return false;
    }
    return true;
  }

  // Liefert eine Liste von Wegpunkten {x, z}
  findPath(sx, sz, tx, tz) {
    let s = this.toCell(sx, sz);
    let t = this.toCell(tx, tz);
    s = this.nearestFree(s.x, s.z, 4) || s;
    const tFree = this.nearestFree(t.x, t.z, 16);
    if (!tFree) return [];
    const exactTarget = tFree.x === t.x && tFree.z === t.z;
    t = tFree;
    if (this.lineFree(sx, sz, tx, tz) && exactTarget) return [{ x: tx, z: tz }];

    const stamp = ++this.curStamp;
    const start = s.z * N + s.x, goal = t.z * N + t.x;
    const heap = new Heap();
    this.g[start] = 0; this.stamp[start] = stamp; this.from[start] = -1;
    heap.push(start, 0);
    const h = (i) => {
      const dx = Math.abs((i % N) - t.x), dz = Math.abs(((i / N) | 0) - t.z);
      return (dx + dz) + (1.4142 - 2) * Math.min(dx, dz);
    };
    let found = false, iter = 0, bestI = start, bestH = h(start);
    while (heap.size && iter++ < 12000) {
      const cur = heap.pop();
      if (this.closed[cur] === stamp) continue;
      this.closed[cur] = stamp;
      if (cur === goal) { found = true; break; }
      const hc = h(cur);
      if (hc < bestH) { bestH = hc; bestI = cur; }
      const cx = cur % N, cz = (cur / N) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = cx + dx, nz = cz + dz;
        if (this.blocked(nx, nz)) continue;
        if (dx && dz && (this.blocked(cx + dx, cz) || this.blocked(cx, cz + dz))) continue; // keine Ecken schneiden
        const ni = nz * N + nx;
        if (this.closed[ni] === stamp) continue;
        const ng = this.g[cur] + (dx && dz ? 1.4142 : 1) * this.cost[ni];
        if (this.stamp[ni] !== stamp || ng < this.g[ni]) {
          this.stamp[ni] = stamp; this.g[ni] = ng; this.from[ni] = cur;
          heap.push(ni, ng + h(ni));
        }
      }
    }
    let end = found ? goal : bestI;
    const cells = [];
    for (let i = end; i !== -1; i = this.from[i]) { cells.push(i); if (i === start) break; }
    cells.reverse();
    const pts = cells.map(i => this.toWorld(i % N, (i / N) | 0));
    if (found && exactTarget) pts[pts.length - 1] = { x: tx, z: tz };
    // Weg glätten: überflüssige Zwischenpunkte entfernen
    const out = [];
    let ax = sx, az = sz, k = 0;
    while (k < pts.length) {
      let far = k;
      for (let j = pts.length - 1; j > k; j--) {
        if (this.lineFree(ax, az, pts[j].x, pts[j].z)) { far = j; break; }
      }
      out.push(pts[far]);
      ax = pts[far].x; az = pts[far].z;
      k = far + 1;
    }
    return out;
  }
}
