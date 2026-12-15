(() => {
  'use strict';

  const { escapeHtml } = window.GameRegistry;
  const { computeSeatPositions, getOrderedOpponents, formatCountdown } = window.RoundTable;
  const { ekCardArtUrl } = window.ExplodingKittensFX;

  const EK_PHASE_DURATIONS_MS = {
    EK_FIRST_PLAYER_PICK: 90000,
    EK_FIRST_PLAYER_RESULT: 4500,
    EK_PLAY_TURN: 60000,
    EK_NOPE_WINDOW: 7000,
    EK_RESOLVE_DEFUSE: 25000,
    EK_RESOLVE_IMPLODING_INSERT: 20000,
    EK_RESOLVE_ACTION: 25000,
  };

  const EK_EXPANSION_LABELS = {
    core: 'Bộ Gốc',
    imploding: 'Imploding',
    streaking: 'Streaking',
    barking: 'Barking',
    zombie: 'Zombie',
    good_vs_evil: 'Thiện–Ác',
    timebomb: 'Timebomb',
    attack_defend: 'Công–Thủ',
  };

  const EK_CARDS = {
    EXPLODING_KITTEN: { id: 'EXPLODING_KITTEN', name: 'Mèo Nổ', expansion: 'core', category: 'BOMB', targetRule: 'NONE', shortDesc: 'Rút trúng phải Gỡ Bom ngay, nếu không sẽ phát nổ!' },
    DEFUSE: { id: 'DEFUSE', name: 'Gỡ Bom', expansion: 'core', category: 'DEFUSE', targetRule: 'NONE', shortDesc: 'Hóa giải Mèo Nổ hoặc Bom Hẹn Giờ rồi giấu lại vào chồng rút.' },
    NOPE: { id: 'NOPE', name: 'NOPE!', expansion: 'core', category: 'NOPE', targetRule: 'NONE', shortDesc: 'Chặn lá/combo vừa đánh (trừ Bom & Gỡ Bom). Đánh bất cứ lúc nào!' },
    ATTACK: { id: 'ATTACK', name: 'Tấn Công', expansion: 'core', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Kết thúc lượt không cần rút & ép người kế tiếp đi 2 lượt (cộng dồn).' },
    SKIP: { id: 'SKIP', name: 'Bỏ Qua', expansion: 'core', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Kết thúc ngay 1 lượt hiện tại không cần rút bài.' },
    FAVOR: { id: 'FAVOR', name: 'Xin Xỏ', expansion: 'core', category: 'ACTION', targetRule: 'OTHER_WITH_CARDS', shortDesc: 'Ép 1 đối thủ tự chọn đưa cho bạn 1 lá trên tay họ.' },
    SHUFFLE: { id: 'SHUFFLE', name: 'Xáo Bài', expansion: 'core', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Xáo trộn hoàn toàn chồng bài rút.' },
    SEE_THE_FUTURE: { id: 'SEE_THE_FUTURE', name: 'Nhìn Tương Lai', expansion: 'core', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Bí mật xem 3 lá trên cùng của chồng bài rút.' },
    CAT_TACO: { id: 'CAT_TACO', name: 'Mèo Taco', expansion: 'core', category: 'CAT', targetRule: 'NONE', shortDesc: 'Lá Mèo Thường: ghép bộ 2, 3 hoặc 5 lá khác nhau.' },
    CAT_MELON: { id: 'CAT_MELON', name: 'Mèo Dưa Hấu', expansion: 'core', category: 'CAT', targetRule: 'NONE', shortDesc: 'Lá Mèo Thường: ghép bộ 2, 3 hoặc 5 lá khác nhau.' },
    CAT_POTATO: { id: 'CAT_POTATO', name: 'Mèo Khoai Tây', expansion: 'core', category: 'CAT', targetRule: 'NONE', shortDesc: 'Lá Mèo Thường: ghép bộ 2, 3 hoặc 5 lá khác nhau.' },
    CAT_BEARD: { id: 'CAT_BEARD', name: 'Mèo Râu Rậm', expansion: 'core', category: 'CAT', targetRule: 'NONE', shortDesc: 'Lá Mèo Thường: ghép bộ 2, 3 hoặc 5 lá khác nhau.' },
    CAT_RAINBOW: { id: 'CAT_RAINBOW', name: 'Mèo Cầu Vồng', expansion: 'core', category: 'CAT', targetRule: 'NONE', shortDesc: 'Lá Mèo Thường: ghép bộ 2, 3 hoặc 5 lá khác nhau.' },

    IMPLODING_KITTEN: { id: 'IMPLODING_KITTEN', name: 'Mèo Nổ Sập', expansion: 'imploding', category: 'BOMB', targetRule: 'NONE', shortDesc: 'Úp: lật ngửa & nhét lại. Ngửa: NỔ NGAY không thể Gỡ Bom!' },
    REVERSE: { id: 'REVERSE', name: 'Đảo Chiều', expansion: 'imploding', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Đảo chiều vòng chơi & kết thúc 1 lượt không rút bài.' },
    DRAW_FROM_BOTTOM: { id: 'DRAW_FROM_BOTTOM', name: 'Rút Từ Đáy', expansion: 'imploding', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Kết thúc 1 lượt bằng cách rút lá dưới đáy chồng bài.' },
    TARGETED_ATTACK: { id: 'TARGETED_ATTACK', name: 'Tấn Công Chỉ Định', expansion: 'imploding', category: 'ACTION', targetRule: 'OTHER_ALIVE', shortDesc: 'Chọn 1 người bất kỳ phải nhận 2 lượt (cộng dồn).' },
    ALTER_THE_FUTURE: { id: 'ALTER_THE_FUTURE', name: 'Đổi Tương Lai', expansion: 'imploding', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Xem & sắp xếp lại thứ tự 3 lá trên cùng.' },
    FERAL_CAT: { id: 'FERAL_CAT', name: 'Mèo Hoang', expansion: 'imploding', category: 'CAT', targetRule: 'NONE', shortDesc: 'Mèo vạn năng: ghép cùng Mèo Thường thành combo 2 hoặc 3 lá.' },

    STREAKING_KITTEN: { id: 'STREAKING_KITTEN', name: 'Mèo Thả Rong', expansion: 'streaking', category: 'PASSIVE', targetRule: 'NONE', shortDesc: 'Nội tại: giữ bí mật 1 Mèo Nổ trên tay không bị nổ!' },
    SUPER_SKIP: { id: 'SUPER_SKIP', name: 'Siêu Bỏ Qua', expansion: 'streaking', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Thoát toàn bộ số lượt đang bị dồn mà không cần rút.' },
    SWAP_TOP_BOTTOM: { id: 'SWAP_TOP_BOTTOM', name: 'Đổi Đỉnh & Đáy', expansion: 'streaking', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Đổi chỗ lá trên cùng và lá dưới đáy chồng rút.' },
    CATOMIC_BOMB: { id: 'CATOMIC_BOMB', name: 'Bom Nguyên Tử', expansion: 'streaking', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Đưa toàn bộ Mèo Nổ lên ĐỈNH chồng bài, xáo phần còn lại & kết thúc lượt.' },
    MARK: { id: 'MARK', name: 'Đánh Dấu', expansion: 'streaking', category: 'ACTION', targetRule: 'OTHER_WITH_CARDS', shortDesc: 'Lật ngửa công khai 1 lá ngẫu nhiên trên tay đối thủ.' },
    CURSE_CAT_BUTT: { id: 'CURSE_CAT_BUTT', name: 'Lời Nguyền Mù Bài', expansion: 'streaking', category: 'ACTION', targetRule: 'OTHER_ALIVE', shortDesc: 'Ép đối thủ không thấy bài trên tay đến khi rút được 1 lá.' },
    GARBAGE_COLLECTION: { id: 'GARBAGE_COLLECTION', name: 'Thu Gom Rác', expansion: 'streaking', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Mọi người còn bài bỏ 1 lá vào chồng rút rồi xáo lại.' },
    SEE_THE_FUTURE_5X: { id: 'SEE_THE_FUTURE_5X', name: 'Tiên Tri 5 Lá', expansion: 'streaking', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Bí mật xem trước 5 lá trên cùng chồng rút.' },

    BARKING_KITTEN: { id: 'BARKING_KITTEN', name: 'Mèo Sủa', expansion: 'barking', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Khớp đôi Mèo Sủa cướp nửa tay đối thủ rồi trả lại đúng số lá.' },
    TOWER_OF_POWER: { id: 'TOWER_OF_POWER', name: 'Tháp Quyền Lực', expansion: 'barking', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Nhận 4 lá kho báu đội trên vương miện, chắn đòn cướp bài!' },
    PERSONAL_ATTACK: { id: 'PERSONAL_ATTACK', name: 'Tự Hủy ×3', expansion: 'barking', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Tự nhận thêm +2 lượt cho chính mình (tổng 3 lượt).' },
    ILL_TAKE_THAT: { id: 'ILL_TAKE_THAT', name: 'Ta Lấy Cái Này', expansion: 'barking', category: 'ACTION', targetRule: 'OTHER_ALIVE', shortDesc: 'Đặt bẫy trước đối thủ: lá kế tiếp họ rút bay sang tay bạn.' },
    BURY: { id: 'BURY', name: 'Chôn Vùi', expansion: 'barking', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Xem lá trên cùng rồi tự chọn vị trí chôn lại & kết thúc lượt.' },
    SHARE_THE_FUTURE: { id: 'SHARE_THE_FUTURE', name: 'Chia Sẻ Tương Lai', expansion: 'barking', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Xem & đổi thứ tự 3 lá đầu, rồi chia sẻ cho người kế tiếp.' },
    POTLUCK: { id: 'POTLUCK', name: 'Tiệc Chung', expansion: 'barking', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Cả bàn lần lượt bỏ 1 lá lên đỉnh chồng rút.' },
    ALTER_THE_FUTURE_NOW: { id: 'ALTER_THE_FUTURE_NOW', name: 'Đổi Tương Lai NGAY', expansion: 'barking', category: 'NOW', targetRule: 'NONE', shortDesc: 'Đánh BẤT CỨ LÚC NÀO (kể cả ngoài lượt) để sắp xếp 3 lá đầu.' },

    ZOMBIE_KITTEN: { id: 'ZOMBIE_KITTEN', name: 'Mèo Xác Sống', expansion: 'zombie', category: 'DEFUSE', targetRule: 'NONE', shortDesc: 'Dùng như Gỡ Bom & hồi sinh 1 người đang là Xác Sống!' },
    ATTACK_OF_THE_DEAD: { id: 'ATTACK_OF_THE_DEAD', name: 'Đội Quân Xác Sống', expansion: 'zombie', category: 'ACTION', targetRule: 'OTHER_ALIVE', shortDesc: 'Ép 1 người đi (Số người chết × 2, tối thiểu 2) lượt.' },
    FEED_THE_DEAD: { id: 'FEED_THE_DEAD', name: 'Hiến Tế Xác Sống', expansion: 'zombie', category: 'ACTION', targetRule: 'OTHER_ZOMBIE', shortDesc: 'Mọi người sống phải đưa 1 lá bài cho Xác Sống được chọn.' },
    GRAVE_ROBBER: { id: 'GRAVE_ROBBER', name: 'Đào Mộ', expansion: 'zombie', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Mọi Xác Sống phải chọn 1 lá trên tay xáo vào chồng rút.' },
    DIG_DEEPER: { id: 'DIG_DEEPER', name: 'Đào Sâu Hơn', expansion: 'zombie', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Xem lá đầu: chọn lấy luôn hoặc bỏ qua để rút lá thứ 2.' },
    CLAIRVOYANCE: { id: 'CLAIRVOYANCE', name: 'Thấu Thị Bom', expansion: 'zombie', category: 'NOW', targetRule: 'NONE', shortDesc: 'Đánh bất cứ lúc nào để biết vị trí bom vừa được nhét.' },

    ARMAGEDDON: { id: 'ARMAGEDDON', name: 'Armageddon', expansion: 'good_vs_evil', category: 'ACTION', targetRule: 'OTHER_ALIVE', shortDesc: 'Giấu Mèo Chúa & Mèo Quỷ vào 2 ô A/B ép đối thủ chọn!' },
    GODCAT: { id: 'GODCAT', name: 'Mèo Chúa', expansion: 'good_vs_evil', category: 'SPECIAL', targetRule: 'NONE', shortDesc: 'Vạn năng (không thể bị NOPE): Gỡ Bom, NOPE, hoặc biến thành lá bất kỳ!' },
    DEVILCAT: { id: 'DEVILCAT', name: 'Mèo Quỷ', expansion: 'good_vs_evil', category: 'BOMB', targetRule: 'NONE', shortDesc: 'Rút trúng trong Armageddon là nổ nếu không có Gỡ Bom!' },
    RAISING_HECK: { id: 'RAISING_HECK', name: 'Khuấy Đảo Địa Ngục', expansion: 'good_vs_evil', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Lật ngửa 2 lá đầu cho cả bàn thấy rồi đảo vị trí chúng.' },
    REVEAL_THE_FUTURE: { id: 'REVEAL_THE_FUTURE', name: 'Hé Lộ Tương Lai', expansion: 'good_vs_evil', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Lật công khai 3 lá trên cùng cho tất cả cùng xem.' },

    TIMEBOMB_KITTEN: { id: 'TIMEBOMB_KITTEN', name: 'Bom Hẹn Giờ', expansion: 'timebomb', category: 'BOMB', targetRule: 'NONE', shortDesc: 'Gắn đồng hồ 3 lượt trước mặt bạn — về 0 là nổ!' },
    HOT_POTATO: { id: 'HOT_POTATO', name: 'Chuyền Bom Nóng', expansion: 'timebomb', category: 'ACTION', targetRule: 'OTHER_ALIVE', shortDesc: 'Chuyền Bom Hẹn Giờ đang đếm trên bạn sang 1 đối thủ.' },
    WIRE_CUTTER: { id: 'WIRE_CUTTER', name: 'Kìm Cắt Dây', expansion: 'timebomb', category: 'ACTION', targetRule: 'NONE', shortDesc: 'Phá hủy hoàn toàn 1 Bom Hẹn Giờ đang gắn trên bạn.' },
    DETONATOR: { id: 'DETONATOR', name: 'Kích Nổ Sớm', expansion: 'timebomb', category: 'ACTION', targetRule: 'OTHER_WITH_TIMEBOMB', shortDesc: 'Giảm -2 lượt trên Bom Hẹn Giờ của 1 đối thủ!' },

    SLAP: { id: 'SLAP', name: 'Tát Cộng Dồn', expansion: 'attack_defend', category: 'ACTION', targetRule: 'OTHER_ALIVE', shortDesc: 'Tát 1 đối thủ bất kỳ nhận 2 lượt (cộng dồn nếu đang bị dồn).' },
    ANNOY: { id: 'ANNOY', name: 'Khóa Bài', expansion: 'attack_defend', category: 'ACTION', targetRule: 'OTHER_ALIVE', shortDesc: 'Lượt tới đối thủ không thể đánh lá Chức năng!' },
    ANTI_SHUFFLE: { id: 'ANTI_SHUFFLE', name: 'Cấm Xáo Bài', expansion: 'attack_defend', category: 'NOW', targetRule: 'NONE', shortDesc: 'Đánh ngay khi ai đó Xáo Bài / Bom Nguyên Tử để hủy & rút đáy!' },
    BLIND_STEAL: { id: 'BLIND_STEAL', name: 'Móc Túi Chớp Nhoáng', expansion: 'attack_defend', category: 'ACTION', targetRule: 'OTHER_WITH_CARDS', shortDesc: 'Đánh 1 lá đơn cướp ngay 1 lá ngẫu nhiên của đối thủ.' },
  };

  let ctx = null;
  let fxController = null;
  let recTableOpen = false;
  let selectedHandIndices = [];
  let selectedStashIndex = null;
  let selectedTargetId = null;
  let selectedGuessCardId = null;
  let selectedDefuseCardId = null;
  let selectedReviveTargetId = null;
  let selectedInsertPos = 0;
  let reorderOrder = [];
  let barkingReturnIndices = [];
  let godcatEffectId = 'ATTACK';
  let godcatTargetId = null;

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
    recBanner: document.getElementById('ek-rec-banner'),
    btnToggleTable: document.getElementById('ek-btn-toggle-table'),
    recTable: document.getElementById('ek-rec-table'),
    healthBar: document.getElementById('ek-health-bar'),
    modeGroup: document.getElementById('ek-mode-group'),
    expGrid: document.getElementById('ek-exp-grid'),
    cfgTimerGroup: document.getElementById('ek-cfg-timer-group'),

    stageShell: document.getElementById('ek-stage-shell'),
    fpPanel: document.getElementById('ek-fp-panel'),
    fpTitle: document.getElementById('ek-fp-title'),
    fpDesc: document.getElementById('ek-fp-desc'),
    fpControls: document.getElementById('ek-fp-controls'),

    roomCode: document.getElementById('ek-room-code'),
    dirPill: document.getElementById('ek-dir-pill'),
    turnsPill: document.getElementById('ek-turns-pill'),
    timerText: document.getElementById('ek-timer-text'),
    timerBar: document.getElementById('ek-timer-bar'),

    btnToggleDeck: document.getElementById('btn-ek-toggle-deck'),
    btnToggleChat: document.getElementById('btn-ek-toggle-chat'),
    chatBadge: document.getElementById('ek-chat-badge'),
    btnToggleLogs: document.getElementById('btn-ek-toggle-logs'),
    logBadge: document.getElementById('ek-log-badge'),
    btnToggleFx: document.getElementById('btn-ek-toggle-fx'),

    arena: document.getElementById('ek-arena'),
    seatsLayer: document.getElementById('ek-seats-layer'),
    centerHub: document.getElementById('ek-center-hub'),
    bombOdds: document.getElementById('ek-bomb-odds'),
    drawAnchor: document.getElementById('ek-draw-anchor'),
    drawCount: document.getElementById('ek-draw-count'),
    discardAnchor: document.getElementById('ek-discard-anchor'),
    matStrip: document.getElementById('ek-mat-strip'),
    centerActions: document.getElementById('ek-center-actions'),
    fxLayer: document.getElementById('ek-fx-layer'),

    publicPeek: document.getElementById('ek-public-peek'),
    nopeBanner: document.getElementById('ek-nope-banner'),
    privateNotices: document.getElementById('ek-private-notices'),
    resolvePanel: document.getElementById('ek-resolve-panel'),
    gameoverPanel: document.getElementById('ek-gameover-panel'),

    selfDock: document.getElementById('ek-self-dock'),
    selfName: document.getElementById('ek-self-name'),
    selfBadges: document.getElementById('ek-self-badges'),
    turnBanner: document.getElementById('ek-turn-banner'),
    nowBar: document.getElementById('ek-now-bar'),
    stashRow: document.getElementById('ek-stash-row'),
    handRow: document.getElementById('ek-hand-row'),
    actionBar: document.getElementById('ek-action-bar'),

    chatDrawer: document.getElementById('ek-chat-drawer'),
    btnCloseChat: document.getElementById('btn-ek-close-chat'),
    chatMessages: document.getElementById('ek-chat-messages'),
    chatForm: document.getElementById('ek-chat-form'),
    chatInput: document.getElementById('ek-chat-input'),

    logDrawer: document.getElementById('ek-log-drawer'),
    btnCloseLogs: document.getElementById('btn-ek-close-logs'),
    logList: document.getElementById('ek-log-list'),

    deckDrawer: document.getElementById('ek-deck-drawer'),
    btnCloseDeck: document.getElementById('btn-ek-close-deck'),
    deckSummaryNote: document.getElementById('ek-deck-summary-note'),
    deckGrid: document.getElementById('ek-deck-grid'),
  };

  function closeAllDrawers(except = null) {
    if (except !== 'chat') {
      chatOpen = false;
      el.chatDrawer?.classList.add('hidden');
    }
    if (except !== 'logs') {
      logsOpen = false;
      el.logDrawer?.classList.add('hidden');
    }
    if (except !== 'deck') {
      deckOpen = false;
      el.deckDrawer?.classList.add('hidden');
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
    if (!state || !fxController || !el.fxLayer) return;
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
      125,
    );
    const y = placeBelow ? anchor.bottom + 8 : anchor.top - 8;

    const pop = document.createElement('div');
    pop.className = `seat-reaction-popover${placeBelow ? ' place-below' : ''}`;
    pop.style.left = `${x}px`;
    pop.style.top = `${y}px`;

    [
      { key: 'TRUST', label: '👍 Tin', cls: 'trust' },
      { key: 'SUSPECT', label: '💣 Có Bom', cls: 'suspect' },
      { key: 'PANIC', label: '😱 Cứu!', cls: 'lynch' },
    ].forEach((r) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `seat-reaction-btn ${r.cls}`;
      btn.textContent = r.label;
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        closeReactionPopover();
        await ctx.emitGameEvent('ek:react', { targetId, reaction: r.key });
      });
      pop.appendChild(btn);
    });
    el.fxLayer.appendChild(pop);
  }

  function init(pluginCtx) {
    ctx = pluginCtx;

    if (window.ExplodingKittensFX && el.stageShell && el.fxLayer) {
      fxController = window.ExplodingKittensFX.createFxController({
        arenaEl: el.arena,
        rootEl: el.stageShell,
        layerEl: el.fxLayer,
        getPlayerName: (id) => ctx.getState()?.players?.find((p) => p.id === id)?.name || 'Người chơi',
      });
    }

    el.btnToggleTable?.addEventListener('click', () => {
      recTableOpen = !recTableOpen;
      el.recTable?.classList.toggle('hidden', !recTableOpen);
    });

    el.modeGroup?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-ekmode]');
      if (!btn) return;
      ctx.emitAck('lobby:updateConfig', { mode: btn.dataset.ekmode });
    });

    el.expGrid?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-expid]');
      if (!btn || btn.disabled) return;
      ctx.emitAck('lobby:updateConfig', { toggleExpansion: btn.dataset.expid });
    });

    el.cfgTimerGroup?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-ektimer]');
      if (!btn || btn.disabled) return;
      ctx.emitAck('lobby:updateConfig', { turnTimeoutSec: Number(btn.dataset.ektimer) });
    });

    el.btnToggleChat?.addEventListener('click', () => {
      chatOpen = !chatOpen;
      if (chatOpen) {
        closeAllDrawers('chat');
        el.chatDrawer?.classList.remove('hidden');
        const st = ctx.getState();
        seenChatCount = st?.chat?.messages?.length || 0;
        el.chatBadge?.classList.add('hidden');
        if (el.chatMessages) el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
      } else {
        el.chatDrawer?.classList.add('hidden');
      }
    });
    el.btnCloseChat?.addEventListener('click', () => closeAllDrawers());

    el.chatForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = el.chatInput?.value.trim() || '';
      if (!text) return;
      const res = await ctx.emitGameEvent('ek:chat', { text });
      if (res && res.ok && el.chatInput) el.chatInput.value = '';
    });

    el.btnToggleLogs?.addEventListener('click', () => {
      logsOpen = !logsOpen;
      if (logsOpen) {
        closeAllDrawers('logs');
        el.logDrawer?.classList.remove('hidden');
        unreadLogs = 0;
        el.logBadge?.classList.add('hidden');
      } else {
        el.logDrawer?.classList.add('hidden');
      }
    });
    el.btnCloseLogs?.addEventListener('click', () => closeAllDrawers());

    el.btnToggleDeck?.addEventListener('click', () => {
      deckOpen = !deckOpen;
      if (deckOpen) {
        closeAllDrawers('deck');
        el.deckDrawer?.classList.remove('hidden');
      } else {
        el.deckDrawer?.classList.add('hidden');
      }
    });
    el.btnCloseDeck?.addEventListener('click', () => closeAllDrawers());

    el.btnToggleFx?.addEventListener('click', () => {
      if (!fxController) return;
      const next = !fxController.isEnabled();
      fxController.setEnabled(next);
      el.btnToggleFx.textContent = next ? '✨ Hiệu ứng: Bật' : '✨ Hiệu ứng: Tắt';
    });
    if (el.btnToggleFx && fxController) {
      el.btnToggleFx.textContent = fxController.isEnabled() ? '✨ Hiệu ứng: Bật' : '✨ Hiệu ứng: Tắt';
    }

    document.addEventListener('click', (e) => {
      if (activeReactionTargetId && !e.target.closest('.seat-reaction-popover') && !e.target.closest('.ek-seat-card')) {
        closeReactionPopover();
      }
    });
  }

  function renderLobby(state, isHost) {
    const cfg = state.lobbyConfigs?.['exploding-kittens'] || state.gameConfig || {};
    const evalInfo = cfg.evaluation || {};
    const rec = evalInfo.recommended || {};
    const enabledSet = new Set(cfg.expansions || []);
    const recSet = new Set(rec.expansions || []);

    if (el.recBanner) {
      el.recBanner.innerHTML = `
        <div class="ek-rec-header">
          <div class="ek-rec-title">💡 Đề xuất cho ${rec.playerCount || state.players.length} người: Trộn ${rec.recommendedCount ?? 1} bản mở rộng</div>
          ${isHost && cfg.mode === 'custom' ? '<button type="button" id="ek-btn-apply-rec" class="btn btn-xs btn-primary">Áp dụng bộ đề xuất</button>' : ''}
        </div>
        <div class="hint">${escapeHtml(rec.reason || '')}</div>
        <div style="font-size:0.78rem;color:#fde68a">
          Gồm: <strong>${(rec.expansions || []).map((id) => EK_EXPANSION_LABELS[id] || id).join(' + ')}</strong>
        </div>
      `;
      document.getElementById('ek-btn-apply-rec')?.addEventListener('click', () => {
        ctx.emitAck('lobby:updateConfig', { applyRecommended: true });
      });
    }

    if (el.recTable && Array.isArray(cfg.recommendationTable)) {
      const pCount = state.players.length;
      el.recTable.innerHTML = cfg.recommendationTable
        .map((row) => {
          const isCur = pCount >= row.minPlayers && pCount <= row.maxPlayers;
          return `
            <div class="ek-rec-row${isCur ? ' current' : ''}">
              <div>
                <strong>${escapeHtml(row.label)}</strong> → <strong>${row.recommendedCount} bản</strong>
                <div class="hint">${escapeHtml(row.expansionNames.join(', '))}</div>
              </div>
              <div class="hint" style="max-width:46%;text-align:right">${escapeHtml(row.reason)}</div>
            </div>
          `;
        })
        .join('');
    }

    if (el.healthBar) {
      const cls = String(evalInfo.health || 'OPTIMAL').toLowerCase();
      el.healthBar.className = `ek-health-bar ${cls}`;
      el.healthBar.innerHTML = `
        <span>📦 ${escapeHtml(evalInfo.summaryText || '')}</span>
        ${evalInfo.warningText ? `<span style="font-weight:600">${escapeHtml(evalInfo.warningText)}</span>` : '<span>✅ Độ dày chuẩn đẹp</span>'}
      `;
    }

    el.modeGroup?.querySelectorAll('button[data-ekmode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.ekmode === cfg.mode);
      btn.disabled = !isHost;
    });

    if (el.expGrid && Array.isArray(cfg.expansionCatalog)) {
      el.expGrid.innerHTML = cfg.expansionCatalog
        .map((exp) => {
          const isOn = enabledSet.has(exp.id);
          const isRec = recSet.has(exp.id);
          return `
            <button type="button" class="ek-exp-card${isOn ? ' active' : ''}" data-expid="${escapeHtml(exp.id)}"${isHost ? '' : ' disabled'}>
              <div class="ek-exp-top">
                <span class="ek-exp-name">${exp.icon} ${escapeHtml(exp.name)}</span>
                <div class="ek-exp-badges">
                  ${isRec ? '<span class="ek-pill-mini rec">Đề xuất</span>' : ''}
                  <span class="ek-pill-mini">+${exp.cardCount} lá</span>
                  <span class="ek-pill-mini">${isOn ? '✅ BẬT' : '⬜ TẮT'}</span>
                </div>
              </div>
              <div class="ek-exp-desc">${escapeHtml(exp.tagline)}</div>
            </button>
          `;
        })
        .join('');
    }

    el.cfgTimerGroup?.querySelectorAll('button[data-ektimer]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.ektimer) === Number(cfg.turnTimeoutSec || 60));
      btn.disabled = !isHost;
    });
  }

  function getStartStatus(state, isHost) {
    const count = state.players.length;
    const cfg = state.lobbyConfigs?.['exploding-kittens'] || state.gameConfig || {};
    const evalInfo = cfg.evaluation;
    if (count < 2) return { canStart: false, label: 'Bắt đầu game (Cần tối thiểu 2 người)' };
    if (count > 10) return { canStart: false, label: 'Quá 10 người — không thể bắt đầu' };
    if (evalInfo && !evalInfo.canStart) {
      return { canStart: false, label: 'Thiếu bài — Hãy bật thêm bản mở rộng' };
    }
    if (!isHost) return { canStart: false, label: 'Chờ chủ phòng bắt đầu...' };
    return { canStart: true, label: `Bắt đầu Mèo Nổ (${count} người • ${(cfg.expansions || []).length} bản mở rộng)` };
  }

  function renderCardHtml(card, opts = {}) {
    if (card.id === 'HIDDEN_BLIND') {
      return `
        <button type="button" class="ek-blind-card${opts.selected ? ' selected' : ''}" data-hand-index="${opts.index}"${opts.disabled ? ' disabled' : ''}>
          <span style="font-size:1.8rem">🍑🙈</span>
          <strong style="font-size:0.78rem">Bị Mù Bài</strong>
          <span style="font-size:0.65rem;text-align:center">Bấm để đánh mù lá này!</span>
        </button>
      `;
    }
    const def = EK_CARDS[card.id] || card;
    const cat = def.category || 'ACTION';
    const expLabel = EK_EXPANSION_LABELS[def.expansion] || def.expansion || '';
    const dataAttr = opts.stashIndex !== undefined
      ? `data-stash-index="${opts.stashIndex}"`
      : opts.index !== undefined
        ? `data-hand-index="${opts.index}"`
        : '';
    const tag = opts.interactive ? 'button' : 'div';
    const typeAttr = opts.interactive ? ' type="button"' : '';
    return `
      <${tag}${typeAttr} class="ek-card cat-${escapeHtml(cat)}${opts.selected ? ' selected' : ''}" ${dataAttr}${opts.disabled ? ' disabled' : ''}>
        <img class="ek-card-art" src="${ekCardArtUrl(card.id)}" alt="${escapeHtml(def.name)}" />
        ${expLabel ? `<span class="ek-card-exp-tag">${escapeHtml(expLabel)}</span>` : ''}
        ${card.marked ? '<span class="ek-card-marked-tag">👁️ Lộ</span>' : ''}
        <div class="ek-card-body">
          <div class="ek-card-name">${escapeHtml(def.name)}</div>
          <div class="ek-card-desc">${escapeHtml(def.shortDesc || '')}</div>
        </div>
      </${tag}>
    `;
  }

  function renderSeats(state) {
    if (!el.seatsLayer) return;
    const opponents = getOrderedOpponents(state.players, state.myPlayerId);
    const positions = computeSeatPositions(opponents.length, { cx: 50, cy: 48, rx: 42.5, ry: 39 });

    el.seatsLayer.innerHTML = opponents
      .map((p, idx) => {
        const pos = positions[idx] || { xPct: 50, yPct: 20 };
        const cls = [
          'ek-seat',
          p.isTurn ? 'is-turn' : '',
          p.isZombie ? 'is-zombie' : '',
          !p.alive && !p.isZombie ? 'is-dead' : '',
        ]
          .filter(Boolean)
          .join(' ');

        const badges = [];
        badges.push(`<span class="ek-badge cards">🃏 ${p.handCount}</span>`);
        if (p.stashCount > 0) badges.push(`<span class="ek-badge stash">👑 ${p.stashCount}</span>`);
        if (p.isZombie) badges.push('<span class="ek-badge zombie">🧟 Xác Sống</span>');
        else if (!p.alive) badges.push('<span class="ek-badge">💥 Đã nổ</span>');
        if (p.blind) badges.push('<span class="ek-badge blind">🙈 Mù</span>');
        if (p.annoyed) badges.push('<span class="ek-badge annoy">💢 Khóa</span>');
        if (p.illTakeThatCount > 0) badges.push(`<span class="ek-badge trap">🧲 ×${p.illTakeThatCount}</span>`);
        if (state.barkingPending?.ownerId === p.id) badges.push('<span class="ek-badge bark">🐶 Sủa</span>');
        (p.timebombs || []).forEach((tb) => {
          badges.push(`<span class="ek-badge bomb">⏱️ ${tb.turnsLeft}</span>`);
        });

        const markedHtml =
          p.markedCards && p.markedCards.length > 0
            ? `<div class="ek-marked-row">${p.markedCards.map((mc) => `<span class="ek-marked-chip">👁️ ${escapeHtml(mc.name)}</span>`).join('')}</div>`
            : '';

        const reactMap = { TRUST: '👍 Tin', SUSPECT: '💣 Có Bom', PANIC: '😱 Cứu!' };
        const reactHtml = p.reaction
          ? `<div class="ek-seat-react-tag">${reactMap[p.reaction.reaction] || ''}</div>`
          : '';

        return `
          <div class="${cls}" style="--seat-x:${pos.xPct}%;--seat-y:${pos.yPct}%" data-fx-anchor="${escapeHtml(p.id)}" data-seat-id="${escapeHtml(p.id)}">
            <div class="ek-seat-card">
              <div class="ek-seat-head">
                <span class="ek-seat-name">${p.isTurn ? '👉 ' : ''}${escapeHtml(p.name)}</span>
                ${!p.connected ? '<span class="ek-badge">⚡</span>' : ''}
              </div>
              <div class="ek-seat-meta">${badges.join('')}</div>
              ${markedHtml}
              ${reactHtml}
            </div>
          </div>
        `;
      })
      .join('');

    el.seatsLayer.querySelectorAll('.ek-seat[data-seat-id]').forEach((seatEl) => {
      seatEl.addEventListener('click', (e) => {
        e.stopPropagation();
        openReactionPopover(seatEl.dataset.seatId);
      });
    });
  }

  function renderCenterHub(state) {
    if (el.bombOdds) {
      const odds = state.bombOdds || {
        percent: 0,
        bombCount: 0,
        explodingCount: 0,
        implodingCount: 0,
        timebombCount: 0,
        drawPileCount: state.drawPileCount ?? 0,
        guaranteedFaceUp: Boolean(state.topCardFaceUp),
        hasStreakingInGame: false,
      };
      const pct = Math.max(0, Math.min(100, Number(odds.percent) || 0));
      const tier =
        odds.guaranteedFaceUp || pct >= 60
          ? 'tier-critical'
          : pct >= 35
            ? 'tier-danger'
            : pct >= 15
              ? 'tier-warn'
              : 'tier-safe';
      const pctText = odds.guaranteedFaceUp
        ? '100% (Mèo Nổ Sập ngửa!)'
        : `${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`;

      const details = [];
      if (odds.explodingCount > 0) details.push(`💣 ${odds.explodingCount}`);
      if (odds.implodingCount > 0) details.push(`🌀 ${odds.implodingCount}`);
      if (odds.timebombCount > 0) details.push(`⏱️ ${odds.timebombCount}`);
      const detailText = details.length > 0 ? details.join(' • ') : '0 bom';

      el.bombOdds.className = `ek-bomb-odds ${tier}`;
      el.bombOdds.innerHTML = `
        <div class="ek-bomb-odds-top">
          <span class="ek-bomb-odds-label">💣 Tỉ lệ bốc trúng bom</span>
          <span class="ek-bomb-odds-pct">${escapeHtml(pctText)}</span>
        </div>
        <div class="ek-bomb-meter">
          <div class="ek-bomb-meter-fill" style="width:${pct}%"></div>
        </div>
        <div class="ek-bomb-odds-sub">
          <span>${odds.bombCount} bom / ${odds.drawPileCount} lá (${detailText})</span>
          ${odds.hasStreakingInGame ? '<span>🏃 Bao gồm bom có thể đang được giấu</span>' : ''}
        </div>
      `;
    }

    if (el.drawCount) el.drawCount.textContent = String(state.drawPileCount ?? 0);
    if (el.drawAnchor) {
      const wrap = el.drawAnchor.querySelector('.ek-deck-img-wrap');
      const img = el.drawAnchor.querySelector('img');
      if (wrap) wrap.classList.toggle('faceup-danger', Boolean(state.topCardFaceUp));
      if (img) img.src = state.topCardFaceUp ? ekCardArtUrl('IMPLODING_KITTEN') : ekCardArtUrl('card-back');
    }

    if (el.discardAnchor) {
      const top = state.topDiscard;
      el.discardAnchor.innerHTML = `
        <div class="ek-deck-img-wrap">
          <img src="${top ? ekCardArtUrl(top.id) : ekCardArtUrl('card-back')}" alt="Chồng bỏ" style="${top ? '' : 'opacity:0.35'}" />
          <span class="ek-pile-count">${state.discardPileCount || 0}</span>
        </div>
        <span class="hint">${top ? escapeHtml(top.name) : 'Chồng bỏ'}</span>
      `;
    }

    if (el.matStrip) {
      if (state.mat && state.mat.enabled) {
        el.matStrip.classList.remove('hidden');
        el.matStrip.innerHTML = `
          <strong>⚖️ Thảm Thiện–Ác</strong>
          <span>😇 Mèo Chúa: ${state.mat.godcatAvailable ? 'Trên thảm' : 'Đã rút'}</span>
          <span>😈 Mèo Quỷ: ${state.mat.devilcatAvailable ? 'Trên thảm' : 'Đang ẩn'}</span>
        `;
      } else {
        el.matStrip.classList.add('hidden');
      }
    }

    if (el.centerActions) {
      const isMyTurn = state.phase === 'EK_PLAY_TURN' && state.activePlayerId === state.myPlayerId;
      const drawWarn = state.topCardFaceUp ? '⚠️ MÈO NỔ SẬP ĐANG NGỬA!' : '';
      const hand = state.myState?.hand || [];
      const stash = state.myState?.stash || [];
      const shuffleHandIdx = !state.myState?.blind && !state.myState?.annoyed
        ? hand.findIndex((c) => c.id === 'SHUFFLE')
        : -1;
      const shuffleStashIdx = shuffleHandIdx === -1 && !state.myState?.annoyed
        ? stash.findIndex((c) => c.id === 'SHUFFLE')
        : -1;
      const canQuickShuffle = isMyTurn && (shuffleHandIdx !== -1 || shuffleStashIdx !== -1);

      el.centerActions.innerHTML = `
        ${drawWarn ? `<div class="ek-badge bomb">${drawWarn}</div>` : ''}
        <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">
          ${isMyTurn ? '<button type="button" id="btn-ek-draw" class="btn btn-primary">🃏 Rút bài (Kết thúc 1 lượt)</button>' : ''}
          ${canQuickShuffle ? '<button type="button" id="btn-ek-quick-shuffle" class="btn btn-secondary">🔀 Xốc bài</button>' : ''}
        </div>
      `;
      document.getElementById('btn-ek-draw')?.addEventListener('click', () => {
        ctx.emitGameEvent('ek:drawCard', {});
      });
      document.getElementById('btn-ek-quick-shuffle')?.addEventListener('click', () => {
        if (shuffleHandIdx !== -1) {
          ctx.emitGameEvent('ek:playCard', { cardIndices: [shuffleHandIdx] });
        } else if (shuffleStashIdx !== -1) {
          ctx.emitGameEvent('ek:playCard', { cardIndices: [shuffleStashIdx], useStash: true });
        }
      });
    }
  }

  function renderPublicAndNope(state) {
    if (el.publicPeek) {
      if (state.publicPeek && Array.isArray(state.publicPeek.cards) && state.publicPeek.cards.length > 0) {
        el.publicPeek.classList.remove('hidden');
        el.publicPeek.innerHTML = `
          <div><strong>${escapeHtml(state.publicPeek.title)}</strong></div>
          <div class="ek-mini-art-row">
            ${state.publicPeek.cards.map((c, i) => `
              <div class="ek-mini-card">
                <img src="${ekCardArtUrl(c.id)}" alt="${escapeHtml(c.name)}" />
                <span>#${i + 1}: ${escapeHtml(c.name)}</span>
              </div>
            `).join('')}
          </div>
        `;
      } else {
        el.publicPeek.classList.add('hidden');
        el.publicPeek.innerHTML = '';
      }
    }

    if (el.nopeBanner) {
      const pn = state.pendingNope;
      if (state.phase === 'EK_NOPE_WINDOW' && pn) {
        el.nopeBanner.classList.remove('hidden');
        el.nopeBanner.classList.toggle('canceled', Boolean(pn.isCurrentlyCanceled));
        const actorName = state.players.find((p) => p.id === pn.actorId)?.name || '?';
        const targetName = pn.targetId ? state.players.find((p) => p.id === pn.targetId)?.name : null;
        const statusText = pn.isCurrentlyCanceled ? '🚫 ĐANG BỊ HỦY (NOPE)' : '✅ ĐANG ĐƯỢC GIỮ (YEP)';
        el.nopeBanner.innerHTML = `
          <div>
            <strong>⚡ ${escapeHtml(actorName)}</strong> đánh <strong>${escapeHtml(pn.label)}</strong>${targetName ? ` → <strong>${escapeHtml(targetName)}</strong>` : ''}
            <div style="font-size:0.84rem;margin-top:3px">Chuỗi Nope: ×${pn.nopeCount} • <strong>${statusText}</strong> (${pn.passedCount}/${pn.totalEligible} bỏ qua)</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${pn.canNope ? '<button type="button" id="btn-ek-play-nope" class="btn btn-primary">🚫 Đánh NOPE!</button>' : ''}
            ${pn.canAntiShuffle ? '<button type="button" id="btn-ek-anti-shuffle" class="btn btn-secondary">🔒 Cấm Xáo Bài!</button>' : ''}
            ${pn.canPass ? '<button type="button" id="btn-ek-pass-nope" class="btn btn-ghost">✅ Bỏ qua</button>' : ''}
          </div>
        `;
        document.getElementById('btn-ek-play-nope')?.addEventListener('click', () => {
          ctx.emitGameEvent('ek:playNope', {});
        });
        document.getElementById('btn-ek-anti-shuffle')?.addEventListener('click', () => {
          ctx.emitGameEvent('ek:playNow', { cardId: 'ANTI_SHUFFLE' });
        });
        document.getElementById('btn-ek-pass-nope')?.addEventListener('click', () => {
          ctx.emitGameEvent('ek:passNope', {});
        });
      } else {
        el.nopeBanner.classList.add('hidden');
        el.nopeBanner.innerHTML = '';
      }
    }
  }

  function renderPrivateNotices(state) {
    if (!el.privateNotices) return;
    const notices = (state.privateNotices || []).filter((n) => !dismissedNoticeIds.has(n.id));
    el.privateNotices.innerHTML = notices
      .map((n) => `
        <div class="ek-private-notice">
          <div>
            <strong>${escapeHtml(n.title)}</strong>
            ${(n.lines || []).map((line) => `<div>${escapeHtml(line)}</div>`).join('')}
            ${n.cards && n.cards.length > 0 ? `<div class="ek-mini-art-row">${n.cards.map((c, i) => `<div class="ek-mini-card"><img src="${ekCardArtUrl(c.id)}" alt="" /><span>#${i + 1}: ${escapeHtml(c.name)}</span></div>`).join('')}</div>` : ''}
          </div>
          <button type="button" class="btn btn-xs btn-ghost" data-dismiss-notice="${escapeHtml(n.id)}">Đã hiểu</button>
        </div>
      `)
      .join('');

    el.privateNotices.querySelectorAll('button[data-dismiss-notice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        dismissedNoticeIds.add(btn.dataset.dismissNotice);
        renderPrivateNotices(state);
      });
    });
  }

  function renderPositionPickerHtml(maxPos, currentPos, buttonLabel, submitId) {
    const mid = Math.floor(maxPos / 2);
    return `
      <div class="ek-chip-row">
        <button type="button" class="ek-pick-chip" data-quick-pos="0">Đỉnh (#1)</button>
        ${maxPos >= 1 ? '<button type="button" class="ek-pick-chip" data-quick-pos="1">Thứ #2</button>' : ''}
        ${maxPos >= 2 ? '<button type="button" class="ek-pick-chip" data-quick-pos="2">Thứ #3</button>' : ''}
        <button type="button" class="ek-pick-chip" data-quick-pos="${mid}">Giữa (#${mid + 1})</button>
        <button type="button" class="ek-pick-chip" data-quick-pos="${maxPos}">Đáy (#${maxPos + 1})</button>
        <button type="button" class="ek-pick-chip" data-quick-pos="${Math.floor(Math.random() * (maxPos + 1))}">🎲 Ngẫu nhiên</button>
      </div>
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
        <input id="ek-pos-range" type="range" min="0" max="${maxPos}" value="${Math.min(maxPos, currentPos)}" style="flex:1;min-width:160px" />
        <span>Vị trí từ trên xuống: <strong id="ek-pos-label">#${Math.min(maxPos, currentPos) + 1}</strong> / ${maxPos + 1}</span>
      </div>
      <button type="button" id="${submitId}" class="btn btn-primary">${escapeHtml(buttonLabel)}</button>
    `;
  }

  function wirePositionPicker(maxPos, onSubmit) {
    const range = document.getElementById('ek-pos-range');
    const label = document.getElementById('ek-pos-label');
    if (range && label) {
      range.addEventListener('input', () => {
        selectedInsertPos = Number(range.value);
        label.textContent = `#${selectedInsertPos + 1}`;
      });
    }
    el.resolvePanel.querySelectorAll('button[data-quick-pos]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedInsertPos = Math.max(0, Math.min(maxPos, Number(btn.dataset.quickPos)));
        if (range) range.value = String(selectedInsertPos);
        if (label) label.textContent = `#${selectedInsertPos + 1}`;
      });
    });
    el.resolvePanel.querySelector('button.btn-primary')?.addEventListener('click', () => {
      onSubmit(Math.max(0, Math.min(maxPos, selectedInsertPos)));
    });
  }

  function renderResolvePanel(state) {
    if (!el.resolvePanel) return;

    if (state.phase === 'EK_RESOLVE_DEFUSE' && state.pendingDefuse) {
      const pd = state.pendingDefuse;
      el.resolvePanel.classList.remove('hidden');
      if (!pd.isMe) {
        const pname = state.players.find((p) => p.id === pd.playerId)?.name || '?';
        el.resolvePanel.innerHTML = `<strong>🛠️ ${escapeHtml(pname)} đang Gỡ Bom và chọn vị trí giấu bom...</strong>`;
        return;
      }

      const opts = pd.defuseOptions || [];
      if (!selectedDefuseCardId || !opts.some((o) => o.id === selectedDefuseCardId)) {
        selectedDefuseCardId = opts[0]?.id || 'DEFUSE';
      }
      const defBtns = opts
        .map((o) => `<button type="button" class="ek-pick-chip${selectedDefuseCardId === o.id ? ' active' : ''}" data-def-id="${escapeHtml(o.id)}">${escapeHtml(o.name)}</button>`)
        .join('');

      let zombieHtml = '';
      if (selectedDefuseCardId === 'ZOMBIE_KITTEN' && pd.zombies && pd.zombies.length > 0) {
        if (!selectedReviveTargetId || !pd.zombies.some((z) => z.id === selectedReviveTargetId)) {
          selectedReviveTargetId = pd.zombies[0].id;
        }
        zombieHtml = `
          <div class="hint">Chọn Xác Sống muốn hồi sinh:</div>
          <div class="ek-chip-row">
            ${pd.zombies.map((z) => `<button type="button" class="ek-pick-chip${selectedReviveTargetId === z.id ? ' active' : ''}" data-revive-id="${escapeHtml(z.id)}">🧟 ${escapeHtml(z.name)}</button>`).join('')}
          </div>
        `;
      }

      const isInsertNeeded = pd.bombType === 'EXPLODING';
      el.resolvePanel.innerHTML = `
        <strong>🛠️ Bạn rút trúng ${pd.bombType === 'TIMEBOMB' ? 'Bom Hẹn Giờ hết giờ' : pd.bombType === 'DEVILCAT' ? 'Mèo Quỷ' : 'Mèo Nổ'}! Chọn lá Gỡ Bom:</strong>
        <div class="ek-chip-row">${defBtns}</div>
        ${zombieHtml}
        ${isInsertNeeded ? renderPositionPickerHtml(pd.maxPosition, selectedInsertPos, '🛠️ Gỡ Bom & Giấu vào chồng rút', 'btn-ek-submit-defuse') : '<button type="button" id="btn-ek-submit-defuse" class="btn btn-primary">🛠️ Xác nhận Gỡ Bom</button>'}
      `;

      el.resolvePanel.querySelectorAll('button[data-def-id]').forEach((b) => {
        b.addEventListener('click', () => {
          selectedDefuseCardId = b.dataset.defId;
          renderResolvePanel(state);
        });
      });
      el.resolvePanel.querySelectorAll('button[data-revive-id]').forEach((b) => {
        b.addEventListener('click', () => {
          selectedReviveTargetId = b.dataset.reviveId;
          renderResolvePanel(state);
        });
      });
      if (isInsertNeeded) {
        wirePositionPicker(pd.maxPosition, (pos) => {
          ctx.emitGameEvent('ek:defuse', {
            defuseCardId: selectedDefuseCardId,
            position: pos,
            reviveTargetId: selectedReviveTargetId,
          });
        });
      } else {
        document.getElementById('btn-ek-submit-defuse')?.addEventListener('click', () => {
          ctx.emitGameEvent('ek:defuse', {
            defuseCardId: selectedDefuseCardId,
            reviveTargetId: selectedReviveTargetId,
          });
        });
      }
      return;
    }

    if (state.phase === 'EK_RESOLVE_IMPLODING_INSERT' && state.pendingImploding) {
      const pi = state.pendingImploding;
      el.resolvePanel.classList.remove('hidden');
      if (!pi.isMe) {
        const pname = state.players.find((p) => p.id === pi.playerId)?.name || '?';
        el.resolvePanel.innerHTML = `<strong>🌀 ${escapeHtml(pname)} vừa lật ngửa Mèo Nổ Sập và đang chọn chỗ đặt lại...</strong>`;
        return;
      }
      el.resolvePanel.innerHTML = `
        <strong>🌀 Mèo Nổ Sập đã lật NGỬA! Chọn vị trí nhét lại (người sau rút trúng sẽ nổ ngay!):</strong>
        ${renderPositionPickerHtml(pi.maxPosition, selectedInsertPos, '🌀 Đặt Mèo Nổ Sập vào chồng rút', 'btn-ek-submit-imp')}
      `;
      wirePositionPicker(pi.maxPosition, (pos) => {
        ctx.emitGameEvent('ek:implodingInsert', { position: pos });
      });
      return;
    }

    if (state.phase === 'EK_RESOLVE_ACTION' && state.pendingAction) {
      const pa = state.pendingAction;
      el.resolvePanel.classList.remove('hidden');
      const actorName = state.players.find((p) => p.id === pa.actorId)?.name || '?';

      if (!pa.isMyPrompt) {
        const waiterName = pa.promptPlayerId ? state.players.find((p) => p.id === pa.promptPlayerId)?.name || '?' : 'cả bàn';
        el.resolvePanel.innerHTML = `<strong>⏳ Đang chờ ${escapeHtml(waiterName)} xử lý (${escapeHtml(pa.type)})...</strong>`;
        return;
      }

      if (pa.type === 'REORDER_TOP' || pa.type === 'SHARE_TOP') {
        const cards = pa.topCards || [];
        if (reorderOrder.length !== cards.length) {
          reorderOrder = cards.map((_, i) => i);
        }
        el.resolvePanel.innerHTML = `
          <strong>${pa.type === 'SHARE_TOP' ? '🤝 Chia Sẻ Tương Lai' : '✨ Đổi Tương Lai'} — Sắp xếp thứ tự (trái là đỉnh #1):</strong>
          <div class="ek-mini-art-row">
            ${reorderOrder.map((origIdx, posIdx) => {
              const c = cards[origIdx];
              return `
                <div class="ek-mini-card" style="width:105px">
                  <img src="${ekCardArtUrl(c.id)}" alt="" />
                  <span>#${posIdx + 1}: ${escapeHtml(c.name)}</span>
                  <div style="display:flex;justify-content:center;gap:4px;margin-top:4px">
                    <button type="button" class="btn btn-xs btn-ghost" data-move-left="${posIdx}"${posIdx === 0 ? ' disabled' : ''}>◀</button>
                    <button type="button" class="btn btn-xs btn-ghost" data-move-right="${posIdx}"${posIdx === reorderOrder.length - 1 ? ' disabled' : ''}>▶</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
          <button type="button" id="btn-ek-submit-order" class="btn btn-primary">✅ Xác nhận thứ tự mới</button>
        `;
        el.resolvePanel.querySelectorAll('button[data-move-left]').forEach((b) => {
          b.addEventListener('click', () => {
            const p = Number(b.dataset.moveLeft);
            [reorderOrder[p - 1], reorderOrder[p]] = [reorderOrder[p], reorderOrder[p - 1]];
            renderResolvePanel(state);
          });
        });
        el.resolvePanel.querySelectorAll('button[data-move-right]').forEach((b) => {
          b.addEventListener('click', () => {
            const p = Number(b.dataset.moveRight);
            [reorderOrder[p + 1], reorderOrder[p]] = [reorderOrder[p], reorderOrder[p + 1]];
            renderResolvePanel(state);
          });
        });
        document.getElementById('btn-ek-submit-order')?.addEventListener('click', () => {
          ctx.emitGameEvent('ek:resolveAction', { order: reorderOrder });
        });
        return;
      }

      if (pa.type === 'BURY_INSERT' && pa.card) {
        el.resolvePanel.innerHTML = `
          <strong>🕳️ Chôn Vùi — Lá trên cùng là: ${escapeHtml(pa.card.name)}. Chọn vị trí chôn xuống:</strong>
          <div class="ek-mini-art-row">
            <div class="ek-mini-card" style="width:105px"><img src="${ekCardArtUrl(pa.card.id)}" alt="" /><span>${escapeHtml(pa.card.name)}</span></div>
          </div>
          ${renderPositionPickerHtml(pa.maxPosition, selectedInsertPos, '🕳️ Chôn lá bài & Kết thúc lượt', 'btn-ek-submit-bury')}
        `;
        wirePositionPicker(pa.maxPosition, (pos) => {
          ctx.emitGameEvent('ek:resolveAction', { position: pos });
        });
        return;
      }

      if (pa.type === 'COMBO_5_PICK') {
        const list = (state.discardPileForCombo5 || []).filter(
          (c) => c.id !== 'EXPLODING_KITTEN' && c.id !== 'IMPLODING_KITTEN' && c.id !== 'TIMEBOMB_KITTEN',
        );
        el.resolvePanel.innerHTML = `
          <strong>🐾 Combo 5 lá — Chọn 1 lá từ chồng bài bỏ để lấy lên tay:</strong>
          <div class="ek-chip-row">
            ${list.map((c) => `<button type="button" class="ek-pick-chip" data-discard-idx="${c.idx}">${escapeHtml(c.name)}</button>`).join('')}
          </div>
        `;
        el.resolvePanel.querySelectorAll('button[data-discard-idx]').forEach((b) => {
          b.addEventListener('click', () => {
            ctx.emitGameEvent('ek:resolveAction', { discardIndex: Number(b.dataset.discardIdx) });
          });
        });
        return;
      }

      if (
        pa.type === 'FAVOR_GIVE' ||
        pa.type === 'GARBAGE_COLLECTION_PICK' ||
        pa.type === 'POTLUCK_PICK' ||
        pa.type === 'FEED_THE_DEAD_PICK' ||
        pa.type === 'GRAVE_ROBBER_PICK'
      ) {
        const myHand = state.myState.hand || [];
        const titles = {
          FAVOR_GIVE: `🙏 ${escapeHtml(actorName)} Xin Xỏ bạn! Chọn 1 lá trên tay để đưa:`,
          GARBAGE_COLLECTION_PICK: '🗑️ Thu Gom Rác — Chọn 1 lá trên tay để nhét vào chồng rút:',
          POTLUCK_PICK: `🍲 Tiệc Chung (${pa.collectedCount}/${pa.totalCount}) — Chọn 1 lá đặt lên đỉnh chồng rút:`,
          FEED_THE_DEAD_PICK: '🍖 Hiến Tế Xác Sống — Chọn 1 lá trên tay đưa cho Xác Sống:',
          GRAVE_ROBBER_PICK: '🪦 Đào Mộ — Xác Sống phải chọn 1 lá xáo vào chồng rút:',
        };
        el.resolvePanel.innerHTML = `
          <strong>${titles[pa.type]}</strong>
          <div class="ek-chip-row">
            ${myHand.map((c, idx) => `<button type="button" class="ek-pick-chip" data-give-idx="${idx}">${escapeHtml(c.name)}</button>`).join('')}
          </div>
        `;
        el.resolvePanel.querySelectorAll('button[data-give-idx]').forEach((b) => {
          b.addEventListener('click', () => {
            ctx.emitGameEvent('ek:resolveAction', { cardIndex: Number(b.dataset.giveIdx) });
          });
        });
        return;
      }

      if (pa.type === 'BARKING_RETURN') {
        const myHand = state.myState.hand || [];
        const need = Math.min(pa.returnCount, myHand.length);
        barkingReturnIndices = barkingReturnIndices.filter((i) => i < myHand.length);
        el.resolvePanel.innerHTML = `
          <strong>🐶 Mèo Sủa — Chọn đúng ${need} lá trên tay để trả lại (đã chọn ${barkingReturnIndices.length}/${need}):</strong>
          <div class="ek-chip-row">
            ${myHand.map((c, idx) => `<button type="button" class="ek-pick-chip${barkingReturnIndices.includes(idx) ? ' active' : ''}" data-bark-idx="${idx}">${escapeHtml(c.name)}</button>`).join('')}
          </div>
          <button type="button" id="btn-ek-bark-return" class="btn btn-primary"${barkingReturnIndices.length === need ? '' : ' disabled'}>🐶 Trả lại ${need} lá</button>
        `;
        el.resolvePanel.querySelectorAll('button[data-bark-idx]').forEach((b) => {
          b.addEventListener('click', () => {
            const idx = Number(b.dataset.barkIdx);
            if (barkingReturnIndices.includes(idx)) {
              barkingReturnIndices = barkingReturnIndices.filter((x) => x !== idx);
            } else if (barkingReturnIndices.length < need) {
              barkingReturnIndices.push(idx);
            }
            renderResolvePanel(state);
          });
        });
        document.getElementById('btn-ek-bark-return')?.addEventListener('click', () => {
          ctx.emitGameEvent('ek:resolveAction', { cardIndices: barkingReturnIndices });
          barkingReturnIndices = [];
        });
        return;
      }

      if (pa.type === 'DIG_DEEPER_DECIDE' && pa.topCard) {
        el.resolvePanel.innerHTML = `
          <strong>⛏️ Đào Sâu Hơn — Lá trên cùng là "${escapeHtml(pa.topCard.name)}":</strong>
          <div class="ek-mini-art-row">
            <div class="ek-mini-card" style="width:105px"><img src="${ekCardArtUrl(pa.topCard.id)}" alt="" /><span>${escapeHtml(pa.topCard.name)}</span></div>
          </div>
          <div class="ek-chip-row">
            <button type="button" id="btn-ek-dig-keep" class="btn btn-primary">✅ Lấy lá này</button>
            <button type="button" id="btn-ek-dig-skip" class="btn btn-secondary">⛏️ Bỏ qua &amp; rút lá thứ 2</button>
          </div>
        `;
        document.getElementById('btn-ek-dig-keep')?.addEventListener('click', () => {
          ctx.emitGameEvent('ek:resolveAction', { keep: true });
        });
        document.getElementById('btn-ek-dig-skip')?.addEventListener('click', () => {
          ctx.emitGameEvent('ek:resolveAction', { keep: false });
        });
        return;
      }

      if (pa.type === 'ARMAGEDDON_ASSIGN') {
        const targetName = state.players.find((p) => p.id === pa.targetId)?.name || '?';
        el.resolvePanel.innerHTML = `
          <strong>⚖️ Armageddon — Chọn bí mật vị trí đặt 😇 Mèo Chúa (ô còn lại là 😈 Mèo Quỷ) cho ${escapeHtml(targetName)} đoán:</strong>
          <div class="ek-chip-row">
            <button type="button" id="btn-ek-arm-a" class="btn btn-primary">😇 Đặt Mèo Chúa ở Ô A (Ô B là Mèo Quỷ)</button>
            <button type="button" id="btn-ek-arm-b" class="btn btn-secondary">😇 Đặt Mèo Chúa ở Ô B (Ô A là Mèo Quỷ)</button>
          </div>
        `;
        document.getElementById('btn-ek-arm-a')?.addEventListener('click', () => ctx.emitGameEvent('ek:resolveAction', { godcatSlot: 'A' }));
        document.getElementById('btn-ek-arm-b')?.addEventListener('click', () => ctx.emitGameEvent('ek:resolveAction', { godcatSlot: 'B' }));
        return;
      }

      if (pa.type === 'ARMAGEDDON_PICK') {
        el.resolvePanel.innerHTML = `
          <strong>⚖️ ${escapeHtml(actorName)} thách đấu Armageddon bạn! Chọn 1 ô bí mật (1 ô là 😇 Mèo Chúa, 1 ô là 😈 Mèo Quỷ):</strong>
          <div class="ek-chip-row">
            <button type="button" id="btn-ek-pick-a" class="btn btn-primary">❓ Chọn Ô A</button>
            <button type="button" id="btn-ek-pick-b" class="btn btn-secondary">❓ Chọn Ô B</button>
          </div>
        `;
        document.getElementById('btn-ek-pick-a')?.addEventListener('click', () => ctx.emitGameEvent('ek:resolveAction', { slot: 'A' }));
        document.getElementById('btn-ek-pick-b')?.addEventListener('click', () => ctx.emitGameEvent('ek:resolveAction', { slot: 'B' }));
        return;
      }

      if (pa.type === 'SHUFFLE_INTERACTIVE') {
        const count = pa.shuffleCount || 1;
        el.resolvePanel.innerHTML = `
          <strong>🔀 Đang Xốc Chồng Bài Rút (Đã xốc ×${count} lần)</strong>
          <div class="hint">Nhấn nút Xốc bài liên tiếp nếu muốn tráo kỹ hơn trước khi rút!</div>
          <div class="ek-chip-row">
            <button type="button" id="btn-ek-shuffle-again" class="btn btn-secondary"${count >= 20 ? ' disabled' : ''}>🔀 Xốc bài! (×${count})</button>
            <button type="button" id="btn-ek-shuffle-done" class="btn btn-primary">✅ Xong, dừng xốc</button>
          </div>
        `;
        document.getElementById('btn-ek-shuffle-again')?.addEventListener('click', () => {
          ctx.emitGameEvent('ek:resolveAction', { action: 'SHUFFLE_AGAIN' });
        });
        document.getElementById('btn-ek-shuffle-done')?.addEventListener('click', () => {
          ctx.emitGameEvent('ek:resolveAction', { action: 'DONE' });
        });
        return;
      }

      if (pa.type === 'GODCAT_CHOOSE') {
        const effects = [
          'ATTACK', 'SKIP', 'SUPER_SKIP', 'REVERSE', 'DRAW_FROM_BOTTOM',
          'SHUFFLE', 'SEE_THE_FUTURE_5X', 'ALTER_THE_FUTURE',
          'FAVOR', 'BLIND_STEAL', 'MARK', 'CURSE_CAT_BUTT',
        ];
        const chosenDef = EK_CARDS[godcatEffectId] || EK_CARDS.ATTACK;
        const needsTarget = chosenDef.targetRule !== 'NONE';
        const candidates = state.players.filter((p) => p.alive && p.id !== state.myPlayerId);
        if (needsTarget && (!godcatTargetId || !candidates.some((c) => c.id === godcatTargetId))) {
          godcatTargetId = candidates[0]?.id || null;
        }
        el.resolvePanel.innerHTML = `
          <strong>😇 Mèo Chúa — Chọn sức mạnh muốn hóa thân:</strong>
          <div class="ek-chip-row">
            ${effects.map((eid) => `<button type="button" class="ek-pick-chip${godcatEffectId === eid ? ' active' : ''}" data-gc-eff="${eid}">${escapeHtml(EK_CARDS[eid].name)}</button>`).join('')}
          </div>
          ${needsTarget ? `
            <div class="hint">Chọn mục tiêu:</div>
            <div class="ek-chip-row">
              ${candidates.map((p) => `<button type="button" class="ek-pick-chip${godcatTargetId === p.id ? ' active' : ''}" data-gc-tgt="${escapeHtml(p.id)}">${escapeHtml(p.name)}</button>`).join('')}
            </div>
          ` : ''}
          <button type="button" id="btn-ek-gc-confirm" class="btn btn-primary">😇 Kích hoạt Mèo Chúa</button>
        `;
        el.resolvePanel.querySelectorAll('button[data-gc-eff]').forEach((b) => {
          b.addEventListener('click', () => {
            godcatEffectId = b.dataset.gcEff;
            renderResolvePanel(state);
          });
        });
        el.resolvePanel.querySelectorAll('button[data-gc-tgt]').forEach((b) => {
          b.addEventListener('click', () => {
            godcatTargetId = b.dataset.gcTgt;
            renderResolvePanel(state);
          });
        });
        document.getElementById('btn-ek-gc-confirm')?.addEventListener('click', () => {
          ctx.emitGameEvent('ek:resolveAction', { effectId: godcatEffectId, targetId: godcatTargetId });
        });
        return;
      }
    }

    el.resolvePanel.classList.add('hidden');
    el.resolvePanel.innerHTML = '';
  }

  function renderGameOver(state) {
    if (!el.gameoverPanel) return;
    if (state.phase !== 'GAME_OVER') {
      el.gameoverPanel.classList.add('hidden');
      el.gameoverPanel.innerHTML = '';
      return;
    }
    el.gameoverPanel.classList.remove('hidden');
    const isHost = state.hostId === state.myPlayerId;
    el.gameoverPanel.innerHTML = `
      <h3>🏆 Ván Đấu Kết Thúc!</h3>
      <p>${escapeHtml(state.matchEndReason || '')}</p>
      ${isHost ? '<button type="button" id="btn-ek-restart" class="btn btn-primary">🔁 Quay lại sảnh chờ</button>' : '<span class="hint">Chờ chủ phòng mở ván mới...</span>'}
    `;
    document.getElementById('btn-ek-restart')?.addEventListener('click', () => {
      ctx.emitAck('game:restart', {});
    });
  }

  function getLegalClientTargets(targetRule, state) {
    if (!targetRule || targetRule === 'NONE') return [];
    return state.players
      .filter((p) => {
        if (p.id === state.myPlayerId) return false;
        if (targetRule === 'OTHER_ALIVE') return p.alive;
        if (targetRule === 'OTHER_WITH_CARDS') return p.alive && (p.handCount > 0 || p.stashCount > 0);
        if (targetRule === 'OTHER_ZOMBIE') return !p.alive && p.isZombie;
        if (targetRule === 'OTHER_WITH_TIMEBOMB') return p.alive && p.timebombs && p.timebombs.length > 0;
        return false;
      })
      .map((p) => p.id);
  }

  function validateSelectedCombo(hand, indices) {
    if (!indices || indices.length === 0) return { ok: false };
    const cards = indices.map((i) => hand[i]).filter(Boolean);
    if (cards.length !== indices.length) return { ok: false };
    if (cards.length === 1) return { ok: true, mode: 'SINGLE', card: cards[0] };
    if (cards.some((c) => c.id === 'EXPLODING_KITTEN' || c.id === 'STREAKING_KITTEN')) return { ok: false };
    if (cards.length === 2 || cards.length === 3) {
      const nonWild = cards.filter((c) => c.id !== 'FERAL_CAT');
      const baseId = nonWild.length === 0 ? 'FERAL_CAT' : nonWild[0].id;
      const allMatch = nonWild.every((c) => c.id === baseId);
      const isCat = (id) => id.startsWith('CAT_') || id === 'FERAL_CAT';
      if (!allMatch) return { ok: false };
      if (nonWild.length > 0 && cards.some((c) => c.id === 'FERAL_CAT') && !isCat(baseId)) return { ok: false };
      return { ok: true, mode: cards.length === 2 ? 'COMBO_2' : 'COMBO_3' };
    }
    if (cards.length === 5) {
      const nonWild = cards.filter((c) => c.id !== 'FERAL_CAT');
      const uniq = new Set(nonWild.map((c) => c.id));
      if (uniq.size === nonWild.length) return { ok: true, mode: 'COMBO_5' };
    }
    return { ok: false };
  }

  function renderSelfDock(state) {
    if (el.selfDock && state.myPlayerId) {
      el.selfDock.dataset.fxAnchor = state.myPlayerId;
    }
    const me = state.players.find((p) => p.isSelf);
    if (el.selfName) el.selfName.textContent = me ? `${me.name} (Bạn)` : 'Bạn';

    const badges = [];
    if (state.myState.isZombie) badges.push('<span class="ek-badge zombie">🧟 Bạn là Xác Sống</span>');
    else if (!state.myState.alive) badges.push('<span class="ek-badge">💥 Đã nổ</span>');
    if (state.myState.blind) badges.push('<span class="ek-badge blind">🙈 Đang bị Mù Bài</span>');
    if (state.myState.annoyed) badges.push('<span class="ek-badge annoy">💢 Bị Khóa Chức năng</span>');
    if (me?.illTakeThatCount > 0) badges.push(`<span class="ek-badge trap">🧲 Bị bẫy ×${me.illTakeThatCount}</span>`);
    (state.myState.timebombs || []).forEach((tb) => {
      badges.push(`<span class="ek-badge bomb">⏱️ Bom hẹn giờ: ${tb.turnsLeft} lượt</span>`);
    });
    if (el.selfBadges) el.selfBadges.innerHTML = badges.join('');

    const isMyTurn = state.phase === 'EK_PLAY_TURN' && state.activePlayerId === state.myPlayerId;
    const activeName = state.players.find((p) => p.id === state.activePlayerId)?.name || '?';
    if (el.turnBanner) {
      if (isMyTurn) {
        el.turnBanner.textContent = state.myState.blind
          ? '🍑 Bạn đang bị Mù Bài! Bấm chọn 1 lá bất kỳ để đánh mù hoặc Rút bài để giải nguyền.'
          : `✨ Tới lượt bạn (${state.turnsRemaining} lượt) — Chọn 1 lá, ghép Combo 2/3/5, hoặc Rút bài!`;
      } else if (state.phase === 'EK_PLAY_TURN') {
        el.turnBanner.textContent = `⏳ Đang tới lượt ${activeName} (${state.turnsRemaining} lượt)...`;
      } else {
        el.turnBanner.textContent = '';
      }
    }

    // Now cards bar (có thể dùng ngoài lượt / khi là Zombie)
    if (el.nowBar) {
      const nowIds = state.myState.nowCardsInHand || [];
      if (nowIds.length > 0 && (state.phase === 'EK_PLAY_TURN' || state.phase === 'EK_NOPE_WINDOW') && (state.myState.alive || state.myState.isZombie)) {
        el.nowBar.classList.remove('hidden');
        el.nowBar.innerHTML = `
          <span class="hint">⚡ Lá đánh NGAY (bất cứ lúc nào):</span>
          ${nowIds.map((nid) => `<button type="button" class="ek-pick-chip" data-play-now="${escapeHtml(nid)}">${escapeHtml(EK_CARDS[nid]?.name || nid)}</button>`).join('')}
        `;
        el.nowBar.querySelectorAll('button[data-play-now]').forEach((b) => {
          b.addEventListener('click', () => ctx.emitGameEvent('ek:playNow', { cardId: b.dataset.playNow }));
        });
      } else {
        el.nowBar.classList.add('hidden');
        el.nowBar.innerHTML = '';
      }
    }

    const hand = state.myState.hand || [];
    const stash = state.myState.stash || [];
    selectedHandIndices = selectedHandIndices.filter((i) => i >= 0 && i < hand.length);
    if (selectedStashIndex !== null && selectedStashIndex >= stash.length) selectedStashIndex = null;
    if (!isMyTurn) {
      selectedHandIndices = [];
      selectedStashIndex = null;
      selectedTargetId = null;
      selectedGuessCardId = null;
    }

    if (el.stashRow) {
      if (stash.length > 0) {
        el.stashRow.classList.remove('hidden');
        el.stashRow.innerHTML = `<div class="hint" style="margin-bottom:4px">👑 Kho báu Tháp Quyền Lực (${stash.length} lá):</div><div class="ek-hand-row">${stash.map((c, idx) => renderCardHtml(c, { interactive: true, stashIndex: idx, selected: selectedStashIndex === idx, disabled: !isMyTurn })).join('')}</div>`;
        el.stashRow.querySelectorAll('button[data-stash-index]').forEach((b) => {
          b.addEventListener('click', () => {
            const idx = Number(b.dataset.stashIndex);
            selectedHandIndices = [];
            selectedStashIndex = selectedStashIndex === idx ? null : idx;
            selectedTargetId = null;
            renderSelfDock(state);
          });
        });
      } else {
        el.stashRow.classList.add('hidden');
        el.stashRow.innerHTML = '';
      }
    }

    if (el.handRow) {
      if (state.myState.blind) {
        el.handRow.className = 'ek-hand-row';
        el.handRow.innerHTML = hand
          .map((c, idx) =>
            renderCardHtml(c, {
              interactive: true,
              index: idx,
              selected: selectedHandIndices.includes(idx),
              disabled: !isMyTurn,
            }),
          )
          .join('');
      } else {
        const CAT_IDS = new Set(['CAT_TACO', 'CAT_MELON', 'CAT_POTATO', 'CAT_BEARD', 'CAT_RAINBOW', 'FERAL_CAT']);
        const DEFENSE_IDS = new Set([
          'EXPLODING_KITTEN',
          'IMPLODING_KITTEN',
          'TIMEBOMB_KITTEN',
          'STREAKING_KITTEN',
          'DEFUSE',
          'ZOMBIE_KITTEN',
        ]);
        const DEFENSE_ORDER = {
          EXPLODING_KITTEN: 0,
          IMPLODING_KITTEN: 1,
          TIMEBOMB_KITTEN: 2,
          STREAKING_KITTEN: 3,
          DEFUSE: 4,
          ZOMBIE_KITTEN: 5,
        };

        const indexed = hand.map((card, origIdx) => ({ card, origIdx }));
        const catGroup = indexed
          .filter((item) => CAT_IDS.has(item.card.id))
          .sort((a, b) => a.card.id.localeCompare(b.card.id));
        const actionGroup = indexed
          .filter((item) => !CAT_IDS.has(item.card.id) && !DEFENSE_IDS.has(item.card.id))
          .sort((a, b) => a.card.name.localeCompare(b.card.name, 'vi'));
        const defenseGroup = indexed
          .filter((item) => DEFENSE_IDS.has(item.card.id))
          .sort((a, b) => (DEFENSE_ORDER[a.card.id] ?? 9) - (DEFENSE_ORDER[b.card.id] ?? 9));

        const hasHeldBomb = defenseGroup.some(
          (i) => i.card.id === 'EXPLODING_KITTEN' || i.card.id === 'IMPLODING_KITTEN' || i.card.id === 'TIMEBOMB_KITTEN',
        );

        const renderSection = (cls, title, hint, items, emptyText) => `
          <div class="ek-hand-group ${cls}">
            <div class="ek-hand-group-head">
              <span>${title} (${items.length})</span>
              <span class="hint">${hint}</span>
            </div>
            ${items.length > 0
              ? `<div class="ek-hand-row">${items
                  .map((item) =>
                    renderCardHtml(item.card, {
                      interactive: true,
                      index: item.origIdx,
                      selected: selectedHandIndices.includes(item.origIdx),
                      disabled: !isMyTurn,
                    }),
                  )
                  .join('')}</div>`
              : `<div class="ek-hand-group-empty">${emptyText}</div>`}
          </div>
        `;

        el.handRow.className = 'ek-hand-groups';
        el.handRow.innerHTML = [
          renderSection(
            'group-cats',
            '🐾 1. Mèo Thường & Mèo Hoang',
            'Ghép 2/3 lá giống nhau để cướp • 5 lá khác nhau lấy bài chồng bỏ',
            catGroup,
            'Chưa có lá Mèo Thường nào',
          ),
          renderSection(
            'group-actions',
            '⚡ 2. Lá Bài Chức Năng',
            'Tấn công, Bỏ qua, Xáo bài, Tiên tri, NOPE...',
            actionGroup,
            'Chưa có lá Chức năng nào',
          ),
          renderSection(
            `group-defense${hasHeldBomb ? ' has-bomb' : ''}`,
            '🛠️ 3. Gỡ Bom & Ôm Bom (kèm Bom)',
            hasHeldBomb ? '⚠️ Đang giữ Bom trên tay!' : 'Giữ mạng khi bốc trúng Bom',
            defenseGroup,
            'Chưa có lá Gỡ Bom hay Ôm Bom nào',
          ),
        ].join('');
      }

      el.handRow.querySelectorAll('button[data-hand-index]').forEach((b) => {
        b.addEventListener('click', () => {
          const idx = Number(b.dataset.handIndex);
          selectedStashIndex = null;
          if (state.myState.blind) {
            selectedHandIndices = [idx];
          } else if (selectedHandIndices.includes(idx)) {
            selectedHandIndices = selectedHandIndices.filter((x) => x !== idx);
          } else {
            selectedHandIndices = [...selectedHandIndices, idx];
          }
          selectedTargetId = null;
          renderSelfDock(state);
        });
      });
    }

    if (!el.actionBar) return;
    if (!isMyTurn || (selectedHandIndices.length === 0 && selectedStashIndex === null)) {
      el.actionBar.classList.add('hidden');
      el.actionBar.innerHTML = '';
      return;
    }

    if (state.myState.blind && selectedHandIndices.length === 1) {
      el.actionBar.classList.remove('hidden');
      el.actionBar.innerHTML = `
        <div><strong>🍑 Đánh mù lá bài #${selectedHandIndices[0] + 1}</strong></div>
        <button type="button" id="btn-ek-confirm-play" class="btn btn-primary">🎲 Xác nhận đánh mù</button>
      `;
      document.getElementById('btn-ek-confirm-play')?.addEventListener('click', () => {
        ctx.emitGameEvent('ek:playCard', { cardIndices: selectedHandIndices });
        selectedHandIndices = [];
      });
      return;
    }

    const useStash = selectedStashIndex !== null;
    const activeBucket = useStash ? stash : hand;
    const activeIndices = useStash ? [selectedStashIndex] : selectedHandIndices;
    const combo = validateSelectedCombo(activeBucket, activeIndices);

    if (!combo.ok) {
      el.actionBar.classList.remove('hidden');
      el.actionBar.innerHTML = `
        <div class="hint" style="color:#fca5a5">⚠️ Đang chọn ${activeIndices.length} lá chưa tạo thành 1 lá hợp lệ hoặc Combo 2 / 3 / 5 lá.</div>
        <button type="button" id="btn-ek-clear-sel" class="btn btn-xs btn-ghost">Bỏ chọn</button>
      `;
      document.getElementById('btn-ek-clear-sel')?.addEventListener('click', () => {
        selectedHandIndices = [];
        selectedStashIndex = null;
        renderSelfDock(state);
      });
      return;
    }

    let title = '';
    let targetRule = 'NONE';
    let needsGuess = false;

    if (combo.mode === 'SINGLE') {
      const def = EK_CARDS[combo.card.id];
      title = `Đánh ${def.name}`;
      targetRule = def.targetRule || 'NONE';
    } else if (combo.mode === 'COMBO_2') {
      title = 'Combo 2 lá (Cướp ngẫu nhiên 1 lá)';
      targetRule = 'OTHER_WITH_CARDS';
    } else if (combo.mode === 'COMBO_3') {
      title = 'Combo 3 lá (Đòi đúng tên lá bài)';
      targetRule = 'OTHER_WITH_CARDS';
      needsGuess = true;
    } else {
      title = 'Combo 5 lá khác nhau (Nhặt 1 lá từ chồng bỏ)';
    }

    const legalTargets = getLegalClientTargets(targetRule, state);
    if (legalTargets.length > 0 && (!selectedTargetId || !legalTargets.includes(selectedTargetId))) {
      selectedTargetId = legalTargets[0];
    }

    const parts = [`<div><strong>${escapeHtml(title)}</strong></div>`];
    if (targetRule !== 'NONE') {
      if (legalTargets.length === 0) {
        parts.push('<div class="hint" style="color:#fca5a5">Không có mục tiêu hợp lệ.</div>');
      } else {
        parts.push('<div class="hint">Chọn mục tiêu:</div>');
        parts.push(
          `<div class="ek-chip-row">${legalTargets
            .map((tid) => {
              const tp = state.players.find((p) => p.id === tid);
              return `<button type="button" class="ek-pick-chip${selectedTargetId === tid ? ' active' : ''}" data-ek-target="${escapeHtml(tid)}">${escapeHtml(tp?.name || '?')}</button>`;
            })
            .join('')}</div>`,
        );
      }
    }

    if (needsGuess) {
      const activeIds = state.activeCardIds || Object.keys(EK_CARDS);
      const guessPool = activeIds.filter((id) => id !== 'EXPLODING_KITTEN' && id !== 'IMPLODING_KITTEN' && id !== 'TIMEBOMB_KITTEN');
      if (!selectedGuessCardId || !guessPool.includes(selectedGuessCardId)) {
        selectedGuessCardId = guessPool.includes('DEFUSE') ? 'DEFUSE' : guessPool[0];
      }
      parts.push('<div class="hint">Chọn tên lá bài muốn đòi:</div>');
      parts.push(
        `<select id="ek-guess-select" style="padding:6px 10px;border-radius:8px;background:#0f172a;color:#fef3c7;border:1px solid #fb923c">${guessPool
          .map((gid) => `<option value="${escapeHtml(gid)}"${selectedGuessCardId === gid ? ' selected' : ''}>${escapeHtml(EK_CARDS[gid]?.name || gid)}</option>`)
          .join('')}</select>`,
      );
    }

    const canSubmit = targetRule === 'NONE' || legalTargets.length > 0 || combo.card?.id === 'FEED_THE_DEAD';
    parts.push(`
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" id="btn-ek-confirm-play" class="btn btn-primary"${canSubmit ? '' : ' disabled'}>🚀 Xác nhận đánh</button>
        <button type="button" id="btn-ek-clear-sel" class="btn btn-ghost">Bỏ chọn</button>
      </div>
    `);

    el.actionBar.classList.remove('hidden');
    el.actionBar.innerHTML = parts.join('');

    el.actionBar.querySelectorAll('button[data-ek-target]').forEach((b) => {
      b.addEventListener('click', () => {
        selectedTargetId = b.dataset.ekTarget;
        renderSelfDock(state);
      });
    });
    document.getElementById('ek-guess-select')?.addEventListener('change', (e) => {
      selectedGuessCardId = e.target.value;
    });
    document.getElementById('btn-ek-clear-sel')?.addEventListener('click', () => {
      selectedHandIndices = [];
      selectedStashIndex = null;
      renderSelfDock(state);
    });
    document.getElementById('btn-ek-confirm-play')?.addEventListener('click', async () => {
      const res = await ctx.emitGameEvent('ek:playCard', {
        cardIndices: activeIndices,
        useStash,
        targetId: selectedTargetId,
        guessCardId: selectedGuessCardId,
      });
      if (res && res.ok) {
        selectedHandIndices = [];
        selectedStashIndex = null;
        selectedTargetId = null;
      }
    });
  }

  function renderDeckDrawer(state) {
    if (!el.deckGrid) return;
    const activeIds = state.activeCardIds || Object.keys(EK_CARDS);
    const counts = state.discardCounts || {};
    if (el.deckSummaryNote) {
      el.deckSummaryNote.textContent = `Đang bật ${(state.expansions || []).length} bản mở rộng • Chồng rút còn ${state.drawPileCount} lá • Chồng bỏ ${state.discardPileCount} lá`;
    }
    el.deckGrid.innerHTML = activeIds
      .map((cid) => {
        const def = EK_CARDS[cid];
        if (!def) return '';
        const used = counts[cid] || 0;
        return `
          <div class="ek-deck-row">
            <img src="${ekCardArtUrl(cid)}" alt="${escapeHtml(def.name)}" />
            <div style="flex:1">
              <strong>${escapeHtml(def.name)}</strong> <span class="ek-pill-mini">${escapeHtml(EK_EXPANSION_LABELS[def.expansion] || def.expansion)}</span>
              <div class="hint">${escapeHtml(def.shortDesc)}</div>
            </div>
            <span class="pill-code">Đã bỏ: ${used}</span>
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

    const msgs = state.chat?.messages || [];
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
            duration: 5000,
          });
        }
      });
      if (!chatOpen && msgs.length > seenChatCount) {
        if (el.chatBadge) {
          el.chatBadge.textContent = String(msgs.length - seenChatCount);
          el.chatBadge.classList.remove('hidden');
        }
      } else {
        seenChatCount = msgs.length;
        el.chatBadge?.classList.add('hidden');
      }
    }
  }

  function renderGame(state) {
    if (el.roomCode) el.roomCode.textContent = state.code;
    if (el.dirPill) el.dirPill.textContent = state.direction === 1 ? '↻ Chiều thuận' : '↺ Đảo chiều';
    if (el.turnsPill) el.turnsPill.textContent = `⚡ Lượt phải đi: ×${state.turnsRemaining || 1}`;

    const isFp = state.phase === 'EK_FIRST_PLAYER_PICK' || state.phase === 'EK_FIRST_PLAYER_RESULT';
    el.fpPanel?.classList.toggle('hidden', !isFp);
    el.arena?.classList.toggle('hidden', isFp);
    el.selfDock?.classList.toggle('hidden', isFp);

    if (isFp && state.firstPlayerChallenge && window.FirstPlayerUI) {
      el.publicPeek?.classList.add('hidden');
      el.nopeBanner?.classList.add('hidden');
      el.resolvePanel?.classList.add('hidden');
      el.gameoverPanel?.classList.add('hidden');
      window.FirstPlayerUI.renderChallengeControls({
        titleEl: el.fpTitle,
        descEl: el.fpDesc,
        controlsEl: el.fpControls,
        challenge: state.firstPlayerChallenge,
        players: state.players,
        myPlayerId: state.myPlayerId,
        isHost: state.hostId === state.myPlayerId,
        roleLabel: 'người đi đầu',
        onPick: (num) => ctx.emitGameEvent('ek:firstPlayerPick', { number: num }),
        onSkipResult: () => ctx.emitGameEvent('ek:skipFirstPlayerResult', {}),
      });
    } else {
      renderSeats(state);
      renderCenterHub(state);
      renderPublicAndNope(state);
      renderPrivateNotices(state);
      renderResolvePanel(state);
      renderGameOver(state);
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
      selectedHandIndices = [];
      selectedStashIndex = null;
      selectedTargetId = null;
      reorderOrder = [];
      barkingReturnIndices = [];
      seenBubbleMsgIds.clear();
      dismissedNoticeIds.clear();
      if (fxController) fxController.reset();
      return;
    }
    if (prevPhase === 'LOBBY' && nextState.phase !== 'LOBBY') {
      justStartedFromLobby = true;
    }
    if (prevPhase !== nextState.phase) {
      closeReactionPopover();
      reorderOrder = [];
      barkingReturnIndices = [];
      selectedInsertPos = 0;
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
      if (state.phase === 'EK_PLAY_TURN') {
        total = Math.max(1000, (state.turnTimeoutSec || 60) * 1000);
      }
      const pct = Math.max(0, Math.min(100, (remainingMs / Math.max(1000, total)) * 100));
      el.timerBar.style.width = `${pct}%`;
    }
  }

  function getNoteRoles(state) {
    const activeIds = (state && state.activeCardIds) || Object.keys(EK_CARDS);
    return activeIds
      .filter((id) => EK_CARDS[id] && EK_CARDS[id].category !== 'CAT')
      .slice(0, 14)
      .map((id) => ({ id, label: EK_CARDS[id].name }));
  }

  window.GameRegistry.register({
    id: 'exploding-kittens',
    name: 'Mèo Nổ',
    icon: '💣',
    minPlayers: 2,
    maxPlayers: 10,
    viewId: 'view-exploding-kittens',
    lobbyContainerId: 'lobby-config-exploding-kittens',
    rulesContentId: 'rules-content-exploding-kittens',
    rulesTabLabel: '💣 Mèo Nổ (7 Mở Rộng)',
    phaseDurationsMs: EK_PHASE_DURATIONS_MS,
    init,
    renderLobby,
    getStartStatus,
    renderGame,
    onStateChange,
    updateTimers,
    getNoteRoles,
  });
})();
