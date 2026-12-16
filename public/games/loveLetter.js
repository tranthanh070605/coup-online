(() => {
  'use strict';

  const { escapeHtml } = window.GameRegistry;
  const { computeSeatPositions, getOrderedOpponents, formatCountdown } = window.RoundTable;

  const LL_CARDS = {
    ASSASSIN: { id: 'ASSASSIN', value: 0, name: 'Sát Thủ', targetRule: 'NONE', needsGuess: false, shortDesc: 'Bị Lính Canh nhắm → kẻ đánh Lính Canh bị loại; bạn bỏ Sát Thủ & rút lá mới.' },
    JESTER: { id: 'JESTER', value: 0, name: 'Chú Hề', targetRule: 'OTHER_ONE', needsGuess: false, shortDesc: 'Đặt Dấu Chú Hề lên 1 người khác; nếu họ thắng vòng, bạn nhận +1 ❤️.' },
    GUARD: { id: 'GUARD', value: 1, name: 'Lính Canh', targetRule: 'OTHER_ONE', needsGuess: true, shortDesc: 'Đoán số (≠ 1) trên tay 1 người khác. Đoán đúng → loại họ.' },
    PRIEST: { id: 'PRIEST', value: 2, name: 'Linh Mục', targetRule: 'OTHER_ONE', needsGuess: false, shortDesc: 'Bí mật xem lá bài trên tay 1 người khác.' },
    CARDINAL: { id: 'CARDINAL', value: 2, name: 'Hồng Y', targetRule: 'TWO_ANY', needsGuess: false, shortDesc: 'Chọn 2 người tráo bài, rồi xem bài mới của 1 trong 2 người.' },
    BARON: { id: 'BARON', value: 3, name: 'Nam Tước', targetRule: 'OTHER_ONE', needsGuess: false, shortDesc: 'Bí mật so bài với 1 người khác; số nhỏ hơn bị loại.' },
    BARONESS: { id: 'BARONESS', value: 3, name: 'Nữ Nam Tước', targetRule: 'ONE_OR_TWO_OTHERS', needsGuess: false, shortDesc: 'Chọn 1 hoặc 2 người chơi khác và bí mật xem bài họ.' },
    HANDMAID: { id: 'HANDMAID', value: 4, name: 'Hầu Gái', targetRule: 'NONE', needsGuess: false, shortDesc: 'Miễn nhiễm mục tiêu cho đến đầu lượt tiếp theo của bạn.' },
    SYCOPHANT: { id: 'SYCOPHANT', value: 4, name: 'Kẻ Nịnh Bợ', targetRule: 'ANY_ONE', needsGuess: false, shortDesc: 'Lá kế tiếp có chọn mục tiêu bắt buộc phải nhắm vào người này.' },
    PRINCE: { id: 'PRINCE', value: 5, name: 'Hoàng Tử', targetRule: 'ANY_ONE', needsGuess: false, shortDesc: 'Chọn 1 người (có thể là mình) bỏ bài và rút lá mới.' },
    COUNT: { id: 'COUNT', value: 5, name: 'Bá Tước', targetRule: 'NONE', needsGuess: false, shortDesc: 'Mỗi lá trong chồng bỏ cộng +1 điểm khi so bài cuối vòng.' },
    KING: { id: 'KING', value: 6, name: 'Nhà Vua', targetRule: 'OTHER_ONE', needsGuess: false, shortDesc: 'Đổi lá bài trên tay với 1 người chơi khác.' },
    CONSTABLE: { id: 'CONSTABLE', value: 6, name: 'Cảnh Sát Trưởng', targetRule: 'NONE', needsGuess: false, shortDesc: 'Nếu đã nằm trong chồng bỏ khi bạn bị loại → nhận +1 ❤️.' },
    COUNTESS: { id: 'COUNTESS', value: 7, name: 'Nữ Bá Tước', targetRule: 'NONE', needsGuess: false, shortDesc: 'Bắt buộc đánh nếu cầm cùng Nhà Vua (6) hoặc Hoàng Tử (5).' },
    DOWAGER_QUEEN: { id: 'DOWAGER_QUEEN', value: 7, name: 'Thái Hậu', targetRule: 'OTHER_ONE', needsGuess: false, shortDesc: 'Bí mật so bài với 1 người khác; số cao hơn bị loại.' },
    PRINCESS: { id: 'PRINCESS', value: 8, name: 'Công Chúa', targetRule: 'NONE', needsGuess: false, shortDesc: 'Đánh hoặc bị ép bỏ lá này → bị loại ngay. Thắng Giám Mục (9).' },
    BISHOP: { id: 'BISHOP', value: 9, name: 'Giám Mục', targetRule: 'OTHER_ONE', needsGuess: true, shortDesc: 'Đoán số (≠ 1). Đúng: +1 ❤️, mục tiêu chọn giữ hoặc đổi bài.' },
  };

  const LL_CARD_LIST = Object.values(LL_CARDS).sort((a, b) => a.value - b.value || a.id.localeCompare(b.id));
  const CLASSIC_IDS = new Set(['GUARD', 'PRIEST', 'BARON', 'HANDMAID', 'PRINCE', 'KING', 'COUNTESS', 'PRINCESS']);

  const LL_PHASE_DURATIONS_MS = {
    LL_FIRST_PLAYER_PICK: 90000,
    LL_FIRST_PLAYER_RESULT: 4500,
    LL_PLAY_CARD: 90000,
    LL_RESOLVE_CARD: 25000,
    LL_ROUND_OVER: 12000,
  };

  let ctx = null;
  let fxController = null;
  let selectedCardIndex = null;
  let selectedTargetIds = [];
  let selectedGuessValue = null;
  let chatOpen = false;
  let logsOpen = false;
  let deckOpen = false;
  let unreadLogs = 0;
  let lastSeenLogId = null;
  let seenChatCount = 0;
  let chatBubblesSeeded = false;
  let justStartedFromLobby = false;
  let activeReactionTargetId = null;
  const seenBubbleMsgIds = new Set();
  const dismissedNoticeIds = new Set();

  const el = {
    stageShell: document.getElementById('ll-stage-shell'),
    fpPanel: document.getElementById('ll-fp-panel'),
    fpTitle: document.getElementById('ll-fp-title'),
    fpDesc: document.getElementById('ll-fp-desc'),
    fpControls: document.getElementById('ll-fp-controls'),
    arena: document.getElementById('ll-arena'),
    seatsLayer: document.getElementById('ll-seats-layer'),
    centerHub: document.getElementById('ll-center-hub'),
    deckCount: document.getElementById('ll-deck-count'),
    burnedStrip: document.getElementById('ll-burned-strip'),
    lastPlayedBox: document.getElementById('ll-last-played-box'),
    fxLayer: document.getElementById('ll-fx-layer'),
    privateNotices: document.getElementById('ll-private-notices'),
    resolvePanel: document.getElementById('ll-resolve-panel'),
    roundPanel: document.getElementById('ll-round-panel'),
    selfDock: document.getElementById('ll-self-dock'),
    selfName: document.getElementById('ll-self-name'),
    selfHearts: document.getElementById('ll-self-hearts'),
    selfBadges: document.getElementById('ll-self-badges'),
    turnBanner: document.getElementById('ll-turn-banner'),
    handRow: document.getElementById('ll-hand-row'),
    actionBar: document.getElementById('ll-action-bar'),

    roomCode: document.getElementById('ll-room-code'),
    roundPill: document.getElementById('ll-round-pill'),
    deckPill: document.getElementById('ll-deck-pill'),
    goalPill: document.getElementById('ll-goal-pill'),
    timerText: document.getElementById('ll-timer-text'),
    timerBar: document.getElementById('ll-timer-bar'),

    btnToggleDeck: document.getElementById('btn-ll-toggle-deck'),
    btnToggleChat: document.getElementById('btn-ll-toggle-chat'),
    chatBadge: document.getElementById('ll-chat-badge'),
    btnToggleLogs: document.getElementById('btn-ll-toggle-logs'),
    logBadge: document.getElementById('ll-log-badge'),
    btnToggleFx: document.getElementById('btn-ll-toggle-fx'),

    chatDrawer: document.getElementById('ll-chat-drawer'),
    btnCloseChat: document.getElementById('btn-ll-close-chat'),
    chatMessages: document.getElementById('ll-chat-messages'),
    chatLockNote: document.getElementById('ll-chat-lock-note'),
    chatForm: document.getElementById('ll-chat-form'),
    chatInput: document.getElementById('ll-chat-input'),
    chatSendBtn: document.getElementById('ll-chat-send-btn'),

    logDrawer: document.getElementById('ll-log-drawer'),
    btnCloseLogs: document.getElementById('btn-ll-close-logs'),
    logList: document.getElementById('ll-log-list'),

    deckDrawer: document.getElementById('ll-deck-drawer'),
    btnCloseDeck: document.getElementById('btn-ll-close-deck'),
    deckSummaryNote: document.getElementById('ll-deck-summary-note'),
    deckGrid: document.getElementById('ll-deck-grid'),

    cfgDeckGroup: document.getElementById('ll-cfg-deck-group'),
    cfgTimerGroup: document.getElementById('ll-cfg-timer-group'),
    cfgDeckSummary: document.getElementById('ll-deck-summary'),
    cfgDeckNote: document.getElementById('ll-deck-note'),
  };

  function imgSrc(cardId) {
    return `/assets/love-letter/${String(cardId).toLowerCase()}.webp`;
  }

  function renderCardHtml(card, opts = {}) {
    const def = LL_CARDS[card.id] || card;
    const extraCls = opts.extraClass ? ` ${opts.extraClass}` : '';
    const disabledAttr = opts.disabled ? ' disabled' : '';
    const tag = opts.interactive ? 'button' : 'div';
    const typeAttr = opts.interactive ? ' type="button"' : '';
    const dataAttr = opts.cardIndex !== undefined ? ` data-card-index="${opts.cardIndex}"` : '';
    return `
      <${tag}${typeAttr} class="ll-card${extraCls}"${dataAttr}${disabledAttr}>
        <span class="ll-card-val">${escapeHtml(def.value)}</span>
        <img class="ll-card-art" src="${imgSrc(def.id)}" alt="${escapeHtml(def.name)}" />
        <div class="ll-card-body">
          <div class="ll-card-name">${escapeHtml(def.name)}</div>
          <div class="ll-card-desc">${escapeHtml(def.shortDesc || '')}</div>
        </div>
      </${tag}>
    `;
  }

  function getLegalClientTargets(cardId, state) {
    const def = LL_CARDS[cardId];
    const mode = def ? def.targetRule : 'NONE';
    if (mode === 'NONE') {
      return { mode, eligibleIds: [], forcedTargetId: null, canPlayWithNoTarget: true };
    }
    const myId = state.myPlayerId;
    const others = state.players.filter((p) => p.alive && p.id !== myId && !p.protected).map((p) => p.id);
    const anySel = state.players.filter((p) => p.alive && (p.id === myId || !p.protected)).map((p) => p.id);

    let eligibleIds = [];
    let canPlayWithNoTarget = false;
    if (mode === 'OTHER_ONE' || mode === 'ONE_OR_TWO_OTHERS') {
      eligibleIds = others;
      canPlayWithNoTarget = eligibleIds.length === 0;
    } else if (mode === 'ANY_ONE') {
      eligibleIds = anySel;
      canPlayWithNoTarget = eligibleIds.length === 0;
    } else if (mode === 'TWO_ANY') {
      eligibleIds = anySel;
      canPlayWithNoTarget = eligibleIds.length < 2;
    }

    const sycId = state.sycophantTargetId;
    const forcedTargetId = sycId && !canPlayWithNoTarget && eligibleIds.includes(sycId) ? sycId : null;
    return { mode, eligibleIds, forcedTargetId, canPlayWithNoTarget };
  }

  function closeAllDrawers(except = null) {
    if (except !== 'chat') {
      chatOpen = false;
      if (el.chatDrawer) el.chatDrawer.classList.add('hidden');
    }
    if (except !== 'logs') {
      logsOpen = false;
      if (el.logDrawer) el.logDrawer.classList.add('hidden');
    }
    if (except !== 'deck') {
      deckOpen = false;
      if (el.deckDrawer) el.deckDrawer.classList.add('hidden');
    }
  }

  function closeReactionPopover() {
    activeReactionTargetId = null;
    if (el.fxLayer) {
      el.fxLayer.querySelectorAll('.seat-reaction-popover').forEach((n) => n.remove());
    }
  }

  function openReactionPopover(targetId) {
    const state = ctx.getState();
    if (!state || !state.canReact || !fxController || !el.fxLayer) return;
    if (activeReactionTargetId === targetId) {
      closeReactionPopover();
      return;
    }
    closeReactionPopover();

    const anchor = fxController.getAnchor(targetId);
    if (!anchor.el) return;
    activeReactionTargetId = targetId;

    const { x, placeBelow } = window.TableFX.clampAnchorPosition(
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
      await ctx.emitGameEvent('ll:react', { targetId, reaction: 'TRUST' });
    });

    const suspectBtn = document.createElement('button');
    suspectBtn.type = 'button';
    suspectBtn.className = 'seat-reaction-btn suspect';
    suspectBtn.textContent = '🤨 Nghi ngờ';
    suspectBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      closeReactionPopover();
      await ctx.emitGameEvent('ll:react', { targetId, reaction: 'SUSPECT' });
    });

    pop.appendChild(trustBtn);
    pop.appendChild(suspectBtn);
    el.fxLayer.appendChild(pop);
  }

  function init(pluginCtx) {
    ctx = pluginCtx;

    if (window.LoveLetterFX && el.stageShell && el.fxLayer) {
      fxController = window.LoveLetterFX.createFxController({
        arenaEl: el.arena,
        rootEl: el.stageShell,
        layerEl: el.fxLayer,
        getPlayerName: (id) => {
          const st = ctx.getState();
          return st?.players?.find((p) => p.id === id)?.name || 'Người chơi';
        },
      });
    }

    if (el.cfgDeckGroup) {
      el.cfgDeckGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-lldeck]');
        if (!btn) return;
        ctx.emitAck('lobby:updateConfig', { deckMode: btn.dataset.lldeck });
      });
    }

    if (el.cfgTimerGroup) {
      el.cfgTimerGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-lltimer]');
        if (!btn) return;
        ctx.emitAck('lobby:updateConfig', { turnTimeoutSec: Number(btn.dataset.lltimer) });
      });
    }

    if (el.btnToggleDeck) {
      el.btnToggleDeck.addEventListener('click', () => {
        const next = !deckOpen;
        closeAllDrawers(next ? 'deck' : null);
        deckOpen = next;
        if (el.deckDrawer) el.deckDrawer.classList.toggle('hidden', !deckOpen);
      });
    }
    if (el.btnCloseDeck) {
      el.btnCloseDeck.addEventListener('click', () => closeAllDrawers());
    }

    if (el.btnToggleChat) {
      el.btnToggleChat.addEventListener('click', () => {
        const next = !chatOpen;
        closeAllDrawers(next ? 'chat' : null);
        chatOpen = next;
        if (el.chatDrawer) el.chatDrawer.classList.toggle('hidden', !chatOpen);
        const st = ctx.getState();
        if (chatOpen && st?.chat?.messages) {
          seenChatCount = st.chat.messages.length;
          if (el.chatBadge) el.chatBadge.classList.add('hidden');
        }
      });
    }
    if (el.btnCloseChat) {
      el.btnCloseChat.addEventListener('click', () => closeAllDrawers());
    }

    if (el.btnToggleLogs) {
      el.btnToggleLogs.addEventListener('click', () => {
        const next = !logsOpen;
        closeAllDrawers(next ? 'logs' : null);
        logsOpen = next;
        if (el.logDrawer) el.logDrawer.classList.toggle('hidden', !logsOpen);
        if (logsOpen) {
          unreadLogs = 0;
          if (el.logBadge) el.logBadge.classList.add('hidden');
        }
      });
    }
    if (el.btnCloseLogs) {
      el.btnCloseLogs.addEventListener('click', () => closeAllDrawers());
    }

    if (el.btnToggleFx && fxController) {
      el.btnToggleFx.textContent = `✨ Hiệu ứng: ${fxController.isEnabled() ? 'Bật' : 'Tắt'}`;
      el.btnToggleFx.addEventListener('click', () => {
        const enabled = !fxController.isEnabled();
        fxController.setEnabled(enabled);
        el.btnToggleFx.textContent = `✨ Hiệu ứng: ${enabled ? 'Bật' : 'Tắt'}`;
      });
    }

    if (el.chatForm) {
      el.chatForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const text = el.chatInput.value.trim();
        if (!text) return;
        const res = await ctx.emitGameEvent('ll:chat', { text });
        if (res && res.ok) {
          el.chatInput.value = '';
        }
      });
    }

    document.addEventListener('click', (e) => {
      if (
        activeReactionTargetId &&
        !e.target.closest('.seat-reaction-popover') &&
        !e.target.closest('.ll-seat-react-btn')
      ) {
        closeReactionPopover();
      }
    });
  }

  function renderLobby(state, isHost) {
    const cfg = (state.lobbyConfigs && state.lobbyConfigs['love-letter']) || state.gameConfig || {};
    const count = state.players.length;
    const lockedTo32 = count >= 5;

    if (el.cfgDeckGroup) {
      el.cfgDeckGroup.querySelectorAll('button[data-lldeck]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.lldeck === (cfg.deckMode || 'AUTO'));
        btn.disabled = !isHost || lockedTo32;
      });
    }
    if (el.cfgTimerGroup) {
      el.cfgTimerGroup.querySelectorAll('button[data-lltimer]').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.lltimer) === Number(cfg.turnTimeoutSec || 90));
        btn.disabled = !isHost;
      });
    }
    if (el.cfgDeckSummary) {
      const size = cfg.effectiveDeckSize || (lockedTo32 ? 32 : 16);
      const goal = cfg.targetTokens || (count <= 2 ? 7 : count === 3 ? 5 : 4);
      el.cfgDeckSummary.textContent = `${size} lá • Mốc ${goal} ❤️`;
    }
    if (el.cfgDeckNote) {
      el.cfgDeckNote.textContent = lockedTo32
        ? 'Phòng 5–8 người tự động dùng đủ bộ 32 lá (17 nhân vật, 4 Trái Tim thắng).'
        : '2–4 người mặc định 16 lá (8 nhân vật); có thể bật 32 lá để chơi đầy đủ 17 nhân vật.';
    }
  }

  function getStartStatus(state, isHost) {
    const count = state.players.length;
    if (count < 2) {
      return { canStart: false, label: `Bắt đầu Love Letter (Cần thêm ${2 - count} người)` };
    }
    if (count > 8) {
      return { canStart: false, label: 'Love Letter chỉ hỗ trợ tối đa 8 người' };
    }
    if (!isHost) {
      return { canStart: false, label: 'Chờ chủ phòng bắt đầu Love Letter...' };
    }
    return { canStart: true, label: '💌 Bắt đầu Love Letter' };
  }

  function selectTargetToggle(targetId, legal) {
    if (legal.mode === 'OTHER_ONE' || legal.mode === 'ANY_ONE') {
      selectedTargetIds = [targetId];
      return;
    }
    const maxTargets = 2;
    if (selectedTargetIds.includes(targetId)) {
      if (legal.forcedTargetId === targetId) return;
      selectedTargetIds = selectedTargetIds.filter((id) => id !== targetId);
      return;
    }
    if (selectedTargetIds.length >= maxTargets) {
      if (legal.forcedTargetId && selectedTargetIds[0] === legal.forcedTargetId) {
        selectedTargetIds = [legal.forcedTargetId, targetId];
      } else {
        selectedTargetIds = [selectedTargetIds[1], targetId];
      }
      return;
    }
    selectedTargetIds.push(targetId);
  }

  function renderSeats(state) {
    el.seatsLayer.innerHTML = '';
    const opponents = getOrderedOpponents(state.players, state.myPlayerId);
    const positions = computeSeatPositions(opponents.length, { cx: 50, cy: 48, rx: 41, ry: 38 });
    const myTurn = state.phase === 'LL_PLAY_CARD' && state.activePlayerId === state.myPlayerId;
    const selectedCard =
      myTurn && selectedCardIndex !== null ? state.myState.hand[selectedCardIndex] : null;
    const legal = selectedCard ? getLegalClientTargets(selectedCard.id, state) : null;

    opponents.forEach((opp, idx) => {
      const pos = positions[idx];
      const seat = document.createElement('div');
      seat.className = 'll-seat';
      seat.style.setProperty('--seat-x', `${pos.xPct}%`);
      seat.style.setProperty('--seat-y', `${pos.yPct}%`);

      const isActive = state.activePlayerId === opp.id;
      const isTargetable = Boolean(legal && legal.eligibleIds.includes(opp.id));
      const isSelected = selectedTargetIds.includes(opp.id);

      const card = document.createElement('div');
      card.className = `ll-seat-card${isActive ? ' active-turn' : ''}${isTargetable ? ' targetable' : ''}${isSelected ? ' selected-target' : ''}${opp.alive ? '' : ' eliminated'}`;
      card.dataset.fxAnchor = opp.id;

      const badges = [];
      if (opp.protected) badges.push('<span class="ll-badge shield">🛡️ Hầu Gái</span>');
      if (opp.jesterMarked) badges.push('<span class="ll-badge jester">🎭 Chú Hề</span>');
      if (opp.sycophantMarked) badges.push('<span class="ll-badge sycophant">🎯 Nịnh Bợ</span>');
      if (!opp.alive) badges.push('<span class="ll-badge dead">💀 Loại</span>');
      if (!opp.connected) badges.push('<span class="ll-badge">Offline</span>');

      const handBacksHtml = Array.from({ length: opp.handCount || 0 })
        .map(() => '<img class="ll-mini-back" src="/assets/love-letter/card-back.webp" alt="Bài úp" />')
        .join('');

      const discardsHtml = (opp.discards || [])
        .map((d) => {
          const extra =
            d.id === 'COUNT' ? ' is-count' : d.id === 'CONSTABLE' ? ' is-constable' : '';
          return `<button type="button" class="ll-mini-discard${extra}" data-inspect-id="${escapeHtml(d.id)}" title="${escapeHtml(d.name)}">[${d.value}]</button>`;
        })
        .join('');

      card.innerHTML = `
        <div class="ll-seat-head">
          <span class="ll-seat-name">${escapeHtml(opp.name)}</span>
          <span class="ll-hearts">❤️ ${opp.tokens}</span>
        </div>
        ${badges.length ? `<div class="ll-badges">${badges.join('')}</div>` : ''}
        <div class="ll-seat-cards-row">
          <div class="ll-hand-backs">${handBacksHtml}</div>
          <div class="ll-discard-fan">${discardsHtml}</div>
        </div>
        ${state.canReact ? `<button type="button" class="ll-seat-react-btn" data-react-seat="${escapeHtml(opp.id)}" title="Biểu cảm">💬</button>` : ''}
      `;

      card.addEventListener('click', (e) => {
        const inspectBtn = e.target.closest('button[data-inspect-id]');
        if (inspectBtn) {
          e.stopPropagation();
          const def = LL_CARDS[inspectBtn.dataset.inspectId];
          if (def) ctx.showToast(`[${def.value}] ${def.name}: ${def.shortDesc}`);
          return;
        }
        const reactBtn = e.target.closest('button[data-react-seat]');
        if (reactBtn) {
          e.stopPropagation();
          openReactionPopover(opp.id);
          return;
        }
        if (isTargetable && legal) {
          selectTargetToggle(opp.id, legal);
          renderSelfDock(state);
          renderSeats(state);
        }
      });

      seat.appendChild(card);
      el.seatsLayer.appendChild(seat);
    });
  }

  function renderCenterHub(state) {
    el.deckCount.textContent = state.deckCount;

    const faceUpHtml = (state.burnedFaceUpCards || [])
      .map((c) => `<span class="ll-mini-discard" data-inspect-id="${escapeHtml(c.id)}">[${c.value}] ${escapeHtml(c.name)}</span>`)
      .join('');
    el.burnedStrip.innerHTML = `
      <div>${state.hasHiddenBurned ? '🂠 1 lá bỏ úp bí mật' : '🂠 Đã rút lá bỏ úp'}</div>
      ${faceUpHtml ? `<div class="ll-burned-faceup">${faceUpHtml}</div>` : ''}
    `;

    el.burnedStrip.querySelectorAll('span[data-inspect-id]').forEach((node) => {
      node.addEventListener('click', () => {
        const def = LL_CARDS[node.dataset.inspectId];
        if (def) ctx.showToast(`[${def.value}] ${def.name}: ${def.shortDesc}`);
      });
    });

    if (state.lastPlayed && state.lastPlayed.card) {
      const lp = state.lastPlayed;
      el.lastPlayedBox.classList.remove('hidden');
      el.lastPlayedBox.innerHTML = `
        <img class="ll-last-played-thumb" src="${imgSrc(lp.card.id)}" alt="${escapeHtml(lp.card.name)}" />
        <div class="ll-last-played-meta">
          <strong>${escapeHtml(lp.playerName)}</strong> đánh <strong>[${lp.card.value}] ${escapeHtml(lp.card.name)}</strong><br/>
          <span class="hint">${escapeHtml(lp.summary || '')}</span>
        </div>
      `;
    } else {
      el.lastPlayedBox.classList.add('hidden');
      el.lastPlayedBox.innerHTML = '';
    }
  }

  function renderPrivateNotices(state) {
    const visible = (state.privateNotices || []).filter((n) => !dismissedNoticeIds.has(n.id));
    if (visible.length === 0) {
      el.privateNotices.innerHTML = '';
      return;
    }
    el.privateNotices.innerHTML = visible
      .map(
        (n) => `
      <div class="ll-private-notice">
        <div>
          <strong>${escapeHtml(n.title)}</strong>
          <div>${n.lines.map((l) => escapeHtml(l)).join(' • ')}</div>
        </div>
        <button type="button" class="btn btn-xs btn-ghost" data-dismiss-notice="${escapeHtml(n.id)}">Ẩn</button>
      </div>
    `,
      )
      .join('');

    el.privateNotices.querySelectorAll('button[data-dismiss-notice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        dismissedNoticeIds.add(btn.dataset.dismissNotice);
        renderPrivateNotices(state);
      });
    });
  }

  function renderResolvePanel(state) {
    if (state.phase !== 'LL_RESOLVE_CARD' || !state.pendingResolve) {
      el.resolvePanel.classList.add('hidden');
      el.resolvePanel.innerHTML = '';
      return;
    }
    const pr = state.pendingResolve;
    const isMyDecision = pr.deciderId === state.myPlayerId;
    const deciderName = state.players.find((p) => p.id === pr.deciderId)?.name || 'Người chơi';

    el.resolvePanel.classList.remove('hidden');
    if (!isMyDecision) {
      el.resolvePanel.innerHTML = `<p class="hint">⏳ Đang chờ <strong>${escapeHtml(deciderName)}</strong> hoàn tất bước xử lý lá bài...</p>`;
      return;
    }

    if (pr.kind === 'PRIEST_PEEK' || pr.kind === 'BARONESS_PEEK' || pr.kind === 'CARDINAL_PEEK_SHOW') {
      const cardsHtml = (pr.revealedCards || [])
        .map(
          (rc) => `
          <div style="text-align:center">
            <div class="hint" style="margin-bottom:4px">Bài của <strong>${escapeHtml(rc.playerName)}</strong></div>
            ${renderCardHtml(rc.card)}
          </div>`,
        )
        .join('');
      el.resolvePanel.innerHTML = `
        <h3>👁️ Thông tin bí mật</h3>
        <div class="ll-peek-cards">${cardsHtml}</div>
        <button type="button" id="btn-ll-ack-peek" class="btn btn-primary">Đã xem xong</button>
      `;
      document.getElementById('btn-ll-ack-peek')?.addEventListener('click', () => {
        ctx.emitGameEvent('ll:resolveAction', { action: 'ACK' });
      });
      return;
    }

    if (pr.kind === 'CARDINAL_PEEK_PICK') {
      const picksHtml = (pr.targetIds || [])
        .map((id) => {
          const name = state.players.find((p) => p.id === id)?.name || '?';
          return `<button type="button" class="btn btn-secondary" data-peek-pick="${escapeHtml(id)}">👁️ Xem bài mới của ${escapeHtml(name)}</button>`;
        })
        .join('');
      el.resolvePanel.innerHTML = `
        <h3>⛪ Hồng Y: Chọn 1 người vừa tráo bài để xem</h3>
        <div class="ll-chip-row">${picksHtml}</div>
      `;
      el.resolvePanel.querySelectorAll('button[data-peek-pick]').forEach((btn) => {
        btn.addEventListener('click', () => {
          ctx.emitGameEvent('ll:resolveAction', { action: 'PEEK_PICK', targetId: btn.dataset.peekPick });
        });
      });
      return;
    }

    if (pr.kind === 'BISHOP_DECIDE') {
      const holdsPrincess = state.myState.hand.some((c) => c.id === 'PRINCESS');
      el.resolvePanel.innerHTML = `
        <h3>⛪ Giám Mục đã đoán đúng bài của bạn!</h3>
        <p class="hint">Bạn được chọn giữ nguyên lá bài trên tay hoặc bỏ đi rút 1 lá mới.${holdsPrincess ? ' <strong style="color:#fca5a5">CẢNH BÁO: Bạn đang cầm Công Chúa — nếu đổi bài bạn sẽ bị loại ngay!</strong>' : ''}</p>
        <div class="ll-chip-row">
          <button type="button" id="btn-ll-bishop-keep" class="btn btn-secondary">🛡️ Giữ nguyên bài</button>
          <button type="button" id="btn-ll-bishop-redraw" class="btn btn-primary">🔄 Bỏ bài &amp; Rút lá mới</button>
        </div>
      `;
      document.getElementById('btn-ll-bishop-keep')?.addEventListener('click', () => {
        ctx.emitGameEvent('ll:resolveAction', { action: 'BISHOP_KEEP' });
      });
      document.getElementById('btn-ll-bishop-redraw')?.addEventListener('click', () => {
        ctx.emitGameEvent('ll:resolveAction', { action: 'BISHOP_REDRAW' });
      });
    }
  }

  function renderRoundOrGameOverPanel(state) {
    if (state.phase !== 'LL_ROUND_OVER' && state.phase !== 'GAME_OVER') {
      el.roundPanel.classList.add('hidden');
      el.roundPanel.innerHTML = '';
      return;
    }

    el.roundPanel.classList.remove('hidden');
    const rr = state.roundResult;
    const isGameOver = state.phase === 'GAME_OVER';
    const isHost = state.hostId === state.myPlayerId;

    const scoresHtml = (rr?.scores || [])
      .map((sc) => {
        const p = state.players.find((pl) => pl.id === sc.playerId);
        const def = LL_CARDS[sc.cardId];
        const isWin = rr.winnerIds.includes(sc.playerId);
        const bonusTxt = sc.countBonus > 0 ? ` + ${sc.countBonus} Bá Tước = ${sc.effectiveValue}` : '';
        return `<li>${isWin ? '👑 ' : ''}<strong>${escapeHtml(p?.name || '?')}</strong>: [${sc.baseValue}] ${escapeHtml(def?.name || '')}${bonusTxt} (tổng bỏ: ${sc.discardSum})</li>`;
      })
      .join('');

    const standingsHtml = state.players
      .slice()
      .sort((a, b) => b.tokens - a.tokens)
      .map((p) => `<span class="ll-pick-chip">${escapeHtml(p.name)}: ❤️ ${p.tokens}/${state.targetTokens}</span>`)
      .join('');

    if (isGameOver) {
      el.roundPanel.innerHTML = `
        <h3>🏆 KẾT THÚC TRẬN ĐẤU</h3>
        <p>${escapeHtml(state.matchEndReason || '')}</p>
        ${scoresHtml ? `<ul>${scoresHtml}</ul>` : ''}
        <div class="ll-chip-row">${standingsHtml}</div>
        ${isHost ? '<button type="button" id="btn-ll-restart" class="btn btn-primary">🔄 Quay lại Sảnh chờ</button>' : '<p class="hint">Chờ chủ phòng đưa về Sảnh chờ...</p>'}
      `;
      document.getElementById('btn-ll-restart')?.addEventListener('click', () => {
        ctx.emitAck('game:restart', {});
      });
      return;
    }

    const jesterName = rr?.jesterAwardedTo ? state.players.find((p) => p.id === rr.jesterAwardedTo)?.name : null;
    const readyCount = (state.nextRoundReadyIds || []).length;
    el.roundPanel.innerHTML = `
      <h3>🌹 Tổng kết Vòng ${state.round} (${rr?.reason === 'LAST_STANDING' ? 'Sống sót cuối cùng' : 'So bài cuối vòng'})</h3>
      ${scoresHtml ? `<ul>${scoresHtml}</ul>` : ''}
      ${jesterName ? `<p class="hint">🃏 <strong>${escapeHtml(jesterName)}</strong> nhận thêm +1 ❤️ nhờ Dấu Chú Hề!</p>` : ''}
      <div class="ll-chip-row">${standingsHtml}</div>
      <button type="button" id="btn-ll-next-round" class="btn btn-primary">${isHost ? '▶️ Vào vòng tiếp theo ngay' : `✅ Sẵn sàng vòng mới (${readyCount})`}</button>
    `;
    document.getElementById('btn-ll-next-round')?.addEventListener('click', () => {
      ctx.emitGameEvent('ll:nextRound', {});
    });
  }

  function renderSelfDock(state) {
    if (el.selfDock && state.myPlayerId) {
      el.selfDock.dataset.fxAnchor = state.myPlayerId;
    }
    const me = state.players.find((p) => p.isSelf);
    el.selfName.textContent = me ? `${me.name} (Bạn)` : 'Bạn';
    el.selfHearts.textContent = `❤️ ${state.myState.tokens}/${state.targetTokens}`;

    const myBadges = [];
    if (state.myState.protected) myBadges.push('<span class="ll-badge shield">🛡️ Hầu Gái</span>');
    if (me?.jesterMarked) myBadges.push('<span class="ll-badge jester">🎭 Chú Hề</span>');
    if (me?.sycophantMarked) myBadges.push('<span class="ll-badge sycophant">🎯 Bị Nịnh Bợ</span>');
    if (!state.myState.alive) myBadges.push('<span class="ll-badge dead">💀 Đã bị loại vòng này</span>');
    el.selfBadges.innerHTML = myBadges.join('');

    const isMyTurn = state.phase === 'LL_PLAY_CARD' && state.activePlayerId === state.myPlayerId;
    const activeName = state.players.find((p) => p.id === state.activePlayerId)?.name || '';
    if (isMyTurn) {
      el.turnBanner.textContent = state.myState.mustPlayCountess
        ? '⚠️ Bắt buộc đánh Nữ Bá Tước (cầm cùng Nhà Vua / Hoàng Tử)!'
        : '✨ Tới lượt bạn — chọn 1 lá bài để đánh!';
    } else if (state.phase === 'LL_PLAY_CARD') {
      el.turnBanner.textContent = `⏳ Đang tới lượt ${activeName}...`;
    } else {
      el.turnBanner.textContent = '';
    }

    const hand = state.myState.hand || [];
    if (selectedCardIndex !== null && (selectedCardIndex >= hand.length || !isMyTurn)) {
      selectedCardIndex = null;
      selectedTargetIds = [];
      selectedGuessValue = null;
    }

    el.handRow.innerHTML = hand
      .map((card, idx) => {
        const lockedByCountess = state.myState.mustPlayCountess && card.id !== 'COUNTESS';
        const isSelected = selectedCardIndex === idx;
        return renderCardHtml(card, {
          interactive: true,
          cardIndex: idx,
          disabled: !isMyTurn || lockedByCountess,
          extraClass: `${isSelected ? 'selected' : ''}${lockedByCountess ? ' locked-out' : ''}`,
        });
      })
      .join('');

    el.handRow.querySelectorAll('button[data-card-index]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.cardIndex);
        if (selectedCardIndex !== idx) {
          selectedCardIndex = idx;
          selectedTargetIds = [];
          selectedGuessValue = null;
          const card = hand[idx];
          const legal = card ? getLegalClientTargets(card.id, state) : null;
          if (legal && legal.forcedTargetId) {
            selectedTargetIds = [legal.forcedTargetId];
          }
        } else {
          selectedCardIndex = null;
          selectedTargetIds = [];
          selectedGuessValue = null;
        }
        renderSelfDock(state);
        renderSeats(state);
      });
    });

    if (!isMyTurn || selectedCardIndex === null || !hand[selectedCardIndex]) {
      el.actionBar.classList.add('hidden');
      el.actionBar.innerHTML = '';
      return;
    }

    const card = hand[selectedCardIndex];
    const def = LL_CARDS[card.id];
    const legal = getLegalClientTargets(card.id, state);
    if (legal.forcedTargetId && !selectedTargetIds.includes(legal.forcedTargetId)) {
      selectedTargetIds = [legal.forcedTargetId];
    }

    const parts = [`<div><strong>Đánh [${card.value}] ${escapeHtml(card.name)}</strong> — <span class="hint">${escapeHtml(def.shortDesc)}</span></div>`];

    if (legal.mode !== 'NONE' && !legal.canPlayWithNoTarget) {
      if (legal.forcedTargetId) {
        const fname = state.players.find((p) => p.id === legal.forcedTargetId)?.name || '?';
        parts.push(`<div class="hint" style="color:#fed7aa">🎯 Kẻ Nịnh Bợ bắt buộc chọn: <strong>${escapeHtml(fname)}</strong></div>`);
      }
      const targetHint =
        legal.mode === 'TWO_ANY'
          ? 'Chọn đúng 2 mục tiêu:'
          : legal.mode === 'ONE_OR_TWO_OTHERS'
            ? 'Chọn 1 hoặc 2 mục tiêu:'
            : 'Chọn 1 mục tiêu:';
      const chips = legal.eligibleIds
        .map((id) => {
          const p = state.players.find((pl) => pl.id === id);
          const active = selectedTargetIds.includes(id);
          return `<button type="button" class="ll-pick-chip${active ? ' active' : ''}" data-target-chip="${escapeHtml(id)}">${escapeHtml(p?.name || '?')}${p?.isSelf ? ' (Bạn)' : ''}</button>`;
        })
        .join('');
      parts.push(`<div class="hint">${targetHint}</div><div class="ll-chip-row">${chips}</div>`);
    } else if (legal.mode !== 'NONE' && legal.canPlayWithNoTarget) {
      parts.push('<div class="hint">💨 Không có đủ mục tiêu hợp lệ — lá bài sẽ được đánh bỏ không hiệu ứng.</div>');
    }

    if (def.needsGuess && !legal.canPlayWithNoTarget) {
      const guessVals = state.deckSize === 32 ? [0, 2, 3, 4, 5, 6, 7, 8, 9] : [2, 3, 4, 5, 6, 7, 8];
      const guessChips = guessVals
        .map((v) => {
          const active = selectedGuessValue === v;
          return `<button type="button" class="ll-pick-chip${active ? ' active' : ''}" data-guess-chip="${v}">${v}</button>`;
        })
        .join('');
      parts.push(`<div class="hint">Chọn con số muốn đoán (≠ 1):</div><div class="ll-chip-row">${guessChips}</div>`);
    }

    const targetCountOk =
      legal.mode === 'NONE' ||
      legal.canPlayWithNoTarget ||
      ((legal.mode === 'OTHER_ONE' || legal.mode === 'ANY_ONE') && selectedTargetIds.length === 1) ||
      (legal.mode === 'ONE_OR_TWO_OTHERS' && selectedTargetIds.length >= 1 && selectedTargetIds.length <= 2) ||
      (legal.mode === 'TWO_ANY' && selectedTargetIds.length === 2);
    const guessOk = !def.needsGuess || legal.canPlayWithNoTarget || selectedGuessValue !== null;
    const canSubmit = targetCountOk && guessOk;

    parts.push(`<button type="button" id="btn-ll-confirm-play" class="btn btn-primary"${canSubmit ? '' : ' disabled'}>💌 Xác nhận đánh bài</button>`);

    el.actionBar.classList.remove('hidden');
    el.actionBar.innerHTML = parts.join('');

    el.actionBar.querySelectorAll('button[data-target-chip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectTargetToggle(btn.dataset.targetChip, legal);
        renderSelfDock(state);
        renderSeats(state);
      });
    });

    el.actionBar.querySelectorAll('button[data-guess-chip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedGuessValue = Number(btn.dataset.guessChip);
        renderSelfDock(state);
      });
    });

    document.getElementById('btn-ll-confirm-play')?.addEventListener('click', async () => {
      const res = await ctx.emitGameEvent('ll:playCard', {
        cardIndex: selectedCardIndex,
        targetIds: selectedTargetIds,
        guessValue: selectedGuessValue,
      });
      if (res && res.ok) {
        selectedCardIndex = null;
        selectedTargetIds = [];
        selectedGuessValue = null;
      }
    });
  }

  function renderDeckDrawer(state) {
    if (!el.deckGrid) return;
    const counts = state.revealedCounts || {};
    const totalRevealed = Object.values(counts).reduce((s, x) => s + (x.revealed || 0), 0);
    if (el.deckSummaryNote) {
      el.deckSummaryNote.textContent = `Bộ ${state.deckSize} lá • Đã lộ: ${totalRevealed} • Chưa lộ: ${state.deckSize - totalRevealed}`;
    }
    el.deckGrid.innerHTML = LL_CARD_LIST.filter((def) => counts[def.id])
      .map((def) => {
        const info = counts[def.id];
        const left = Math.max(0, info.total - info.revealed);
        return `
          <div class="ll-deck-row${left === 0 ? ' exhausted' : ''}">
            <img src="${imgSrc(def.id)}" alt="${escapeHtml(def.name)}" />
            <div style="flex:1">
              <strong>[${def.value}] ${escapeHtml(def.name)}</strong>
              <div class="hint">${escapeHtml(def.shortDesc)}</div>
            </div>
            <span class="pill-code">${left}/${info.total}</span>
          </div>
        `;
      })
      .join('');
  }

  function renderLogsAndChat(state) {
    if (el.logList) {
      const logs = state.logs || [];
      el.logList.innerHTML = logs
        .map((l) => `<li class="log-item log-${escapeHtml(l.type || 'info')}">${escapeHtml(l.text)}</li>`)
        .join('');
      const newestId = logs[0] ? logs[0].id : null;
      if (newestId && newestId !== lastSeenLogId) {
        lastSeenLogId = newestId;
        if (!logsOpen) {
          unreadLogs += 1;
          if (el.logBadge) {
            el.logBadge.textContent = String(unreadLogs);
            el.logBadge.classList.remove('hidden');
          }
        }
      }
    }

    const chat = state.chat || { messages: [], canSend: true, lockReason: null };
    const msgs = chat.messages || [];
    if (el.chatMessages) {
      el.chatMessages.innerHTML = msgs
        .map((m) =>
          m.system
            ? `<div class="chat-msg system">${escapeHtml(m.text)}</div>`
            : `<div class="chat-msg"><strong>${escapeHtml(m.senderName)}:</strong> ${escapeHtml(m.text)}</div>`,
        )
        .join('');
      el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
    }

    if (el.chatLockNote && el.chatInput && el.chatSendBtn) {
      const locked = !chat.canSend;
      el.chatInput.disabled = locked;
      el.chatSendBtn.disabled = locked;
      el.chatLockNote.classList.toggle('hidden', !locked);
      el.chatLockNote.textContent = chat.lockReason || '';
    }

    if (!chatBubblesSeeded) {
      msgs.forEach((m) => seenBubbleMsgIds.add(m.id));
      seenChatCount = msgs.length;
      chatBubblesSeeded = true;
    } else {
      msgs.forEach((m) => {
        if (seenBubbleMsgIds.has(m.id)) return;
        seenBubbleMsgIds.add(m.id);
        if (!m.system && m.senderId && m.senderId !== state.myPlayerId && fxController) {
          fxController.showSeatBubble(m.senderId, {
            text: m.text,
            senderName: m.senderName,
            tone: 'table',
            duration: 5500,
          });
        }
      });
      if (!chatOpen && msgs.length > seenChatCount) {
        const delta = msgs.length - seenChatCount;
        if (el.chatBadge) {
          el.chatBadge.textContent = String(delta);
          el.chatBadge.classList.remove('hidden');
        }
      } else {
        seenChatCount = msgs.length;
        if (el.chatBadge) el.chatBadge.classList.add('hidden');
      }
    }
  }

  function renderGame(state) {
    el.roomCode.textContent = state.code;
    el.roundPill.textContent = `💌 Vòng ${state.round}`;
    el.deckPill.textContent = `🃏 ${state.deckSize} lá`;
    el.goalPill.textContent = `❤️ Mục tiêu: ${state.targetTokens}`;

    const isFp = state.phase === 'LL_FIRST_PLAYER_PICK' || state.phase === 'LL_FIRST_PLAYER_RESULT';
    el.fpPanel.classList.toggle('hidden', !isFp);
    el.arena.classList.toggle('hidden', isFp);
    el.selfDock.classList.toggle('hidden', isFp);

    if (isFp && state.firstPlayerChallenge && window.FirstPlayerUI) {
      if (el.roundPanel) {
        el.roundPanel.classList.add('hidden');
        el.roundPanel.innerHTML = '';
      }
      if (el.resolvePanel) {
        el.resolvePanel.classList.add('hidden');
        el.resolvePanel.innerHTML = '';
      }
      if (el.privateNotices) el.privateNotices.innerHTML = '';
      window.FirstPlayerUI.renderChallengeControls({
        titleEl: el.fpTitle,
        descEl: el.fpDesc,
        controlsEl: el.fpControls,
        challenge: state.firstPlayerChallenge,
        players: state.players,
        myPlayerId: state.myPlayerId,
        isHost: state.hostId === state.myPlayerId,
        roleLabel: 'người đi đầu',
        onPick: (num) => ctx.emitGameEvent('ll:firstPlayerPick', { number: num }),
        onSkipResult: () => ctx.emitGameEvent('ll:skipFirstPlayerResult', {}),
      });
    } else {
      renderSeats(state);
      renderCenterHub(state);
      renderPrivateNotices(state);
      renderResolvePanel(state);
      renderRoundOrGameOverPanel(state);
      renderSelfDock(state);
    }

    renderDeckDrawer(state);
    renderLogsAndChat(state);

    if (fxController && !isFp) {
      const replayAll = justStartedFromLobby;
      justStartedFromLobby = false;
      fxController.enqueue(state.fxEvents, { replayAll });
    }
  }

  function onStateChange(nextState, prevPhase) {
    if (nextState.phase === 'LOBBY') {
      closeAllDrawers();
      closeReactionPopover();
      unreadLogs = 0;
      lastSeenLogId = null;
      seenChatCount = 0;
      chatBubblesSeeded = false;
      justStartedFromLobby = false;
      selectedCardIndex = null;
      selectedTargetIds = [];
      selectedGuessValue = null;
      seenBubbleMsgIds.clear();
      dismissedNoticeIds.clear();
      if (el.roundPanel) {
        el.roundPanel.classList.add('hidden');
        el.roundPanel.innerHTML = '';
      }
      if (el.resolvePanel) {
        el.resolvePanel.classList.add('hidden');
        el.resolvePanel.innerHTML = '';
      }
      if (el.privateNotices) el.privateNotices.innerHTML = '';
      if (fxController) fxController.reset();
      return;
    }
    if (prevPhase === 'LOBBY' && nextState.phase !== 'LOBBY') {
      justStartedFromLobby = true;
    }
    if (prevPhase !== nextState.phase) {
      closeReactionPopover();
      selectedCardIndex = null;
      selectedTargetIds = [];
      selectedGuessValue = null;
    }
  }

  function updateTimers(state, serverOffsetMs, timerTotalMs) {
    if (!state || !state.timerEndsAt) return;
    const remainingMs = Math.max(0, state.timerEndsAt - (Date.now() + serverOffsetMs));
    if (el.timerText) {
      el.timerText.textContent = formatCountdown(remainingMs);
    }
    if (el.timerBar) {
      let total = timerTotalMs;
      if (state.phase === 'LL_PLAY_CARD') {
        total = Math.max(1000, (state.turnTimeoutSec || 90) * 1000);
      }
      const pct = Math.max(0, Math.min(100, (remainingMs / Math.max(1000, total)) * 100));
      el.timerBar.style.width = `${pct}%`;
    }
  }

  function getNoteRoles(state) {
    const is32 = state && Number(state.deckSize) === 32;
    const list = is32 ? LL_CARD_LIST : LL_CARD_LIST.filter((c) => CLASSIC_IDS.has(c.id));
    return list.map((c) => ({ id: c.id, label: `[${c.value}] ${c.name}` }));
  }

  window.GameRegistry.register({
    id: 'love-letter',
    name: 'Love Letter',
    icon: '💌',
    minPlayers: 2,
    maxPlayers: 8,
    viewId: 'view-love-letter',
    lobbyContainerId: 'lobby-config-love-letter',
    rulesContentId: 'rules-content-love-letter',
    rulesTabLabel: '💌 Love Letter (2–8)',
    phaseDurationsMs: LL_PHASE_DURATIONS_MS,
    init,
    renderLobby,
    getStartStatus,
    renderGame,
    onStateChange,
    updateTimers,
    getNoteRoles,
  });
})();
