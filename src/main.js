// Startpunkt: Grafik einrichten, Spiel erzeugen, Hauptschleife.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Game } from './game.js';
import { CameraRig, Input } from './input.js';
import { UI, makeThumbnails } from './ui.js';
import { Audio } from './audio.js';
import { DIFFICULTY, UNITS, BUILDINGS } from './config.js';

const $ = (s) => document.querySelector(s);
const mobile = matchMedia('(pointer: coarse)').matches;
const small = Math.min(innerWidth, innerHeight) < 600;

const canvas = $('#game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const sky = new THREE.Color(0xa9bccb);
scene.background = sky;
scene.fog = new THREE.Fog(sky, 170, 380);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;

scene.add(new THREE.HemisphereLight(0xcfe0f0, 0x5a4a36, 0.85));
const sun = new THREE.DirectionalLight(0xfff0d8, 3.6);
sun.castShadow = true;
sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.6;
scene.add(sun, sun.target);

const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 1, 900);
const rig = new CameraRig(camera);
const audio = new Audio();

const thumbs = makeThumbnails(0x3d8bff);
const game = new Game(scene, audio, { difficulty: 'normal' });
const ui = new UI(game, rig, thumbs);
const input = new Input(game, rig, renderer, ui);
ui.attach(input);

let state = 'menu'; // menu | play | pause | over
rig.jumpTo(0, 10);
rig.distGoal = rig.dist = 120;
game.fog.enabled = false; // im Menü die ganze Karte zeigen

function onResize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', onResize);

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('hidden', s.id !== id));
  $('#overlay').classList.toggle('show', !!id);
}

$('#btn-start').addEventListener('click', () => {
  audio.unlock();
  const diff = document.querySelector('input[name="diff"]:checked')?.value || 'normal';
  game.difficulty = DIFFICULTY[diff];
  game.ai.diff = DIFFICULTY[diff];
  game.ai.waveSize = DIFFICULTY[diff].firstWave;
  game.fog.enabled = true;
  const base = game.player.base;
  rig.jumpTo(base.x + 4, base.z - 4);
  rig.distGoal = mobile ? 62 : 72;
  state = 'play';
  showScreen(null);
  ui.toast('Baue zuerst ein Kraftwerk, dann eine Raffinerie.', 'info');
});
ui.onAction('pause', () => { if (state === 'play') { state = 'pause'; showScreen('screen-pause'); } });
$('#btn-resume').addEventListener('click', () => { state = 'play'; showScreen(null); });
$('#btn-sound').addEventListener('click', (e) => { audio.enabled = !audio.enabled; e.target.textContent = `Ton: ${audio.enabled ? 'an' : 'aus'}`; });
$('#btn-fullscreen').addEventListener('click', () => {
  const el = document.documentElement;
  if (document.fullscreenElement) document.exitFullscreen?.();
  else (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el);
});
$('#btn-restart').addEventListener('click', () => location.reload());
$('#btn-again').addEventListener('click', () => location.reload());
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state === 'pause') { state = 'play'; showScreen(null); }
  else if ((e.key === 'p' || e.key === 'F10') && state === 'play') { state = 'pause'; showScreen('screen-pause'); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') { state = 'pause'; showScreen('screen-pause'); } });

game.on('over', (result) => {
  setTimeout(() => {
    state = 'over';
    $('#end-title').textContent = result === 'win' ? 'Sieg!' : 'Niederlage';
    $('#end-sub').textContent = result === 'win' ? 'Alle feindlichen Gebäude wurden zerstört.' : 'Deine Basis ist gefallen.';
    const p = game.player, e = game.enemy;
    const m = Math.floor(game.time / 60), s = Math.floor(game.time % 60);
    $('#end-stats').innerHTML = `<span class="h"></span><span class="h">Du</span><span class="h">Gegner</span>
      <span>Zerstört</span><span>${p.stats.killed}</span><span>${e.stats.killed}</span>
      <span>Verloren</span><span>${p.stats.lost}</span><span>${e.stats.lost}</span>
      <span>Gebaut</span><span>${p.stats.built}</span><span>${e.stats.built}</span>
      <span>Spielzeit</span><span>${m}:${String(s).padStart(2, '0')}</span><span></span>`;
    showScreen('screen-end');
  }, 2500);
});

// Zum Testen und Ausprobieren in der Browser-Konsole
window.eisenfront = { game, input, rig, UNITS, BUILDINGS };

let last = performance.now();
let menuAngle = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state === 'menu') {
    menuAngle += dt * 0.05;
    rig.yawGoal = menuAngle;
    game.update(dt * 0.0001);
  } else if (state === 'play' || state === 'over') {
    game.update(dt);
  }
  if (state !== 'pause') input.update(dt);
  rig.update(dt, game.effects.shakeAmount * 0.8);
  // Schatten folgen der Kamera
  const t = rig.target;
  const ext = Math.min(110, rig.dist * 0.95 + 20);
  sun.position.set(t.x + 50, t.y + 90, t.z + 35);
  sun.target.position.copy(t);
  const sc = sun.shadow.camera;
  if (sc.right !== ext) { sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 10; sc.far = 260; sc.updateProjectionMatrix(); }
  // Lebensbalken
  for (const u of game.units) u.updateBar(camera, game.isVisibleToPlayer(u) && state !== 'menu');
  for (const b of game.buildings) b.updateBar(camera, (b.owner.isPlayer || b.seenByPlayer) && state !== 'menu');
  game.effects.setScale(renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360)) / renderer.getPixelRatio() * renderer.getPixelRatio());
  audio.setListener(t.x, t.z, rig.dist);
  if (state !== 'menu') ui.update(dt);
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
$('#loading').classList.add('done');

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
