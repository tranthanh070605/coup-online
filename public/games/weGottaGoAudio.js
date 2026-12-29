(() => {
  'use strict';

  let audioCtx = null;
  let muted = false;

  try {
    muted = localStorage.getItem('wgg_muted') === '1';
  } catch {}

  function ensureCtx() {
    if (muted || typeof window === 'undefined') return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        audioCtx = new AC();
      } catch {
        return null;
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function noiseBurst(ctx, dur, freq, q, gainVal) {
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainVal, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();
  }

  function tone(ctx, type, startFreq, endFreq, dur, gainVal) {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), now + dur);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  const api = {
    isMuted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      try {
        localStorage.setItem('wgg_muted', muted ? '1' : '0');
      } catch {}
      return muted;
    },
    playFart() {
      const ctx = ensureCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(115 + Math.random() * 40, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.34);
      lfo.frequency.value = 26 + Math.random() * 14;
      lfoGain.gain.value = 28;
      lfo.connect(lfoGain).connect(osc.frequency);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      lfo.start(now);
      osc.stop(now + 0.38);
      lfo.stop(now + 0.38);
      noiseBurst(ctx, 0.25, 220, 1.4, 0.14);
    },
    playShart() {
      const ctx = ensureCtx();
      if (!ctx) return;
      tone(ctx, 'sawtooth', 95, 32, 0.55, 0.28);
      noiseBurst(ctx, 0.48, 360, 0.9, 0.26);
    },
    playHeartbeat() {
      const ctx = ensureCtx();
      if (!ctx) return;
      tone(ctx, 'sine', 68, 42, 0.12, 0.22);
      setTimeout(() => {
        if (!muted && audioCtx) tone(audioCtx, 'sine', 58, 36, 0.14, 0.18);
      }, 150);
    },
    playJumpscare() {
      const ctx = ensureCtx();
      if (!ctx) return;
      tone(ctx, 'sawtooth', 180, 920, 0.28, 0.26);
      tone(ctx, 'square', 640, 120, 0.42, 0.22);
      noiseBurst(ctx, 0.4, 1200, 1.1, 0.25);
    },
    playPoke() {
      const ctx = ensureCtx();
      if (!ctx) return;
      tone(ctx, 'triangle', 320, 1180, 0.16, 0.24);
      setTimeout(() => {
        if (!muted && audioCtx) tone(audioCtx, 'sawtooth', 760, 220, 0.18, 0.18);
      }, 120);
    },
    playKick() {
      const ctx = ensureCtx();
      if (!ctx) return;
      tone(ctx, 'sine', 160, 48, 0.15, 0.24);
      noiseBurst(ctx, 0.1, 420, 1.8, 0.14);
    },
    playUnlock() {
      const ctx = ensureCtx();
      if (!ctx) return;
      tone(ctx, 'triangle', 520, 780, 0.14, 0.18);
      setTimeout(() => {
        if (!muted && audioCtx) tone(audioCtx, 'triangle', 780, 1040, 0.22, 0.2);
      }, 120);
    },
    playFlush() {
      const ctx = ensureCtx();
      if (!ctx) return;
      noiseBurst(ctx, 0.9, 680, 0.7, 0.2);
      tone(ctx, 'sine', 280, 140, 0.45, 0.08);
    },
    playPickup() {
      const ctx = ensureCtx();
      if (!ctx) return;
      tone(ctx, 'sine', 520, 880, 0.11, 0.16);
    },
    playThrow() {
      const ctx = ensureCtx();
      if (!ctx) return;
      noiseBurst(ctx, 0.14, 900, 2.0, 0.12);
    },
    playGhostSpook() {
      const ctx = ensureCtx();
      if (!ctx) return;
      tone(ctx, 'sine', 420, 760, 0.28, 0.18);
      tone(ctx, 'sine', 440, 290, 0.36, 0.14);
    },
    playEmoteSos() {
      const ctx = ensureCtx();
      if (!ctx) return;
      tone(ctx, 'triangle', 680, 980, 0.12, 0.16);
      setTimeout(() => {
        if (!muted && audioCtx) tone(audioCtx, 'triangle', 980, 680, 0.14, 0.16);
      }, 110);
      setTimeout(() => {
        if (!muted && audioCtx) tone(audioCtx, 'triangle', 760, 1180, 0.16, 0.16);
      }, 240);
    },
    playEmoteTwerk() {
      const ctx = ensureCtx();
      if (!ctx) return;
      tone(ctx, 'sawtooth', 160, 290, 0.11, 0.14);
      setTimeout(() => {
        if (!muted && audioCtx) tone(audioCtx, 'sawtooth', 140, 320, 0.11, 0.14);
      }, 120);
      setTimeout(() => {
        if (!muted && audioCtx) tone(audioCtx, 'triangle', 190, 95, 0.18, 0.16);
      }, 240);
    },
    playVictory() {
      const ctx = ensureCtx();
      if (!ctx) return;
      [523, 659, 784, 1047].forEach((freq, i) => {
        setTimeout(() => {
          if (!muted && audioCtx) tone(audioCtx, 'triangle', freq, freq, 0.22, 0.18);
        }, i * 110);
      });
    },
    playPerfectFart() {
      const ctx = ensureCtx();
      if (!ctx) return;
      tone(ctx, 'sawtooth', 140, 75, 0.28, 0.2);
      noiseBurst(ctx, 0.24, 340, 1.8, 0.18);
      setTimeout(() => {
        if (!muted && audioCtx) tone(audioCtx, 'triangle', 587, 880, 0.18, 0.18);
      }, 90);
    },
    playStrain() {
      const ctx = ensureCtx();
      if (!ctx) return;
      tone(ctx, 'sawtooth', 88, 38, 0.42, 0.26);
      noiseBurst(ctx, 0.35, 290, 0.9, 0.22);
    },
    playFingerPull() {
      const ctx = ensureCtx();
      if (!ctx) return;
      tone(ctx, 'triangle', 480, 260, 0.12, 0.16);
      setTimeout(() => {
        if (!muted && audioCtx) api.playPerfectFart();
      }, 90);
    },
    playRevive() {
      const ctx = ensureCtx();
      if (!ctx) return;
      [392, 523, 659, 784].forEach((f, i) => {
        setTimeout(() => {
          if (!muted && audioCtx) tone(audioCtx, 'sine', f, f * 1.08, 0.18, 0.18);
        }, i * 75);
      });
    },
    playCoin() {
      const ctx = ensureCtx();
      if (!ctx) return;
      tone(ctx, 'sine', 988, 1319, 0.14, 0.18);
    },
    playGasCloud() {
      const ctx = ensureCtx();
      if (!ctx) return;
      noiseBurst(ctx, 0.65, 420, 0.8, 0.24);
      tone(ctx, 'sawtooth', 180, 55, 0.4, 0.16);
    },
    playMonsterDie() {
      const ctx = ensureCtx();
      if (!ctx) return;
      tone(ctx, 'sawtooth', 320, 62, 0.45, 0.22);
      noiseBurst(ctx, 0.3, 520, 1.2, 0.18);
    },
    playTapeworm() {
      const ctx = ensureCtx();
      if (!ctx) return;
      tone(ctx, 'square', 220, 520, 0.22, 0.16);
      noiseBurst(ctx, 0.28, 700, 1.5, 0.18);
    },
    playBuy() {
      const ctx = ensureCtx();
      if (!ctx) return;
      tone(ctx, 'triangle', 740, 1047, 0.16, 0.18);
    },
    playBlaster() {
      const ctx = ensureCtx();
      if (!ctx) return;
      tone(ctx, 'sawtooth', 920, 180, 0.2, 0.2);
      noiseBurst(ctx, 0.16, 1100, 2.2, 0.15);
    },
  };

  window.WeGottaGoAudio = api;
})();
