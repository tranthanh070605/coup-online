(() => {
  'use strict';

  const { escapeHtml } = window.GameRegistry;
  const { computeSeatPositions, getOrderedOpponents, formatCountdown } = window.RoundTable;
  const { clampAnchorPosition } = window.TableFX;

  const WW_ROLES = {
    WEREWOLF: {
      id: 'WEREWOLF',
      name: 'Ma Sói',
      icon: '🐺',
      team: 'WOLF',
      color: '#ef4444',
      shortDesc: 'Cùng bầy chọn 1 người để cắn mỗi đêm.',
    },
    WOLF_SEER: {
      id: 'WOLF_SEER',
      name: 'Sói Tiên Tri',
      icon: '👁️',
      team: 'WOLF',
      color: '#f97316',
      shortDesc: 'Cắn cùng bầy & soi chính xác chức năng 1 người mỗi đêm.',
    },
    CURSED_WOLF: {
      id: 'CURSED_WOLF',
      name: 'Sói Nguyền',
      icon: '🩸',
      team: 'WOLF',
      color: '#dc2626',
      shortDesc: '1 lần/trận nguyền nạn nhân bị cắn thành Ma Sói thay vì giết.',
    },
    STEALTH_WOLF: {
      id: 'STEALTH_WOLF',
      name: 'Sói Ẩn Mình',
      icon: '🌫️',
      team: 'WOLF',
      color: '#fb7185',
      shortDesc: 'Cắn cùng bầy; bị Tiên tri soi sẽ ra kết quả Phe Dân.',
    },
    SHAMAN_WOLF: {
      id: 'SHAMAN_WOLF',
      name: 'Sói Tà Thuật',
      icon: '🎭',
      team: 'WOLF',
      color: '#e11d48',
      shortDesc: 'Cắn cùng bầy & ếm 1 người khiến Tiên tri soi ra Phe Sói đêm đó.',
    },
    WOLF_CUB: {
      id: 'WOLF_CUB',
      name: 'Sói Con',
      icon: '🐾',
      team: 'WOLF',
      color: '#fb923c',
      shortDesc: 'Cắn cùng bầy; nếu bị treo cổ ban ngày, đêm sau Sói cắn 2 người.',
    },
    TRAITOR: {
      id: 'TRAITOR',
      name: 'Kẻ Phản Bội',
      icon: '🐍',
      team: 'WOLF',
      color: '#b91c1c',
      shortDesc: 'Biết bầy Sói & chat Sói, không đi cắn; Tiên tri soi ra Phe Dân.',
    },
    VILLAGER: {
      id: 'VILLAGER',
      name: 'Dân làng',
      icon: '🧑‍🌾',
      team: 'VILLAGE',
      color: '#22c55e',
      shortDesc: 'Không có kỹ năng đêm; suy luận và bỏ phiếu ban ngày.',
    },
    GUARD: {
      id: 'GUARD',
      name: 'Bảo vệ',
      icon: '🛡️',
      team: 'VILLAGE',
      color: '#38bdf8',
      shortDesc: 'Bảo vệ 1 người khỏi Sói & Sát Nhân (không 2 đêm liên tiếp).',
    },
    SEER: {
      id: 'SEER',
      name: 'Tiên tri',
      icon: '🔮',
      team: 'VILLAGE',
      color: '#a855f7',
      shortDesc: 'Soi 1 người mỗi đêm, chỉ biết Phe Dân hay Phe Sói.',
    },
    WITCH: {
      id: 'WITCH',
      name: 'Phù thủy',
      icon: '🧪',
      team: 'VILLAGE',
      color: '#10b981',
      shortDesc: '1 bình Cứu & 1 bình Độc (được dùng cả 2 trong cùng 1 đêm).',
    },
    HUNTER: {
      id: 'HUNTER',
      name: 'Thợ săn',
      icon: '🎯',
      team: 'VILLAGE',
      color: '#f59e0b',
      shortDesc: 'Khi chết được nổ súng kéo theo 1 người.',
    },
    MUTE_WITCH: {
      id: 'MUTE_WITCH',
      name: 'Phù thủy câm',
      icon: '🤐',
      team: 'VILLAGE',
      color: '#06b6d4',
      shortDesc: 'Khóa miệng 1 người suốt ngày hôm sau (không 2 đêm liên tiếp).',
    },
    CUPID: {
      id: 'CUPID',
      name: 'Thần Tình Yêu',
      icon: '💘',
      team: 'VILLAGE',
      color: '#ec4899',
      shortDesc: 'Đêm 1 ghép 2 người thành Cặp Đôi (1 chết người kia chết theo).',
    },
    DETECTIVE: {
      id: 'DETECTIVE',
      name: 'Thám Tử',
      icon: '🕵️',
      team: 'VILLAGE',
      color: '#6366f1',
      shortDesc: 'Mỗi đêm chọn 2 người khác để kiểm tra: Cùng phe hay Khác phe.',
    },
    MEDIUM: {
      id: 'MEDIUM',
      name: 'Đồng Bóng',
      icon: '🧙‍♀️',
      team: 'VILLAGE',
      color: '#c084fc',
      shortDesc: 'Từ đêm 2, mỗi đêm soi chính xác vai trò 1 người đã chết.',
    },
    MAYOR: {
      id: 'MAYOR',
      name: 'Trưởng Làng',
      icon: '👑',
      team: 'VILLAGE',
      color: '#facc15',
      shortDesc: '1 lần/trận công khai ban ngày để phiếu treo cổ tính x2.',
    },
    ELDER: {
      id: 'ELDER',
      name: 'Già Làng',
      icon: '🧙‍♂️',
      team: 'VILLAGE',
      color: '#34d399',
      shortDesc: 'Chịu được 1 lần Sói cắn không chết (2 mạng trước Sói).',
    },
    CURSED_VILLAGER: {
      id: 'CURSED_VILLAGER',
      name: 'Bán Sói',
      icon: '🌗',
      team: 'VILLAGE',
      color: '#84cc16',
      shortDesc: 'Là Phe Dân nhưng bị Sói cắn sẽ không chết mà hóa Ma Sói.',
    },
    FOOL: {
      id: 'FOOL',
      name: 'Thằng Ngố',
      icon: '🤡',
      team: 'FOOL',
      color: '#eab308',
      shortDesc: 'Phe thứ 3: thắng ngay nếu bị treo cổ ban ngày.',
    },
    SERIAL_KILLER: {
      id: 'SERIAL_KILLER',
      name: 'Sát Nhân Hàng Loạt',
      icon: '🔪',
      team: 'SERIAL_KILLER',
      color: '#f43f5e',
      shortDesc: 'Phe thứ 3: mỗi đêm giết 1 người; thắng khi sống sót cuối cùng.',
    },
    ARSONIST: {
      id: 'ARSONIST',
      name: 'Kẻ Phóng Hỏa',
      icon: '🔥',
      team: 'ARSONIST',
      color: '#f97316',
      shortDesc: 'Phe thứ 3: tưới xăng từng người rồi châm lửa thiêu sạch cùng lúc.',
    },
    DOPPELGANGER: {
      id: 'DOPPELGANGER',
      name: 'Nhân Bản',
      icon: '🪞',
      team: 'NEUTRAL',
      color: '#93c5fd',
      shortDesc: 'Đêm 1 chọn 1 người; khi họ chết lập tức biến thành vai của họ.',
    },
  };

  const WW_ROLE_LIST = [
    'WEREWOLF',
    'WOLF_SEER',
    'CURSED_WOLF',
    'STEALTH_WOLF',
    'SHAMAN_WOLF',
    'WOLF_CUB',
    'TRAITOR',
    'VILLAGER',
    'GUARD',
    'SEER',
    'WITCH',
    'HUNTER',
    'MUTE_WITCH',
    'CUPID',
    'DETECTIVE',
    'MEDIUM',
    'MAYOR',
    'ELDER',
    'CURSED_VILLAGER',
    'FOOL',
    'SERIAL_KILLER',
    'ARSONIST',
    'DOPPELGANGER',
  ];

  const WW_PHASE_DURATIONS_MS = {
    WW_ROLE_REVEAL: 10000,
    WW_NIGHT_SLEEP_INTRO: 8500,
    WW_NIGHT_SLEEP_GAP: 5500,
    WW_NIGHT_CUPID: 45000,
    WW_NIGHT_DOPPELGANGER: 45000,
    WW_NIGHT_GUARD: 45000,
    WW_NIGHT_SHAMAN_WOLF: 45000,
    WW_NIGHT_WOLVES: 45000,
    WW_NIGHT_WOLVES_TIEBREAK: 30000,
    WW_NIGHT_CURSED_WOLF: 45000,
    WW_NIGHT_WOLF_SEER: 45000,
    WW_NIGHT_SEER: 45000,
    WW_NIGHT_DETECTIVE: 45000,
    WW_NIGHT_MEDIUM: 45000,
    WW_NIGHT_WITCH: 45000,
    WW_NIGHT_SERIAL_KILLER: 45000,
    WW_NIGHT_ARSONIST: 45000,
    WW_NIGHT_MUTE_WITCH: 45000,
    WW_HUNTER_SHOT: 30000,
    WW_DAY_DISCUSSION: 300000,
    WW_DAY_VOTE: 45000,
  };

  const WW_NIGHT_STEP_META = [
    { key: 'CUPID', icon: '💘', label: 'Cupid' },
    { key: 'DOPPELGANGER', icon: '🪞', label: 'Nhân Bản' },
    { key: 'GUARD', icon: '🛡️', label: 'Bảo vệ' },
    { key: 'SHAMAN_WOLF', icon: '🎭', label: 'Tà Thuật' },
    { key: 'WOLVES', icon: '🐺', label: 'Sói' },
    { key: 'CURSED_WOLF', icon: '🩸', label: 'Nguyền' },
    { key: 'WOLF_SEER', icon: '👁️', label: 'Sói TT' },
    { key: 'SEER', icon: '🔮', label: 'Tiên tri' },
    { key: 'DETECTIVE', icon: '🕵️', label: 'Thám Tử' },
    { key: 'MEDIUM', icon: '🧙‍♀️', label: 'Đồng Bóng' },
    { key: 'WITCH', icon: '🧪', label: 'Phù thủy' },
    { key: 'SERIAL_KILLER', icon: '🔪', label: 'Sát Nhân' },
    { key: 'ARSONIST', icon: '🔥', label: 'Phóng Hỏa' },
    { key: 'MUTE_WITCH', icon: '🤐', label: 'Câm' },
  ];

  let ctx = null;
  let fxController = null;
  let roleCardHidden = false;
  let chatOpen = false;
  let logsOpen = false;
  let unreadLogs = 0;
  let lastSeenLogId = null;
  let activeChatChannel = 'village';
  let witchSaveSelected = false;
  let witchSaveTargetId = '';
  let witchPoisonSelected = '';
  let multiSelectIds = [];
  let lastActionPhaseKey = '';
  let seenChatCounts = { village: 0, wolves: 0, lovers: 0, dead: 0 };
  let lastRoomCode = '';
  let activeReactionTargetId = null;
  let justStartedFromLobby = false;
  let voiceReplayFromStart = false;
  let voiceCtrl = null;
  let chatBubblesSeeded = false;
  const seenBubbleMsgIds = new Set();

  const el = {
    arena: document.getElementById('ww-arena'),
    seatsLayer: document.getElementById('ww-seats-layer'),
    centerHub: document.getElementById('ww-center-hub'),
    modTitle: document.getElementById('ww-mod-title'),
    modDesc: document.getElementById('ww-mod-desc'),
    modControls: document.getElementById('ww-mod-controls'),
    nightStepper: document.getElementById('ww-night-stepper'),
    voiceCaption: document.getElementById('ww-voice-caption'),
    voiceCaptionText: document.getElementById('ww-voice-caption-text'),
    btnReplayVoice: document.getElementById('btn-ww-replay-voice'),
    lastEvent: document.getElementById('ww-last-event'),
    timerTrack: document.getElementById('ww-timer-track'),
    timerText: document.getElementById('ww-timer-text'),
    timerBar: document.getElementById('ww-timer-bar'),
    selfSeat: document.getElementById('ww-self-seat'),
    selfTargetCta: document.getElementById('ww-self-target-cta'),
    fxLayer: document.getElementById('ww-fx-layer'),
    modePill: document.getElementById('ww-mode-pill'),
    btnToggleSpeaker: document.getElementById('btn-ww-toggle-speaker'),
    btnToggleChat: document.getElementById('btn-ww-toggle-chat'),
    btnToggleLogs: document.getElementById('btn-ww-toggle-logs'),
    logBadge: document.getElementById('ww-log-badge'),
    logDrawer: document.getElementById('ww-log-drawer'),
    btnCloseLogs: document.getElementById('btn-close-ww-logs'),
    logList: document.getElementById('ww-log-list'),
    btnToggleFx: document.getElementById('btn-ww-toggle-fx'),
    sleepVeil: document.getElementById('ww-sleep-veil'),
    veilTitle: document.getElementById('ww-veil-title'),
    veilCaption: document.getElementById('ww-veil-caption'),
    veilStatus: document.getElementById('ww-veil-status'),
    veilTimer: document.getElementById('ww-veil-timer'),
    veilSpeakerBtn: document.getElementById('ww-veil-speaker-btn'),
    veilAmbientBtn: document.getElementById('ww-veil-ambient-btn'),
  };

  function getPlayerById(state, id) {
    return state && state.players ? state.players.find((p) => p.id === id) || null : null;
  }

  function getPlayerName(id) {
    const st = ctx ? ctx.getState() : null;
    const p = getPlayerById(st, id);
    return p ? p.name : 'Người chơi';
  }

  function teamLabel(team) {
    if (team === 'WOLF') return 'Phe Sói';
    if (team === 'LOVERS') return 'Cặp Đôi';
    if (team === 'SERIAL_KILLER') return 'Sát Nhân';
    if (team === 'ARSONIST') return 'Phóng Hỏa';
    if (team === 'FOOL' || team === 'NEUTRAL') return 'Phe thứ 3';
    return 'Phe Dân';
  }

  function updateFxButtonLabel() {
    if (!el.btnToggleFx || !fxController) return;
    el.btnToggleFx.textContent = fxController.isEnabled() ? '✨ Hiệu ứng: Bật' : '✨ Hiệu ứng: Tắt';
  }

  function updateLogBadge() {
    if (!el.logBadge) return;
    el.logBadge.textContent = unreadLogs > 99 ? '99+' : String(unreadLogs);
    el.logBadge.classList.toggle('hidden', unreadLogs <= 0 || logsOpen);
  }

  function closeReactionPopover() {
    activeReactionTargetId = null;
    if (el.fxLayer) {
      el.fxLayer.querySelectorAll('.seat-reaction-popover').forEach((n) => n.remove());
    }
  }

  function openReactionPopover(targetId) {
    if (!el.fxLayer || !fxController) return;
    if (activeReactionTargetId === targetId) {
      closeReactionPopover();
      return;
    }
    closeReactionPopover();

    const anchor = fxController.getAnchor(targetId);
    if (!anchor.el) return;
    activeReactionTargetId = targetId;

    const { x, placeBelow } = clampAnchorPosition(
      anchor.x,
      anchor.top,
      anchor.layerWidth || el.fxLayer.clientWidth || 600,
      138,
    );
    const y = placeBelow ? anchor.bottom + 8 : anchor.top - 8;

    const pop = document.createElement('div');
    pop.className = `seat-reaction-popover${placeBelow ? ' place-below' : ''}`;
    pop.style.left = `${x}px`;
    pop.style.top = `${y}px`;

    const actions = [
      { key: 'TRUST', cls: 'trust', label: '👍 Tin Dân' },
      { key: 'SUSPECT', cls: 'suspect', label: '🐺 Nghi Sói' },
      { key: 'LYNCH', cls: 'lynch', label: '🎯 Kêu gọi treo' },
    ];

    actions.forEach(({ key, cls, label }) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `seat-reaction-btn ${cls}`;
      btn.textContent = label;
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        closeReactionPopover();
        await ctx.emitAck('ww:react', { targetId, reaction: key });
      });
      pop.appendChild(btn);
    });

    el.fxLayer.appendChild(pop);
  }

  function syncVoiceUiLabels(state) {
    if (!voiceCtrl) return;
    const isHost = Boolean(state && state.hostId === state.myPlayerId);
    const spkOn = voiceCtrl.isSpeakerEnabled(isHost);
    const ambOn = voiceCtrl.isAmbientEnabled();

    const lobbySpeakerBtn = document.getElementById('btn-ww-lobby-speaker');
    if (lobbySpeakerBtn) {
      lobbySpeakerBtn.textContent = spkOn ? '🔊 Máy này làm loa: Bật' : '🔇 Máy này làm loa: Tắt';
      lobbySpeakerBtn.className = `btn btn-xs ${spkOn ? 'btn-primary' : 'btn-ghost'}`;
    }

    const lobbyAmbientBtn = document.getElementById('btn-ww-lobby-ambient');
    if (lobbyAmbientBtn) {
      lobbyAmbientBtn.textContent = ambOn ? '🌲 Gió đêm: Bật' : '🌲 Gió đêm: Tắt';
      lobbyAmbientBtn.className = `btn btn-xs ${ambOn ? 'btn-secondary' : 'btn-ghost'}`;
    }

    if (el.btnToggleSpeaker) {
      el.btnToggleSpeaker.textContent = spkOn ? '🔊 Loa: Bật' : '🔇 Loa: Tắt';
      el.btnToggleSpeaker.className = `btn btn-sm ${spkOn ? 'btn-primary' : 'btn-ghost'}${state && state.inPersonMode ? '' : ' hidden'}`;
    }

    if (el.veilSpeakerBtn) {
      el.veilSpeakerBtn.textContent = spkOn ? '🔊 Loa: Bật' : '🔇 Loa: Tắt';
    }
    if (el.veilAmbientBtn) {
      el.veilAmbientBtn.textContent = ambOn ? '🌲 Gió đêm: Bật' : '🌲 Gió đêm: Tắt';
    }

    const rateEl = document.getElementById('ww-voice-rate');
    if (rateEl) {
      rateEl.value = String(voiceCtrl.getRate());
    }

    const statusEl = document.getElementById('ww-voice-status');
    if (statusEl) {
      statusEl.textContent = voiceCtrl.getVoiceStatus().label;
    }
  }

  function init(hostCtx) {
    ctx = hostCtx;

    if (window.WerewolfVoice) {
      voiceCtrl = window.WerewolfVoice.createController({
        onVoicesChanged: () => {
          syncVoiceUiLabels(ctx ? ctx.getState() : null);
        },
      });
    }

    if (window.WerewolfFX && el.arena && el.fxLayer) {
      fxController = window.WerewolfFX.createFxController({
        rootEl: el.arena,
        arenaEl: el.arena,
        layerEl: el.fxLayer,
        getPlayerName,
      });
      fxController.setEnabled(fxController.loadPreference());
      updateFxButtonLabel();
    }

    const playModeGroup = document.getElementById('ww-playmode-group');
    if (playModeGroup) {
      playModeGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-playmode]');
        const st = ctx.getState();
        if (!btn || !st || st.hostId !== st.myPlayerId) return;
        if (voiceCtrl && btn.dataset.playmode === 'in_person') {
          voiceCtrl.unlock();
        }
        ctx.emitAck('lobby:updateConfig', { playMode: btn.dataset.playmode });
      });
    }

    const toggleSpeakerHandler = () => {
      if (!voiceCtrl) return;
      const st = ctx.getState();
      const isHost = Boolean(st && st.hostId === st.myPlayerId);
      const next = !voiceCtrl.isSpeakerEnabled(isHost);
      if (next) voiceCtrl.unlock();
      voiceCtrl.setSpeakerEnabled(next);
      syncVoiceUiLabels(st);
      if (st && st.inPersonMode && st.phase !== 'LOBBY') {
        voiceCtrl.syncFromState(st, { isHost, replayFromStart: false });
      }
    };

    const toggleAmbientHandler = () => {
      if (!voiceCtrl) return;
      const st = ctx.getState();
      const isHost = Boolean(st && st.hostId === st.myPlayerId);
      const next = !voiceCtrl.isAmbientEnabled();
      if (next) voiceCtrl.unlock();
      voiceCtrl.setAmbientEnabled(next);
      syncVoiceUiLabels(st);
      if (st && st.inPersonMode && st.phase !== 'LOBBY') {
        voiceCtrl.syncFromState(st, { isHost, replayFromStart: false });
      }
    };

    const lobbySpeakerBtn = document.getElementById('btn-ww-lobby-speaker');
    if (lobbySpeakerBtn) lobbySpeakerBtn.addEventListener('click', toggleSpeakerHandler);
    if (el.btnToggleSpeaker) el.btnToggleSpeaker.addEventListener('click', toggleSpeakerHandler);
    if (el.veilSpeakerBtn) el.veilSpeakerBtn.addEventListener('click', toggleSpeakerHandler);

    const lobbyAmbientBtn = document.getElementById('btn-ww-lobby-ambient');
    if (lobbyAmbientBtn) lobbyAmbientBtn.addEventListener('click', toggleAmbientHandler);
    if (el.veilAmbientBtn) el.veilAmbientBtn.addEventListener('click', toggleAmbientHandler);

    const testVoiceBtn = document.getElementById('btn-ww-test-voice');
    if (testVoiceBtn) {
      testVoiceBtn.addEventListener('click', () => {
        if (voiceCtrl) voiceCtrl.speakTest();
      });
    }

    const voiceRateSelect = document.getElementById('ww-voice-rate');
    if (voiceRateSelect) {
      voiceRateSelect.addEventListener('change', () => {
        if (voiceCtrl) voiceCtrl.setRate(voiceRateSelect.value);
      });
    }

    if (el.btnReplayVoice) {
      el.btnReplayVoice.addEventListener('click', () => {
        if (voiceCtrl) voiceCtrl.replayLatest();
      });
    }

    const startGameBtn = document.getElementById('btn-start-game');
    if (startGameBtn) {
      startGameBtn.addEventListener('click', () => {
        const st = ctx.getState();
        if (st && st.gameType === 'werewolf' && voiceCtrl) {
          const cfg = st.wwConfig || (st.lobbyConfigs && st.lobbyConfigs.werewolf);
          if (cfg && cfg.playMode === 'in_person') {
            voiceCtrl.unlock();
          }
        }
      });
    }

    document.getElementById('ww-mode-group').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-wwmode]');
      const st = ctx.getState();
      if (!btn || !st || st.hostId !== st.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { mode: btn.dataset.wwmode });
    });

    const packGroup = document.getElementById('ww-preset-pack-group');
    if (packGroup) {
      packGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-wwpack]');
        const st = ctx.getState();
        if (!btn || !st || st.hostId !== st.myPlayerId) return;
        ctx.emitAck('lobby:updateConfig', { presetPack: btn.dataset.wwpack });
      });
    }

    document.getElementById('btn-ww-use-recommended').addEventListener('click', () => {
      const st = ctx.getState();
      if (!st || st.hostId !== st.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { useRecommended: true });
    });

    document.getElementById('ww-reveal-group').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-reveal]');
      const st = ctx.getState();
      if (!btn || !st || st.hostId !== st.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { revealRoleOnDeath: btn.dataset.reveal === 'true' });
    });

    document.getElementById('ww-guard-self-group').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-guardself]');
      const st = ctx.getState();
      if (!btn || !st || st.hostId !== st.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { guardSelfProtect: btn.dataset.guardself === 'true' });
    });

    document.getElementById('btn-ww-toggle-secret').addEventListener('click', (e) => {
      e.stopPropagation();
      roleCardHidden = !roleCardHidden;
      const st = ctx.getState();
      if (st && st.gameType === 'werewolf') {
        renderSelfSeat(st);
      }
    });

    document.getElementById('btn-ww-toggle-chat').addEventListener('click', () => {
      chatOpen = !chatOpen;
      document.getElementById('chat-drawer').classList.toggle('hidden', !chatOpen);
      const st = ctx.getState();
      if (chatOpen && st) renderChatDrawer(st);
    });

    document.getElementById('btn-close-chat').addEventListener('click', () => {
      chatOpen = false;
      document.getElementById('chat-drawer').classList.add('hidden');
    });

    if (el.btnToggleLogs && el.logDrawer) {
      el.btnToggleLogs.addEventListener('click', () => {
        logsOpen = !logsOpen;
        el.logDrawer.classList.toggle('hidden', !logsOpen);
        if (logsOpen) {
          unreadLogs = 0;
          updateLogBadge();
        }
      });
    }

    if (el.btnCloseLogs && el.logDrawer) {
      el.btnCloseLogs.addEventListener('click', () => {
        logsOpen = false;
        el.logDrawer.classList.add('hidden');
      });
    }

    if (el.btnToggleFx && fxController) {
      el.btnToggleFx.addEventListener('click', () => {
        const next = !fxController.isEnabled();
        fxController.setEnabled(next);
        updateFxButtonLabel();
      });
    }

    document.getElementById('chat-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-channel]');
      if (!btn) return;
      activeChatChannel = btn.dataset.channel;
      const st = ctx.getState();
      if (st) renderChatDrawer(st);
    });

    document.getElementById('chat-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const inputEl = document.getElementById('chat-input');
      const text = inputEl.value.trim();
      if (!text) return;
      const res = await ctx.emitAck('ww:chat', { channel: activeChatChannel, text });
      if (res && res.ok) {
        inputEl.value = '';
      }
    });

    document.addEventListener('click', (e) => {
      if (!activeReactionTargetId) return;
      if (e.target.closest('.seat-reaction-popover') || e.target.closest('.ww-seat.can-react')) {
        return;
      }
      closeReactionPopover();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (activeReactionTargetId) {
        closeReactionPopover();
      } else if (logsOpen && el.logDrawer) {
        logsOpen = false;
        el.logDrawer.classList.add('hidden');
      }
    });
  }

  function renderLobby(state, isHost) {
    const cfg = state.wwConfig || (state.lobbyConfigs && state.lobbyConfigs.werewolf);
    if (!cfg) return;

    const playModeGroup = document.getElementById('ww-playmode-group');
    const playModeSummary = document.getElementById('ww-playmode-summary');
    const inPersonPanel = document.getElementById('ww-inperson-panel');
    const isInPerson = cfg.playMode === 'in_person';

    if (playModeGroup) {
      playModeGroup.querySelectorAll('button[data-playmode]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.playmode === (cfg.playMode || 'online'));
        btn.disabled = !isHost;
      });
    }
    if (playModeSummary) {
      playModeSummary.textContent = isInPerson
        ? '🎙️ Gặp mặt trực tiếp: 1 máy bật loa làm Quản trò đọc lời gọi đêm; màn hình người chưa tới lượt tự phủ tối đen chống lộ.'
        : '🌐 Chơi online từ xa: dùng Chat 4 kênh, biểu cảm ghế và đồng hồ tự động.';
    }
    if (inPersonPanel) {
      inPersonPanel.classList.toggle('hidden', !isInPerson);
    }
    syncVoiceUiLabels(state);

    const modeGroup = document.getElementById('ww-mode-group');
    const packGroup = document.getElementById('ww-preset-pack-group');
    const recGuideEl = document.getElementById('ww-rec-guide');
    const btnRec = document.getElementById('btn-ww-use-recommended');
    const summaryEl = document.getElementById('ww-config-summary');
    const balanceEl = document.getElementById('ww-balance-badge');
    const validEl = document.getElementById('ww-validation-msg');
    const listEl = document.getElementById('ww-role-config-list');
    const revealGroup = document.getElementById('ww-reveal-group');
    const guardSelfGroup = document.getElementById('ww-guard-self-group');

    modeGroup.querySelectorAll('button[data-wwmode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.wwmode === cfg.mode);
      btn.disabled = !isHost;
    });

    if (packGroup) {
      packGroup.querySelectorAll('button[data-wwpack]').forEach((btn) => {
        btn.classList.toggle('active', cfg.mode === 'recommended' && btn.dataset.wwpack === (cfg.presetPack || 'classic'));
        btn.disabled = !isHost;
        const packMeta = (cfg.presetPacks || []).find((p) => p.id === btn.dataset.wwpack);
        if (packMeta) btn.title = packMeta.desc;
      });
    }

    if (recGuideEl && cfg.recommendationGuide) {
      const g = cfg.recommendationGuide;
      const chipsHtml = (g.spotlightRoles || [])
        .map((rid) => {
          const r = WW_ROLES[rid];
          if (!r) return '';
          const active = (cfg.roleCounts[rid] || 0) > 0;
          return `<span class="ww-rec-chip${active ? ' active' : ''}">${r.icon} ${escapeHtml(r.name)}</span>`;
        })
        .join('');
      recGuideEl.innerHTML = `
        <div class="ww-rec-guide-head">
          <strong>💡 Gợi ý cho bàn ${g.playerCount} người:</strong>
          <span class="ww-rec-ratio">${escapeHtml(g.ratio)}</span>
        </div>
        <div>${escapeHtml(g.summary)}</div>
        ${chipsHtml ? `<div class="ww-rec-chips">${chipsHtml}</div>` : ''}
      `;
    }

    btnRec.classList.toggle('hidden', !isHost || cfg.mode === 'recommended');

    summaryEl.textContent = `Tổng vai: ${cfg.validation.totalRoles} / ${state.players.length} người (${cfg.validation.wolfCount} Sói)`;
    balanceEl.className = `ww-balance-badge level-${cfg.balance.level}`;
    balanceEl.textContent = cfg.balance.label;

    if (!cfg.validation.ok) {
      validEl.textContent = cfg.validation.error;
      validEl.classList.remove('hidden');
    } else {
      validEl.textContent = '';
      validEl.classList.add('hidden');
    }

    const groups = [
      {
        title: '🐺 Phe Sói',
        roles: ['WEREWOLF', 'WOLF_SEER', 'CURSED_WOLF', 'STEALTH_WOLF', 'SHAMAN_WOLF', 'WOLF_CUB', 'TRAITOR'],
      },
      {
        title: '🛡️ Phe Dân',
        roles: [
          'VILLAGER',
          'GUARD',
          'SEER',
          'WITCH',
          'HUNTER',
          'MUTE_WITCH',
          'CUPID',
          'DETECTIVE',
          'MEDIUM',
          'MAYOR',
          'ELDER',
          'CURSED_VILLAGER',
        ],
      },
      {
        title: '🃏 Phe Thứ 3',
        roles: ['FOOL', 'SERIAL_KILLER', 'ARSONIST', 'DOPPELGANGER'],
      },
    ];

    listEl.innerHTML = '';
    groups.forEach((group) => {
      const header = document.createElement('div');
      header.className = 'ww-role-group-title';
      header.textContent = group.title;
      listEl.appendChild(header);

      group.roles.forEach((roleId) => {
        const r = WW_ROLES[roleId];
        const count = cfg.roleCounts[roleId] || 0;
        const row = document.createElement('div');
        row.className = `ww-role-row${count > 0 ? ' has-count' : ''}`;
        row.innerHTML = `
          <div class="ww-role-info">
            <div class="ww-role-name">${r.icon} <strong>${escapeHtml(r.name)}</strong></div>
            <div class="ww-role-short">${escapeHtml(r.shortDesc)}</div>
          </div>
          <div class="ww-role-stepper">
            <button type="button" class="btn btn-xs btn-ghost ww-step-btn" data-role="${roleId}" data-delta="-1" ${!isHost || count <= 0 ? 'disabled' : ''}>-</button>
            <span class="ww-role-count">${count}</span>
            <button type="button" class="btn btn-xs btn-ghost ww-step-btn" data-role="${roleId}" data-delta="1" ${!isHost ? 'disabled' : ''}>+</button>
          </div>
        `;
        listEl.appendChild(row);
      });
    });

    listEl.querySelectorAll('.ww-step-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!isHost) return;
        ctx.emitAck('lobby:updateConfig', {
          roleId: btn.dataset.role,
          delta: Number(btn.dataset.delta),
        });
      });
    });

    revealGroup.querySelectorAll('button[data-reveal]').forEach((btn) => {
      btn.classList.toggle('active', (btn.dataset.reveal === 'true') === Boolean(cfg.revealRoleOnDeath));
      btn.disabled = !isHost;
    });

    guardSelfGroup.querySelectorAll('button[data-guardself]').forEach((btn) => {
      btn.classList.toggle('active', (btn.dataset.guardself === 'true') === Boolean(cfg.guardSelfProtect));
      btn.disabled = !isHost;
    });
  }

  function getStartStatus(state, isHost) {
    const cfg = state.wwConfig || (state.lobbyConfigs && state.lobbyConfigs.werewolf);
    const wwValid = cfg && cfg.validation && cfg.validation.ok;
    if (!isHost) {
      return { canStart: false, label: 'Chờ chủ phòng bắt đầu Ma Sói...' };
    }
    if (!wwValid) {
      return {
        canStart: false,
        label: (cfg && cfg.validation && cfg.validation.error) || 'Cấu hình Ma Sói chưa hợp lệ',
      };
    }
    return { canStart: true, label: `Bắt đầu Ma Sói (${state.players.length} người)` };
  }

  function toggleMultiSelect(id, maxCount) {
    const idx = multiSelectIds.indexOf(id);
    if (idx !== -1) {
      multiSelectIds.splice(idx, 1);
    } else if (multiSelectIds.length < maxCount) {
      multiSelectIds.push(id);
    } else {
      multiSelectIds = [...multiSelectIds.slice(1), id];
    }
  }

  function getActiveTargetConfig(state) {
    if (!state) return null;
    const phase = state.phase;
    const me = getPlayerById(state, state.myPlayerId);
    const myState = state.myState || {};
    const nv = state.nightView || {};
    const dv = state.dayView || {};
    const allPlayers = state.players || [];
    const alivePlayers = allPlayers.filter((p) => p.alive);
    const deadPlayers = allPlayers.filter((p) => !p.alive);

    if (phase === 'WW_NIGHT_CUPID' && nv.cupidSection && !nv.cupidSection.done) {
      const ids = new Set(alivePlayers.map((p) => p.id));
      return {
        ids,
        allowSelf: true,
        cls: 'target-cupid',
        cta: '💘 Chọn cặp',
        onSelect: (id) => {
          toggleMultiSelect(id, 2);
          renderSeats(state);
          renderSelfSeat(state);
          renderCenterHub(state);
        },
      };
    }

    if (phase === 'WW_NIGHT_DOPPELGANGER' && nv.doppelSection && !nv.doppelSection.done) {
      const ids = new Set(alivePlayers.filter((p) => !p.isSelf).map((p) => p.id));
      return {
        ids,
        allowSelf: false,
        cls: 'target-seer',
        cta: '🪞 Sao chép',
        onSelect: (id) => ctx.emitAck('ww:nightAction', { targetId: id }),
      };
    }

    if (phase === 'WW_NIGHT_GUARD' && nv.guardSection && !nv.guardSection.done) {
      const gs = nv.guardSection;
      const ids = new Set(
        alivePlayers
          .filter((p) => p.id !== gs.lastProtectedId && (gs.guardSelfProtect || !p.isSelf))
          .map((p) => p.id),
      );
      return {
        ids,
        allowSelf: Boolean(gs.guardSelfProtect && gs.lastProtectedId !== state.myPlayerId),
        cls: 'target-guard',
        cta: '🛡️ Bảo vệ',
        onSelect: (id) => ctx.emitAck('ww:nightAction', { targetId: id }),
      };
    }

    if (phase === 'WW_NIGHT_SHAMAN_WOLF' && nv.shamanSection && !nv.shamanSection.done) {
      const wolfIds = new Set((myState.wolfTeammates || []).map((m) => m.id));
      const ids = new Set(alivePlayers.filter((p) => !wolfIds.has(p.id)).map((p) => p.id));
      return {
        ids,
        allowSelf: false,
        cls: 'target-seer',
        cta: '🎭 Ếm bùa',
        onSelect: (id) => ctx.emitAck('ww:nightAction', { targetId: id }),
      };
    }

    if (
      (phase === 'WW_NIGHT_WOLVES' || phase === 'WW_NIGHT_WOLVES_TIEBREAK') &&
      nv.wolfSection &&
      nv.wolfSection.canBite
    ) {
      const wolfIds = new Set((nv.wolfSection.teammates || []).map((m) => m.id));
      const ids = new Set(alivePlayers.filter((p) => !wolfIds.has(p.id)).map((p) => p.id));
      return {
        ids,
        allowSelf: false,
        cls: 'target-wolf',
        cta: nv.wolfSection.killLimit > 1 ? '🐺 Chọn cắn (x2)' : '🐺 Chọn cắn',
        onSelect: (id) => ctx.emitAck('ww:wolfVote', { targetId: id, lock: false }),
      };
    }

    if (phase === 'WW_NIGHT_CURSED_WOLF' && nv.cursedSection && !nv.cursedSection.done) {
      const cs = nv.cursedSection;
      const vIds = Array.isArray(cs.victimIds) && cs.victimIds.length > 0 ? cs.victimIds : cs.victimId ? [cs.victimId] : [];
      if (!cs.cursedUsed && vIds.length > 0) {
        return {
          ids: new Set(vIds),
          allowSelf: false,
          cls: 'target-curse',
          cta: '🩸 Nguyền',
          onSelect: (id) => ctx.emitAck('ww:nightAction', { decision: 'CURSE', targetId: id }),
        };
      }
      return null;
    }

    if (phase === 'WW_NIGHT_WOLF_SEER' && nv.wolfSeerSection && !nv.wolfSeerSection.done && !nv.wolfSeerSection.result) {
      const wolfIds = new Set((myState.wolfTeammates || []).map((m) => m.id));
      const ids = new Set(alivePlayers.filter((p) => !wolfIds.has(p.id)).map((p) => p.id));
      return {
        ids,
        allowSelf: false,
        cls: 'target-seer',
        cta: '👁️ Soi vai',
        onSelect: (id) => ctx.emitAck('ww:nightAction', { targetId: id }),
      };
    }

    if (phase === 'WW_NIGHT_SEER' && nv.seerSection && !nv.seerSection.done && !nv.seerSection.result) {
      const ids = new Set(alivePlayers.filter((p) => !p.isSelf).map((p) => p.id));
      return {
        ids,
        allowSelf: false,
        cls: 'target-seer',
        cta: '🔮 Soi phe',
        onSelect: (id) => ctx.emitAck('ww:nightAction', { targetId: id }),
      };
    }

    if (phase === 'WW_NIGHT_DETECTIVE' && nv.detectiveSection && !nv.detectiveSection.done && !nv.detectiveSection.result) {
      const ids = new Set(alivePlayers.filter((p) => !p.isSelf).map((p) => p.id));
      return {
        ids,
        allowSelf: false,
        cls: 'target-seer',
        cta: '🕵️ Điều tra',
        onSelect: (id) => {
          toggleMultiSelect(id, 2);
          renderSeats(state);
          renderSelfSeat(state);
          renderCenterHub(state);
        },
      };
    }

    if (phase === 'WW_NIGHT_MEDIUM' && nv.mediumSection && !nv.mediumSection.done && !nv.mediumSection.result) {
      const ids = new Set(deadPlayers.map((p) => p.id));
      return {
        ids,
        allowSelf: false,
        cls: 'target-medium',
        cta: '🧙‍♀️ Gọi hồn',
        onSelect: (id) => ctx.emitAck('ww:nightAction', { targetId: id }),
      };
    }

    if (phase === 'WW_NIGHT_WITCH' && nv.witchSection && !nv.witchSection.done && nv.witchSection.poisonPotionLeft) {
      const ids = new Set(alivePlayers.map((p) => p.id));
      return {
        ids,
        allowSelf: true,
        cls: 'target-poison',
        cta: '☠️ Chọn độc',
        onSelect: (id) => {
          witchPoisonSelected = witchPoisonSelected === id ? '' : id;
          renderSeats(state);
          renderSelfSeat(state);
          renderCenterHub(state);
        },
      };
    }

    if (phase === 'WW_NIGHT_SERIAL_KILLER' && nv.skSection && !nv.skSection.done) {
      const ids = new Set(alivePlayers.filter((p) => !p.isSelf).map((p) => p.id));
      return {
        ids,
        allowSelf: false,
        cls: 'target-sk',
        cta: '🔪 Hạ sát',
        onSelect: (id) => ctx.emitAck('ww:nightAction', { targetId: id }),
      };
    }

    if (phase === 'WW_NIGHT_ARSONIST' && nv.arsonSection && !nv.arsonSection.done) {
      const ids = new Set(alivePlayers.filter((p) => !p.isSelf).map((p) => p.id));
      return {
        ids,
        allowSelf: false,
        cls: 'target-arson',
        cta: '⛽ Tưới xăng',
        onSelect: (id) => ctx.emitAck('ww:nightAction', { action: 'DOUSE', targetId: id }),
      };
    }

    if (phase === 'WW_NIGHT_MUTE_WITCH' && nv.muteSection && !nv.muteSection.done) {
      const ms = nv.muteSection;
      const ids = new Set(alivePlayers.filter((p) => p.id !== ms.lastMutedId).map((p) => p.id));
      return {
        ids,
        allowSelf: ms.lastMutedId !== state.myPlayerId,
        cls: 'target-mute',
        cta: '🤐 Khóa miệng',
        onSelect: (id) => ctx.emitAck('ww:nightAction', { targetId: id }),
      };
    }

    if (phase === 'WW_HUNTER_SHOT' && state.activeHunterId === state.myPlayerId) {
      const ids = new Set(alivePlayers.filter((p) => !p.isSelf).map((p) => p.id));
      return {
        ids,
        allowSelf: false,
        cls: 'target-hunter',
        cta: '🎯 Nổ súng',
        onSelect: (id) => ctx.emitAck('ww:hunterShoot', { targetId: id }),
      };
    }

    if (phase === 'WW_DAY_VOTE' && me && me.alive && !dv.iLockedDayVote) {
      const ids = new Set(alivePlayers.filter((p) => !p.isSelf).map((p) => p.id));
      return {
        ids,
        allowSelf: false,
        cls: 'target-vote',
        cta: '🗳️ Chọn treo',
        onSelect: (id) => ctx.emitAck('ww:dayVote', { targetId: id, lock: false }),
      };
    }

    return null;
  }

  function renderNightStepper(state) {
    if (!el.nightStepper) return;
    const isNight =
      state.phase.startsWith('WW_NIGHT_') && state.phase !== 'WW_NIGHT_SLEEP_INTRO';
    el.nightStepper.classList.toggle('hidden', !isNight);
    if (!isNight) {
      el.nightStepper.innerHTML = '';
      return;
    }

    const counts = (state.wwConfig && state.wwConfig.roleCounts) || {};
    const activeKey =
      state.phase === 'WW_NIGHT_SLEEP_GAP' && state.nightSleepGap
        ? state.nightSleepGap.finishedStepKey
        : state.nightView && state.nightView.stepKey;
    const hasDead = (state.players || []).some((p) => !p.alive);
    const activeSteps = WW_NIGHT_STEP_META.filter((step) => {
      if (step.key === activeKey) return true;
      if (step.key === 'CUPID' || step.key === 'DOPPELGANGER') {
        return state.nightNumber === 1 && (counts[step.key] || 0) > 0;
      }
      if (step.key === 'MEDIUM') {
        return state.nightNumber >= 2 && hasDead && (counts.MEDIUM || 0) > 0;
      }
      if (step.key === 'WOLVES') {
        return (
          (counts.WEREWOLF || 0) +
            (counts.WOLF_SEER || 0) +
            (counts.CURSED_WOLF || 0) +
            (counts.STEALTH_WOLF || 0) +
            (counts.SHAMAN_WOLF || 0) +
            (counts.WOLF_CUB || 0) >
          0
        );
      }
      return (counts[step.key] || 0) > 0;
    });

    const activeIdx = activeSteps.findIndex((s) => s.key === activeKey);
    el.nightStepper.innerHTML = activeSteps
      .map((s, idx) => {
        const cls = idx === activeIdx ? 'active' : activeIdx !== -1 && idx < activeIdx ? 'done' : '';
        return `<span class="ww-step-chip ${cls}">${s.icon} ${escapeHtml(s.label)}</span>`;
      })
      .join('');
  }

  function getVisibleBittenIds(nv) {
    if (!nv) return new Set();
    if (nv.cursedSection) {
      if (Array.isArray(nv.cursedSection.victimIds)) return new Set(nv.cursedSection.victimIds);
      if (nv.cursedSection.victimId) return new Set([nv.cursedSection.victimId]);
    }
    if (nv.witchSection) {
      if (Array.isArray(nv.witchSection.victimIds)) return new Set(nv.witchSection.victimIds);
      if (nv.witchSection.victimId) return new Set([nv.witchSection.victimId]);
    }
    return new Set();
  }

  function renderSeats(state) {
    if (!el.seatsLayer) return;
    const opponents = getOrderedOpponents(state.players, state.myPlayerId);
    const positions = computeSeatPositions(opponents.length, {
      cx: 50,
      cy: 47,
      rx: 43,
      ry: 39.5,
    });

    const targetCfg = getActiveTargetConfig(state);
    const nv = state.nightView || {};
    const dv = state.dayView || {};
    const myState = state.myState || {};
    const ws = nv.wolfSection || null;
    const wolfMateIds = new Set((myState.wolfTeammates || []).map((m) => m.id));
    const lockedSet = new Set(dv.dayVoteLockedIds || []);
    const isNight = state.phase.startsWith('WW_NIGHT_');
    const bittenSet = getVisibleBittenIds(nv);

    el.seatsLayer.innerHTML = '';
    opponents.forEach((p, idx) => {
      const pos = positions[idx] || { xPct: 50, yPct: 12 };
      const isTargetable = Boolean(targetCfg && targetCfg.ids.has(p.id));
      const canReactSeat = Boolean(!targetCfg && state.canReact && p.alive);
      const isWolfMate = wolfMateIds.has(p.id);
      const isBitten = bittenSet.has(p.id);
      const isTied = Boolean(ws && ws.tieBreak && (ws.tieTargets || []).includes(p.id));

      let isSelected = false;
      if (ws) {
        if (ws.killLimit > 1 && Array.isArray(ws.myMultiVotes) && ws.myMultiVotes.includes(p.id)) isSelected = true;
        else if (ws.myVote === p.id) isSelected = true;
      }
      if ((state.phase === 'WW_NIGHT_CUPID' || state.phase === 'WW_NIGHT_DETECTIVE') && multiSelectIds.includes(p.id)) {
        isSelected = true;
      }
      if (state.phase === 'WW_NIGHT_WITCH' && witchPoisonSelected === p.id) isSelected = true;
      if (state.phase === 'WW_DAY_VOTE' && dv.myDayVote === p.id) isSelected = true;

      const seat = document.createElement('div');
      seat.className = [
        'ww-seat',
        p.alive ? '' : 'dead',
        isNight && p.alive && !isTargetable && !isWolfMate ? 'is-sleeping' : '',
        isWolfMate ? 'is-wolf-mate' : '',
        isBitten ? 'is-bitten-victim' : '',
        p.id === state.activeHunterId ? 'is-hunter-active' : '',
        isSelected ? 'is-selected' : '',
        isTied ? 'is-tied-target' : '',
        p.isMuted ? 'is-muted' : '',
        isTargetable ? `is-targetable ${targetCfg.cls}` : '',
        canReactSeat ? 'can-react' : '',
      ]
        .filter(Boolean)
        .join(' ');

      seat.dataset.fxAnchor = p.id;
      seat.style.setProperty('--seat-x', `${pos.xPct}%`);
      seat.style.setProperty('--seat-y', `${pos.yPct}%`);

      const roleInfo = p.role ? WW_ROLES[p.role] : null;
      const roleBadge = roleInfo
        ? `<span class="ww-player-role-badge team-${roleInfo.team}">${roleInfo.icon} ${escapeHtml(roleInfo.name)}</span>`
        : '<span class="ww-player-role-badge hidden-role">❓ Ẩn vai</span>';

      const badges = [];
      if (p.isRevealedMayor) badges.push('<span class="ww-seat-pill mayor">👑 x2</span>');
      if (p.isLoverPartner) badges.push('<span class="ww-seat-pill lover">💘 Người yêu</span>');
      if (p.isDoused) badges.push('<span class="ww-seat-pill doused">⛽ Xăng</span>');
      if (myState.doppelTargetId === p.id) badges.push('<span class="ww-seat-pill doppel">🪞 Mục tiêu</span>');
      if (p.isMuted) badges.push('<span class="ww-seat-pill muted">🤐 Câm</span>');
      if (isBitten) badges.push('<span class="ww-seat-pill wolf">🩸 Bị cắn</span>');
      if (ws && ws.votesByTarget && ws.votesByTarget[p.id] && ws.votesByTarget[p.id].length > 0) {
        badges.push(
          `<span class="ww-seat-pill wolf">🐺 ${ws.votesByTarget[p.id].map(escapeHtml).join(', ')}</span>`,
        );
      }
      if (p.dayVotesReceived > 0) {
        badges.push(`<span class="ww-seat-pill vote">🗳️ ${p.dayVotesReceived} phiếu</span>`);
      }

      const voteTarget = p.dayVoteTargetId
        ? p.dayVoteTargetId === 'SKIP'
          ? 'Bỏ qua'
          : (getPlayerById(state, p.dayVoteTargetId) || {}).name || ''
        : '';

      const statusIcon = !p.alive
        ? '💀'
        : isNight && !isTargetable && !isWolfMate
          ? '💤'
          : '🟢';

      seat.innerHTML = `
        <div class="ww-seat-top">
          <div class="ww-seat-name-wrap">
            <span class="ww-conn-dot${p.connected ? '' : ' offline'}" title="${p.connected ? 'Đang kết nối' : 'Mất kết nối'}"></span>
            <span class="ww-seat-name">${escapeHtml(p.name)}</span>
          </div>
          <span>${statusIcon}</span>
        </div>
        ${badges.length ? `<div class="ww-seat-badges">${badges.join('')}</div>` : ''}
        <div class="ww-seat-foot">
          ${roleBadge}
          ${voteTarget && state.phase === 'WW_DAY_VOTE' ? `<span class="ww-seat-vote-target">${lockedSet.has(p.id) ? '🔒' : '⏳'} ${escapeHtml(voteTarget)}</span>` : ''}
        </div>
        ${isTargetable ? `<div class="ww-seat-target-cta">${targetCfg.cta}</div>` : ''}
        ${!isTargetable && canReactSeat ? '<div class="ww-react-hint">Chạm để 👍 / 🐺 / 🎯</div>' : ''}
      `;

      if (isTargetable) {
        seat.addEventListener('click', () => {
          closeReactionPopover();
          targetCfg.onSelect(p.id);
        });
      } else if (canReactSeat) {
        seat.addEventListener('click', (e) => {
          e.stopPropagation();
          openReactionPopover(p.id);
        });
      }

      el.seatsLayer.appendChild(seat);
    });
  }

  function appendMayorRevealButton(state) {
    const ms = state.myState || {};
    if (!ms.alive || ms.role !== 'MAYOR' || ms.mayorRevealed) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-sm btn-warning';
    btn.textContent = '👑 Công khai Trưởng Làng (Phiếu x2)';
    btn.addEventListener('click', () => ctx.emitAck('ww:mayorReveal', {}));
    el.modControls.appendChild(btn);
  }

  function renderCenterHub(state) {
    if (!el.centerHub) return;
    const phase = state.phase;
    const isNight = phase.startsWith('WW_NIGHT_');

    if (el.arena) {
      el.arena.classList.remove('theme-night', 'theme-day', 'theme-hunter', 'theme-gameover');
      if (phase === 'GAME_OVER') {
        el.arena.classList.add('theme-gameover');
      } else if (phase === 'WW_HUNTER_SHOT') {
        el.arena.classList.add('theme-hunter');
      } else if (isNight) {
        el.arena.classList.add('theme-night');
      } else {
        el.arena.classList.add('theme-day');
      }
    }

    const showTimer = Boolean(state.timerEndsAt);
    if (el.timerTrack) el.timerTrack.classList.toggle('hidden', !showTimer);
    if (el.timerText) el.timerText.classList.toggle('hidden', !showTimer);

    renderNightStepper(state);

    const actionKey = `${state.nightNumber}:${phase}`;
    if (actionKey !== lastActionPhaseKey) {
      lastActionPhaseKey = actionKey;
      witchSaveSelected = false;
      witchSaveTargetId = '';
      witchPoisonSelected = '';
      multiSelectIds = [];
    }

    el.modControls.innerHTML = '';
    const me = getPlayerById(state, state.myPlayerId);
    const myState = state.myState || {};
    const nv = state.nightView || {};
    const dv = state.dayView || {};
    const isHost = state.hostId === state.myPlayerId;

    if (phase === 'WW_ROLE_REVEAL') {
      const myRole = WW_ROLES[myState.role] || { name: myState.role, icon: '🎭', shortDesc: '' };
      el.modTitle.textContent = '🎭 Quản trò đã chia vai bí mật!';
      el.modDesc.textContent = state.inPersonMode
        ? `Bạn là ${myRole.icon} ${myRole.name} — Hãy ghi nhớ vai rồi úp điện thoại xuống khi sẵn sàng.`
        : `Bạn là ${myRole.icon} ${myRole.name} — ${myRole.shortDesc}`;
      const alreadyReady = (state.revealReadyIds || []).includes(state.myPlayerId);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary btn-sm';
      btn.textContent = isHost
        ? 'Bắt đầu Đêm 1 ngay'
        : alreadyReady
          ? `Đã sẵn sàng (${state.revealReadyIds.length}/${state.players.length})`
          : 'Đã xem xong vai';
      btn.disabled = !isHost && alreadyReady;
      btn.addEventListener('click', () => ctx.emitAck('ww:skipReveal', {}));
      el.modControls.appendChild(btn);
      return;
    }

    if (phase === 'WW_NIGHT_SLEEP_INTRO') {
      el.modTitle.textContent = `🌙 Đêm ${state.nightNumber} — Cả làng đi ngủ`;
      el.modDesc.textContent = 'Tất cả mọi người hãy đặt điện thoại xuống bàn, nhắm mắt và lắng nghe Quản trò...';
      return;
    }

    if (phase === 'WW_NIGHT_SLEEP_GAP') {
      el.modTitle.textContent = `🌙 Đêm ${state.nightNumber} — Chuyển lượt...`;
      el.modDesc.textContent =
        (state.latestVoiceCue && state.latestVoiceCue.text) ||
        'Người vừa thao tác hãy úp máy xuống và nhắm mắt lại...';
      return;
    }

    if (phase === 'WW_NIGHT_CUPID') {
      el.modTitle.textContent = `🌙 Đêm ${state.nightNumber} — 💘 Gọi Thần Tình Yêu`;
      if (nv.cupidSection && !nv.cupidSection.done) {
        el.modDesc.textContent =
          'Chạm vào 2 ghế trên bàn (có thể gồm chính bạn) để ghép họ thành Cặp Đôi suốt trận.';
        const pickedNames = multiSelectIds.map((id) => getPlayerName(id)).join(' ❤️ ');
        const row = document.createElement('div');
        row.className = 'ww-hub-btn-row';
        const confirmBtn = document.createElement('button');
        confirmBtn.type = 'button';
        confirmBtn.className = 'btn btn-sm btn-primary';
        confirmBtn.disabled = multiSelectIds.length !== 2;
        confirmBtn.textContent =
          multiSelectIds.length === 2
            ? `💘 Ghép ${pickedNames}`
            : `Đã chọn ${multiSelectIds.length}/2 người`;
        confirmBtn.addEventListener('click', () =>
          ctx.emitAck('ww:nightAction', { targetIds: multiSelectIds.slice() }),
        );
        row.appendChild(confirmBtn);
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'btn btn-sm btn-ghost';
        skipBtn.textContent = 'Bỏ qua';
        skipBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { skip: true }));
        row.appendChild(skipBtn);
        el.modControls.appendChild(row);
      } else {
        el.modDesc.textContent = 'Cả làng đang ngủ... Quản trò đang gọi Thần Tình Yêu.';
      }
      return;
    }

    if (phase === 'WW_NIGHT_DOPPELGANGER') {
      el.modTitle.textContent = `🌙 Đêm ${state.nightNumber} — 🪞 Gọi Nhân Bản`;
      if (nv.doppelSection && !nv.doppelSection.done) {
        el.modDesc.textContent =
          'Bấm vào ghế 1 người chơi trên bàn: khi họ chết, bạn sẽ lập tức biến thành vai & phe của họ.';
        const row = document.createElement('div');
        row.className = 'ww-hub-btn-row';
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'btn btn-sm btn-ghost';
        skipBtn.textContent = 'Bỏ qua';
        skipBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { skip: true }));
        row.appendChild(skipBtn);
        el.modControls.appendChild(row);
      } else {
        el.modDesc.textContent = 'Cả làng đang ngủ... Quản trò đang gọi Nhân Bản.';
      }
      return;
    }

    if (phase === 'WW_NIGHT_GUARD') {
      el.modTitle.textContent = `🌙 Đêm ${state.nightNumber} — 🛡️ Gọi Bảo vệ`;
      if (nv.guardSection && !nv.guardSection.done) {
        el.modDesc.textContent =
          'Bấm thẳng vào ghế trên bàn (hoặc ghế của bạn ở dưới) để bảo vệ khỏi nanh Sói & Sát Nhân đêm nay.';
        const row = document.createElement('div');
        row.className = 'ww-hub-btn-row';
        if (nv.guardSection.guardSelfProtect && nv.guardSection.lastProtectedId !== state.myPlayerId) {
          const selfBtn = document.createElement('button');
          selfBtn.type = 'button';
          selfBtn.className = 'btn btn-sm btn-secondary';
          selfBtn.textContent = '🛡️ Tự bảo vệ bản thân';
          selfBtn.addEventListener('click', () =>
            ctx.emitAck('ww:nightAction', { targetId: state.myPlayerId }),
          );
          row.appendChild(selfBtn);
        }
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'btn btn-sm btn-ghost';
        skipBtn.textContent = 'Bỏ qua đêm nay';
        skipBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { skip: true }));
        row.appendChild(skipBtn);
        el.modControls.appendChild(row);
      } else {
        el.modDesc.textContent = nv.guardSection
          ? 'Bạn đã chọn xong. Đang chờ hết lượt Bảo vệ...'
          : 'Cả làng đang ngủ... Quản trò đang gọi Bảo vệ (tối đa 45s).';
      }
      return;
    }

    if (phase === 'WW_NIGHT_SHAMAN_WOLF') {
      el.modTitle.textContent = `🌙 Đêm ${state.nightNumber} — 🎭 Gọi Sói Tà Thuật`;
      if (nv.shamanSection && !nv.shamanSection.done) {
        el.modDesc.textContent =
          'Bấm vào ghế 1 người không phải Sói để ếm bùa (nếu Tiên tri soi họ đêm nay sẽ ra Phe Sói):';
        const row = document.createElement('div');
        row.className = 'ww-hub-btn-row';
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'btn btn-sm btn-ghost';
        skipBtn.textContent = 'Bỏ qua';
        skipBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { skip: true }));
        row.appendChild(skipBtn);
        el.modControls.appendChild(row);
      } else {
        el.modDesc.textContent = 'Cả làng đang ngủ... Quản trò đang gọi Sói Tà Thuật.';
      }
      return;
    }

    if (phase === 'WW_NIGHT_WOLVES' || phase === 'WW_NIGHT_WOLVES_TIEBREAK') {
      el.modTitle.textContent =
        phase === 'WW_NIGHT_WOLVES_TIEBREAK' && nv.wolfSection
          ? `🌙 Đêm ${state.nightNumber} — ⚠️ Bầy Sói HÒA PHIẾU (+30s)`
          : `🌙 Đêm ${state.nightNumber} — 🐺 Gọi Bầy Sói`;

      if (nv.wolfSection) {
        const ws = nv.wolfSection;
        if (!ws.canBite) {
          el.modDesc.textContent =
            '🐍 Bạn là Kẻ Phản Bội: hãy quan sát & dùng Chat Sói để gợi ý cho đồng đội (bạn không trực tiếp đi cắn).';
          return;
        }
        if (ws.tieBreak) {
          const warn = document.createElement('div');
          warn.className = 'ww-tie-alert';
          warn.textContent =
            '⚠️ Các Sói đang hòa phiếu! Có thêm 30 giây để thống nhất — nếu vẫn hòa, đêm nay Sói sẽ KHÔNG cắn ai!';
          el.modControls.appendChild(warn);
        }

        if (ws.killLimit > 1) {
          const picks = Array.isArray(ws.myMultiVotes) ? ws.myMultiVotes : [];
          const pickNames = picks.map((id) => getPlayerName(id)).join(', ');
          el.modDesc.textContent =
            `🐾 Sói Con đã hy sinh! Chạm ghế trên bàn để chọn ${ws.killLimit} nạn nhân rồi bấm Chốt mục tiêu.`;

          const lockRow = document.createElement('div');
          lockRow.className = 'ww-hub-btn-row';
          const lockBtn = document.createElement('button');
          lockBtn.type = 'button';
          lockBtn.className = 'btn btn-sm btn-primary';
          lockBtn.disabled = picks.length < ws.killLimit || ws.myLocked;
          lockBtn.textContent = ws.myLocked
            ? `✅ Đã chốt: ${pickNames}`
            : picks.length >= ws.killLimit
              ? `🔒 Chốt cắn ${pickNames}`
              : `Đã chọn ${picks.length}/${ws.killLimit} nạn nhân`;
          lockBtn.addEventListener('click', () =>
            ctx.emitAck('ww:wolfVote', { targetIds: picks, lock: true }),
          );
          lockRow.appendChild(lockBtn);
          el.modControls.appendChild(lockRow);
        } else {
          const chosenPlayer = ws.myVote ? getPlayerById(state, ws.myVote) : null;
          el.modDesc.textContent = ws.tieBreak
            ? 'Bấm thẳng vào ghế trên bàn để thống nhất 1 mục tiêu (có thể dùng Chat Sói — bong bóng hiện trên ghế Sói).'
            : 'Bấm thẳng vào ghế nạn nhân trên bàn rồi bấm "Chốt mục tiêu" khi cả bầy đồng thuận.';

          const lockRow = document.createElement('div');
          lockRow.className = 'ww-hub-btn-row';
          const lockBtn = document.createElement('button');
          lockBtn.type = 'button';
          lockBtn.className = 'btn btn-sm btn-primary';
          lockBtn.disabled = !ws.myVote || ws.myLocked;
          lockBtn.textContent = ws.myLocked
            ? `✅ Đã chốt: ${chosenPlayer ? chosenPlayer.name : ''}`
            : chosenPlayer
              ? `🔒 Chốt cắn ${chosenPlayer.name}`
              : 'Chạm ghế trên bàn để chọn mục tiêu';
          lockBtn.addEventListener('click', () =>
            ctx.emitAck('ww:wolfVote', { targetId: ws.myVote, lock: true }),
          );
          lockRow.appendChild(lockBtn);
          el.modControls.appendChild(lockRow);
        }
      } else {
        el.modTitle.textContent = `🌙 Đêm ${state.nightNumber} — 🐺 Gọi Bầy Sói`;
        el.modDesc.textContent = 'Cả làng đang ngủ... Quản trò đang gọi Bầy Sói (tối đa 45s).';
      }
      return;
    }

    if (phase === 'WW_NIGHT_CURSED_WOLF') {
      el.modTitle.textContent = `🌙 Đêm ${state.nightNumber} — 🩸 Gọi Sói Nguyền`;
      if (nv.cursedSection && !nv.cursedSection.done) {
        const cs = nv.cursedSection;
        const vIds = Array.isArray(cs.victimIds) && cs.victimIds.length > 0 ? cs.victimIds : cs.victimId ? [cs.victimId] : [];
        if (nv.wolfSection && nv.wolfSection.wolfOutcomeNotice) {
          const warn = document.createElement('div');
          warn.className = 'ww-tie-alert';
          warn.textContent = nv.wolfSection.wolfOutcomeNotice;
          el.modControls.appendChild(warn);
        }
        if (cs.cursedUsed) {
          el.modDesc.textContent = 'Bạn đã sử dụng quyền Sói Nguyền trong trận này rồi.';
        } else if (vIds.length === 0) {
          el.modDesc.textContent =
            'Đêm nay không có nạn nhân hợp lệ để nguyền (Sói chưa cắn ai hoặc đã được Bảo vệ).';
        } else {
          const names = vIds.map((id) => getPlayerName(id)).join(', ');
          el.modDesc.textContent = `Nạn nhân bị cắn đêm nay: ${names} (đang sáng đỏ trên bàn). Nguyền thành Ma Sói?`;
        }

        const row = document.createElement('div');
        row.className = 'ww-hub-btn-row';
        if (!cs.cursedUsed) {
          vIds.forEach((vid) => {
            const vPlayer = getPlayerById(state, vid);
            const curseBtn = document.createElement('button');
            curseBtn.type = 'button';
            curseBtn.className = 'btn btn-sm btn-danger';
            curseBtn.textContent = `🩸 Nguyền ${vPlayer ? vPlayer.name : ''}`;
            curseBtn.addEventListener('click', () =>
              ctx.emitAck('ww:nightAction', { decision: 'CURSE', targetId: vid }),
            );
            row.appendChild(curseBtn);
          });
        }
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'btn btn-sm btn-ghost';
        skipBtn.textContent = 'Bỏ qua';
        skipBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { decision: 'SKIP' }));
        row.appendChild(skipBtn);
        el.modControls.appendChild(row);
      } else {
        el.modDesc.textContent = 'Cả làng đang ngủ... Quản trò đang gọi Sói Nguyền.';
      }
      return;
    }

    if (phase === 'WW_NIGHT_WOLF_SEER') {
      el.modTitle.textContent = `🌙 Đêm ${state.nightNumber} — 👁️ Gọi Sói Tiên Tri`;
      const ws = nv.wolfSeerSection;
      if (ws && !ws.done) {
        if (ws.result) {
          el.modDesc.textContent = 'Kết quả soi chính xác chức năng đêm nay:';
          const box = document.createElement('div');
          box.className = 'ww-inspect-result';
          box.innerHTML = `<strong>${escapeHtml(ws.result.targetName)}</strong> là <strong>${ws.result.roleIcon} ${escapeHtml(ws.result.roleName)}</strong>`;
          el.modControls.appendChild(box);
          const doneBtn = document.createElement('button');
          doneBtn.type = 'button';
          doneBtn.className = 'btn btn-sm btn-primary';
          doneBtn.textContent = 'Xong lượt';
          doneBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { done: true }));
          el.modControls.appendChild(doneBtn);
        } else {
          el.modDesc.textContent = 'Bấm thẳng vào ghế trên bàn (không phải Sói) để soi chính xác vai trò:';
          const row = document.createElement('div');
          row.className = 'ww-hub-btn-row';
          const skipBtn = document.createElement('button');
          skipBtn.type = 'button';
          skipBtn.className = 'btn btn-sm btn-ghost';
          skipBtn.textContent = 'Bỏ qua';
          skipBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { skip: true }));
          row.appendChild(skipBtn);
          el.modControls.appendChild(row);
        }
      } else {
        el.modDesc.textContent = 'Cả làng đang ngủ... Quản trò đang gọi Sói Tiên Tri.';
      }
      return;
    }

    if (phase === 'WW_NIGHT_SEER') {
      el.modTitle.textContent = `🌙 Đêm ${state.nightNumber} — 🔮 Gọi Tiên tri`;
      const ss = nv.seerSection;
      if (ss && !ss.done) {
        if (ss.result) {
          el.modDesc.textContent = 'Kết quả soi phe đêm nay:';
          const box = document.createElement('div');
          box.className = `ww-inspect-result ${ss.result.teamResult === 'WOLF' ? 'is-wolf' : 'is-village'}`;
          box.innerHTML = `<strong>${escapeHtml(ss.result.targetName)}</strong> thuộc <strong>${escapeHtml(ss.result.teamLabel)}</strong>`;
          el.modControls.appendChild(box);
          const doneBtn = document.createElement('button');
          doneBtn.type = 'button';
          doneBtn.className = 'btn btn-sm btn-primary';
          doneBtn.textContent = 'Xong lượt';
          doneBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { done: true }));
          el.modControls.appendChild(doneBtn);
        } else {
          el.modDesc.textContent = 'Bấm thẳng vào ghế 1 người chơi trên bàn để soi (Phe Dân hay Phe Sói):';
          const row = document.createElement('div');
          row.className = 'ww-hub-btn-row';
          const skipBtn = document.createElement('button');
          skipBtn.type = 'button';
          skipBtn.className = 'btn btn-sm btn-ghost';
          skipBtn.textContent = 'Bỏ qua';
          skipBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { skip: true }));
          row.appendChild(skipBtn);
          el.modControls.appendChild(row);
        }
      } else {
        el.modDesc.textContent = 'Cả làng đang ngủ... Quản trò đang gọi Tiên tri.';
      }
      return;
    }

    if (phase === 'WW_NIGHT_DETECTIVE') {
      el.modTitle.textContent = `🌙 Đêm ${state.nightNumber} — 🕵️ Gọi Thám Tử`;
      const ds = nv.detectiveSection;
      if (ds && !ds.done) {
        if (ds.result) {
          el.modDesc.textContent = 'Kết quả điều tra 2 người đêm nay:';
          const box = document.createElement('div');
          box.className = `ww-inspect-result ${ds.result.sameTeam ? 'is-village' : 'is-wolf'}`;
          box.innerHTML = `<strong>${escapeHtml(ds.result.targetNames.join(' & '))}</strong> → <strong>${escapeHtml(ds.result.resultLabel)}</strong>`;
          el.modControls.appendChild(box);
          const doneBtn = document.createElement('button');
          doneBtn.type = 'button';
          doneBtn.className = 'btn btn-sm btn-primary';
          doneBtn.textContent = 'Xong lượt';
          doneBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { done: true }));
          el.modControls.appendChild(doneBtn);
        } else {
          el.modDesc.textContent = 'Chạm vào ghế 2 người chơi khác trên bàn để kiểm tra họ Cùng phe hay Khác phe:';
          const pickedNames = multiSelectIds.map((id) => getPlayerName(id)).join(' & ');
          const row = document.createElement('div');
          row.className = 'ww-hub-btn-row';
          const scanBtn = document.createElement('button');
          scanBtn.type = 'button';
          scanBtn.className = 'btn btn-sm btn-primary';
          scanBtn.disabled = multiSelectIds.length !== 2;
          scanBtn.textContent =
            multiSelectIds.length === 2
              ? `🕵️ Kiểm tra ${pickedNames}`
              : `Đã chọn ${multiSelectIds.length}/2 người`;
          scanBtn.addEventListener('click', () =>
            ctx.emitAck('ww:nightAction', { targetIds: multiSelectIds.slice() }),
          );
          row.appendChild(scanBtn);
          const skipBtn = document.createElement('button');
          skipBtn.type = 'button';
          skipBtn.className = 'btn btn-sm btn-ghost';
          skipBtn.textContent = 'Bỏ qua';
          skipBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { skip: true }));
          row.appendChild(skipBtn);
          el.modControls.appendChild(row);
        }
      } else {
        el.modDesc.textContent = 'Cả làng đang ngủ... Quản trò đang gọi Thám Tử.';
      }
      return;
    }

    if (phase === 'WW_NIGHT_MEDIUM') {
      el.modTitle.textContent = `🌙 Đêm ${state.nightNumber} — 🧙‍♀️ Gọi Đồng Bóng`;
      const ms = nv.mediumSection;
      if (ms && !ms.done) {
        if (ms.result) {
          el.modDesc.textContent = 'Hồn ma trả lời vai trò thật của người đã khuất:';
          const box = document.createElement('div');
          box.className = 'ww-inspect-result';
          box.innerHTML = `<strong>${escapeHtml(ms.result.targetName)}</strong> từng là <strong>${ms.result.roleIcon} ${escapeHtml(ms.result.roleName)}</strong>`;
          el.modControls.appendChild(box);
          const doneBtn = document.createElement('button');
          doneBtn.type = 'button';
          doneBtn.className = 'btn btn-sm btn-primary';
          doneBtn.textContent = 'Xong lượt';
          doneBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { done: true }));
          el.modControls.appendChild(doneBtn);
        } else {
          el.modDesc.textContent = 'Bấm vào ghế 1 người đã chết (💀) trên bàn để soi chính xác vai trò thật của họ:';
          const row = document.createElement('div');
          row.className = 'ww-hub-btn-row';
          const skipBtn = document.createElement('button');
          skipBtn.type = 'button';
          skipBtn.className = 'btn btn-sm btn-ghost';
          skipBtn.textContent = 'Bỏ qua';
          skipBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { skip: true }));
          row.appendChild(skipBtn);
          el.modControls.appendChild(row);
        }
      } else {
        el.modDesc.textContent = 'Cả làng đang ngủ... Quản trò đang gọi Đồng Bóng.';
      }
      return;
    }

    if (phase === 'WW_NIGHT_WITCH') {
      el.modTitle.textContent = `🌙 Đêm ${state.nightNumber} — 🧪 Gọi Phù thủy`;
      const ws = nv.witchSection;
      if (ws && !ws.done) {
        const victimIds = Array.isArray(ws.victimIds) && ws.victimIds.length > 0 ? ws.victimIds : ws.victimId ? [ws.victimId] : [];
        if (witchSaveSelected && !victimIds.includes(witchSaveTargetId)) {
          witchSaveSelected = false;
          witchSaveTargetId = '';
        }
        const poisonTarget = witchPoisonSelected ? getPlayerById(state, witchPoisonSelected) : null;
        el.modDesc.textContent = ws.poisonPotionLeft
          ? 'Được dùng cả bình Cứu & bình Độc cùng đêm. Chạm vào ghế trên bàn để chọn người ném bình Độc.'
          : 'Bạn được phép dùng bình Cứu nếu còn và bấm Xác nhận lượt.';

        const box = document.createElement('div');
        box.className = 'ww-witch-box';

        const saveBlock = document.createElement('div');
        saveBlock.className = 'ww-witch-row ww-hub-btn-row';
        if (ws.savePotionLeft) {
          if (victimIds.length > 0) {
            victimIds.forEach((vid) => {
              const victim = getPlayerById(state, vid);
              if (!victim) return;
              const isPicked = witchSaveSelected && witchSaveTargetId === vid;
              const saveBtn = document.createElement('button');
              saveBtn.type = 'button';
              saveBtn.className = `btn btn-sm ${isPicked ? 'btn-success' : 'btn-secondary'}`;
              saveBtn.textContent = isPicked
                ? `💚 Đang chọn CỨU ${victim.name} (Bấm để hủy)`
                : `💚 Dùng bình Cứu cho ${victim.name}${victim.isSelf ? ' (Chính bạn!)' : ''}`;
              saveBtn.addEventListener('click', () => {
                if (isPicked) {
                  witchSaveSelected = false;
                  witchSaveTargetId = '';
                } else {
                  witchSaveSelected = true;
                  witchSaveTargetId = vid;
                }
                renderCenterHub(state);
              });
              saveBlock.appendChild(saveBtn);
            });
          } else {
            saveBlock.innerHTML =
              '<span class="hint">💚 Bình Cứu (còn 1): Đêm nay không có ai bị Sói cắn.</span>';
          }
        } else {
          saveBlock.innerHTML = '<span class="hint">💚 Bình Cứu: Đã sử dụng hết.</span>';
        }
        box.appendChild(saveBlock);

        const poisonBlock = document.createElement('div');
        poisonBlock.className = 'ww-witch-row ww-hub-btn-row';
        if (ws.poisonPotionLeft) {
          const pInfo = document.createElement('span');
          pInfo.className = 'hint';
          pInfo.textContent = poisonTarget
            ? `☠️ Đang nhắm bình Độc vào: ${poisonTarget.name}${poisonTarget.isSelf ? ' (Bạn)' : ''}`
            : '☠️ Bình Độc (còn 1): Chạm vào ghế bất kỳ để chọn mục tiêu (hoặc bỏ qua).';
          poisonBlock.appendChild(pInfo);
          if (poisonTarget) {
            const clearBtn = document.createElement('button');
            clearBtn.type = 'button';
            clearBtn.className = 'btn btn-xs btn-ghost';
            clearBtn.textContent = 'Hủy chọn độc';
            clearBtn.addEventListener('click', () => {
              witchPoisonSelected = '';
              renderSeats(state);
              renderSelfSeat(state);
              renderCenterHub(state);
            });
            poisonBlock.appendChild(clearBtn);
          }
        } else {
          poisonBlock.innerHTML = '<span class="hint">☠️ Bình Độc: Đã sử dụng hết.</span>';
        }
        box.appendChild(poisonBlock);

        const confirmBtn = document.createElement('button');
        confirmBtn.type = 'button';
        confirmBtn.className = 'btn btn-sm btn-primary';
        confirmBtn.textContent = 'Xác nhận lượt Phù thủy';
        confirmBtn.addEventListener('click', () => {
          ctx.emitAck('ww:nightAction', {
            save: Boolean(witchSaveSelected && witchSaveTargetId && ws.savePotionLeft),
            saveTargetId: witchSaveSelected ? witchSaveTargetId : null,
            poisonTargetId: witchPoisonSelected || null,
          });
        });
        box.appendChild(confirmBtn);
        el.modControls.appendChild(box);
      } else {
        el.modDesc.textContent = 'Cả làng đang ngủ... Quản trò đang gọi Phù thủy.';
      }
      return;
    }

    if (phase === 'WW_NIGHT_SERIAL_KILLER') {
      el.modTitle.textContent = `🌙 Đêm ${state.nightNumber} — 🔪 Gọi Sát Nhân Hàng Loạt`;
      if (nv.skSection && !nv.skSection.done) {
        el.modDesc.textContent = 'Bấm vào ghế 1 người chơi trên bàn để hạ sát trong đêm nay (hoặc bỏ qua):';
        const row = document.createElement('div');
        row.className = 'ww-hub-btn-row';
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'btn btn-sm btn-ghost';
        skipBtn.textContent = 'Bỏ qua đêm nay';
        skipBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { skip: true }));
        row.appendChild(skipBtn);
        el.modControls.appendChild(row);
      } else {
        el.modDesc.textContent = 'Cả làng đang ngủ... Quản trò đang gọi Sát Nhân Hàng Loạt.';
      }
      return;
    }

    if (phase === 'WW_NIGHT_ARSONIST') {
      el.modTitle.textContent = `🌙 Đêm ${state.nightNumber} — 🔥 Gọi Kẻ Phóng Hỏa`;
      const as = nv.arsonSection;
      if (as && !as.done) {
        const dousedCount = (as.dousedIds || []).length;
        el.modDesc.textContent = dousedCount > 0
          ? `Đang có ${dousedCount} người dính xăng (nhãn ⛽). Chạm ghế trên bàn để tưới xăng thêm hoặc bấm Châm lửa thiêu tất cả!`
          : 'Chạm vào ghế 1 người chơi trên bàn để tưới xăng (đêm sau có thể châm lửa thiêu hàng loạt).';
        const row = document.createElement('div');
        row.className = 'ww-hub-btn-row';
        if (dousedCount > 0) {
          const igniteBtn = document.createElement('button');
          igniteBtn.type = 'button';
          igniteBtn.className = 'btn btn-sm btn-danger';
          igniteBtn.textContent = `🔥 Châm lửa thiêu ${dousedCount} người`;
          igniteBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { action: 'IGNITE' }));
          row.appendChild(igniteBtn);
        }
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'btn btn-sm btn-ghost';
        skipBtn.textContent = 'Bỏ qua';
        skipBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { skip: true }));
        row.appendChild(skipBtn);
        el.modControls.appendChild(row);
      } else {
        el.modDesc.textContent = 'Cả làng đang ngủ... Quản trò đang gọi Kẻ Phóng Hỏa.';
      }
      return;
    }

    if (phase === 'WW_NIGHT_MUTE_WITCH') {
      el.modTitle.textContent = `🌙 Đêm ${state.nightNumber} — 🤐 Gọi Phù thủy câm`;
      const ms = nv.muteSection;
      if (ms && !ms.done) {
        el.modDesc.textContent =
          'Bấm thẳng vào ghế 1 người chơi (không trùng đêm trước) để khóa miệng họ suốt ngày mai.';
        const row = document.createElement('div');
        row.className = 'ww-hub-btn-row';
        if (ms.lastMutedId !== state.myPlayerId) {
          const selfBtn = document.createElement('button');
          selfBtn.type = 'button';
          selfBtn.className = 'btn btn-sm btn-secondary';
          selfBtn.textContent = '🤐 Tự khóa miệng mình';
          selfBtn.addEventListener('click', () =>
            ctx.emitAck('ww:nightAction', { targetId: state.myPlayerId }),
          );
          row.appendChild(selfBtn);
        }
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'btn btn-sm btn-ghost';
        skipBtn.textContent = 'Bỏ qua';
        skipBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { skip: true }));
        row.appendChild(skipBtn);
        el.modControls.appendChild(row);
      } else {
        el.modDesc.textContent = 'Cả làng đang ngủ... Quản trò đang gọi Phù thủy câm.';
      }
      return;
    }

    if (phase === 'WW_HUNTER_SHOT') {
      const hunter = getPlayerById(state, state.activeHunterId);
      el.modTitle.textContent = '🎯 Thợ săn nổ súng!';
      if (state.activeHunterId === state.myPlayerId) {
        el.modDesc.textContent = 'Bạn đã ngã xuống! Bấm thẳng vào ghế 1 người còn sống để kéo theo cùng mình (30s):';
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'btn btn-sm btn-ghost';
        skipBtn.textContent = 'Không bắn ai';
        skipBtn.addEventListener('click', () => ctx.emitAck('ww:hunterShoot', { targetId: 'SKIP' }));
        el.modControls.appendChild(skipBtn);
      } else {
        el.modDesc.textContent = `Thợ săn ${hunter ? hunter.name : ''} đang ngắm bắn mục tiêu cuối cùng...`;
      }
      return;
    }

    if (phase === 'WW_DAY_DISCUSSION') {
      el.modTitle.textContent = `☀️ Ngày ${state.dayNumber} — Thảo luận (5 phút)`;
      if (state.inPersonMode) {
        el.modDesc.textContent = myState.isMuted
          ? '🤐 BẠN ĐANG BỊ KHÓA MIỆNG HÔM NAY — Không được phát biểu trong ngày hôm nay (vẫn được bỏ phiếu trên điện thoại).'
          : '🎙️ Cả nhóm thảo luận trực tiếp bằng miệng! Khi thảo luận xong, Chủ phòng có thể bấm chuyển sang bỏ phiếu ngay hoặc >50% người sống đồng ý.';
      } else {
        el.modDesc.textContent = myState.isMuted
          ? '🤐 BẠN ĐANG BỊ KHÓA MIỆNG HÔM NAY (không thể chat Làng hay gửi biểu cảm, vẫn được bỏ phiếu).'
          : 'Chạm vào ghế người khác để gửi biểu cảm 👍 / 🐺 / 🎯 hoặc mở Chat Làng (bong bóng hiện trên ghế).';
      }

      if (state.inPersonMode && isHost) {
        const hostVoteBtn = document.createElement('button');
        hostVoteBtn.type = 'button';
        hostVoteBtn.className = 'btn btn-sm btn-primary';
        hostVoteBtn.textContent = '🗳️ Chuyển sang bỏ phiếu ngay (Chủ phòng)';
        hostVoteBtn.addEventListener('click', () => ctx.emitAck('ww:hostStartVote', {}));
        el.modControls.appendChild(hostVoteBtn);
      }

      const wrap = document.createElement('div');
      wrap.className = 'ww-discussion-box';
      const pct = state.aliveCount > 0 ? Math.min(100, (dv.stopVotes.length / dv.stopNeeded) * 100) : 0;
      wrap.innerHTML = `
        <div class="ww-stop-meta">
          <span>Đồng ý dừng thảo luận: <strong>${dv.stopVotes.length} / ${state.aliveCount}</strong></span>
          <span class="hint">Cần <strong>${dv.stopNeeded}</strong> người (&gt; 50%)</span>
        </div>
        <div class="timer-track"><div class="timer-bar ww-stop-bar" style="width:${pct}%"></div></div>
      `;

      if (me && me.alive) {
        const stopBtn = document.createElement('button');
        stopBtn.type = 'button';
        stopBtn.className = `btn btn-sm ${dv.iVotedStop ? 'btn-success' : 'btn-warning'}`;
        stopBtn.textContent = dv.iVotedStop
          ? '✅ Đã đồng ý dừng thảo luận (Bấm để hủy)'
          : '⏹️ Dừng thảo luận — Chuyển sang bỏ phiếu';
        stopBtn.addEventListener('click', () => ctx.emitAck('ww:toggleStopDiscussion', {}));
        wrap.appendChild(stopBtn);
      }
      el.modControls.appendChild(wrap);
      appendMayorRevealButton(state);
      return;
    }

    if (phase === 'WW_DAY_VOTE') {
      el.modTitle.textContent = `☀️ Ngày ${state.dayNumber} — 🗳️ Bỏ phiếu treo cổ`;
      if (me && me.alive) {
        const lockedIds = dv.dayVoteLockedIds || [];
        const iLocked = Boolean(dv.iLockedDayVote);
        const majorityNeeded = dv.dayVoteMajorityNeeded || Math.floor(state.aliveCount / 2) + 1;
        const selectedTarget = dv.myDayVote ? getPlayerById(state, dv.myDayVote) : null;
        const selectedLabel =
          dv.myDayVote === 'SKIP' ? 'Bỏ qua' : selectedTarget ? selectedTarget.name : '';

        el.modDesc.textContent = iLocked
          ? `Bạn đã chốt phiếu: ${selectedLabel}. Đang chờ người chơi khác...`
          : 'Bấm thẳng vào ghế 1 người trên bàn (hoặc Bỏ qua), rồi bấm nút xác nhận để chốt phiếu.';

        const row = document.createElement('div');
        row.className = 'ww-hub-btn-row';

        if (!iLocked) {
          const skipBtn = document.createElement('button');
          skipBtn.type = 'button';
          skipBtn.className = `btn btn-sm ${dv.myDayVote === 'SKIP' ? 'btn-primary' : 'btn-ghost'}`;
          skipBtn.textContent = `⏭️ Bỏ qua${dv.skipVotesCount ? ` (${dv.skipVotesCount})` : ''}`;
          skipBtn.addEventListener('click', () =>
            ctx.emitAck('ww:dayVote', { targetId: 'SKIP', lock: false }),
          );
          row.appendChild(skipBtn);
        }

        const confirmBtn = document.createElement('button');
        confirmBtn.type = 'button';
        if (iLocked) {
          confirmBtn.className = 'btn btn-sm btn-success';
          confirmBtn.disabled = true;
          confirmBtn.textContent = `🔒 Đã chốt phiếu: ${selectedLabel}`;
        } else if (dv.myDayVote === 'SKIP') {
          confirmBtn.className = 'btn btn-sm btn-primary';
          confirmBtn.textContent = '✅ Xác nhận Bỏ qua';
          confirmBtn.addEventListener('click', () =>
            ctx.emitAck('ww:dayVote', { targetId: 'SKIP', lock: true }),
          );
        } else if (dv.myDayVote && selectedTarget) {
          confirmBtn.className = 'btn btn-sm btn-success';
          confirmBtn.textContent = `✅ Đồng ý bỏ phiếu ${selectedTarget.name}`;
          confirmBtn.addEventListener('click', () =>
            ctx.emitAck('ww:dayVote', { targetId: dv.myDayVote, lock: true }),
          );
        } else {
          confirmBtn.className = 'btn btn-sm btn-ghost';
          confirmBtn.disabled = true;
          confirmBtn.textContent = 'Chạm ghế trên bàn hoặc Bỏ qua để chốt';
        }
        row.appendChild(confirmBtn);
        el.modControls.appendChild(row);
        appendMayorRevealButton(state);

        const progressHint = document.createElement('div');
        progressHint.className = 'hint';
        progressHint.textContent = `Đã chốt: ${lockedIds.length}/${state.aliveCount} người (Cần ${majorityNeeded} trọng số phiếu đồng thuận >50% sẽ qua lượt ngay)`;
        el.modControls.appendChild(progressHint);
      } else {
        el.modDesc.textContent = 'Bạn đã chết — đang chờ những người còn sống bỏ phiếu treo cổ.';
      }
      return;
    }

    if (phase === 'GAME_OVER') {
      el.modTitle.textContent = '🏆 Ván đấu kết thúc!';
      el.modDesc.textContent = state.winReason || 'Trò chơi đã kết thúc.';
      if (isHost) {
        const restartBtn = document.createElement('button');
        restartBtn.type = 'button';
        restartBtn.className = 'btn btn-primary btn-sm';
        restartBtn.textContent = 'Về sảnh chọn ván mới';
        restartBtn.addEventListener('click', () => ctx.emitAck('game:restart', {}));
        el.modControls.appendChild(restartBtn);
      } else {
        const hint = document.createElement('span');
        hint.className = 'hint';
        hint.textContent = 'Chờ chủ phòng mở ván mới...';
        el.modControls.appendChild(hint);
      }
    }
  }

  function renderSelfSeat(state) {
    const me = getPlayerById(state, state.myPlayerId);
    const ms = state.myState;
    if (!me || !ms || !el.selfSeat) return;

    const targetCfg = getActiveTargetConfig(state);
    const canTargetSelf = Boolean(targetCfg && targetCfg.allowSelf && targetCfg.ids.has(state.myPlayerId));
    const nv = state.nightView || {};
    const bittenSet = getVisibleBittenIds(nv);
    const isBitten = bittenSet.has(state.myPlayerId);
    const isWolf = Boolean(ms.wolfTeammates && ms.wolfTeammates.length > 0);
    const isMultiSelectedSelf =
      state.phase === 'WW_NIGHT_CUPID' && multiSelectIds.includes(state.myPlayerId);

    el.selfSeat.dataset.fxAnchor = state.myPlayerId;
    el.selfSeat.className = [
      'ww-self-seat',
      isWolf ? 'is-wolf-mate' : '',
      isBitten ? 'is-bitten-victim' : '',
      isMultiSelectedSelf ? 'is-selected' : '',
      ms.alive ? '' : 'dead',
      canTargetSelf ? `is-targetable ${targetCfg.cls}` : '',
    ]
      .filter(Boolean)
      .join(' ');

    if (canTargetSelf) {
      el.selfSeat.onclick = () => {
        closeReactionPopover();
        targetCfg.onSelect(state.myPlayerId);
      };
      if (el.selfTargetCta) {
        el.selfTargetCta.textContent = `${targetCfg.cta} (Chính bạn)`;
        el.selfTargetCta.classList.remove('hidden');
      }
    } else {
      el.selfSeat.onclick = null;
      if (el.selfTargetCta) {
        el.selfTargetCta.classList.add('hidden');
      }
    }

    const rDef = WW_ROLES[ms.role] || {
      name: ms.role,
      icon: '🎭',
      team: 'VILLAGE',
      color: '#64748b',
      shortDesc: '',
    };
    document.getElementById('ww-self-name').textContent = `${me.name}${ms.alive ? '' : ' (Đã chết)'}`;

    const statusBadge = document.getElementById('ww-self-status-badge');
    if (!ms.alive) {
      statusBadge.className = 'badge badge-offline';
      statusBadge.textContent = '💀 Đã chết';
    } else if (ms.isMuted) {
      statusBadge.className = 'badge badge-muted';
      statusBadge.textContent = '🤐 Đang bị câm';
    } else {
      statusBadge.className = 'badge badge-alive';
      statusBadge.textContent = 'Còn sống';
    }

    const selfBadgesEl = document.getElementById('ww-self-badges');
    if (selfBadgesEl) {
      const b = [];
      if (ms.role === 'MAYOR' && ms.mayorRevealed) {
        b.push('<span class="ww-seat-pill mayor">👑 Phiếu x2</span>');
      }
      if (ms.loverPartner) {
        b.push(`<span class="ww-seat-pill lover">💘 Yêu: ${escapeHtml(ms.loverPartner.name)}</span>`);
      }
      if (isBitten) b.push('<span class="ww-seat-pill wolf">🩸 Bạn bị Sói cắn!</span>');
      if (me.dayVotesReceived > 0) {
        b.push(`<span class="ww-seat-pill vote">🗳️ ${me.dayVotesReceived} phiếu</span>`);
      }
      if (state.phase === 'WW_DAY_VOTE' && me.dayVoteTargetId) {
        const tName =
          me.dayVoteTargetId === 'SKIP'
            ? 'Bỏ qua'
            : (getPlayerById(state, me.dayVoteTargetId) || {}).name || '';
        const locked = ((state.dayView && state.dayView.dayVoteLockedIds) || []).includes(me.id);
        b.push(`<span class="ww-seat-vote-target">${locked ? '🔒' : '⏳'} Vote: ${escapeHtml(tName)}</span>`);
      }
      selfBadgesEl.innerHTML = b.join('');
    }

    const cardEl = document.getElementById('ww-self-role-card');
    cardEl.style.borderColor = roleCardHidden ? '#475569' : rDef.color;
    if (roleCardHidden) {
      cardEl.innerHTML =
        '<div class="ww-secret-hidden">🙈 Thẻ vai trò đang được ẩn (Bấm nút trên để hiện lại)</div>';
    } else {
      const extras = [];
      if (ms.wasConverted) extras.push('🩸 Bạn đã biến thành Ma Sói!');
      if (ms.doppelCopiedFromId) {
        extras.push(`🪞 Đã sao chép vai trò từ ${getPlayerName(ms.doppelCopiedFromId)}`);
      }
      if (ms.loverPartner) {
        extras.push(
          ms.loverPartner.crossFaction
            ? `💘 Cặp Đôi KHÁC PHE với ${ms.loverPartner.name} (Thắng nếu 2 người sống cuối cùng)`
            : `💘 Cặp Đôi với ${ms.loverPartner.name} (1 chết người kia chết theo)`,
        );
      }
      if (ms.role === 'WITCH') {
        extras.push(`💚 Bình Cứu: ${ms.savePotionLeft ? 'Còn 1' : 'Đã dùng'}`);
        extras.push(`☠️ Bình Độc: ${ms.poisonPotionLeft ? 'Còn 1' : 'Đã dùng'}`);
      }
      if (ms.role === 'CURSED_WOLF') {
        extras.push(`🩸 Quyền Nguyền: ${ms.cursedUsed ? 'Đã dùng' : 'Còn 1 lần'}`);
      }
      if (ms.role === 'ELDER') {
        extras.push(`🛡️ Giáp chống Sói: ${ms.elderArmor ? 'Còn 1 lần' : 'Đã vỡ'}`);
      }
      if (ms.role === 'MAYOR') {
        extras.push(`👑 Công khai x2: ${ms.mayorRevealed ? 'Đã công khai' : 'Chưa dùng'}`);
      }
      if (ms.role === 'DOPPELGANGER' && ms.doppelTargetId) {
        extras.push(`🪞 Đang nhắm sao chép: ${getPlayerName(ms.doppelTargetId)}`);
      }
      if (ms.role === 'ARSONIST') {
        extras.push(`⛽ Đã tưới xăng: ${(ms.dousedIds || []).length} người`);
      }

      const displayTeam = ms.loverPartner && ms.loverPartner.crossFaction ? 'LOVERS' : rDef.team;
      cardEl.innerHTML = `
        <div class="ww-role-card-head">
          <span class="ww-role-card-title" style="color:${rDef.color}">${rDef.icon} ${escapeHtml(rDef.name)}</span>
          <span class="ww-team-pill team-${displayTeam}">${teamLabel(displayTeam)}</span>
        </div>
        <div class="role-card-desc">${escapeHtml(rDef.shortDesc)}</div>
        ${extras.length ? `<div class="ww-self-extras">${extras.map((t) => `<span>${escapeHtml(t)}</span>`).join('')}</div>` : ''}
      `;
    }

    const matesBox = document.getElementById('ww-wolf-mates-box');
    if (ms.wolfTeammates && ms.wolfTeammates.length > 0 && !roleCardHidden) {
      matesBox.classList.remove('hidden');
      matesBox.innerHTML = `
        <strong>🐺 Đồng đội Phe Sói:</strong>
        <div class="ww-mates-list">
          ${ms.wolfTeammates
            .map(
              (m) =>
                `<span class="ww-mate-chip${m.alive ? '' : ' dead'}">${m.roleIcon} ${escapeHtml(m.name)} — <em>${escapeHtml(m.roleName)}</em></span>`,
            )
            .join('')}
        </div>
      `;
    } else {
      matesBox.classList.add('hidden');
    }

    const noticeBox = document.getElementById('ww-wolf-notice-box');
    const noticeText = state.nightView && state.nightView.wolfSection && state.nightView.wolfSection.wolfOutcomeNotice;
    if (noticeText) {
      noticeBox.textContent = noticeText;
      noticeBox.classList.remove('hidden');
    } else {
      noticeBox.classList.add('hidden');
    }

    const histBox = document.getElementById('ww-inspect-history');
    if (ms.inspectHistory && ms.inspectHistory.length > 0 && !roleCardHidden) {
      histBox.classList.remove('hidden');
      histBox.innerHTML = `
        <strong>🔍 Nhật ký soi của bạn:</strong>
        <ul>
          ${ms.inspectHistory
            .map((h) => {
              if (h.type === 'DETECTIVE' || Array.isArray(h.targetNames)) {
                return `<li>Đêm ${h.night}: <strong>${escapeHtml((h.targetNames || []).join(' & '))}</strong> → ${escapeHtml(h.resultLabel || '')}</li>`;
              }
              if (h.roleName) {
                return `<li>Đêm ${h.night}: <strong>${escapeHtml(h.targetName)}</strong> → ${h.roleIcon} ${escapeHtml(h.roleName)}</li>`;
              }
              return `<li>Đêm ${h.night}: <strong>${escapeHtml(h.targetName)}</strong> → ${escapeHtml(h.teamLabel || '')}</li>`;
            })
            .join('')}
        </ul>
      `;
    } else {
      histBox.classList.add('hidden');
    }
  }

  function renderLogs(state) {
    const logs = state.logs || [];
    if (el.lastEvent) {
      el.lastEvent.textContent = logs.length > 0 ? logs[0].text : 'Chờ diễn biến mới...';
    }

    if (logs.length > 0) {
      const topId = logs[0].id;
      if (lastSeenLogId && topId !== lastSeenLogId && !logsOpen) {
        let newCount = 0;
        for (const item of logs) {
          if (item.id === lastSeenLogId) break;
          newCount += 1;
        }
        unreadLogs += Math.max(1, newCount);
      }
      lastSeenLogId = topId;
    } else {
      lastSeenLogId = null;
      unreadLogs = 0;
    }
    updateLogBadge();

    if (!el.logList) return;
    el.logList.innerHTML = '';
    logs.forEach((log) => {
      const li = document.createElement('li');
      li.className = `log-item ${log.type || 'info'}`;
      li.textContent = log.text;
      el.logList.appendChild(li);
    });
  }

  function getAvailableChatMessages(state, channel) {
    if (!state || !state.chat) return [];
    return state.chat[channel] || [];
  }

  function updateChatUnreadBadge(state) {
    if (!state || !state.chat) return;
    if (state.code !== lastRoomCode) {
      lastRoomCode = state.code;
      seenChatCounts = { village: 0, wolves: 0, lovers: 0, dead: 0 };
      seenBubbleMsgIds.clear();
      chatBubblesSeeded = false;
    }
    const curCounts = {
      village: (state.chat.village || []).length,
      wolves: (state.chat.wolves || []).length,
      lovers: (state.chat.lovers || []).length,
      dead: (state.chat.dead || []).length,
    };
    if (chatOpen) {
      seenChatCounts[activeChatChannel] = curCounts[activeChatChannel];
    }
    const unread =
      Math.max(0, curCounts.village - seenChatCounts.village) +
      Math.max(0, curCounts.wolves - seenChatCounts.wolves) +
      Math.max(0, curCounts.lovers - seenChatCounts.lovers) +
      Math.max(0, curCounts.dead - seenChatCounts.dead);

    const badge = document.getElementById('ww-chat-badge');
    if (badge) {
      badge.textContent = unread > 9 ? '9+' : String(unread);
      badge.classList.toggle('hidden', unread === 0);
    }
  }

  function processChatBubbles(state) {
    if (!state || !state.chat || !fxController) return;
    const channels = [
      { key: 'village', tone: 'table', list: state.chat.village || [] },
      { key: 'wolves', tone: 'wolves', list: Array.isArray(state.chat.wolves) ? state.chat.wolves : [] },
      { key: 'lovers', tone: 'lovers', list: Array.isArray(state.chat.lovers) ? state.chat.lovers : [] },
      { key: 'dead', tone: 'dead', list: Array.isArray(state.chat.dead) ? state.chat.dead : [] },
    ];

    if (!chatBubblesSeeded) {
      channels.forEach(({ list }) => {
        list.forEach((m) => {
          if (m && m.id) seenBubbleMsgIds.add(m.id);
        });
      });
      chatBubblesSeeded = true;
      return;
    }

    const newMessages = [];
    channels.forEach(({ tone, list }) => {
      list.forEach((m) => {
        if (!m || !m.id || seenBubbleMsgIds.has(m.id)) return;
        seenBubbleMsgIds.add(m.id);
        if (!m.system && m.senderId) {
          newMessages.push({ tone, msg: m });
        }
      });
    });

    const latestBySender = new Map();
    newMessages.forEach(({ tone, msg }) => {
      latestBySender.set(msg.senderId, { tone, msg });
    });
    latestBySender.forEach(({ tone, msg }) => {
      fxController.showSeatBubble(msg.senderId, {
        text: msg.text,
        senderName: msg.senderName,
        tone,
        duration: 6000,
      });
    });
  }

  function renderChatDrawer(state) {
    const drawer = document.getElementById('chat-drawer');
    if (!state || state.gameType !== 'werewolf' || state.phase === 'LOBBY') {
      chatOpen = false;
      drawer.classList.add('hidden');
      return;
    }

    updateChatUnreadBadge(state);
    if (!chatOpen) return;

    const hasWolves = Array.isArray(state.chat.wolves);
    const hasLovers = Array.isArray(state.chat.lovers);
    const hasDead = Array.isArray(state.chat.dead);
    if (activeChatChannel === 'wolves' && !hasWolves) activeChatChannel = 'village';
    if (activeChatChannel === 'lovers' && !hasLovers) activeChatChannel = 'village';
    if (activeChatChannel === 'dead' && !hasDead) activeChatChannel = 'village';

    seenChatCounts[activeChatChannel] = getAvailableChatMessages(state, activeChatChannel).length;
    updateChatUnreadBadge(state);

    const tabsEl = document.getElementById('chat-tabs');
    tabsEl.querySelectorAll('button[data-channel]').forEach((btn) => {
      const ch = btn.dataset.channel;
      const visible =
        ch === 'village' ||
        (ch === 'wolves' && hasWolves) ||
        (ch === 'lovers' && hasLovers) ||
        (ch === 'dead' && hasDead);
      btn.classList.toggle('hidden', !visible);
      btn.classList.toggle('active', ch === activeChatChannel);
    });

    const msgList = document.getElementById('chat-messages');
    const msgs = getAvailableChatMessages(state, activeChatChannel);
    msgList.innerHTML = '';
    if (msgs.length === 0) {
      msgList.innerHTML = '<div class="hint chat-empty">Chưa có tin nhắn nào ở kênh này.</div>';
    } else {
      msgs.forEach((m) => {
        const div = document.createElement('div');
        div.className = `chat-msg${m.system ? ' system' : m.senderId === state.myPlayerId ? ' mine' : ''}`;
        if (m.system) {
          div.textContent = m.text;
        } else {
          div.innerHTML = `<span class="chat-sender">${escapeHtml(m.senderName)}:</span> <span class="chat-text">${escapeHtml(m.text)}</span>`;
        }
        msgList.appendChild(div);
      });
      msgList.scrollTop = msgList.scrollHeight;
    }

    const perm =
      (state.chat.permissions && state.chat.permissions[activeChatChannel]) || { ok: false, error: '' };
    const lockEl = document.getElementById('chat-lock-note');
    const inputEl = document.getElementById('chat-input');
    const sendBtn = document.getElementById('chat-send-btn');

    if (perm.ok) {
      lockEl.classList.add('hidden');
      inputEl.disabled = false;
      sendBtn.disabled = false;
    } else {
      lockEl.textContent = perm.error || 'Kênh chat tạm khóa.';
      lockEl.classList.remove('hidden');
      inputEl.disabled = true;
      sendBtn.disabled = true;
    }
  }

  function isMyNightTurn(state) {
    if (!state || !state.phase || !state.phase.startsWith('WW_NIGHT_')) return false;
    if (state.phase === 'WW_NIGHT_SLEEP_INTRO' || state.phase === 'WW_NIGHT_SLEEP_GAP') return false;
    const nv = state.nightView || {};
    const p = state.phase;
    if (p === 'WW_NIGHT_CUPID') return Boolean(nv.cupidSection && !nv.cupidSection.done);
    if (p === 'WW_NIGHT_DOPPELGANGER') return Boolean(nv.doppelSection && !nv.doppelSection.done);
    if (p === 'WW_NIGHT_GUARD') return Boolean(nv.guardSection && !nv.guardSection.done);
    if (p === 'WW_NIGHT_SHAMAN_WOLF') return Boolean(nv.shamanSection && !nv.shamanSection.done);
    if (p === 'WW_NIGHT_WOLVES' || p === 'WW_NIGHT_WOLVES_TIEBREAK') return Boolean(nv.wolfSection);
    if (p === 'WW_NIGHT_CURSED_WOLF') return Boolean(nv.cursedSection && !nv.cursedSection.done);
    if (p === 'WW_NIGHT_WOLF_SEER') return Boolean(nv.wolfSeerSection && !nv.wolfSeerSection.done);
    if (p === 'WW_NIGHT_SEER') return Boolean(nv.seerSection && !nv.seerSection.done);
    if (p === 'WW_NIGHT_DETECTIVE') return Boolean(nv.detectiveSection && !nv.detectiveSection.done);
    if (p === 'WW_NIGHT_MEDIUM') return Boolean(nv.mediumSection && !nv.mediumSection.done);
    if (p === 'WW_NIGHT_WITCH') return Boolean(nv.witchSection && !nv.witchSection.done);
    if (p === 'WW_NIGHT_SERIAL_KILLER') return Boolean(nv.skSection && !nv.skSection.done);
    if (p === 'WW_NIGHT_ARSONIST') return Boolean(nv.arsonSection && !nv.arsonSection.done);
    if (p === 'WW_NIGHT_MUTE_WITCH') return Boolean(nv.muteSection && !nv.muteSection.done);
    return false;
  }

  function hasCompletedCurrentStep(state) {
    const nv = (state && state.nightView) || {};
    const p = state && state.phase;
    if (p === 'WW_NIGHT_CUPID') return Boolean(nv.cupidSection && nv.cupidSection.done);
    if (p === 'WW_NIGHT_DOPPELGANGER') return Boolean(nv.doppelSection && nv.doppelSection.done);
    if (p === 'WW_NIGHT_GUARD') return Boolean(nv.guardSection && nv.guardSection.done);
    if (p === 'WW_NIGHT_SHAMAN_WOLF') return Boolean(nv.shamanSection && nv.shamanSection.done);
    if (p === 'WW_NIGHT_CURSED_WOLF') return Boolean(nv.cursedSection && nv.cursedSection.done);
    if (p === 'WW_NIGHT_WOLF_SEER') return Boolean(nv.wolfSeerSection && nv.wolfSeerSection.done);
    if (p === 'WW_NIGHT_SEER') return Boolean(nv.seerSection && nv.seerSection.done);
    if (p === 'WW_NIGHT_DETECTIVE') return Boolean(nv.detectiveSection && nv.detectiveSection.done);
    if (p === 'WW_NIGHT_MEDIUM') return Boolean(nv.mediumSection && nv.mediumSection.done);
    if (p === 'WW_NIGHT_WITCH') return Boolean(nv.witchSection && nv.witchSection.done);
    if (p === 'WW_NIGHT_SERIAL_KILLER') return Boolean(nv.skSection && nv.skSection.done);
    if (p === 'WW_NIGHT_ARSONIST') return Boolean(nv.arsonSection && nv.arsonSection.done);
    if (p === 'WW_NIGHT_MUTE_WITCH') return Boolean(nv.muteSection && nv.muteSection.done);
    return false;
  }

  function renderSleepVeil(state) {
    if (!el.sleepVeil) return;
    const isNight = Boolean(state && state.phase && state.phase.startsWith('WW_NIGHT_'));
    const showVeil = Boolean(state && state.inPersonMode && isNight && !isMyNightTurn(state));
    el.sleepVeil.classList.toggle('hidden', !showVeil);
    if (!showVeil) return;

    if (el.veilTitle) {
      el.veilTitle.textContent =
        state.phase === 'WW_NIGHT_SLEEP_GAP'
          ? `🌙 Đêm ${state.nightNumber} — Nhắm mắt chờ lượt kế...`
          : `🌙 Đêm ${state.nightNumber} — Cả làng đang ngủ`;
    }
    if (el.veilCaption) {
      el.veilCaption.textContent =
        (state.latestVoiceCue && state.latestVoiceCue.text) ||
        'Hãy úp điện thoại xuống bàn và nhắm mắt lắng nghe Quản trò.';
    }
    if (el.veilStatus) {
      const finished = hasCompletedCurrentStep(state);
      el.veilStatus.classList.toggle('hidden', !finished);
      if (finished) {
        el.veilStatus.textContent = '✅ Đã xong lượt — Hãy đặt máy xuống và nhắm mắt lại';
      }
    }
    if (el.veilTimer) {
      el.veilTimer.classList.toggle('hidden', !state.timerEndsAt);
    }
    syncVoiceUiLabels(state);
  }

  function renderGame(state) {
    document.getElementById('ww-room-code').textContent = state.code;
    const phasePill = document.getElementById('ww-phase-pill');
    if (state.phase === 'GAME_OVER') {
      phasePill.textContent = '🏆 Kết thúc';
    } else if (state.phase.startsWith('WW_NIGHT_')) {
      phasePill.textContent = `🌙 Đêm ${state.nightNumber}`;
    } else if (state.phase === 'WW_ROLE_REVEAL') {
      phasePill.textContent = '🎭 Nhận vai';
    } else {
      phasePill.textContent = `☀️ Ngày ${state.dayNumber}`;
    }
    document.getElementById('ww-alive-pill').textContent = `👥 Sống: ${state.aliveCount}/${state.players.length}`;

    const inPerson = Boolean(state.inPersonMode);
    if (el.modePill) el.modePill.classList.toggle('hidden', !inPerson);
    if (el.btnToggleChat) el.btnToggleChat.classList.toggle('hidden', inPerson);
    if (inPerson && chatOpen) {
      chatOpen = false;
      const chatDrawer = document.getElementById('chat-drawer');
      if (chatDrawer) chatDrawer.classList.add('hidden');
    }

    if (el.voiceCaption && el.voiceCaptionText) {
      const cueText = inPerson && state.latestVoiceCue ? state.latestVoiceCue.text : '';
      el.voiceCaption.classList.toggle('hidden', !cueText);
      if (cueText) el.voiceCaptionText.textContent = `🎙️ ${cueText}`;
    }
    syncVoiceUiLabels(state);

    renderSeats(state);
    renderSelfSeat(state);
    renderCenterHub(state);
    renderSleepVeil(state);
    renderLogs(state);
    renderChatDrawer(state);

    processChatBubbles(state);
    if (fxController) {
      const replayAll = justStartedFromLobby;
      justStartedFromLobby = false;
      fxController.enqueue(state.fxEvents, { replayAll });
    }
    if (voiceCtrl) {
      const replayStart = voiceReplayFromStart;
      voiceReplayFromStart = false;
      voiceCtrl.syncFromState(state, {
        isHost: state.hostId === state.myPlayerId,
        replayFromStart: replayStart,
      });
    }
  }

  function onStateChange(nextState, prevPhase) {
    if (nextState.phase === 'LOBBY') {
      closeReactionPopover();
      logsOpen = false;
      unreadLogs = 0;
      lastSeenLogId = null;
      chatOpen = false;
      roleCardHidden = false;
      justStartedFromLobby = false;
      voiceReplayFromStart = false;
      chatBubblesSeeded = false;
      seenBubbleMsgIds.clear();
      if (el.sleepVeil) el.sleepVeil.classList.add('hidden');
      if (el.logDrawer) el.logDrawer.classList.add('hidden');
      const chatDrawer = document.getElementById('chat-drawer');
      if (chatDrawer) chatDrawer.classList.add('hidden');
      if (fxController) fxController.reset();
      if (voiceCtrl) voiceCtrl.resetForLobby();
      return;
    }

    if (prevPhase === 'LOBBY' && nextState.phase !== 'LOBBY') {
      justStartedFromLobby = true;
      voiceReplayFromStart = true;
    }
    if (
      nextState.inPersonMode &&
      prevPhase === 'WW_ROLE_REVEAL' &&
      nextState.phase &&
      nextState.phase.startsWith('WW_NIGHT_')
    ) {
      roleCardHidden = true;
    }
    if (prevPhase !== nextState.phase) {
      closeReactionPopover();
    }
  }

  function updateTimers(state, serverOffsetMs, timerTotalMs) {
    if (!state || !state.timerEndsAt) return;
    const remainingMs = Math.max(0, state.timerEndsAt - (Date.now() + serverOffsetMs));
    const formatted = formatCountdown(remainingMs);
    if (el.timerText && !el.timerText.classList.contains('hidden')) {
      el.timerText.textContent = formatted;
    }
    if (el.veilTimer && !el.veilTimer.classList.contains('hidden')) {
      el.veilTimer.textContent = formatted;
    }
    if (el.timerBar) {
      const pct = Math.max(0, Math.min(100, (remainingMs / Math.max(1000, timerTotalMs)) * 100));
      el.timerBar.style.width = `${pct}%`;
    }
  }

  function getNoteRoles() {
    return WW_ROLE_LIST.map((id) => ({
      id,
      label: `${WW_ROLES[id].icon} ${WW_ROLES[id].name}`,
    }));
  }

  window.GameRegistry.register({
    id: 'werewolf',
    name: 'Ma Sói',
    icon: '🐺',
    minPlayers: 5,
    maxPlayers: 10,
    viewId: 'view-werewolf',
    lobbyContainerId: 'lobby-config-werewolf',
    rulesContentId: 'rules-content-werewolf',
    rulesTabLabel: '🐺 Ma Sói (23 Nhân vật)',
    phaseDurationsMs: WW_PHASE_DURATIONS_MS,
    init,
    renderLobby,
    getStartStatus,
    renderGame,
    onStateChange,
    updateTimers,
    getNoteRoles,
  });
})();
