(() => {
  'use strict';

  const { escapeHtml } = window.GameRegistry;
  const { computeSeatPositions, getOrderedOpponents, formatCountdown } = window.RoundTable;

  const FX_STORAGE_KEY = 'coup_fx_enabled';
  const VIEW_MODE_STORAGE_KEY = 'coup_view_mode';

  const ROLES = {
    DUKE: { id: 'DUKE', name: 'Công tước', color: '#a855f7', shortDesc: 'Thu thuế +3 xu; Chặn Viện trợ.' },
    ASSASSIN: { id: 'ASSASSIN', name: 'Sát thủ', color: '#ef4444', shortDesc: 'Trả 3 xu để ám sát 1 lá.' },
    CAPTAIN: { id: 'CAPTAIN', name: 'Đại úy', color: '#3b82f6', shortDesc: 'Cướp tối đa 2 xu; Chặn cướp.' },
    AMBASSADOR: { id: 'AMBASSADOR', name: 'Đại sứ', color: '#10b981', shortDesc: 'Rút 2 lá đổi bài; Chặn cướp.' },
    CONTESSA: { id: 'CONTESSA', name: 'Bá tước', color: '#f59e0b', shortDesc: 'Chặn Ám sát nhắm vào mình.' },
    INQUISITOR: { id: 'INQUISITOR', name: 'Thanh tra', color: '#06b6d4', shortDesc: 'Đổi 1 lá / Kiểm tra bài đối thủ; Chặn cướp.' },
  };

  const FACTIONS = {
    LOYALIST: { id: 'LOYALIST', name: 'Trung thành' },
    REFORMIST: { id: 'REFORMIST', name: 'Cải cách' },
  };

  const ACTION_META = {
    INCOME: { title: 'Thu nhập', sub: '+1 xu (an toàn)' },
    FOREIGN_AID: { title: 'Viện trợ', sub: '+2 xu (Công tước chặn)' },
    COUP: { title: 'Đảo chính', sub: '-7 xu, ép lật 1 lá' },
    TAX: { title: 'Thu thuế', sub: 'Công tước: +3 xu' },
    ASSASSINATE: { title: 'Ám sát', sub: 'Sát thủ: -3 xu, giết 1 lá' },
    STEAL: { title: 'Cướp xu', sub: 'Đại úy: +2 xu' },
    EXCHANGE_AMBASSADOR: { title: 'Đổi bài (Đại sứ)', sub: 'Rút 2 lá từ chồng bài' },
    EXCHANGE_INQUISITOR: { title: 'Đổi bài (Thanh tra)', sub: 'Rút 1 lá từ chồng bài' },
    EXAMINE: { title: 'Kiểm tra (Thanh tra)', sub: 'Soi & giữ / đổi / tráo bài' },
    CONVERT_SELF: { title: 'Tự đổi phe', sub: '-1 xu vào Quỹ dự trữ' },
    CONVERT_OTHER: { title: 'Ép đổi phe', sub: '-2 xu vào Quỹ dự trữ' },
    EMBEZZLE: { title: 'Tham nhũng', sub: 'Lấy hết Quỹ (khai không Duke)' },
  };

  const ACTION_GROUPS = [
    { label: 'Cơ bản', ids: ['INCOME', 'FOREIGN_AID', 'COUP'] },
    {
      label: 'Nhân vật',
      ids: ['TAX', 'ASSASSINATE', 'STEAL', 'EXCHANGE_AMBASSADOR', 'EXCHANGE_INQUISITOR', 'EXAMINE'],
    },
    { label: 'Phe phái', ids: ['CONVERT_SELF', 'CONVERT_OTHER', 'EMBEZZLE'] },
  ];

  const PHASE_DURATIONS_MS = {
    FIRST_PLAYER_PICK: 120000,
    FIRST_PLAYER_RESULT: 4500,
    WAITING_ACTION: 90000,
    REACTION_CHALLENGE: 90000,
    REACTION_BLOCK: 90000,
    RESOLVE_LOSE_CARD: 60000,
    RESOLVE_EXCHANGE: 60000,
    RESOLVE_EXAMINE_PICK: 60000,
    RESOLVE_EXAMINE_DECIDE: 60000,
  };

  let selectedExchangeIndices = [];
  let pendingSwapMode = false;
  let pendingTargetAction = null;
  let logsOpen = false;
  let unreadLogs = 0;
  let lastSeenLogId = null;
  let justStartedFromLobby = false;
  let fxController = null;
  let ctx = null;
  let viewMode = '3d';
  let webglFailed = false;
  let actionTrayCollapsed = false;
  let emoteBarOpen = false;
  let c3dActivated = false;
  let c3dActivating = false;
  let prevWasMyTurn = false;
  let prevPhase = null;

  const el = {
    viewGame: document.getElementById('view-game'),
    coup3dCanvasWrap: document.getElementById('coup3d-canvas-wrap'),
    coup3dSeatOverlay: document.getElementById('coup3d-seat-overlay'),
    coup3dToastLayer: document.getElementById('coup3d-toast-layer'),
    coup3dFocusBar: document.getElementById('coup3d-focus-bar'),
    coup3dFocusName: document.getElementById('coup3d-focus-name'),
    btnCoup3dClearFocus: document.getElementById('btn-coup3d-clear-focus'),
    coup3dGodBanner: document.getElementById('coup3d-god-banner'),
    btnCamMode: document.getElementById('btn-coup-cam-mode'),
    btnZoomOut: document.getElementById('btn-coup-zoom-out'),
    btnZoomIn: document.getElementById('btn-coup-zoom-in'),
    btnToggleAudio: document.getElementById('btn-coup-toggle-audio'),
    btnToggle3d: document.getElementById('btn-coup-toggle-3d'),
    btnToggleTray: document.getElementById('btn-coup-toggle-tray'),
    btnEmote: document.getElementById('btn-coup-emote'),
    emoteBar: document.getElementById('coup3d-emote-bar'),

    cfgDeckSummary: document.getElementById('cfg-deck-summary'),
    cfgCopiesGroup: document.getElementById('cfg-copies-group'),
    recTag3: document.getElementById('rec-tag-3'),
    recTag4: document.getElementById('rec-tag-4'),
    cfgCopiesNote: document.getElementById('cfg-copies-note'),
    btnUseRecommended: document.getElementById('btn-use-recommended'),
    cfgRolemodeGroup: document.getElementById('cfg-rolemode-group'),
    cfgReformationGroup: document.getElementById('cfg-reformation-group'),

    gameRoomCode: document.getElementById('game-room-code'),
    coupModePill: document.getElementById('coup-mode-pill'),
    btnToggleLogs: document.getElementById('btn-coup-toggle-logs'),
    coupLogBadge: document.getElementById('coup-log-badge'),
    btnToggleFx: document.getElementById('btn-coup-toggle-fx'),
    coupLogDrawer: document.getElementById('coup-log-drawer'),
    btnCloseLogs: document.getElementById('btn-close-coup-logs'),
    actionLogList: document.getElementById('action-log-list'),

    arena: document.getElementById('coup-arena'),
    seatsLayer: document.getElementById('coup-seats-layer'),
    centerHub: document.getElementById('coup-center-hub'),
    gameDeckCount: document.getElementById('game-deck-count'),
    gameTreasuryPill: document.getElementById('game-treasury-pill'),
    gameTreasury: document.getElementById('game-treasury'),
    timerText: document.getElementById('coup-timer-text'),
    timerBar: document.getElementById('coup-timer-bar'),
    lastEvent: document.getElementById('coup-last-event'),
    centerStage: document.getElementById('coup-center-stage'),

    selfSeat: document.getElementById('coup-self-seat'),
    selfName: document.getElementById('self-name'),
    selfFactionBadge: document.getElementById('self-faction-badge'),
    factionLockHint: document.getElementById('faction-lock-hint'),
    selfCoins: document.getElementById('self-coins'),
    mandatoryCoupAlert: document.getElementById('mandatory-coup-alert'),
    selfCards: document.getElementById('self-cards'),
    fxLayer: document.getElementById('coup-fx-layer'),
  };

  function getPlayerById(state, id) {
    return state ? state.players.find((p) => p.id === id) : null;
  }

  function getPlayerName(id) {
    const st = ctx ? ctx.getState() : null;
    const p = getPlayerById(st, id);
    return p ? p.name : 'Người chơi';
  }

  function roleLabel(roleId) {
    if (roleId === 'NO_DUKE') return 'KHÔNG có Công tước';
    return ROLES[roleId] ? ROLES[roleId].name : roleId;
  }

  const CARD_BACK_SRC = '/assets/coup/card-back.webp';

  function roleImgSrc(roleId) {
    return roleId && ROLES[roleId]
      ? `/assets/coup/${String(roleId).toLowerCase()}.webp`
      : CARD_BACK_SRC;
  }

  function createCardPickButton({ roleId, subtitle = '', selected = false, danger = false, onClick }) {
    const r = ROLES[roleId];
    const color = r ? r.color : '#64748b';
    const label = roleLabel(roleId);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = [
      'coup-pick-card',
      selected ? 'selected' : '',
      danger ? 'danger' : '',
    ]
      .filter(Boolean)
      .join(' ');
    btn.style.setProperty('--role-color', color);
    btn.innerHTML = `
      <div class="coup-pick-card-art-wrap">
        <img class="coup-pick-card-art" src="${roleImgSrc(roleId)}" alt="${escapeHtml(label)}" />
      </div>
      <div class="coup-pick-card-meta">
        <span class="coup-pick-card-name" style="color:${color}">${escapeHtml(label)}</span>
        ${subtitle ? `<span class="coup-pick-card-sub">${escapeHtml(subtitle)}</span>` : ''}
      </div>
    `;
    btn.addEventListener('click', onClick);
    return btn;
  }

  function formatFactionBadge(factionId) {
    if (!factionId || !FACTIONS[factionId]) return '';
    return `<span class="faction-badge faction-${factionId}">${FACTIONS[factionId].name}</span>`;
  }

  function loadFxPreference() {
    try {
      return localStorage.getItem(FX_STORAGE_KEY) !== '0';
    } catch {
      return true;
    }
  }

  function saveFxPreference(enabled) {
    try {
      localStorage.setItem(FX_STORAGE_KEY, enabled ? '1' : '0');
    } catch {
      // Ignore storage failures in private browsing
    }
  }

  function loadViewModePreference() {
    try {
      const saved = localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      return saved === '2d' ? '2d' : '3d';
    } catch {
      return '3d';
    }
  }

  function saveViewModePreference(mode) {
    try {
      localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode === '2d' ? '2d' : '3d');
    } catch {
      // Ignore storage failures
    }
  }

  function is3DActive() {
    return viewMode === '3d' && !webglFailed && Boolean(window.Coup3D) && Boolean(el.coup3dCanvasWrap);
  }

  function update3DButtonLabels() {
    if (el.btnToggle3d) {
      el.btnToggle3d.textContent = is3DActive() ? '📋 2D' : '🎲 3D';
      el.btnToggle3d.title = is3DActive() ? 'Chuyển sang giao diện 2D cổ điển' : 'Chuyển sang bàn tròn Coup 3D';
    }
    if (el.btnToggleAudio && window.CoupAudio) {
      el.btnToggleAudio.textContent = window.CoupAudio.isMuted() ? '🔇 Tắt' : '🔊 Âm';
    }
    if (el.btnToggleTray) {
      el.btnToggleTray.textContent = actionTrayCollapsed ? '▲ Hành động' : '▼ Thu gọn';
    }
  }

  function updateCameraButtonLabel(mode) {
    if (!el.btnCamMode) return;
    if (mode === 'god') {
      el.btnCamMode.textContent = '👁️ Thượng Đế';
      el.btnCamMode.classList.add('active');
    } else if (mode === 'overview') {
      el.btnCamMode.textContent = '🪑 Ngồi bàn';
      el.btnCamMode.classList.add('active');
    } else {
      el.btnCamMode.textContent = '👁️ Toàn cảnh';
      el.btnCamMode.classList.remove('active');
    }
  }

  function renderCoupEmoteBar() {
    if (!el.emoteBar || !window.Room3DCatalog) return;
    el.emoteBar.innerHTML = '';
    for (const em of window.Room3DCatalog.listEmotes()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'c3d-emote-btn';
      btn.title = em.label;
      btn.setAttribute('aria-label', em.label);
      btn.textContent = em.icon;
      btn.addEventListener('click', async () => {
        emoteBarOpen = false;
        el.emoteBar.classList.add('hidden');
        if (ctx && typeof ctx.emitAck === 'function') {
          await ctx.emitAck('lobby:emote', { emoteId: em.id });
        }
      });
      el.emoteBar.appendChild(btn);
    }
  }

  function sync3DViewClasses(state) {
    if (!el.viewGame) return;
    const use3d = is3DActive();
    el.viewGame.classList.toggle('coup-3d-active', use3d);

    const phase = state.phase;
    const isMyTurn = phase === 'WAITING_ACTION' && state.currentTurnPlayerId === state.myPlayerId;
    const isTargeting = Boolean(isMyTurn && pendingTargetAction);
    const isReaction = phase === 'REACTION_CHALLENGE' || phase === 'REACTION_BLOCK';
    const isModal =
      phase === 'FIRST_PLAYER_PICK' ||
      phase === 'FIRST_PLAYER_RESULT' ||
      phase === 'RESOLVE_LOSE_CARD' ||
      phase === 'RESOLVE_EXCHANGE' ||
      phase === 'RESOLVE_EXAMINE_PICK' ||
      phase === 'RESOLVE_EXAMINE_DECIDE' ||
      phase === 'GAME_OVER';
    const isIdle = !isMyTurn && !isReaction && !isModal;

    el.viewGame.classList.toggle('coup-phase-my-turn', isMyTurn && !isTargeting);
    el.viewGame.classList.toggle('coup-phase-targeting', isTargeting);
    el.viewGame.classList.toggle('coup-phase-reaction', isReaction);
    el.viewGame.classList.toggle('coup-phase-modal', isModal);
    el.viewGame.classList.toggle('coup-phase-idle', isIdle);
    el.viewGame.classList.toggle('coup-tray-collapsed', actionTrayCollapsed);
    el.viewGame.classList.toggle('coup-god-mode', Boolean(state.isGodMode));

    if (el.coup3dGodBanner) {
      el.coup3dGodBanner.classList.toggle('hidden', !(use3d && state.isGodMode));
    }
  }

  function ensureCoup3DActivated(state) {
    if (!is3DActive() || c3dActivated || c3dActivating) return;
    c3dActivating = true;
    Promise.resolve(window.Coup3D.activate())
      .then((ok) => {
        c3dActivating = false;
        if (ok) {
          c3dActivated = true;
          const cur = ctx ? ctx.getState() : state;
          if (cur && cur.phase !== 'LOBBY' && is3DActive()) {
            const fxEnabled = fxController ? fxController.isEnabled() : true;
            const audioEnabled = window.CoupAudio ? !window.CoupAudio.isMuted() : true;
            window.Coup3D.syncState(cur, { pendingTargetAction, fxEnabled, audioEnabled });
            window.Coup3D.enqueueFx(cur.fxEvents, { replayAll: justStartedFromLobby, enabled: fxEnabled, audioEnabled });
            justStartedFromLobby = false;
          }
        }
      })
      .catch(() => {
        c3dActivating = false;
      });
  }

  function updateFxButtonLabel() {
    if (!el.btnToggleFx || !fxController) return;
    el.btnToggleFx.textContent = fxController.isEnabled() ? '✨ Hiệu ứng: Bật' : '✨ Hiệu ứng: Tắt';
  }

  function updateLogBadge() {
    if (!el.coupLogBadge) return;
    el.coupLogBadge.textContent = unreadLogs > 99 ? '99+' : String(unreadLogs);
    el.coupLogBadge.classList.toggle('hidden', unreadLogs <= 0 || logsOpen);
  }

  function submitTargetChoice(targetId) {
    if (!pendingTargetAction) return;
    const actionId = pendingTargetAction.actionId;
    pendingTargetAction = null;
    ctx.emitAck('game:action', { actionId, targetId });
  }

  function init(hostCtx) {
    ctx = hostCtx;
    viewMode = loadViewModePreference();

    if (window.CoupFX && el.arena && el.fxLayer) {
      fxController = window.CoupFX.createFxController({
        arenaEl: el.arena,
        layerEl: el.fxLayer,
        getPlayerName,
        roleLabel,
      });
      fxController.setEnabled(loadFxPreference());
      updateFxButtonLabel();
    }

    if (window.Coup3D && el.coup3dCanvasWrap) {
      window.Coup3D.init({
        canvasWrap: el.coup3dCanvasWrap,
        overlayEl: el.coup3dSeatOverlay,
        toastLayerEl: el.coup3dToastLayer,
        focusBarEl: el.coup3dFocusBar,
        focusNameEl: el.coup3dFocusName,
        onTargetSelect: (pid) => submitTargetChoice(pid),
        onCameraModeChange: updateCameraButtonLabel,
        onFallback: () => {
          webglFailed = true;
          viewMode = '2d';
          c3dActivated = false;
          update3DButtonLabels();
          const st = ctx ? ctx.getState() : null;
          if (st && st.phase !== 'LOBBY') {
            renderGame(st);
          }
          if (ctx && typeof ctx.showToast === 'function') {
            ctx.showToast('Thiết bị không hỗ trợ WebGL — đã chuyển sang Coup 2D.', false);
          }
        },
      });
    }

    renderCoupEmoteBar();
    update3DButtonLabels();

    if (el.viewGame && window.CoupAudio) {
      el.viewGame.addEventListener(
        'pointerdown',
        () => {
          window.CoupAudio.unlock();
        },
        { once: true, passive: true },
      );
    }

    if (el.btnToggle3d) {
      el.btnToggle3d.addEventListener('click', () => {
        if (webglFailed) {
          if (ctx && typeof ctx.showToast === 'function') {
            ctx.showToast('Thiết bị này không hỗ trợ 3D WebGL.', true);
          }
          return;
        }
        viewMode = viewMode === '3d' ? '2d' : '3d';
        saveViewModePreference(viewMode);
        if (viewMode === '2d' && window.Coup3D) {
          window.Coup3D.deactivate();
          c3dActivated = false;
        }
        update3DButtonLabels();
        const st = ctx ? ctx.getState() : null;
        if (st && st.phase !== 'LOBBY') {
          renderGame(st);
        }
      });
    }

    if (el.btnCamMode) {
      el.btnCamMode.addEventListener('click', () => {
        if (window.Coup3D) window.Coup3D.toggleCameraMode();
      });
    }
    if (el.btnZoomIn) {
      el.btnZoomIn.addEventListener('click', () => {
        if (window.Coup3D) window.Coup3D.adjustZoom(1);
      });
    }
    if (el.btnZoomOut) {
      el.btnZoomOut.addEventListener('click', () => {
        if (window.Coup3D) window.Coup3D.adjustZoom(-1);
      });
    }
    if (el.btnCoup3dClearFocus) {
      el.btnCoup3dClearFocus.addEventListener('click', () => {
        if (window.Coup3D) window.Coup3D.clearFocus();
      });
    }
    if (el.btnToggleAudio && window.CoupAudio) {
      el.btnToggleAudio.addEventListener('click', () => {
        window.CoupAudio.toggleMute();
        update3DButtonLabels();
      });
    }
    if (el.btnToggleTray) {
      el.btnToggleTray.addEventListener('click', () => {
        actionTrayCollapsed = !actionTrayCollapsed;
        update3DButtonLabels();
        const st = ctx ? ctx.getState() : null;
        if (st && st.phase !== 'LOBBY') {
          sync3DViewClasses(st);
        }
      });
    }
    if (el.btnEmote && el.emoteBar) {
      el.btnEmote.addEventListener('click', () => {
        emoteBarOpen = !emoteBarOpen;
        el.emoteBar.classList.toggle('hidden', !emoteBarOpen);
      });
    }

    el.cfgCopiesGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-copies]');
      const st = ctx.getState();
      if (!btn || !st || st.hostId !== st.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { copiesPerRole: Number(btn.dataset.copies) });
    });

    el.btnUseRecommended.addEventListener('click', () => {
      const st = ctx.getState();
      if (!st || st.hostId !== st.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { useRecommended: true });
    });

    el.cfgRolemodeGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-rolemode]');
      const st = ctx.getState();
      if (!btn || !st || st.hostId !== st.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { roleMode: Number(btn.dataset.rolemode) });
    });

    el.cfgReformationGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-reformation]');
      const st = ctx.getState();
      if (!btn || !st || st.hostId !== st.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { reformation: btn.dataset.reformation === 'true' });
    });

    if (el.btnToggleFx && fxController) {
      el.btnToggleFx.addEventListener('click', () => {
        const next = !fxController.isEnabled();
        fxController.setEnabled(next);
        saveFxPreference(next);
        updateFxButtonLabel();
      });
    }

    if (el.btnToggleLogs && el.coupLogDrawer) {
      el.btnToggleLogs.addEventListener('click', () => {
        logsOpen = !logsOpen;
        el.coupLogDrawer.classList.toggle('hidden', !logsOpen);
        if (logsOpen) {
          unreadLogs = 0;
          updateLogBadge();
        }
      });
    }

    if (el.btnCloseLogs && el.coupLogDrawer) {
      el.btnCloseLogs.addEventListener('click', () => {
        logsOpen = false;
        el.coupLogDrawer.classList.add('hidden');
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (pendingTargetAction) {
        pendingTargetAction = null;
        const st = ctx.getState();
        if (st && st.phase !== 'LOBBY') {
          renderSeats(st);
          renderCenterStage(st);
        }
      } else if (logsOpen && el.coupLogDrawer) {
        logsOpen = false;
        el.coupLogDrawer.classList.add('hidden');
      }
    });
  }

  function renderLobby(state, isHost) {
    const cfg = state.config || (state.lobbyConfigs && state.lobbyConfigs.coup);
    if (!cfg) return;

    el.cfgDeckSummary.textContent = `${cfg.totalDeckSize} lá (${cfg.copiesPerRole} lá/nhân vật)`;
    el.recTag3.classList.toggle('visible', cfg.recommendedCopies === 3);
    el.recTag4.classList.toggle('visible', cfg.recommendedCopies === 4);
    el.btnUseRecommended.classList.toggle('hidden', !isHost || !cfg.manualCopies);

    el.cfgCopiesNote.textContent = cfg.manualCopies
      ? `Đang chỉnh tay (${cfg.copiesPerRole} lá/nhân vật). Đề xuất hiện tại cho ${state.players.length} người là ${cfg.recommendedCopies} lá/nhân vật.`
      : `Tự động theo số người (${state.players.length} người → Đề xuất ${cfg.recommendedCopies} lá/nhân vật).`;

    el.cfgCopiesGroup.querySelectorAll('button').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.copies) === cfg.copiesPerRole);
      btn.disabled = !isHost;
    });

    el.cfgRolemodeGroup.querySelectorAll('button').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.rolemode) === cfg.roleMode);
      btn.disabled = !isHost;
    });

    el.cfgReformationGroup.querySelectorAll('button').forEach((btn) => {
      btn.classList.toggle('active', (btn.dataset.reformation === 'true') === cfg.reformation);
      btn.disabled = !isHost;
    });
  }

  function getStartStatus(state, isHost) {
    const count = state.players.length;
    if (!isHost) {
      return { canStart: false, label: 'Chờ chủ phòng bắt đầu game...' };
    }
    if (count < 2) {
      return { canStart: false, label: `Bắt đầu Coup (Cần đủ 2 người — hiện ${count}/2)` };
    }
    if (count > 8) {
      return {
        canStart: false,
        label: `Coup tối đa 8 người (hiện ${count} người — hãy chọn game khác)`,
      };
    }
    return { canStart: true, label: `Bắt đầu Coup (${count} người)` };
  }

  function getSeatStatusMeta(state, player) {
    const p = state.pending;
    if (!player.alive) {
      return { label: '💀 Bị loại', cls: 'dead' };
    }
    if (p && p.targetId === player.id && (state.phase === 'REACTION_CHALLENGE' || state.phase === 'REACTION_BLOCK')) {
      return { label: '🎯 Mục tiêu', cls: 'target' };
    }
    if (
      p &&
      Array.isArray(p.passedIds) &&
      p.passedIds.includes(player.id) &&
      (state.phase === 'REACTION_CHALLENGE' || state.phase === 'REACTION_BLOCK')
    ) {
      return { label: '✓ Cho qua', cls: 'passed' };
    }
    if (player.id === state.currentTurnPlayerId && state.phase === 'WAITING_ACTION') {
      return { label: '🟢 Đang lượt', cls: 'turn' };
    }
    return { label: 'Sống', cls: '' };
  }

  function renderSeats(state) {
    const opponents = getOrderedOpponents(state.players, state.myPlayerId);
    const positions = computeSeatPositions(opponents.length);
    const pending = state.pending;
    const validTargets = pendingTargetAction ? new Set(pendingTargetAction.validTargetIds) : null;

    el.seatsLayer.innerHTML = '';
    opponents.forEach((p, idx) => {
      const pos = positions[idx] || { xPct: 50, yPct: 12 };
      const isTurn = p.id === state.currentTurnPlayerId && state.phase !== 'GAME_OVER';
      const isActor = pending && pending.actorId === p.id;
      const isTarget = pending && pending.targetId === p.id;
      const isBlocker = pending && pending.blockerId === p.id;
      const isTargetable = Boolean(validTargets && validTargets.has(p.id));
      const status = getSeatStatusMeta(state, p);

      const seat = document.createElement('div');
      seat.className = [
        'coup-seat',
        isTurn ? 'active-turn' : '',
        isActor ? 'is-actor' : '',
        isTarget ? 'is-target' : '',
        isBlocker ? 'is-blocker' : '',
        isTargetable ? 'is-targetable' : '',
        p.alive ? '' : 'dead',
      ]
        .filter(Boolean)
        .join(' ');

      seat.dataset.fxAnchor = p.id;
      seat.style.setProperty('--seat-x', `${pos.xPct}%`);
      seat.style.setProperty('--seat-y', `${pos.yPct}%`);

      const cardsHtml = p.cards
        .map((c) => {
          if (c.revealed && c.role) {
            const r = ROLES[c.role];
            return `
              <div class="mini-card revealed" style="--role-color:${r ? r.color : '#64748b'}" title="${escapeHtml(roleLabel(c.role))} (Đã lật)">
                <img class="mini-card-art" src="${roleImgSrc(c.role)}" alt="${escapeHtml(roleLabel(c.role))}" />
                <span class="mini-card-label">${escapeHtml(roleLabel(c.role))}</span>
              </div>
            `;
          }
          if (state.isGodMode && c.role) {
            const r = ROLES[c.role];
            return `
              <div class="mini-card facedown god-xray" style="--role-color:${r ? r.color : '#eab308'}" title="👁️ ${escapeHtml(roleLabel(c.role))} (Thượng Đế)">
                <img class="mini-card-art" src="${roleImgSrc(c.role)}" alt="${escapeHtml(roleLabel(c.role))}" />
                <span class="mini-card-label">👁️ ${escapeHtml(roleLabel(c.role))}</span>
              </div>
            `;
          }
          return `
            <div class="mini-card facedown" title="Lá bài úp">
              <img class="mini-card-art" src="${CARD_BACK_SRC}" alt="Lá úp" />
            </div>
          `;
        })
        .join('');

      seat.innerHTML = `
        <div class="coup-seat-top">
          <div class="coup-seat-name-wrap">
            <span class="coup-conn-dot${p.connected ? '' : ' offline'}" title="${p.connected ? 'Đang kết nối' : 'Mất kết nối'}"></span>
            <span class="coup-seat-name">${escapeHtml(p.name)}</span>
          </div>
          ${formatFactionBadge(p.faction)}
        </div>
        <div class="coup-seat-meta">
          <span class="coup-seat-coins">🪙 ${p.coins} xu</span>
          <span class="coup-seat-status ${status.cls}">${status.label}</span>
        </div>
        <div class="mini-cards">${cardsHtml}</div>
        ${isTargetable ? '<div class="coup-seat-target-cta">🎯 Bấm để chọn</div>' : ''}
      `;

      if (isTargetable) {
        seat.addEventListener('click', () => submitTargetChoice(p.id));
      }

      el.seatsLayer.appendChild(seat);
    });
  }

  function renderStageHeader(title, desc) {
    const head = document.createElement('div');
    head.className = 'coup-stage-head';
    head.innerHTML = `<div class="coup-stage-title">${escapeHtml(title)}</div>`;
    el.centerStage.appendChild(head);

    if (desc) {
      const descEl = document.createElement('div');
      descEl.className = 'coup-stage-desc';
      descEl.innerHTML = desc;
      el.centerStage.appendChild(descEl);
    }
  }

  function renderTurnActionsInCenter(state) {
    const currentActor = getPlayerById(state, state.currentTurnPlayerId);
    const isMyTurn = state.currentTurnPlayerId === state.myPlayerId;

    if (!isMyTurn) {
      renderStageHeader(
        `⏳ Lượt của ${currentActor ? currentActor.name : '...'}`,
        'Đang chờ đối thủ chọn hành động. Hãy quan sát bàn và sẵn sàng phản ứng!',
      );
      return;
    }

    if (pendingTargetAction) {
      const meta = ACTION_META[pendingTargetAction.actionId] || { title: pendingTargetAction.actionId };
      const box = document.createElement('div');
      box.className = 'coup-target-box';
      box.innerHTML = `
        <div class="coup-stage-title">🎯 Chọn mục tiêu: ${escapeHtml(meta.title)}</div>
        <div class="coup-stage-desc">Bấm trực tiếp vào <strong>ghế đang phát sáng</strong> trên bàn hoặc chọn nhanh bên dưới:</div>
      `;

      const quickList = document.createElement('div');
      quickList.className = 'coup-target-quick-list';
      pendingTargetAction.validTargetIds.forEach((tid) => {
        const target = getPlayerById(state, tid);
        if (!target) return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-sm btn-warning';
        btn.textContent = `${target.name} (🪙 ${target.coins})`;
        btn.addEventListener('click', () => submitTargetChoice(tid));
        quickList.appendChild(btn);
      });
      box.appendChild(quickList);

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-xs btn-ghost';
      cancelBtn.textContent = '← Quay lại chọn hành động';
      cancelBtn.addEventListener('click', () => {
        pendingTargetAction = null;
        renderSeats(state);
        renderCenterStage(state);
      });
      box.appendChild(cancelBtn);

      el.centerStage.appendChild(box);
      return;
    }

    renderStageHeader('🟢 TỚI LƯỢT CỦA BẠN', 'Chọn 1 hành động bên dưới:');

    const actionMap = new Map((state.availableActions || []).map((a) => [a.actionId, a]));
    const groupsWrap = document.createElement('div');
    groupsWrap.className = 'coup-action-groups';

    ACTION_GROUPS.forEach((group) => {
      const items = group.ids.map((id) => actionMap.get(id)).filter(Boolean);
      if (items.length === 0) return;

      const groupDiv = document.createElement('div');
      groupDiv.innerHTML = `<div class="coup-action-group-label">${escapeHtml(group.label)}</div>`;

      const grid = document.createElement('div');
      grid.className = 'coup-actions-grid';

      items.forEach((item) => {
        const meta = ACTION_META[item.actionId] || { title: item.actionId, sub: '' };
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'action-btn';
        btn.disabled = !item.enabled;
        btn.title = item.reason || '';
        btn.innerHTML = `
          <span class="action-btn-title">${escapeHtml(meta.title)}</span>
          <span class="action-btn-sub">${escapeHtml(item.enabled ? meta.sub : item.reason || meta.sub)}</span>
        `;
        btn.addEventListener('click', () => {
          if (item.validTargetIds && item.validTargetIds.length > 0) {
            pendingTargetAction = { actionId: item.actionId, validTargetIds: item.validTargetIds };
            renderSeats(state);
            renderCenterStage(state);
          } else {
            ctx.emitAck('game:action', { actionId: item.actionId, targetId: null });
          }
        });
        grid.appendChild(btn);
      });

      groupDiv.appendChild(grid);
      groupsWrap.appendChild(groupDiv);
    });

    el.centerStage.appendChild(groupsWrap);
  }

  function renderCenterStage(state) {
    const phase = state.phase;
    const p = state.pending;
    const isMyTurn = phase === 'WAITING_ACTION' && state.currentTurnPlayerId === state.myPlayerId;
    const isReaction =
      phase === 'FIRST_PLAYER_PICK' ||
      phase === 'FIRST_PLAYER_RESULT' ||
      phase === 'REACTION_CHALLENGE' ||
      phase === 'REACTION_BLOCK' ||
      phase === 'RESOLVE_LOSE_CARD' ||
      phase === 'RESOLVE_EXCHANGE' ||
      phase === 'RESOLVE_EXAMINE_PICK' ||
      phase === 'RESOLVE_EXAMINE_DECIDE';

    el.centerHub.className = [
      'coup-center-hub',
      isReaction ? 'phase-reaction' : '',
      isMyTurn ? 'phase-my-turn' : '',
      phase === 'GAME_OVER' ? 'phase-gameover' : '',
    ]
      .filter(Boolean)
      .join(' ');

    el.centerStage.innerHTML = '';

    if (
      (phase === 'FIRST_PLAYER_PICK' || phase === 'FIRST_PLAYER_RESULT') &&
      state.firstPlayerChallenge &&
      window.FirstPlayerUI
    ) {
      const titleEl = document.createElement('div');
      titleEl.className = 'coup-stage-title';
      const descEl = document.createElement('div');
      descEl.className = 'coup-stage-desc';
      const controlsEl = document.createElement('div');
      controlsEl.className = 'coup-stage-controls';

      el.centerStage.appendChild(titleEl);
      el.centerStage.appendChild(descEl);
      el.centerStage.appendChild(controlsEl);

      window.FirstPlayerUI.renderChallengeControls({
        titleEl,
        descEl,
        controlsEl,
        challenge: state.firstPlayerChallenge,
        players: state.players,
        myPlayerId: state.myPlayerId,
        isHost: state.hostId === state.myPlayerId,
        roleLabel: 'người đi đầu tiên',
        onPick: (number) => ctx.emitAck('game:firstPlayerPick', { number }),
        onSkipResult: () => ctx.emitAck('game:firstPlayerSkipResult', {}),
      });
      return;
    }

    if (phase === 'GAME_OVER') {
      const winner = getPlayerById(state, state.winnerId);
      const isHost = state.hostId === state.myPlayerId;
      renderStageHeader(
        `🏆 ${winner ? winner.name : 'Người chơi'} giành chiến thắng!`,
        'Ván đấu đã kết thúc.',
      );
      const controls = document.createElement('div');
      controls.className = 'coup-stage-controls';
      if (isHost) {
        const restartBtn = document.createElement('button');
        restartBtn.type = 'button';
        restartBtn.className = 'btn btn-primary';
        restartBtn.textContent = 'Chơi ván mới (Về Sảnh)';
        restartBtn.addEventListener('click', () => ctx.emitAck('game:restart', {}));
        controls.appendChild(restartBtn);
      } else {
        controls.innerHTML = '<span class="hint">Đang chờ chủ phòng mở ván mới...</span>';
      }
      el.centerStage.appendChild(controls);
      return;
    }

    if (phase === 'WAITING_ACTION') {
      renderTurnActionsInCenter(state);
      return;
    }

    if (!p) return;

    const actor = getPlayerById(state, p.actorId);
    const target = p.targetId ? getPlayerById(state, p.targetId) : null;
    const blocker = p.blockerId ? getPlayerById(state, p.blockerId) : null;

    if (phase === 'REACTION_CHALLENGE') {
      const isEligible = p.eligibleIds.includes(state.myPlayerId);
      const hasPassed = p.passedIds.includes(state.myPlayerId);
      let title = '⚔️ Cơ hội Thách thức!';
      let desc = '';

      if (p.type === 'ACTION') {
        desc = `<strong>${escapeHtml(actor ? actor.name : '')}</strong> tuyên bố <strong>${escapeHtml(p.actionName || '')}</strong>${target ? ` nhắm vào <strong>${escapeHtml(target.name)}</strong>` : ''} (khai: <em>${escapeHtml(roleLabel(p.claimedRole))}</em>).`;
        if (p.targetId === state.myPlayerId && isEligible && !hasPassed) {
          if (p.actionId === 'ASSASSINATE') {
            desc += '<br><span class="hint">Muốn chặn bằng Bá tước hãy bấm Cho qua; nếu Thách thức thua sẽ mất ngay 2 lá.</span>';
          } else if (p.actionId === 'STEAL') {
            desc += '<br><span class="hint">Muốn chặn Cướp hãy bấm Cho qua; nếu Thách thức thua sẽ không được chặn.</span>';
          }
        }
      } else {
        title = '⚔️ Thách thức pha Chặn!';
        desc = `<strong>${escapeHtml(blocker ? blocker.name : '')}</strong> tuyên bố dùng <strong>${escapeHtml(roleLabel(p.blockRole))}</strong> để CHẶN ${escapeHtml(p.actionName || '')}.`;
      }

      renderStageHeader(title, desc);
      const controls = document.createElement('div');
      controls.className = 'coup-stage-controls';

      if (!isEligible) {
        controls.innerHTML = `<span class="hint">Đang chờ mọi người phản ứng (${p.passedIds.length}/${p.eligibleIds.length} đã cho qua)...</span>`;
      } else if (hasPassed) {
        controls.innerHTML = `<span class="hint">Bạn đã Cho qua (${p.passedIds.length}/${p.eligibleIds.length}). Đang chờ người khác...</span>`;
      } else {
        const chalBtn = document.createElement('button');
        chalBtn.type = 'button';
        chalBtn.className = 'btn btn-danger';
        chalBtn.textContent = '⚔️ Nghi ngờ (Thách thức)';
        chalBtn.addEventListener('click', () => ctx.emitAck('game:challenge', {}));

        const passBtn = document.createElement('button');
        passBtn.type = 'button';
        passBtn.className = 'btn btn-secondary';
        passBtn.textContent = `Cho qua (${p.passedIds.length}/${p.eligibleIds.length})`;
        passBtn.addEventListener('click', () => ctx.emitAck('game:pass', {}));

        controls.appendChild(chalBtn);
        controls.appendChild(passBtn);
      }
      el.centerStage.appendChild(controls);
      return;
    }

    if (phase === 'REACTION_BLOCK') {
      const isEligible = p.eligibleIds.includes(state.myPlayerId);
      const hasPassed = p.passedIds.includes(state.myPlayerId);
      renderStageHeader(
        '🛡️ Cơ hội Chặn hành động!',
        `<strong>${escapeHtml(actor ? actor.name : '')}</strong> thực hiện <strong>${escapeHtml(p.actionName || '')}</strong>${target ? ` nhắm vào <strong>${escapeHtml(target.name)}</strong>` : ''}.`,
      );
      const controls = document.createElement('div');
      controls.className = 'coup-stage-controls';

      if (!isEligible) {
        controls.innerHTML = '<span class="hint">Đang chờ người đủ điều kiện Chặn...</span>';
      } else if (hasPassed) {
        controls.innerHTML = '<span class="hint">Bạn đã Cho qua.</span>';
      } else {
        const roles = p.validBlockRolesForMe || [];
        roles.forEach((rId) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn btn-warning';
          btn.textContent = `🛡️ Chặn bằng ${roleLabel(rId)}`;
          btn.addEventListener('click', () => ctx.emitAck('game:block', { blockRole: rId }));
          controls.appendChild(btn);
        });

        const passBtn = document.createElement('button');
        passBtn.type = 'button';
        passBtn.className = 'btn btn-secondary';
        passBtn.textContent = 'Cho qua';
        passBtn.addEventListener('click', () => ctx.emitAck('game:pass', {}));
        controls.appendChild(passBtn);
      }
      el.centerStage.appendChild(controls);
      return;
    }

    if (phase === 'RESOLVE_LOSE_CARD' && p.loseCard) {
      const victim = getPlayerById(state, p.loseCard.playerId);
      renderStageHeader(
        '💀 Chọn lá bài phải lật',
        `<strong>${escapeHtml(victim ? victim.name : '')}</strong> phải mất 1 lá (${escapeHtml(p.loseCard.reason || '')}).`,
      );
      const controls = document.createElement('div');
      controls.className = 'coup-stage-controls';

      if (p.loseCard.playerId === state.myPlayerId) {
        const me = getPlayerById(state, state.myPlayerId);
        const grid = document.createElement('div');
        grid.className = 'picker-grid';
        me.cards.forEach((c, idx) => {
          if (c.revealed) return;
          grid.appendChild(
            createCardPickButton({
              roleId: c.role,
              subtitle: 'Lật bỏ',
              danger: true,
              onClick: () => ctx.emitAck('game:loseCard', { cardIndex: idx }),
            }),
          );
        });
        controls.appendChild(grid);
      } else {
        controls.innerHTML = `<span class="hint">Đang chờ ${escapeHtml(victim ? victim.name : 'người chơi')} chọn lá bài mất...</span>`;
      }
      el.centerStage.appendChild(controls);
      return;
    }

    if (phase === 'RESOLVE_EXCHANGE' && p.exchange) {
      const owner = getPlayerById(state, p.exchange.playerId);
      renderStageHeader(
        '🃏 Đổi bài với chồng bài',
        `<strong>${escapeHtml(owner ? owner.name : '')}</strong> đang chọn ${p.exchange.keepCount} lá để giữ lại.`,
      );
      const controls = document.createElement('div');
      controls.className = 'coup-stage-controls';

      if (p.exchange.playerId === state.myPlayerId && Array.isArray(p.exchange.pool)) {
        const pool = p.exchange.pool;
        const keepCount = p.exchange.keepCount;

        const grid = document.createElement('div');
        grid.className = 'picker-grid';
        pool.forEach((rId, idx) => {
          const isSelected = selectedExchangeIndices.includes(idx);
          grid.appendChild(
            createCardPickButton({
              roleId: rId,
              subtitle: isSelected ? '✓ Giữ lại' : `Lá #${idx + 1}`,
              selected: isSelected,
              onClick: () => {
                if (selectedExchangeIndices.includes(idx)) {
                  selectedExchangeIndices = selectedExchangeIndices.filter((i) => i !== idx);
                } else if (selectedExchangeIndices.length < keepCount) {
                  selectedExchangeIndices.push(idx);
                } else {
                  selectedExchangeIndices = [...selectedExchangeIndices.slice(1), idx];
                }
                renderCenterStage(state);
              },
            }),
          );
        });
        controls.appendChild(grid);

        const confirmBtn = document.createElement('button');
        confirmBtn.type = 'button';
        confirmBtn.className = 'btn btn-success';
        confirmBtn.disabled = selectedExchangeIndices.length !== keepCount;
        confirmBtn.textContent = `Xác nhận giữ ${selectedExchangeIndices.length}/${keepCount} lá`;
        confirmBtn.addEventListener('click', () => {
          ctx.emitAck('game:exchange', { keptIndices: selectedExchangeIndices });
        });
        controls.appendChild(confirmBtn);
      } else if (state.isGodMode && Array.isArray(p.exchange.pool)) {
        const peek = document.createElement('div');
        peek.className = 'coup-god-peek-box';
        peek.innerHTML = `
          <div>👁️ <strong>Thượng Đế soi bài đổi của ${escapeHtml(owner ? owner.name : '')}:</strong></div>
          <div class="coup-god-peek-cards">
            ${p.exchange.pool
              .map(
                (rId) => `
                  <span class="coup-god-peek-item" style="--role-color:${ROLES[rId] ? ROLES[rId].color : '#eab308'}">
                    <img src="${roleImgSrc(rId)}" alt="" />
                    <span>${escapeHtml(roleLabel(rId))}</span>
                  </span>
                `,
              )
              .join('')}
          </div>
        `;
        controls.appendChild(peek);
      } else {
        controls.innerHTML = `<span class="hint">Đang chờ ${escapeHtml(owner ? owner.name : '')} chọn bài...</span>`;
      }
      el.centerStage.appendChild(controls);
      return;
    }

    if (phase === 'RESOLVE_EXAMINE_PICK' && p.examine) {
      const exActor = getPlayerById(state, p.examine.actorId);
      const exTarget = getPlayerById(state, p.examine.targetId);
      renderStageHeader(
        '🔍 Thanh tra kiểm tra bài',
        `<strong>${escapeHtml(exTarget ? exTarget.name : '')}</strong> chọn 1 lá bài úp đưa cho <strong>${escapeHtml(exActor ? exActor.name : '')}</strong> xem.`,
      );
      const controls = document.createElement('div');
      controls.className = 'coup-stage-controls';

      if (p.examine.targetId === state.myPlayerId) {
        const me = getPlayerById(state, state.myPlayerId);
        const grid = document.createElement('div');
        grid.className = 'picker-grid';
        me.cards.forEach((c, idx) => {
          if (c.revealed) return;
          grid.appendChild(
            createCardPickButton({
              roleId: c.role,
              subtitle: `Đưa lá ${idx + 1}`,
              onClick: () => ctx.emitAck('game:examinePick', { cardIndex: idx }),
            }),
          );
        });
        controls.appendChild(grid);
      } else {
        controls.innerHTML = `<span class="hint">Đang chờ ${escapeHtml(exTarget ? exTarget.name : '')} chọn lá bài đưa ra...</span>`;
      }
      el.centerStage.appendChild(controls);
      return;
    }

    if (phase === 'RESOLVE_EXAMINE_DECIDE' && p.examine) {
      const exActor = getPlayerById(state, p.examine.actorId);
      const exTarget = getPlayerById(state, p.examine.targetId);
      const controls = document.createElement('div');
      controls.className = 'coup-stage-controls';

      if (p.examine.actorId === state.myPlayerId) {
        const seenRole = p.examine.examinedRole;
        const roleMeta = ROLES[seenRole];
        const roleColor = roleMeta ? roleMeta.color : '#fff';
        let descHtml = `Lá bài của <strong>${escapeHtml(exTarget ? exTarget.name : '')}</strong> là: <strong style="color:${roleColor}">${escapeHtml(roleLabel(seenRole))}</strong>`;

        const me = getPlayerById(state, state.myPlayerId);
        const myDownIndices = me.cards
          .map((c, i) => (!c.revealed ? i : -1))
          .filter((i) => i !== -1);

        if (!pendingSwapMode) {
          renderStageHeader('👁️ Thanh tra ra quyết định', descHtml);

          const preview = document.createElement('div');
          preview.className = 'coup-examined-preview';
          preview.style.setProperty('--role-color', roleColor);
          preview.innerHTML = `
            <img class="coup-examined-preview-art" src="${roleImgSrc(seenRole)}" alt="${escapeHtml(roleLabel(seenRole))}" />
            <div class="coup-examined-preview-info">
              <div class="coup-examined-preview-name" style="color:${roleColor}">${escapeHtml(roleLabel(seenRole))}</div>
              <div class="coup-examined-preview-desc">${escapeHtml(roleMeta ? roleMeta.shortDesc : '')}</div>
            </div>
          `;
          el.centerStage.appendChild(preview);

          const btnKeep = document.createElement('button');
          btnKeep.type = 'button';
          btnKeep.className = 'btn btn-secondary';
          btnKeep.textContent = '(a) Cho giữ nguyên';
          btnKeep.addEventListener('click', () => ctx.emitAck('game:examineDecide', { decision: 'KEEP' }));

          const btnForce = document.createElement('button');
          btnForce.type = 'button';
          btnForce.className = 'btn btn-warning';
          btnForce.textContent = '(b) Ép bỏ & rút lá mới';
          btnForce.addEventListener('click', () =>
            ctx.emitAck('game:examineDecide', { decision: 'FORCE_EXCHANGE' }),
          );

          const btnSwap = document.createElement('button');
          btnSwap.type = 'button';
          btnSwap.className = 'btn btn-primary';
          btnSwap.textContent = '(c) Tráo với bài trên tay bạn';
          btnSwap.addEventListener('click', () => {
            if (myDownIndices.length <= 1) {
              ctx.emitAck('game:examineDecide', {
                decision: 'SWAP_HAND',
                actorCardIndex: myDownIndices[0] ?? 0,
              });
            } else {
              pendingSwapMode = true;
              renderCenterStage(state);
            }
          });

          controls.appendChild(btnKeep);
          controls.appendChild(btnForce);
          controls.appendChild(btnSwap);
        } else {
          descHtml += ' — Chọn 1 lá úp trên tay bạn để đổi sang cho đối thủ:';
          renderStageHeader('👁️ Chọn lá bài để tráo', descHtml);

          const grid = document.createElement('div');
          grid.className = 'picker-grid';
          myDownIndices.forEach((idx) => {
            grid.appendChild(
              createCardPickButton({
                roleId: me.cards[idx].role,
                subtitle: `Đưa lá ${idx + 1}`,
                onClick: () => {
                  pendingSwapMode = false;
                  ctx.emitAck('game:examineDecide', { decision: 'SWAP_HAND', actorCardIndex: idx });
                },
              }),
            );
          });
          controls.appendChild(grid);

          const cancelBtn = document.createElement('button');
          cancelBtn.type = 'button';
          cancelBtn.className = 'btn btn-ghost';
          cancelBtn.textContent = 'Quay lại';
          cancelBtn.addEventListener('click', () => {
            pendingSwapMode = false;
            renderCenterStage(state);
          });
          controls.appendChild(cancelBtn);
        }
      } else if (state.isGodMode && p.examine.examinedRole) {
        const seenRole = p.examine.examinedRole;
        const roleMeta = ROLES[seenRole];
        renderStageHeader(
          '👁️ Thanh tra ra quyết định',
          `<strong>${escapeHtml(exActor ? exActor.name : '')}</strong> đang xem bài của <strong>${escapeHtml(exTarget ? exTarget.name : '')}</strong>...`,
        );
        const peek = document.createElement('div');
        peek.className = 'coup-god-peek-box';
        peek.innerHTML = `
          <div>👁️ <strong>Thượng Đế soi lá bị kiểm tra:</strong></div>
          <div class="coup-god-peek-cards">
            <span class="coup-god-peek-item" style="--role-color:${roleMeta ? roleMeta.color : '#eab308'}">
              <img src="${roleImgSrc(seenRole)}" alt="" />
              <span>${escapeHtml(roleLabel(seenRole))}</span>
            </span>
          </div>
        `;
        controls.appendChild(peek);
      } else {
        renderStageHeader(
          '👁️ Thanh tra ra quyết định',
          `<strong>${escapeHtml(exActor ? exActor.name : '')}</strong> đang xem bài của <strong>${escapeHtml(exTarget ? exTarget.name : '')}</strong> và chọn phương án...`,
        );
        controls.innerHTML = '<span class="hint">Thông tin lá bài được giữ bí mật.</span>';
      }
      el.centerStage.appendChild(controls);
    }
  }

  function renderSelfSeat(state) {
    const me = getPlayerById(state, state.myPlayerId);
    const isMyTurn = state.phase === 'WAITING_ACTION' && state.currentTurnPlayerId === state.myPlayerId;
    const isTarget = state.pending && state.pending.targetId === state.myPlayerId;

    el.selfSeat.dataset.fxAnchor = state.myPlayerId || 'self';
    el.selfSeat.className = [
      'coup-self-seat',
      isMyTurn ? 'active-turn' : '',
      isTarget ? 'is-target' : '',
      me && !me.alive ? 'dead' : '',
    ]
      .filter(Boolean)
      .join(' ');

    if (state.config.reformation) {
      const aliveFactions = new Set(
        state.players.filter((p) => p.alive && p.faction).map((p) => p.faction),
      );
      el.factionLockHint.textContent =
        aliveFactions.size <= 1 ? '• Còn 1 phe: Đánh tự do' : '• Cấm đánh đồng minh';
    } else {
      el.factionLockHint.textContent = '';
    }

    if (!me) return;

    el.selfName.textContent = `${me.name}${me.alive ? '' : ' (Đã bị loại)'}`;
    el.selfFactionBadge.className = me.faction ? `faction-badge faction-${me.faction}` : 'hidden';
    el.selfFactionBadge.textContent = me.faction && FACTIONS[me.faction] ? FACTIONS[me.faction].name : '';
    el.selfCoins.textContent = me.coins;

    el.mandatoryCoupAlert.classList.toggle('hidden', !(isMyTurn && me.coins >= 10));

    el.selfCards.innerHTML = '';
    me.cards.forEach((c) => {
      const r = ROLES[c.role] || { name: c.role, color: '#64748b', shortDesc: '' };
      const div = document.createElement('div');
      div.className = `role-card${c.revealed ? ' revealed' : ''}`;
      div.style.setProperty('--role-color', r.color);
      div.style.borderColor = c.revealed ? '#475569' : r.color;
      div.innerHTML = `
        <div class="role-card-art-wrap">
          <img class="role-card-art" src="${roleImgSrc(c.role)}" alt="${escapeHtml(r.name)}" />
          ${c.revealed ? '<span class="role-card-lost-stamp">ĐÃ LẬT</span>' : ''}
        </div>
        <div class="role-card-info">
          <div class="role-card-title" style="color:${r.color}">${escapeHtml(r.name)}</div>
          <div class="role-card-desc">${escapeHtml(r.shortDesc)}</div>
        </div>
      `;
      el.selfCards.appendChild(div);
    });
  }

  function renderLogs(state) {
    const logs = state.logs || [];
    el.lastEvent.textContent = logs.length > 0 ? logs[0].text : 'Chờ diễn biến tiếp theo...';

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

    el.actionLogList.innerHTML = '';
    logs.forEach((log) => {
      const li = document.createElement('li');
      li.className = `log-item ${log.type || 'info'}`;
      li.textContent = log.text;
      el.actionLogList.appendChild(li);
    });
  }

  function renderGame(state) {
    el.gameRoomCode.textContent = state.code;
    el.coupModePill.textContent = `🃏 ${state.config.roleMode} NV • ${state.config.reformation ? 'Phe phái' : 'Truyền thống'}`;
    el.gameDeckCount.textContent = state.deckCount;
    el.gameTreasuryPill.classList.toggle('hidden', !state.config.reformation);
    el.gameTreasury.textContent = state.treasury;

    if (!state.timerEndsAt) {
      el.timerText.textContent = state.phase === 'GAME_OVER' ? 'Xong' : '--';
      el.timerBar.style.width = '100%';
    }

    renderSeats(state);
    renderSelfSeat(state);
    renderCenterStage(state);
    renderLogs(state);
    sync3DViewClasses(state);
    update3DButtonLabels();

    const fxEnabled = fxController ? fxController.isEnabled() : true;
    const audioEnabled = window.CoupAudio ? !window.CoupAudio.isMuted() : true;

    if (is3DActive()) {
      if (!c3dActivated) {
        ensureCoup3DActivated(state);
      } else {
        window.Coup3D.syncState(state, { pendingTargetAction, fxEnabled, audioEnabled });
        const replayAll = justStartedFromLobby;
        justStartedFromLobby = false;
        window.Coup3D.enqueueFx(state.fxEvents, { replayAll, enabled: fxEnabled, audioEnabled });
      }
    } else if (fxController) {
      const replayAll = justStartedFromLobby;
      justStartedFromLobby = false;
      fxController.enqueue(state.fxEvents, { replayAll });
    }
  }

  function onLeaveView() {
    emoteBarOpen = false;
    if (el.emoteBar) el.emoteBar.classList.add('hidden');
    if (el.coup3dGodBanner) el.coup3dGodBanner.classList.add('hidden');
    if (el.viewGame) el.viewGame.classList.remove('coup-3d-active', 'coup-god-mode');
    if (window.Coup3D && c3dActivated) {
      window.Coup3D.deactivate();
      c3dActivated = false;
    }
  }

  function onStateChange(nextState, prevPhaseArg, timerChanged) {
    if (nextState.phase === 'LOBBY') {
      pendingTargetAction = null;
      selectedExchangeIndices = [];
      pendingSwapMode = false;
      actionTrayCollapsed = false;
      emoteBarOpen = false;
      logsOpen = false;
      unreadLogs = 0;
      lastSeenLogId = null;
      justStartedFromLobby = false;
      prevWasMyTurn = false;
      prevPhase = 'LOBBY';
      if (el.coupLogDrawer) el.coupLogDrawer.classList.add('hidden');
      if (el.emoteBar) el.emoteBar.classList.add('hidden');
      if (fxController) fxController.reset();
      if (window.Coup3D && typeof window.Coup3D.resetFx === 'function') window.Coup3D.resetFx();
      return;
    }

    if (prevPhaseArg === 'LOBBY' && nextState.phase !== 'LOBBY') {
      justStartedFromLobby = true;
    }

    const isMyTurnNow =
      nextState.phase === 'WAITING_ACTION' && nextState.currentTurnPlayerId === nextState.myPlayerId;
    if (isMyTurnNow && !prevWasMyTurn) {
      actionTrayCollapsed = false;
      if (is3DActive() && window.CoupAudio && !window.CoupAudio.isMuted()) {
        window.CoupAudio.playTurnStart();
      }
    }
    prevWasMyTurn = isMyTurnNow;

    if (nextState.phase === 'GAME_OVER' && prevPhase !== 'GAME_OVER') {
      if (is3DActive() && window.CoupAudio && !window.CoupAudio.isMuted()) {
        window.CoupAudio.playVictory();
      }
    }
    prevPhase = nextState.phase;

    if (timerChanged) {
      selectedExchangeIndices = [];
      pendingSwapMode = false;
    }

    if (
      nextState.phase !== 'WAITING_ACTION' ||
      nextState.currentTurnPlayerId !== nextState.myPlayerId ||
      prevPhaseArg !== 'WAITING_ACTION'
    ) {
      pendingTargetAction = null;
    }
  }

  function updateTimers(state, serverOffsetMs, timerTotalMs) {
    if (!state || !state.timerEndsAt) return;
    const remainingMs = Math.max(0, state.timerEndsAt - (Date.now() + serverOffsetMs));
    el.timerText.textContent = formatCountdown(remainingMs);
    const pct = Math.max(0, Math.min(100, (remainingMs / timerTotalMs) * 100));
    el.timerBar.style.width = `${pct}%`;
  }

  function getNoteRoles(state) {
    const cfg = state.config || (state.lobbyConfigs && state.lobbyConfigs.coup);
    const ids =
      !cfg || cfg.roleMode === 6
        ? ['DUKE', 'ASSASSIN', 'CAPTAIN', 'AMBASSADOR', 'CONTESSA', 'INQUISITOR']
        : ['DUKE', 'ASSASSIN', 'CAPTAIN', 'AMBASSADOR', 'CONTESSA'];
    return ids.map((id) => ({ id, label: ROLES[id].name }));
  }

  window.GameRegistry.register({
    id: 'coup',
    name: 'Coup',
    icon: '🃏',
    minPlayers: 2,
    maxPlayers: 8,
    viewId: 'view-game',
    lobbyContainerId: 'lobby-config-coup',
    rulesContentId: 'rules-content-coup',
    rulesTabLabel: '🃏 Coup (Mở rộng + Thanh tra)',
    phaseDurationsMs: PHASE_DURATIONS_MS,
    init,
    renderLobby,
    getStartStatus,
    renderGame,
    onStateChange,
    onLeaveView,
    updateTimers,
    getNoteRoles,
  });
})();
