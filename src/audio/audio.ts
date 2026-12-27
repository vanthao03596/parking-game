/**
 * Every sound is synthesised: short envelopes on oscillators and filtered noise, tuned to sound like
 * plastic toys. The context is created on the first touch, as phones require.
 */
export class Sound {
  enabled = true;
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private lastBlip = 0;

  /** Call from inside a user gesture. Safe to call every time. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      const squash = this.ctx.createDynamicsCompressor();
      squash.threshold.value = -16;
      squash.ratio.value = 5;
      squash.release.value = 0.12;
      this.out = this.ctx.createGain();
      this.out.gain.value = 0.8;
      this.out.connect(squash).connect(this.ctx.destination);
      this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
  }

  get running(): boolean { return this.ctx?.state === 'running'; }

  pause(): void { void this.ctx?.suspend().catch(() => undefined); }

  private get live(): boolean { return this.enabled && this.ctx !== null; }

  private envelope(t: number, peak: number, attack: number, decay: number): GainNode {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(this.out);
    return g;
  }

  private tone(type: OscillatorType, from: number, to: number, delay: number, length: number, peak: number, attack = 0.004): void {
    const t = this.ctx!.currentTime + delay;
    const o = this.ctx!.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length);
    o.connect(this.envelope(t, peak, attack, length));
    o.start(t);
    o.stop(t + length + attack + 0.03);
  }

  private hiss(kind: BiquadFilterType, freq: number, q: number, delay: number, length: number, peak: number): void {
    const t = this.ctx!.currentTime + delay;
    const s = this.ctx!.createBufferSource();
    s.buffer = this.noise;
    const f = this.ctx!.createBiquadFilter();
    f.type = kind; f.frequency.value = freq; f.Q.value = q;
    s.connect(f).connect(this.envelope(t, peak, 0.002, length));
    s.start(t, Math.random() * 0.6, length + 0.05);
  }

  /** A row of engine putts, speeding up or fading away. */
  private putts(count: number, first: number, last: number, pitch: number, rise: number, peak: number, delay = 0): void {
    let at = delay;
    for (let i = 0; i < count; i++) {
      const k = i / Math.max(1, count - 1);
      const p = pitch * (1 + rise * k);
      this.tone('triangle', p * 1.7, p * 0.7, at, 0.055, peak * (rise < 0.35 ? 1 - k * 0.8 : 1));
      this.hiss('bandpass', p * 7, 1.4, at, 0.03, peak * 0.5 * (rise < 0.35 ? 1 - k * 0.8 : 1));
      at += first + (last - first) * k;
    }
  }

  engine(): void { if (this.live) this.putts(9, 0.062, 0.034, 92, 0.75, 0.32); }
  ride(): void { if (this.live) this.putts(15, 0.04, 0.05, 150, 0.3, 0.24); }
  park(): void { if (this.live) { this.tone('triangle', 300, 170, 0, 0.09, 0.16); this.hiss('bandpass', 900, 2, 0, 0.05, 0.1); } }

  private beep(delay: number, length: number, base: number, peak: number): void {
    this.tone('square', base, base, delay, length, peak, 0.008);
    this.tone('square', base * 1.26, base * 1.26, delay, length, peak * 0.7, 0.008);
  }

  horn(): void { if (this.live) { this.beep(0, 0.09, 415, 0.09); this.beep(0.13, 0.16, 415, 0.09); } }

  convoy(): void {
    if (!this.live) return;
    [0, 0.12, 0.24, 0.48, 0.6].forEach((d, i) => this.beep(d, i === 2 || i === 4 ? 0.2 : 0.08, [415, 494, 554, 494, 622][i]!, 0.085));
    this.ride();
  }

  ram(): void { if (this.live) { this.tone('sine', 190, 60, 0, 0.16, 0.6); this.hiss('lowpass', 1300, 0.8, 0, 0.09, 0.4); this.beep(0.02, 0.05, 520, 0.05); } }

