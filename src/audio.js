// Geräusche werden live erzeugt (keine Sounddateien nötig).
export class Audio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.volume = 0.7; // 0 bis 1
    this.listener = { x: 0, z: 0, zoom: 1 };
    this.last = {};
  }

  // Browser erlauben Ton erst nach einer Berührung oder einem Klick
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume * 0.75;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp); comp.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master) this.master.gain.setTargetAtTime(this.volume * 0.75, this.ctx.currentTime, 0.02);
  }

  setListener(x, z, dist) { this.listener.x = x; this.listener.z = z; this.listener.dist = dist; }

  volumeAt(pos) {
    if (!pos) return 1;
    const d = Math.hypot(pos.x - this.listener.x, pos.z - this.listener.z);
    const r = 40 + (this.listener.dist || 60) * 0.6;
    return Math.max(0, 1 - d / (r * 1.6)) ** 1.5;
  }

  noiseBurst(t, dur, vol, filterType, freq, freqEnd, q = 1) {
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = filterType; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t, Math.random() * 1.5, dur + 0.05);
  }

  tone(t, dur, vol, type, f0, f1) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  play(name, pos) {
    if (!this.ctx || !this.enabled || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const minGap = { mg: 0.06, rifle: 0.05, boom: 0.05, ui: 0 }[name] ?? 0.03;
    if (this.last[name] && now - this.last[name] < minGap) return;
    this.last[name] = now;
    const v = this.volumeAt(pos);
    if (v < 0.02) return;
    const t = now + 0.01;
    switch (name) {
      case 'rifle': this.noiseBurst(t, 0.12, 0.35 * v, 'highpass', 1200, 600); break;
      case 'mg': this.noiseBurst(t, 0.08, 0.3 * v, 'bandpass', 1800, 700, 0.8); break;
      case 'cannon':
        this.noiseBurst(t, 0.6, 0.9 * v, 'lowpass', 1500, 120);
        this.tone(t, 0.35, 0.5 * v, 'sine', 90, 35); break;
      case 'rocket': this.noiseBurst(t, 0.7, 0.35 * v, 'bandpass', 600, 2500, 1.5); break;
      case 'boom':
        this.noiseBurst(t, 1.0, 0.9 * v, 'lowpass', 900, 80);
        this.tone(t, 0.6, 0.6 * v, 'sine', 70, 25); break;
      case 'bigboom':
        this.noiseBurst(t, 2.2, 1.0 * v, 'lowpass', 700, 50);
        this.tone(t, 1.2, 0.8 * v, 'sine', 55, 20); break;
      case 'ui': this.tone(t, 0.06, 0.12, 'square', 880, 660); break;
      case 'ready':
        this.tone(t, 0.12, 0.15, 'triangle', 660); this.tone(t + 0.12, 0.2, 0.15, 'triangle', 990); break;
      case 'alarm':
        this.tone(t, 0.25, 0.15, 'sawtooth', 520, 380); this.tone(t + 0.3, 0.25, 0.15, 'sawtooth', 520, 380); break;
      case 'error': this.tone(t, 0.18, 0.12, 'square', 200, 150); break;
    }
  }
}
