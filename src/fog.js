// Nebel des Krieges: welche Rasterzellen sieht der Spieler gerade, welche hat er schon erkundet?
import * as THREE from 'three';
import { MAP } from './config.js';

const N = MAP.n;
const data = new Uint8Array(N * N * 4).fill(30);
const fogTex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
fogTex.magFilter = THREE.LinearFilter;
fogTex.minFilter = THREE.LinearFilter;
fogTex.needsUpdate = true;
const shared = { uFogTex: { value: fogTex } };

// Hängt den Nebel an ein Material: Farbe wird je nach Sichtbarkeit abgedunkelt.
export function fogPatch(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFogTex = shared.uFogTex;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFogUv;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 fogWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          fogWp = instanceMatrix * fogWp;
        #endif
        fogWp = modelMatrix * fogWp;
        vFogUv = (fogWp.xz + ${MAP.half.toFixed(1)}) / ${MAP.size.toFixed(1)};`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uFogTex;\nvarying vec2 vFogUv;')
      .replace('#include <dithering_fragment>', `float fogV = texture2D(uFogTex, vFogUv).r;
        gl_FragColor.rgb *= fogV;
        #include <dithering_fragment>`);
  };
  material.customProgramCacheKey = () => 'fog';
  return material;
}

// Für Vorschaubilder: alles hell
export function setFogAll(v) {
  data.fill(v);
  fogTex.needsUpdate = true;
}

export class FogOfWar {
  constructor() {
    this.visible = new Uint8Array(N * N);
    this.explored = new Uint8Array(N * N);
    this.level = new Float32Array(N * N).fill(30);
    this.timer = 0;
    this.enabled = true;
  }

  cellOf(x, z) {
    const cx = Math.floor((x + MAP.half) / MAP.cell), cz = Math.floor((z + MAP.half) / MAP.cell);
    if (cx < 0 || cz < 0 || cx >= N || cz >= N) return -1;
    return cz * N + cx;
  }

  isVisible(x, z) {
    if (!this.enabled) return true;
    const c = this.cellOf(x, z);
    return c >= 0 && this.visible[c] === 1;
  }
  isExplored(x, z) {
    if (!this.enabled) return true;
    const c = this.cellOf(x, z);
    return c >= 0 && this.explored[c] === 1;
  }

  // sources: [{x, z, sight}]
  recompute(sources) {
    this.visible.fill(0);
    for (const s of sources) {
      const r = s.sight / MAP.cell;
      const cx = (s.x + MAP.half) / MAP.cell, cz = (s.z + MAP.half) / MAP.cell;
      const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(N - 1, Math.ceil(cx + r));
      const z0 = Math.max(0, Math.floor(cz - r)), z1 = Math.min(N - 1, Math.ceil(cz + r));
      const r2 = r * r;
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const dx = x + 0.5 - cx, dz = z + 0.5 - cz;
          if (dx * dx + dz * dz <= r2) { const i = z * N + x; this.visible[i] = 1; this.explored[i] = 1; }
        }
      }
    }
  }

  // Weiche Übergänge im Bild
  updateTexture(dt) {
    const k = Math.min(1, dt * 6);
    for (let i = 0; i < N * N; i++) {
      const target = !this.enabled || this.visible[i] ? 255 : this.explored[i] ? 120 : 28;
      const v = this.level[i] + (target - this.level[i]) * k;
      this.level[i] = v;
      const b = v | 0;
      data[i * 4] = b; data[i * 4 + 1] = b; data[i * 4 + 2] = b; data[i * 4 + 3] = 255;
    }
    fogTex.needsUpdate = true;
  }
}
