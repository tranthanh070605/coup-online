(() => {
  'use strict';

  const { escapeHtml } = window.GameRegistry;
  const { formatCountdown } = window.RoundTable;

  const UC_PHASE_DURATIONS_MS = {
    UC_WORD_REVEAL: 12000,
    UC_CLUE_TURN: 45000,
    UC_CLUE_SIMUL: 45000,
    UC_VOTING: 90000,
    UC_DETECTIVE_GUESS: 30000,
    UC_DETECTIVE_JUDGE: 20000,
  };

  const AVATAR_GRADIENTS = [
    'linear-gradient(135deg, #f97316, #ea580c)',
    'linear-gradient(135deg, #06b6d4, #0284c7)',
    'linear-gradient(135deg, #a855f7, #7e22ce)',
    'linear-gradient(135deg, #10b981, #059669)',
    'linear-gradient(135deg, #ec4899, #be185d)',
    'linear-gradient(135deg, #eab308, #ca8a04)',
    'linear-gradient(135deg, #6366f1, #4338ca)',
    'linear-gradient(135deg, #ef4444, #b91c1c)',
    'linear-gradient(135deg, #14b8a6, #0f766e)',
    'linear-gradient(135deg, #8b5cf6, #6d28d9)',
  ];

  const ROLE_BADGE_MAP = {
    CIVILIAN: { label: '🧑 Dân thường', cls: 'role-civilian' },
    SPY: { label: '🕵️ Gián điệp', cls: 'role-spy' },
    DETECTIVE: { label: '⬜ Thám tử', cls: 'role-detective' },
  };

  let ctx = null;
  let fxController = null;
  let hideMyWord = false;
  let selectedRoundIdx = 'current'; // 'current' or index into clueHistory
  let feedFilter = 'all'; // 'all' | 'judge' | 'table' | 'dead'
  let quickChatOpen = false;
  let historyOpen = false;
  let selectedVoteTargetId = null;
  let draftClueText = '';
  let draftGuessText = '';
  let lastContextSig = '';
  let lastGameSignature = '';
  let justStartedFromLobby = false;

  const el = {
    // Lobby
    cfgTopicsSummary: document.getElementById('uc-cfg-topics-summary'),
    btnTopicsAll: document.getElementById('uc-btn-topics-all'),
    cfgTopicsGrid: document.getElementById('uc-cfg-topics-grid'),
    cfgClueModeGroup: document.getElementById('uc-cfg-cluemode-group'),
    cfgClueDurGroup: document.getElementById('uc-cfg-cluedur-group'),
    cfgVoteDurGroup: document.getElementById('uc-cfg-votedur-group'),
    cfgRoleModeGroup: document.getElementById('uc-cfg-rolemode-group'),
    cfgSpiesVal: document.getElementById('uc-cfg-spies-val'),
    btnSpiesMinus: document.getElementById('uc-btn-spies-minus'),
    btnSpiesPlus: document.getElementById('uc-btn-spies-plus'),
    cfgDetectivesVal: document.getElementById('uc-cfg-detectives-val'),
    btnDetectivesMinus: document.getElementById('uc-btn-detectives-minus'),
    btnDetectivesPlus: document.getElementById('uc-btn-detectives-plus'),
    cfgCiviliansVal: document.getElementById('uc-cfg-civilians-val'),
    cfgRoleValidation: document.getElementById('uc-cfg-role-validation'),
    cfgDetModeGroup: document.getElementById('uc-cfg-detmode-group'),
    cfgDetStepperDesc: document.getElementById('uc-cfg-det-stepper-desc'),
    cfgRevealGroup: document.getElementById('uc-cfg-reveal-group'),

    // Stage
    stageShell: document.getElementById('uc-stage-shell'),
    plaqueTitle: document.getElementById('uc-plaque-title'),
    plaqueSub: document.getElementById('uc-plaque-sub'),
    wordBox: document.getElementById('uc-word-box'),
    timerPill: document.getElementById('uc-timer-pill'),
    timerBar: document.getElementById('uc-timer-bar'),
    roundTabs: document.getElementById('uc-round-tabs'),
    btnVoluntaryGuess: document.getElementById('uc-btn-voluntary-guess'),
    btnToggleFx: document.getElementById('uc-btn-toggle-fx'),
    colLeft: document.getElementById('uc-col-left'),
    colRight: document.getElementById('uc-col-right'),
    feedTabs: document.getElementById('uc-feed-tabs'),
    feedList: document.getElementById('uc-feed-list'),
    contextPanel: document.getElementById('uc-context-panel'),
    quickChatForm: document.getElementById('uc-quick-chat-form'),
    quickChatInput: document.getElementById('uc-quick-chat-input'),
    dockBtnHistory: document.getElementById('uc-dock-btn-history'),
    dockBtnPencil: document.getElementById('uc-dock-btn-pencil'),
    dockBtnChat: document.getElementById('uc-dock-btn-chat'),
    btnOpenHistoryTop: document.getElementById('uc-btn-open-history-top'),
    fxLayer: document.getElementById('uc-fx-layer'),

    // History drawer
    historyDrawer: document.getElementById('uc-history-drawer'),
    btnCloseHistory: document.getElementById('uc-btn-close-history'),
    historyList: document.getElementById('uc-history-list'),
  };

  function avatarGradient(idx) {
    return AVATAR_GRADIENTS[idx % AVATAR_GRADIENTS.length];
  }

  function initialsOf(name) {
    const clean = String(name || '?').trim();
    if (!clean) return '?';
    const parts = clean.split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  }

  function ensureFxController() {
    if (!fxController && window.UndercoverFX && el.stageShell && el.fxLayer) {
      fxController = window.UndercoverFX.createFxController({
        arenaEl: el.stageShell,
        rootEl: el.stageShell,
        layerEl: el.fxLayer,
        getPlayerName: (id) => {
          const st = ctx ? ctx.getState() : null;
          const p = st && st.players ? st.players.find((x) => x.id === id) : null;
          return p ? p.name : 'Người chơi';
        },
      });
      fxController.setEnabled(fxController.loadPreference());
    }
    return fxController;
  }

  function updateFxButton() {
    if (!el.btnToggleFx) return;
    const fx = ensureFxController();
    const on = fx ? fx.isEnabled() : true;
    el.btnToggleFx.textContent = on ? '✨ Hiệu ứng: Bật' : '✨ Hiệu ứng: Tắt';
  }

  function init(pluginCtx) {
    ctx = pluginCtx;

    // Lobby handlers
    if (el.btnTopicsAll) {
      el.btnTopicsAll.addEventListener('click', () => {
        const st = ctx.getState();
        if (!st || st.hostId !== st.myPlayerId) return;
        ctx.emitAck('lobby:updateConfig', { topics: ['all'] });
      });
    }

    if (el.cfgTopicsGrid) {
      el.cfgTopicsGrid.addEventListener('click', (e) => {
        const chip = e.target.closest('button[data-uctopic]');
        if (!chip) return;
        const st = ctx.getState();
        if (!st || st.hostId !== st.myPlayerId) return;
        const cfg = st.lobbyConfigs?.undercover || st.gameConfig || {};
        const topicId = chip.dataset.uctopic;
        const current = Array.isArray(cfg.topics) ? cfg.topics : ['all'];

        let next;
        if (current.includes('all')) {
          next = [topicId];
        } else if (current.includes(topicId)) {
          next = current.filter((t) => t !== topicId);
          if (next.length === 0) next = ['all'];
        } else {
          next = current.concat(topicId);
          const catalogLen = Array.isArray(cfg.topicCatalog) ? cfg.topicCatalog.length : 12;
          if (next.length >= catalogLen) next = ['all'];
        }
        ctx.emitAck('lobby:updateConfig', { topics: next });
      });
    }

    if (el.cfgClueModeGroup) {
      el.cfgClueModeGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-uccluemode]');
        if (!btn) return;
        ctx.emitAck('lobby:updateConfig', { clueMode: btn.dataset.uccluemode });
      });
    }

    if (el.cfgClueDurGroup) {
      el.cfgClueDurGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-uccluedur]');
        if (!btn) return;
        ctx.emitAck('lobby:updateConfig', { clueDurationSec: Number(btn.dataset.uccluedur) });
      });
    }

    if (el.cfgVoteDurGroup) {
      el.cfgVoteDurGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-ucvotedur]');
        if (!btn) return;
        ctx.emitAck('lobby:updateConfig', { voteDurationSec: Number(btn.dataset.ucvotedur) });
      });
    }

    if (el.cfgRoleModeGroup) {
      el.cfgRoleModeGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-ucrolemode]');
        if (!btn) return;
        ctx.emitAck('lobby:updateConfig', { roleMode: btn.dataset.ucrolemode });
      });
    }

    function adjustRole(field, delta) {
      const st = ctx.getState();
      if (!st || st.hostId !== st.myPlayerId) return;
      const cfg = st.lobbyConfigs?.undercover || st.gameConfig || {};
      const next = (Number(cfg[field]) || 0) + delta;
      ctx.emitAck('lobby:updateConfig', { roleMode: 'custom', [field]: next });
    }

    if (el.btnSpiesMinus) el.btnSpiesMinus.addEventListener('click', () => adjustRole('spies', -1));
    if (el.btnSpiesPlus) el.btnSpiesPlus.addEventListener('click', () => adjustRole('spies', 1));
    if (el.btnDetectivesMinus) el.btnDetectivesMinus.addEventListener('click', () => adjustRole('detectives', -1));
    if (el.btnDetectivesPlus) el.btnDetectivesPlus.addEventListener('click', () => adjustRole('detectives', 1));

    if (el.cfgDetModeGroup) {
      el.cfgDetModeGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-ucdetmode]');
        if (!btn) return;
        ctx.emitAck('lobby:updateConfig', { detectiveMode: btn.dataset.ucdetmode });
      });
    }

    if (el.cfgRevealGroup) {
      el.cfgRevealGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-ucreveal]');
        if (!btn) return;
        ctx.emitAck('lobby:updateConfig', { revealRoleOnElim: btn.dataset.ucreveal === 'true' });
      });
    }

    // In-game handlers
    if (el.wordBox) {
      el.wordBox.addEventListener('click', () => {
        hideMyWord = !hideMyWord;
        const st = ctx.getState();
        if (st) renderWordBox(st);
      });
    }

    if (el.btnToggleFx) {
      el.btnToggleFx.addEventListener('click', () => {
        const fx = ensureFxController();
        if (!fx) return;
        fx.setEnabled(!fx.isEnabled());
        updateFxButton();
      });
    }

    if (el.btnVoluntaryGuess) {
      el.btnVoluntaryGuess.addEventListener('click', () => {
        const st = ctx.getState();
        if (!st || !st.myInfo?.canVoluntaryGuess) return;
        if (
          !window.confirm(
            'Bạn muốn lật bài Thám tử đoán từ khóa Dân thường ngay?\nĐoán đúng: THẮNG NGAY!\nĐoán sai: BỊ LOẠI NGAY!',
          )
        ) {
          return;
        }
        ctx.emitGameEvent('uc:detectiveTriggerGuess', {});
      });
    }

    if (el.roundTabs) {
      el.roundTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-roundidx]');
        if (!btn) return;
        selectedRoundIdx = btn.dataset.roundidx;
        const st = ctx.getState();
        if (st) {
          renderRoundTabs(st);
          renderBoardGrid(st);
        }
      });
    }

    if (el.feedTabs) {
      el.feedTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-feedtab]');
        if (!btn) return;
        feedFilter = btn.dataset.feedtab;
        const st = ctx.getState();
        if (st) renderFeed(st);
      });
    }

    function handleBoardClick(e) {
      const st = ctx.getState();
      if (!st) return;

      const reactBtn = e.target.closest('button[data-ucreact]');
      if (reactBtn) {
        const targetId = reactBtn.dataset.targetid;
        const reaction = reactBtn.dataset.ucreact;
        ctx.emitGameEvent('uc:react', { targetId, reaction });
        return;
      }

      const voteTrigger = e.target.closest('[data-ucvote]');
      if (voteTrigger && st.phase === 'UC_VOTING' && st.myInfo?.alive) {
        const targetId = voteTrigger.dataset.ucvote;
        if (!targetId || targetId === st.myPlayerId) return;
        if (!Array.isArray(st.validVoteCandidates) || !st.validVoteCandidates.includes(targetId)) {
          ctx.showToast('Vòng PK chỉ bỏ phiếu cho người đang hòa phiếu!', true);
          return;
        }
        selectedVoteTargetId = targetId;
        ctx.emitGameEvent('uc:vote', { targetId, lock: false });
        renderBoardGrid(st);
        lastContextSig = '';
        renderContextPanel(st);
      }
    }

    if (el.colLeft) el.colLeft.addEventListener('click', handleBoardClick);
    if (el.colRight) el.colRight.addEventListener('click', handleBoardClick);

    // Dock & History drawer
    function toggleHistory(open) {
      historyOpen = open !== undefined ? open : !historyOpen;
      if (el.historyDrawer) {
        el.historyDrawer.classList.toggle('hidden', !historyOpen);
      }
      if (historyOpen) {
        const st = ctx.getState();
        if (st) renderHistoryDrawer(st);
      }
    }

    if (el.dockBtnHistory) el.dockBtnHistory.addEventListener('click', () => toggleHistory());
    if (el.btnOpenHistoryTop) el.btnOpenHistoryTop.addEventListener('click', () => toggleHistory());
    if (el.btnCloseHistory) el.btnCloseHistory.addEventListener('click', () => toggleHistory(false));

    if (el.dockBtnChat) {
      el.dockBtnChat.addEventListener('click', () => {
        quickChatOpen = !quickChatOpen;
        if (el.quickChatForm) {
          el.quickChatForm.classList.toggle('hidden', !quickChatOpen);
          if (quickChatOpen && el.quickChatInput) {
            el.quickChatInput.focus();
          }
        }
      });
    }

    if (el.dockBtnPencil) {
      el.dockBtnPencil.addEventListener('click', () => {
        const clueInput = document.getElementById('uc-clue-input');
        if (clueInput) {
          clueInput.focus();
          return;
        }
        const guessInput = document.getElementById('uc-det-guess-input');
        if (guessInput) {
          guessInput.focus();
          return;
        }
        const st = ctx.getState();
        if (!st) return;
        if (st.phase === 'UC_CLUE_TURN' && st.activeSpeakerId !== st.myPlayerId) {
          const speaker = st.players.find((p) => p.id === st.activeSpeakerId);
          ctx.showToast(`Đang tới lượt ${speaker ? speaker.name : 'người khác'} ghi gợi ý.`);
        } else if (st.phase === 'UC_VOTING') {
          ctx.showToast('Bấm vào ô hoặc nút Vote bên dưới người bạn nghi ngờ để bỏ phiếu.');
        }
      });
    }

    if (el.quickChatForm) {
      el.quickChatForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const st = ctx.getState();
        if (!st || !el.quickChatInput) return;
        const text = el.quickChatInput.value.trim();
        if (!text) return;
        const useDeadChannel = !st.myInfo?.alive && st.phase !== 'GAME_OVER';
        const res = await ctx.emitGameEvent('uc:chat', {
          channel: useDeadChannel ? 'dead' : 'table',
          text,
        });
        if (res.ok) {
          el.quickChatInput.value = '';
        }
      });
    }

    updateFxButton();
  }

  function renderLobby(state, isHost) {
    const cfg = state.lobbyConfigs?.undercover || state.gameConfig || {};
    const topics = Array.isArray(cfg.topics) ? cfg.topics : ['all'];
    const isAll = topics.includes('all');
    const catalog = Array.isArray(cfg.topicCatalog) ? cfg.topicCatalog : [];
    const totalPairs = cfg.totalPairCount || catalog.reduce((s, t) => s + t.count, 0);

    if (el.btnTopicsAll) {
      el.btnTopicsAll.classList.toggle('active', isAll);
      el.btnTopicsAll.disabled = !isHost;
      el.btnTopicsAll.textContent = `🎲 Tổng hợp (Tất cả ${catalog.length} chủ đề • ${totalPairs} cặp)`;
    }

    if (el.cfgTopicsSummary) {
      const activeCount = isAll
        ? totalPairs
        : catalog.filter((t) => topics.includes(t.id)).reduce((s, t) => s + t.count, 0);
      el.cfgTopicsSummary.textContent = isAll
        ? `Đang chọn: Tổng hợp (${activeCount} cặp từ)`
        : `Đang chọn ${topics.length} chủ đề (${activeCount} cặp từ)`;
    }

    if (el.cfgTopicsGrid) {
      el.cfgTopicsGrid.innerHTML = '';
      catalog.forEach((t) => {
        const active = !isAll && topics.includes(t.id);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `uc-topic-chip${active ? ' active' : ''}`;
        btn.dataset.uctopic = t.id;
        btn.disabled = !isHost;
        btn.innerHTML = `
          <div class="uc-topic-chip-top">
            <span>${escapeHtml(t.icon)} ${escapeHtml(t.name)}</span>
            <span class="uc-topic-chip-count">${t.count}</span>
          </div>
        `;
        el.cfgTopicsGrid.appendChild(btn);
      });
    }

    if (el.cfgClueModeGroup) {
      el.cfgClueModeGroup.querySelectorAll('button[data-uccluemode]').forEach((b) => {
        b.classList.toggle('active', b.dataset.uccluemode === (cfg.clueMode || 'sequential'));
        b.disabled = !isHost;
      });
    }

    if (el.cfgClueDurGroup) {
      el.cfgClueDurGroup.querySelectorAll('button[data-uccluedur]').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.uccluedur) === (cfg.clueDurationSec || 45));
        b.disabled = !isHost;
      });
    }

    if (el.cfgVoteDurGroup) {
      el.cfgVoteDurGroup.querySelectorAll('button[data-ucvotedur]').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.ucvotedur) === (cfg.voteDurationSec || 90));
        b.disabled = !isHost;
      });
    }

    if (el.cfgRoleModeGroup) {
      el.cfgRoleModeGroup.querySelectorAll('button[data-ucrolemode]').forEach((b) => {
        b.classList.toggle('active', b.dataset.ucrolemode === (cfg.roleMode || 'recommended'));
        b.disabled = !isHost;
      });
    }

    if (el.cfgSpiesVal) el.cfgSpiesVal.textContent = String(cfg.spies ?? 1);
    if (el.cfgDetectivesVal) el.cfgDetectivesVal.textContent = String(cfg.detectives ?? 1);
    if (el.cfgCiviliansVal) el.cfgCiviliansVal.textContent = String(cfg.civilians ?? 0);
    if (el.btnSpiesMinus) el.btnSpiesMinus.disabled = !isHost || (cfg.spies ?? 1) <= 0;
    if (el.btnSpiesPlus) el.btnSpiesPlus.disabled = !isHost || (cfg.spies ?? 1) >= 3;
    if (el.btnDetectivesMinus) el.btnDetectivesMinus.disabled = !isHost || (cfg.detectives ?? 1) <= 0;
    if (el.btnDetectivesPlus) el.btnDetectivesPlus.disabled = !isHost || (cfg.detectives ?? 1) >= 2;

    if (el.cfgRoleValidation) {
      const v = cfg.validation;
      if (v && !v.ok) {
        el.cfgRoleValidation.textContent = v.error;
        el.cfgRoleValidation.classList.remove('hidden');
      } else {
        el.cfgRoleValidation.classList.add('hidden');
      }
    }

    if (el.cfgDetModeGroup) {
      const detMode = cfg.detectiveMode || 'hint';
      el.cfgDetModeGroup.querySelectorAll('button[data-ucdetmode]').forEach((b) => {
        b.classList.toggle('active', b.dataset.ucdetmode === detMode);
        b.disabled = !isHost;
      });
    }

    if (el.cfgDetStepperDesc) {
      el.cfgDetStepperDesc.textContent =
        cfg.detectiveMode === 'blank' ? 'Nhận Từ khóa trắng (trống)' : 'Nhận trường từ vựng gợi ý';
    }

    if (el.cfgRevealGroup) {
      const rev = Boolean(cfg.revealRoleOnElim);
      el.cfgRevealGroup.querySelectorAll('button[data-ucreveal]').forEach((b) => {
        b.classList.toggle('active', (b.dataset.ucreveal === 'true') === rev);
        b.disabled = !isHost;
      });
    }
  }

  function getStartStatus(state, isHost) {
    const n = state.players.length;
    const cfg = state.lobbyConfigs?.undercover || state.gameConfig || {};
    const v = cfg.validation;
    if (!isHost) {
      return { canStart: false, label: 'Chờ chủ phòng bắt đầu...' };
    }
    if (n < 3) {
      return { canStart: false, label: `Cần ít nhất 3 người (${n}/3)` };
    }
    if (n > 10) {
      return { canStart: false, label: `Tối đa 10 người (${n}/10)` };
    }
    if (v && !v.ok) {
      return { canStart: false, label: v.error };
    }
    return { canStart: true, label: `🕵️ Bắt đầu Ai Là Gián Điệp (${n} người)` };
  }

  function onStateChange(nextState, prevPhase) {
    if (nextState.phase === 'LOBBY') {
      hideMyWord = false;
      selectedRoundIdx = 'current';
      selectedVoteTargetId = null;
      draftClueText = '';
      draftGuessText = '';
      lastContextSig = '';
      justStartedFromLobby = false;
      historyOpen = false;
      if (el.historyDrawer) el.historyDrawer.classList.add('hidden');
      if (fxController) {
        fxController.reset();
      }
      return;
    }

    if (prevPhase === 'LOBBY' && nextState.phase !== 'LOBBY') {
      justStartedFromLobby = true;
    }

    if (prevPhase === 'LOBBY' || `${nextState.code}:${nextState.round}:${nextState.pkRound}` !== lastGameSignature) {
      if (prevPhase === 'LOBBY') {
        hideMyWord = false;
        draftClueText = '';
        draftGuessText = '';
      }
      if (nextState.phase === 'UC_CLUE_TURN' || nextState.phase === 'UC_CLUE_SIMUL') {
        selectedRoundIdx = 'current';
        draftClueText = '';
      }
      if (nextState.phase === 'UC_VOTING') {
        selectedVoteTargetId = nextState.myInfo?.myVote || null;
      }
      lastGameSignature = `${nextState.code}:${nextState.round}:${nextState.pkRound}`;
    }

    if (nextState.phase === 'UC_VOTING' && nextState.myInfo?.myVote) {
      selectedVoteTargetId = nextState.myInfo.myVote;
    }
  }

  function renderWordBox(state) {
    if (!el.wordBox) return;
    const myInfo = state.myInfo || {};
    const isDet = Boolean(myInfo.isDetective);

    el.wordBox.classList.toggle('is-detective', isDet && !hideMyWord);

    if (hideMyWord) {
      el.wordBox.innerHTML = `
        <span>Từ khóa của tôi:</span>
        <span class="uc-word-secret">••••••</span>
        <span class="uc-word-eye">👁️ Hiện</span>
      `;
      return;
    }

    if (isDet) {
      if (myInfo.myWord) {
        el.wordBox.innerHTML = `
          <span>⬜ THÁM TỬ • Trường từ vựng:</span>
          <span class="uc-word-secret">${escapeHtml(myInfo.myWord)}</span>
          <span class="uc-word-eye">🙈 Ẩn</span>
        `;
      } else {
        el.wordBox.innerHTML = `
          <span>⬜ THÁM TỬ — TỪ KHÓA TRẮNG</span>
          <span class="uc-word-eye">🙈 Ẩn</span>
        `;
      }
      return;
    }

    el.wordBox.innerHTML = `
      <span>Từ khóa của tôi:</span>
      <span class="uc-word-secret">${escapeHtml(myInfo.myWord || '')}</span>
      <span class="uc-word-eye">🙈 Ẩn</span>
    `;
  }

  function renderRoundTabs(state) {
    if (!el.roundTabs) return;
    const history = Array.isArray(state.clueHistory) ? state.clueHistory : [];
    const showCurrent = state.phase === 'UC_CLUE_TURN' || state.phase === 'UC_CLUE_SIMUL';

    if (history.length === 0 && !showCurrent) {
      el.roundTabs.innerHTML = '';
      return;
    }

    if (selectedRoundIdx !== 'current') {
      const num = Number(selectedRoundIdx);
      if (Number.isNaN(num) || num < 0 || num >= history.length) {
        selectedRoundIdx = showCurrent ? 'current' : String(Math.max(0, history.length - 1));
      }
    } else if (!showCurrent && history.length > 0) {
      // During voting/end, default to latest history round unless user picked an older one
      selectedRoundIdx = String(history.length - 1);
    }

    let html = '';
    history.forEach((item, idx) => {
      const lbl = item.pkRound > 0 ? `V${item.round}•PK${item.pkRound}` : `V${item.round}`;
      const active = String(idx) === String(selectedRoundIdx);
      html += `<button type="button" class="uc-round-tab${active ? ' active' : ''}" data-roundidx="${idx}">${lbl}</button>`;
    });

    if (showCurrent) {
      const curLbl = state.pkRound > 0 ? `Đang ghi (PK${state.pkRound})` : `V${state.round} (Đang ghi)`;
      const active = selectedRoundIdx === 'current';
      html += `<button type="button" class="uc-round-tab${active ? ' active' : ''}" data-roundidx="current">${curLbl}</button>`;
    }

    el.roundTabs.innerHTML = html;
  }

  function getBubbleEntryForPlayer(state, player) {
    const history = Array.isArray(state.clueHistory) ? state.clueHistory : [];
    if (selectedRoundIdx !== 'current') {
      const h = history[Number(selectedRoundIdx)];
      if (h && Array.isArray(h.entries)) {
        const found = h.entries.find((e) => e.playerId === player.id);
        if (found) {
          return { mode: 'text', text: found.text, autoSkipped: found.autoSkipped };
        }
        return { mode: 'empty' };
      }
    }

    if (player.currentClue) {
      return { mode: 'text', text: player.currentClue.text, autoSkipped: player.currentClue.autoSkipped };
    }
    if (state.phase === 'UC_CLUE_SIMUL' && player.hasSubmittedClue) {
      return { mode: 'locked' };
    }
    if (state.phase === 'UC_CLUE_TURN' && state.activeSpeakerId === player.id) {
      return { mode: 'speaking' };
    }
    if (state.phase === 'UC_CLUE_SIMUL' && state.clueOrder.includes(player.id) && !player.hasSubmittedClue) {
      return { mode: 'speaking' };
    }
    return { mode: 'pencil' };
  }

  function renderSeatRowHtml(state, p, idx) {
    const bubble = getBubbleEntryForPlayer(state, p);
    const isSpeaking =
      (state.phase === 'UC_CLUE_TURN' && state.activeSpeakerId === p.id) ||
      (state.phase === 'UC_CLUE_SIMUL' && state.clueOrder.includes(p.id) && !p.hasSubmittedClue);
    const isVoting = state.phase === 'UC_VOTING';
    const isValidCandidate = isVoting && Array.isArray(state.validVoteCandidates) && state.validVoteCandidates.includes(p.id);
    const isSelectedVote = isVoting && (selectedVoteTargetId === p.id || state.myInfo?.myVote === p.id);

    const rowClasses = ['uc-seat-row'];
    if (p.isSelf) rowClasses.push('is-self');
    if (!p.alive) rowClasses.push('eliminated');
    if (p.isPkCandidate) rowClasses.push('is-pk');
    if (isSpeaking) rowClasses.push('is-speaking');
    if (isSelectedVote) rowClasses.push('is-vote-selected');

    let statusBadge = '';
    if (!p.alive) {
      statusBadge = '<span class="uc-seat-status-badge" title="Đã bị loại">💀</span>';
    } else if (!p.connected) {
      statusBadge = '<span class="uc-seat-status-badge" title="Mất kết nối">⚡</span>';
    } else if (p.isHost) {
      statusBadge = '<span class="uc-seat-status-badge" title="Chủ phòng">👑</span>';
    }

    const roleInfo = p.revealedRole ? ROLE_BADGE_MAP[p.revealedRole] : null;
    const roleTagHtml = roleInfo
      ? `<span class="uc-seat-role-tag ${roleInfo.cls}">${roleInfo.label}</span>`
      : '';

    let bubbleInner = '';
    if (bubble.mode === 'text') {
      bubbleInner = `<span class="uc-bubble-text${bubble.autoSkipped ? ' skipped' : ''}">${escapeHtml(bubble.text)}</span>`;
    } else if (bubble.mode === 'locked') {
      bubbleInner = `<span class="uc-bubble-locked">🔒 Đã chốt gợi ý</span>`;
    } else if (bubble.mode === 'speaking') {
      bubbleInner = `<span class="uc-bubble-pencil">✏️ Đang ghi...</span>`;
    } else if (bubble.mode === 'empty') {
      bubbleInner = `<span class="uc-bubble-text skipped">—</span>`;
    } else {
      bubbleInner = `<span class="uc-bubble-pencil">✏️</span>`;
    }

    let metaHtml = '';
    if (p.isPkCandidate) {
      metaHtml += `<span class="uc-mini-chip pk-badge">⚔️ PK</span>`;
    }

    if (isVoting && isValidCandidate) {
      if (p.votesReceived > 0) {
        metaHtml += `<span class="uc-mini-chip vote-count">🗳️ ${p.votesReceived}</span>`;
      }
      if (state.myInfo?.alive && !p.isSelf) {
        metaHtml += `<button type="button" class="uc-mini-chip vote-btn${isSelectedVote ? ' selected' : ''}" data-ucvote="${p.id}">${isSelectedVote ? '✅ Đã chọn' : '🗳️ Vote'}</button>`;
      }
    } else if (state.canReact && !p.isSelf && p.alive) {
      const curReact = p.lastReaction ? p.lastReaction.reaction : null;
      metaHtml += `
        <button type="button" class="uc-mini-chip${curReact === 'TRUST' ? ' react-active' : ''}" data-ucreact="TRUST" data-targetid="${p.id}" title="Tin là Dân">👍 Tin</button>
        <button type="button" class="uc-mini-chip${curReact === 'SUSPECT' ? ' react-active' : ''}" data-ucreact="SUSPECT" data-targetid="${p.id}" title="Nghi Gián điệp">🕵️ Nghi</button>
        <button type="button" class="uc-mini-chip${curReact === 'BLANK' ? ' react-active' : ''}" data-ucreact="BLANK" data-targetid="${p.id}" title="Nghi là Thám tử">⬜ Thám tử</button>
      `;
    }

    if (p.voteLocked && isVoting) {
      metaHtml += `<span class="uc-mini-chip">🔒 Đã chốt</span>`;
    }

    const voteAttr = isVoting && isValidCandidate && state.myInfo?.alive && !p.isSelf ? ` data-ucvote="${p.id}"` : '';

    return `
      <div class="${rowClasses.join(' ')}" data-fx-anchor="${p.id}">
        <div class="uc-avatar-col"${voteAttr}>
          <div class="uc-avatar-wrap">
            <span class="uc-seat-num">${idx + 1}</span>
            <div class="uc-avatar-circle" style="background:${avatarGradient(idx)}">${escapeHtml(initialsOf(p.name))}</div>
            ${statusBadge}
          </div>
          <div class="uc-seat-name" title="${escapeHtml(p.name)}">${escapeHtml(p.name)}${p.isSelf ? ' (Bạn)' : ''}</div>
          ${roleTagHtml}
        </div>
        <div class="uc-bubble-col">
          <div class="uc-bubble${isSpeaking ? ' is-speaking' : ''}"${voteAttr}>
            ${bubbleInner}
          </div>
          <div class="uc-bubble-meta">${metaHtml}</div>
        </div>
      </div>
    `;
  }

  function renderBoardGrid(state) {
    if (!el.colLeft || !el.colRight) return;
    const players = Array.isArray(state.players) ? state.players : [];
    const half = Math.ceil(players.length / 2);

    let leftHtml = '';
    let rightHtml = '';
    players.forEach((p, idx) => {
      const rowHtml = renderSeatRowHtml(state, p, idx);
      if (idx < half) {
        leftHtml += rowHtml;
      } else {
        rightHtml += rowHtml;
      }
    });

    el.colLeft.innerHTML = leftHtml;
    el.colRight.innerHTML = rightHtml;
  }

  function renderFeed(state) {
    if (el.feedTabs) {
      const showDeadTab = !state.myInfo?.alive || state.phase === 'GAME_OVER';
      el.feedTabs.innerHTML = `
        <div class="uc-feed-tab-group">
          <button type="button" class="uc-feed-tab${feedFilter === 'all' ? ' active' : ''}" data-feedtab="all">Tất cả</button>
          <button type="button" class="uc-feed-tab${feedFilter === 'judge' ? ' active' : ''}" data-feedtab="judge">⚖️ Thẩm phán</button>
          <button type="button" class="uc-feed-tab${feedFilter === 'table' ? ' active' : ''}" data-feedtab="table">💬 Chat bàn</button>
          ${showDeadTab ? `<button type="button" class="uc-feed-tab${feedFilter === 'dead' ? ' active' : ''}" data-feedtab="dead">👻 Khán giả</button>` : ''}
        </div>
        <span class="hint" style="font-size:0.72rem;color:#93c5fd;">${state.players.filter((p) => p.alive).length}/${state.players.length} còn sống</span>
      `;
    }

    if (!el.feedList) return;
    const items = [];

    if (feedFilter === 'all' || feedFilter === 'judge') {
      (state.logs || []).forEach((log) => {
        items.push({
          ts: log.ts || 0,
          cls: `sys-${log.type || 'info'}`,
          prefix: log.type === 'phase' || log.type === 'warn' ? '⚖️ Thẩm phán:' : '🔔 Hệ thống:',
          text: log.text,
        });
      });
    }

    if (feedFilter === 'all' || feedFilter === 'table') {
      (state.chat?.tableMessages || []).forEach((msg) => {
        items.push({
          ts: msg.ts || 0,
          cls: 'chat-msg',
          prefix: `💬 ${msg.senderName}:`,
          text: msg.text,
        });
      });
    }

    if (feedFilter === 'dead' || (feedFilter === 'all' && (!state.myInfo?.alive || state.phase === 'GAME_OVER'))) {
      (state.chat?.deadMessages || []).forEach((msg) => {
        items.push({
          ts: msg.ts || 0,
          cls: 'chat-dead',
          prefix: `👻 ${msg.senderName}:`,
          text: msg.text,
        });
      });
    }

    items.sort((a, b) => a.ts - b.ts);
    const tail = items.slice(-45);
    const shouldStickBottom =
      el.feedList.scrollHeight - el.feedList.scrollTop - el.feedList.clientHeight < 60;

    el.feedList.innerHTML = tail
      .map(
        (it) =>
          `<div class="uc-feed-item ${it.cls}"><span class="uc-feed-prefix">${escapeHtml(it.prefix)}</span>${escapeHtml(it.text)}</div>`,
      )
      .join('');

    if (shouldStickBottom || tail.length <= 6) {
      el.feedList.scrollTop = el.feedList.scrollHeight;
    }
  }

  function renderContextPanel(state) {
    if (!el.contextPanel) return;
    const isHost = state.hostId === state.myPlayerId;
    const myInfo = state.myInfo || {};

    const me = state.players.find((p) => p.id === state.myPlayerId);
    const canISubmitClue =
      myInfo.alive &&
      ((state.phase === 'UC_CLUE_TURN' && state.activeSpeakerId === state.myPlayerId) ||
        (state.phase === 'UC_CLUE_SIMUL' && state.clueOrder.includes(state.myPlayerId) && !me?.hasSubmittedClue));
    const submittedCount = canISubmitClue ? 0 : state.players.filter((p) => p.hasSubmittedClue).length;
    const lockedVoteCount = state.players.filter((p) => p.alive && p.voteLocked).length;

    const sig = [
      state.phase,
      state.round,
      state.pkRound,
      state.activeSpeakerId || '',
      myInfo.readyForClues ? '1' : '0',
      myInfo.myVote || '',
      myInfo.myVoteLocked ? '1' : '0',
      selectedVoteTargetId || '',
      state.clueOrder.includes(state.myPlayerId) ? '1' : '0',
      state.players.find((p) => p.id === state.myPlayerId)?.hasSubmittedClue ? '1' : '0',
      submittedCount,
      lockedVoteCount,
      state.detectiveGuess?.detectiveId || '',
      state.detectiveJudge?.judgePlayerId || '',
      state.winnerTeam || '',
      state.readyIds?.length || 0,
    ].join('|');

    if (sig === lastContextSig) return;
    lastContextSig = sig;

    el.contextPanel.className = 'uc-context-panel';
    if (state.pkRound > 0 && state.phase !== 'GAME_OVER') {
      el.contextPanel.classList.add('is-pk');
    }
    if (state.phase === 'UC_DETECTIVE_GUESS' || state.phase === 'UC_DETECTIVE_JUDGE') {
      el.contextPanel.classList.add('is-detective');
    }

    if (state.phase === 'UC_WORD_REVEAL') {
      const readyCount = state.readyIds ? state.readyIds.length : 0;
      el.contextPanel.innerHTML = `
        <div class="uc-context-head">
          <strong>🔐 Hãy xem kỹ từ khóa của bạn ở bảng trên!</strong>
          <span style="font-size:0.8rem;color:#bae6fd;">Đã sẵn sàng: ${readyCount}/${state.players.length}</span>
        </div>
        <div class="uc-context-actions">
          <button type="button" id="uc-btn-ready" class="btn btn-primary btn-sm" ${myInfo.readyForClues ? 'disabled' : ''}>
            ${myInfo.readyForClues ? '✅ Đang chờ người khác...' : '✅ Đã xem từ khóa, sẵn sàng'}
          </button>
          ${isHost ? '<button type="button" id="uc-btn-skip-reveal" class="btn btn-secondary btn-sm">⏩ Bắt đầu ngay</button>' : ''}
        </div>
      `;
      const btnReady = document.getElementById('uc-btn-ready');
      if (btnReady) btnReady.addEventListener('click', () => ctx.emitGameEvent('uc:ready', {}));
      const btnSkip = document.getElementById('uc-btn-skip-reveal');
      if (btnSkip) btnSkip.addEventListener('click', () => ctx.emitGameEvent('uc:skipReveal', {}));
      return;
    }

    if (state.phase === 'UC_CLUE_TURN' || state.phase === 'UC_CLUE_SIMUL') {
      const me = state.players.find((p) => p.id === state.myPlayerId);
      const canISubmit =
        myInfo.alive &&
        (state.phase === 'UC_CLUE_TURN'
          ? state.activeSpeakerId === state.myPlayerId
          : state.clueOrder.includes(state.myPlayerId) && !me?.hasSubmittedClue);

      const pkLabel = state.pkRound > 0 ? `⚔️ Vòng PK #${state.pkRound}: ` : '';

      if (canISubmit) {
        el.contextPanel.innerHTML = `
          <div class="uc-context-head">
            <strong>✏️ ${pkLabel}Tới lượt bạn ghi gợi ý (không gõ nguyên từ khóa!)</strong>
          </div>
          <form id="uc-clue-form" class="uc-context-form">
            <input id="uc-clue-input" type="text" class="uc-context-input" maxlength="120" placeholder="Nhập mô tả / từ khóa gợi ý..." autocomplete="off" value="${escapeHtml(draftClueText)}" />
            <button type="submit" class="btn btn-primary">Gửi</button>
          </form>
        `;
        const form = document.getElementById('uc-clue-form');
        const input = document.getElementById('uc-clue-input');
        if (input) {
          input.addEventListener('input', () => {
            draftClueText = input.value;
          });
          input.focus();
        }
        if (form) {
          form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const text = input ? input.value.trim() : '';
            if (!text) return;
            const res = await ctx.emitGameEvent('uc:submitClue', { text });
            if (res.ok) {
              draftClueText = '';
              lastContextSig = '';
            }
          });
        }
      } else {
        let waitMsg = '⏳ Đang chờ người chơi ghi gợi ý...';
        if (!myInfo.alive) {
          waitMsg = '👻 Bạn đã bị loại — đang theo dõi vòng mô tả.';
        } else if (state.phase === 'UC_CLUE_TURN') {
          const sp = state.players.find((p) => p.id === state.activeSpeakerId);
          waitMsg = `🎤 ${pkLabel}Đang tới lượt <strong>${escapeHtml(sp ? sp.name : '...')}</strong> ghi gợi ý.`;
        } else if (state.phase === 'UC_CLUE_SIMUL') {
          const doneCount = state.clueOrder.filter((id) => state.players.find((p) => p.id === id)?.hasSubmittedClue).length;
          waitMsg = me?.hasSubmittedClue
            ? `🔒 Bạn đã gửi gợi ý! Đang chờ mọi người (${doneCount}/${state.clueOrder.length}).`
            : `⚔️ Đang trong vòng PK — chờ những người hòa phiếu ghi thêm từ khóa (${doneCount}/${state.clueOrder.length}).`;
        }
        el.contextPanel.innerHTML = `<div style="font-size:0.88rem;color:#e0f2fe;">${waitMsg}</div>`;
      }
      return;
    }

    if (state.phase === 'UC_VOTING') {
      const targetId = selectedVoteTargetId || myInfo.myVote;
      const target = targetId ? state.players.find((p) => p.id === targetId) : null;
      const lockedCount = state.players.filter((p) => p.alive && p.voteLocked).length;
      const aliveCount = state.players.filter((p) => p.alive).length;
      const pkNote =
        state.pkRound > 0
          ? `⚔️ Vòng PK #${state.pkRound}: Chỉ bỏ phiếu cho người đang hòa!`
          : 'Bấm vào người bạn nghi ngờ ở trên rồi chốt phiếu.';

      el.contextPanel.innerHTML = `
        <div class="uc-context-head">
          <strong>🗳️ Bỏ phiếu loại người (${lockedCount}/${aliveCount} đã chốt)</strong>
          <span style="font-size:0.78rem;color:#fde68a;">${pkNote}</span>
        </div>
        <div class="uc-context-actions">
          ${
            myInfo.alive
              ? `<button type="button" id="uc-btn-lock-vote" class="btn btn-warning btn-sm" ${!target || myInfo.myVoteLocked ? 'disabled' : ''}>
                  ${myInfo.myVoteLocked ? `🔒 Đã chốt: ${escapeHtml(target ? target.name : '')}` : target ? `🗳️ Chốt bỏ phiếu: ${escapeHtml(target.name)}` : 'Chọn 1 người ở bảng trên'}
                </button>`
              : '<span class="hint">👻 Bạn đang theo dõi bỏ phiếu.</span>'
          }
          ${isHost ? '<button type="button" id="uc-btn-host-finish-vote" class="btn btn-secondary btn-sm">⏩ Chủ phòng chốt phiếu</button>' : ''}
        </div>
      `;
      const btnLock = document.getElementById('uc-btn-lock-vote');
      if (btnLock && target) {
        btnLock.addEventListener('click', () => {
          ctx.emitGameEvent('uc:vote', { targetId: target.id, lock: true });
        });
      }
      const btnHostFinish = document.getElementById('uc-btn-host-finish-vote');
      if (btnHostFinish) {
        btnHostFinish.addEventListener('click', () => {
          ctx.emitGameEvent('uc:hostFinishVote', {});
        });
      }
      return;
    }

    if (state.phase === 'UC_DETECTIVE_GUESS' && state.detectiveGuess) {
      const det = state.players.find((p) => p.id === state.detectiveGuess.detectiveId);
      const isMe = state.detectiveGuess.detectiveId === state.myPlayerId;
      let title = '⬜ Thám tử bị lộ! Cơ hội cuối đoán từ khóa Dân thường!';
      if (state.detectiveGuess.reason === 'FINAL_TWO') {
        title = '⚔️ Đối đầu Top 2: Thám tử đoán từ khóa Dân thường!';
      } else if (state.detectiveGuess.reason === 'VOLUNTARY') {
        title = '🎯 Thám tử chủ động lật bài đoán từ khóa Dân thường!';
      }

      if (isMe) {
        el.contextPanel.innerHTML = `
          <div class="uc-context-head"><strong>${title}</strong></div>
          <form id="uc-det-guess-form" class="uc-context-form">
            <input id="uc-det-guess-input" type="text" class="uc-context-input" maxlength="80" placeholder="Nhập từ khóa bạn đoán của Dân thường..." autocomplete="off" value="${escapeHtml(draftGuessText)}" />
            <button type="submit" class="btn btn-warning">Đoán chốt!</button>
          </form>
        `;
        const form = document.getElementById('uc-det-guess-form');
        const input = document.getElementById('uc-det-guess-input');
        if (input) {
          input.addEventListener('input', () => {
            draftGuessText = input.value;
          });
          input.focus();
        }
        if (form) {
          form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const guess = input ? input.value.trim() : '';
            if (!guess) return;
            const res = await ctx.emitGameEvent('uc:detectiveGuess', { guess });
            if (res.ok) draftGuessText = '';
          });
        }
      } else {
        el.contextPanel.innerHTML = `
          <div class="uc-context-head"><strong>${title}</strong></div>
          <p style="margin:0;font-size:0.86rem;color:#e2e8f0;">⏳ Chờ Thám tử <strong>${escapeHtml(det ? det.name : '')}</strong> nhập dự đoán...</p>
        `;
      }
      return;
    }

    if (state.phase === 'UC_DETECTIVE_JUDGE' && state.detectiveJudge) {
      const j = state.detectiveJudge;
      const det = state.players.find((p) => p.id === j.detectiveId);
      const judge = state.players.find((p) => p.id === j.judgePlayerId);
      const isJudge = j.judgePlayerId === state.myPlayerId;

      if (isJudge) {
        el.contextPanel.innerHTML = `
          <div class="uc-context-head">
            <strong>⚖️ Dân thường xác nhận giúp Thám tử (${escapeHtml(det ? det.name : '')})</strong>
          </div>
          <p style="margin:0 0 8px;font-size:0.86rem;">
            Từ khóa Dân thường: <strong style="color:#fde047;">${escapeHtml(j.civilianWord || '')}</strong> •
            Thám tử đoán: <strong style="color:#7dd3fc;">"${escapeHtml(j.guessText)}"</strong>
          </p>
          <div class="uc-context-actions">
            <button type="button" id="uc-btn-judge-yes" class="btn btn-success btn-sm">✅ Đúng nghĩa (Thám tử thắng)</button>
            <button type="button" id="uc-btn-judge-no" class="btn btn-danger btn-sm">❌ Sai từ khóa</button>
          </div>
        `;
        document.getElementById('uc-btn-judge-yes')?.addEventListener('click', () => {
          ctx.emitGameEvent('uc:detectiveJudge', { approve: true });
        });
        document.getElementById('uc-btn-judge-no')?.addEventListener('click', () => {
          ctx.emitGameEvent('uc:detectiveJudge', { approve: false });
        });
      } else {
        el.contextPanel.innerHTML = `
          <div class="uc-context-head">
            <strong>⚖️ Thám tử đoán: "${escapeHtml(j.guessText)}"</strong>
          </div>
          <p style="margin:0;font-size:0.84rem;color:#cbd5e1;">Đang chờ Dân thường (${escapeHtml(judge ? judge.name : '')}) xác nhận đúng nghĩa hay sai...</p>
        `;
      }
      return;
    }

    if (state.phase === 'GAME_OVER') {
      const teamTitle =
        state.winnerTeam === 'SPY'
          ? '🕵️ PHE GIÁP ĐIỆP CHIẾN THẮNG!'
          : state.winnerTeam === 'DETECTIVE'
            ? '⬜ THÁM TỬ CHIẾN THẮNG!'
            : '🧑 PHE DÂN THƯỜNG CHIẾN THẮNG!';
      const fixedTitle = state.winnerTeam === 'SPY' ? '🕵️ PHE GIÁN ĐIỆP CHIẾN THẮNG!' : teamTitle;
      const rw = state.revealedWords || {};

      el.contextPanel.innerHTML = `
        <div class="uc-context-head">
          <strong>🏆 ${fixedTitle}</strong>
        </div>
        <p style="margin:0 0 6px;font-size:0.84rem;color:#e2e8f0;">${escapeHtml(state.winReason || '')}</p>
        <div class="uc-gameover-words">
          <div class="uc-gameover-word-pill">
            <small>🧑 Từ khóa Dân thường</small>
            <strong>${escapeHtml(rw.civilianWord || '')}</strong>
          </div>
          <div class="uc-gameover-word-pill">
            <small>🕵️ Từ khóa Gián điệp</small>
            <strong>${escapeHtml(rw.spyWord || '')}</strong>
          </div>
          ${
            rw.detectiveWord
              ? `<div class="uc-gameover-word-pill">
            <small>🧭 Trường từ vựng Thám tử</small>
            <strong>${escapeHtml(rw.detectiveWord)}</strong>
          </div>`
              : ''
          }
        </div>
        <div class="uc-context-actions">
          ${isHost ? '<button type="button" id="uc-btn-restart" class="btn btn-primary btn-sm">🔄 Về Lobby chơi ván mới</button>' : '<span class="hint">Chờ chủ phòng mở ván mới...</span>'}
        </div>
      `;
      document.getElementById('uc-btn-restart')?.addEventListener('click', () => {
        ctx.emitAck('game:restart', {});
      });
    }
  }

  function renderDock(state) {
    if (!el.dockBtnPencil) return;
    const myInfo = state.myInfo || {};
    const me = state.players.find((p) => p.id === state.myPlayerId);
    const isMyClueTurn =
      myInfo.alive &&
      ((state.phase === 'UC_CLUE_TURN' && state.activeSpeakerId === state.myPlayerId) ||
        (state.phase === 'UC_CLUE_SIMUL' && state.clueOrder.includes(state.myPlayerId) && !me?.hasSubmittedClue));

    el.dockBtnPencil.classList.toggle('is-active', isMyClueTurn);
    el.dockBtnPencil.classList.toggle('is-vote', state.phase === 'UC_VOTING');
    el.dockBtnPencil.textContent = state.phase === 'UC_VOTING' ? '🗳️' : '✏️';

    if (el.quickChatInput) {
      const deadMode = !myInfo.alive && state.phase !== 'GAME_OVER';
      el.quickChatInput.placeholder = deadMode
        ? 'Nhắn kênh khán giả (người bị loại)...'
        : 'Nhắn chat bàn (không ghi nguyên từ khóa)...';
    }
  }

  function renderHistoryDrawer(state) {
    if (!el.historyList) return;
    const history = Array.isArray(state.clueHistory) ? state.clueHistory : [];
    if (history.length === 0) {
      el.historyList.innerHTML = '<p class="hint">Chưa có vòng gợi ý nào hoàn tất.</p>';
      return;
    }

    el.historyList.innerHTML = history
      .map((roundObj) => {
        const title =
          roundObj.pkRound > 0
            ? `⚔️ Vòng ${roundObj.round} • PK #${roundObj.pkRound}`
            : `📝 Vòng ${roundObj.round}`;
        const rows = (roundObj.entries || [])
          .map(
            (e) =>
              `<div class="uc-history-item"><strong>${escapeHtml(e.playerName)}</strong><span>${escapeHtml(e.text)}</span></div>`,
          )
          .join('');
        return `<div class="uc-history-round"><div class="uc-history-round-title">${title}</div>${rows}</div>`;
      })
      .join('');
  }

  function renderGame(state) {
    const topic = state.topic || {};
    if (el.plaqueTitle) {
      el.plaqueTitle.textContent = `${topic.icon || '🕵️'} ${topic.name || 'Ai Là Gián Điệp'}`;
    }
    if (el.plaqueSub) {
      const modeLabel = state.clueMode === 'simultaneous' ? 'Đồng thời' : 'Lần lượt';
      const roundText = state.pkRound > 0 ? `Vòng ${state.round} • PK #${state.pkRound}` : `Vòng ${state.round}`;
      el.plaqueSub.textContent = `Gián điệp (${modeLabel}) • Phòng ${state.code} • ${roundText}`;
    }

    if (el.btnVoluntaryGuess) {
      el.btnVoluntaryGuess.classList.toggle('hidden', !state.myInfo?.canVoluntaryGuess);
    }

    renderWordBox(state);
    renderRoundTabs(state);
    renderBoardGrid(state);
    renderFeed(state);
    renderContextPanel(state);
    renderDock(state);
    if (historyOpen) {
      renderHistoryDrawer(state);
    }

    const fx = ensureFxController();
    if (fx && Array.isArray(state.fxEvents)) {
      const replayAll = justStartedFromLobby;
      justStartedFromLobby = false;
      fx.enqueue(state.fxEvents, { replayAll });
    }
  }

  function updateTimers(state, serverOffsetMs, timerTotalMs) {
    if (!el.timerPill || !state.timerEndsAt) return;
    const now = Date.now() + serverOffsetMs;
    const remaining = Math.max(0, state.timerEndsAt - now);
    el.timerPill.textContent = `⏱ ${formatCountdown(remaining)}`;
    el.timerPill.classList.toggle('urgent', remaining > 0 && remaining <= 10000);
    if (el.timerBar && timerTotalMs > 0) {
      const pct = Math.max(0, Math.min(100, (remaining / timerTotalMs) * 100));
      el.timerBar.style.width = `${pct}%`;
    }
  }

  function getNoteRoles() {
    return [
      { id: 'CIVILIAN', label: '🧑 Dân thường' },
      { id: 'SPY', label: '🕵️ Gián điệp' },
      { id: 'DETECTIVE', label: '⬜ Thám tử' },
    ];
  }

  window.GameRegistry.register({
    id: 'undercover',
    name: 'Ai Là Gián Điệp',
    icon: '🕵️',
    minPlayers: 3,
    maxPlayers: 10,
    viewId: 'view-undercover',
    lobbyContainerId: 'lobby-config-undercover',
    rulesContentId: 'rules-content-undercover',
    rulesTabLabel: '🕵️ Ai Là Gián Điệp (3–10)',
    phaseDurationsMs: UC_PHASE_DURATIONS_MS,
    init,
    renderLobby,
    getStartStatus,
    onStateChange,
    renderGame,
    updateTimers,
    getNoteRoles,
  });
})();
