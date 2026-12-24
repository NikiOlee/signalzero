const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export type MusicMode = 'off' | 'menu' | 'battle' | 'tension';

export interface AudioVolumes {
  masterVolume?: number;
  musicVolume?: number;
  sfxVolume?: number;
  engineVolume?: number;
}

const MAX_TOTAL_VOICES = 48;
const MAX_MUSIC_VOICES = 20;
const MAX_SFX_EVENTS = 14;

const CHORDS_MENU_BATTLE: readonly (readonly number[])[] = [
  [57, 60, 64, 69], // Am
  [53, 57, 60, 65], // F
  [60, 64, 67, 72], // C
  [55, 59, 62, 67], // G
];

const ARP_ORDER: readonly number[] = [0, 2, 1, 3, 2, 3, 1, 2];
const ACCENT_STEPS = new Set([0, 3, 8, 11]);
const ACCENT_IDX: readonly number[] = [0, 2, 1, 3];
const BATTLE_KICK_STEPS = new Set([0, 6, 10]);
const BATTLE_SNARE_STEPS = new Set([4, 12]);

const TENSION_BASS: readonly (number | null)[] = [
  38, 38, null, 38, 39, null, 38, 38,
  null, 38, 41, null, 38, null, 39, 38,
  38, null, 38, 38, null, 44, 38, null,
  39, 38, null, null, 41, 39, null, null,
];

const TENSION_STAB: readonly (number | null)[] = [
  62, null, null, null, null, null, 63, null,
  null, null, 68, null, null, null, null, null,
  62, null, null, 69, null, null, null, null,
  63, null, null, null, null, null, null, null,
];

const TENSION_KICK_STEPS = new Set([0, 3, 6, 7, 10, 12, 16, 18, 21, 22, 24, 28, 29]);
const TENSION_SNARE_STEPS = new Set([4, 11, 14, 20, 26, 27]);
const TENSION_HAT_STEPS = new Set([2, 5, 9, 13, 15, 19, 23, 25]);