  /** Plastic clack with a rattle of loose metal. Every next bike in the row is a step higher. */
  fall(step: number): void {
    if (!this.live) return;
    const up = Math.pow(2, [0, 2, 4, 7, 9, 12, 14, 16][Math.min(step, 7)]! / 12);
    this.tone('triangle', 420 * up, 230 * up, 0, 0.085, 0.5);
    this.tone('sine', 840 * up, 800 * up, 0, 0.13, 0.2);
    this.hiss('bandpass', 1900 * up, 2.2, 0, 0.045, 0.5);
    for (const [m, d, p] of [[5.4, 0.012, 0.05], [7.9, 0.03, 0.04], [11.3, 0.055, 0.03], [6.6, 0.085, 0.025]] as const) this.tone('sine', 420 * up * m, 415 * up * m, d, 0.09, p);
  }

  land(step: number): void {
    if (!this.live) return;
    const up = Math.pow(2, step / 12);
    this.tone('triangle', 250 * up, 140 * up, 0, 0.07, 0.24);
    this.tone('sine', 2300 * up, 2250 * up, 0.015, 0.06, 0.03);
  }

  hop(): void { if (this.live) this.tone('sine', 330, 760, 0, 0.13, 0.2); }
  pickup(): void { if (this.live) { this.tone('triangle', 659, 659, 0, 0.09, 0.22); this.tone('triangle', 988, 988, 0.07, 0.16, 0.22); this.tone('sine', 1976, 1976, 0.07, 0.12, 0.05); } }
  click(): void { if (this.live) { this.tone('triangle', 520, 360, 0, 0.05, 0.2); this.hiss('bandpass', 2400, 3, 0, 0.02, 0.14); } }
  peek(): void { if (this.live) { this.tone('sine', 520, 700, 0, 0.09, 0.12); this.tone('sine', 780, 1040, 0.06, 0.1, 0.09); } }

  win(): void {
    if (!this.live) return;
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => {
      const d = [0, 0.1, 0.2, 0.3, 0.46, 0.56, 0.66][i]!;
      this.tone('triangle', f, f, d, i > 5 ? 0.5 : 0.16, 0.26);
      this.tone('sine', f * 4, f * 4, d, 0.07, 0.045);
    });
  }

  star(index: number): void { if (this.live) { const f = [784, 988, 1319][index] ?? 1319; this.tone('triangle', f, f, 0, 0.22, 0.24); this.tone('sine', f * 2, f * 2, 0.02, 0.2, 0.08); } }

  lose(): void {
    if (!this.live) return;
    [392, 370, 349, 294].forEach((f, i) => {
      const d = i * 0.17;
      this.tone('sawtooth', f, i === 3 ? f * 0.84 : f * 0.985, d, i === 3 ? 0.5 : 0.14, 0.09, 0.015);
      this.tone('triangle', f / 2, f / 2, d, 0.16, 0.16);
    });
  }

  /** The attendant mumbling: one blip per syllable, following the tones of the sentence. */
  speak(text: string): void {
    if (!this.live) return;
    const now = this.ctx!.currentTime;
    if (now - this.lastBlip < 0.3) return;
    this.lastBlip = now;
    text.split(/\s+/).slice(0, 9).forEach((word, i) => {
      const s = word.normalize('NFD');
      const [a, b] = /\u0301/.test(s) ? [1, 1.28] : /\u0300/.test(s) ? [0.92, 0.74] : /\u0309/.test(s) ? [0.9, 1.05] : /\u0303/.test(s) ? [0.95, 1.22] : /\u0323/.test(s) ? [0.8, 0.66] : [1.04, 1.04];
      const f = 205 + ((word.length * 13) % 30);
      this.tone('square', f * a, f * b, i * 0.095, 0.06, 0.05, 0.008);
      this.tone('triangle', f * 2 * a, f * 2 * b, i * 0.095, 0.055, 0.1, 0.008);
    });
  }
}

/** Phone buzzes. Quietly does nothing where the browser has no vibration (all iPhones). */
export class Haptics {
  enabled = true;
  get supported(): boolean { return typeof navigator.vibrate === 'function'; }
  buzz(pattern: number | number[]): void {
    if (!this.enabled || !this.supported) return;
    try { navigator.vibrate(pattern); } catch { /* some webviews forbid it */ }
  }
}
