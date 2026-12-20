// Die 19 Staaten der G20 als spielbare Nationen.
// Jede Nation hat eine Teamfarbe, eine Flagge und einen eigenen Vorteil.
import { UNITS, BUILDINGS, WEAPONS, SPECIAL, START, TIMING } from './config.js';

const INF = ['schuetze', 'panzerjaeger'];
const VEH = ['spaehwagen', 'kampfpanzer', 'raketenwerfer', 'sammler'];
const COMBAT_VEH = ['spaehwagen', 'kampfpanzer', 'raketenwerfer'];

export const NATIONS = [
  { code: 'ARG', name: 'Argentinien', color: 0x6cb4e8, bonus: 'Schnelle Verbände', text: 'Fahrzeuge 12 % schneller',
    apply: d => VEH.forEach(t => (d.units[t].speed *= 1.12)) },
  { code: 'AUS', name: 'Australien', color: 0x2a62d8, bonus: 'Weite Aufklärung', text: 'Alle Einheiten sehen 25 % weiter',
    apply: d => Object.values(d.units).forEach(u => (u.sight *= 1.25)) },
  { code: 'BRA', name: 'Brasilien', color: 0x2fa84f, bonus: 'Rohstoffförderung', text: 'Sammler 25 % günstiger und 15 % schneller',
    apply: d => { d.units.sammler.cost = Math.round(d.units.sammler.cost * 0.75); d.units.sammler.speed *= 1.15; } },
  { code: 'CHN', name: 'China', color: 0xd8262c, bonus: 'Massenaufgebot', text: 'Infanterie 20 % günstiger und schneller ausgebildet',
    apply: d => INF.forEach(t => { d.units[t].cost = Math.round(d.units[t].cost * 0.8); d.units[t].time *= 0.8; }) },
  { code: 'DEU', name: 'Deutschland', color: 0xf2c200, bonus: 'Panzertechnik', text: 'Kampfpanzer +15 % Panzerung, +10 % Schaden',
    apply: d => { d.units.kampfpanzer.hp *= 1.15; d.weapons.kanone.dmg *= 1.1; } },
  { code: 'FRA', name: 'Frankreich', color: 0x3d6bf0, bonus: 'Aufklärungsdoktrin', text: 'Spähwagen +25 % Tempo, Sicht und Panzerung',
    apply: d => { const s = d.units.spaehwagen; s.speed *= 1.25; s.sight *= 1.25; s.hp *= 1.25; } },
  { code: 'IND', name: 'Indien', color: 0xff8c1a, bonus: 'Große Reserven', text: '+1500 Start-Credits',
    apply: d => (d.startCredits += 1500) },
  { code: 'IDN', name: 'Indonesien', color: 0xe0404a, bonus: 'Dschungelkämpfer', text: 'Infanterie 18 % schneller und +10 % Lebenspunkte',
    apply: d => INF.forEach(t => { d.units[t].speed *= 1.18; d.units[t].hp *= 1.1; }) },
  { code: 'ITA', name: 'Italien', color: 0x1fa055, bonus: 'Baukunst', text: 'Gebäude 15 % günstiger',
    apply: d => Object.values(d.buildings).forEach(b => (b.cost = Math.round(b.cost * 0.85))) },
  { code: 'JPN', name: 'Japan', color: 0xe8e4dc, bonus: 'Präzisionsfertigung', text: 'Alle Einheiten 15 % schneller produziert',
    apply: d => (d.prod *= 1.15) },
  { code: 'CAN', name: 'Kanada', color: 0xe63a3a, bonus: 'Robuste Logistik', text: 'Sammler laden 30 % mehr und halten mehr aus',
    apply: d => { d.units.sammler.capacity *= 1.3; d.units.sammler.hp *= 1.3; } },
  { code: 'MEX', name: 'Mexiko', color: 0x14904c, bonus: 'Günstige Fahrzeuge', text: 'Kampffahrzeuge 12 % günstiger',
    apply: d => COMBAT_VEH.forEach(t => (d.units[t].cost = Math.round(d.units[t].cost * 0.88))) },
  { code: 'RUS', name: 'Russland', color: 0x3a5fd0, bonus: 'Artillerietradition', text: 'Raketenwerfer +20 % Schaden und Reichweite',
    apply: d => { d.weapons.salve.dmg *= 1.2; d.weapons.salve.range *= 1.2; } },
  { code: 'SAU', name: 'Saudi-Arabien', color: 0x16a05a, bonus: 'Rohstoffreichtum', text: 'Erz bringt 20 % mehr Credits',
    apply: d => (d.income *= 1.2) },
  { code: 'ZAF', name: 'Südafrika', color: 0xf0b400, bonus: 'Minenschutz', text: 'Alle Fahrzeuge +15 % Panzerung',
    apply: d => VEH.forEach(t => (d.units[t].hp *= 1.15)) },
  { code: 'KOR', name: 'Südkorea', color: 0x4a7ae0, bonus: 'Schneller Aufbau', text: 'Gebäude werden 25 % schneller errichtet',
    apply: d => Object.values(d.buildings).forEach(b => (b.time *= 0.75)) },
  { code: 'TUR', name: 'Türkei', color: 0xe8202a, bonus: 'Festungsbau', text: 'MG-Stellung +30 % Lebenspunkte und Schaden',
    apply: d => { d.buildings.geschuetzturm.hp *= 1.3; d.weapons.turmmg.dmg *= 1.3; } },
  { code: 'GBR', name: 'Vereinigtes Königreich', color: 0x2846a8, bonus: 'Elite-Infanterie', text: 'Infanterie +15 % Lebenspunkte und Reichweite',
    apply: d => { INF.forEach(t => (d.units[t].hp *= 1.15)); d.weapons.gewehr.range *= 1.15; d.weapons.rakete.range *= 1.15; } },
  { code: 'USA', name: 'Vereinigte Staaten', color: 0x3c6ad8, bonus: 'Feuerunterstützung', text: 'Artillerieschlag lädt 30 % schneller',
    apply: d => { d.special.cooldown *= 0.7; d.special.firstReady *= 0.7; } },
];

export const nationByCode = (code) => NATIONS.find(n => n.code === code);

const clone = (o) => JSON.parse(JSON.stringify(o));

// Eigene Kopie aller Werte für einen Spieler, mit dem Vorteil seiner Nation
export function nationDefs(nation) {
  const d = {
    units: clone(UNITS), buildings: clone(BUILDINGS), weapons: clone(WEAPONS), special: clone(SPECIAL.artillerie),
    income: 1, prod: 1, startCredits: START.credits,
  };
  for (const u of Object.values(d.units)) u.time *= TIMING.units;
  for (const b of Object.values(d.buildings)) b.time *= TIMING.buildings;
  nation.apply(d);
  for (const u of Object.values(d.units)) u.hp = Math.round(u.hp);
  for (const b of Object.values(d.buildings)) b.hp = Math.round(b.hp);
  return d;
}

// Gegnerfarbe anpassen, wenn sie der eigenen zu ähnlich ist
export function contrastColor(own, other) {
  const dist = (a, b) => Math.hypot(((a >> 16) & 255) - ((b >> 16) & 255), ((a >> 8) & 255) - ((b >> 8) & 255), (a & 255) - (b & 255));
  if (dist(own, other) > 140) return other;
  return [0xe04a3a, 0x3d8bff, 0xf2c200, 0x2fa84f].sort((a, b) => dist(own, b) - dist(own, a))[0];
}
