(() => {
  'use strict';

  const STORAGE_KEY = 'sw_muted';
  let audioCtx = null;
  let muted = false;

  try {
    muted = localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    muted = false;
  }

  function ensureCtx() {
    if (muted || typeof window === 'undefined') return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) {
      try { audioCtx = new AC(); } catch { return null; }
    }
    if (audioCtx.state === 'suspended') {
      try { audioCtx.resume(); } catch {}
    }
    return audioCtx;
  }

  function tone(freq, dur, type = 'sine', vol = 0.08, endFreq = null, delay = 0) {
    const ctx = ensureCtx();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    }
    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function play(name) {
    if (muted) return;
    switch (name) {
      case 'step':
        tone(160, 0.05, 'triangle', 0.03, 90);
        break;
      case 'jump':
        // Soft paper "boing"
        tone(220, 0.14, 'sine', 0.09, 440);
        tone(360, 0.09, 'triangle', 0.05, 520, 0.05);
        break;
      case 'slash':
        tone(520, 0.09, 'sawtooth', 0.12, 90);
        tone(180, 0.16, 'square', 0.08, 60, 0.05);
        break;
      case 'morph':
        tone(280, 0.12, 'triangle', 0.07, 460);
        tone(420, 0.14, 'sine', 0.07, 260, 0.1);
        break;
      case 'scribble':
        tone(760, 0.05, 'triangle', 0.04, 620);
        break;
      case 'tick':
        tone(880, 0.05, 'square', 0.06, 660);
        break;
      case 'bell':
        tone(660, 0.28, 'sine', 0.12, 650);
        tone(990, 0.35, 'triangle', 0.08, 980, 0.04);
        break;
      case 'vote':
        tone(480, 0.09, 'triangle', 0.07, 640);
        break;
      case 'win':
        tone(523, 0.15, 'triangle', 0.1);
        tone(659, 0.15, 'triangle', 0.1, null, 0.12);
        tone(784, 0.28, 'triangle', 0.12, null, 0.24);
        break;
      case 'lose':
        tone(349, 0.2, 'sawtooth', 0.08, 280);
        tone(262, 0.35, 'sawtooth', 0.09, 175, 0.18);
        break;
      case 'paper':
        tone(920, 0.08, 'sawtooth', 0.06, 260);
        tone(540, 0.09, 'triangle', 0.05, 880, 0.05);
        break;
      case 'lights_off':
        tone(260, 0.25, 'sawtooth', 0.09, 95);
        break;
      case 'lights_on':
        tone(420, 0.12, 'triangle', 0.08, 720);
        tone(680, 0.14, 'sine', 0.07, 880, 0.06);
        break;
      case 'pickup':
        tone(520, 0.08, 'triangle', 0.08, 780);
        break;
      case 'erase':
        tone(320, 0.1, 'sine', 0.07, 620);
        tone(480, 0.08, 'triangle', 0.05, 280, 0.06);
        break;
      case 'spin':
        tone(440, 0.06, 'sine', 0.05, 580);
        break;
      default:
        break;
    }
  }

  window.ScribbleWolfAudio = {
    isMuted: () => muted,
    setMuted(val) {
      muted = Boolean(val);
      try { localStorage.setItem(STORAGE_KEY, muted ? '1' : '0'); } catch {}
    },
    toggleMute() {
      this.setMuted(!muted);
      return muted;
    },
    play,
  };
})();
