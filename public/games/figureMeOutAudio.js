(() => {
  'use strict';

  let ctx = null;
  let muted = false;

  function ensureCtx() {
    if (muted) return null;
    if (!ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone(freqStart, freqEnd, dur, type = 'sine', vol = 0.14, delay = 0) {
    const c = ensureCtx();
    if (!c) return;
    const t0 = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function playNoise(dur, filterFreq = 900, vol = 0.16, q = 1.2, delay = 0) {
    const c = ensureCtx();
    if (!c) return;
    const t0 = c.currentTime + delay;
    const bufferSize = Math.max(1, Math.floor(c.sampleRate * dur));
    const buffer = c.createBuffer(1, bufferSize, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = c.createBufferSource();
    noise.buffer = buffer;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, t0);
    filter.Q.setValueAtTime(q, t0);
    const gain = c.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    noise.start(t0);
    noise.stop(t0 + dur + 0.02);
  }

  window.FigureMeOutAudio = {
    isMuted: () => muted,
    setMuted: (val) => { muted = Boolean(val); },
    toggleMute: () => {
      muted = !muted;
      return muted;
    },
    unlock: () => { ensureCtx(); },

    playKeyClick: () => {
      playTone(680, 420, 0.04, 'triangle', 0.10);
      playNoise(0.025, 2800, 0.08, 2.2);
    },
    playKeyBack: () => {
      playTone(420, 260, 0.05, 'triangle', 0.09);
    },
    playElimHit: () => {
      playTone(880, 1320, 0.12, 'triangle', 0.16, 0);
      playTone(1320, 1760, 0.22, 'sine', 0.16, 0.08);
      playNoise(0.18, 1200, 0.14, 0.8, 0.04);
    },
    playWrongBuzz: () => {
      playTone(190, 145, 0.18, 'sawtooth', 0.13, 0);
      playTone(160, 120, 0.22, 'sawtooth', 0.12, 0.12);
    },
    playCameraSnap: () => {
      playNoise(0.06, 3600, 0.20, 1.8, 0);
      playTone(1400, 620, 0.045, 'square', 0.06, 0.015);
      playTone(520, 1900, 0.22, 'sine', 0.04, 0.08);
    },
    playSmokePop: () => {
      playTone(220, 90, 0.12, 'sine', 0.15, 0);
      playNoise(0.55, 580, 0.17, 0.55, 0.05);
    },
    playFlashBang: () => {
      playNoise(0.28, 2400, 0.24, 0.6, 0);
      playTone(2900, 2600, 0.7, 'sine', 0.08, 0.04);
    },
    playCratePickup: () => {
      playTone(523, 659, 0.09, 'triangle', 0.13, 0);
      playTone(659, 987, 0.16, 'triangle', 0.13, 0.07);
    },
    playVisorOn: () => {
      playTone(440, 880, 0.18, 'sine', 0.13, 0);
      playTone(880, 1180, 0.14, 'triangle', 0.09, 0.10);
    },
    playReroll: () => {
      playTone(400, 600, 0.06, 'square', 0.06, 0);
      playTone(550, 820, 0.06, 'square', 0.06, 0.06);
      playTone(740, 1120, 0.10, 'square', 0.07, 0.12);
    },
    playCountdownBeep: (go = false) => {
      if (go) playTone(880, 1320, 0.28, 'triangle', 0.16);
      else playTone(440, 420, 0.12, 'triangle', 0.12);
    },
    playVictory: () => {
      playTone(523, 659, 0.16, 'triangle', 0.15, 0);
      playTone(659, 784, 0.16, 'triangle', 0.15, 0.14);
      playTone(784, 1046, 0.34, 'triangle', 0.18, 0.28);
    },
    playCampWarn: () => {
      playTone(520, 440, 0.08, 'square', 0.08, 0);
    },
    playForceSpin: () => {
      playTone(300, 920, 0.18, 'sawtooth', 0.15, 0);
      playTone(920, 260, 0.28, 'sawtooth', 0.15, 0.14);
      playNoise(0.24, 1600, 0.15, 0.9, 0.02);
    },
    playPinPull: () => {
      playTone(1350, 920, 0.045, 'triangle', 0.11, 0);
      playTone(1950, 1480, 0.055, 'sine', 0.09, 0.05);
    },
    playThrowWhoosh: () => {
      playNoise(0.18, 720, 0.18, 0.7, 0);
      playTone(420, 160, 0.12, 'sine', 0.08, 0.01);
    },
    playGrenadeBounce: () => {
      playTone(1050, 480, 0.045, 'triangle', 0.11, 0);
      playNoise(0.03, 2400, 0.07, 1.8, 0);
    },
  };
})();
