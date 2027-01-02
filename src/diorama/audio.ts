// Procedural Web Audio API soundscape & gameplay cue synthesizer (zero external mp3s)

export type GameSfx =
  | 'snowflake'
  | 'treasure'
  | 'switch'
  | 'checkpoint'
  | 'jump'
  | 'shoot'
  | 'targetHit'
  | 'turretWarn'
  | 'wallSlam'
  | 'deathCrush'
  | 'deathBlast'
  | 'deathFall'
  | 'teamWipe'
  | 'roomJoin'
  | 'chatMsg'
  | 'guardianIntro'
  | 'guardianWarn'
  | 'guardianHit'
  | 'guardianDefeat'
  | 'levelComplete'
  | 'worldUnlock'
  | 'campaignVictory'
  | 'ability';

const ROOM_ALLOWED_SFX = new Set<GameSfx>([
  'shoot',
  'deathCrush',
  'deathBlast',
  'deathFall',
  'teamWipe',
]);

export class MysticAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicVol = 0.7;
  private sfxVol = 0.9;
  private roomAudioMode = false;
  private chimeTimer: number | null = null;
  private ambientStarted = false;
  private active = false;

  public getMusicVolume(): number {
    return this.musicVol;
  }

  public getSfxVolume(): number {
    return this.sfxVol;
  }

  public setMusicVolume(v: number): void {
    this.musicVol = Math.max(0, Math.min(1, v));
    if (this.musicGain && this.ctx) {
      const target = this.roomAudioMode ? 0 : this.musicVol;
      this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.05);
    }
  }

  public setRoomAudioMode(inRoom: boolean): void {
    this.roomAudioMode = inRoom;
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    if (inRoom) {
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setTargetAtTime(0, now, 0.04);
      if (this.chimeTimer !== null) {
        window.clearTimeout(this.chimeTimer);
        this.chimeTimer = null;
      }
    } else {
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setTargetAtTime(this.musicVol, now, 0.12);
      if (this.active && !this.ambientStarted) {
        this.startAmbient();
      } else if (this.active && this.chimeTimer === null) {
        this.scheduleNextChime();
      }
    }
  }

  public setSfxVolume(v: number): void {
    this.sfxVol = Math.max(0, Math.min(1, v));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVol, this.ctx.currentTime, 0.05);
    }
  }

  public isRunning(): boolean {
    return this.active;
  }

  public toggle(): boolean {
    if (this.active) {
      this.stop();
      return false;
    }
    this.start();
    return true;
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    this.ctx = new AudioCtx();
    return this.ctx;
  }

  public playSfx(kind: GameSfx): void {
    if (!this.active) return;
    if (this.roomAudioMode && !ROOM_ALLOWED_SFX.has(kind)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const dest = this.sfxGain ?? this.masterGain;
    const tone = (
      freq: number,
      dur: number,
      delay = 0,
      type: OscillatorType = 'triangle',
      vol = 0.22
    ) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + delay);
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.exponentialRampToValueAtTime(vol, now + delay + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
      osc.connect(g);
      g.connect(dest);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.04);
    };

    switch (kind) {
      case 'snowflake':
        tone(880, 0.22, 0, 'sine', 0.16);
        tone(1174.66, 0.26, 0.05, 'triangle', 0.14);
        break;
      case 'jump':
        tone(320, 0.12, 0, 'sine', 0.12);
        tone(460, 0.12, 0.04, 'sine', 0.08);
        break;
      case 'shoot':
        tone(980, 0.09, 0, 'sawtooth', 0.09);
        tone(520, 0.12, 0.02, 'triangle', 0.11);
        break;
      case 'targetHit':
        tone(1046.5, 0.14, 0, 'triangle', 0.18);
        tone(1567.98, 0.22, 0.04, 'sine', 0.16);
        break;
      case 'turretWarn':
        tone(660, 0.08, 0, 'square', 0.07);
        tone(880, 0.09, 0.1, 'square', 0.07);
        break;
      case 'wallSlam':
        tone(78, 0.28, 0, 'sawtooth', 0.22);
        tone(52, 0.34, 0.02, 'triangle', 0.26);
        break;
      case 'deathCrush': {
        tone(92, 0.45, 0, 'sawtooth', 0.32);
        tone(58, 0.58, 0.04, 'square', 0.26);
        tone(38, 0.72, 0.12, 'sawtooth', 0.3);
        // Ice/bone shatter burst
        const nBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.35), ctx.sampleRate);
        const nd = nBuf.getChannelData(0);
        for (let i = 0; i < nd.length; i++) {
          nd[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.08));
        }
        const ns = ctx.createBufferSource();
        ns.buffer = nBuf;
        const ng = ctx.createGain();
        ng.gain.value = 0.28;
        ns.connect(ng);
        ng.connect(dest);
        ns.start(now);
        break;
      }
      case 'deathBlast':
        tone(140, 0.45, 0, 'sawtooth', 0.28);
        tone(64, 0.65, 0.05, 'triangle', 0.32);
        tone(220, 0.4, 0.1, 'square', 0.14);
        break;
      case 'deathFall':
        tone(520, 0.16, 0, 'sine', 0.16);
        tone(340, 0.2, 0.14, 'sine', 0.16);
        tone(180, 0.28, 0.3, 'triangle', 0.18);
        tone(65, 0.4, 0.52, 'sawtooth', 0.25);
        break;
      case 'teamWipe':
        tone(130.81, 0.55, 0, 'sawtooth', 0.2);
        tone(123.47, 0.65, 0.24, 'sawtooth', 0.22);
        tone(98.0, 0.9, 0.48, 'triangle', 0.25);
        break;
      case 'roomJoin':
        tone(587.33, 0.14, 0, 'sine', 0.15);
        tone(880, 0.2, 0.08, 'triangle', 0.14);
        break;
      case 'chatMsg':
        tone(740, 0.06, 0, 'sine', 0.08);
        break;
      case 'switch':
        tone(440, 0.24, 0, 'triangle', 0.2);
        tone(659.25, 0.3, 0.08, 'triangle', 0.2);
        break;
      case 'checkpoint':
        tone(523.25, 0.35, 0, 'sine', 0.18);
        tone(659.25, 0.35, 0.1, 'sine', 0.18);
        tone(783.99, 0.5, 0.2, 'triangle', 0.2);
        break;
      case 'treasure':
        tone(587.33, 0.26, 0, 'triangle', 0.2);
        tone(783.99, 0.28, 0.08, 'triangle', 0.2);
        tone(1046.5, 0.5, 0.16, 'sine', 0.22);
        break;
      case 'guardianIntro':
        tone(146.83, 0.9, 0, 'sawtooth', 0.14);
        tone(196, 1.1, 0.15, 'triangle', 0.18);
        break;
      case 'guardianWarn':
        tone(220, 0.25, 0, 'square', 0.09);
        break;
      case 'guardianHit':
        tone(293.66, 0.25, 0, 'triangle', 0.25);
        tone(587.33, 0.35, 0.06, 'sine', 0.2);
        break;
      case 'guardianDefeat':
        [392, 493.88, 587.33, 783.99].forEach((f, i) =>
          tone(f, 0.55, i * 0.1, 'triangle', 0.22)
        );
        break;
      case 'levelComplete':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          tone(f, 0.45, i * 0.09, 'triangle', 0.2)
        );
        break;
      case 'worldUnlock':
        [440, 554.37, 659.25, 880, 1108.73].forEach((f, i) =>
          tone(f, 0.65, i * 0.1, 'sine', 0.22)
        );
        break;
      case 'campaignVictory':
        [293.66, 369.99, 440, 587.33, 739.99, 880, 1174.66].forEach((f, i) =>
          tone(f, 1.1, i * 0.11, 'triangle', 0.2)
        );
        break;
      case 'ability':
        tone(440, 0.14, 0, 'sine', 0.2);
        tone(659.25, 0.22, 0.05, 'triangle', 0.18);
        tone(987.77, 0.28, 0.11, 'sine', 0.14);
        break;
    }
  }

  public start(): void {
    if (this.active) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(0.28, ctx.currentTime + 1.0);
    master.connect(ctx.destination);
    this.masterGain = master;

    const musicGain = ctx.createGain();
    musicGain.gain.value = this.roomAudioMode ? 0 : this.musicVol;
    musicGain.connect(master);
    this.musicGain = musicGain;

    const sfxGain = ctx.createGain();
    sfxGain.gain.value = this.sfxVol;
    sfxGain.connect(master);
    this.sfxGain = sfxGain;

    this.active = true;
    this.ambientStarted = false;
    if (!this.roomAudioMode) {
      this.startAmbient();
    }
  }

  private startAmbient(): void {
    if (!this.ctx || !this.musicGain || this.ambientStarted || this.roomAudioMode) return;
    const ctx = this.ctx;
    const musicGain = this.musicGain;
    this.ambientStarted = true;

    // Gentle filtered arctic wind loop
    const bufferSize = ctx.sampleRate * 3;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.015) * 0.35;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 320;
    filter.Q.value = 0.9;

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.08;
    lfoGain.gain.value = 140;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    const windGain = ctx.createGain();
    windGain.gain.value = 0.24;
    noise.connect(filter);
    filter.connect(windGain);
    windGain.connect(musicGain);
    noise.start();

    // Subtle deep harmonic pad
    for (const freq of [146.83, 220.0, 293.66]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = 0.035;
      osc.connect(g);
      g.connect(musicGain);
      osc.start();
    }

    this.scheduleNextChime(900);
  }

  private scheduleNextChime(initialDelay?: number): void {
    if (this.chimeTimer !== null) {
      window.clearTimeout(this.chimeTimer);
      this.chimeTimer = null;
    }
    if (!this.active || this.roomAudioMode) return;
    const chimeScale = [587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
    const delay = initialDelay ?? 2400 + Math.random() * 3400;
    this.chimeTimer = window.setTimeout(() => {
      this.chimeTimer = null;
      if (!this.active || this.roomAudioMode || !this.ctx || !this.musicGain) return;
      const now = this.ctx.currentTime;
      const freq = chimeScale[Math.floor(Math.random() * chimeScale.length)];
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.05, now + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 3.0);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 3.2);
      this.scheduleNextChime();
    }, delay);
  }

  public stop(): void {
    this.active = false;
    this.ambientStarted = false;
    if (this.chimeTimer !== null) {
      window.clearTimeout(this.chimeTimer);
      this.chimeTimer = null;
    }
    if (this.ctx && this.masterGain) {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(
        Math.max(0.001, this.masterGain.gain.value),
        now
      );
      this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
      window.setTimeout(() => {
        ctx.close().catch(() => {});
      }, 360);
    }
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
  }

  public dispose(): void {
    this.stop();
  }
}
