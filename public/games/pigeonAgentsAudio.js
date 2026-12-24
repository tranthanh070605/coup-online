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

  function playTone(freqStart, freqEnd, dur, type = 'sine', vol = 0.14) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function playNoise(dur, filterFreq = 900, vol = 0.16, q = 1.2) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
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
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.setValueAtTime(q, now);
    const gain = c.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    noise.start(now);
    noise.stop(now + dur + 0.02);
  }

  window.PigeonAgentsAudio = {
    isMuted: () => muted,
    setMuted: (val) => {
      muted = Boolean(val);
    },
    toggleMute: () => {
      muted = !muted;
      return muted;
    },
    unlock: () => {
      ensureCtx();
    },
    playCoo: () => {
      playTone(460, 340, 0.18, 'sine', 0.07);
      setTimeout(() => playTone(390, 520, 0.22, 'sine', 0.06), 120);
    },
    playFlap: () => {
      playNoise(0.11, 340, 0.08, 0.8);
    },
    playPeck: () => {
      playTone(900, 360, 0.055, 'triangle', 0.09);
    },
    playCrumbEat: () => {
      playTone(520, 780, 0.12, 'sine', 0.12);
      setTimeout(() => playTone(780, 1040, 0.16, 'sine', 0.12), 90);
    },
    playMissionDone: () => {
      playTone(523, 659, 0.15, 'triangle', 0.14);
      setTimeout(() => playTone(659, 784, 0.16, 'triangle', 0.14), 120);
      setTimeout(() => playTone(784, 1046, 0.28, 'triangle', 0.16), 240);
    },
    playShot: (weaponId) => {
      if (weaponId === 'shotgun') {
        playNoise(0.28, 420, 0.28, 0.5);
        playTone(150, 42, 0.22, 'sawtooth', 0.22);
      } else if (weaponId === 'sniper') {
        playNoise(0.32, 1400, 0.26, 0.9);
        playTone(620, 95, 0.25, 'sawtooth', 0.18);
      } else {
        playNoise(0.09, 1600, 0.14, 1.3);
        playTone(320, 110, 0.08, 'triangle', 0.12);
      }
    },
    playFeatherBurst: () => {
      playNoise(0.24, 2100, 0.14, 0.6);
    },
    playPanic: () => {
      playNoise(0.55, 680, 0.18, 0.6);
      playTone(660, 920, 0.16, 'square', 0.07);
      setTimeout(() => playTone(920, 620, 0.2, 'square', 0.07), 160);
    },
    playGunLock: () => {
      playTone(220, 160, 0.16, 'sawtooth', 0.11);
    },
    playUavWarn: () => {
      playTone(540, 760, 0.18, 'triangle', 0.09);
      setTimeout(() => playTone(760, 980, 0.22, 'triangle', 0.09), 180);
    },
    playCratePickup: () => {
      playTone(440, 660, 0.11, 'sine', 0.12);
      setTimeout(() => playTone(660, 990, 0.15, 'sine', 0.12), 90);
    },
    playShieldBreak: () => {
      playNoise(0.22, 2600, 0.18, 1.2);
      playTone(880, 240, 0.24, 'triangle', 0.14);
    },
    playSmoke: () => {
      playNoise(0.55, 520, 0.18, 0.5);
    },
    playTurbo: () => {
      playTone(320, 980, 0.26, 'sawtooth', 0.08);
      setTimeout(() => playTone(620, 1280, 0.22, 'sine', 0.08), 110);
    },
    playRadar: () => {
      playTone(1120, 880, 0.28, 'sine', 0.1);
      setTimeout(() => playTone(1120, 880, 0.24, 'sine', 0.07), 320);
    },
  };
})();
