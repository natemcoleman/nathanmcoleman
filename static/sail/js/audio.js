export function createSoundEngine() {
  let ctx = null, masterGain = null, sfxGain = null, musicGain = null;
  let seaFilter = null, seaGain = null, windFilter = null, windGain = null;
  let musicTimer = null, noteStep = 0;
  let sfxOn = true, musicOn = true;

  const SCALE = [146.83, 164.81, 185.00, 220.00, 246.94, 293.66, 329.63, 369.99, 440.00, 493.88, 587.33];
  const MOTIF = [0, 3, 5, 7, 6, 3, 4, 1, 0, 5, 8, 7, 5, 3, 2, 0];

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();

    masterGain = ctx.createGain();
    masterGain.gain.value = 0.85;
    masterGain.connect(ctx.destination);

    sfxGain = ctx.createGain();
    sfxGain.gain.value = sfxOn ? 1.0 : 0.0;
    sfxGain.connect(masterGain);

    musicGain = ctx.createGain();
    musicGain.gain.value = musicOn ? 0.42 : 0.0;
    musicGain.connect(masterGain);

    const bufLen = ctx.sampleRate * 4;
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < bufLen; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.04) * 1.4;
    }

    const seaSrc = ctx.createBufferSource();
    seaSrc.buffer = noiseBuf;
    seaSrc.loop = true;
    seaFilter = ctx.createBiquadFilter();
    seaFilter.type = 'lowpass';
    seaFilter.frequency.value = 240;
    seaGain = ctx.createGain();
    seaGain.gain.value = 0.09;
    seaSrc.connect(seaFilter); seaFilter.connect(seaGain); seaGain.connect(sfxGain);
    seaSrc.start();

    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 520;
    windFilter.Q.value = 1.4;
    windGain = ctx.createGain();
    windGain.gain.value = 0.03;
    windSrc.connect(windFilter); windFilter.connect(windGain); windGain.connect(sfxGain);
    windSrc.start();

    if (musicTimer) clearInterval(musicTimer);
    musicTimer = setInterval(() => {
      if (!ctx || !musicOn || ctx.state !== 'running') return;
      if (noteStep % 8 === 7 && Math.random() < 0.45) { noteStep++; return; }
      playMusicVoice(SCALE[MOTIF[noteStep % MOTIF.length]], 3.6, 0.085);
      if (noteStep % 4 === 0) playMusicVoice(SCALE[0] * 0.5, 5.2, 0.07);
      noteStep++;
    }, 1650);
  }

  function playMusicVoice(freq, dur, peak) {
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc1 = ctx.createOscillator(), osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter(), env = ctx.createGain();
    osc1.type = 'triangle'; osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 1.002, now);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + dur);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.35);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc1.connect(filter); osc2.connect(filter); filter.connect(env); env.connect(musicGain);
    osc1.start(now); osc2.start(now);
    osc1.stop(now + dur + 0.05); osc2.stop(now + dur + 0.05);
  }

  function playNoiseBurst(freqStart, freqEnd, dur, gainPeak, q = 1.2) {
    if (!ctx || !sfxOn) return;
    const now = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass'; filt.Q.value = q;
    filt.frequency.setValueAtTime(freqStart, now);
    filt.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(gainPeak, now + dur * 0.18);
    env.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filt); filt.connect(env); env.connect(sfxGain);
    src.start(now);
  }

  // A gun: a low thump plus a noisy crack. `delay` (s) and `gain` let the same sound play as a
  // distant gun or as an echo coming back off cliffs.
  function playCannon(delay = 0, gain = 1, distant = false) {
    if (!ctx || !sfxOn) return;
    const t0 = ctx.currentTime + delay;
    const dur = distant ? 1.6 : 1.2;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(distant ? 700 : 2400, t0);
    lp.frequency.exponentialRampToValueAtTime(90, t0 + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(0.9 * gain, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(lp); lp.connect(env); env.connect(sfxGain);
    src.start(t0);
    const osc = ctx.createOscillator(), oenv = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(distant ? 60 : 80, t0);
    osc.frequency.exponentialRampToValueAtTime(32, t0 + 0.6);
    oenv.gain.setValueAtTime(0.0001, t0);
    oenv.gain.linearRampToValueAtTime(0.8 * gain, t0 + 0.01);
    oenv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.7);
    osc.connect(oenv); oenv.connect(sfxGain);
    osc.start(t0); osc.stop(t0 + 0.75);
  }

  return {
    init,
    playCannon,
    isSfxOn: () => sfxOn,
    isMusicOn: () => musicOn,
    setSfxOn(v) { sfxOn = v; if (sfxGain && ctx) sfxGain.gain.setTargetAtTime(v ? 1.0 : 0.0, ctx.currentTime, 0.05); },
    setMusicOn(v) { musicOn = v; if (musicGain && ctx) musicGain.gain.setTargetAtTime(v ? 0.42 : 0.0, ctx.currentTime, 0.12); },
    updateEnvironment(speedKnots, windKnots, isFocusedOptic, isChartOpen) {
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const speedNorm = Math.min(1, speedKnots / 11);
      const windNorm = Math.min(1, windKnots / 18);
      const indoorDamp = isChartOpen ? 0.45 : 1.0;
      seaFilter.frequency.setTargetAtTime(160 + speedNorm * 420, now, 0.15);
      seaGain.gain.setTargetAtTime((0.06 + speedNorm * 0.16) * indoorDamp, now, 0.15);
      windFilter.frequency.setTargetAtTime(380 + windNorm * 360, now, 0.2);
      windGain.gain.setTargetAtTime((0.015 + windNorm * 0.05) * indoorDamp, now, 0.2);
      if (musicGain && musicOn) musicGain.gain.setTargetAtTime(isFocusedOptic ? 0.22 : 0.42, now, 0.25);
    },
    playSailTrim(raising) { playNoiseBurst(raising ? 240 : 520, raising ? 620 : 210, 0.42, 0.18, 1.5); },
    playSextantTick() {
      if (!ctx || !sfxOn) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator(), env = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1850, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.022);
      env.gain.setValueAtTime(0.06, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
      osc.connect(env); env.connect(sfxGain);
      osc.start(now); osc.stop(now + 0.03);
    },
    playShadeFlip() { playNoiseBurst(1200, 700, 0.09, 0.12, 3.0); },
    playSpyglassSlide(opening) { playNoiseBurst(opening ? 320 : 680, opening ? 760 : 280, 0.24, 0.14, 2.4); },
    playChartInk() { playNoiseBurst(1400, 2200, 0.18, 0.14, 2.2); },
    playLeadSplash() {
      // Splash followed by hemp line whirring over the rail
      playNoiseBurst(900, 260, 0.22, 0.20, 0.9);
      setTimeout(() => playNoiseBurst(1600, 1100, 0.28, 0.08, 3.5), 140);
    },
    playShoalBump() {
      if (!ctx || !sfxOn) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator(), env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(115, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.28);
      env.gain.setValueAtTime(0.24, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.30);
      osc.connect(env); env.connect(sfxGain);
      osc.start(now); osc.stop(now + 0.32);
    },
    playShipBell(doubleStrike = false) {
      if (!ctx || !sfxOn) return;
      const strike = (offset) => {
        const now = ctx.currentTime + offset;
        [587.33, 1174.66, 1730.0, 2480.0].forEach((f, idx) => {
          const osc = ctx.createOscillator(), env = ctx.createGain();
          osc.type = idx === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(f, now);
          const amp = 0.16 / (idx + 1);
          const decay = 1.9 / (1 + idx * 0.6);
          env.gain.setValueAtTime(0.0001, now);
          env.gain.linearRampToValueAtTime(amp, now + 0.012);
          env.gain.exponentialRampToValueAtTime(0.0001, now + decay);
          osc.connect(env); env.connect(sfxGain);
          osc.start(now); osc.stop(now + decay + 0.05);
        });
      };
      strike(0);
      if (doubleStrike) strike(0.32);
    },
  };
}