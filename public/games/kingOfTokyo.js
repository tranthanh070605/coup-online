(() => {
  'use strict';

  const { escapeHtml } = window.GameRegistry;
  const { getOrderedOpponents, formatCountdown } = window.RoundTable;

  const KOT_MONSTERS = {
    GIGAZAUR: {
      id: 'GIGAZAUR',
      name: 'Khủng Long Điện',
      badge: 'Gigazaur',
      color: '#22c55e',
      image: '/assets/king-of-tokyo/monster_gigazaur.svg',
      powerName: 'Pin Sinh Học',
      powerDesc: 'Kết thúc lượt với 0⚡ → nhận +1⚡.',
    },
    THE_KING: {
      id: 'THE_KING',
      name: 'Đại Đế Khỉ Đột',
      badge: 'The King',
      color: '#f59e0b',
      image: '/assets/king-of-tokyo/monster_the_king.svg',
      powerName: 'Chúa Tể Thành Phố',
      powerDesc: 'Vào Tokyo lần đầu mỗi vòng → nhận thêm +1⚡.',
    },
    MEKA_DRAGON: {
      id: 'MEKA_DRAGON',
      name: 'Rồng Cơ Khí',
      badge: 'Meka Dragon',
      color: '#ef4444',
      image: '/assets/king-of-tokyo/monster_meka_dragon.svg',
      powerName: 'Giáp Titan',
      powerDesc: 'Chịu đòn ≥ 3 sát thương → giảm 1 sát thương (tối đa 1 lần/vòng).',
    },
    ALIENOID: {
      id: 'ALIENOID',
      name: 'Chiến Binh Vũ Trụ',
      badge: 'Alienoid',
      color: '#06b6d4',
      image: '/assets/king-of-tokyo/monster_alienoid.svg',
      powerName: 'Công Nghệ Lõi',
      powerDesc: 'Mọi thẻ Power giá gốc ≥ 5⚡ được giảm 1⚡ khi mua.',
    },
    CYBER_KITTY: {
      id: 'CYBER_KITTY',
      name: 'Mèo Máy Chiến',
      badge: 'Cyber Kitty',
      color: '#ec4899',
      image: '/assets/king-of-tokyo/monster_cyber_kitty.svg',
      powerName: 'Bật Nhảy Nhanh',
      powerDesc: 'Khi chọn Rút lui khỏi Tokyo → nhận ngay +1⚡.',
    },
    SPACE_PENGUIN: {
      id: 'SPACE_PENGUIN',
      name: 'Cánh Cụt Vũ Trụ',
      badge: 'Space Penguin',
      color: '#3b82f6',
      image: '/assets/king-of-tokyo/monster_space_penguin.svg',
      powerName: 'Băng Giá Hồi Sinh',
      powerDesc: 'Tung ≥ 2 mặt ❤️ ở ngoài Tokyo → hồi thêm +1❤️.',
    },
    KRAKEN: {
      id: 'KRAKEN',
      name: 'Bạch Tuộc Biển Sâu',
      badge: 'Kraken',
      color: '#8b5cf6',
      image: '/assets/king-of-tokyo/monster_kraken.svg',
      powerName: 'Xúc Tu Thu Năng',
      powerDesc: 'Ghi điểm từ bộ ba số (1/2/3) → nhận thêm +1⚡.',
    },
    PANDAKAI: {
      id: 'PANDAKAI',
      name: 'Gấu Trúc Chiến Thần',
      badge: 'Pandakai',
      color: '#10b981',
      image: '/assets/king-of-tokyo/monster_pandakai.svg',
      powerName: 'Thiền Định Năng Lượng',
      powerDesc: 'Tung ≥ 3 mặt ⚡ trong lượt → nhận thêm +1⭐ (1 lần/lượt).',
    },
  };

  const KOT_CARDS = {
    ACID_ATTACK: { id: 'ACID_ATTACK', name: 'Axit Ăn Mòn', type: 'KEEP', cost: 6, icon: '🧪', image: '/assets/king-of-tokyo/card_acid_attack.svg', shortDesc: 'Có ≥ 1🐾 → +1 sát thương.', effect: 'Khi tung ra ít nhất 1 mặt Móng vuốt 🐾, tổng sát thương đòn đánh tăng thêm +1.' },
    ARMOR_PLATING: { id: 'ARMOR_PLATING', name: 'Giáp Thép Dày', type: 'KEEP', cost: 4, icon: '🛡️', image: '/assets/king-of-tokyo/card_armor_plating.svg', shortDesc: 'Chặn đòn gây đúng 1 sát thương.', effect: 'Miễn nhiễm hoàn toàn với mọi đòn tấn công chỉ gây đúng 1 sát thương.' },
    EXTRA_HEAD: { id: 'EXTRA_HEAD', name: 'Thêm Đầu Thứ Hai', type: 'KEEP', cost: 7, icon: '🐲', image: '/assets/king-of-tokyo/card_extra_head.svg', shortDesc: 'Tung 7 viên xúc xắc thay vì 6.', effect: 'Từ lượt sau, bạn được tung 7 viên xúc xắc mỗi lượt thay vì 6 viên.' },
    GIANT_BRAIN: { id: 'GIANT_BRAIN', name: 'Não Khổng Lồ', type: 'KEEP', cost: 5, icon: '🧠', image: '/assets/king-of-tokyo/card_giant_brain.svg', shortDesc: 'Có 4 lần tung xúc xắc mỗi lượt.', effect: 'Từ lượt sau, bạn có tối đa 4 lần tung xúc xắc mỗi lượt thay vì 3 lần.' },
    EVEN_BIGGER: { id: 'EVEN_BIGGER', name: 'Khổng Lồ Hóa', type: 'KEEP', cost: 4, icon: '⛰️', image: '/assets/king-of-tokyo/card_even_bigger.svg', shortDesc: 'Tăng trần máu +2❤️ & hồi ngay +2❤️.', effect: 'Ngay khi mua, tăng máu tối đa thêm +2❤️ và hồi ngay +2❤️ (hiệu lực cả trong Tokyo).' },
    REGENERATION: { id: 'REGENERATION', name: 'Tái Tạo Tức Thì', type: 'KEEP', cost: 4, icon: '💚', image: '/assets/king-of-tokyo/card_regeneration.svg', shortDesc: 'Hồi máu bằng ❤️ → hồi thêm +1❤️.', effect: 'Khi đứng ngoài Tokyo và hồi được ≥ 1❤️ bằng xúc xắc, bạn hồi thêm +1❤️.' },
    RAPID_HEALING: { id: 'RAPID_HEALING', name: 'Cấp Cứu Nhanh', type: 'KEEP', cost: 3, icon: '➕', image: '/assets/king-of-tokyo/card_rapid_healing.svg', shortDesc: 'Pha Mua thẻ: trả 2⚡ để hồi +1❤️.', effect: 'Trong pha Mua thẻ của bạn, có thể bấm kích hoạt trả 2⚡ để hồi +1❤️ (dùng được cả trong Tokyo).' },
    FRIEND_OF_CHILDREN: { id: 'FRIEND_OF_CHILDREN', name: 'Bạn Của Trẻ Nhỏ', type: 'KEEP', cost: 3, icon: '⚡', image: '/assets/king-of-tokyo/card_friend_of_children.svg', shortDesc: 'Tung được ≥ 1⚡ → nhận thêm +1⚡.', effect: 'Mỗi khi bạn chốt xúc xắc có ít nhất 1 mặt ⚡, nhận thêm +1⚡.' },
    SOLAR_POWERED: { id: 'SOLAR_POWERED', name: 'Năng Lượng Mặt Trời', type: 'KEEP', cost: 2, icon: '☀️', image: '/assets/king-of-tokyo/card_solar_powered.svg', shortDesc: 'Cuối lượt còn 0⚡ → nhận +1⚡.', effect: 'Nếu bạn kết thúc lượt với đúng 0⚡, lập tức nhận +1⚡.' },
    ENERGY_HOARDER: { id: 'ENERGY_HOARDER', name: 'Tích Trữ Năng Lượng', type: 'KEEP', cost: 3, icon: '🔋', image: '/assets/king-of-tokyo/card_energy_hoarder.svg', shortDesc: 'Cuối lượt: mỗi 6⚡ đang giữ cho +1⭐.', effect: 'Khi kết thúc lượt của bạn, mỗi 6⚡ bạn đang tích trữ mang về +1⭐.' },
    URBAVORE: { id: 'URBAVORE', name: 'Kẻ Thôn Tính Đô Thị', type: 'KEEP', cost: 4, icon: '🏙️', image: '/assets/king-of-tokyo/card_urbavore.svg', shortDesc: '+1 dmg từ Tokyo & thưởng thêm khi giữ thành.', effect: 'Đứng trong Tokyo gây +1 sát thương. Ở 4–5 người: +1⭐ đầu lượt trong Tokyo; ở 6–8 người: +1⚡ mỗi lần nhận Tick VP.' },
    ALPHA_MONSTER: { id: 'ALPHA_MONSTER', name: 'Quái Thú Đầu Đàn', type: 'KEEP', cost: 5, icon: '🦁', image: '/assets/king-of-tokyo/card_alpha_monster.svg', shortDesc: 'Tung ≥ 1🐾 → nhận thêm +1⭐.', effect: 'Mỗi khi bạn chốt xúc xắc có ít nhất 1 mặt 🐾, nhận ngay +1⭐.' },
    HERBIVORE: { id: 'HERBIVORE', name: 'Quái Thú Ăn Cỏ', type: 'KEEP', cost: 5, icon: '🌿', image: '/assets/king-of-tokyo/card_herbivore.svg', shortDesc: 'Cuối lượt không đánh ai → +1⭐.', effect: 'Nếu trong lượt bạn không gây sát thương lên Quái thú nào, cuối lượt nhận +1⭐.' },
    GOURMET: { id: 'GOURMET', name: 'Sành Ăn Tokyo', type: 'KEEP', cost: 4, icon: '🍣', image: '/assets/king-of-tokyo/card_gourmet.svg', shortDesc: 'Ăn bộ ba 1-1-1 → thêm +2⭐.', effect: 'Mỗi khi bạn ghi điểm từ bộ ba số 1 (1-1-1 trở lên), nhận thêm +2⭐.' },
    COMPLETE_DESTRUCTION: { id: 'COMPLETE_DESTRUCTION', name: 'Hủy Diệt Toàn Phần', type: 'KEEP', cost: 3, icon: '☄️', image: '/assets/king-of-tokyo/card_complete_destruction.svg', shortDesc: 'Xúc xắc đủ cả 6 mặt → +9⭐.', effect: 'Nếu kết quả chốt xúc xắc có đủ 6 mặt khác nhau (1, 2, 3, ❤️, ⚡, 🐾), nhận ngay +9⭐!' },
    SPIKED_TAIL: { id: 'SPIKED_TAIL', name: 'Đuôi Gai Phản Đòn', type: 'KEEP', cost: 5, icon: '🦂', image: '/assets/king-of-tokyo/card_spiked_tail.svg', shortDesc: 'Bị đánh mất máu → phản 1 sát thương.', effect: 'Mỗi khi đối thủ gây mất máu cho bạn, kẻ tấn công phải chịu lại 1 sát thương.' },
    PLOT_TWIST: { id: 'PLOT_TWIST', name: 'Lật Kèo Xúc Xắc', type: 'KEEP', cost: 3, icon: '🎯', image: '/assets/king-of-tokyo/card_plot_twist.svg', shortDesc: '1 lần/lượt: đổi 1 viên xúc xắc tùy ý.', effect: 'Trong pha Tung xúc xắc (sau lần tung đầu), được đổi 1 viên bất kỳ sang mặt bạn muốn (1 lần/lượt).' },
    ALIEN_METABOLISM: { id: 'ALIEN_METABOLISM', name: 'Chuyển Hóa Ngoài Hành Tinh', type: 'KEEP', cost: 3, icon: '🛸', image: '/assets/king-of-tokyo/card_alien_metabolism.svg', shortDesc: 'Giảm 1⚡ giá mua mọi thẻ Power.', effect: 'Mọi thẻ Power khác trong chợ được giảm 1⚡ khi bạn mua (giá tối thiểu 1⚡).' },
    HEAL: { id: 'HEAL', name: 'Hồi Phục', type: 'DISCARD', cost: 3, icon: '❤️', image: '/assets/king-of-tokyo/card_heal.svg', shortDesc: '+2❤️ ngay lập tức.', effect: 'Hồi ngay +2❤️ (dùng được cả khi đang đứng trong Tokyo).' },
    MEGA_HEAL: { id: 'MEGA_HEAL', name: 'Siêu Hồi Phục', type: 'DISCARD', cost: 5, icon: '💖', image: '/assets/king-of-tokyo/card_mega_heal.svg', shortDesc: '+4❤️ ngay lập tức.', effect: 'Hồi ngay +4❤️ (dùng được cả khi đang đứng trong Tokyo).' },
    APARTMENT_BUILDING: { id: 'APARTMENT_BUILDING', name: 'Phá Chung Cư', type: 'DISCARD', cost: 5, icon: '🏢', image: '/assets/king-of-tokyo/card_apartment_building.svg', shortDesc: '+3⭐ ngay lập tức.', effect: 'Nhận ngay +3⭐.' },
    SKYSCRAPER: { id: 'SKYSCRAPER', name: 'Đập Tòa Chọc Trời', type: 'DISCARD', cost: 6, icon: '🗼', image: '/assets/king-of-tokyo/card_skyscraper.svg', shortDesc: '+4⭐ ngay lập tức.', effect: 'Nhận ngay +4⭐.' },
    COMMUTER_TRAIN: { id: 'COMMUTER_TRAIN', name: 'Cắn Tàu Điện', type: 'DISCARD', cost: 4, icon: '🚆', image: '/assets/king-of-tokyo/card_commuter_train.svg', shortDesc: '+2⭐ ngay lập tức.', effect: 'Nhận ngay +2⭐.' },
    CORNER_STORE: { id: 'CORNER_STORE', name: 'Cửa Hàng Góc Phố', type: 'DISCARD', cost: 3, icon: '🏪', image: '/assets/king-of-tokyo/card_corner_store.svg', shortDesc: '+1⭐ và +1❤️.', effect: 'Nhận ngay +1⭐ và hồi +1❤️ (dùng được cả trong Tokyo).' },
    HIGH_ALTITUDE_BOMBING: { id: 'HIGH_ALTITUDE_BOMBING', name: 'Rải Bom Tầm Cao', type: 'DISCARD', cost: 4, icon: '💣', image: '/assets/king-of-tokyo/card_high_altitude_bombing.svg', shortDesc: '2 sát thương TẤT CẢ (kể cả bạn).', effect: 'Gây 2 sát thương lên mọi Quái thú trên bàn, bao gồm cả chính bạn!' },
    GAS_REFINERY: { id: 'GAS_REFINERY', name: 'Nổ Nhà Máy Lọc Dầu', type: 'DISCARD', cost: 6, icon: '🔥', image: '/assets/king-of-tokyo/card_gas_refinery.svg', shortDesc: '+2⭐ & 2 sát thương mọi đối thủ.', effect: 'Nhận +2⭐ và gây 2 sát thương lên toàn bộ đối thủ.' },
    DEATH_FROM_ABOVE: { id: 'DEATH_FROM_ABOVE', name: 'Đổ Bộ Từ Trên Cao', type: 'DISCARD', cost: 5, icon: '🦅', image: '/assets/king-of-tokyo/card_death_from_above.svg', shortDesc: '+2⭐ & chiếm ngay Tokyo City.', effect: 'Nhận +2⭐ và nhảy vào chiếm Tokyo City (đẩy người giữ City cũ ra ngoài an toàn).' },
    ENERGIZE: { id: 'ENERGIZE', name: 'Nạp Điện Cực Đại', type: 'DISCARD', cost: 8, icon: '🌩️', image: '/assets/king-of-tokyo/card_energize.svg', shortDesc: 'Nhận ngay +9⚡.', effect: 'Thu về ngay +9⚡ để bứt phá mua thẻ ở lượt kế.' },
    JET_FIGHTERS: { id: 'JET_FIGHTERS', name: 'Không Kích Phản Lực', type: 'DISCARD', cost: 5, icon: '✈️', image: '/assets/king-of-tokyo/card_jet_fighters.svg', shortDesc: '+5⭐ nhưng tự chịu 4 sát thương.', effect: 'Nhận +5⭐ nhưng bạn phải tự chịu 4 sát thương.' },
    NATIONAL_GUARD: { id: 'NATIONAL_GUARD', name: 'Vệ Binh Quốc Gia', type: 'DISCARD', cost: 3, icon: '🪖', image: '/assets/king-of-tokyo/card_national_guard.svg', shortDesc: '+2⭐ nhưng tự chịu 2 sát thương.', effect: 'Nhận +2⭐ nhưng bạn phải tự chịu 2 sát thương.' },
    NUCLEAR_POWER_PLANT: { id: 'NUCLEAR_POWER_PLANT', name: 'Nhà Máy Hạt Nhân', type: 'DISCARD', cost: 6, icon: '☢️', image: '/assets/king-of-tokyo/card_nuclear_power_plant.svg', shortDesc: '+2⭐ và hồi +3❤️.', effect: 'Nhận +2⭐ và hồi ngay +3❤️ (dùng được cả trong Tokyo).' },
    TANK_BATTALION: { id: 'TANK_BATTALION', name: 'Tiểu Đoàn Xe Tăng', type: 'DISCARD', cost: 4, icon: '🚜', image: '/assets/king-of-tokyo/card_tank_battalion.svg', shortDesc: '+4⭐ nhưng tự chịu 3 sát thương.', effect: 'Nhận +4⭐ nhưng bạn phải tự chịu 3 sát thương.' },
    VAST_STORM: { id: 'VAST_STORM', name: 'Siêu Bão Điện Từ', type: 'DISCARD', cost: 6, icon: '🌪️', image: '/assets/king-of-tokyo/card_vast_storm.svg', shortDesc: '+2⭐; đối thủ mất nửa số ⚡.', effect: 'Nhận +2⭐; mọi đối thủ mất một nửa số ⚡ hiện có (làm tròn xuống).' },
    EVACUATION_ORDERS: { id: 'EVACUATION_ORDERS', name: 'Lệnh Di Tản Khẩn', type: 'DISCARD', cost: 7, icon: '🚨', image: '/assets/king-of-tokyo/card_evacuation_orders.svg', shortDesc: 'Mọi đối thủ mất -2⭐.', effect: 'Toàn bộ đối thủ bị trừ 2⭐ (tối thiểu về 0⭐).' },
    SHOCKWAVE: { id: 'SHOCKWAVE', name: 'Sóng Xung Kích', type: 'DISCARD', cost: 4, icon: '💥', image: '/assets/king-of-tokyo/card_shockwave.svg', shortDesc: '1 dmg người trong Tokyo (hoặc +2⭐).', effect: 'Gây 1 sát thương cho mọi Quái thú đang đứng trong Tokyo; nếu Tokyo trống, nhận +2⭐.' },
    ENERGY_SIPHON: { id: 'ENERGY_SIPHON', name: 'Hút Điện Diện Rộng', type: 'DISCARD', cost: 4, icon: '🧲', image: '/assets/king-of-tokyo/card_energy_siphon.svg', shortDesc: 'Hút 1⚡ mỗi đối thủ (tối đa 4⚡).', effect: 'Lấy 1⚡ từ mỗi đối thủ đang có ≥ 1⚡ (tổng hút tối đa 4⚡).' },
  };

  const DICE_FACE_UI = {
    '1': { label: '1', title: 'Số 1' },
    '2': { label: '2', title: 'Số 2' },
    '3': { label: '3', title: 'Số 3' },
    CLAW: { label: '🐾', title: 'Móng vuốt' },
    HEART: { label: '❤️', title: 'Trái tim' },
    ENERGY: { label: '⚡', title: 'Năng lượng' },
  };

  let ctx = null;
  let fxController = null;
  let plotTwistMode = false;
  let plotTwistDieIndex = null;
  let mobileShopOpen = false;
  let chatOpen = false;
  let logsOpen = false;
  let unreadLogs = 0;
  let lastSeenLogId = null;
  let seenChatCount = 0;
  let chatBubblesSeeded = false;
  const seenBubbleMsgIds = new Set();

  const el = {};

  function cacheElements() {
    Object.assign(el, {
      modeGroup: document.getElementById('kot-mode-group'),
      powersGroup: document.getElementById('kot-powers-group'),
      lobbyScalingSummary: document.getElementById('kot-lobby-scaling-summary'),

      roomCode: document.getElementById('kot-room-code'),
      modeBadge: document.getElementById('kot-mode-badge'),
      goalBadge: document.getElementById('kot-goal-badge'),
      turnBadge: document.getElementById('kot-turn-badge'),
      btnOpenChat: document.getElementById('btn-kot-open-chat'),
      chatBadge: document.getElementById('kot-chat-badge'),
      btnOpenLogs: document.getElementById('btn-kot-open-logs'),
      logBadge: document.getElementById('kot-log-badge'),
      btnLeave: document.getElementById('btn-kot-leave'),

      arena: document.getElementById('kot-arena'),
      fxLayer: document.getElementById('kot-fx-layer'),
      opponentsStrip: document.getElementById('kot-opponents-strip'),
      tokyoBoard: document.getElementById('kot-tokyo-board'),
      tokyoZones: document.getElementById('kot-tokyo-zones'),
      zoneCity: document.getElementById('kot-zone-city'),
      zoneBay: document.getElementById('kot-zone-bay'),
      arenaRuleStrip: document.getElementById('kot-arena-rule-strip'),
      centerOverlay: document.getElementById('kot-center-overlay'),

      shopPanel: document.getElementById('kot-shop-panel'),
      deckCount: document.getElementById('kot-deck-count'),
      btnCloseShop: document.getElementById('btn-kot-close-shop'),
      shopCards: document.getElementById('kot-shop-cards'),
      btnSweepShop: document.getElementById('btn-kot-sweep-shop'),

      dock: document.getElementById('kot-dock'),
      selfPanel: document.getElementById('kot-self-panel'),
      phaseBanner: document.getElementById('kot-phase-banner'),
      btnMobileShop: document.getElementById('btn-kot-mobile-shop'),
      diceRow: document.getElementById('kot-dice-row'),
      plotTwistBar: document.getElementById('kot-plot-twist-bar'),
      actionButtons: document.getElementById('kot-action-buttons'),
      inspectPopover: document.getElementById('kot-inspect-popover'),

      chatDrawer: document.getElementById('kot-chat-drawer'),
      btnCloseChat: document.getElementById('btn-kot-close-chat'),
      chatMessages: document.getElementById('kot-chat-messages'),
      chatForm: document.getElementById('kot-chat-form'),
      chatInput: document.getElementById('kot-chat-input'),

      logDrawer: document.getElementById('kot-log-drawer'),
      btnCloseLogs: document.getElementById('btn-kot-close-logs'),
      logList: document.getElementById('kot-log-list'),
    });
  }

  function ensureFx(state) {
    if (!fxController && el.arena && el.fxLayer && window.KingOfTokyoFX) {
      fxController = new window.KingOfTokyoFX({
        arenaEl: el.arena,
        rootEl: document.getElementById('view-king-of-tokyo'),
        layerEl: el.fxLayer,
        storageKey: 'kot_fx_enabled',
        getPlayerName: (id) => {
          const s = ctx && ctx.getState ? ctx.getState() : state;
          const p = (s && s.players ? s.players : []).find((x) => x.id === id);
          return p ? p.name : 'Quái thú';
        },
      });
    }
    return fxController;
  }

  function openInspectPopover(title, htmlBody) {
    if (!el.inspectPopover) return;
    el.inspectPopover.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
        <strong style="font-size:0.95rem;color:#f8fafc;">${escapeHtml(title)}</strong>
        <button type="button" class="btn btn-xs btn-ghost" data-kot-close-inspect>Đóng</button>
      </div>
      <div>${htmlBody}</div>
    `;
    el.inspectPopover.classList.remove('hidden');
  }

  function closeInspectPopover() {
    if (el.inspectPopover) {
      el.inspectPopover.classList.add('hidden');
    }
  }

  function bindEvents() {
    if (el.modeGroup) {
      el.modeGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-kotmode]');
        const s = ctx.getState();
        if (!btn || !s || s.hostId !== s.myPlayerId) return;
        ctx.emitAck('lobby:updateConfig', { gameMode: btn.dataset.kotmode });
      });
    }

    if (el.powersGroup) {
      el.powersGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-kotpowers]');
        const s = ctx.getState();
        if (!btn || !s || s.hostId !== s.myPlayerId) return;
        ctx.emitAck('lobby:updateConfig', { monsterPowers: btn.dataset.kotpowers === 'true' });
      });
    }

    if (el.btnLeave) {
      el.btnLeave.addEventListener('click', async () => {
        if (!window.confirm('Bạn muốn rời phòng hiện tại?')) return;
        await ctx.emitAck('room:leave', {});
        localStorage.removeItem('coup_session');
        window.location.reload();
      });
    }

    if (el.btnOpenChat) {
      el.btnOpenChat.addEventListener('click', () => {
        chatOpen = !chatOpen;
        if (el.chatDrawer) el.chatDrawer.classList.toggle('hidden', !chatOpen);
        if (chatOpen && el.logDrawer) {
          logsOpen = false;
          el.logDrawer.classList.add('hidden');
        }
        const s = ctx.getState();
        if (chatOpen && s && s.kot) {
          seenChatCount = (s.kot.chatMessages || []).length;
          if (el.chatBadge) el.chatBadge.classList.add('hidden');
        }
      });
    }

    if (el.btnCloseChat) {
      el.btnCloseChat.addEventListener('click', () => {
        chatOpen = false;
        if (el.chatDrawer) el.chatDrawer.classList.add('hidden');
      });
    }

    if (el.btnOpenLogs) {
      el.btnOpenLogs.addEventListener('click', () => {
        logsOpen = !logsOpen;
        if (el.logDrawer) el.logDrawer.classList.toggle('hidden', !logsOpen);
        if (logsOpen && el.chatDrawer) {
          chatOpen = false;
          el.chatDrawer.classList.add('hidden');
        }
        if (logsOpen) {
          unreadLogs = 0;
          if (el.logBadge) el.logBadge.classList.add('hidden');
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
      el.chatForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const text = el.chatInput ? el.chatInput.value.trim() : '';
        if (!text) return;
        const res = await ctx.emitGameEvent('kot:chat', { text });
        if (res && res.ok && el.chatInput) {
          el.chatInput.value = '';
        }
      });
    }

    if (el.btnMobileShop) {
      el.btnMobileShop.addEventListener('click', () => {
        mobileShopOpen = !mobileShopOpen;
        if (el.shopPanel) el.shopPanel.classList.toggle('mobile-open', mobileShopOpen);
      });
    }

    if (el.btnCloseShop) {
      el.btnCloseShop.addEventListener('click', () => {
        mobileShopOpen = false;
        if (el.shopPanel) el.shopPanel.classList.remove('mobile-open');
      });
    }

    if (el.btnSweepShop) {
      el.btnSweepShop.addEventListener('click', () => {
        ctx.emitGameEvent('kot:sweepShop', {});
      });
    }

    if (el.inspectPopover) {
      el.inspectPopover.addEventListener('click', (e) => {
        if (e.target.closest('[data-kot-close-inspect]')) {
          closeInspectPopover();
        }
        const buyBtn = e.target.closest('[data-kot-buy-card]');
        if (buyBtn) {
          closeInspectPopover();
          ctx.emitGameEvent('kot:buyCard', { cardId: buyBtn.dataset.kotBuyCard });
        }
        const reactBtn = e.target.closest('[data-kot-react-target]');
        if (reactBtn) {
          const targetId = reactBtn.dataset.kotReactTarget;
          const reaction = reactBtn.dataset.kotReactType;
          closeInspectPopover();
          ctx.emitGameEvent('kot:seatReact', { targetId, reaction });
        }
      });
    }

    if (el.shopCards) {
      el.shopCards.addEventListener('click', (e) => {
        const cardBtn = e.target.closest('[data-kot-shop-card]');
        if (!cardBtn) return;
        const cardId = cardBtn.dataset.kotShopCard;
        const s = ctx.getState();
        if (!s || !s.kot) return;
        const shopItem = (s.kot.shop || []).find((c) => c.id === cardId);
        const cardDef = KOT_CARDS[cardId];
        if (!shopItem || !cardDef) return;
        const canBuyNow = s.kot.availableActions && s.kot.availableActions.canBuyCards && shopItem.canAfford;
        openInspectPopover(
          `${cardDef.icon} ${cardDef.name}`,
          `
            <div style="display:flex;gap:10px;align-items:flex-start;">
              <img src="${cardDef.image}" alt="${escapeHtml(cardDef.name)}" style="width:76px;height:102px;border-radius:8px;flex-shrink:0;" />
              <div style="font-size:0.84rem;color:#e2e8f0;line-height:1.45;">
                <div><strong>Loại:</strong> ${cardDef.type === 'KEEP' ? 'Thẻ Giữ (Keep)' : 'Dùng Ngay (Discard)'}</div>
                <div><strong>Giá:</strong> ${shopItem.effectiveCost}⚡ ${shopItem.effectiveCost < cardDef.cost ? `(giảm từ ${cardDef.cost}⚡)` : ''}</div>
                <p style="margin:6px 0 0;">${escapeHtml(cardDef.effect)}</p>
              </div>
            </div>
            ${
              canBuyNow
                ? `<button type="button" class="btn btn-success btn-block" style="margin-top:10px;" data-kot-buy-card="${cardDef.id}">🛒 Mua ngay (${shopItem.effectiveCost}⚡)</button>`
                : ''
            }
          `,
        );
      });
    }

    if (el.tokyoZones) {
      el.tokyoZones.addEventListener('click', (e) => {
        const zoneEl = e.target.closest('[data-kot-target-zone]');
        if (!zoneEl) return;
        const s = ctx.getState();
        if (!s || !s.kot || !s.kot.availableActions || !s.kot.availableActions.canSelectTarget) return;
        ctx.emitGameEvent('kot:selectTarget', { zone: zoneEl.dataset.kotTargetZone });
      });
    }

    if (el.opponentsStrip) {
      el.opponentsStrip.addEventListener('click', (e) => {
        const seatEl = e.target.closest('[data-kot-seat-id]');
        if (!seatEl) return;
        const targetId = seatEl.dataset.kotSeatId;
        const s = ctx.getState();
        if (!s || !s.kot) return;
        const p = (s.players || []).find((x) => x.id === targetId);
        if (!p) return;

        const m = p.monsterId ? KOT_MONSTERS[p.monsterId] : null;
        const reactHtml =
          targetId !== s.myPlayerId
            ? `<div style="display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-xs btn-secondary" data-kot-react-target="${escapeHtml(targetId)}" data-kot-react-type="CHEER">🦖 Gầm!</button>
                <button type="button" class="btn btn-xs btn-secondary" data-kot-react-target="${escapeHtml(targetId)}" data-kot-react-type="TARGET">🎯 Nhắm</button>
                <button type="button" class="btn btn-xs btn-secondary" data-kot-react-target="${escapeHtml(targetId)}" data-kot-react-type="FEAR">😱 Sợ</button>
              </div>`
            : '';

        const cardsHtml =
          (p.keepCards || []).length > 0
            ? p.keepCards
                .map((cid) => {
                  const c = KOT_CARDS[cid];
                  return c ? `<div style="padding:4px 0;border-bottom:1px solid rgba(148,163,184,0.2);"><strong>${c.icon} ${escapeHtml(c.name)}</strong>: ${escapeHtml(c.shortDesc)}</div>` : '';
                })
                .join('')
            : '<div class="hint">Chưa sở hữu thẻ Giữ nào.</div>';

        openInspectPopover(
          `${p.name}${m ? ` (${m.name})` : ''}`,
          `${reactHtml}${cardsHtml}`,
        );
      });
    }

    if (el.selfPanel) {
      el.selfPanel.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-kot-keep-id]');
        if (!chip) return;
        const c = KOT_CARDS[chip.dataset.kotKeepId];
        if (!c) return;
        openInspectPopover(`${c.icon} ${c.name}`, `<p style="margin:0;font-size:0.86rem;color:#e2e8f0;">${escapeHtml(c.effect)}</p>`);
      });
    }

    if (el.diceRow) {
      el.diceRow.addEventListener('click', (e) => {
        const dieBtn = e.target.closest('[data-kot-die-idx]');
        if (!dieBtn) return;
        const idx = Number(dieBtn.dataset.kotDieIdx);
        const s = ctx.getState();
        if (!s || !s.kot) return;
        if (plotTwistMode && s.kot.availableActions && s.kot.availableActions.canPlotTwist) {
          plotTwistDieIndex = idx;
          renderPlotTwistBar(s);
          return;
        }
        if (s.kot.availableActions && s.kot.availableActions.canToggleKeep) {
          ctx.emitGameEvent('kot:toggleKeep', { index: idx });
        }
      });
    }

    if (el.plotTwistBar) {
      el.plotTwistBar.addEventListener('click', async (e) => {
        const faceBtn = e.target.closest('[data-kot-pt-face]');
        if (faceBtn && plotTwistDieIndex !== null) {
          const res = await ctx.emitGameEvent('kot:modifyDie', {
            index: plotTwistDieIndex,
            face: faceBtn.dataset.kotPtFace,
          });
          if (res && res.ok) {
            plotTwistMode = false;
            plotTwistDieIndex = null;
          }
          return;
        }
        if (e.target.closest('[data-kot-pt-cancel]')) {
          plotTwistMode = false;
          plotTwistDieIndex = null;
          renderPlotTwistBar(ctx.getState());
        }
      });
    }
  }

  function init(pluginCtx) {
    ctx = pluginCtx;
    cacheElements();
    bindEvents();
  }

  function renderLobby(state) {
    if (!el.modeGroup || !el.powersGroup) return;
    const cfg = (state.lobbyConfigs && state.lobbyConfigs['king-of-tokyo']) || {
      gameMode: 'classic',
      monsterPowers: false,
    };
    const isHost = state.hostId === state.myPlayerId;
    const count = Math.max(4, Math.min(8, (state.players || []).length || 4));
    const scaling = cfg.scaling || {
      startHp: count >= 7 ? 12 : 10,
      winStars: cfg.gameMode === 'respawn' && count >= 7 ? 25 : 20,
      shopSize: count >= 6 ? 4 : 3,
      sweepCost: count >= 7 ? 1 : 2,
      bayOpen: count >= 5,
      singleZoneTarget: count >= 7,
      tickVpEnabled: count >= 6,
    };

    el.modeGroup.querySelectorAll('button[data-kotmode]').forEach((b) => {
      b.classList.toggle('active', b.dataset.kotmode === cfg.gameMode);
      b.disabled = !isHost;
    });

    el.powersGroup.querySelectorAll('button[data-kotpowers]').forEach((b) => {
      b.classList.toggle('active', (b.dataset.kotpowers === 'true') === Boolean(cfg.monsterPowers));
      b.disabled = !isHost;
    });

    if (el.lobbyScalingSummary) {
      const modeDesc =
        cfg.gameMode === 'respawn'
          ? '♻️ <strong>Hồi sinh Đua điểm:</strong> Không loại giữa ván — 0❤️ tụt -2⭐ và hồi sinh 6❤️; Bounty +2⭐+2⚡ khi hạ người ≥4⭐ hoặc đứng Tokyo.'
          : '⚔️ <strong>Sinh tồn chuẩn:</strong> Thắng ở mốc ⭐ hoặc Sống sót cuối cùng.';

      el.lobbyScalingSummary.innerHTML = `
        <div>${modeDesc}</div>
        <div class="kot-lobby-grid">
          <div class="kot-lobby-stat"><span>❤️ Máu khởi điểm</span><strong>${scaling.startHp}❤️</strong></div>
          <div class="kot-lobby-stat"><span>⭐ Mốc thắng</span><strong>${scaling.winStars}⭐</strong></div>
          <div class="kot-lobby-stat"><span>🏙️ Khu Tokyo</span><strong>${scaling.bayOpen ? 'City + Bay (2 ô)' : 'Chỉ City (1 ô)'}</strong></div>
          <div class="kot-lobby-stat"><span>🐾 Đánh vào Tokyo</span><strong>${scaling.singleZoneTarget ? 'Chọn 1 ô (City/Bay)' : 'Đánh tất cả ô'}</strong></div>
          <div class="kot-lobby-stat"><span>⏱️ Điểm giữ thành</span><strong>${scaling.tickVpEnabled ? 'Tick +1⭐ mỗi 2 lượt' : '+2⭐ đầu lượt mình'}</strong></div>
          <div class="kot-lobby-stat"><span>🛒 Chợ &amp; Làm mới</span><strong>${scaling.shopSize} thẻ • ${scaling.sweepCost}⚡</strong></div>
        </div>
      `;
    }
  }

  function getStartStatus(state, isHost) {
    const count = (state.players || []).length;
    if (count < 4) {
      return { canStart: false, label: `Cần thêm ${4 - count} người nữa (4–8 người)` };
    }
    if (count > 8) {
      return { canStart: false, label: 'King of Tokyo hỗ trợ tối đa 8 người' };
    }
    if (!isHost) {
      return { canStart: false, label: `Chờ chủ phòng bắt đầu (${count} người)...` };
    }
    return { canStart: true, label: `🦖 Bắt đầu King of Tokyo (${count} người)` };
  }

  function renderPlotTwistBar(state) {
    if (!el.plotTwistBar) return;
    if (!plotTwistMode || !state || !state.kot || !state.kot.availableActions.canPlotTwist) {
      el.plotTwistBar.classList.add('hidden');
      el.plotTwistBar.innerHTML = '';
      return;
    }
    el.plotTwistBar.classList.remove('hidden');
    if (plotTwistDieIndex === null) {
      el.plotTwistBar.innerHTML = `
        <span>🎯 <strong>Lật Kèo:</strong> Bấm vào 1 viên xúc xắc bên dưới để chọn đổi mặt</span>
        <button type="button" class="btn btn-xs btn-ghost" data-kot-pt-cancel>Hủy</button>
      `;
      return;
    }
    const facesHtml = ['1', '2', '3', 'CLAW', 'HEART', 'ENERGY']
      .map((f) => `<button type="button" class="btn btn-xs btn-secondary" data-kot-pt-face="${f}">${DICE_FACE_UI[f].label}</button>`)
      .join('');
    el.plotTwistBar.innerHTML = `
      <span>Đổi viên #${plotTwistDieIndex + 1} thành:</span>
      ${facesHtml}
      <button type="button" class="btn btn-xs btn-ghost" data-kot-pt-cancel>Hủy</button>
    `;
  }

  function renderOverlay(state) {
    if (!el.centerOverlay) return;
    const kot = state.kot;
    const phase = state.phase;

    if (phase === 'KOT_FIRST_PLAYER' && kot.firstPlayerChallenge) {
      el.centerOverlay.classList.remove('hidden');
      el.centerOverlay.innerHTML = `
        <div class="kot-overlay-header">
          <h3 id="kot-fp-title">🎲 Đấu trí chọn người đi đầu</h3>
          <span class="pill-code" id="kot-fp-timer">--s</span>
        </div>
        <p id="kot-fp-desc" class="hint" style="margin:0;"></p>
        <div id="kot-fp-controls"></div>
      `;
      if (window.FirstPlayerUI) {
        window.FirstPlayerUI.renderChallengeControls({
          titleEl: document.getElementById('kot-fp-title'),
          descEl: document.getElementById('kot-fp-desc'),
          controlsEl: document.getElementById('kot-fp-controls'),
          challenge: kot.firstPlayerChallenge,
          players: state.players,
          myPlayerId: state.myPlayerId,
          isHost: state.hostId === state.myPlayerId,
          roleLabel: 'người đi trước',
          onPick: (num) => ctx.emitGameEvent('kot:firstPlayerPick', { number: num }),
          onSkipResult: () => ctx.emitGameEvent('kot:firstPlayerSkip', {}),
        });
      }
      return;
    }

    if (phase === 'KOT_PICK_MONSTER') {
      el.centerOverlay.classList.remove('hidden');
      const taken = new Set(kot.takenMonsters || []);
      const me = state.players.find((p) => p.isSelf);
      const canPick = kot.availableActions && kot.availableActions.canPickMonster;
      const cardsHtml = Object.values(KOT_MONSTERS)
        .map((m) => {
          const owner = state.players.find((p) => p.monsterId === m.id);
          const isMine = me && me.monsterId === m.id;
          const isTaken = taken.has(m.id) && !isMine;
          return `
            <button type="button" class="kot-monster-card${isMine ? ' is-mine' : ''}${isTaken ? ' is-taken' : ''}"
              data-kot-pick-monster="${m.id}" ${!canPick || isTaken || isMine ? 'disabled' : ''}>
              <div class="kot-monster-thumb"><img src="${m.image}" alt="${escapeHtml(m.name)}" /></div>
              <div class="kot-monster-name">${escapeHtml(m.name)}</div>
              <div class="kot-monster-power">
                ${
                  owner
                    ? `<strong style="color:#fde047;">${escapeHtml(owner.name)}</strong>`
                    : kot.config.monsterPowers
                      ? escapeHtml(m.powerDesc)
                      : escapeHtml(m.badge)
                }
              </div>
            </button>
          `;
        })
        .join('');

      el.centerOverlay.innerHTML = `
        <div class="kot-overlay-header">
          <h3>🦖 Chọn Quái Thú của bạn (${state.players.filter((p) => p.monsterId).length}/${state.players.length})</h3>
          ${canPick ? '<button type="button" class="btn btn-xs btn-primary" id="btn-kot-random-monster">🎲 Chọn ngẫu nhiên</button>' : '<span class="kot-pill-mode">⏳ Chờ người chơi khác...</span>'}
        </div>
        <div class="kot-monster-grid">${cardsHtml}</div>
      `;

      el.centerOverlay.querySelectorAll('[data-kot-pick-monster]').forEach((btn) => {
        btn.addEventListener('click', () => {
          ctx.emitGameEvent('kot:pickMonster', { monsterId: btn.dataset.kotPickMonster });
        });
      });
      const randBtn = document.getElementById('btn-kot-random-monster');
      if (randBtn) {
        randBtn.addEventListener('click', () => ctx.emitGameEvent('kot:pickMonster', { random: true }));
      }
      return;
    }

    if (phase === 'GAME_OVER') {
      el.centerOverlay.classList.remove('hidden');
      const winner = state.players.find((p) => p.id === kot.winnerId);
      const winnerMonster = winner && winner.monsterId ? KOT_MONSTERS[winner.monsterId] : null;
      const isHost = state.hostId === state.myPlayerId;
      const rankRows = (kot.rankings || [])
        .map((r, idx) => {
          const m = r.monsterId ? KOT_MONSTERS[r.monsterId] : null;
          return `
            <div class="kot-rank-row${r.id === kot.winnerId ? ' winner' : ''}">
              <span><strong>#${idx + 1}</strong> ${escapeHtml(r.name)} ${m ? `(${escapeHtml(m.name)})` : ''}</span>
              <span>${r.stars}⭐ • ${r.hp}❤️ • ${r.kills}🎯</span>
            </div>
          `;
        })
        .join('');

      el.centerOverlay.innerHTML = `
        <div class="kot-overlay-header">
          <h3>🏆 ${escapeHtml(winner ? winner.name : 'Quái thú')} (${escapeHtml(winnerMonster ? winnerMonster.name : 'Vua Tokyo')}) Chiến Thắng!</h3>
          ${
            isHost
              ? '<button type="button" class="btn btn-sm btn-primary" id="btn-kot-restart">🔄 Về sảnh chờ</button>'
              : '<span class="hint">Chờ chủ phòng chơi ván mới</span>'
          }
        </div>
        <div class="kot-rankings-list">${rankRows}</div>
      `;

      const restartBtn = document.getElementById('btn-kot-restart');
      if (restartBtn) {
        restartBtn.addEventListener('click', () => ctx.emitAck('game:restart', {}));
      }
      return;
    }

    el.centerOverlay.classList.add('hidden');
    el.centerOverlay.innerHTML = '';
  }

  function renderZoneCard(zoneEl, zoneKey, occupant, scaling, canTarget) {
    if (!zoneEl) return;
    zoneEl.classList.toggle('is-targetable', Boolean(canTarget && occupant));
    if (canTarget && occupant) {
      zoneEl.setAttribute('data-kot-target-zone', zoneKey);
    } else {
      zoneEl.removeAttribute('data-kot-target-zone');
    }

    const title = zoneKey === 'CITY' ? '🏙️ TOKYO CITY' : '🌊 TOKYO BAY';
    const occMonster = occupant && occupant.monsterId ? KOT_MONSTERS[occupant.monsterId] : null;

    if (!occupant || !occMonster) {
      zoneEl.innerHTML = `
        <div class="kot-zone-header">
          <span>${title}</span>
          <span style="color:#94a3b8;">Trống</span>
        </div>
        <div class="kot-zone-empty">
          Tung ≥ 1🐾 ở ngoài rìa để vào chiếm (+1⭐)<br/>
          ${canTarget ? '' : '<small>Không thể hồi ❤️ bằng xúc xắc khi đứng trong này</small>'}
        </div>
      `;
      return;
    }

    const tickBadge = scaling.tickVpEnabled
      ? `<span class="kot-tick-dots">⏱️ ${occupant.tokyoSurviveTicks % 2 === 1 ? '●○' : '○○'} (${occupant.tokyoCycleVp}/3⭐)</span>`
      : `<span class="kot-tick-dots">⭐ +2 đầu lượt</span>`;

    zoneEl.innerHTML = `
      <div class="kot-zone-header">
        <span>${title}</span>
        <span>${canTarget ? '🎯 Bấm để đánh!' : escapeHtml(occupant.name)}</span>
      </div>
      <div class="kot-zone-standee-wrap">
        <div class="kot-standee-card" style="border-color:${occMonster.color};">
          <img src="${occMonster.image}" alt="${escapeHtml(occMonster.name)}" />
        </div>
        <div class="kot-standee-pedestal"></div>
      </div>
      <div class="kot-zone-footer">
        <span><strong style="color:#fca5a5;">${occupant.hp}/${occupant.maxHp}❤️</strong> • <strong style="color:#fde047;">${occupant.stars}⭐</strong></span>
        ${tickBadge}
      </div>
    `;
  }

  function renderGame(state) {
    if (!state || !state.kot) return;
    const kot = state.kot;
    const scaling = kot.scaling;
    const me = state.players.find((p) => p.isSelf) || state.players[0];
    const currentTurnPlayer = state.players.find((p) => p.id === kot.currentTurnPlayerId);

    // Topbar
    if (el.roomCode) el.roomCode.textContent = state.code;
    if (el.modeBadge) {
      el.modeBadge.textContent = kot.config.gameMode === 'respawn' ? '♻️ Hồi sinh Đua điểm' : '⚔️ Sinh tồn';
    }
    if (el.goalBadge) {
      el.goalBadge.textContent = `Mục tiêu: ${scaling.winStars}⭐ • ${scaling.startHp}❤️`;
    }
    if (el.turnBadge) {
      el.turnBadge.textContent = currentTurnPlayer ? `Lượt ${kot.turnNumber}: ${currentTurnPlayer.name}` : `Lượt ${kot.turnNumber}`;
    }

    // Opponents strip (ordered clockwise excluding self)
    if (el.opponentsStrip) {
      const opps = getOrderedOpponents(state.players, state.myPlayerId);
      el.opponentsStrip.innerHTML = opps
        .map((p) => {
          const m = p.monsterId ? KOT_MONSTERS[p.monsterId] : null;
          const img = m ? m.image : '/assets/king-of-tokyo/monster_gigazaur.svg';
          const cls = [
            'kot-seat',
            p.isCurrentTurn ? 'is-active-turn' : '',
            p.tokyoZone ? 'is-in-tokyo' : '',
            !p.alive ? 'is-dead' : '',
            !p.connected ? 'is-disconnected' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return `
            <div class="${cls}" data-fx-anchor="${escapeHtml(p.id)}" data-kot-seat-id="${escapeHtml(p.id)}" title="${escapeHtml(p.name)}">
              <div class="kot-seat-avatar"><img src="${img}" alt="" /></div>
              <div class="kot-seat-body">
                <div class="kot-seat-name-row">
                  <span class="kot-seat-name">${escapeHtml(p.name)}</span>
                  ${p.tokyoZone ? `<span class="kot-seat-zone-tag">${p.tokyoZone === 'CITY' ? '🏙️' : '🌊'}</span>` : ''}
                </div>
                <div class="kot-seat-stats">
                  <span class="kot-stat-pill hp">❤️${p.hp}</span>
                  <span class="kot-stat-pill vp">⭐${p.stars}</span>
                  <span class="kot-stat-pill en">⚡${p.energy}</span>
                  ${(p.keepCards || []).length ? `<span class="kot-stat-pill keeps">🃏${p.keepCards.length}</span>` : ''}
                </div>
              </div>
            </div>
          `;
        })
        .join('');
    }

    // Center Tokyo Board
    const cityOcc = kot.tokyo.CITY ? state.players.find((p) => p.id === kot.tokyo.CITY) : null;
    const bayOcc = kot.tokyo.BAY ? state.players.find((p) => p.id === kot.tokyo.BAY) : null;
    const canTarget = Boolean(kot.availableActions && kot.availableActions.canSelectTarget);

    if (el.tokyoZones) {
      el.tokyoZones.classList.toggle('single-zone', !scaling.bayOpen);
    }
    if (el.zoneBay) {
      el.zoneBay.classList.toggle('hidden', !scaling.bayOpen);
    }
    renderZoneCard(el.zoneCity, 'CITY', cityOcc, scaling, canTarget);
    if (scaling.bayOpen) {
      renderZoneCard(el.zoneBay, 'BAY', bayOcc, scaling, canTarget);
    }

    if (el.arenaRuleStrip) {
      const parts = [
        scaling.bayOpen ? '🏙️ City + 🌊 Bay mở' : '🏙️ Chỉ Tokyo City mở',
        scaling.singleZoneTarget ? '🎯 7–8 người: Chọn 1 ô đánh' : '🐾 Đánh trúng cả Tokyo',
        scaling.tickVpEnabled ? '⏱️ Tick +1⭐ mỗi 2 lượt đối thủ' : '⭐ +2 đầu lượt giữ thành',
        kot.config.monsterPowers ? '⚡ Kỹ năng Quái thú: BẬT' : '⚖️ Chỉ số Quái thú đồng đều',
      ];
      el.arenaRuleStrip.innerHTML = parts.map((x) => `<span>${x}</span>`).join('<span>•</span>');
    }

    // Overlay (FIRST_PLAYER, PICK_MONSTER, GAME_OVER)
    renderOverlay(state);

    // Shop Panel
    if (el.deckCount) {
      el.deckCount.textContent = `Còn ${kot.deckCount} lá`;
    }
    if (el.shopCards) {
      const canBuyPhase = Boolean(kot.availableActions && kot.availableActions.canBuyCards);
      el.shopCards.innerHTML = (kot.shop || [])
        .map((item) => {
          const card = KOT_CARDS[item.id];
          if (!card) return '';
          const canBuy = canBuyPhase && item.canAfford;
          return `
            <button type="button" class="kot-shop-card${canBuy ? ' can-buy' : ''}" data-kot-shop-card="${card.id}">
              <div class="kot-shop-thumb"><img src="${card.image}" alt="" /></div>
              <div class="kot-shop-info">
                <div class="kot-shop-title-row">
                  <span class="kot-shop-name">${escapeHtml(card.name)}</span>
                  <span class="kot-shop-cost">${item.effectiveCost}⚡</span>
                </div>
                <div class="kot-shop-meta">
                  <span class="kot-type-pill ${card.type === 'KEEP' ? 'keep' : 'discard'}">${card.type === 'KEEP' ? 'GIỮ' : 'DÙNG NGAY'}</span>
                  ${canBuy ? '<span style="color:#4ade80;font-weight:800;">• Đủ tiền!</span>' : ''}
                </div>
                <div class="kot-shop-desc">${escapeHtml(card.shortDesc)}</div>
              </div>
            </button>
          `;
        })
        .join('');
    }
    if (el.btnSweepShop) {
      el.btnSweepShop.textContent = `🔄 Đổi chợ (${scaling.sweepCost}⚡)`;
      el.btnSweepShop.disabled = !(kot.availableActions && kot.availableActions.canSweepShop);
    }

    // Self Dock
    if (el.selfPanel && me) {
      const m = me.monsterId ? KOT_MONSTERS[me.monsterId] : null;
      const img = m ? m.image : '/assets/king-of-tokyo/monster_gigazaur.svg';
      const keepsHtml = (me.keepCards || [])
        .map((cid) => {
          const c = KOT_CARDS[cid];
          return c ? `<button type="button" class="kot-keep-chip" data-kot-keep-id="${c.id}">${c.icon} ${escapeHtml(c.name)}</button>` : '';
        })
        .join('');

      el.selfPanel.innerHTML = `
        <div class="kot-self-avatar" data-fx-anchor="${escapeHtml(me.id)}"><img src="${img}" alt="" /></div>
        <div class="kot-self-info">
          <div class="kot-self-name">
            ${escapeHtml(me.name)}${m ? ` • ${escapeHtml(m.name)}` : ''}${me.tokyoZone ? (me.tokyoZone === 'CITY' ? ' 🏙️' : ' 🌊') : ''}
          </div>
          <div class="kot-self-stats">
            <span class="kot-stat-pill hp">❤️ ${me.hp}/${me.maxHp}</span>
            <span class="kot-stat-pill vp">⭐ ${me.stars}/${scaling.winStars}</span>
            <span class="kot-stat-pill en">⚡ ${me.energy}</span>
          </div>
          ${keepsHtml ? `<div class="kot-keep-chips">${keepsHtml}</div>` : ''}
        </div>
      `;
    }

    if (el.btnMobileShop) {
      const affordableCount = (kot.shop || []).filter((c) => c.canAfford).length;
      el.btnMobileShop.textContent = affordableCount > 0 ? `🛒 Chợ (${affordableCount} mua đc)` : `🛒 Chợ (${(kot.shop || []).length})`;
    }

    // Phase banner
    const actions = kot.availableActions || {};
    if (el.phaseBanner) {
      let banner = '';
      if (state.phase === 'KOT_ROLL') {
        banner = actions.canRoll || actions.canConfirmRoll
          ? `🎲 Lượt của bạn — Lần tung ${kot.rollsUsed}/${kot.maxRolls} (bấm xúc xắc để 🔒 giữ)`
          : `⏳ Chờ ${currentTurnPlayer ? currentTurnPlayer.name : 'người chơi'} tung xúc xắc (${kot.rollsUsed}/${kot.maxRolls})...`;
      } else if (state.phase === 'KOT_RESOLVE_TARGET') {
        banner = actions.canSelectTarget
          ? `🎯 Bấm chọn 🏙️ Tokyo City hoặc 🌊 Tokyo Bay ở giữa bàn để tấn công (${kot.pendingAttack ? kot.pendingAttack.damage : 1} dmg)!`
          : `⏳ ${currentTurnPlayer ? currentTurnPlayer.name : 'Người tấn công'} đang chọn ô Tokyo để đánh...`;
      } else if (state.phase === 'KOT_YIELD_DECISION') {
        banner = actions.canYieldDecision
          ? `🛡️ Bạn bị tấn công ở ${actions.pendingYieldZone === 'CITY' ? 'Tokyo City' : 'Tokyo Bay'} — Ở lại hay Rút lui?`
          : '⏳ Đang chờ Quái thú trong Tokyo quyết định Ở lại / Rút lui...';
      } else if (state.phase === 'KOT_BUY_CARDS') {
        banner = actions.canBuyCards
          ? '🛒 Pha Mua thẻ — Bấm thẻ bên Chợ để mua, hoặc bấm Kết thúc lượt'
          : `⏳ ${currentTurnPlayer ? currentTurnPlayer.name : 'Người chơi'} đang xem Chợ thẻ...`;
      } else if (state.phase === 'KOT_PICK_MONSTER') {
        banner = '🦖 Hãy chọn Quái thú trên màn hình!';
      } else if (state.phase === 'KOT_FIRST_PLAYER') {
        banner = '🎲 Đấu trí chọn người đi đầu!';
      } else if (state.phase === 'GAME_OVER') {
        banner = '🏆 Ván đấu đã kết thúc!';
      }
      el.phaseBanner.textContent = banner;
    }

    // Dice row
    if (el.diceRow) {
      const diceToShow =
        kot.dice && kot.dice.length > 0
          ? kot.dice
          : Array.from({ length: kot.diceCount || 6 }, (_, i) => ({ index: i, face: '?', kept: false, placeholder: true }));
      el.diceRow.innerHTML = diceToShow
        .map((d) => {
          const ui = DICE_FACE_UI[d.face] || { label: '🎲', title: 'Chưa tung' };
          const canClick =
            !d.placeholder &&
            ((plotTwistMode && actions.canPlotTwist) || actions.canToggleKeep);
          return `
            <button type="button" class="kot-die-btn face-${d.face}${d.kept ? ' is-kept' : ''}"
              data-kot-die-idx="${d.index}" title="${ui.title}" ${canClick ? '' : 'disabled'}>
              <span>${ui.label}</span>
              ${d.kept ? '<span class="kot-die-lock">🔒</span>' : ''}
            </button>
          `;
        })
        .join('');
    }
    renderPlotTwistBar(state);

    // Action buttons
    if (el.actionButtons) {
      const btns = [];
      if (actions.canRoll) {
        btns.push(`<button type="button" class="btn btn-sm btn-primary" data-kot-act="roll">${kot.rollsUsed === 0 ? '🎲 Tung xúc xắc' : `🎲 Tung lại (${kot.rollsUsed}/${kot.maxRolls})`}</button>`);
      }
      if (actions.canPlotTwist) {
        btns.push(`<button type="button" class="btn btn-sm btn-secondary" data-kot-act="plottwist">${plotTwistMode ? '❌ Đóng Lật Kèo' : '🎯 Lật Kèo'}</button>`);
      }
      if (actions.canConfirmRoll) {
        btns.push('<button type="button" class="btn btn-sm btn-success" data-kot-act="confirm">✅ Chốt xúc xắc</button>');
      }
      if (actions.canYieldDecision) {
        btns.push('<button type="button" class="btn btn-sm btn-warning" data-kot-act="yield">🏃 Rút lui</button>');
        btns.push('<button type="button" class="btn btn-sm btn-secondary" data-kot-act="stay">🛡️ Ở lại</button>');
      }
      if (actions.canRapidHeal) {
        btns.push('<button type="button" class="btn btn-sm btn-secondary" data-kot-act="rapidheal">➕ Cấp Cứu (2⚡→1❤️)</button>');
      }
      if (actions.canEndTurn) {
        btns.push('<button type="button" class="btn btn-sm btn-primary" data-kot-act="endturn">➡️ Kết thúc lượt</button>');
      }
      el.actionButtons.innerHTML = btns.join('');
      el.actionButtons.querySelectorAll('[data-kot-act]').forEach((b) => {
        b.addEventListener('click', () => {
          const act = b.dataset.kotAct;
          if (act === 'roll') ctx.emitGameEvent('kot:roll', {});
          else if (act === 'plottwist') {
            plotTwistMode = !plotTwistMode;
            plotTwistDieIndex = null;
            renderPlotTwistBar(ctx.getState());
          } else if (act === 'confirm') {
            plotTwistMode = false;
            plotTwistDieIndex = null;
            ctx.emitGameEvent('kot:confirmRoll', {});
          } else if (act === 'yield') ctx.emitGameEvent('kot:yieldDecision', { yield: true });
          else if (act === 'stay') ctx.emitGameEvent('kot:yieldDecision', { yield: false });
          else if (act === 'rapidheal') ctx.emitGameEvent('kot:useKeep', { cardId: 'RAPID_HEALING' });
          else if (act === 'endturn') {
            mobileShopOpen = false;
            if (el.shopPanel) el.shopPanel.classList.remove('mobile-open');
            ctx.emitGameEvent('kot:endTurn', {});
          }
        });
      });
    }

    // Logs drawer
    const logs = kot.logs || [];
    if (logs.length > 0) {
      const topId = logs[0].id;
      if (lastSeenLogId && lastSeenLogId !== topId && !logsOpen) {
        const newIdx = logs.findIndex((l) => l.id === lastSeenLogId);
        unreadLogs += newIdx === -1 ? logs.length : newIdx;
      }
      lastSeenLogId = topId;
    }
    if (el.logBadge) {
      el.logBadge.textContent = String(unreadLogs);
      el.logBadge.classList.toggle('hidden', unreadLogs <= 0 || logsOpen);
    }
    if (el.logList) {
      el.logList.innerHTML = logs
        .map((item) => `<li class="log-item ${escapeHtml(item.type || 'info')}">${escapeHtml(item.text)}</li>`)
        .join('');
    }

    // Chat drawer & bubbles
    const msgs = kot.chatMessages || [];
    if (el.chatMessages) {
      el.chatMessages.innerHTML = msgs
        .map((m) => {
          const isSelf = m.playerId === state.myPlayerId;
          return `<div class="chat-msg${isSelf ? ' self' : ''}"><span class="chat-sender">${escapeHtml(m.senderName)}:</span> <span>${escapeHtml(m.text)}</span></div>`;
        })
        .join('');
      el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
    }
    if (!chatOpen && msgs.length > seenChatCount && el.chatBadge) {
      el.chatBadge.textContent = String(msgs.length - seenChatCount);
      el.chatBadge.classList.remove('hidden');
    } else if (chatOpen) {
      seenChatCount = msgs.length;
      if (el.chatBadge) el.chatBadge.classList.add('hidden');
    }

    const fx = ensureFx(state);
    if (fx) {
      if (!chatBubblesSeeded) {
        msgs.forEach((m) => seenBubbleMsgIds.add(m.id));
        chatBubblesSeeded = true;
      } else {
        msgs.forEach((m) => {
          if (!seenBubbleMsgIds.has(m.id)) {
            seenBubbleMsgIds.add(m.id);
            fx.showSeatBubble(m.playerId, { senderName: m.senderName, text: m.text, duration: 4200 });
          }
        });
      }
      fx.enqueue(kot.fxEvents || []);
    }
  }

  function onStateChange(newState) {
    if (!newState || newState.gameType !== 'king-of-tokyo' || newState.phase === 'LOBBY') {
      plotTwistMode = false;
      plotTwistDieIndex = null;
      mobileShopOpen = false;
      chatOpen = false;
      logsOpen = false;
      unreadLogs = 0;
      lastSeenLogId = null;
      seenChatCount = 0;
      chatBubblesSeeded = false;
      seenBubbleMsgIds.clear();
      closeInspectPopover();
      if (fxController) fxController.reset();
    }
  }

  function updateTimers(state, serverOffsetMs) {
    if (!state || state.gameType !== 'king-of-tokyo' || state.phase !== 'KOT_FIRST_PLAYER') return;
    const challenge = state.kot && state.kot.firstPlayerChallenge;
    if (!challenge) return;
    const timerEl = document.getElementById('kot-fp-timer');
    if (!timerEl) return;
    const serverNow = Date.now() + (serverOffsetMs || 0);
    const deadlineAt = state.timerEndsAt || challenge.deadlineAt;
    const remaining = Math.max(0, (deadlineAt || serverNow) - serverNow);
    timerEl.textContent = formatCountdown(remaining);
  }

  function getNoteRoles() {
    return Object.values(KOT_MONSTERS).map((m) => ({
      id: m.id,
      label: m.name,
    }));
  }

  window.GameRegistry.register({
    id: 'king-of-tokyo',
    name: 'King of Tokyo',
    icon: '🦖',
    minPlayers: 4,
    maxPlayers: 8,
    viewId: 'view-king-of-tokyo',
    lobbyContainerId: 'lobby-config-king-of-tokyo',
    rulesContentId: 'rules-content-king-of-tokyo',
    rulesTabLabel: '🦖 King of Tokyo',
    init,
    renderLobby,
    getStartStatus,
    renderGame,
    onStateChange,
    updateTimers,
    getNoteRoles,
  });
})();
