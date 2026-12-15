(() => {
  'use strict';

  const RATE_STORAGE_KEY = 'ww_voice_rate';
  const PREFERRED_VI_HINTS = ['hoaimy', 'namminh', 'linh', 'an', 'google', 'natural', 'microsoft'];

  function stripEmoji(text) {
    return String(text || '')
      .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function loadSavedRate() {
    try {
      const raw = Number(localStorage.getItem(RATE_STORAGE_KEY));
      if (raw === 0.9 || raw === 1 || raw === 1.15) return raw;
    } catch {
      // Ignore storage errors in private browsing
    }
    return 1.0;
  }

  function createController(options = {}) {
    const onVoicesChanged = typeof options.onVoicesChanged === 'function' ? options.onVoicesChanged : () => {};
    const synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
    const AudioCtx = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;

    let audioCtx = null;
    let ambientNodes = null;
    let ambientActive = false;
    let speakerOverride = null; // null => auto (true for host, false for guests)
    let ambientEnabled = true;
    let rate = loadSavedRate();
    let selectedViVoice = null;
    let voicesLoaded = false;

    let lastRoomCode = '';
    let lastSpokenSeq = null;
    let latestCueText = '';

    function ensureAudioCtx() {
      if (!AudioCtx) return null;
      if (!audioCtx) {
        try {
          audioCtx = new AudioCtx();
        } catch {
          return null;
        }
      }
      if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      return audioCtx;
    }

    function pickBestVietnameseVoice() {
      if (!synth || typeof synth.getVoices !== 'function') return null;
      const voices = synth.getVoices() || [];
      if (voices.length > 0) voicesLoaded = true;
      const viVoices = voices.filter((v) => v && typeof v.lang === 'string' && v.lang.toLowerCase().startsWith('vi'));
      if (viVoices.length === 0) return null;

      let best = viVoices[0];
      let bestScore = -1;
      for (const v of viVoices) {
        const hay = `${v.name || ''} ${v.voiceURI || ''}`.toLowerCase();
        let score = 0;
        if (v.localService === false) score += 2;
        PREFERRED_VI_HINTS.forEach((hint, idx) => {
          if (hay.includes(hint)) score += 10 - idx;
        });
        if (score > bestScore) {
          bestScore = score;
          best = v;
        }
      }
      return best;
    }

    function refreshVoices() {
      selectedViVoice = pickBestVietnameseVoice();
      onVoicesChanged(getVoiceStatus());
    }

    if (synth) {
      refreshVoices();
      if (typeof synth.addEventListener === 'function') {
        synth.addEventListener('voiceschanged', refreshVoices);
      } else if ('onvoiceschanged' in synth) {
        synth.onvoiceschanged = refreshVoices;
      }
    }

    function getVoiceStatus() {
      if (!synth) {
        return {
          supported: false,
          hasVietnamese: false,
          voiceName: null,
          label: 'Trình duyệt không hỗ trợ đọc giọng nói (TTS) — vẫn hiện chữ hướng dẫn.',
        };
      }
      if (selectedViVoice) {
        return {
          supported: true,
          hasVietnamese: true,
          voiceName: selectedViVoice.name,
          label: `✅ Sẵn sàng giọng Tiếng Việt: ${selectedViVoice.name}`,
        };
      }
      return {
        supported: true,
        hasVietnamese: false,
        voiceName: null,
        label: voicesLoaded
          ? '⚠️ Máy chưa có gói giọng Tiếng Việt (sẽ đọc mặc định hoặc đổi máy khác làm loa).'
          : '⏳ Đang kiểm tra giọng đọc trên máy...',
      };
    }

    function isSpeakerEnabled(isHost) {
      if (speakerOverride !== null) return speakerOverride;
      return Boolean(isHost);
    }

    function setSpeakerEnabled(enabled) {
      speakerOverride = Boolean(enabled);
      if (!speakerOverride) {
        stopSpeech();
        stopAmbient();
      }
    }

    function isAmbientEnabled() {
      return ambientEnabled;
    }

    function setAmbientEnabled(enabled) {
      ambientEnabled = Boolean(enabled);
      if (!ambientEnabled) {
        stopAmbient();
      }
    }

    function getRate() {
      return rate;
    }

    function setRate(nextRate) {
      const num = Number(nextRate);
      if (num === 0.9 || num === 1 || num === 1.15) {
        rate = num;
        try {
          localStorage.setItem(RATE_STORAGE_KEY, String(rate));
        } catch {
          // Ignore storage error
        }
      }
    }

    function playChime(kind) {
      if (!kind) return;
      const ctx = ensureAudioCtx();
      if (!ctx) return;

      const now = ctx.currentTime;
      const presets = {
        night: [
          { freq: 440, delay: 0, dur: 0.35, gain: 0.08, type: 'sine' },
          { freq: 329.63, delay: 0.18, dur: 0.48, gain: 0.08, type: 'sine' },
        ],
        wake: [
          { freq: 523.25, delay: 0, dur: 0.2, gain: 0.08, type: 'triangle' },
          { freq: 659.25, delay: 0.14, dur: 0.3, gain: 0.08, type: 'triangle' },
        ],
        sleep: [
          { freq: 392.0, delay: 0, dur: 0.28, gain: 0.07, type: 'sine' },
          { freq: 293.66, delay: 0.14, dur: 0.42, gain: 0.07, type: 'sine' },
        ],
        dawn: [
          { freq: 523.25, delay: 0, dur: 0.22, gain: 0.08, type: 'triangle' },
          { freq: 659.25, delay: 0.14, dur: 0.24, gain: 0.08, type: 'triangle' },
          { freq: 783.99, delay: 0.28, dur: 0.45, gain: 0.09, type: 'triangle' },
        ],
      };

      const notes = presets[kind];
      if (!notes) return;

      for (const n of notes) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = n.type;
        osc.frequency.setValueAtTime(n.freq, now + n.delay);
        g.gain.setValueAtTime(0.0001, now + n.delay);
        g.gain.exponentialRampToValueAtTime(n.gain, now + n.delay + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, now + n.delay + n.dur);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + n.delay);
        osc.stop(now + n.delay + n.dur + 0.03);
      }
    }

    function startAmbient() {
      if (ambientActive) return;
      const ctx = ensureAudioCtx();
      if (!ctx) return;

      try {
        const bufferSize = ctx.sampleRate * 3;
        const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        let lastOut = 0;
        for (let i = 0; i < bufferSize; i += 1) {
          const white = Math.random() * 2 - 1;
          // Soft brownian-tinted noise for smooth forest breeze
          lastOut = (lastOut + 0.03 * white) / 1.03;
          data[i] = lastOut * 2.5;
        }

        const source = ctx.createBufferSource();
        source.buffer = noiseBuffer;
        source.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(280, ctx.currentTime);
        filter.Q.setValueAtTime(0.7, ctx.currentTime);

        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(0.14, ctx.currentTime);
        lfoGain.gain.setValueAtTime(95, ctx.currentTime);
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);

        const masterGain = ctx.createGain();
        masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
        masterGain.gain.linearRampToValueAtTime(0.04, ctx.currentTime + 0.8);

        source.connect(filter);
        filter.connect(masterGain);
        masterGain.connect(ctx.destination);

        source.start();
        lfo.start();
        ambientNodes = { source, lfo, masterGain };
        ambientActive = true;
      } catch {
        ambientNodes = null;
        ambientActive = false;
      }
    }

    function stopAmbient() {
      if (!ambientActive || !ambientNodes) {
        ambientActive = false;
        ambientNodes = null;
        return;
      }
      const nodes = ambientNodes;
      ambientNodes = null;
      ambientActive = false;
      const ctx = audioCtx;
      if (!ctx) return;

      try {
        const now = ctx.currentTime;
        nodes.masterGain.gain.cancelScheduledValues(now);
        nodes.masterGain.gain.setValueAtTime(Math.max(0.0001, nodes.masterGain.gain.value), now);
        nodes.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.6);
        setTimeout(() => {
          try {
            nodes.source.stop();
            nodes.lfo.stop();
            nodes.source.disconnect();
            nodes.lfo.disconnect();
            nodes.masterGain.disconnect();
          } catch {
            // Ignore cleanup errors
          }
        }, 700);
      } catch {
        // Ignore fade errors
      }
    }

    function stopSpeech() {
      if (!synth) return;
      try {
        synth.cancel();
      } catch {
        // Ignore cancel errors
      }
    }

    function unlock() {
      ensureAudioCtx();
      if (synth) {
        try {
          if (synth.paused) synth.resume();
          // Prime mobile browsers without making sound
          const prime = new SpeechSynthesisUtterance('');
          prime.volume = 0;
          synth.speak(prime);
        } catch {
          // Ignore unlock errors
        }
      }
    }

    function speakText(text, { chime = null, interrupt = false } = {}) {
      const clean = stripEmoji(text);
      if (!clean) return;
      if (chime) {
        playChime(chime);
      }
      if (!synth) return;

      try {
        if (interrupt) {
          synth.cancel();
        }
        if (synth.paused) {
          synth.resume();
        }
        const utter = new SpeechSynthesisUtterance(clean);
        utter.lang = 'vi-VN';
        utter.rate = rate;
        if (!selectedViVoice) {
          selectedViVoice = pickBestVietnameseVoice();
        }
        if (selectedViVoice) {
          utter.voice = selectedViVoice;
        }
        synth.speak(utter);
      } catch {
        // Ignore TTS failures gracefully
      }
    }

    function speakTest() {
      unlock();
      speakText(
        'Xin chào cả làng! Tôi là Quản trò Ma Sói. Đêm nay tất cả mọi người hãy nhắm mắt và đi ngủ.',
        { chime: 'wake', interrupt: true },
      );
    }

    function replayLatest() {
      unlock();
      if (!latestCueText) return;
      speakText(latestCueText, { chime: 'wake', interrupt: true });
    }

    function chimeForCueKind(kind) {
      if (kind === 'NIGHT_START') return 'night';
      if (kind === 'WAKE' || kind === 'WOLF_TIEBREAK') return 'wake';
      if (kind === 'SLEEP') return 'sleep';
      if (kind === 'DAWN' || kind === 'GAME_OVER') return 'dawn';
      return null;
    }

    function syncFromState(state, { isHost = false, replayFromStart = false } = {}) {
      if (!state || !state.inPersonMode || state.phase === 'LOBBY') {
        stopAmbient();
        if (!state || state.phase === 'LOBBY') {
          stopSpeech();
          lastSpokenSeq = null;
          latestCueText = '';
          if (state && state.code) {
            lastRoomCode = state.code;
          }
        }
        return;
      }

      if (state.code !== lastRoomCode) {
        lastRoomCode = state.code;
        lastSpokenSeq = null;
        latestCueText = '';
      }

      const cues = Array.isArray(state.voiceCues) ? state.voiceCues : [];
      if (cues.length > 0) {
        latestCueText = cues[cues.length - 1].text || latestCueText;
      }

      if (lastSpokenSeq === null) {
        if (replayFromStart) {
          lastSpokenSeq = 0;
        } else {
          lastSpokenSeq = cues.length > 0 ? cues[cues.length - 1].seq : 0;
          updateAmbientForState(state, isHost);
          return;
        }
      }

      const speakEnabled = isSpeakerEnabled(isHost);
      for (const cue of cues) {
        if (!cue || cue.seq <= lastSpokenSeq) continue;
        lastSpokenSeq = cue.seq;
        latestCueText = cue.text || latestCueText;
        if (speakEnabled) {
          speakText(cue.text, {
            chime: chimeForCueKind(cue.kind),
            interrupt: cue.kind === 'WAKE',
          });
        }
      }

      updateAmbientForState(state, isHost);
    }

    function updateAmbientForState(state, isHost) {
      const isNight = Boolean(state && state.phase && state.phase.startsWith('WW_NIGHT_'));
      const shouldPlay = Boolean(state && state.inPersonMode && isNight && isSpeakerEnabled(isHost) && ambientEnabled);
      if (shouldPlay) {
        startAmbient();
      } else {
        stopAmbient();
      }
    }

    function resetForLobby() {
      stopAmbient();
      stopSpeech();
      lastSpokenSeq = null;
      latestCueText = '';
    }

    return {
      isSupported: () => Boolean(synth),
      getVoiceStatus,
      isSpeakerEnabled,
      setSpeakerEnabled,
      isAmbientEnabled,
      setAmbientEnabled,
      getRate,
      setRate,
      unlock,
      speakText,
      speakTest,
      replayLatest,
      syncFromState,
      resetForLobby,
    };
  }

  window.WerewolfVoice = {
    createController,
  };
})();