function makeDistortionCurve(amount = 44): Float32Array<ArrayBuffer> {
  const n = 256;
  const buf = new ArrayBuffer(n * Float32Array.BYTES_PER_ELEMENT);
  const curve = new Float32Array(buf);
  const deg = Math.PI / 180;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

class SignalZeroAudioSystem {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private engineBus: GainNode | null = null;
  private glueComp: DynamicsCompressorNode | null = null;
  private limiterComp: DynamicsCompressorNode | null = null;

  private windStarted = false;
  private windSrc: AudioBufferSourceNode | null = null;
  private windLfo: OscillatorNode | null = null;
  private windGain: GainNode | null = null;

  private masterVolume = 0.85;
  private musicVolume = 0.7;
  private sfxVolume = 0.85;
  private engineVolume = 0.75;
  private musicEnabled = true;

  private activeTotalVoices = 0;
  private activeMusicVoices = 0;
  private activeSfxEvents = 0;

  private musicMode: MusicMode = 'off';
  private desiredMode: MusicMode = 'off';
  private musicTimer = 0;
  private step = 0;
  private nextT = 0;
  private sessionGain: GainNode | null = null;
  private tensionDist: WaveShaperNode | null = null;
  private tensionLp: BiquadFilterNode | null = null;
  private distortionCurve: Float32Array<ArrayBuffer> | null = null;

  private lastRifleAt = 0;
  private gestureBound = false;

  constructor() {
    this.bindUnlockGestures();
  }

  private bindUnlockGestures(): void {
    if (this.gestureBound || typeof window === 'undefined') return;
    this.gestureBound = true;
    const onGesture = () => {
      if (!this.ctx) {
        this.init();
      }
      this.resume();
      if (this.musicEnabled && this.desiredMode !== 'off' && this.musicMode !== this.desiredMode) {
        this.startModeInternal(this.desiredMode);
      }
    };
    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture, { passive: true });
    window.addEventListener('touchstart', onGesture, { passive: true });
  }

  init(): void {
    if (this.ctx) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Mastering chain: buses -> master (0.8) -> glue compressor -> limiter -> destination
    const master = ctx.createGain();
    master.gain.value = 0.8 * this.masterVolume;

    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -14;
    glue.knee.value = 16;
    glue.ratio.value = 4;
    glue.attack.value = 0.004;
    glue.release.value = 0.14;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -2;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.05;

    const musicBus = ctx.createGain();
    musicBus.gain.value = this.musicVolume * 0.78;

    const sfxBus = ctx.createGain();
    sfxBus.gain.value = this.sfxVolume * 0.78;

    const engineBus = ctx.createGain();
    engineBus.gain.value = this.engineVolume * 0.68;

    musicBus.connect(master);
    sfxBus.connect(master);
    engineBus.connect(master);
    master.connect(glue);
    glue.connect(limiter);
    limiter.connect(ctx.destination);

    this.masterGain = master;
    this.musicBus = musicBus;
    this.sfxBus = sfxBus;
    this.engineBus = engineBus;
    this.glueComp = glue;
    this.limiterComp = limiter;

    // Shared 2-second white noise buffer
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuf = buf;
    this.distortionCurve = makeDistortionCurve(44);

    this.applyVolumes();
    this.startWind();
  }

  resume(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  applyVolumes(vols?: AudioVolumes): void {
    if (vols) {
      if (vols.masterVolume !== undefined) this.masterVolume = clamp(vols.masterVolume, 0, 1);
      if (vols.musicVolume !== undefined) this.musicVolume = clamp(vols.musicVolume, 0, 1);
      if (vols.sfxVolume !== undefined) this.sfxVolume = clamp(vols.sfxVolume, 0, 1);
      if (vols.engineVolume !== undefined) this.engineVolume = clamp(vols.engineVolume, 0, 1);
    }
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.masterGain) {
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.masterVolume * 0.8, now, 0.025);
    }
    if (this.musicBus) {
      this.musicBus.gain.cancelScheduledValues(now);
      this.musicBus.gain.setTargetAtTime(this.musicEnabled ? this.musicVolume * 0.78 : 0.0001, now, 0.025);
    }
    if (this.sfxBus) {
      this.sfxBus.gain.cancelScheduledValues(now);
      this.sfxBus.gain.setTargetAtTime(this.sfxVolume * 0.78, now, 0.025);
    }
    if (this.engineBus) {
      this.engineBus.gain.cancelScheduledValues(now);
      this.engineBus.gain.setTargetAtTime(this.engineVolume * 0.68, now, 0.025);
    }
  }

  private startWind(): void {
    if (this.windStarted || !this.ctx || !this.noiseBuf || !this.sfxBus) return;
    this.windStarted = true;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 650;
    lp.Q.value = 0.7;

    const windGain = this.ctx.createGain();
    windGain.gain.value = 0.045;

    const lfo = this.ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.12;

    const lfoDepth = this.ctx.createGain();
    lfoDepth.gain.value = 0.025;

    lfo.connect(lfoDepth);
    lfoDepth.connect(windGain.gain);

    src.connect(lp);
    lp.connect(windGain);
    windGain.connect(this.sfxBus);

    src.start();
    lfo.start();

    this.windSrc = src;
    this.windLfo = lfo;
    this.windGain = windGain;
  }

  private canSpawnVoice(isMusic: boolean): boolean {
    if (!this.ctx || this.ctx.state !== 'running') return false;
    if (this.activeTotalVoices >= MAX_TOTAL_VOICES) return false;
    if (isMusic && this.activeMusicVoices >= MAX_MUSIC_VOICES) return false;
    return true;
  }

  private canSpawnSfxEvent(): boolean {
    if (!this.ctx || this.ctx.state !== 'running') return false;
    if (this.activeSfxEvents >= MAX_SFX_EVENTS) return false;
    if (this.activeTotalVoices >= MAX_TOTAL_VOICES) return false;
    return true;
  }

  private trackVoice(node: AudioScheduledSourceNode, isMusic: boolean, isSfxEvent = false): void {
    this.activeTotalVoices++;
    if (isMusic) this.activeMusicVoices++;
    if (isSfxEvent) this.activeSfxEvents++;

    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      this.activeTotalVoices = Math.max(0, this.activeTotalVoices - 1);
      if (isMusic) this.activeMusicVoices = Math.max(0, this.activeMusicVoices - 1);
      if (isSfxEvent) this.activeSfxEvents = Math.max(0, this.activeSfxEvents - 1);
    };
    node.onended = release;
  }

  private createMusicOsc(
    dest: AudioNode,
    type: OscillatorType,
    freq: number,
    t: number,
    dur: number,
    detuneCents = 0,
  ): OscillatorNode | null {
    if (!this.ctx || !this.canSpawnVoice(true)) return null;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t);
    if (detuneCents !== 0) osc.detune.setValueAtTime(detuneCents, t);
    osc.connect(dest);
    this.trackVoice(osc, true, false);
    osc.start(t);
    osc.stop(t + dur + 0.04);
    return osc;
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
    isMusic = false,
    isSfxEvent = false,
  ): void {
    if (!this.ctx || !this.noiseBuf) return;
    if (isMusic ? !this.canSpawnVoice(true) : !this.canSpawnVoice(false)) return;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = type;
    flt.Q.value = q;
    flt.frequency.setValueAtTime(Math.max(25, f0), t);
    if (f1 !== f0) {
      flt.frequency.exponentialRampToValueAtTime(Math.max(25, f1), t + dur);
    }
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0001, gainVal), t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(dest);
    this.trackVoice(src, isMusic, isSfxEvent);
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
    isMusic = false,
    attack = 0.004,
    isSfxEvent = false,
  ): void {
    if (!this.ctx) return;
    if (isMusic ? !this.canSpawnVoice(true) : !this.canSpawnVoice(false)) return;

    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), t);
    if (f1 !== f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    }
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0001, gainVal), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(dest);
    this.trackVoice(osc, isMusic, isSfxEvent);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  // ===== UI & Feedback SFX =====
  tick(): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.sfxBus || !this.canSpawnSfxEvent()) return;
    const t = this.ctx.currentTime + 0.003;
    this.tone(this.sfxBus, 'square', 1600, 1500, t, 0.05, 0.18, false, 0.003, true);
  }

  uiTick(): void {
    this.tick();
  }

  click(): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.sfxBus || !this.canSpawnSfxEvent()) return;
    const t = this.ctx.currentTime + 0.003;
    this.tone(this.sfxBus, 'square', 700, 500, t, 0.04, 0.15, false, 0.003, true);
  }

  uiClick(): void {
    this.click();
  }

  victory(): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.sfxBus) return;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 -> E5 -> G5 -> C6
    const t0 = this.ctx.currentTime + 0.02;
    notes.forEach((freq, i) => {
      const start = t0 + i * 0.12;
      this.tone(this.sfxBus!, 'triangle', freq, freq, start, 0.42, 0.18, false, 0.008, i === 0);
    });
  }

  // ===== Combat & Cutscene SFX =====
  rifleCrack(dist: number): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.sfxBus) return;
    const now = performance.now();
    if (now - this.lastRifleAt < 58) return;
    if (!this.canSpawnSfxEvent()) return;
    this.lastRifleAt = now;
    const atten = clamp(1 - dist / 210, 0.06, 0.9);
    const t = this.ctx.currentTime + 0.003;
    this.burst(
      this.sfxBus,
      t,
      0.065,
      0.24 * atten,
      'bandpass',
      1800 + Math.random() * 550,
      480,
      1.15,
      false,
      true,
    );
    this.tone(this.sfxBus, 'triangle', 190 + Math.random() * 40, 62, t, 0.055, 0.14 * atten);
  }

  artilleryIncoming(dist: number): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.sfxBus || !this.canSpawnSfxEvent()) return;
    const atten = clamp(1 - dist / 260, 0.08, 0.85);
    const t = this.ctx.currentTime + 0.01;
    this.tone(this.sfxBus, 'sine', 1050, 260, t, 1.2, 0.065 * atten, false, 0.04, true);
  }

  artilleryBoom(dist: number): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.sfxBus || !this.canSpawnSfxEvent()) return;
    const atten = clamp(1 - dist / 260, 0.12, 1.0);
    const t = this.ctx.currentTime + 0.01;
    this.burst(this.sfxBus, t, 0.95, 0.42 * atten, 'lowpass', 360, 55, 0.8, false, true);
    this.tone(this.sfxBus, 'triangle', 92, 26, t, 0.65, 0.34 * atten);
  }

  tabletStaticBurst(durationSec = 0.85): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.sfxBus || !this.canSpawnSfxEvent()) return;
    const t = this.ctx.currentTime + 0.01;
    const dur = clamp(durationSec, 0.15, 1.6);
    this.burst(this.sfxBus, t, dur, 0.22, 'bandpass', 1900, 1200, 0.65, false, true);
    this.tone(this.sfxBus, 'sawtooth', 140, 58, t, 0.24, 0.09);
  }

  tabletSwitchBeep(): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.sfxBus || !this.canSpawnSfxEvent()) return;
    const t = this.ctx.currentTime + 0.01;
    this.tone(this.sfxBus, 'square', 680, 680, t, 0.055, 0.07, false, 0.004, true);
    this.tone(this.sfxBus, 'triangle', 1020, 1180, t + 0.07, 0.09, 0.09);
  }

  heliRotorThump(): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.engineBus || !this.canSpawnSfxEvent()) return;
    const t = this.ctx.currentTime + 0.005;
    this.tone(this.engineBus, 'triangle', 58, 34, t, 0.11, 0.14, false, 0.004, true);
    this.burst(this.engineBus, t, 0.08, 0.065, 'lowpass', 240, 120, 0.9);
  }

  // ===== Music Control =====
  setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    this.applyVolumes();
    if (!enabled) {
      this.musicFadeOut(0.45);
      return;
    }
    this.init();
    this.resume();
    if (this.desiredMode !== 'off' && this.musicMode !== this.desiredMode) {
      this.startModeInternal(this.desiredMode);
    }
  }

  isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  getMusicMode(): MusicMode {
    return this.desiredMode;
  }

  setMusicMode(mode: MusicMode): void {
    this.desiredMode = mode;
    if (mode === 'off' || !this.musicEnabled) {
      this.musicFadeOut(0.45);
      return;
    }
    if (this.musicMode === mode) return;
    this.init();
    this.resume();
    if (this.musicMode !== 'off') {
      this.musicFadeOut(0.45);
    }
    this.startModeInternal(mode);
  }

  // Backwards-compatible helper
  setMusic(on: boolean): void {
    this.setMusicMode(on ? 'battle' : 'off');
  }

  musicFadeOut(duration = 0.45): void {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = 0;
    }
    this.musicMode = 'off';

    const oldSess = this.sessionGain;
    const oldDist = this.tensionDist;
    const oldLp = this.tensionLp;
    this.sessionGain = null;
    this.tensionDist = null;
    this.tensionLp = null;

    if (oldSess && this.ctx) {
      const now = this.ctx.currentTime;
      try {
        oldSess.gain.cancelScheduledValues(now);
        oldSess.gain.setValueAtTime(Math.max(0.0001, oldSess.gain.value), now);
        oldSess.gain.linearRampToValueAtTime(0.0001, now + duration);
      } catch {
        // ignore audio scheduling errors
      }
      window.setTimeout(() => {
        try { oldDist?.disconnect(); } catch { /* ignore */ }
        try { oldLp?.disconnect(); } catch { /* ignore */ }
        try { oldSess.disconnect(); } catch { /* ignore */ }
      }, Math.ceil((duration + 0.15) * 1000));
    }
  }

  private startModeInternal(mode: Exclude<MusicMode, 'off'>): void {
    if (!this.ctx || !this.musicBus) return;
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = 0;
    }

    const sess = this.ctx.createGain();
    const now = this.ctx.currentTime;
    const targetGain = mode === 'tension' ? 0.42 : 1.0;
    sess.gain.setValueAtTime(0.0001, now);
    sess.gain.linearRampToValueAtTime(targetGain, now + 0.28);
    sess.connect(this.musicBus);
    this.sessionGain = sess;

    if (mode === 'tension') {
      const dist = this.ctx.createWaveShaper();
      dist.curve = this.distortionCurve ?? makeDistortionCurve(44);
      dist.oversample = '2x';

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1750;
      lp.Q.value = 0.8;

      dist.connect(lp);
      lp.connect(sess);

      this.tensionDist = dist;
      this.tensionLp = lp;
    }

    this.musicMode = mode;
    this.step = 0;
    this.nextT = this.ctx.currentTime + 0.06;
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 30);
  }

  private scheduleMusic(): void {
    if (!this.ctx || !this.sessionGain || this.ctx.state !== 'running' || this.musicMode === 'off') return;
    if (!this.musicEnabled) return;

    const lookahead = 0.18;
    const bpm = this.musicMode === 'menu' ? 72 : this.musicMode === 'battle' ? 100 : 156;
    const sd = 60 / bpm / 4;

    if (this.nextT < this.ctx.currentTime - 0.15) {
      this.nextT = this.ctx.currentTime + 0.04;
    }

    let stepsScheduled = 0;
    while (this.nextT < this.ctx.currentTime + lookahead && stepsScheduled < 4) {
      if (this.musicMode === 'tension') {
        this.scheduleTensionStep(this.step, this.nextT, sd);
      } else {
        this.scheduleStandardStep(this.musicMode, this.step, this.nextT, sd);
      }
      this.nextT += sd;
      this.step++;
      stepsScheduled++;
    }
  }

  private scheduleStandardStep(
    mode: 'menu' | 'battle',
    stepIndex: number,
    t: number,
    sd: number,
  ): void {
    if (!this.ctx || !this.sessionGain) return;
    const bar = Math.floor(stepIndex / 16) % 4;
    const s = stepIndex % 16;
    const ch = CHORDS_MENU_BATTLE[bar];
    const isBattle = mode === 'battle';

    // Pad layer (s === 0, duration sd * 16): first 3 notes, dual detuned sawtooth (-6 / +7 cents) -> lowpass 900 Hz
    if (s === 0) {
      const padDur = sd * 16;
      const peak = isBattle ? 0.032 : 0.046;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(900, t);
      lp.Q.value = 0.7;

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(peak, t + Math.min(0.9, padDur * 0.4));
      const releaseStart = Math.max(t + 0.95, t + padDur - 0.6);
      env.gain.setValueAtTime(peak, releaseStart);
      env.gain.linearRampToValueAtTime(0.0001, t + padDur);

      lp.connect(env);
      env.connect(this.sessionGain);

      for (const midi of ch.slice(0, 3)) {
        const freq = mtof(midi);
        this.createMusicOsc(lp, 'sawtooth', freq, t, padDur, -6);
        this.createMusicOsc(lp, 'sawtooth', freq, t, padDur, 7);
      }

      window.setTimeout(() => {
        try { lp.disconnect(); env.disconnect(); } catch { /* ignore */ }
      }, Math.ceil((padDur + 0.3) * 1000));
    }

    // Bass layer: triangle an octave below root (ch[0] - 12)
    if (s === 0) {
      this.tone(this.sessionGain, 'triangle', mtof(ch[0] - 12), mtof(ch[0] - 12), t, sd * 7, 0.2, true, 0.01);
    } else if (isBattle && s === 8) {
      this.tone(this.sessionGain, 'triangle', mtof(ch[0] - 12), mtof(ch[0] - 12), t, sd * 6, 0.2, true, 0.01);
    }

    // Arpeggio layer (every 8th note, s % 2 === 0): triangle an octave above
    if (s % 2 === 0) {
      const arpSlot = (s / 2) % ARP_ORDER.length;
      const noteIdx = ARP_ORDER[arpSlot];
      const arpFreq = mtof(ch[noteIdx] + 12);
      const arpPeak = isBattle ? 0.048 : 0.065;
      this.tone(this.sessionGain, 'triangle', arpFreq, arpFreq, t, sd * 3, arpPeak, true, 0.008);
    }

    // Battle-only drums & rhythmic accents
    if (!isBattle) return;

    // Kick: s === 0, 6, 10
    if (BATTLE_KICK_STEPS.has(s)) {
      this.tone(this.sessionGain, 'sine', 140, 40, t, 0.2, 0.62, true, 0.003);
    }

    // Snare: s === 4, 12
    if (BATTLE_SNARE_STEPS.has(s)) {
      this.burst(this.sessionGain, t, 0.16, 0.32, 'bandpass', 1900, 1500, 0.8, true);
      this.tone(this.sessionGain, 'triangle', 220, 140, t, 0.1, 0.16, true, 0.003);
    }

    // Fill: s === 15, and in bar 3 also s === 14
    if (s === 15 || (bar === 3 && s === 14)) {
      this.burst(this.sessionGain, t, 0.06, 0.14, 'bandpass', 2200, 2200, 0.8, true);
    }

    // Hat: s % 2 === 0
    if (s % 2 === 0) {
      this.burst(this.sessionGain, t, 0.03, 0.065, 'highpass', 7000, 7000, 0.7, true);
    }

    // Rhythmic accents: s === 0, 3, 8, 11
    if (ACCENT_STEPS.has(s)) {
      const idx = ACCENT_IDX[(s / 3) | 0] || 0;
      const freq = mtof(ch[idx] + 12);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1500, t);
      lp.Q.value = 0.8;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.042, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);

      lp.connect(g);
      g.connect(this.sessionGain);
      this.createMusicOsc(lp, 'sawtooth', freq, t, 0.48);

      window.setTimeout(() => {
        try { lp.disconnect(); g.disconnect(); } catch { /* ignore */ }
      }, 650);
    }
  }

  private scheduleTensionStep(stepIndex: number, t: number, sd: number): void {
    if (!this.ctx || !this.sessionGain || !this.tensionDist) return;
    const phrase = Math.floor(stepIndex / 32) % 4;
    const s = stepIndex % 32;

    // Short dramatic silence stops
    if (s >= 30) return;
    if (phrase === 3 && s >= 28) return;
    if (phrase === 1 && (s === 15 || s === 27)) return;

    // Heavy distorted bass
    const bassMidi = TENSION_BASS[s];
    if (bassMidi !== null) {
      this.tone(this.tensionDist, 'sawtooth', mtof(bassMidi), mtof(bassMidi), t, sd * 1.4, 0.34, true, 0.004);
    }

    // Power-chord stab (ratio 1 and 1.498) through bandpass 1600 -> 700 Hz (Q 1.6)
    const stabMidi = TENSION_STAB[s];
    if (stabMidi !== null && this.canSpawnVoice(true)) {
      const f = mtof(stabMidi);
      const dur = sd * 3.2;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.6;
      bp.frequency.setValueAtTime(1600, t);
      bp.frequency.exponentialRampToValueAtTime(700, t + dur);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.26, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      bp.connect(g);
      g.connect(this.tensionDist);

      this.createMusicOsc(bp, 'sawtooth', f, t, dur);
      this.createMusicOsc(bp, 'sawtooth', f * 1.498, t, dur);

      window.setTimeout(() => {
        try { bp.disconnect(); g.disconnect(); } catch { /* ignore */ }
      }, Math.ceil((dur + 0.2) * 1000));
    }

    // Drums directly into sessionGain so distortion stays tight on bass/stabs
    if (TENSION_KICK_STEPS.has(s)) {
      this.tone(this.sessionGain, 'sine', 155, 36, t, 0.19, 0.72, true, 0.002);
    }
    if (TENSION_SNARE_STEPS.has(s)) {
      this.burst(this.sessionGain, t, 0.15, 0.38, 'bandpass', 2000, 1450, 0.9, true);
      this.tone(this.sessionGain, 'triangle', 240, 120, t, 0.09, 0.2, true, 0.002);
    }
    if (TENSION_HAT_STEPS.has(s)) {
      this.burst(this.sessionGain, t, 0.032, 0.12, 'highpass', 7600, 7600, 0.7, true);
    }
  }

  dispose(): void {
    this.musicFadeOut(0.1);
    try { this.windSrc?.stop(); } catch { /* ignore */ }
    try { this.windLfo?.stop(); } catch { /* ignore */ }
    try { this.windGain?.disconnect(); } catch { /* ignore */ }
    try { this.glueComp?.disconnect(); } catch { /* ignore */ }
    try { this.limiterComp?.disconnect(); } catch { /* ignore */ }
    this.windStarted = false;
  }
}

export const AudioSys = new SignalZeroAudioSystem();
export const audio = AudioSys;
