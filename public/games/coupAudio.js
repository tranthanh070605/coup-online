(() => {
  'use strict';

  const STORAGE_KEY = 'coup_audio_muted';

  let ctx = null;
  let muted = false;

  try {
    muted = typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    muted = false;
  }

  function saveMutePreference() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
      }
    } catch {
      // Ignore storage errors in private browsing
    }
  }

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

  function playTone(freqStart, freqEnd, dur, type = 'sine', vol = 0.12, delaySec = 0) {
    const c = ensureCtx();
    if (!c) return;
    const t0 = c.currentTime + delaySec;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freqStart), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function playNoise(dur, filterFreq = 1200, vol = 0.12, q = 1.2, delaySec = 0) {
    const c = ensureCtx();
    if (!c) return;
    const t0 = c.currentTime + delaySec;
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
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    noise.start(t0);
    noise.stop(t0 + dur + 0.02);
  }

  function playCardDeal() {
    playNoise(0.065, 2200, 0.09, 1.4, 0);
    playTone(260, 180, 0.04, 'triangle', 0.03, 0.01);
  }

  function playCardFlip() {
    playNoise(0.09, 1750, 0.11, 1.1, 0);
    playTone(420, 210, 0.065, 'triangle', 0.06, 0.01);
  }

  function playCoinClink(count = 1) {
    const n = Math.max(1, Math.min(4, Number(count) || 1));
    for (let i = 0; i < n; i += 1) {
      const d = i * 0.065;
      const base = 2400 + i * 240 + (i % 2) * 140;
      playTone(base, base * 1.08, 0.12, 'sine', 0.075, d);
      playTone(base * 1.5, base * 1.45, 0.08, 'triangle', 0.035, d + 0.005);
    }
  }

  function playTurnStart() {
    playTone(523.25, 523.25, 0.12, 'triangle', 0.1, 0);
    playTone(659.25, 659.25, 0.18, 'triangle', 0.11, 0.09);
  }

  function playActionDeclare() {
    playTone(340, 440, 0.09, 'sine', 0.07, 0);
  }

  function playChallenge() {
    playTone(220, 210, 0.22, 'sawtooth', 0.08, 0);
    playTone(311.13, 295, 0.24, 'sawtooth', 0.07, 0.05);
    playNoise(0.08, 1200, 0.06, 1.5, 0);
  }

  function playBlock() {
    playTone(196, 147, 0.2, 'triangle', 0.13, 0);
    playTone(392, 330, 0.18, 'sine', 0.09, 0.02);
    playNoise(0.07, 2600, 0.07, 2.0, 0);
  }

  function playCoupImpact() {
    playTone(145, 42, 0.34, 'sawtooth', 0.18, 0);
    playNoise(0.28, 380, 0.18, 0.6, 0);
    playTone(92, 36, 0.28, 'sine', 0.16, 0.04);
  }

  function playAssassinate() {
    playNoise(0.14, 3400, 0.14, 1.8, 0);
    playTone(880, 180, 0.16, 'sawtooth', 0.09, 0);
    playTone(140, 62, 0.2, 'triangle', 0.11, 0.06);
  }

  function playChallengeWin() {
    playTone(440, 554.37, 0.11, 'triangle', 0.1, 0);
    playTone(554.37, 659.25, 0.14, 'triangle', 0.11, 0.09);
    playTone(659.25, 880, 0.22, 'sine', 0.1, 0.18);
  }

  function playChallengeFail() {
    playTone(293.66, 261.63, 0.16, 'sawtooth', 0.08, 0);
    playTone(233.08, 174.61, 0.24, 'sawtooth', 0.09, 0.12);
  }

  function playVictory() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      playTone(f, f, idx === notes.length - 1 ? 0.42 : 0.14, 'triangle', 0.12, idx * 0.1);
    });
  }

  window.CoupAudio = {
    isMuted: () => muted,
    setMuted: (val) => {
      muted = Boolean(val);
      saveMutePreference();
      return muted;
    },
    toggleMute: () => {
      muted = !muted;
      saveMutePreference();
      return muted;
    },
    unlock: () => {
      ensureCtx();
    },
    playCardDeal,
    playCardFlip,
    playCoinClink,
    playTurnStart,
    playActionDeclare,
    playChallenge,
    playBlock,
    playCoupImpact,
    playAssassinate,
    playChallengeWin,
    playChallengeFail,
    playVictory,
  };
})();
