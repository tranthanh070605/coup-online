(() => {
  'use strict';

  const { escapeHtml } = window.GameRegistry;
  const { computeSeatPositions, getOrderedOpponents, formatCountdown } = window.RoundTable;
  const { clampAnchorPosition } = window.TableFX;

  const SH_ROLES = {
    LIBERAL: {
      id: 'LIBERAL',
      name: 'Phe Tự do',
      icon: '🕊️',
      party: 'LIBERAL',
      color: '#38bdf8',
      shortDesc: 'Ban hành 5 Chính sách Tự do hoặc hành hình Hitler để thắng.',
    },
    FASCIST: {
      id: 'FASCIST',
      name: 'Phe Phát xít',
      icon: '🦅',
      party: 'FASCIST',
      color: '#ef4444',
      shortDesc: 'Ban hành 6 Chính sách Phát xít hoặc đưa Hitler làm Thủ tướng (khi ≥ 3 CS Phát xít).',
    },
    HITLER: {
      id: 'HITLER',
      name: 'Secret Hitler',
      icon: '🕶️',
      party: 'FASCIST',
      color: '#f97316',
      shortDesc: 'Lãnh tụ bí mật. Thẻ Phe là Phát xít; cố lên làm Thủ tướng khi ≥ 3 CS Phát xít.',
    },
  };

  const SH_PHASE_DURATIONS_MS = {
    SH_ROLE_REVEAL: 12000,
    SH_FIRST_PRESIDENT_PICK: 15000,
    SH_FIRST_PRESIDENT_RESULT: 4500,
    SH_NOMINATE: 60000,
    SH_VOTE: 60000,
    SH_VOTE_RESULT: 4500,
    SH_LEG_PRESIDENT: 45000,
    SH_LEG_CHANCELLOR: 45000,
    SH_LEG_VETO_CONFIRM: 30000,
    SH_EXEC_PEEK: 15000,
    SH_EXEC_INVESTIGATE: 45000,
    SH_EXEC_INVESTIGATE_RESULT: 15000,
    SH_EXEC_SPECIAL_ELECTION: 45000,
    SH_EXEC_KILL: 45000,
  };

  let ctx = null;
  let fxController = null;
  let roleCardHidden = false;
  let chatOpen = false;
  let logsOpen = false;
  let unreadLogs = 0;
  let lastSeenLogId = null;
  let activeChatChannel = 'table';
  let seenChatCounts = { table: 0, dead: 0 };
  let lastRoomCode = '';
  let lastLobbyCode = '';
  let selectedPreviewBoardKey = null;
  let activeReactionTargetId = null;
  let justStartedFromLobby = false;
  let chatBubblesSeeded = false;
  const seenBubbleMsgIds = new Set();

  const el = {
    stageShell: document.getElementById('sh-stage-shell'),
    arena: document.getElementById('sh-arena'),
    seatsLayer: document.getElementById('sh-seats-layer'),
    centerHub: document.getElementById('sh-center-hub'),
    centerStage: document.getElementById('sh-center-stage'),
    selfSeat: document.getElementById('sh-self-seat'),
    fxLayer: document.getElementById('sh-fx-layer'),
    drawCount: document.getElementById('sh-draw-count'),
    discardCount: document.getElementById('sh-discard-count'),
    aliveCount: document.getElementById('sh-alive-count'),
    timerText: document.getElementById('sh-timer-text'),
    timerTrack: document.getElementById('sh-timer-track'),
    timerBar: document.getElementById('sh-timer-bar'),
    lastEvent: document.getElementById('sh-last-event'),
    btnToggleLogs: document.getElementById('btn-sh-toggle-logs'),
    logBadge: document.getElementById('sh-log-badge'),
    logDrawer: document.getElementById('sh-log-drawer'),
    btnCloseLogs: document.getElementById('btn-close-sh-logs'),
    logList: document.getElementById('sh-log-list'),
    btnToggleFx: document.getElementById('btn-sh-toggle-fx'),
  };

  function getPlayerById(state, id) {
    return state && state.players ? state.players.find((p) => p.id === id) || null : null;
  }

  function getPlayerName(id) {
    const st = ctx ? ctx.getState() : null;
    const p = getPlayerById(st, id);
    return p ? p.name : 'Người chơi';
  }

  function partyLabel(party) {
    return party === 'FASCIST' ? '🦅 Phe Phát xít' : '🕊️ Phe Tự do';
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
      98,
    );
    const y = placeBelow ? anchor.bottom + 8 : anchor.top - 8;

    const pop = document.createElement('div');
    pop.className = `seat-reaction-popover${placeBelow ? ' place-below' : ''}`;
    pop.style.left = `${x}px`;
    pop.style.top = `${y}px`;

    const trustBtn = document.createElement('button');
    trustBtn.type = 'button';
    trustBtn.className = 'seat-reaction-btn trust';
    trustBtn.textContent = '👍 Tin tưởng';
    trustBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      closeReactionPopover();
      await ctx.emitAck('sh:react', { targetId, reaction: 'TRUST' });
    });

    const suspectBtn = document.createElement('button');
    suspectBtn.type = 'button';
    suspectBtn.className = 'seat-reaction-btn suspect';
    suspectBtn.textContent = '🤨 Nghi ngờ';
    suspectBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      closeReactionPopover();
      await ctx.emitAck('sh:react', { targetId, reaction: 'SUSPECT' });
    });

    pop.appendChild(trustBtn);
    pop.appendChild(suspectBtn);
    el.fxLayer.appendChild(pop);
  }

  function init(hostCtx) {
    ctx = hostCtx;

    if (window.SecretHitlerFX && el.arena && el.fxLayer) {
      fxController = window.SecretHitlerFX.createFxController({
        rootEl: el.stageShell || el.arena,
        arenaEl: el.arena,
        layerEl: el.fxLayer,
        getPlayerName,
      });
      fxController.setEnabled(fxController.loadPreference());
      updateFxButtonLabel();
    }

    document.getElementById('sh-timer-group').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-shtimer]');
      const st = ctx.getState();
      if (!btn || !st || st.hostId !== st.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { electionTimerSec: Number(btn.dataset.shtimer) });
    });

    const previewTabs = document.getElementById('sh-board-preview-tabs');
    if (previewTabs) {
      previewTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-boardkey]');
        if (!btn) return;
        selectedPreviewBoardKey = btn.dataset.boardkey;
        const st = ctx.getState();
        if (st && st.phase === 'LOBBY') {
          renderLobby(st, st.hostId === st.myPlayerId);
        }
      });
    }

    document.getElementById('btn-sh-toggle-secret').addEventListener('click', () => {
      roleCardHidden = !roleCardHidden;
      const st = ctx.getState();
      if (st && st.gameType === 'secret-hitler') {
        renderSelfSeat(st);
      }
    });

    document.getElementById('btn-sh-toggle-chat').addEventListener('click', () => {
      chatOpen = !chatOpen;
      document.getElementById('sh-chat-drawer').classList.toggle('hidden', !chatOpen);
      const st = ctx.getState();
      if (chatOpen && st) renderChatDrawer(st);
    });

    document.getElementById('btn-sh-close-chat').addEventListener('click', () => {
      chatOpen = false;
      document.getElementById('sh-chat-drawer').classList.add('hidden');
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

    document.getElementById('sh-chat-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-channel]');
      if (!btn) return;
      activeChatChannel = btn.dataset.channel;
      const st = ctx.getState();
      if (st) renderChatDrawer(st);
    });

    document.getElementById('sh-chat-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const inputEl = document.getElementById('sh-chat-input');
      const text = inputEl.value.trim();
      if (!text) return;
      const res = await ctx.emitAck('sh:chat', { channel: activeChatChannel, text });
      if (res && res.ok) {
        inputEl.value = '';
      }
    });

    document.addEventListener('click', (e) => {
      if (!activeReactionTargetId) return;
      if (e.target.closest('.seat-reaction-popover') || e.target.closest('.sh-seat.can-react')) {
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
    const cfg = state.shConfig || (state.lobbyConfigs && state.lobbyConfigs['secret-hitler']);
    if (!cfg) return;

    if (state.code !== lastLobbyCode) {
      lastLobbyCode = state.code;
      selectedPreviewBoardKey = null;
    }

    const boardBadge = document.getElementById('sh-lobby-board-badge');
    const tabsEl = document.getElementById('sh-board-preview-tabs');
    const summaryEl = document.getElementById('sh-lobby-summary');
    const validEl = document.getElementById('sh-lobby-validation-msg');
    const previewEl = document.getElementById('sh-lobby-board-preview');
    const timerGroup = document.getElementById('sh-timer-group');

    const previews = Array.isArray(cfg.boardPreviews) && cfg.boardPreviews.length > 0
      ? cfg.boardPreviews
      : [
          {
            key: cfg.boardKey,
            label: `${cfg.boardKey} người`,
            playerCounts: [state.players.length || 5],
            distributions: [{ players: state.players.length || 5, ...cfg.distribution }],
            hitlerKnowsFascists: cfg.hitlerKnowsFascists,
            fascistTrack: cfg.fascistTrack || [],
          },
        ];

    const previewKey =
      selectedPreviewBoardKey && previews.some((p) => p.key === selectedPreviewBoardKey)
        ? selectedPreviewBoardKey
        : cfg.boardKey;
    const activePreview = previews.find((p) => p.key === previewKey) || previews[0];

    boardBadge.textContent = `Đang dùng: Bảng ${cfg.boardKey} người`;

    if (tabsEl) {
      tabsEl.innerHTML = previews
        .map((p) => {
          const isCurrent = p.key === cfg.boardKey;
          const isSelected = p.key === activePreview.key;
          return `
            <button type="button" class="sh-preview-tab${isSelected ? ' active' : ''}" data-boardkey="${escapeHtml(p.key)}">
              <span>Bảng ${escapeHtml(p.label)}</span>
              ${isCurrent ? '<span class="sh-preview-active-tag">Đang áp dụng</span>' : ''}
            </button>
          `;
        })
        .join('');
    }

    const knowledgeText = activePreview.hitlerKnowsFascists
      ? 'Hitler và Phát xít biết mặt nhau.'
      : 'Chỉ Phát xít biết Hitler (Hitler không biết đồng đội).';
    const distChips = (activePreview.distributions || [])
      .map(
        (d) =>
          `<span class="sh-preview-dist-chip">${d.players} người: ${d.liberal} Tự do • ${d.fascist} Phát xít + 1 Hitler</span>`,
      )
      .join('');
    summaryEl.innerHTML = `
      <div class="sh-preview-dist-list">${distChips}</div>
      <span>${escapeHtml(knowledgeText)}</span>
    `;

    if (cfg.validation && !cfg.validation.ok) {
      validEl.textContent = cfg.validation.error;
      validEl.classList.remove('hidden');
    } else {
      validEl.textContent = '';
      validEl.classList.add('hidden');
    }

    previewEl.innerHTML = (activePreview.fascistTrack || [])
      .map(
        (s) => `
        <div class="sh-preview-slot${s.hitlerZone ? ' hitler-zone' : ''}">
          <span class="sh-preview-num">Ô ${s.slot}</span>
          <span class="sh-preview-icon">${s.icon || '—'}</span>
          <span class="sh-preview-lbl">${escapeHtml(s.label)}</span>
        </div>
      `,
      )
      .join('');

    timerGroup.querySelectorAll('button[data-shtimer]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.shtimer) === Number(cfg.electionTimerSec));
      btn.disabled = !isHost;
    });
  }

  function getStartStatus(state, isHost) {
    const cfg = state.shConfig || (state.lobbyConfigs && state.lobbyConfigs['secret-hitler']);
    const valid = cfg && cfg.validation && cfg.validation.ok;
    if (!isHost) {
      return { canStart: false, label: 'Chờ chủ phòng bắt đầu Secret Hitler...' };
    }
    if (!valid) {
      return {
        canStart: false,
        label: (cfg && cfg.validation && cfg.validation.error) || 'Cần 5–10 người để chơi Secret Hitler',
      };
    }
    return { canStart: true, label: `Bắt đầu Secret Hitler (${state.players.length} người)` };
  }

  function renderBoards(state) {
    const libEl = document.getElementById('sh-board-liberal');
    const fasEl = document.getElementById('sh-board-fascist');

    const libSlots = [];
    for (let i = 1; i <= 5; i += 1) {
      const filled = i <= state.liberalPolicies;
      const isWin = i === 5;
      libSlots.push(`
        <div class="sh-slot sh-slot-liberal${filled ? ' filled' : ''}${isWin ? ' win-slot' : ''}" data-fx-anchor="sh-lib-${i}">
          ${
            filled
              ? '<div class="sh-enacted-card liberal"><span>🕊️</span><small>TỰ DO</small></div>'
              : `<div class="sh-slot-empty"><span>${isWin ? '🏆' : '🕊️'}</span><small>${isWin ? 'Tự do thắng' : `Ô ${i}`}</small></div>`
          }
        </div>
      `);
    }

    const trackerDots = [0, 1, 2, 3].map((step) => {
      const active = state.electionTracker === step;
      const passed = state.electionTracker > step;
      const label = step === 3 ? '🔥 Hỗn loạn' : String(step);
      return `<div class="sh-tracker-step${active ? ' active' : ''}${passed ? ' passed' : ''}${step === 3 ? ' chaos' : ''}"><span>${label}</span></div>`;
    });

    libEl.innerHTML = `
      <div class="sh-board-head">
        <div class="sh-board-title">🕊️ BẢNG TỰ DO</div>
        <div class="sh-board-score">${state.liberalPolicies} / 5</div>
      </div>
      <div class="sh-slots-grid sh-slots-5">${libSlots.join('')}</div>
      <div class="sh-tracker-wrap">
        <div class="sh-tracker-label">
          <span>🗳️ Theo dõi bầu cử</span>
          <span class="hint">${state.electionTracker}/3 (3 lần thất bại → lật lá trên cùng)</span>
        </div>
        <div class="sh-tracker-track">${trackerDots.join('')}</div>
      </div>
    `;

    const fasSlots = (state.fascistTrack || []).map((slotDef) => {
      const filled = slotDef.slot <= state.fascistPolicies;
      return `
        <div class="sh-slot sh-slot-fascist${filled ? ' filled' : ''}${slotDef.hitlerZone ? ' hitler-zone' : ''}${slotDef.slot === 6 ? ' win-slot' : ''}" data-fx-anchor="sh-fas-${slotDef.slot}">
          ${
            filled
              ? '<div class="sh-enacted-card fascist"><span>🦅</span><small>PHÁT XÍT</small></div>'
              : `<div class="sh-slot-empty">
                  <span class="sh-power-icon">${slotDef.icon || '—'}</span>
                  <small>${escapeHtml(slotDef.label)}</small>
                  ${slotDef.vetoUnlock ? '<span class="sh-veto-tag">Mở Veto</span>' : ''}
                </div>`
          }
        </div>
      `;
    });

    const badges = [];
    if (state.hitlerDangerZone) {
      badges.push('<span class="sh-board-alert danger">⚠️ Hitler làm Thủ tướng = PHÁT XÍT THẮNG</span>');
    } else {
      badges.push('<span class="sh-board-alert">Mốc ≥ 3 CS: Hitler làm Thủ tướng sẽ thắng</span>');
    }
    if (state.vetoUnlocked) {
      badges.push('<span class="sh-board-alert veto">⛔ Quyền Phủ quyết ĐÃ MỞ</span>');
    }

    fasEl.innerHTML = `
      <div class="sh-board-head">
        <div class="sh-board-title">🦅 BẢNG PHÁT XÍT (${escapeHtml(state.boardKey)} người)</div>
        <div class="sh-board-score">${state.fascistPolicies} / 6</div>
      </div>
      <div class="sh-slots-grid sh-slots-6">${fasSlots.join('')}</div>
      <div class="sh-fascist-foot">${badges.join('')}</div>
    `;
  }

  function getActiveTargetConfig(state) {
    const isPres = state.presidentId === state.myPlayerId;
    if (!isPres) return null;

    if (state.phase === 'SH_NOMINATE') {
      return {
        event: 'sh:nominate',
        ids: new Set(state.eligibleChancellorIds || []),
        cls: 'target-nominate',
        cta: '📜 Đề cử',
      };
    }
    if (state.phase === 'SH_EXEC_INVESTIGATE') {
      const ids = new Set(
        state.players
          .filter((p) => p.alive && !p.isSelf && !p.isInvestigated)
          .map((p) => p.id),
      );
      return {
        event: 'sh:execAction',
        ids,
        cls: 'target-investigate',
        cta: '🔍 Điều tra',
      };
    }
    if (state.phase === 'SH_EXEC_SPECIAL_ELECTION') {
      const ids = new Set(state.players.filter((p) => p.alive && !p.isSelf).map((p) => p.id));
      return {
        event: 'sh:execAction',
        ids,
        cls: 'target-nominate',
        cta: '🎖️ Chọn TT',
      };
    }
    if (state.phase === 'SH_EXEC_KILL') {
      const ids = new Set(state.players.filter((p) => p.alive && !p.isSelf).map((p) => p.id));
      return {
        event: 'sh:execAction',
        ids,
        cls: 'target-kill',
        cta: '🔫 Hành hình',
      };
    }
    return null;
  }

  function renderSeats(state) {
    const opponents = getOrderedOpponents(state.players, state.myPlayerId);
    const positions = computeSeatPositions(opponents.length, {
      cx: 50,
      cy: 47,
      rx: 43,
      ry: 39.5,
    });
    const targetCfg = getActiveTargetConfig(state);

    el.seatsLayer.innerHTML = '';
    opponents.forEach((p, idx) => {
      const pos = positions[idx] || { xPct: 50, yPct: 12 };
      const isTargetable = Boolean(targetCfg && targetCfg.ids.has(p.id));
      const canReactSeat = Boolean(!targetCfg && state.canReact && p.alive);

      const seat = document.createElement('div');
      seat.className = [
        'sh-seat',
        p.isPresident ? 'is-president' : '',
        p.isChancellor ? 'is-chancellor' : '',
        p.isTermLimited && !p.isPresident && !p.isChancellor && p.alive ? 'is-term-limited' : '',
        p.alive ? '' : 'dead',
        isTargetable ? `is-targetable ${targetCfg.cls}` : '',
        canReactSeat ? 'can-react' : '',
      ]
        .filter(Boolean)
        .join(' ');

      seat.dataset.fxAnchor = p.id;
      seat.style.setProperty('--seat-x', `${pos.xPct}%`);
      seat.style.setProperty('--seat-y', `${pos.yPct}%`);

      const badges = [];
      if (p.isPresident) badges.push('<span class="sh-seat-badge pres">👑 TT</span>');
      if (p.isChancellor) badges.push('<span class="sh-seat-badge chan">📜 Thủ tướng</span>');
      if (p.isTermLimited && !p.isPresident && !p.isChancellor && p.alive) {
        badges.push('<span class="sh-seat-badge term">🚫 Hết NK</span>');
      }
      if (p.isInvestigated) badges.push('<span class="sh-seat-badge inv">🔍 Đã soi</span>');

      const roleDef = p.role ? SH_ROLES[p.role] : null;
      const roleTag = roleDef
        ? `<span class="sh-role-pill party-${roleDef.party}">${roleDef.icon} ${escapeHtml(roleDef.name)}</span>`
        : '<span class="ww-player-role-badge hidden-role">❓ Ẩn vai</span>';

      let voteTag = '';
      if (state.phase === 'SH_VOTE' && p.alive) {
        voteTag = p.hasVoted
          ? '<span class="sh-ballot-pill voted">🗳️ Đã bỏ phiếu</span>'
          : '<span class="hint">⏳ Đợi phiếu</span>';
      } else if (state.phase === 'SH_VOTE_RESULT' && p.vote) {
        voteTag =
          p.vote === 'JA'
            ? '<span class="sh-ballot-pill ja fx-ballot-flip">👍 JA!</span>'
            : '<span class="sh-ballot-pill nein fx-ballot-flip">👎 NEIN!</span>';
      }

      seat.innerHTML = `
        <div class="sh-seat-top">
          <div class="sh-seat-name-wrap">
            <span class="sh-conn-dot${p.connected ? '' : ' offline'}" title="${p.connected ? 'Đang kết nối' : 'Mất kết nối'}"></span>
            <span class="sh-seat-name">${escapeHtml(p.name)}</span>
          </div>
          <span>${p.alive ? '🟢' : '💀'}</span>
        </div>
        ${badges.length ? `<div class="sh-seat-badges">${badges.join('')}</div>` : ''}
        <div class="sh-seat-foot">
          ${roleTag}
          ${voteTag}
        </div>
        ${isTargetable ? `<div class="sh-seat-target-cta">${targetCfg.cta}</div>` : ''}
        ${!isTargetable && canReactSeat ? '<div class="sh-react-hint">Chạm để 👍 / 🤨</div>' : ''}
      `;

      if (isTargetable) {
        seat.addEventListener('click', () => {
          closeReactionPopover();
          ctx.emitAck(targetCfg.event, { targetId: p.id });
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

  function createPolicyCardButton(policy, idx, actionLabel, onClick) {
    const isLib = policy === 'LIBERAL';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `sh-policy-btn ${isLib ? 'liberal' : 'fascist'}`;
    btn.innerHTML = `
      <span class="sh-policy-icon">${isLib ? '🕊️' : '🦅'}</span>
      <strong class="sh-policy-name">${isLib ? 'Chính sách Tự do' : 'Chính sách Phát xít'}</strong>
      <span class="sh-policy-cta">${escapeHtml(actionLabel)}</span>
    `;
    btn.addEventListener('click', () => onClick(idx));
    return btn;
  }

  function renderStageHeader(title, desc) {
    const titleEl = document.createElement('div');
    titleEl.className = 'sh-stage-title';
    titleEl.textContent = title;
    el.centerStage.appendChild(titleEl);

    if (desc) {
      const descEl = document.createElement('div');
      descEl.className = 'sh-stage-desc';
      descEl.textContent = desc;
      el.centerStage.appendChild(descEl);
    }
    return { titleEl, descEl: el.centerStage.lastChild };
  }

  function renderCenterStage(state) {
    const phase = state.phase;
    const isHost = state.hostId === state.myPlayerId;
    const me = getPlayerById(state, state.myPlayerId);
    const pres = getPlayerById(state, state.presidentId);
    const chan = getPlayerById(state, state.chancellorId);
    const isPres = state.presidentId === state.myPlayerId;
    const isChan = state.chancellorId === state.myPlayerId;

    el.centerHub.className = [
      'sh-center-hub',
      phase.startsWith('SH_EXEC_') ? 'phase-exec' : '',
      phase === 'GAME_OVER' ? 'phase-gameover' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const showTimer = Boolean(state.timerEndsAt);
    el.timerTrack.classList.toggle('hidden', !showTimer);
    el.timerText.classList.toggle('hidden', !showTimer);
    if (!showTimer) {
      el.timerText.textContent = phase === 'GAME_OVER' ? 'Xong' : '--';
      el.timerBar.style.width = '100%';
    }

    el.centerStage.innerHTML = '';

    if (
      (phase === 'SH_FIRST_PRESIDENT_PICK' || phase === 'SH_FIRST_PRESIDENT_RESULT') &&
      state.firstPlayerChallenge &&
      window.FirstPlayerUI
    ) {
      const titleEl = document.createElement('div');
      titleEl.className = 'sh-stage-title';
      const descEl = document.createElement('div');
      descEl.className = 'sh-stage-desc';
      const controlsEl = document.createElement('div');
      controlsEl.className = 'sh-stage-controls';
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
        isHost,
        roleLabel: 'Tổng thống đầu tiên',
        onPick: (number) => ctx.emitAck('sh:firstPresidentPick', { number }),
        onSkipResult: () => ctx.emitAck('sh:skipFirstPresidentResult', {}),
      });
      return;
    }

    const controlsEl = document.createElement('div');
    controlsEl.className = 'sh-stage-controls';

    if (phase === 'SH_ROLE_REVEAL') {
      const myRole = SH_ROLES[(state.myState && state.myState.role) || 'LIBERAL'];
      renderStageHeader(
        '🎭 Nhận vai trò bí mật',
        `Bạn là ${myRole.icon} ${myRole.name} — ${myRole.shortDesc}`,
      );
      const alreadyReady = (state.revealReadyIds || []).includes(state.myPlayerId);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary btn-sm';
      btn.textContent = isHost
        ? 'Đấu trí chọn Tổng thống ngay'
        : alreadyReady
          ? `Đã sẵn sàng (${state.revealReadyIds.length}/${state.players.length})`
          : 'Đã xem xong vai';
      btn.disabled = !isHost && alreadyReady;
      btn.addEventListener('click', () => ctx.emitAck('sh:skipReveal', {}));
      controlsEl.appendChild(btn);
      el.centerStage.appendChild(controlsEl);
      return;
    }

    if (phase === 'SH_NOMINATE') {
      renderStageHeader(
        `👑 Vòng ${state.round}${state.isSpecialElection ? ' (Bầu cử đặc biệt)' : ''} — Đề cử Thủ tướng`,
        isPres
          ? 'Bạn là Tổng thống! Bấm thẳng vào ghế phát sáng trên bàn hoặc chọn nhanh bên dưới:'
          : `Đang chờ Tổng thống ${pres ? pres.name : ''} đề cử Ứng cử viên Thủ tướng...`,
      );
      if (isPres) {
        const eligibleSet = new Set(state.eligibleChancellorIds || []);
        state.players.forEach((p) => {
          if (!p.alive || p.isSelf) return;
          const ok = eligibleSet.has(p.id);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `btn btn-xs ${ok ? 'btn-primary' : 'btn-ghost'}`;
          btn.disabled = !ok;
          btn.textContent = ok ? `📜 ${p.name}` : `🚫 ${p.name}`;
          btn.addEventListener('click', () => ctx.emitAck('sh:nominate', { targetId: p.id }));
          controlsEl.appendChild(btn);
        });
      }
      el.centerStage.appendChild(controlsEl);
      return;
    }

    if (phase === 'SH_VOTE') {
      renderStageHeader(
        `🗳️ Bầu cử: ${pres ? pres.name : ''} (TT) & ${chan ? chan.name : ''} (Thủ tướng)`,
        me && me.alive
          ? `Bỏ phiếu kín (cần > 50% JA). Đã bỏ: ${state.votedCount}/${state.aliveCount}.${state.hitlerDangerZone ? ' ⚠️ Có ≥ 3 CS Phát xít — Hitler làm Thủ tướng = THUA NGAY!' : ''}`
          : `Bạn đã bị hành hình — đang chờ người sống bỏ phiếu (${state.votedCount}/${state.aliveCount}).`,
      );
      if (me && me.alive) {
        const myVote = me.vote;
        const row = document.createElement('div');
        row.className = 'sh-ballot-row';
        row.style.width = '100%';

        const jaBtn = document.createElement('button');
        jaBtn.type = 'button';
        jaBtn.className = `sh-ballot-btn ja${myVote === 'JA' ? ' selected' : ''}`;
        jaBtn.innerHTML = '<strong>👍 JA!</strong><span>Đồng ý</span>';
        jaBtn.addEventListener('click', () => ctx.emitAck('sh:vote', { choice: 'JA' }));

        const neinBtn = document.createElement('button');
        neinBtn.type = 'button';
        neinBtn.className = `sh-ballot-btn nein${myVote === 'NEIN' ? ' selected' : ''}`;
        neinBtn.innerHTML = '<strong>👎 NEIN!</strong><span>Phản đối</span>';
        neinBtn.addEventListener('click', () => ctx.emitAck('sh:vote', { choice: 'NEIN' }));

        row.appendChild(jaBtn);
        row.appendChild(neinBtn);
        controlsEl.appendChild(row);
      }
      el.centerStage.appendChild(controlsEl);
      return;
    }

    if (phase === 'SH_VOTE_RESULT') {
      const vr = state.lastVoteResult || { jaCount: 0, neinCount: 0, passed: false };
      renderStageHeader(
        vr.passed
          ? `✅ Chính phủ ĐẮC CỬ! (${vr.jaCount} JA — ${vr.neinCount} NEIN)`
          : `❌ Bầu cử THẤT BẠI! (${vr.jaCount} JA — ${vr.neinCount} NEIN)`,
        vr.passed
          ? `${pres ? pres.name : ''} & ${chan ? chan.name : ''} chuẩn bị vào phiên Lập pháp.`
          : 'Đề cử bị bác bỏ (hòa phiếu cũng tính thất bại). Tổng thống sẽ chuyển sang người tiếp theo.',
      );
      if (isHost) {
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'btn btn-xs btn-ghost';
        skipBtn.textContent = 'Tiếp tục ngay';
        skipBtn.addEventListener('click', () => ctx.emitAck('sh:skipVoteResult', {}));
        controlsEl.appendChild(skipBtn);
      }
      el.centerStage.appendChild(controlsEl);
      return;
    }

    if (phase === 'SH_LEG_PRESIDENT') {
      const cards = state.legislativeView && state.legislativeView.presidentCards;
      renderStageHeader(
        '📜 Lập pháp — Lượt Tổng thống (Cấm trao đổi!)',
        isPres && Array.isArray(cards)
          ? 'Chọn 1 lá để LOẠI BỎ (2 lá còn lại đưa Thủ tướng):'
          : `Tổng thống ${pres ? pres.name : ''} đang bí mật kiểm tra 3 lá Chính sách...`,
      );
      if (isPres && Array.isArray(cards)) {
        const row = document.createElement('div');
        row.className = 'sh-policy-row';
        row.style.width = '100%';
        cards.forEach((policy, idx) => {
          row.appendChild(
            createPolicyCardButton(policy, idx, 'Bỏ lá này', (i) =>
              ctx.emitAck('sh:presidentDiscard', { cardIndex: i }),
            ),
          );
        });
        controlsEl.appendChild(row);
      }
      el.centerStage.appendChild(controlsEl);
      return;
    }

    if (phase === 'SH_LEG_CHANCELLOR') {
      const lv = state.legislativeView || {};
      renderStageHeader(
        '📜 Lập pháp — Lượt Thủ tướng (Cấm trao đổi!)',
        isChan && Array.isArray(lv.chancellorCards)
          ? lv.vetoRejected
            ? 'Tổng thống đã TỪ CHỐI Phủ quyết! Bắt buộc chọn 1 lá để BAN HÀNH:'
            : 'Chọn 1 lá để BAN HÀNH (lá còn lại bỏ úp):'
          : `Thủ tướng ${chan ? chan.name : ''} đang bí mật chọn 1 trong 2 lá Chính sách...`,
      );
      if (isChan && Array.isArray(lv.chancellorCards)) {
        const row = document.createElement('div');
        row.className = 'sh-policy-row';
        row.style.width = '100%';
        lv.chancellorCards.forEach((policy, idx) => {
          row.appendChild(
            createPolicyCardButton(policy, idx, 'Ban hành lá này', (i) =>
              ctx.emitAck('sh:chancellorEnact', { cardIndex: i }),
            ),
          );
        });
        controlsEl.appendChild(row);

        if (lv.canVeto) {
          const vetoBtn = document.createElement('button');
          vetoBtn.type = 'button';
          vetoBtn.className = 'btn btn-sm btn-warning';
          vetoBtn.textContent = '⛔ Đề xuất Phủ quyết (Veto)';
          vetoBtn.addEventListener('click', () => ctx.emitAck('sh:chancellorVeto', {}));
          controlsEl.appendChild(vetoBtn);
        }
      }
      el.centerStage.appendChild(controlsEl);
      return;
    }

    if (phase === 'SH_LEG_VETO_CONFIRM') {
      renderStageHeader(
        '⛔ Đề xuất Phủ quyết (Veto)',
        isPres
          ? `Thủ tướng ${chan ? chan.name : ''} đề xuất Phủ quyết! Đồng ý sẽ bỏ cả 2 lá và +1 Theo dõi bầu cử.`
          : `Thủ tướng ${chan ? chan.name : ''} xin Phủ quyết! Chờ Tổng thống ${pres ? pres.name : ''} quyết định...`,
      );
      if (isPres) {
        const yesBtn = document.createElement('button');
        yesBtn.type = 'button';
        yesBtn.className = 'btn btn-sm btn-warning';
        yesBtn.textContent = '✅ Đồng ý Phủ quyết';
        yesBtn.addEventListener('click', () => ctx.emitAck('sh:presidentVetoDecision', { approve: true }));

        const noBtn = document.createElement('button');
        noBtn.type = 'button';
        noBtn.className = 'btn btn-sm btn-danger';
        noBtn.textContent = '❌ Từ chối';
        noBtn.addEventListener('click', () => ctx.emitAck('sh:presidentVetoDecision', { approve: false }));

        controlsEl.appendChild(yesBtn);
        controlsEl.appendChild(noBtn);
      }
      el.centerStage.appendChild(controlsEl);
      return;
    }

    if (phase === 'SH_EXEC_PEEK') {
      const peekCards = state.execView && state.execView.peekCards;
      renderStageHeader(
        '👁️ Quyền Tổng thống — Xem trước 3 Chính sách',
        isPres && Array.isArray(peekCards)
          ? '3 lá trên cùng của chồng bài rút (từ trên xuống dưới):'
          : `Tổng thống ${pres ? pres.name : ''} đang bí mật xem trước 3 lá đầu...`,
      );
      if (isPres && Array.isArray(peekCards)) {
        const row = document.createElement('div');
        row.className = 'sh-policy-row';
        row.style.width = '100%';
        peekCards.forEach((policy, idx) => {
          const isLib = policy === 'LIBERAL';
          const card = document.createElement('div');
          card.className = `sh-policy-card ${isLib ? 'liberal' : 'fascist'}`;
          card.innerHTML = `
            <span class="sh-policy-order">#${idx + 1}${idx === 0 ? ' (Trên cùng)' : ''}</span>
            <span class="sh-policy-icon">${isLib ? '🕊️' : '🦅'}</span>
            <strong>${isLib ? 'Tự do' : 'Phát xít'}</strong>
          `;
          row.appendChild(card);
        });
        controlsEl.appendChild(row);

        const doneBtn = document.createElement('button');
        doneBtn.type = 'button';
        doneBtn.className = 'btn btn-sm btn-primary';
        doneBtn.textContent = 'Đã xem xong';
        doneBtn.addEventListener('click', () => ctx.emitAck('sh:execDone', {}));
        controlsEl.appendChild(doneBtn);
      }
      el.centerStage.appendChild(controlsEl);
      return;
    }

    if (phase === 'SH_EXEC_INVESTIGATE') {
      renderStageHeader(
        '🔍 Quyền Tổng thống — Điều tra lòng trung thành',
        isPres
          ? 'Bấm vào ghế phát sáng xanh trên bàn hoặc chọn nhanh để soi Thẻ Phe:'
          : `Tổng thống ${pres ? pres.name : ''} đang chọn 1 người để điều tra Thẻ Phe...`,
      );
      if (isPres) {
        state.players.forEach((p) => {
          if (!p.alive || p.isSelf) return;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn btn-xs btn-secondary';
          btn.disabled = p.isInvestigated;
          btn.textContent = p.isInvestigated ? `${p.name} (Đã soi)` : `🔍 ${p.name}`;
          btn.addEventListener('click', () => ctx.emitAck('sh:execAction', { targetId: p.id }));
          controlsEl.appendChild(btn);
        });
      }
      el.centerStage.appendChild(controlsEl);
      return;
    }

    if (phase === 'SH_EXEC_INVESTIGATE_RESULT') {
      const res = state.execView && state.execView.investigateResult;
      renderStageHeader(
        '🔍 Kết quả Điều tra Thẻ Phe',
        isPres && res
          ? 'Thông tin bí mật chỉ mình bạn thấy (bạn có thể chia sẻ hoặc nói dối cả bàn):'
          : `Tổng thống ${pres ? pres.name : ''} đang xem kết quả điều tra...`,
      );
      if (isPres && res) {
        const box = document.createElement('div');
        box.className = `ww-inspect-result ${res.party === 'FASCIST' ? 'is-wolf' : 'is-village'}`;
        box.style.width = '100%';
        box.innerHTML = `Thẻ Phe của <strong>${escapeHtml(res.targetName)}</strong>: <strong>${partyLabel(res.party)}</strong>`;
        controlsEl.appendChild(box);

        const doneBtn = document.createElement('button');
        doneBtn.type = 'button';
        doneBtn.className = 'btn btn-sm btn-primary';
        doneBtn.textContent = 'Đã xem xong';
        doneBtn.addEventListener('click', () => ctx.emitAck('sh:execDone', {}));
        controlsEl.appendChild(doneBtn);
      }
      el.centerStage.appendChild(controlsEl);
      return;
    }

    if (phase === 'SH_EXEC_SPECIAL_ELECTION') {
      renderStageHeader(
        '🎖️ Quyền Tổng thống — Bầu cử đặc biệt',
        isPres
          ? 'Bấm vào ghế phát sáng trên bàn hoặc chọn nhanh người giữ thẻ Tổng thống vòng kế:'
          : `Tổng thống ${pres ? pres.name : ''} đang chọn người tiếp theo giữ thẻ Tổng thống...`,
      );
      if (isPres) {
        state.players.forEach((p) => {
          if (!p.alive || p.isSelf) return;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn btn-xs btn-primary';
          btn.textContent = `🎖️ ${p.name}`;
          btn.addEventListener('click', () => ctx.emitAck('sh:execAction', { targetId: p.id }));
          controlsEl.appendChild(btn);
        });
      }
      el.centerStage.appendChild(controlsEl);
      return;
    }

    if (phase === 'SH_EXEC_KILL') {
      renderStageHeader(
        '🔫 Quyền Tổng thống — HÀNH HÌNH',
        isPres
          ? 'Bấm vào ghế phát sáng đỏ trên bàn hoặc chọn nhanh mục tiêu để hành hình!'
          : `Tổng thống ${pres ? pres.name : ''} đang ngắm súng để hành hình 1 người...`,
      );
      if (isPres) {
        state.players.forEach((p) => {
          if (!p.alive || p.isSelf) return;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn btn-xs btn-danger';
          btn.textContent = `🔫 ${p.name}`;
          btn.addEventListener('click', () => ctx.emitAck('sh:execAction', { targetId: p.id }));
          controlsEl.appendChild(btn);
        });
      }
      el.centerStage.appendChild(controlsEl);
      return;
    }

    if (phase === 'GAME_OVER') {
      renderStageHeader(
        state.winner === 'LIBERAL' ? '🏆 PHE TỰ DO CHIẾN THẮNG!' : '🏆 PHE PHÁT XÍT CHIẾN THẮNG!',
        state.winReason || 'Ván đấu đã kết thúc.',
      );
      if (isHost) {
        const restartBtn = document.createElement('button');
        restartBtn.type = 'button';
        restartBtn.className = 'btn btn-primary btn-sm';
        restartBtn.textContent = 'Về sảnh chọn ván mới';
        restartBtn.addEventListener('click', () => ctx.emitAck('game:restart', {}));
        controlsEl.appendChild(restartBtn);
      } else {
        controlsEl.innerHTML = '<span class="hint">Chờ chủ phòng mở ván mới...</span>';
      }
      el.centerStage.appendChild(controlsEl);
    }
  }

  function renderSelfSeat(state) {
    const me = getPlayerById(state, state.myPlayerId);
    const ms = state.myState;
    if (!me || !ms) return;

    el.selfSeat.dataset.fxAnchor = state.myPlayerId || 'self';
    el.selfSeat.className = [
      'sh-self-seat',
      me.isPresident ? 'is-president' : '',
      me.isChancellor ? 'is-chancellor' : '',
      ms.alive ? '' : 'dead',
    ]
      .filter(Boolean)
      .join(' ');

    document.getElementById('sh-self-name').textContent = `${me.name}${ms.alive ? '' : ' (Đã bị hành hình)'}`;
    const statusBadge = document.getElementById('sh-self-status-badge');
    if (!ms.alive) {
      statusBadge.className = 'badge badge-offline';
      statusBadge.textContent = '💀 Đã hành hình';
    } else {
      statusBadge.className = 'badge badge-alive';
      statusBadge.textContent = 'Còn sống';
    }

    const selfBadgesEl = document.getElementById('sh-self-badges');
    if (selfBadgesEl) {
      const b = [];
      if (me.isPresident) b.push('<span class="sh-seat-badge pres">👑 Tổng thống</span>');
      if (me.isChancellor) b.push('<span class="sh-seat-badge chan">📜 Thủ tướng</span>');
      if (me.isTermLimited && !me.isPresident && !me.isChancellor && ms.alive) {
        b.push('<span class="sh-seat-badge term">🚫 Hết NK</span>');
      }
      if (state.phase === 'SH_VOTE_RESULT' && me.vote) {
        b.push(
          me.vote === 'JA'
            ? '<span class="sh-ballot-pill ja">👍 JA!</span>'
            : '<span class="sh-ballot-pill nein">👎 NEIN!</span>',
        );
      }
      selfBadgesEl.innerHTML = b.join('');
    }

    const rDef = SH_ROLES[ms.role] || SH_ROLES.LIBERAL;
    const cardEl = document.getElementById('sh-self-role-card');
    cardEl.style.borderColor = roleCardHidden ? '#475569' : rDef.color;

    if (roleCardHidden) {
      cardEl.innerHTML =
        '<div class="ww-secret-hidden">🙈 Thẻ bí mật đang được ẩn (Bấm nút trên để hiện lại)</div>';
    } else {
      cardEl.innerHTML = `
        <div class="ww-role-card-head">
          <span class="ww-role-card-title" style="color:${rDef.color}">${rDef.icon} ${escapeHtml(rDef.name)}</span>
          <span class="sh-role-pill party-${rDef.party}">${partyLabel(rDef.party)}</span>
        </div>
        <div class="role-card-desc">${escapeHtml(rDef.shortDesc)}</div>
      `;
    }

    const matesBox = document.getElementById('sh-mates-box');
    if (!roleCardHidden && ms.role === 'HITLER' && !ms.hitlerKnowsFascists) {
      matesBox.classList.remove('hidden');
      matesBox.innerHTML =
        '<strong>🕶️ Bàn 7–10 người:</strong> Phe Phát xít biết bạn là Hitler, nhưng bạn <em>không</em> biết họ là ai — hãy quan sát cách bỏ phiếu!';
    } else if (!roleCardHidden && ms.teammates && ms.teammates.length > 0) {
      matesBox.classList.remove('hidden');
      matesBox.innerHTML = `
        <strong>🦅 Đồng đội Phe Phát xít:</strong>
        <div class="ww-mates-list">
          ${ms.teammates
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

    const histBox = document.getElementById('sh-investigate-history');
    if (!roleCardHidden && ms.investigations && ms.investigations.length > 0) {
      histBox.classList.remove('hidden');
      histBox.innerHTML = `
        <strong>🔍 Hồ sơ điều tra của bạn:</strong>
        <ul>
          ${ms.investigations
            .map(
              (h) =>
                `<li>Vòng ${h.round}: <strong>${escapeHtml(h.targetName)}</strong> → ${partyLabel(h.party)}</li>`,
            )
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
      el.lastEvent.textContent = logs.length > 0 ? logs[0].text : 'Chờ diễn biến nghị trường...';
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

  function updateChatUnreadBadge(state) {
    if (!state || !state.chat) return;
    if (state.code !== lastRoomCode) {
      lastRoomCode = state.code;
      seenChatCounts = { table: 0, dead: 0 };
      seenBubbleMsgIds.clear();
      chatBubblesSeeded = false;
    }
    const curCounts = {
      table: (state.chat.table || []).length,
      dead: (state.chat.dead || []).length,
    };
    if (chatOpen) {
      seenChatCounts[activeChatChannel] = curCounts[activeChatChannel];
    }
    const unread =
      Math.max(0, curCounts.table - seenChatCounts.table) +
      Math.max(0, curCounts.dead - seenChatCounts.dead);
    const badge = document.getElementById('sh-chat-badge');
    if (badge) {
      badge.textContent = unread > 9 ? '9+' : String(unread);
      badge.classList.toggle('hidden', unread === 0);
    }
  }

  function processChatBubbles(state) {
    if (!state || !state.chat || !fxController) return;
    const channels = [
      { key: 'table', list: state.chat.table || [] },
      { key: 'dead', list: Array.isArray(state.chat.dead) ? state.chat.dead : [] },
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
    channels.forEach(({ key, list }) => {
      list.forEach((m) => {
        if (!m || !m.id || seenBubbleMsgIds.has(m.id)) return;
        seenBubbleMsgIds.add(m.id);
        if (!m.system && m.senderId) {
          newMessages.push({ channel: key, msg: m });
        }
      });
    });

    // Show at most the newest message per sender in this tick
    const latestBySender = new Map();
    newMessages.forEach(({ channel, msg }) => {
      latestBySender.set(msg.senderId, { channel, msg });
    });
    latestBySender.forEach(({ channel, msg }) => {
      fxController.showSeatBubble(msg.senderId, {
        text: msg.text,
        senderName: msg.senderName,
        tone: channel === 'dead' ? 'dead' : 'table',
        duration: 5500,
      });
    });
  }

  function renderChatDrawer(state) {
    const drawer = document.getElementById('sh-chat-drawer');
    if (!state || state.gameType !== 'secret-hitler' || state.phase === 'LOBBY') {
      chatOpen = false;
      drawer.classList.add('hidden');
      return;
    }

    updateChatUnreadBadge(state);
    if (!chatOpen) return;

    const hasDead = Array.isArray(state.chat.dead);
    if (activeChatChannel === 'dead' && !hasDead) {
      activeChatChannel = 'table';
    }

    const msgs = state.chat[activeChatChannel] || [];
    seenChatCounts[activeChatChannel] = msgs.length;
    updateChatUnreadBadge(state);

    const tabsEl = document.getElementById('sh-chat-tabs');
    tabsEl.querySelectorAll('button[data-channel]').forEach((btn) => {
      const ch = btn.dataset.channel;
      const visible = ch === 'table' || (ch === 'dead' && hasDead);
      btn.classList.toggle('hidden', !visible);
      btn.classList.toggle('active', ch === activeChatChannel);
    });

    const msgList = document.getElementById('sh-chat-messages');
    msgList.innerHTML = '';
    if (msgs.length === 0) {
      msgList.innerHTML = '<div class="hint chat-empty">Chưa có tin nhắn nào.</div>';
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
    const lockEl = document.getElementById('sh-chat-lock-note');
    const inputEl = document.getElementById('sh-chat-input');
    const sendBtn = document.getElementById('sh-chat-send-btn');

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

  function renderGame(state) {
    document.getElementById('sh-room-code').textContent = state.code;
    const phasePill = document.getElementById('sh-phase-pill');
    if (state.phase === 'GAME_OVER') {
      phasePill.textContent = state.winner === 'LIBERAL' ? '🕊️ Tự do thắng' : '🦅 Phát xít thắng';
    } else if (state.phase === 'SH_ROLE_REVEAL') {
      phasePill.textContent = '🎭 Nhận vai';
    } else if (state.phase === 'SH_FIRST_PRESIDENT_PICK') {
      phasePill.textContent = '🎲 Chọn Tổng thống';
    } else if (state.phase === 'SH_FIRST_PRESIDENT_RESULT') {
      phasePill.textContent = '👑 Kết quả Tổng thống';
    } else {
      phasePill.textContent = `🦅 Vòng ${state.round}`;
    }

    if (el.drawCount) el.drawCount.textContent = state.drawPileCount;
    if (el.discardCount) el.discardCount.textContent = state.discardPileCount;
    if (el.aliveCount) el.aliveCount.textContent = `${state.aliveCount}/${state.players.length}`;

    renderBoards(state);
    renderSeats(state);
    renderSelfSeat(state);
    renderCenterStage(state);
    renderLogs(state);
    renderChatDrawer(state);

    // Enqueue FX & floating chat bubbles AFTER seats and board slots are mounted
    processChatBubbles(state);
    if (fxController) {
      const replayAll = justStartedFromLobby;
      justStartedFromLobby = false;
      fxController.enqueue(state.fxEvents, { replayAll });
    }
  }

  function onStateChange(nextState, prevPhase) {
    if (nextState.phase === 'LOBBY') {
      closeReactionPopover();
      logsOpen = false;
      unreadLogs = 0;
      lastSeenLogId = null;
      chatOpen = false;
      justStartedFromLobby = false;
      chatBubblesSeeded = false;
      seenBubbleMsgIds.clear();
      if (el.logDrawer) el.logDrawer.classList.add('hidden');
      const chatDrawer = document.getElementById('sh-chat-drawer');
      if (chatDrawer) chatDrawer.classList.add('hidden');
      if (fxController) fxController.reset();
      return;
    }

    if (prevPhase === 'LOBBY' && nextState.phase !== 'LOBBY') {
      justStartedFromLobby = true;
    }
    if (prevPhase !== nextState.phase) {
      closeReactionPopover();
    }
  }

  function updateTimers(state, serverOffsetMs, timerTotalMs) {
    if (!state || !state.timerEndsAt) return;
    const remainingMs = Math.max(0, state.timerEndsAt - (Date.now() + serverOffsetMs));
    if (el.timerText && !el.timerText.classList.contains('hidden')) {
      el.timerText.textContent = formatCountdown(remainingMs);
    }
    if (el.timerBar) {
      let total = timerTotalMs;
      if (state.phase === 'SH_NOMINATE' || state.phase === 'SH_VOTE') {
        total = Math.max(1000, (state.electionTimerSec || 60) * 1000);
      }
      const pct = Math.max(0, Math.min(100, (remainingMs / Math.max(1000, total)) * 100));
      el.timerBar.style.width = `${pct}%`;
    }
  }

  function getNoteRoles() {
    return [
      { id: 'LIBERAL', label: '🕊️ Tự do' },
      { id: 'FASCIST', label: '🦅 Phát xít' },
      { id: 'HITLER', label: '🕶️ Hitler' },
    ];
  }

  window.GameRegistry.register({
    id: 'secret-hitler',
    name: 'Secret Hitler',
    icon: '🦅',
    minPlayers: 5,
    maxPlayers: 10,
    viewId: 'view-secret-hitler',
    lobbyContainerId: 'lobby-config-secret-hitler',
    rulesContentId: 'rules-content-secret-hitler',
    rulesTabLabel: '🦅 Secret Hitler (5–10)',
    phaseDurationsMs: SH_PHASE_DURATIONS_MS,
    init,
    renderLobby,
    getStartStatus,
    renderGame,
    onStateChange,
    updateTimers,
    getNoteRoles,
  });
})();
