// Vereinfachte Nationalflaggen, auf eine Zeichenfläche gemalt (Seitenverhältnis 3:2).

function hStripes(g, w, h, cols, weights) {
  weights ||= cols.map(() => 1);
  const total = weights.reduce((a, b) => a + b, 0);
  let y = 0;
  cols.forEach((c, i) => { const hh = (h * weights[i]) / total; g.fillStyle = c; g.fillRect(0, y, w, hh + 0.5); y += hh; });
}
function vStripes(g, w, h, cols, weights) {
  weights ||= cols.map(() => 1);
  const total = weights.reduce((a, b) => a + b, 0);
  let x = 0;
  cols.forEach((c, i) => { const ww = (w * weights[i]) / total; g.fillStyle = c; g.fillRect(x, 0, ww + 0.5, h); x += ww; });
}
function star(g, cx, cy, r, color, rot = -Math.PI / 2, points = 5, inner = 0.4) {
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rr = i % 2 ? r * inner : r;
    const a = rot + (i * Math.PI) / points;
    g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  g.closePath(); g.fill();
}
function circle(g, cx, cy, r, color) { g.fillStyle = color; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); }

function unionJack(g, x, y, w, h) {
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = '#012169'; g.fillRect(x, y, w, h);
  const line = (x0, y0, x1, y1, lw, c) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  const t = h / 5;
  line(x, y, x + w, y + h, t, '#fff'); line(x + w, y, x, y + h, t, '#fff');
  line(x, y, x + w, y + h, t / 2.5, '#C8102E'); line(x + w, y, x, y + h, t / 2.5, '#C8102E');
  g.fillStyle = '#fff'; g.fillRect(x + w / 2 - t * 0.85, y, t * 1.7, h); g.fillRect(x, y + h / 2 - t * 0.85, w, t * 1.7);
  g.fillStyle = '#C8102E'; g.fillRect(x + w / 2 - t / 2, y, t, h); g.fillRect(x, y + h / 2 - t / 2, w, t);
  g.restore();
}

