const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

class SignalZeroAudio {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private musicTimer = 0;
  private musicPlaying = false;
  private step = 0;
  private nextT = 0;
  private lastRifleAt = 0;

  init(): void {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    this.ctx = ctx;
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.72;
    this.sfxBus.connect(ctx.destination);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.24;
    this.musicBus.connect(ctx.destination);

    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
  }

  resume(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  private burst(
    dest: AudioNode,
    t: number,
    dur: number,
    gainVal: number,
    type: BiquadFilterType,
    f0: number,
    f1: number,
    q = 1,
  ): void {
    if (!this.ctx || !this.noiseBuf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = type;
    flt.Q.value = q;
    flt.frequency.setValueAtTime(f0, t);
    flt.frequency.exponentialRampToValueAtTime(Math.max(25, f1), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainVal, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(dest);
    src.start(t);
    src.stop(t + dur + 0.03);
  }

  private tone(
    dest: AudioNode,
    type: OscillatorType,
    f0: number,
    f1: number,
    t: number,
    dur: number,
    gainVal: number,
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainVal, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  uiClick(): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.sfxBus) return;
    const t = this.ctx.currentTime + 0.005;
    this.tone(this.sfxBus, 'triangle', 740, 520, t, 0.055, 0.08);
  }

  rifleCrack(dist: number): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.sfxBus) return;
    const now = performance.now();
    if (now - this.lastRifleAt < 58) return;
    this.lastRifleAt = now;
    const atten = clamp(1 - dist / 210, 0.06, 0.9);
    const t = this.ctx.currentTime + 0.003;
    this.burst(this.sfxBus, t, 0.065, 0.24 * atten, 'bandpass', 1800 + Math.random() * 550, 480, 1.15);
    this.tone(this.sfxBus, 'triangle', 190 + Math.random() * 40, 62, t, 0.055, 0.14 * atten);
  }

  artilleryIncoming(dist: number): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.sfxBus) return;
    const atten = clamp(1 - dist / 260, 0.08, 0.85);
    const t = this.ctx.currentTime + 0.01;
    this.tone(this.sfxBus, 'sine', 1050, 260, t, 1.2, 0.065 * atten);
  }

  artilleryBoom(dist: number): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.sfxBus) return;
    const atten = clamp(1 - dist / 260, 0.12, 1.0);
    const t = this.ctx.currentTime + 0.01;
    this.burst(this.sfxBus, t, 0.95, 0.42 * atten, 'lowpass', 360, 55, 0.8);
    this.tone(this.sfxBus, 'triangle', 92, 26, t, 0.65, 0.34 * atten);
  }

  tabletStaticBurst(durationSec = 0.85): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.sfxBus) return;
    const t = this.ctx.currentTime + 0.01;
    const dur = clamp(durationSec, 0.15, 1.6);
    this.burst(this.sfxBus, t, dur, 0.22, 'bandpass', 1900, 1200, 0.65);
    this.tone(this.sfxBus, 'sawtooth', 140, 58, t, 0.24, 0.09);
  }

  tabletSwitchBeep(): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.sfxBus) return;
    const t = this.ctx.currentTime + 0.01;
    this.tone(this.sfxBus, 'square', 680, 680, t, 0.055, 0.07);
    this.tone(this.sfxBus, 'triangle', 1020, 1180, t + 0.07, 0.09, 0.09);
  }

  heliRotorThump(): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.sfxBus) return;
    const t = this.ctx.currentTime + 0.005;
    this.tone(this.sfxBus, 'triangle', 58, 34, t, 0.11, 0.09);
    this.burst(this.sfxBus, t, 0.08, 0.045, 'lowpass', 240, 120, 0.9);
  }

  setMusic(on: boolean): void {
    if (!on) {
      this.musicPlaying = false;
      if (this.musicTimer) {
        clearInterval(this.musicTimer);
        this.musicTimer = 0;
      }
      return;
    }
    this.init();
    if (!this.ctx || this.musicPlaying) return;
    this.musicPlaying = true;
    this.step = 0;
    this.nextT = this.ctx.currentTime + 0.08;
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 60);
  }

  private scheduleMusic(): void {
    if (!this.ctx || !this.musicBus || this.ctx.state !== 'running') return;
    const sd = 60 / 80 / 4; // 80 BPM sixteenth notes
    const chords = [
      [57, 60, 64],
      [53, 57, 60],
      [60, 64, 67],
      [55, 59, 62],
    ];
    while (this.nextT < this.ctx.currentTime + 0.25) {
      const bar = Math.floor(this.step / 16) % 4;
      const s = this.step % 16;
      const ch = chords[bar];
      if (s === 0) {
        for (const m of ch) {
          this.tone(this.musicBus, 'sawtooth', mtof(m), mtof(m), this.nextT, sd * 17.4, 0.045);
        }
      }
      if (s % 4 === 0) {
        this.tone(this.musicBus, 'triangle', 74, 38, this.nextT, 0.22, 0.16);
      }
      if (s % 4 === 2) {
        this.burst(this.musicBus, this.nextT, 0.08, 0.055, 'bandpass', 1800, 900, 1.2);
      }
      this.nextT += sd;
      this.step++;
    }
  }
}

export const audio = new SignalZeroAudio();
