// All audio is synthesised with WebAudio (no recorded samples are bundled).
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private interior!: BiquadFilterNode;
  private engineOsc: OscillatorNode[] = [];
  private engineGain!: GainNode;
  private engineFilter!: BiquadFilterNode;
  private loops: Record<string, { g: GainNode; f: BiquadFilterNode }> = {};
  private noiseBuf!: AudioBuffer;
  private sirenGain!: GainNode;
  private sirenOsc!: OscillatorNode;
  volume = 0.6;

  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.interior = ctx.createBiquadFilter();
    this.interior.type = "lowpass";
    this.interior.frequency.value = 18000;
    this.interior.connect(this.master).connect(ctx.destination);
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = "lowpass";
    for (const [type, mult] of [["sawtooth", 1], ["square", 0.5], ["triangle", 2.01]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      const g = ctx.createGain();
      g.gain.value = mult === 1 ? 0.5 : 0.25;
      o.connect(g).connect(this.engineFilter);
      o.start();
      this.engineOsc.push(o);
    }
    this.engineFilter.connect(this.engineGain).connect(this.interior);
    for (const [name, type, freq] of [["road", "bandpass", 500], ["skid", "bandpass", 1900], ["rain", "highpass", 1400], ["wind", "lowpass", 420], ["city", "lowpass", 250]] as const) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      if (name === "skid") f.Q.value = 9;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(this.interior);
      src.start(0, Math.random());
      this.loops[name] = { g, f };
    }
    this.sirenOsc = ctx.createOscillator();
    this.sirenOsc.type = "triangle";
    this.sirenGain = ctx.createGain();
    this.sirenGain.gain.value = 0;
    this.sirenOsc.connect(this.sirenGain).connect(this.interior);
    this.sirenOsc.start();
  }

  setVolume(v: number) { this.volume = v; if (this.ctx) this.master.gain.value = v; }
  suspend() { void this.ctx?.suspend(); }

  update(s: { driving: boolean; rpm: number; throttle: number; cylinders?: number; speed: number; surfaceNoise: number; surfaceHz: number; skid: number; rain: number; wind: number; city: number; inside: boolean; cockpit: boolean; siren: number; time: number }) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const set = (p: AudioParam, v: number, k = 0.05) => p.setTargetAtTime(v, t, k);
    const firing = (s.rpm / 60) * 2;
    this.engineOsc.forEach((o, i) => set(o.frequency, firing * [1, 0.5, 2.01][i], 0.03));
    set(this.engineFilter.frequency, 250 + s.rpm * 0.18 + s.throttle * 900);
    set(this.engineGain.gain, s.driving ? 0.07 + s.throttle * 0.11 + s.rpm / 90000 : 0);
    const roll = s.driving ? Math.min(1, Math.abs(s.speed) / 30) : 0;
    set(this.loops.road.f.frequency, s.surfaceHz);
    set(this.loops.road.g.gain, roll * s.surfaceNoise * 0.5);
    set(this.loops.skid.g.gain, s.driving ? Math.min(0.3, s.skid * 0.25) : 0);
    set(this.loops.rain.g.gain, s.rain * (s.inside ? 0.05 : 0.22), 0.4);
    set(this.loops.wind.g.gain, Math.min(0.5, s.wind * 0.012 + roll * 0.12) * (s.inside ? 0.15 : 1), 0.4);
    set(this.loops.city.g.gain, s.city * 0.25, 1);
    set(this.interior.frequency, s.inside ? 1800 : s.cockpit && s.driving ? 2600 : 18000, 0.2);
    this.sirenOsc.frequency.setTargetAtTime(Math.sin(s.time * 4) > 0 ? 960 : 720, t, 0.04);
    set(this.sirenGain.gain, s.siren * 0.12, 0.2);
  }

  private burst(freq: number, dur: number, gain: number, type: OscillatorType = "square", slide = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), ctx.currentTime + dur);
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g).connect(this.interior);
    o.start();
    o.stop(ctx.currentTime + dur);
  }
  private noise(freq: number, dur: number, gain: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noiseBuf;
    f.type = "lowpass";
    f.frequency.value = freq;
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    src.connect(f).connect(g).connect(this.interior);
    src.start(0, Math.random());
    src.stop(ctx.currentTime + dur);
  }
  horn(vol = 0.16) { this.burst(415, 0.45, vol); this.burst(523, 0.45, vol); }
  thunder() { this.noise(180, 2.8, 0.9); }
  step(vol = 0.12) { this.noise(900, 0.07, vol); }
  shift() { this.noise(600, 0.1, 0.12); }
  crash(v: number) { this.noise(1200, 0.35, Math.min(0.8, v / 15)); }
  coin() { this.burst(880, 0.12, 0.1, "sine"); this.burst(1320, 0.25, 0.08, "sine"); }
  animal(kind: string, vol: number) {
    if (kind === "Sheep") this.burst(380, 0.6, vol, "sawtooth", 0.8);
    else if (kind === "Cow") this.burst(140, 1.1, vol, "sawtooth", 0.7);
    else if (kind === "Pug") this.burst(520, 0.12, vol, "square", 0.5);
    else if (kind === "cat") this.burst(700, 0.45, vol * 0.6, "triangle", 1.4);
    else this.burst(1900, 0.1, vol * 0.4, "sine", 1.3);
  }
}
