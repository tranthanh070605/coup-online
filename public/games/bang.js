(() => {
  'use strict';

  const { escapeHtml } = window.GameRegistry;
  const { computeSeatPositions, getOrderedOpponents, formatCountdown } = window.RoundTable;

  const BANG_ROLES = {
    SHERIFF: { id: 'SHERIFF', name: 'Cảnh sát trưởng', icon: '⭐', image: '/assets/bang/role_sheriff.svg', goal: 'Tiêu diệt Tội phạm & Kẻ phản bội.' },
    DEPUTY: { id: 'DEPUTY', name: 'Cảnh sát phó', icon: '🛡️', image: '/assets/bang/role_deputy.svg', goal: 'Bảo vệ Cảnh sát trưởng thắng.' },
    OUTLAW: { id: 'OUTLAW', name: 'Tội phạm', icon: '💀', image: '/assets/bang/role_outlaw.svg', goal: 'Hạ gục Cảnh sát trưởng.' },
    RENEGADE: { id: 'RENEGADE', name: 'Kẻ phản bội', icon: '🎭', image: '/assets/bang/role_renegade.svg', goal: 'Là người cuối cùng sống sót.' },
  };

  const BANG_CHARACTERS = {
    BART_CASSIDY: { id: 'BART_CASSIDY', name: 'Bart Cassidy', hp: 4, shortDesc: 'Mất 1 Máu → Rút 1 lá.', image: '/assets/bang/char_bart_cassidy.svg' },
    BLACK_JACK: { id: 'BLACK_JACK', name: 'Black Jack', hp: 4, shortDesc: 'Lá rút thứ 2 Đỏ (♥/♦) → Rút thêm 1 lá.', image: '/assets/bang/char_black_jack.svg' },
    CALAMITY_JANET: { id: 'CALAMITY_JANET', name: 'Calamity Janet', hp: 4, shortDesc: 'Dùng BANG! thay Trượt và ngược lại.', image: '/assets/bang/char_calamity_janet.svg' },
    EL_GRINGO: { id: 'EL_GRINGO', name: 'El Gringo', hp: 3, shortDesc: 'Bị bắn trúng → Rút 1 lá từ tay kẻ bắn.', image: '/assets/bang/char_el_gringo.svg' },
    JESSE_JONES: { id: 'JESSE_JONES', name: 'Jesse Jones', hp: 4, shortDesc: 'Lá đầu lượt được rút từ tay 1 người khác.', image: '/assets/bang/char_jesse_jones.svg' },
    JOURDONNAIS: { id: 'JOURDONNAIS', name: 'Jourdonnais', hp: 4, shortDesc: 'Có Thùng Rượu bẩm sinh (cộng dồn).', image: '/assets/bang/char_jourdonnais.svg' },
    KIT_CARLSON: { id: 'KIT_CARLSON', name: 'Kit Carlson', hp: 4, shortDesc: 'Đầu lượt xem thêm 1 lá, trả 1 lá về đầu bộ bài.', image: '/assets/bang/char_kit_carlson.svg' },
    LUCKY_DUKE: { id: 'LUCKY_DUKE', name: 'Lucky Duke', hp: 4, shortDesc: 'Phán xét (Draw!): lật 2 lá chọn 1.', image: '/assets/bang/char_lucky_duke.svg' },
    PAUL_REGRET: { id: 'PAUL_REGRET', name: 'Paul Regret', hp: 3, shortDesc: 'Người khác nhìn bạn xa thêm +1.', image: '/assets/bang/char_paul_regret.svg' },
    PEDRO_RAMIREZ: { id: 'PEDRO_RAMIREZ', name: 'Pedro Ramirez', hp: 4, shortDesc: 'Lá đầu lượt được bốc từ Chồng bỏ.', image: '/assets/bang/char_pedro_ramirez.svg' },
    ROSE_DOOLAN: { id: 'ROSE_DOOLAN', name: 'Rose Doolan', hp: 4, shortDesc: 'Nhìn mọi người gần hơn -1.', image: '/assets/bang/char_rose_doolan.svg' },
    SID_KETCHUM: { id: 'SID_KETCHUM', name: 'Sid Ketchum', hp: 4, shortDesc: 'Bỏ 2 lá trên tay → Hồi +1 Máu.', image: '/assets/bang/char_sid_ketchum.svg' },
    SLAB_THE_KILLER: { id: 'SLAB_THE_KILLER', name: 'Slab the Killer', hp: 4, shortDesc: 'Địch cần 2 lá Trượt để né BANG! của bạn.', image: '/assets/bang/char_slab_the_killer.svg' },
    SUZY_LAFAYETTE: { id: 'SUZY_LAFAYETTE', name: 'Suzy Lafayette', hp: 4, shortDesc: 'Hết sạch bài trên tay → Rút ngay 1 lá.', image: '/assets/bang/char_suzy_lafayette.svg' },
    VULTURE_SAM: { id: 'VULTURE_SAM', name: 'Vulture Sam', hp: 4, shortDesc: 'Có người gục → Cướp toàn bộ bài của họ.', image: '/assets/bang/char_vulture_sam.svg' },
    WILLY_THE_KID: { id: 'WILLY_THE_KID', name: 'Willy the Kid', hp: 4, shortDesc: 'Bắn không giới hạn BANG! mỗi lượt.', image: '/assets/bang/char_willy_the_kid.svg' },
  };

  const BANG_CARDS = {
    BANG: { id: 'BANG', name: 'BANG!', color: 'brown', needsTarget: true, shortDesc: 'Bắn 1 mục tiêu trong tầm.', image: '/assets/bang/bang.svg' },
    MISSED: { id: 'MISSED', name: 'Trượt (Missed!)', color: 'brown', needsTarget: false, shortDesc: 'Né phát đạn BANG!/Gatling.', image: '/assets/bang/missed.svg' },
    BEER: { id: 'BEER', name: 'Bia (Beer)', color: 'brown', needsTarget: false, shortDesc: 'Hồi +1 Máu (cứu mạng 0 máu).', image: '/assets/bang/beer.svg' },
    PANIC: { id: 'PANIC', name: 'Hoảng loạn (Panic!)', color: 'brown', needsTarget: true, shortDesc: 'Cướp 1 lá tầm ≤ 1.', image: '/assets/bang/panic.svg' },
    CAT_BALOU: { id: 'CAT_BALOU', name: 'Cat Balou', color: 'brown', needsTarget: true, shortDesc: 'Ép bỏ 1 lá bất kỳ.', image: '/assets/bang/cat_balou.svg' },
    STAGECOACH: { id: 'STAGECOACH', name: 'Xe Ngựa', color: 'brown', needsTarget: false, shortDesc: 'Rút 2 lá bài.', image: '/assets/bang/stagecoach.svg' },
    WELLS_FARGO: { id: 'WELLS_FARGO', name: 'Wells Fargo', color: 'brown', needsTarget: false, shortDesc: 'Rút 3 lá bài.', image: '/assets/bang/wells_fargo.svg' },
    GATLING: { id: 'GATLING', name: 'Gatling', color: 'brown', needsTarget: false, shortDesc: 'Bắn tất cả người khác.', image: '/assets/bang/gatling.svg' },
    INDIANS: { id: 'INDIANS', name: 'Da Đỏ (Indians!)', color: 'brown', needsTarget: false, shortDesc: 'Mọi người đánh BANG! hoặc mất 1 máu.', image: '/assets/bang/indians.svg' },
    DUEL: { id: 'DUEL', name: 'Đấu Tay Đôi', color: 'brown', needsTarget: true, shortDesc: 'Đấu BANG! lần lượt với 1 đối thủ.', image: '/assets/bang/duel.svg' },
    GENERAL_STORE: { id: 'GENERAL_STORE', name: 'Tiệm Tạp Hóa', color: 'brown', needsTarget: false, shortDesc: 'Mở bài chung, lần lượt chọn 1 lá.', image: '/assets/bang/general_store.svg' },
    SALOON: { id: 'SALOON', name: 'Quán Rượu', color: 'brown', needsTarget: false, shortDesc: 'Mọi người hồi +1 Máu.', image: '/assets/bang/saloon.svg' },
    VOLCANIC: { id: 'VOLCANIC', name: 'Volcanic (Tầm 1 • ∞)', color: 'blue', isWeapon: true, range: 1, needsTarget: false, shortDesc: 'Súng tầm 1, bắn ∞ BANG!/lượt.', image: '/assets/bang/volcanic.svg' },
    SCHOFIELD: { id: 'SCHOFIELD', name: 'Schofield (Tầm 2)', color: 'blue', isWeapon: true, range: 2, needsTarget: false, shortDesc: 'Súng tầm bắn 2.', image: '/assets/bang/schofield.svg' },
    REMINGTON: { id: 'REMINGTON', name: 'Remington (Tầm 3)', color: 'blue', isWeapon: true, range: 3, needsTarget: false, shortDesc: 'Súng tầm bắn 3.', image: '/assets/bang/remington.svg' },
    REV_CARABINE: { id: 'REV_CARABINE', name: 'Rev. Carabine (Tầm 4)', color: 'blue', isWeapon: true, range: 4, needsTarget: false, shortDesc: 'Súng tầm bắn 4.', image: '/assets/bang/rev_carabine.svg' },
    WINCHESTER: { id: 'WINCHESTER', name: 'Winchester (Tầm 5)', color: 'blue', isWeapon: true, range: 5, needsTarget: false, shortDesc: 'Súng tầm bắn 5.', image: '/assets/bang/winchester.svg' },
    BARREL: { id: 'BARREL', name: 'Thùng Rượu', color: 'blue', needsTarget: false, shortDesc: 'Lật ♥ để né đạn.', image: '/assets/bang/barrel.svg' },
    MUSTANG: { id: 'MUSTANG', name: 'Ngựa Mustang', color: 'blue', needsTarget: false, shortDesc: 'Người khác nhìn bạn +1 khoảng cách.', image: '/assets/bang/mustang.svg' },
    SCOPE: { id: 'SCOPE', name: 'Ống Nhòm', color: 'blue', needsTarget: false, shortDesc: 'Nhìn người khác -1 khoảng cách.', image: '/assets/bang/scope.svg' },
    JAIL: { id: 'JAIL', name: 'Nhà Tù (Jail)', color: 'blue', needsTarget: true, shortDesc: 'Khóa lượt 1 người trừ Sheriff.', image: '/assets/bang/jail.svg' },
    DYNAMITE: { id: 'DYNAMITE', name: 'Thuốc Nổ', color: 'blue', needsTarget: false, shortDesc: '2–9 ♠ nổ -3 máu! Không thì chuyền.', image: '/assets/bang/dynamite.svg' },
  };

  const BANG_PHASE_DURATIONS_MS = {
    BANG_CHAR_SELECT: 35000,
    BANG_DRAW_CHOICE: 22000,
    BANG_PLAY: 60000,
    BANG_REACT: 22000,
    BANG_DISCARD: 25000,
  };

  let ctx = null;
  let fxController = null;
  let selectedCardUid = null;
  let selectedTargetId = null;
  let selectedTargetZone = 'hand';
  let selectedEquipUid = null;
  let multiMode = null; // null | 'SID_HEAL' | 'HOUSE_EXCHANGE' | 'EXCESS_DISCARD'
  let multiSelectedUids = [];
  let rolePeekVisible = false;
  let chatOpen = false;
  let logsOpen = false;
  let unreadLogs = 0;
  let lastSeenLogId = null;
  let seenChatCount = 0;
  let chatBubblesSeeded = false;
  let justStartedFromLobby = false;
  let activeReactionTargetId = null;
  const seenBubbleMsgIds = new Set();

  const el = {};

  function cacheElements() {
    Object.assign(el, {
      stageShell: document.getElementById('bang-stage-shell'),
      arena: document.getElementById('bang-arena'),
      seatsLayer: document.getElementById('bang-seats-layer'),
      centerHub: document.getElementById('bang-center-hub'),
      deckCount: document.getElementById('bang-deck-count'),
      discardImg: document.getElementById('bang-discard-img'),
      discardBadge: document.getElementById('bang-discard-badge'),
      centerStatus: document.getElementById('bang-center-status'),
      fxLayer: document.getElementById('bang-fx-layer'),
      panel: document.getElementById('bang-panel'),
      selfDock: document.getElementById('bang-self-dock'),
      selfHeader: document.getElementById('bang-self-header'),
      turnBanner: document.getElementById('bang-turn-banner'),
      handRow: document.getElementById('bang-hand-row'),
      actionBar: document.getElementById('bang-action-bar'),

      roomCode: document.getElementById('bang-room-code'),
      modePill: document.getElementById('bang-mode-pill'),
      deckPill: document.getElementById('bang-deck-pill'),
      timerText: document.getElementById('bang-timer-text'),
      timerBar: document.getElementById('bang-timer-bar'),

      btnToggleChat: document.getElementById('btn-bang-toggle-chat'),
      chatBadge: document.getElementById('bang-chat-badge'),
      btnToggleLogs: document.getElementById('btn-bang-toggle-logs'),
      logBadge: document.getElementById('bang-log-badge'),
      btnToggleFx: document.getElementById('btn-bang-toggle-fx'),

      chatDrawer: document.getElementById('bang-chat-drawer'),
      btnCloseChat: document.getElementById('btn-bang-close-chat'),
      chatMessages: document.getElementById('bang-chat-messages'),
      chatForm: document.getElementById('bang-chat-form'),
      chatInput: document.getElementById('bang-chat-input'),

      logDrawer: document.getElementById('bang-log-drawer'),
      btnCloseLogs: document.getElementById('btn-bang-close-logs'),
      logList: document.getElementById('bang-log-list'),
    });
  }

  function suitLabel(suit) {
    if (suit === 'H') return '♥';
    if (suit === 'D') return '♦';
    if (suit === 'S') return '♠';
    if (suit === 'C') return '♣';
    return '';
  }

  function isRedSuitChar(suit) {
    return suit === 'H' || suit === 'D';
  }

  function formatBulletsHtml(hp, maxHp) {
    const safeMax = Math.max(0, Number(maxHp) || 0);
    const safeHp = Math.max(0, Number(hp) || 0);
    let html = '<span class="bg-bullets" title="Máu hiện tại">';
    for (let i = 0; i < safeMax; i += 1) {
      html += `<span class="bg-bullet${i < safeHp ? '' : ' empty'}"></span>`;
    }
    html += ` <strong style="margin-left:3px;color:#fde68a;font-size:0.72rem">${safeHp}/${safeMax}</strong></span>`;
    return html;
  }

  function closeAllDrawers() {
    chatOpen = false;
    logsOpen = false;
    if (el.chatDrawer) el.chatDrawer.classList.add('hidden');
    if (el.logDrawer) el.logDrawer.classList.add('hidden');
  }

  function closeReactionPopover() {
    activeReactionTargetId = null;
    if (el.seatsLayer) {
      el.seatsLayer.querySelectorAll('.seat-react-popover').forEach((p) => p.remove());
    }
  }

  function getValidTargetsForCard(state, cardObj) {
    if (!state || !cardObj) return [];
    const me = state.players.find((p) => p.isSelf);
    if (!me) return [];
    const effectiveCardId =
      cardObj.cardId === 'MISSED' && state.useCharacters && me.characterId === 'CALAMITY_JANET'
        ? 'BANG'
        : cardObj.cardId;

    const others = state.players.filter((p) => !p.isSelf && p.alive);
    if (effectiveCardId === 'BANG') {
      return others.filter((p) => p.distanceFromMe !== null && p.distanceFromMe <= me.weaponRange);
    }
    if (effectiveCardId === 'PANIC') {
      return others.filter(
        (p) =>
          p.distanceFromMe !== null &&
          p.distanceFromMe <= 1 &&
          (p.handCount > 0 || (p.equipment && p.equipment.length > 0)),
      );
    }
    if (effectiveCardId === 'CAT_BALOU') {
      return others.filter((p) => p.handCount > 0 || (p.equipment && p.equipment.length > 0));
    }
    if (effectiveCardId === 'DUEL') {
      return others;
    }
    if (effectiveCardId === 'JAIL') {
      return others.filter(
        (p) => p.id !== state.sheriffId && !(p.equipment || []).some((e) => e.cardId === 'JAIL'),
      );
    }
    return [];
  }

  function renderCardTile(cardObj, { selected = false, disabled = false, showSuit = true } = {}) {
    const def = BANG_CARDS[cardObj.cardId] || {
      name: cardObj.cardId,
      color: 'brown',
      shortDesc: '',
      image: '/assets/bang/card-back.svg',
    };
    const red = isRedSuitChar(cardObj.suit);
    return `
      <button type="button" class="bg-card ${def.color === 'blue' ? 'blue' : ''}${selected ? ' selected' : ''}${disabled ? ' disabled' : ''}" data-bg-carduid="${escapeHtml(cardObj.uid)}">
        <div class="bg-card-art">
          <img src="${escapeHtml(def.image)}" alt="${escapeHtml(def.name)}" />
          ${showSuit && cardObj.rank ? `<span class="bg-suit-badge${red ? ' red' : ''}">${escapeHtml(cardObj.rank)}${suitLabel(cardObj.suit)}</span>` : ''}
        </div>
        <div class="bg-card-name">${escapeHtml(def.name)}</div>
        <div class="bg-card-desc">${escapeHtml(def.shortDesc)}</div>
      </button>
    `;
  }

  function init(pluginCtx) {
    ctx = pluginCtx;
    cacheElements();

    // Lobby controls
    const ruleGroup = document.getElementById('bang-cfg-rulemode-group');
    if (ruleGroup) {
      ruleGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-bangrulemode]');
        if (!btn) return;
        ctx.emitAck('lobby:updateConfig', { ruleMode: btn.dataset.bangrulemode });
      });
    }

    const charGroup = document.getElementById('bang-cfg-chars-group');
    if (charGroup) {
      charGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-bangchars]');
        if (!btn) return;
        ctx.emitAck('lobby:updateConfig', { useCharacters: btn.dataset.bangchars === 'true' });
      });
    }

    const timerGroup = document.getElementById('bang-cfg-timer-group');
    if (timerGroup) {
      timerGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-bangtimer]');
        if (!btn) return;
        ctx.emitAck('lobby:updateConfig', { turnTimeSec: Number(btn.dataset.bangtimer) });
      });
    }

    // FX controller
    if (window.BangFX && el.arena && el.fxLayer) {
      fxController = window.BangFX.createFxController({
        arenaEl: el.arena,
        rootEl: el.stageShell,
        layerEl: el.fxLayer,
        getPlayerName: (id) => {
          const st = ctx.getState();
          const p = st && st.players ? st.players.find((x) => x.id === id) : null;
          return p ? p.name : 'Người chơi';
        },
      });
      fxController.setEnabled(fxController.loadPreference());
      if (el.btnToggleFx) {
        el.btnToggleFx.textContent = fxController.isEnabled() ? '✨ Hiệu ứng: Bật' : '✨ Hiệu ứng: Tắt';
        el.btnToggleFx.addEventListener('click', () => {
          const next = !fxController.isEnabled();
          fxController.setEnabled(next);
          el.btnToggleFx.textContent = next ? '✨ Hiệu ứng: Bật' : '✨ Hiệu ứng: Tắt';
        });
      }
    }

    if (el.btnToggleChat) {
      el.btnToggleChat.addEventListener('click', () => {
        chatOpen = !chatOpen;
        if (chatOpen) logsOpen = false;
        if (el.chatDrawer) el.chatDrawer.classList.toggle('hidden', !chatOpen);
        if (el.logDrawer) el.logDrawer.classList.add('hidden');
        if (chatOpen && el.chatBadge) {
          el.chatBadge.textContent = '0';
          el.chatBadge.classList.add('hidden');
        }
      });
    }

    if (el.btnCloseChat) {
      el.btnCloseChat.addEventListener('click', () => {
        chatOpen = false;
        if (el.chatDrawer) el.chatDrawer.classList.add('hidden');
      });
    }

    if (el.btnToggleLogs) {
      el.btnToggleLogs.addEventListener('click', () => {
        logsOpen = !logsOpen;
        if (logsOpen) chatOpen = false;
        if (el.logDrawer) el.logDrawer.classList.toggle('hidden', !logsOpen);
        if (el.chatDrawer) el.chatDrawer.classList.add('hidden');
        if (logsOpen && el.logBadge) {
          unreadLogs = 0;
          el.logBadge.textContent = '0';
          el.logBadge.classList.add('hidden');
        }
      });
    }

    if (el.btnCloseLogs) {
      el.btnCloseLogs.addEventListener('click', () => {
        logsOpen = false;
        if (el.logDrawer) el.logDrawer.classList.add('hidden');
      });
    }

    if (el.chatForm) {
      el.chatForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = (el.chatInput.value || '').trim();
        if (!text) return;
        ctx.emitGameEvent('bang:chat', { text }).then((res) => {
          if (res && res.ok) el.chatInput.value = '';
        });
      });
    }

    document.addEventListener('click', (e) => {
      if (
        activeReactionTargetId &&
        !e.target.closest('.seat-react-popover') &&
        !e.target.closest('[data-bg-reactopen]')
      ) {
        closeReactionPopover();
      }
    });
  }

  function renderLobby(state, isHost) {
    const cfg = state.lobbyConfigs?.bang || {
      ruleMode: 'classic',
      useCharacters: true,
      turnTimeSec: 60,
    };

    const ruleGroup = document.getElementById('bang-cfg-rulemode-group');
    if (ruleGroup) {
      ruleGroup.querySelectorAll('button[data-bangrulemode]').forEach((b) => {
        b.classList.toggle('active', b.dataset.bangrulemode === cfg.ruleMode);
        b.disabled = !isHost;
      });
    }

    const summaryEl = document.getElementById('bang-cfg-rule-summary');
    if (summaryEl) {
      summaryEl.innerHTML =
        cfg.ruleMode === 'house'
          ? '🔥 <strong>Luật Nhà (Cao Bồi Máu Lửa):</strong> Đầu lượt rút <strong>3 lá</strong> • Bắn tối đa <strong>2 BANG!/lượt</strong> • <strong>Bia</strong> vẫn cứu &amp; hồi máu khi còn 2 người • Hạ Tội phạm: <strong>+3 lá &amp; +1 Máu</strong> • Có <strong>Đổi bài 2→1</strong> (1 lần/lượt).'
          : '🤠 <strong>Chuẩn (Truyền thống):</strong> Đầu lượt rút <strong>2 lá</strong> • Tối đa <strong>1 BANG!/lượt</strong> (trừ Volcanic / Willy the Kid) • <strong>Bia</strong> vô hiệu khi chỉ còn 2 người • Hạ Tội phạm: <strong>+3 lá</strong>.';
    }

    const charGroup = document.getElementById('bang-cfg-chars-group');
    if (charGroup) {
      charGroup.querySelectorAll('button[data-bangchars]').forEach((b) => {
        b.classList.toggle('active', (b.dataset.bangchars === 'true') === Boolean(cfg.useCharacters));
        b.disabled = !isHost;
      });
    }

    const timerGroup = document.getElementById('bang-cfg-timer-group');
    if (timerGroup) {
      timerGroup.querySelectorAll('button[data-bangtimer]').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.bangtimer) === Number(cfg.turnTimeSec));
        b.disabled = !isHost;
      });
    }

    const rolesPreview = document.getElementById('bang-cfg-roles-preview');
    if (rolesPreview) {
      const n = state.players.length;
      const distMap = {
        4: '⭐ 1 Cảnh sát trưởng • 💀 2 Tội phạm • 🎭 1 Kẻ phản bội',
        5: '⭐ 1 CST • 🛡️ 1 Cảnh sát phó • 💀 2 Tội phạm • 🎭 1 Kẻ phản bội',
        6: '⭐ 1 CST • 🛡️ 1 Cảnh sát phó • 💀 3 Tội phạm • 🎭 1 Kẻ phản bội',
        7: '⭐ 1 CST • 🛡️ 2 Cảnh sát phó • 💀 3 Tội phạm • 🎭 1 Kẻ phản bội',
      };
      rolesPreview.textContent = distMap[n]
        ? `Phân vai cho ${n} người: ${distMap[n]}`
        : `Cần 4–7 người chơi để chia vai chuẩn (hiện có ${n} người).`;
    }
  }

  function getStartStatus(state, isHost) {
    const n = state.players.length;
    if (!isHost) {
      return { canStart: false, label: 'Chờ chủ phòng bắt đầu' };
    }
    if (n < 4) {
      return { canStart: false, label: `Cần tối thiểu 4 người (thiếu ${4 - n})` };
    }
    if (n > 7) {
      return { canStart: false, label: 'BANG! hỗ trợ tối đa 7 người' };
    }
    return { canStart: true, label: '🤠 Bắt đầu ván BANG!' };
  }

  function renderSeats(state) {
    if (!el.seatsLayer) return;
    const me = state.players.find((p) => p.isSelf);
    const opponents = getOrderedOpponents(state.players, state.myPlayerId);
    const positions = computeSeatPositions(opponents.length, { cx: 50, cy: 48, rx: 41.5, ry: 37.5 });

    const mySelectedCard =
      state.phase === 'BANG_PLAY' &&
      state.activeTurnId === state.myPlayerId &&
      selectedCardUid &&
      me
        ? me.hand.find((c) => c.uid === selectedCardUid)
        : null;
    const validTargetIds = new Set(getValidTargetsForCard(state, mySelectedCard).map((p) => p.id));
    const canPickEquip =
      mySelectedCard && (mySelectedCard.cardId === 'PANIC' || mySelectedCard.cardId === 'CAT_BALOU');

    el.seatsLayer.innerHTML = '';

    opponents.forEach((p, idx) => {
      const pos = positions[idx] || { xPct: 50, yPct: 18 };
      const seat = document.createElement('div');
      seat.className = 'bg-seat';
      seat.style.setProperty('--seat-x', `${pos.xPct}%`);
      seat.style.setProperty('--seat-y', `${pos.yPct}%`);

      const isActiveTurn = state.activeTurnId === p.id && state.phase !== 'GAME_OVER';
      const isTargetable = validTargetIds.has(p.id);
      const isSelectedTarget = selectedTargetId === p.id;
      const inRange =
        me && me.alive && p.alive && p.distanceFromMe !== null && p.distanceFromMe <= me.weaponRange;
      const charDef = p.characterId ? BANG_CHARACTERS[p.characterId] : null;
      const avatarSrc = charDef ? charDef.image : '/assets/bang/card-back.svg';

      const roleBadge = p.role
        ? `<span class="bg-badge${p.role === 'SHERIFF' ? ' sheriff' : ''}">${BANG_ROLES[p.role].icon} ${escapeHtml(BANG_ROLES[p.role].name)}</span>`
        : '';

      const equipBadges = (p.equipment || [])
        .map((eq) => {
          const def = BANG_CARDS[eq.cardId];
          const extraCls =
            eq.cardId === 'JAIL' ? ' jail' : eq.cardId === 'DYNAMITE' ? ' dynamite' : '';
          const isEqSel =
            isSelectedTarget && selectedTargetZone === 'equip' && selectedEquipUid === eq.uid;
          return `<button type="button" class="bg-badge equip-btn${extraCls}${isEqSel ? ' selected' : ''}" data-bg-equip-owner="${escapeHtml(p.id)}" data-bg-equip-uid="${escapeHtml(eq.uid)}" title="${escapeHtml(def ? def.shortDesc : eq.cardId)}">${escapeHtml(def ? def.name : eq.cardId)}</button>`;
        })
        .join('');

      const distPill =
        p.alive && p.distanceFromMe !== null
          ? `<span class="bg-dist-pill${inRange ? ' hit' : ''}">📏 ${p.distanceFromMe}</span>`
          : '';

      seat.innerHTML = `
        <div class="bg-seat-card${isActiveTurn ? ' active-turn' : ''}${inRange ? ' in-range' : ''}${isTargetable ? ' targetable' : ''}${isSelectedTarget ? ' selected-target' : ''}${!p.alive ? ' eliminated' : ''}" data-fx-anchor="${escapeHtml(p.id)}" data-bg-seatid="${escapeHtml(p.id)}">
          ${me && me.alive && state.phase !== 'GAME_OVER' ? `<button type="button" class="bg-seat-react-btn" data-bg-reactopen="${escapeHtml(p.id)}" title="Thả biểu cảm">💬</button>` : ''}
          <div class="bg-seat-head">
            <div class="bg-seat-ident">
              <img class="bg-seat-avatar" src="${escapeHtml(avatarSrc)}" alt="" />
              <div class="bg-seat-name-col">
                <div class="bg-seat-name">${escapeHtml(p.name)}${!p.connected ? ' (Mất mạng)' : ''}</div>
                <div class="bg-seat-char" title="${escapeHtml(charDef ? charDef.shortDesc : 'Cao bồi cơ bản')}">${escapeHtml(charDef ? charDef.name : 'Cao bồi')}</div>
              </div>
            </div>
          </div>
          <div class="bg-hp-row">
            ${formatBulletsHtml(p.hp, p.maxHp)}
            ${distPill}
          </div>
          <div class="bg-badges">
            ${roleBadge}
            <span class="bg-badge">🃏 ${p.handCount} lá</span>
            <span class="bg-badge">🔫 Tầm ${p.weaponRange}</span>
            ${!p.alive ? '<span class="bg-badge dead">💀 Đã gục</span>' : ''}
            ${equipBadges}
          </div>
        </div>
      `;

      const cardEl = seat.querySelector('.bg-seat-card');
      cardEl.addEventListener('click', (e) => {
        const reactBtn = e.target.closest('[data-bg-reactopen]');
        if (reactBtn) {
          e.stopPropagation();
          if (activeReactionTargetId === p.id) {
            closeReactionPopover();
          } else {
            activeReactionTargetId = p.id;
            renderSeats(ctx.getState());
          }
          return;
        }
        const eqBtn = e.target.closest('[data-bg-equip-uid]');
        if (eqBtn && canPickEquip && isTargetable) {
          e.stopPropagation();
          selectedTargetId = p.id;
          selectedTargetZone = 'equip';
          selectedEquipUid = eqBtn.dataset.bgEquipUid;
          renderGame(ctx.getState());
          return;
        }
        if (isTargetable) {
          selectedTargetId = p.id;
          selectedTargetZone = 'hand';
          selectedEquipUid = null;
          renderGame(ctx.getState());
        }
      });

      if (activeReactionTargetId === p.id) {
        const pop = document.createElement('div');
        pop.className = 'seat-react-popover';
        pop.innerHTML = `
          <button type="button" class="seat-react-chip" data-react="TRUST">👍 Phe ta</button>
          <button type="button" class="seat-react-chip" data-react="SUSPECT">🤨 Nghi ngờ</button>
          <button type="button" class="seat-react-chip" data-react="SHOOT">🎯 Bắn!</button>
        `;
        pop.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const btn = ev.target.closest('[data-react]');
          if (!btn) return;
          ctx.emitGameEvent('bang:seatReact', { targetId: p.id, reaction: btn.dataset.react });
          closeReactionPopover();
        });
        seat.appendChild(pop);
      }

      el.seatsLayer.appendChild(seat);
    });
  }

  function renderCenterHub(state) {
    if (el.deckCount) el.deckCount.textContent = `${state.deckCount} lá`;
    if (el.discardImg) {
      const top = state.topDiscard;
      const def = top ? BANG_CARDS[top.cardId] : null;
      el.discardImg.src = def ? def.image : '/assets/bang/card-back.svg';
    }
    if (el.discardBadge) {
      const top = state.topDiscard;
      if (top) {
        el.discardBadge.textContent = `${top.rank}${suitLabel(top.suit)}`;
        el.discardBadge.classList.toggle('red', isRedSuitChar(top.suit));
        el.discardBadge.classList.remove('hidden');
      } else {
        el.discardBadge.classList.add('hidden');
      }
    }
    if (el.centerStatus) {
      const activeP = state.players.find((p) => p.id === state.activeTurnId);
      const verdict = state.lastDrawCheck;
      const verdictHtml = verdict
        ? `<div class="bg-verdict-chip">Phán xét (${escapeHtml((state.players.find((p) => p.id === verdict.playerId) || {}).name || '')}): <strong>${escapeHtml(verdict.card.rank)}${suitLabel(verdict.card.suit)}</strong></div>`
        : '';
      const queueHtml =
        state.multiQueueCount > 0
          ? `<div class="bg-verdict-chip">⏳ Còn ${state.multiQueueCount} người chờ xử lý</div>`
          : '';
      el.centerStatus.innerHTML = `
        <div><strong>Lượt ${state.turnNumber || 1}:</strong> ${escapeHtml(activeP ? activeP.name : '---')}</div>
        <div class="hint">Chồng bỏ: ${state.discardCount} lá</div>
        ${verdictHtml}
        ${queueHtml}
      `;
    }
  }

  function renderContextualPanel(state) {
    if (!el.panel) return;
    const me = state.players.find((p) => p.isSelf);
    const pending = state.pending;

    // 1. Character selection
    if (state.phase === 'BANG_CHAR_SELECT') {
      const myRole = me && me.role ? BANG_ROLES[me.role] : null;
      const roleHtml = myRole
        ? `
          <div class="bg-role-reveal-box">
            <img src="${escapeHtml(myRole.image)}" alt="${escapeHtml(myRole.name)}" />
            <div>
              <div><strong>Vai trò bí mật của bạn: ${myRole.icon} ${escapeHtml(myRole.name)}</strong></div>
              <div class="hint">${escapeHtml(myRole.goal)}</div>
            </div>
          </div>
        `
        : '';

      if (me && me.charConfirmed) {
        el.panel.innerHTML = `
          ${roleHtml}
          <div>✅ Bạn đã chọn nhân vật <strong>${escapeHtml((BANG_CHARACTERS[me.characterId] || {}).name || '')}</strong>. Đang chờ người chơi khác...</div>
        `;
      } else {
        const choicesHtml = (state.myCharChoices || [])
          .map((cid) => {
            const c = BANG_CHARACTERS[cid];
            if (!c) return '';
            const bonusHp = me && me.role === 'SHERIFF' ? ' (+1 ⭐)' : '';
            return `
              <button type="button" class="bg-char-option" data-bg-pickchar="${escapeHtml(cid)}">
                <img src="${escapeHtml(c.image)}" alt="${escapeHtml(c.name)}" />
                <div>
                  <div><strong>${escapeHtml(c.name)}</strong> • ❤️ ${c.hp}${bonusHp} Máu</div>
                  <div class="hint" style="margin-top:4px">${escapeHtml(c.shortDesc)}</div>
                </div>
              </button>
            `;
          })
          .join('');
        el.panel.innerHTML = `
          ${roleHtml}
          <div><strong>Chọn 1 trong 2 nhân vật khởi đầu:</strong></div>
          <div class="bg-char-grid">${choicesHtml}</div>
        `;
        el.panel.querySelectorAll('[data-bg-pickchar]').forEach((btn) => {
          btn.addEventListener('click', () => {
            ctx.emitGameEvent('bang:pickCharacter', { characterId: btn.dataset.bgPickchar });
          });
        });
      }
      el.panel.classList.remove('hidden');
      return;
    }

    // 2. Draw choice (Jesse Jones / Pedro Ramirez / Kit Carlson)
    if (state.phase === 'BANG_DRAW_CHOICE' && pending) {
      const isMine = pending.responderId === state.myPlayerId;
      const responderName = (state.players.find((p) => p.id === pending.responderId) || {}).name || '';
      if (!isMine) {
        el.panel.innerHTML = `<div>⏳ Đang chờ <strong>${escapeHtml(responderName)}</strong> chọn cách rút bài đầu lượt...</div>`;
        el.panel.classList.remove('hidden');
        return;
      }

      if (pending.kind === 'JESSE_JONES_DRAW') {
        const targets = state.players.filter((p) => !p.isSelf && p.alive && p.handCount > 0);
        el.panel.innerHTML = `
          <div><strong>🃏 Kỹ năng Jesse Jones:</strong> Chọn rút lá đầu tiên từ tay đối thủ, hoặc rút đủ từ bộ bài.</div>
          <div class="bg-chip-row">
            <button type="button" class="btn btn-sm btn-secondary" data-bg-jesse-deck>🎴 Rút từ Bộ bài</button>
            ${targets
              .map(
                (t) =>
                  `<button type="button" class="btn btn-sm btn-primary" data-bg-jesse-target="${escapeHtml(t.id)}">🤏 Rút từ ${escapeHtml(t.name)} (${t.handCount} lá)</button>`,
              )
              .join('')}
          </div>
        `;
        el.panel.querySelector('[data-bg-jesse-deck]').addEventListener('click', () => {
          ctx.emitGameEvent('bang:drawChoice', { source: 'deck' });
        });
        el.panel.querySelectorAll('[data-bg-jesse-target]').forEach((btn) => {
          btn.addEventListener('click', () => {
            ctx.emitGameEvent('bang:drawChoice', { source: 'target', targetId: btn.dataset.bgJesseTarget });
          });
        });
        el.panel.classList.remove('hidden');
        return;
      }

      if (pending.kind === 'PEDRO_RAMIREZ_DRAW') {
        const top = pending.topDiscard;
        const topDef = top ? BANG_CARDS[top.cardId] : null;
        el.panel.innerHTML = `
          <div><strong>🃏 Kỹ năng Pedro Ramirez:</strong> Lấy lá trên cùng Chồng bỏ hay rút từ Bộ bài?</div>
          <div class="bg-chip-row">
            <button type="button" class="btn btn-sm btn-primary" data-bg-pedro="discard">♻️ Lấy ${escapeHtml(topDef ? topDef.name : 'Chồng bỏ')}</button>
            <button type="button" class="btn btn-sm btn-secondary" data-bg-pedro="deck">🎴 Rút từ Bộ bài</button>
          </div>
        `;
        el.panel.querySelectorAll('[data-bg-pedro]').forEach((btn) => {
          btn.addEventListener('click', () => {
            ctx.emitGameEvent('bang:drawChoice', { source: btn.dataset.bgPedro });
          });
        });
        el.panel.classList.remove('hidden');
        return;
      }

      if (pending.kind === 'KIT_CARLSON_PICK') {
        el.panel.innerHTML = `
          <div><strong>🔭 Kỹ năng Kit Carlson:</strong> Bấm chọn <strong>1 lá để TRẢ LẠI</strong> đầu bộ bài (bạn giữ các lá còn lại).</div>
          <div class="bg-hand-row">
            ${(pending.kitCards || []).map((c) => renderCardTile(c)).join('')}
          </div>
        `;
        el.panel.querySelectorAll('[data-bg-carduid]').forEach((btn) => {
          btn.addEventListener('click', () => {
            ctx.emitGameEvent('bang:drawChoice', { returnCardUid: btn.dataset.bgCarduid });
          });
        });
        el.panel.classList.remove('hidden');
        return;
      }
    }

    // 3. Reaction phase
    if (state.phase === 'BANG_REACT' && pending) {
      const isMine = pending.responderId === state.myPlayerId;
      const responderName = (state.players.find((p) => p.id === pending.responderId) || {}).name || '';
      if (!isMine) {
        const labelMap = {
          DEFEND_BANG: 'phòng thủ phát đạn BANG!',
          DEFEND_INDIANS: 'đối phó Tộc Da Đỏ',
          DEFEND_DUEL: 'đáp trả Đấu Tay Đôi',
          SAVE_BEER: 'uống Bia cứu mạng',
          GENERAL_STORE_PICK: 'chọn bài từ Tiệm Tạp Hóa',
          LUCKY_DRAW_PICK: 'chọn lá phán xét (Lucky Duke)',
        };
        el.panel.innerHTML = `<div>⏳ Đang chờ <strong>${escapeHtml(responderName)}</strong> ${labelMap[pending.kind] || 'xử lý'}...</div>`;
        el.panel.classList.remove('hidden');
        return;
      }

      if (pending.kind === 'LUCKY_DRAW_PICK') {
        el.panel.innerHTML = `
          <div><strong>🍀 Kỹ năng Lucky Duke:</strong> Chọn 1 trong 2 lá làm kết quả Phán xét (${escapeHtml(pending.purpose || '')}).</div>
          <div class="bg-hand-row">
            ${(pending.luckyCards || [])
              .map((c, idx) =>
                renderCardTile(c).replace('data-bg-carduid=', `data-bg-luckyidx="${idx}" data-bg-carduid=`),
              )
              .join('')}
          </div>
        `;
        el.panel.querySelectorAll('[data-bg-luckyidx]').forEach((btn) => {
          btn.addEventListener('click', () => {
            ctx.emitGameEvent('bang:react', { action: 'PICK_LUCKY', index: Number(btn.dataset.bgLuckyidx) });
          });
        });
        el.panel.classList.remove('hidden');
        return;
      }

      if (pending.kind === 'GENERAL_STORE_PICK') {
        el.panel.innerHTML = `
          <div><strong>🏪 Tiệm Tạp Hóa:</strong> Chọn 1 lá bài để thêm vào tay bạn:</div>
          <div class="bg-hand-row">
            ${(pending.storeCards || []).map((c) => renderCardTile(c)).join('')}
          </div>
        `;
        el.panel.querySelectorAll('[data-bg-carduid]').forEach((btn) => {
          btn.addEventListener('click', () => {
            ctx.emitGameEvent('bang:react', { action: 'PICK_STORE', cardUid: btn.dataset.bgCarduid });
          });
        });
        el.panel.classList.remove('hidden');
        return;
      }

      if (pending.kind === 'SAVE_BEER') {
        const beers = (me?.hand || []).filter((c) => c.cardId === 'BEER');
        el.panel.innerHTML = `
          <div><strong>🍺 Nguy cấp (${me.hp} Máu)!</strong> Dùng ${pending.neededBeers} lá Bia để hồi lên 1 Máu cứu mạng:</div>
          <div class="bg-action-bar">
            ${
              beers.length > 0
                ? `<button type="button" class="btn btn-sm btn-primary" id="bang-btn-save-beer">🍺 Uống Bia cứu mạng (còn ${beers.length} lá)</button>`
                : ''
            }
            <button type="button" class="btn btn-sm btn-danger-outline" id="bang-btn-give-up">💀 Chấp nhận gục ngã</button>
          </div>
        `;
        const saveBtn = document.getElementById('bang-btn-save-beer');
        if (saveBtn) {
          saveBtn.addEventListener('click', () => {
            ctx.emitGameEvent('bang:react', { action: 'PLAY_BEER', cardUid: beers[0].uid });
          });
        }
        document.getElementById('bang-btn-give-up').addEventListener('click', () => {
          ctx.emitGameEvent('bang:react', { action: 'GIVE_UP' });
        });
        el.panel.classList.remove('hidden');
        return;
      }

      if (pending.kind === 'DEFEND_BANG') {
        const used = pending.barrelSourcesUsed || [];
        const canInnateBarrel = state.useCharacters && me.characterId === 'JOURDONNAIS' && !used.includes('INNATE');
        const canEquipBarrel = (me.equipment || []).some((e) => e.cardId === 'BARREL') && !used.includes('EQUIP');
        const validCards = (me.hand || []).filter(
          (c) => c.cardId === 'MISSED' || (c.cardId === 'BANG' && state.useCharacters && me.characterId === 'CALAMITY_JANET'),
        );
        const attName = (state.players.find((p) => p.id === pending.attackerId) || {}).name || 'Đối thủ';
        el.panel.innerHTML = `
          <div><strong>🛡️ Bạn bị ${escapeHtml(attName)} bắn (${pending.sourceCardId})!</strong> Cần né thêm <strong>${pending.remainingMisses}</strong> phát.</div>
          <div class="bg-action-bar">
            ${
              canInnateBarrel || canEquipBarrel
                ? `<button type="button" class="btn btn-sm btn-secondary" id="bang-btn-barrel">🛢️ Lật Thùng Rượu</button>`
                : ''
            }
            ${validCards
              .map((c) => {
                const def = BANG_CARDS[c.cardId];
                return `<button type="button" class="btn btn-sm btn-primary" data-bg-react-card="${escapeHtml(c.uid)}">💨 Đánh ${escapeHtml(def.name)} (${c.rank}${suitLabel(c.suit)})</button>`;
              })
              .join('')}
            <button type="button" class="btn btn-sm btn-danger-outline" id="bang-btn-take-hit">🩸 Nhận 1 sát thương</button>
          </div>
        `;
        const bBtn = document.getElementById('bang-btn-barrel');
        if (bBtn) bBtn.addEventListener('click', () => ctx.emitGameEvent('bang:react', { action: 'USE_BARREL' }));
        el.panel.querySelectorAll('[data-bg-react-card]').forEach((btn) => {
          btn.addEventListener('click', () => {
            ctx.emitGameEvent('bang:react', { action: 'PLAY_CARD', cardUid: btn.dataset.bgReactCard });
          });
        });
        document.getElementById('bang-btn-take-hit').addEventListener('click', () => {
          ctx.emitGameEvent('bang:react', { action: 'TAKE_HIT' });
        });
        el.panel.classList.remove('hidden');
        return;
      }

      if (pending.kind === 'DEFEND_INDIANS' || pending.kind === 'DEFEND_DUEL') {
        const isIndians = pending.kind === 'DEFEND_INDIANS';
        const validCards = (me.hand || []).filter(
          (c) => c.cardId === 'BANG' || (c.cardId === 'MISSED' && state.useCharacters && me.characterId === 'CALAMITY_JANET'),
        );
        el.panel.innerHTML = `
          <div><strong>${isIndians ? '🏹 Tộc Da Đỏ tấn công!' : '⚔️ Đấu Tay Đôi (Duel)!'}</strong> Đánh 1 lá BANG! để đỡ đòn hoặc chịu mất 1 Máu.</div>
          <div class="bg-action-bar">
            ${validCards
              .map((c) => {
                const def = BANG_CARDS[c.cardId];
                return `<button type="button" class="btn btn-sm btn-primary" data-bg-react-card="${escapeHtml(c.uid)}">🔫 Đánh ${escapeHtml(def.name)} (${c.rank}${suitLabel(c.suit)})</button>`;
              })
              .join('')}
            <button type="button" class="btn btn-sm btn-danger-outline" id="bang-btn-take-hit">🩸 Nhận 1 sát thương</button>
          </div>
        `;
        el.panel.querySelectorAll('[data-bg-react-card]').forEach((btn) => {
          btn.addEventListener('click', () => {
            ctx.emitGameEvent('bang:react', { action: 'PLAY_CARD', cardUid: btn.dataset.bgReactCard });
          });
        });
        document.getElementById('bang-btn-take-hit').addEventListener('click', () => {
          ctx.emitGameEvent('bang:react', { action: 'TAKE_HIT' });
        });
        el.panel.classList.remove('hidden');
        return;
      }
    }

    // 4. Game Over
    if (state.phase === 'GAME_OVER') {
      const isHost = state.hostId === state.myPlayerId;
      const rosterHtml = state.players
        .map((p) => {
          const r = BANG_ROLES[p.role] || { icon: '❓', name: p.role };
          const c = p.characterId ? BANG_CHARACTERS[p.characterId] : null;
          const won = (state.winnerIds || []).includes(p.id);
          return `<span class="bg-badge${won ? ' sheriff' : ''}">${r.icon} ${escapeHtml(p.name)}: ${escapeHtml(r.name)}${c ? ` (${escapeHtml(c.name)})` : ''}${won ? ' 🏆' : ''}</span>`;
        })
        .join('');
      el.panel.innerHTML = `
        <h3 style="margin:0;color:#fde68a">🏆 ${escapeHtml(state.winReason || 'Ván đấu kết thúc!')}</h3>
        <div class="bg-badges">${rosterHtml}</div>
        ${isHost ? '<div><button type="button" id="bang-btn-restart" class="btn btn-primary btn-sm">🔄 Về Lobby chơi ván mới</button></div>' : '<div class="hint">Chờ chủ phòng đưa về Lobby...</div>'}
      `;
      const restartBtn = document.getElementById('bang-btn-restart');
      if (restartBtn) {
        restartBtn.addEventListener('click', () => ctx.emitAck('game:restart', {}));
      }
      el.panel.classList.remove('hidden');
      return;
    }

    el.panel.classList.add('hidden');
    el.panel.innerHTML = '';
  }

  function renderSelfDock(state) {
    const me = state.players.find((p) => p.isSelf);
    if (!me) return;

    const myRole = me.role ? BANG_ROLES[me.role] : null;
    const myChar = me.characterId ? BANG_CHARACTERS[me.characterId] : null;
    const isMyTurn = state.phase === 'BANG_PLAY' && state.activeTurnId === state.myPlayerId;
    const isDiscard =
      state.phase === 'BANG_DISCARD' && state.pending && state.pending.responderId === state.myPlayerId;

    if (el.selfHeader) {
      const equipHtml = (me.equipment || [])
        .map((eq) => `<span class="bg-badge">${escapeHtml((BANG_CARDS[eq.cardId] || {}).name || eq.cardId)}</span>`)
        .join('');
      const roleText =
        me.role === 'SHERIFF' || rolePeekVisible || !me.alive || state.phase === 'GAME_OVER'
          ? myRole
            ? `${myRole.icon} ${myRole.name}`
            : 'Ẩn'
          : '🔒 Nhấn để xem vai';
      el.selfHeader.innerHTML = `
        <div class="bg-self-left">
          ${myChar ? `<img class="bg-self-char-thumb" src="${escapeHtml(myChar.image)}" alt="${escapeHtml(myChar.name)}" />` : ''}
          <div>
            <div><strong>${escapeHtml(me.name)}</strong> ${myChar ? `• <span style="color:#fcd34d">${escapeHtml(myChar.name)}</span>` : ''}</div>
            <div class="hint">${escapeHtml(myChar ? myChar.shortDesc : 'Cao bồi cơ bản')}</div>
            <div class="bg-badges" style="margin-top:4px">
              ${formatBulletsHtml(me.hp, me.maxHp)}
              <span class="bg-badge">🔫 Tầm ${me.weaponRange}</span>
              ${equipHtml}
            </div>
          </div>
        </div>
        <div>
          <button type="button" id="bang-btn-peek-role" class="btn btn-xs btn-secondary">${escapeHtml(roleText)}</button>
        </div>
      `;
      const peekBtn = document.getElementById('bang-btn-peek-role');
      if (peekBtn) {
        peekBtn.addEventListener('click', () => {
          rolePeekVisible = !rolePeekVisible;
          renderSelfDock(ctx.getState());
        });
      }
    }

    if (el.turnBanner) {
      el.turnBanner.classList.toggle('is-my-turn', isMyTurn || isDiscard);
      if (!me.alive) {
        el.turnBanner.textContent = '💀 Bạn đã bị loại khỏi ván đấu — vẫn có thể theo dõi và chat.';
      } else if (isDiscard) {
        const excess = Math.max(0, me.hand.length - me.hp);
        el.turnBanner.textContent = `🗑️ Kết thúc lượt: Chọn đúng ${excess} lá dư trên tay để bỏ (giữ tối đa ${me.hp} lá bằng Máu hiện tại).`;
      } else if (isMyTurn) {
        const bangLimitTxt = state.hasUnlimitedBang
          ? 'Bắn BANG! ∞'
          : `BANG! đã bắn: ${state.bangsPlayedThisTurn}/${state.maxBangsPerTurn}`;
        el.turnBanner.textContent = `🤠 LƯỢT CỦA BẠN — Chọn lá bài trên tay để đánh (${bangLimitTxt}).`;
      } else {
        const activeP = state.players.find((p) => p.id === state.activeTurnId);
        el.turnBanner.textContent = `⏳ Lượt của ${activeP ? activeP.name : 'đối thủ'}...`;
      }
    }

    // Hand cards
    if (el.handRow) {
      el.handRow.innerHTML = (me.hand || [])
        .map((c) => {
          const sel = isDiscard || multiMode
            ? multiSelectedUids.includes(c.uid)
            : selectedCardUid === c.uid;
          return renderCardTile(c, { selected: sel, disabled: !isMyTurn && !isDiscard });
        })
        .join('');

      el.handRow.querySelectorAll('[data-bg-carduid]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const uid = btn.dataset.bgCarduid;
          if (isDiscard || multiMode) {
            if (multiSelectedUids.includes(uid)) {
              multiSelectedUids = multiSelectedUids.filter((x) => x !== uid);
            } else {
              multiSelectedUids = [...multiSelectedUids, uid];
            }
            renderSelfDock(ctx.getState());
            return;
          }
          if (!isMyTurn) return;
          if (selectedCardUid === uid) {
            selectedCardUid = null;
            selectedTargetId = null;
            selectedEquipUid = null;
          } else {
            selectedCardUid = uid;
            selectedTargetId = null;
            selectedTargetZone = 'hand';
            selectedEquipUid = null;
          }
          renderSeats(ctx.getState());
          renderSelfDock(ctx.getState());
        });
      });
    }

    // Action Bar
    if (!el.actionBar) return;
    if (!me.alive || state.phase === 'GAME_OVER') {
      el.actionBar.innerHTML = '';
      return;
    }

    if (isDiscard) {
      const excess = Math.max(0, me.hand.length - me.hp);
      el.actionBar.innerHTML = `
        <button type="button" id="bang-btn-confirm-discard" class="btn btn-sm btn-primary"${multiSelectedUids.length !== excess ? ' disabled' : ''}>
          🗑️ Xác nhận bỏ ${multiSelectedUids.length}/${excess} lá
        </button>
      `;
      document.getElementById('bang-btn-confirm-discard').addEventListener('click', () => {
        ctx.emitGameEvent('bang:discard', { cardUids: multiSelectedUids }).then((res) => {
          if (res && res.ok) multiSelectedUids = [];
        });
      });
      return;
    }

    if (!isMyTurn) {
      el.actionBar.innerHTML = '';
      return;
    }

    if (multiMode === 'SID_HEAL' || multiMode === 'HOUSE_EXCHANGE') {
      const label =
        multiMode === 'SID_HEAL'
          ? '💉 Bỏ 2 lá hồi +1 Máu (Sid Ketchum)'
          : '♻️ Đổi 2 lá lấy 1 lá mới (Luật Nhà)';
      el.actionBar.innerHTML = `
        <span><strong>${label}:</strong> Đã chọn ${multiSelectedUids.length}/2 lá</span>
        <button type="button" id="bang-btn-multi-confirm" class="btn btn-sm btn-primary"${multiSelectedUids.length !== 2 ? ' disabled' : ''}>✅ Xác nhận</button>
        <button type="button" id="bang-btn-multi-cancel" class="btn btn-sm btn-ghost">Hủy</button>
      `;
      document.getElementById('bang-btn-multi-confirm').addEventListener('click', () => {
        const ev = multiMode === 'SID_HEAL' ? 'bang:sidHeal' : 'bang:houseExchange';
        ctx.emitGameEvent(ev, { cardUids: multiSelectedUids }).then((res) => {
          if (res && res.ok) {
            multiMode = null;
            multiSelectedUids = [];
          }
        });
      });
      document.getElementById('bang-btn-multi-cancel').addEventListener('click', () => {
        multiMode = null;
        multiSelectedUids = [];
        renderSelfDock(ctx.getState());
      });
      return;
    }

    const parts = [];
    const selCard = selectedCardUid ? me.hand.find((c) => c.uid === selectedCardUid) : null;

    if (selCard) {
      const effectiveId =
        selCard.cardId === 'MISSED' && state.useCharacters && me.characterId === 'CALAMITY_JANET'
          ? 'BANG'
          : selCard.cardId;
      const def = BANG_CARDS[effectiveId];
      const targets = getValidTargetsForCard(state, selCard);
      const isHandOrEquipCard = effectiveId === 'PANIC' || effectiveId === 'CAT_BALOU';

      if (def && def.needsTarget) {
        if (targets.length === 0) {
          parts.push(`<span class="hint">⚠️ Không có mục tiêu hợp lệ cho lá ${escapeHtml(def.name)}.</span>`);
        } else {
          const targetChips = targets
            .map(
              (t) =>
                `<button type="button" class="bg-pick-chip${selectedTargetId === t.id ? ' active' : ''}" data-bg-targetchip="${escapeHtml(t.id)}">${escapeHtml(t.name)} (📏${t.distanceFromMe})</button>`,
            )
            .join('');
          parts.push(`<div class="bg-chip-row">${targetChips}</div>`);

          if (isHandOrEquipCard && selectedTargetId) {
            const tObj = targets.find((x) => x.id === selectedTargetId);
            if (tObj) {
              const zoneChips = [];
              if (tObj.handCount > 0) {
                zoneChips.push(
                  `<button type="button" class="bg-pick-chip${selectedTargetZone === 'hand' ? ' active' : ''}" data-bg-zone="hand">🃏 Tay bài (${tObj.handCount})</button>`,
                );
              }
              (tObj.equipment || []).forEach((eq) => {
                const eqDef = BANG_CARDS[eq.cardId];
                zoneChips.push(
                  `<button type="button" class="bg-pick-chip${selectedTargetZone === 'equip' && selectedEquipUid === eq.uid ? ' active' : ''}" data-bg-zone="equip" data-bg-eq="${escapeHtml(eq.uid)}">🛡️ ${escapeHtml(eqDef ? eqDef.name : eq.cardId)}</button>`,
                );
              });
              parts.push(`<div class="bg-chip-row">${zoneChips.join('')}</div>`);
            }
          }

          parts.push(
            `<button type="button" id="bang-btn-play-selected" class="btn btn-sm btn-primary"${!selectedTargetId ? ' disabled' : ''}>🎯 Đánh ${escapeHtml(def.name)}</button>`,
          );
        }
      } else {
        parts.push(
          `<button type="button" id="bang-btn-play-selected" class="btn btn-sm btn-primary">▶️ Đánh ${escapeHtml(def ? def.name : selCard.cardId)}</button>`,
        );
      }
    }

    if (state.useCharacters && me.characterId === 'SID_KETCHUM' && me.hp < me.maxHp && me.hand.length >= 2) {
      parts.push(`<button type="button" id="bang-btn-sid-heal" class="btn btn-sm btn-secondary">💉 Sid Ketchum: Bỏ 2 lá hồi +1 Máu</button>`);
    }

    if (state.ruleMode === 'house' && !state.houseExchangeUsed && me.hand.length >= 2) {
      parts.push(`<button type="button" id="bang-btn-house-ex" class="btn btn-sm btn-secondary">♻️ Luật Nhà: Đổi 2→1</button>`);
    }

    parts.push(`<button type="button" id="bang-btn-end-turn" class="btn btn-sm btn-danger-outline">➡️ Kết thúc lượt</button>`);

    el.actionBar.innerHTML = parts.join('');

    el.actionBar.querySelectorAll('[data-bg-targetchip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedTargetId = btn.dataset.bgTargetchip;
        selectedTargetZone = 'hand';
        selectedEquipUid = null;
        renderSeats(ctx.getState());
        renderSelfDock(ctx.getState());
      });
    });

    el.actionBar.querySelectorAll('[data-bg-zone]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedTargetZone = btn.dataset.bgZone;
        selectedEquipUid = btn.dataset.bgEq || null;
        renderSeats(ctx.getState());
        renderSelfDock(ctx.getState());
      });
    });

    const playBtn = document.getElementById('bang-btn-play-selected');
    if (playBtn && selCard) {
      playBtn.addEventListener('click', () => {
        ctx
          .emitGameEvent('bang:playCard', {
            cardUid: selCard.uid,
            targetId: selectedTargetId,
            targetZone: selectedTargetZone,
            targetEquipUid: selectedEquipUid,
          })
          .then((res) => {
            if (res && res.ok) {
              selectedCardUid = null;
              selectedTargetId = null;
              selectedEquipUid = null;
            }
          });
      });
    }

    const sidBtn = document.getElementById('bang-btn-sid-heal');
    if (sidBtn) {
      sidBtn.addEventListener('click', () => {
        multiMode = 'SID_HEAL';
        multiSelectedUids = [];
        selectedCardUid = null;
        renderSelfDock(ctx.getState());
      });
    }

    const houseBtn = document.getElementById('bang-btn-house-ex');
    if (houseBtn) {
      houseBtn.addEventListener('click', () => {
        multiMode = 'HOUSE_EXCHANGE';
        multiSelectedUids = [];
        selectedCardUid = null;
        renderSelfDock(ctx.getState());
      });
    }

    const endBtn = document.getElementById('bang-btn-end-turn');
    if (endBtn) {
      endBtn.addEventListener('click', () => {
        ctx.emitGameEvent('bang:endTurn', {});
      });
    }
  }

  function renderLogsAndChat(state) {
    if (el.logList && Array.isArray(state.logs)) {
      el.logList.innerHTML = state.logs.map((l) => `<li>${escapeHtml(l.text)}</li>`).join('');
      const newestId = state.logs[0]?.id || null;
      if (!logsOpen && newestId && lastSeenLogId && newestId !== lastSeenLogId) {
        unreadLogs += 1;
        if (el.logBadge) {
          el.logBadge.textContent = String(unreadLogs);
          el.logBadge.classList.remove('hidden');
        }
      }
      lastSeenLogId = newestId;
    }

    if (el.chatMessages && Array.isArray(state.chat)) {
      el.chatMessages.innerHTML = state.chat
        .map(
          (m) => `
            <div class="chat-msg${m.playerId === state.myPlayerId ? ' mine' : ''}">
              <div class="chat-msg-head">${escapeHtml(m.name)}</div>
              <div class="chat-msg-text">${escapeHtml(m.text)}</div>
            </div>
          `,
        )
        .join('');
      el.chatMessages.scrollTop = el.chatMessages.scrollHeight;

      if (!chatOpen && state.chat.length > seenChatCount && seenChatCount > 0 && el.chatBadge) {
        const diff = state.chat.length - seenChatCount;
        const cur = Number(el.chatBadge.textContent || 0) + diff;
        el.chatBadge.textContent = String(cur);
        el.chatBadge.classList.remove('hidden');
      }
      seenChatCount = state.chat.length;
    }
  }

  function renderGame(state) {
    if (el.roomCode) el.roomCode.textContent = state.code;
    if (el.modePill) {
      el.modePill.textContent = state.ruleMode === 'house' ? '🔥 Luật Nhà' : '🤠 Luật Chuẩn';
    }
    if (el.deckPill) el.deckPill.textContent = `🃏 Bộ bài: ${state.deckCount}`;

    renderSeats(state);
    renderCenterHub(state);
    renderContextualPanel(state);
    renderSelfDock(state);
    renderLogsAndChat(state);

    if (fxController) {
      const replayAll = justStartedFromLobby;
      justStartedFromLobby = false;
      fxController.enqueue(state.fxEvents, { replayAll });
    }
  }

  function onStateChange(nextState, prevPhase) {
    if (nextState.phase === 'LOBBY') {
      closeAllDrawers();
      closeReactionPopover();
      selectedCardUid = null;
      selectedTargetId = null;
      selectedEquipUid = null;
      multiMode = null;
      multiSelectedUids = [];
      rolePeekVisible = false;
      unreadLogs = 0;
      lastSeenLogId = null;
      seenChatCount = 0;
      chatBubblesSeeded = false;
      justStartedFromLobby = false;
      seenBubbleMsgIds.clear();
      if (fxController) fxController.reset();
      return;
    }
    if (prevPhase === 'LOBBY' && nextState.phase !== 'LOBBY') {
      justStartedFromLobby = true;
    }
    if (prevPhase !== nextState.phase) {
      closeReactionPopover();
      selectedCardUid = null;
      selectedTargetId = null;
      selectedEquipUid = null;
      multiMode = null;
      multiSelectedUids = [];
    }
  }

  function updateTimers(state, serverOffsetMs, timerTotalMs) {
    if (!state || !state.timerEndsAt) return;
    const remainingMs = Math.max(0, state.timerEndsAt - (Date.now() + serverOffsetMs));
    if (el.timerText) el.timerText.textContent = formatCountdown(remainingMs);
    if (el.timerBar) {
      let total = timerTotalMs;
      if (state.phase === 'BANG_PLAY') {
        total = Math.max(1000, (state.config?.turnTimeSec || 60) * 1000);
      }
      const pct = Math.max(0, Math.min(100, (remainingMs / Math.max(1000, total)) * 100));
      el.timerBar.style.width = `${pct}%`;
    }
  }

  function getNoteRoles() {
    return Object.values(BANG_ROLES).map((r) => ({ id: r.id, label: `${r.icon} ${r.name}` }));
  }

  window.GameRegistry.register({
    id: 'bang',
    name: 'BANG!',
    icon: '🤠',
    minPlayers: 4,
    maxPlayers: 7,
    viewId: 'view-bang',
    lobbyContainerId: 'lobby-config-bang',
    rulesContentId: 'rules-content-bang',
    rulesTabLabel: '🤠 BANG! (4–7)',
    phaseDurationsMs: BANG_PHASE_DURATIONS_MS,
    init,
    renderLobby,
    getStartStatus,
    renderGame,
    onStateChange,
    updateTimers,
    getNoteRoles,
  });
})();