const DRAW = {
  ARG(g, w, h) { hStripes(g, w, h, ['#74ACDF', '#fff', '#74ACDF']); circle(g, w / 2, h / 2, h * 0.1, '#F6B40E'); },
  AUS(g, w, h) {
    g.fillStyle = '#012169'; g.fillRect(0, 0, w, h); unionJack(g, 0, 0, w / 2, h / 2);
    star(g, w * 0.25, h * 0.75, h * 0.11, '#fff', -Math.PI / 2, 7);
    for (const [x, y, r] of [[0.75, 0.25, 0.05], [0.62, 0.5, 0.05], [0.75, 0.82, 0.05], [0.87, 0.42, 0.05], [0.8, 0.55, 0.03]]) star(g, w * x, h * y, h * r, '#fff', -Math.PI / 2, 7);
  },
  BRA(g, w, h) {
    g.fillStyle = '#009C3B'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#FFDF00'; g.beginPath(); g.moveTo(w * 0.08, h / 2); g.lineTo(w / 2, h * 0.1); g.lineTo(w * 0.92, h / 2); g.lineTo(w / 2, h * 0.9); g.closePath(); g.fill();
    circle(g, w / 2, h / 2, h * 0.22, '#002776');
    g.strokeStyle = '#fff'; g.lineWidth = h * 0.03; g.beginPath(); g.arc(w / 2, h * 0.9, h * 0.45, -Math.PI * 0.78, -Math.PI * 0.32); g.stroke();
  },
  CHN(g, w, h) {
    g.fillStyle = '#DE2910'; g.fillRect(0, 0, w, h);
    star(g, w * 0.17, h * 0.25, h * 0.15, '#FFDE00');
    for (const [x, y] of [[0.33, 0.1], [0.4, 0.2], [0.4, 0.35], [0.33, 0.45]]) star(g, w * x, h * y, h * 0.05, '#FFDE00', 0.3);
  },
  DEU(g, w, h) { hStripes(g, w, h, ['#000', '#DD0000', '#FFCE00']); },
  FRA(g, w, h) { vStripes(g, w, h, ['#0055A4', '#fff', '#EF4135']); },
  IND(g, w, h) {
    hStripes(g, w, h, ['#FF9933', '#fff', '#138808']);
    g.strokeStyle = '#000080'; g.lineWidth = h * 0.025;
    g.beginPath(); g.arc(w / 2, h / 2, h * 0.13, 0, Math.PI * 2); g.stroke();
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI; g.beginPath(); g.moveTo(w / 2 - Math.cos(a) * h * 0.13, h / 2 - Math.sin(a) * h * 0.13); g.lineTo(w / 2 + Math.cos(a) * h * 0.13, h / 2 + Math.sin(a) * h * 0.13); g.lineWidth = h * 0.008; g.stroke(); }
  },
  IDN(g, w, h) { hStripes(g, w, h, ['#CE1126', '#fff']); },
  ITA(g, w, h) { vStripes(g, w, h, ['#009246', '#fff', '#CE2B37']); },
  JPN(g, w, h) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); circle(g, w / 2, h / 2, h * 0.3, '#BC002D'); },
  CAN(g, w, h) {
    vStripes(g, w, h, ['#D80621', '#fff', '#D80621'], [1, 2, 1]);
    // vereinfachtes Ahornblatt
    star(g, w / 2, h * 0.46, h * 0.3, '#D80621', -Math.PI / 2, 11, 0.55);
    g.fillStyle = '#D80621'; g.fillRect(w / 2 - h * 0.02, h * 0.6, h * 0.04, h * 0.22);
  },
  MEX(g, w, h) { vStripes(g, w, h, ['#006847', '#fff', '#CE1126']); circle(g, w / 2, h / 2, h * 0.12, '#8C5A2B'); circle(g, w / 2, h / 2, h * 0.07, '#4E7A3A'); },
  RUS(g, w, h) { hStripes(g, w, h, ['#fff', '#0039A6', '#D52B1E']); },
  SAU(g, w, h) {
    g.fillStyle = '#006C35'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff';
    for (let i = 0; i < 5; i++) g.fillRect(w * (0.22 + i * 0.12), h * 0.3, w * 0.08, h * 0.12); // angedeutete Schrift
    g.fillRect(w * 0.22, h * 0.62, w * 0.52, h * 0.035); // Schwert
    g.fillRect(w * 0.7, h * 0.58, w * 0.025, h * 0.11);
  },
  ZAF(g, w, h) {
    hStripes(g, w, h, ['#E03C31', '#001489']);
    const t = h * 0.2;
    g.fillStyle = '#fff';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(w * 0.33, h / 2 - t * 0.9); g.lineTo(w, h / 2 - t * 0.9); g.lineTo(w, h / 2 + t * 0.9); g.lineTo(w * 0.33, h / 2 + t * 0.9); g.lineTo(0, h); g.closePath(); g.fill();
    g.fillStyle = '#007749';
    g.beginPath(); g.moveTo(0, h * 0.06); g.lineTo(w * 0.36, h / 2 - t / 2); g.lineTo(w, h / 2 - t / 2); g.lineTo(w, h / 2 + t / 2); g.lineTo(w * 0.36, h / 2 + t / 2); g.lineTo(0, h * 0.94); g.closePath(); g.fill();
    g.fillStyle = '#FFB81C'; g.beginPath(); g.moveTo(0, h * 0.2); g.lineTo(w * 0.27, h / 2); g.lineTo(0, h * 0.8); g.closePath(); g.fill();
    g.fillStyle = '#000'; g.beginPath(); g.moveTo(0, h * 0.27); g.lineTo(w * 0.22, h / 2); g.lineTo(0, h * 0.73); g.closePath(); g.fill();
  },
  KOR(g, w, h) {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    const r = h * 0.25, cx = w / 2, cy = h / 2;
    g.fillStyle = '#CD2E3A'; g.beginPath(); g.arc(cx, cy, r, Math.PI, 0); g.fill();
    g.fillStyle = '#0047A0'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI); g.fill();
    circle(g, cx - r / 2, cy, r / 2, '#CD2E3A'); circle(g, cx + r / 2, cy, r / 2, '#0047A0');
    g.fillStyle = '#000';
    for (const [x, y, a] of [[0.2, 0.22, 0.6], [0.8, 0.78, 0.6], [0.8, 0.22, -0.6], [0.2, 0.78, -0.6]]) {
      g.save(); g.translate(w * x, h * y); g.rotate(a);
      for (let i = -1; i <= 1; i++) g.fillRect(-h * 0.08, i * h * 0.045 - h * 0.015, h * 0.16, h * 0.03);
      g.restore();
    }
  },
  TUR(g, w, h) {
    g.fillStyle = '#E30A17'; g.fillRect(0, 0, w, h);
    circle(g, w * 0.38, h / 2, h * 0.25, '#fff'); circle(g, w * 0.42, h / 2, h * 0.2, '#E30A17');
    star(g, w * 0.55, h / 2, h * 0.1, '#fff', 0);
  },
  GBR(g, w, h) { unionJack(g, 0, 0, w, h); },
  USA(g, w, h) {
    hStripes(g, w, h, Array.from({ length: 13 }, (_, i) => (i % 2 ? '#fff' : '#B22234')));
    g.fillStyle = '#3C3B6E'; g.fillRect(0, 0, w * 0.4, (h * 7) / 13);
    g.fillStyle = '#fff';
    for (let r = 0; r < 5; r++) for (let c = 0; c < 6; c++) { g.beginPath(); g.arc(w * (0.035 + c * 0.065), h * (0.05 + r * 0.1), h * 0.018, 0, Math.PI * 2); g.fill(); }
  },
};

export function drawFlag(code, w = 90, h = 60) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  (DRAW[code] || DRAW.DEU)(g, w, h);
  return c;
}

const urlCache = {};
export function flagUrl(code) {
  return (urlCache[code] ||= drawFlag(code, 90, 60).toDataURL());
}
