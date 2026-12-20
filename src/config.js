// Alle Spielwerte an einem Ort. Hier kann man das Spiel ausbalancieren.

export const MAP = {
  size: 192,        // Kantenlänge der Karte in Metern
  cell: 2,          // Größe einer Rasterzelle (Wegfindung, Bauen, Nebel)
  waterLevel: -1.2,
};
MAP.half = MAP.size / 2;
MAP.n = MAP.size / MAP.cell;

export const FACTIONS = {
  nordwacht: { name: 'Nordwacht-Allianz', color: 0x3d8bff, css: '#3d8bff' },
  stahlpakt: { name: 'Stahlpakt', color: 0xe04a3a, css: '#e04a3a' },
  // Dritte Fraktion ist geplant (Sturmbrigaden) und kommt in einem späteren Schritt.
};

// Waffen: dmg = Grundschaden, vs = Faktor gegen Infanterie / Fahrzeuge / Gebäude
export const WEAPONS = {
  gewehr:   { dmg: 9,  range: 18, cooldown: 0.8, projectile: 'bullet', speed: 140, vs: { inf: 1.0, veh: 0.2, bld: 0.25 }, sound: 'rifle' },
  mg:       { dmg: 7,  range: 20, cooldown: 0.22, projectile: 'bullet', speed: 150, vs: { inf: 1.0, veh: 0.3, bld: 0.25 }, sound: 'mg' },
  rakete:   { dmg: 70, range: 24, cooldown: 2.6, projectile: 'rocket', speed: 38, vs: { inf: 0.25, veh: 1.0, bld: 0.7 }, sound: 'rocket' },
  kanone:   { dmg: 80, range: 25, cooldown: 2.4, projectile: 'shell', speed: 85, splash: 2.2, vs: { inf: 0.5, veh: 1.0, bld: 0.9 }, sound: 'cannon' },
  salve:    { dmg: 40, range: 52, minRange: 12, cooldown: 8, burst: 4, burstGap: 0.25, projectile: 'artillery', speed: 34, splash: 5, spread: 3, vs: { inf: 1.0, veh: 0.7, bld: 1.0 }, sound: 'rocket' },
  turmmg:   { dmg: 14, range: 26, cooldown: 0.3, projectile: 'bullet', speed: 150, vs: { inf: 1.0, veh: 0.45, bld: 0.3 }, sound: 'mg' },
};

export const UNITS = {
  schuetze: {
    name: 'Schütze', desc: 'Günstige Infanterie gegen Infanterie',
    cost: 100, time: 5, hp: 110, speed: 4.6, radius: 0.6, sight: 24, armor: 'inf',
    weapon: 'gewehr', from: 'kaserne', kind: 'infantry',
  },
  panzerjaeger: {
    name: 'Panzerjäger', desc: 'Infanterie mit Raketen gegen Fahrzeuge',
    cost: 250, time: 8, hp: 90, speed: 4.2, radius: 0.6, sight: 26, armor: 'inf',
    weapon: 'rakete', from: 'kaserne', kind: 'infantry',
  },
  spaehwagen: {
    name: 'Spähwagen', desc: 'Schnell, weite Sicht, MG',
    cost: 400, time: 8, hp: 240, speed: 11, radius: 1.5, sight: 36, armor: 'veh', turn: 4.5,
    weapon: 'mg', from: 'fahrzeugwerk', kind: 'vehicle', model: 'jeep',
  },
  kampfpanzer: {
    name: 'Kampfpanzer', desc: 'Starke Panzerung, Kanone',
    cost: 800, time: 14, hp: 650, speed: 6.2, radius: 2.0, sight: 28, armor: 'veh', turn: 1.8,
    weapon: 'kanone', from: 'fahrzeugwerk', kind: 'vehicle', model: 'tank',
  },
  raketenwerfer: {
    name: 'Raketenwerfer', desc: 'Artillerie mit großer Reichweite, schwach im Nahkampf',
    cost: 900, time: 16, hp: 260, speed: 5.6, radius: 1.9, sight: 26, armor: 'veh', turn: 1.6,
    weapon: 'salve', from: 'fahrzeugwerk', kind: 'vehicle', model: 'mlrs',
  },
  sammler: {
    name: 'Sammler', desc: 'Fördert Erz und bringt es zur Raffinerie',
    cost: 600, time: 12, hp: 550, speed: 5.2, radius: 1.9, sight: 18, armor: 'veh', turn: 2.0,
    from: 'hq', kind: 'vehicle', model: 'harvester', capacity: 250,
  },
};

// w/h = Größe in Rasterzellen (eine Zelle = 2 m)
export const BUILDINGS = {
  hq: {
    name: 'Hauptquartier', desc: 'Herz der Basis. Baut Sammler.',
    cost: 3000, time: 30, hp: 3200, w: 5, h: 5, sight: 30, power: 20, buildable: false,
  },
  kraftwerk: {
    name: 'Kraftwerk', desc: 'Liefert Strom (+100)',
    cost: 500, time: 9, hp: 900, w: 3, h: 3, sight: 14, power: 100,
  },
  raffinerie: {
    name: 'Raffinerie', desc: 'Nimmt Erz an. Mit kostenlosem Sammler.',
    cost: 1400, time: 14, hp: 1500, w: 4, h: 4, sight: 16, power: -30, requires: ['kraftwerk'],
  },
  kaserne: {
    name: 'Kaserne', desc: 'Bildet Infanterie aus',
    cost: 500, time: 10, hp: 1100, w: 3, h: 3, sight: 16, power: -20, requires: ['kraftwerk'],
  },
  fahrzeugwerk: {
    name: 'Fahrzeugwerk', desc: 'Baut Fahrzeuge und Panzer',
    cost: 1800, time: 18, hp: 1900, w: 5, h: 4, sight: 16, power: -40, requires: ['raffinerie'],
  },
  geschuetzturm: {
    name: 'MG-Stellung', desc: 'Verteidigung gegen Infanterie und leichte Fahrzeuge',
    cost: 600, time: 10, hp: 1000, w: 2, h: 2, sight: 28, power: -25, requires: ['kaserne'], weapon: 'turmmg',
  },
};

export const SPECIAL = {
  artillerie: {
    name: 'Artillerieschlag', cooldown: 150, firstReady: 75,
    shells: 14, duration: 3.5, radius: 11, dmg: 140, splash: 5,
    requires: 'hq',
  },
};

export const START = { credits: 4000 };

// Tempo-Regler: kleiner = schneller fertig (1 = ursprüngliche Bauzeiten)
export const TIMING = { buildings: 0.55, units: 0.6 };

export const DIFFICULTY = {
  leicht: { name: 'Leicht', firstAttack: 420, income: 0.8, firstWave: 6, waveGrow: 1, think: 3.0, buildDelay: 10 },
  normal: { name: 'Normal', firstAttack: 300, income: 1.0, firstWave: 7, waveGrow: 2, think: 2.0, buildDelay: 5 },
  schwer: { name: 'Schwer', firstAttack: 180, income: 1.35, firstWave: 8, waveGrow: 3, think: 1.2, buildDelay: 2 },
};
