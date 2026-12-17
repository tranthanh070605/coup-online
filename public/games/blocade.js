(() => {
  'use strict';

  const { escapeHtml } = window.GameRegistry;

  const BL_PLAYER_COLORS = [
    { key: 'yellow', name: 'Vàng', hex: '#facc15', darkHex: '#ca8a04', textHex: '#0f172a' },
    { key: 'green', name: 'Xanh lá', hex: '#22c55e', darkHex: '#15803d', textHex: '#ffffff' },
    { key: 'blue', name: 'Xanh dương', hex: '#3b82f6', darkHex: '#1d4ed8', textHex: '#ffffff' },
    { key: 'red', name: 'Đỏ', hex: '#ef4444', darkHex: '#b91c1c', textHex: '#ffffff' },
    { key: 'purple', name: 'Tím', hex: '#a855f7', darkHex: '#7e22ce', textHex: '#ffffff' },
    { key: 'orange', name: 'Cam', hex: '#f97316', darkHex: '#c2410c', textHex: '#ffffff' },
    { key: 'pink', name: 'Hồng', hex: '#ec4899', darkHex: '#be185d', textHex: '#ffffff' },
    { key: 'cyan', name: 'Ngọc lam', hex: '#06b6d4', darkHex: '#0e7490', textHex: '#ffffff' },
  ];

  const BL_POWERUPS = {
    EXTRA_WALL: { id: 'EXTRA_WALL', icon: '🧱', name: '+1 Tường', desc: 'Cộng ngay 1 tường' },
    SHIELD: { id: 'SHIELD', icon: '🛡️', name: 'Khiên băng', desc: 'Tự bật khi nhặt, chặn Đóng băng 3 lượt' },
    DOUBLE_STEP: { id: 'DOUBLE_STEP', icon: '⚡', name: 'Đi 2 bước', desc: 'Đi 2 bước trong lượt' },
    PHASE_WALK: { id: 'PHASE_WALK', icon: '👻', name: 'Xuyên tường', desc: 'Đi xuyên qua 1 bức tường' },
    WALL_BREAKER: { id: 'WALL_BREAKER', icon: '🔨', name: 'Phá tường', desc: 'Phá 1 tường của đối thủ' },
    FREEZE: { id: 'FREEZE', icon: '❄️', name: 'Đóng băng', desc: 'Khóa 1 đối thủ mất 1 lượt' },
  };

  function makeFullMask(rows, cols) {
    return Array.from({ length: rows }, () => new Array(cols).fill(true));
  }

  function makeMaskFromRanges(rows, cols, ranges) {
    return Array.from({ length: rows }, (_, r) => {
      const row = new Array(cols).fill(false);
      const [minC, maxC] = ranges[r] || [0, -1];
      for (let c = minC; c <= maxC; c += 1) row[c] = true;
      return row;
    });
  }

  function makeOctagonMask(size, center, maxDist) {
    return Array.from({ length: size }, (_, r) =>
      Array.from({ length: size }, (__, c) => Math.abs(r - center) + Math.abs(c - center) <= maxDist),
    );
  }

  const LOBBY_MAP_PRESETS = {
    2: {
      name: 'Vuông 9×9 • Đối đầu 2 bờ',
      desc: 'Xuất phát từ 2 bờ đối diện, cách đích 8 bước • 10 tường/người.',
      rows: 9,
      cols: 9,
      goalMode: 'OPPOSITE_EDGE',
      crown: null,
      spawns: [
        { r: 0, c: 4, goalRow: 8 },
        { r: 8, c: 4, goalRow: 0 },
      ],
      mask: makeFullMask(9, 9),
    },
    3: {
      name: 'Vuông 11×11 • Đua Vương miện',
      desc: '3 người xuất phát 3 cạnh, cùng cách Vương miện 5 bước • 6 tường/người.',
      rows: 11,
      cols: 11,
      goalMode: 'CENTER_CROWN',
      crown: { r: 5, c: 5 },
      spawns: [
        { r: 0, c: 5 },
        { r: 5, c: 10 },
        { r: 5, c: 0 },
      ],
      mask: makeFullMask(11, 11),
    },
    4: {
      name: 'Vuông 11×11 • Tứ phương tranh bá',
      desc: '4 người xuất phát 4 cạnh đối xứng, cách Vương miện 5 bước • 6 tường/người.',
      rows: 11,
      cols: 11,
      goalMode: 'CENTER_CROWN',
      crown: { r: 5, c: 5 },
      spawns: [
        { r: 0, c: 5 },
        { r: 5, c: 10 },
        { r: 10, c: 5 },
        { r: 5, c: 0 },
      ],
      mask: makeFullMask(11, 11),
    },
    5: {
      name: 'Ngũ Giác • 5 đỉnh hội tụ',
      desc: 'Bàn lưới cắt dáng Ngũ giác, mọi đỉnh cách Vương miện đúng 7 bước • 5 tường/người.',
      rows: 12,
      cols: 11,
      goalMode: 'CENTER_CROWN',
      crown: { r: 7, c: 5 },
      spawns: [
        { r: 0, c: 5 },
        { r: 5, c: 10 },
        { r: 11, c: 8 },
        { r: 11, c: 2 },
        { r: 5, c: 0 },
      ],
      mask: makeMaskFromRanges(12, 11, [
        [4, 6], [3, 7], [2, 8], [1, 9], [0, 10], [0, 10],
        [0, 10], [0, 10], [1, 9], [1, 9], [1, 9], [2, 8],
      ]),
    },
    6: {
      name: 'Lục Giác • 6 đỉnh cân bằng',
      desc: 'Bàn lưới cắt dáng Lục giác đều, mọi đỉnh cách Vương miện đúng 6 bước • 5 tường/người.',
      rows: 13,
      cols: 11,
      goalMode: 'CENTER_CROWN',
      crown: { r: 6, c: 5 },
      spawns: [
        { r: 0, c: 5 },
        { r: 4, c: 9 },
        { r: 8, c: 9 },
        { r: 12, c: 5 },
        { r: 8, c: 1 },
        { r: 4, c: 1 },
      ],
      mask: makeMaskFromRanges(13, 11, [
        [4, 6], [3, 7], [2, 8], [1, 9], [1, 9], [0, 10], [0, 10],
        [0, 10], [1, 9], [1, 9], [2, 8], [3, 7], [4, 6],
      ]),
    },
    7: {
      name: 'Thất Giác • 7 đỉnh chiến thuật',
      desc: 'Bàn lưới cắt dáng Thất giác, mọi đỉnh cách Vương miện đúng 7 bước • 4 tường/người.',
      rows: 13,
      cols: 13,
      goalMode: 'CENTER_CROWN',
      crown: { r: 7, c: 6 },
      spawns: [
        { r: 0, c: 6 },
        { r: 4, c: 10 },
        { r: 8, c: 12 },
        { r: 12, c: 8 },
        { r: 12, c: 4 },
        { r: 8, c: 0 },
        { r: 4, c: 2 },
      ],
      mask: makeMaskFromRanges(13, 13, [
        [5, 7], [4, 8], [3, 9], [2, 10], [1, 11], [1, 11], [0, 12],
        [0, 12], [0, 12], [1, 11], [1, 11], [2, 10], [3, 9],
      ]),
    },
    8: {
      name: 'Bát Giác Đều • Đại chiến 8 người',
      desc: 'Bàn lưới cắt dáng Bát giác đều, 8 hướng cách Vương miện đúng 6 bước • 4 tường/người.',
      rows: 13,
      cols: 13,
      goalMode: 'CENTER_CROWN',
      crown: { r: 6, c: 6 },
      spawns: [
        { r: 0, c: 6 },
        { r: 3, c: 9 },
        { r: 6, c: 12 },
        { r: 9, c: 9 },
        { r: 12, c: 6 },
        { r: 9, c: 3 },
        { r: 6, c: 0 },
        { r: 3, c: 3 },
      ],
      mask: makeOctagonMask(13, 6, 8),
    },
  };

  const CELL = 44;
  const GAP = 4;
  const STEP = CELL + GAP;
  const PAD_SIDE = 18;
  const PAD_TOP = 32;
  const PAD_BOTTOM = 16;

  function cellCenter(r, c) {
    return {
      x: PAD_SIDE + c * STEP + CELL / 2,
      y: PAD_TOP + r * STEP + CELL / 2,
    };
  }

  function cellOrigin(r, c) {
    return {
      x: PAD_SIDE + c * STEP,
      y: PAD_TOP + r * STEP,
    };
  }

  function cellKey(r, c) {
    return `${r},${c}`;
  }

  function edgeKey(r1, c1, r2, c2) {
    if (r1 < r2 || (r1 === r2 && c1 <= c2)) return `${r1},${c1}-${r2},${c2}`;
    return `${r2},${c2}-${r1},${c1}`;
  }

  function isPlayable(map, r, c) {
    if (!map || !Array.isArray(map.mask)) return false;
    if (r < 0 || c < 0 || r >= map.rows || c >= map.cols) return false;
    return Boolean(map.mask[r] && map.mask[r][c]);
  }

  function addWallEdges(w, set) {
    if (w.orientation === 'H') {
      set.add(edgeKey(w.r, w.c, w.r + 1, w.c));
      set.add(edgeKey(w.r, w.c + 1, w.r + 1, w.c + 1));
    } else {
      set.add(edgeKey(w.r, w.c, w.r, w.c + 1));
      set.add(edgeKey(w.r + 1, w.c, w.r + 1, w.c + 1));
    }
  }

  function hasPathToGoalClient(map, stoneSet, blockedEdges, pawn) {
    const isGoal = (r, c) =>
      map.goalMode === 'OPPOSITE_EDGE'
        ? r === pawn.spawn.goalRow
        : Boolean(map.crown && r === map.crown.r && c === map.crown.c);

    if (isGoal(pawn.r, pawn.c)) return true;
    const visited = new Set([cellKey(pawn.r, pawn.c)]);
    const queue = [{ r: pawn.r, c: pawn.c }];
    let head = 0;
    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    while (head < queue.length) {
      const cur = queue[head++];
      for (const [dr, dc] of dirs) {
        const nr = cur.r + dr;
        const nc = cur.c + dc;
        if (!isPlayable(map, nr, nc)) continue;
        const nk = cellKey(nr, nc);
        if (visited.has(nk) || stoneSet.has(nk)) continue;
        if (blockedEdges.has(edgeKey(cur.r, cur.c, nr, nc))) continue;
        if (isGoal(nr, nc)) return true;
        visited.add(nk);
        queue.push({ r: nr, c: nc });
      }
    }
    return false;
  }

  function validateWallClient(state, r, c, orientation) {
    const map = state.map;
    if (
      !isPlayable(map, r, c) ||
      !isPlayable(map, r + 1, c) ||
      !isPlayable(map, r, c + 1) ||
      !isPlayable(map, r + 1, c + 1)
    ) {
      return { ok: false, error: 'Tường phải nằm trọn bên trong bàn cờ.' };
    }
    for (const w of state.walls) {
      if (w.r === r && w.c === c) {
        return { ok: false, error: 'Vị trí này đã có tường hoặc cắt chéo.' };
      }
      if (orientation === 'H' && w.orientation === 'H' && w.r === r && Math.abs(w.c - c) === 1) {
        return { ok: false, error: 'Không thể chồng lên tường ngang kế bên.' };
      }
      if (orientation === 'V' && w.orientation === 'V' && w.c === c && Math.abs(w.r - r) === 1) {
        return { ok: false, error: 'Không thể chồng lên tường dọc kế bên.' };
      }
    }
    const stoneSet = new Set((state.stoneCells || []).map((s) => cellKey(s.r, s.c)));
    const blocked = new Set();
    for (const w of state.walls) addWallEdges(w, blocked);
    addWallEdges({ r, c, orientation }, blocked);
    for (const p of state.pawns) {
      if (!hasPathToGoalClient(map, stoneSet, blocked, p)) {
        return { ok: false, error: `Không thể bịt kín hoàn toàn đường của ${p.name}!` };
      }
    }
    return { ok: true };
  }

  function buildMinimapMarkup(preset) {
    const size = 12;
    const gap = 1.5;
    const step = size + gap;
    const pad = 6;
    const w = pad * 2 + preset.cols * step - gap;
    const h = pad * 2 + preset.rows * step - gap;
    const parts = [`<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">`];

    for (let r = 0; r < preset.rows; r += 1) {
      for (let c = 0; c < preset.cols; c += 1) {
        if (!preset.mask[r] || !preset.mask[r][c]) continue;
        const x = pad + c * step;
        const y = pad + r * step;
        const isCrown = preset.crown && preset.crown.r === r && preset.crown.c === c;
        let fill = '#e2e8f0';
        if (isCrown) fill = '#f59e0b';
        else if (preset.goalMode === 'OPPOSITE_EDGE' && (r === 0 || r === preset.rows - 1)) {
          fill = r === 0 ? '#dbeafe' : '#fef3c7';
        }
        parts.push(`<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="2.5" fill="${fill}" />`);
        if (isCrown) {
          parts.push(`<text x="${x + size / 2}" y="${y + size / 2 + 0.8}" font-size="8.5" text-anchor="middle" dominant-baseline="central">👑</text>`);
        }
      }
    }

    preset.spawns.forEach((sp, idx) => {
      const col = BL_PLAYER_COLORS[idx % BL_PLAYER_COLORS.length];
      const cx = pad + sp.c * step + size / 2;
      const cy = pad + sp.r * step + size / 2;
      parts.push(`<circle cx="${cx}" cy="${cy}" r="${size * 0.36}" fill="${col.hex}" stroke="#0f172a" stroke-width="1.1" />`);
    });

    parts.push('</svg>');
    return parts.join('');
  }

  function wallRectGeometry(w) {
    const x0 = PAD_SIDE + w.c * STEP;
    const y0 = PAD_TOP + w.r * STEP;
    if (w.orientation === 'H') {
      return {
        x: x0 + 2,
        y: y0 + CELL + (GAP - 7) / 2,
        width: CELL * 2 + GAP - 4,
        height: 7,
      };
    }
    return {
      x: x0 + CELL + (GAP - 7) / 2,
      y: y0 + 2,
      width: 7,
      height: CELL * 2 + GAP - 4,
    };
  }

  function truncateName(name, maxLen = 9) {
    const clean = String(name || '').trim();
    if (clean.length <= maxLen) return clean;
    return `${clean.slice(0, maxLen - 1)}…`;
  }

  let ctx = null;
  let fx = null;
  let lobbyPreviewCount = null;
  let interactionMode = 'MOVE'; // 'MOVE' | 'WALL_H' | 'WALL_V' | 'WALL_BREAKER'
  let pendingBreakerSlot = null;
  let pendingFreezeSlot = null;
  let wallPreview = null; // { r, c, orientation, valid, error }
  let customHint = null;
  let chatOpen = false;
  let logsOpen = false;
  let lastSeenChatCount = 0;
  let lastSeenLogCount = 0;

  const dom = {};

  function cacheDom() {
    const ids = [
      'bl-lobby-preview-tabs',
      'bl-lobby-minimap',
      'bl-lobby-map-title',
      'bl-lobby-map-desc',
      'bl-cfg-obstacle-group',
      'bl-cfg-powerup-group',
      'bl-cfg-timer-group',
      'bl-room-code',
      'bl-turn-pill',
      'bl-timer-text',
      'bl-timer-bar',
      'bl-player-strip',
      'bl-board-svg',
      'bl-fx-layer',
      'bl-turn-hint',
      'bl-mode-row',
      'bl-inventory-row',
      'bl-overlay-sheet',
      'btn-bl-toggle-fx',
      'btn-bl-open-chat',
      'btn-bl-close-chat',
      'bl-chat-drawer',
      'bl-chat-messages',
      'bl-chat-form',
      'bl-chat-input',
      'bl-chat-badge',
      'btn-bl-open-logs',
      'btn-bl-close-logs',
      'bl-log-drawer',
      'bl-log-list',
      'bl-log-badge',
      'btn-bl-leave-game',
    ];
    ids.forEach((id) => {
      dom[id] = document.getElementById(id);
    });
  }

  function syncFxButton() {
    if (!dom['btn-bl-toggle-fx'] || !fx) return;
    dom['btn-bl-toggle-fx'].textContent = fx.isEnabled() ? '✨' : '✨✕';
    dom['btn-bl-toggle-fx'].title = fx.isEnabled() ? 'Hiệu ứng: Đang bật' : 'Hiệu ứng: Đang tắt';
  }

  function updateLobbyPreviewUI(count) {
    const targetCount = Math.max(2, Math.min(8, Number(count) || 4));
    const preset = LOBBY_MAP_PRESETS[targetCount];
    if (!preset) return;

    if (dom['bl-lobby-preview-tabs']) {
      dom['bl-lobby-preview-tabs'].querySelectorAll('button[data-blpreview]').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.blpreview) === targetCount);
      });
    }
    if (dom['bl-lobby-minimap']) {
      dom['bl-lobby-minimap'].innerHTML = buildMinimapMarkup(preset);
    }
    if (dom['bl-lobby-map-title']) {
      dom['bl-lobby-map-title'].textContent = preset.name;
    }
    if (dom['bl-lobby-map-desc']) {
      dom['bl-lobby-map-desc'].textContent = preset.desc;
    }
  }

  function resetTurnLocalMode() {
    interactionMode = 'MOVE';
    pendingBreakerSlot = null;
    pendingFreezeSlot = null;
    wallPreview = null;
    customHint = null;
  }

  function bindEvents() {
    if (dom['bl-lobby-preview-tabs']) {
      dom['bl-lobby-preview-tabs'].addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-blpreview]');
        if (!btn) return;
        lobbyPreviewCount = Number(btn.dataset.blpreview);
        updateLobbyPreviewUI(lobbyPreviewCount);
      });
    }

    if (dom['bl-cfg-obstacle-group']) {
      dom['bl-cfg-obstacle-group'].addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-blobstacle]');
        const st = ctx.getState();
        if (!btn || !st || st.hostId !== st.myPlayerId) return;
        ctx.emitAck('lobby:updateConfig', { obstacleDensity: btn.dataset.blobstacle });
      });
    }

    if (dom['bl-cfg-powerup-group']) {
      dom['bl-cfg-powerup-group'].addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-blpowerups]');
        const st = ctx.getState();
        if (!btn || !st || st.hostId !== st.myPlayerId) return;
        ctx.emitAck('lobby:updateConfig', { powerupsEnabled: btn.dataset.blpowerups === 'true' });
      });
    }

    if (dom['bl-cfg-timer-group']) {
      dom['bl-cfg-timer-group'].addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-bltimer]');
        const st = ctx.getState();
        if (!btn || !st || st.hostId !== st.myPlayerId) return;
        ctx.emitAck('lobby:updateConfig', { turnSeconds: Number(btn.dataset.bltimer) });
      });
    }

    if (dom['btn-bl-toggle-fx']) {
      dom['btn-bl-toggle-fx'].addEventListener('click', () => {
        if (!fx) return;
        const on = fx.toggle();
        syncFxButton();
        ctx.showToast(on ? 'Đã bật hiệu ứng Chặn Đường.' : 'Đã tắt hiệu ứng Chặn Đường.');
      });
    }

    if (dom['btn-bl-open-chat']) {
      dom['btn-bl-open-chat'].addEventListener('click', () => {
        chatOpen = !chatOpen;
        if (chatOpen) logsOpen = false;
        if (dom['bl-chat-drawer']) dom['bl-chat-drawer'].classList.toggle('hidden', !chatOpen);
        if (dom['bl-log-drawer']) dom['bl-log-drawer'].classList.add('hidden');
        const st = ctx.getState();
        if (chatOpen && st && Array.isArray(st.chat)) {
          lastSeenChatCount = st.chat.length;
          renderChat(st);
        }
      });
    }

    if (dom['btn-bl-close-chat']) {
      dom['btn-bl-close-chat'].addEventListener('click', () => {
        chatOpen = false;
        if (dom['bl-chat-drawer']) dom['bl-chat-drawer'].classList.add('hidden');
      });
    }

    if (dom['btn-bl-open-logs']) {
      dom['btn-bl-open-logs'].addEventListener('click', () => {
        logsOpen = !logsOpen;
        if (logsOpen) chatOpen = false;
        if (dom['bl-log-drawer']) dom['bl-log-drawer'].classList.toggle('hidden', !logsOpen);
        if (dom['bl-chat-drawer']) dom['bl-chat-drawer'].classList.add('hidden');
        const st = ctx.getState();
        if (logsOpen && st && Array.isArray(st.logs)) {
          lastSeenLogCount = st.logs.length;
          renderLogs(st);
        }
      });
    }

    if (dom['btn-bl-close-logs']) {
      dom['btn-bl-close-logs'].addEventListener('click', () => {
        logsOpen = false;
        if (dom['bl-log-drawer']) dom['bl-log-drawer'].classList.add('hidden');
      });
    }

    if (dom['btn-bl-leave-game']) {
      dom['btn-bl-leave-game'].addEventListener('click', async () => {
        if (typeof window.confirm === 'function' && !window.confirm('Bạn muốn rời phòng hiện tại?')) {
          return;
        }
        const res = await ctx.emitAck('room:leave', {});
        if (res.ok && typeof localStorage !== 'undefined') {
          localStorage.removeItem('coup_session');
          if (typeof window.location !== 'undefined' && typeof window.location.reload === 'function') {
            window.location.reload();
          }
        }
      });
    }

    if (dom['bl-chat-form']) {
      dom['bl-chat-form'].addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = dom['bl-chat-input'];
        if (!input) return;
        const text = input.value.trim();
        if (!text) return;
        const res = await ctx.emitGameEvent('bl:chat', { text });
        if (res && res.ok) {
          input.value = '';
        }
      });
    }

    if (dom['bl-board-svg']) {
      dom['bl-board-svg'].addEventListener('click', async (e) => {
        const st = ctx.getState();
        if (!st || st.phase !== 'BL_PLAYING') return;
        if (st.activePlayerId !== st.myPlayerId) return;

        const moveTarget = e.target.closest('[data-blmove]');
        if (moveTarget && interactionMode === 'MOVE') {
          const [r, c] = moveTarget.dataset.blmove.split(',').map(Number);
          await ctx.emitGameEvent('bl:move', { r, c });
          return;
        }

        const wallHit = e.target.closest('[data-blwallhit]');
        if (wallHit && (interactionMode === 'WALL_H' || interactionMode === 'WALL_V')) {
          const [r, c] = wallHit.dataset.blwallhit.split(',').map(Number);
          const orientation = interactionMode === 'WALL_H' ? 'H' : 'V';
          const check = validateWallClient(st, r, c, orientation);

          // Tap same valid preview a second time -> instant confirm!
          if (
            wallPreview &&
            wallPreview.r === r &&
            wallPreview.c === c &&
            wallPreview.orientation === orientation &&
            wallPreview.valid
          ) {
            const res = await ctx.emitGameEvent('bl:placeWall', { r, c, orientation });
            if (res && res.ok) {
              wallPreview = null;
              customHint = null;
            }
            return;
          }

          wallPreview = { r, c, orientation, valid: check.ok, error: check.error || '' };
          customHint = check.ok
            ? { text: '✅ Hợp lệ! Bấm lại vị trí này hoặc nút "Đặt tường" để xác nhận.', tone: 'success' }
            : { text: `🚫 ${check.error}`, tone: 'error' };
          renderGame(st);
          return;
        }

        const breakWall = e.target.closest('[data-blbreakwall]');
        if (breakWall && interactionMode === 'WALL_BREAKER' && pendingBreakerSlot !== null) {
          const wallId = breakWall.dataset.blbreakwall;
          const res = await ctx.emitGameEvent('bl:usePowerup', {
            slotIndex: pendingBreakerSlot,
            wallId,
          });
          if (res && res.ok) {
            interactionMode = 'MOVE';
            pendingBreakerSlot = null;
            customHint = null;
          }
        }
      });
    }

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('keydown', async (e) => {
        const st = ctx.getState();
        if (!st || st.gameType !== 'blocade' || st.phase !== 'BL_PLAYING') return;
        if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
        if (st.activePlayerId !== st.myPlayerId) return;

        const key = String(e.key || '').toLowerCase();
        if (key === 'm') {
          interactionMode = 'MOVE';
          wallPreview = null;
          pendingBreakerSlot = null;
          customHint = null;
          renderGame(st);
        } else if (key === 'h') {
          if (!st.turnMod) {
            interactionMode = 'WALL_H';
            wallPreview = null;
            customHint = null;
            renderGame(st);
          }
        } else if (key === 'v') {
          if (!st.turnMod) {
            interactionMode = 'WALL_V';
            wallPreview = null;
            customHint = null;
            renderGame(st);
          }
        } else if (key === 'r' && (interactionMode === 'WALL_H' || interactionMode === 'WALL_V')) {
          interactionMode = interactionMode === 'WALL_H' ? 'WALL_V' : 'WALL_H';
          if (wallPreview) {
            const check = validateWallClient(st, wallPreview.r, wallPreview.c, interactionMode === 'WALL_H' ? 'H' : 'V');
            wallPreview = {
              r: wallPreview.r,
              c: wallPreview.c,
              orientation: interactionMode === 'WALL_H' ? 'H' : 'V',
              valid: check.ok,
              error: check.error || '',
            };
          }
          renderGame(st);
        } else if (key === 'enter' && wallPreview && wallPreview.valid) {
          const res = await ctx.emitGameEvent('bl:placeWall', {
            r: wallPreview.r,
            c: wallPreview.c,
            orientation: wallPreview.orientation,
          });
          if (res && res.ok) {
            wallPreview = null;
            customHint = null;
          }
        } else if (key === 'escape') {
          wallPreview = null;
          pendingBreakerSlot = null;
          pendingFreezeSlot = null;
          interactionMode = 'MOVE';
          customHint = null;
          renderGame(st);
        }
      });
    }
  }

  function renderLobby(state, isHost) {
    const cfg = state.gameConfig || state.lobbyConfigs?.blocade || {
      obstacleDensity: 'MEDIUM',
      powerupsEnabled: true,
      turnSeconds: 45,
    };

    const effectiveCount = Math.max(2, Math.min(8, state.players.length || 4));
    if (lobbyPreviewCount === null || !state._blUserPickedPreview) {
      updateLobbyPreviewUI(lobbyPreviewCount || effectiveCount);
    }

    if (dom['bl-cfg-obstacle-group']) {
      dom['bl-cfg-obstacle-group'].querySelectorAll('button[data-blobstacle]').forEach((b) => {
        b.classList.toggle('active', b.dataset.blobstacle === cfg.obstacleDensity);
        b.disabled = !isHost;
      });
    }
    if (dom['bl-cfg-powerup-group']) {
      dom['bl-cfg-powerup-group'].querySelectorAll('button[data-blpowerups]').forEach((b) => {
        b.classList.toggle('active', (b.dataset.blpowerups === 'true') === Boolean(cfg.powerupsEnabled));
        b.disabled = !isHost;
      });
    }
    if (dom['bl-cfg-timer-group']) {
      dom['bl-cfg-timer-group'].querySelectorAll('button[data-bltimer]').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.bltimer) === Number(cfg.turnSeconds));
        b.disabled = !isHost;
      });
    }
  }

  function getStartStatus(state, isHost) {
    const n = state.players.length;
    if (n < 2) {
      return { canStart: false, label: `Cần thêm ${2 - n} người để chơi (2–8 người)` };
    }
    if (n > 8) {
      return { canStart: false, label: `Tối đa 8 người (hiện có ${n})` };
    }
    return {
      canStart: isHost,
      label: isHost ? `🧱 Bắt đầu ván (${n} người)` : `Chờ chủ phòng bắt đầu (${n} người)...`,
    };
  }

  function renderBoardSvg(state) {
    const svg = dom['bl-board-svg'];
    if (!svg || !state.map) return;

    const map = state.map;
    const isMyTurn = state.phase === 'BL_PLAYING' && state.activePlayerId === state.myPlayerId;
    const width = PAD_SIDE * 2 + map.cols * STEP - GAP;
    const height = PAD_TOP + PAD_BOTTOM + map.rows * STEP - GAP;
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

    const stoneSet = new Set((state.stoneCells || []).map((s) => cellKey(s.r, s.c)));
    const legalMap = new Map((state.legalMoves || []).map((m) => [cellKey(m.r, m.c), m]));
    const powerupMap = new Map((state.powerupsOnBoard || []).map((it) => [cellKey(it.r, it.c), it]));

    const parts = [];

    // 1. Soft backing frame for playable cells
    for (let r = 0; r < map.rows; r += 1) {
      for (let c = 0; c < map.cols; c += 1) {
        if (!isPlayable(map, r, c)) continue;
        const { x, y } = cellOrigin(r, c);
        parts.push(
          `<rect x="${x - 3}" y="${y - 3}" width="${CELL + 6}" height="${CELL + 6}" rx="9" fill="#cbd5e1" />`,
        );
      }
    }

    // 2. Cells (playable, goal rows, crown, stone pillars)
    for (let r = 0; r < map.rows; r += 1) {
      for (let c = 0; c < map.cols; c += 1) {
        if (!isPlayable(map, r, c)) continue;
        const { x, y } = cellOrigin(r, c);
        const cx = x + CELL / 2;
        const cy = y + CELL / 2;
        const k = cellKey(r, c);
        const isCrown = map.crown && map.crown.r === r && map.crown.c === c;
        const isStone = stoneSet.has(k);

        if (isStone) {
          parts.push(
            `<rect class="bl-svg-cell-stone" x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="7" />`,
            `<rect x="${x + 6}" y="${y + 6}" width="${CELL - 12}" height="${CELL - 12}" rx="4" fill="#334155" stroke="#64748b" stroke-width="1" />`,
            `<text x="${cx}" y="${cy + 1}" font-size="16" text-anchor="middle" dominant-baseline="central" pointer-events="none">🪨</text>`,
          );
          continue;
        }

        if (isCrown) {
          parts.push(
            `<rect class="bl-svg-cell-crown" x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="8" />`,
            `<text x="${cx}" y="${cy + 1}" font-size="22" text-anchor="middle" dominant-baseline="central" pointer-events="none">👑</text>`,
          );
          continue;
        }

        parts.push(
          `<rect class="bl-svg-cell" x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="7" />`,
        );

        if (map.goalMode === 'OPPOSITE_EDGE') {
          const targetPawn = state.pawns.find((p) => p.spawn && p.spawn.goalRow === r);
          if (targetPawn) {
            parts.push(
              `<rect class="bl-svg-cell-goal-tint" x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="7" fill="${targetPawn.color.hex}" />`,
            );
          }
        }
      }
    }

    // 3. Power-ups on board
    for (const [k, item] of powerupMap.entries()) {
      const meta = BL_POWERUPS[item.type] || { icon: '✨', name: item.type };
      const { x: cx, y: cy } = cellCenter(item.r, item.c);
      parts.push(
        `<g pointer-events="none" data-blitem="${escapeHtml(k)}">` +
          `<circle cx="${cx}" cy="${cy}" r="14" fill="#0f172a" fill-opacity="0.88" stroke="#fbbf24" stroke-width="2" />` +
          `<text x="${cx}" y="${cy + 1}" font-size="15" text-anchor="middle" dominant-baseline="central">${meta.icon}</text>` +
        `</g>`,
      );
    }

    // 4. Legal move highlights (MOVE mode only)
    if (isMyTurn && interactionMode === 'MOVE') {
      const me = state.pawns.find((p) => p.isSelf);
      const dotColor = me ? me.color.hex : '#22c55e';
      for (const mv of legalMap.values()) {
        const { x, y } = cellOrigin(mv.r, mv.c);
        const cx = x + CELL / 2;
        const cy = y + CELL / 2;
        const ringColor = mv.viaPhase ? '#a855f7' : dotColor;
        const dash = mv.viaPhase ? 'stroke-dasharray="4 3"' : '';
        parts.push(
          `<g class="bl-svg-legal-hit" data-blmove="${mv.r},${mv.c}">` +
            `<rect x="${x + 2}" y="${y + 2}" width="${CELL - 4}" height="${CELL - 4}" rx="6" fill="${ringColor}" fill-opacity="0.18" stroke="${ringColor}" stroke-width="2" ${dash} />` +
            `<circle class="bl-svg-legal-dot" cx="${cx}" cy="${cy}" r="7.5" fill="${ringColor}" fill-opacity="0.9" stroke="#ffffff" stroke-width="1.5" />` +
          `</g>`,
        );
      }
    }

    // 5. Placed walls (fixed stone walls + player walls)
    for (const w of state.walls || []) {
      const g = wallRectGeometry(w);
      if (w.fixed) {
        parts.push(
          `<rect class="bl-svg-wall-fixed" x="${g.x}" y="${g.y}" width="${g.width}" height="${g.height}" rx="3.5" />`,
        );
      } else {
        const breakable = isMyTurn && interactionMode === 'WALL_BREAKER';
        const cls = breakable ? 'bl-svg-wall-player bl-svg-wall-breakable' : 'bl-svg-wall-player';
        const dataAttr = breakable ? `data-blbreakwall="${escapeHtml(w.id)}"` : '';
        parts.push(
          `<rect class="${cls}" ${dataAttr} x="${g.x}" y="${g.y}" width="${g.width}" height="${g.height}" rx="3.5" fill="${escapeHtml(w.ownerColor || '#38bdf8')}" />`,
        );
        if (breakable) {
          parts.push(
            `<rect x="${g.x - 5}" y="${g.y - 5}" width="${g.width + 10}" height="${g.height + 10}" fill="transparent" style="cursor:pointer" data-blbreakwall="${escapeHtml(w.id)}" />`,
          );
        }
      }
    }

    // 6. Wall placement preview + interactive intersection hit targets
    if (isMyTurn && (interactionMode === 'WALL_H' || interactionMode === 'WALL_V')) {
      const ori = interactionMode === 'WALL_H' ? 'H' : 'V';
      for (let r = 0; r < map.rows - 1; r += 1) {
        for (let c = 0; c < map.cols - 1; c += 1) {
          if (
            !isPlayable(map, r, c) ||
            !isPlayable(map, r + 1, c) ||
            !isPlayable(map, r, c + 1) ||
            !isPlayable(map, r + 1, c + 1)
          ) {
            continue;
          }
          const ix = PAD_SIDE + c * STEP + CELL + GAP / 2;
          const iy = PAD_TOP + r * STEP + CELL + GAP / 2;
          parts.push(
            `<circle class="bl-svg-wall-hit" cx="${ix}" cy="${iy}" r="14" data-blwallhit="${r},${c}" />`,
            `<circle cx="${ix}" cy="${iy}" r="3" fill="#64748b" fill-opacity="0.45" pointer-events="none" />`,
          );
        }
      }

      if (wallPreview && wallPreview.orientation === ori) {
        const g = wallRectGeometry(wallPreview);
        const cls = wallPreview.valid ? 'bl-svg-wall-preview-valid' : 'bl-svg-wall-preview-invalid';
        parts.push(
          `<rect class="${cls}" x="${g.x}" y="${g.y}" width="${g.width}" height="${g.height}" rx="3.5" />`,
        );
      }
    }

    // 7. Pawns + Shield/Frozen aura + Floating player name directly above each character
    for (const p of state.pawns || []) {
      const { x: cx, y: cy } = cellCenter(p.r, p.c);
      const isActive = p.playerId === state.activePlayerId && state.phase === 'BL_PLAYING';

      if (isActive) {
        parts.push(
          `<circle class="bl-pawn-turn-ring" cx="${cx}" cy="${cy}" r="19" fill="none" stroke="#facc15" stroke-width="2.5" />`,
        );
      }

      if (p.shieldTurns > 0) {
        parts.push(
          `<circle cx="${cx}" cy="${cy}" r="16.5" fill="none" stroke="#22d3ee" stroke-width="2.2" stroke-dasharray="4 2" pointer-events="none" />`,
        );
      }

      if (p.frozenTurns > 0) {
        parts.push(
          `<circle cx="${cx}" cy="${cy}" r="16.5" fill="#38bdf8" fill-opacity="0.28" stroke="#0284c7" stroke-width="2" pointer-events="none" />`,
        );
      }

      parts.push(
        `<circle cx="${cx}" cy="${cy}" r="12.5" fill="${escapeHtml(p.color.hex)}" stroke="#0f172a" stroke-width="2" pointer-events="none" />`,
        `<circle cx="${cx - 3.5}" cy="${cy - 3.5}" r="3.2" fill="#ffffff" fill-opacity="0.45" pointer-events="none" />`,
      );

      if (p.isSelf) {
        parts.push(
          `<circle cx="${cx}" cy="${cy}" r="4.2" fill="${escapeHtml(p.color.textHex)}" fill-opacity="0.9" pointer-events="none" />`,
        );
      }

      // Floating name tag above pawn head
      const statusSuffix =
        p.frozenTurns > 0 ? ' ❄️' : p.shieldTurns > 0 ? ` 🛡️${p.shieldTurns}` : '';
      const labelText = `${truncateName(p.name, 9)}${statusSuffix}`;
      const pillW = Math.min(82, Math.max(36, labelText.length * 6.2 + 12));
      const pillH = 15;
      const pillX = cx - pillW / 2;
      const pillY = cy - CELL * 0.56 - pillH / 2;

      parts.push(
        `<g class="bl-pawn-name-group" data-blpawnlabel="${escapeHtml(p.playerId)}">` +
          `<rect class="bl-pawn-name-bg" x="${pillX}" y="${pillY}" width="${pillW}" height="${pillH}" rx="5" stroke="${escapeHtml(p.color.hex)}" />` +
          `<text class="bl-pawn-name-text" x="${cx}" y="${pillY + pillH / 2 + 0.5}">${escapeHtml(labelText)}</text>` +
        `</g>`,
      );
    }

    svg.innerHTML = parts.join('');
  }

  function renderPlayerStrip(state) {
    if (!dom['bl-player-strip']) return;
    dom['bl-player-strip'].innerHTML = (state.pawns || [])
      .map((p) => {
        const isActive = p.playerId === state.activePlayerId && state.phase === 'BL_PLAYING';
        const cls = [
          'bl-player-chip',
          isActive ? 'is-active' : '',
          p.isSelf ? 'is-self' : '',
          p.frozenTurns > 0 ? 'is-frozen' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const shieldTxt = p.shieldTurns > 0 ? ` <span class="bl-chip-shield">🛡️${p.shieldTurns}</span>` : '';
        const freezeTxt = p.frozenTurns > 0 ? ' ❄️' : '';
        const distTxt = p.distanceLeft !== null && p.distanceLeft !== undefined ? ` • ${p.distanceLeft}b` : '';
        return `
          <div class="${cls}">
            <span class="bl-chip-dot" style="background:${escapeHtml(p.color.hex)}"></span>
            <span class="bl-chip-name">${escapeHtml(p.name)}</span>
            <span class="bl-chip-meta">🧱${p.wallsLeft}${distTxt}</span>${shieldTxt}${freezeTxt}
          </div>
        `;
      })
      .join('');
  }

  function renderControls(state) {
    const me = (state.pawns || []).find((p) => p.isSelf);
    const isMyTurn = state.phase === 'BL_PLAYING' && state.activePlayerId === state.myPlayerId;
    const activePawn = (state.pawns || []).find((p) => p.playerId === state.activePlayerId);

    if (dom['bl-turn-hint']) {
      let text = '';
      let tone = '';
      if (state.phase === 'GAME_OVER') {
        const w = (state.pawns || []).find((p) => p.playerId === state.winnerId);
        text = `👑 ${w ? w.name : 'Người chơi'} đã chiến thắng!`;
        tone = 'success';
      } else if (!isMyTurn) {
        text = `⏳ Đang chờ lượt của ${activePawn ? activePawn.name : 'đối thủ'}...`;
      } else if (customHint) {
        text = customHint.text;
        tone = customHint.tone || '';
      } else if (interactionMode === 'WALL_BREAKER') {
        text = '🔨 Bấm vào một bức tường của người chơi (viền vàng) để phá hủy.';
      } else if (state.turnMod === 'DOUBLE_STEP') {
        text = `⚡ Đang bật Đi 2 bước (còn ${state.stepsRemaining} bước) — hãy chọn ô đi.`;
        tone = 'success';
      } else if (state.turnMod === 'PHASE_WALK') {
        text = '👻 Đang bật Xuyên tường — chọn ô di chuyển (viền tím là bước xuyên tường).';
        tone = 'success';
      } else if (interactionMode === 'WALL_H' || interactionMode === 'WALL_V') {
        text = `🧱 Chạm giao điểm lưới để đặt tường ${interactionMode === 'WALL_H' ? 'ngang' : 'dọc'} (còn ${me ? me.wallsLeft : 0}).`;
      } else {
        text = '🚶 Lượt của bạn! Bấm ô sáng để đi, hoặc chọn Đặt tường / Vật phẩm.';
      }
      dom['bl-turn-hint'].textContent = text;
      dom['bl-turn-hint'].className = `bl-turn-hint${tone ? ` ${tone}` : ''}`;
    }

    if (dom['bl-mode-row']) {
      const canWall = isMyTurn && me && me.wallsLeft > 0 && !state.turnMod;
      const showConfirm =
        isMyTurn &&
        (interactionMode === 'WALL_H' || interactionMode === 'WALL_V') &&
        wallPreview &&
        wallPreview.valid;
      const showCancel =
        isMyTurn &&
        (state.canCancelPowerup ||
          interactionMode === 'WALL_BREAKER' ||
          pendingFreezeSlot !== null ||
          wallPreview !== null);

      dom['bl-mode-row'].innerHTML = `
        <button type="button" class="btn btn-secondary bl-mode-btn${interactionMode === 'MOVE' ? ' active' : ''}" data-blmode="MOVE" ${!isMyTurn ? 'disabled' : ''}>🚶 Đi</button>
        <button type="button" class="btn btn-secondary bl-mode-btn${interactionMode === 'WALL_H' ? ' active' : ''}" data-blmode="WALL_H" ${!canWall ? 'disabled' : ''}>➖ Ngang</button>
        <button type="button" class="btn btn-secondary bl-mode-btn${interactionMode === 'WALL_V' ? ' active' : ''}" data-blmode="WALL_V" ${!canWall ? 'disabled' : ''}>➕ Dọc</button>
        ${showConfirm ? '<button type="button" class="btn btn-success bl-confirm-btn" data-blconfirmwall>✅ Đặt</button>' : ''}
        ${showCancel ? '<button type="button" class="btn btn-ghost bl-mode-btn" data-blcancel>↩ Hủy</button>' : ''}
      `;

      dom['bl-mode-row'].onclick = async (e) => {
        const modeBtn = e.target.closest('button[data-blmode]');
        if (modeBtn && !modeBtn.disabled) {
          interactionMode = modeBtn.dataset.blmode;
          wallPreview = null;
          pendingBreakerSlot = null;
          pendingFreezeSlot = null;
          customHint = null;
          renderGame(ctx.getState());
          return;
        }
        if (e.target.closest('button[data-blconfirmwall]') && wallPreview && wallPreview.valid) {
          const res = await ctx.emitGameEvent('bl:placeWall', {
            r: wallPreview.r,
            c: wallPreview.c,
            orientation: wallPreview.orientation,
          });
          if (res && res.ok) {
            wallPreview = null;
            customHint = null;
          }
          return;
        }
        if (e.target.closest('button[data-blcancel]')) {
          if (state.canCancelPowerup) {
            await ctx.emitGameEvent('bl:cancelPowerup', {});
          }
          resetTurnLocalMode();
          renderGame(ctx.getState());
        }
      };
    }

    if (dom['bl-inventory-row']) {
      const showRow = state.config?.powerupsEnabled || (me && me.shieldTurns > 0);
      dom['bl-inventory-row'].classList.toggle('hidden', !showRow);
      if (showRow && me) {
        const invHtml = [];
        for (let i = 0; i < 2; i += 1) {
          const itemType = me.inventory[i];
          if (!itemType) {
            invHtml.push(
              `<button type="button" class="btn bl-inv-btn" disabled>🎒 Ô trống</button>`,
            );
            continue;
          }
          const meta = BL_POWERUPS[itemType] || { icon: '✨', name: itemType };
          const isSelected =
            (itemType === 'WALL_BREAKER' && pendingBreakerSlot === i) ||
            (itemType === 'FREEZE' && pendingFreezeSlot === i);
          const disabled = !isMyTurn || state.usedItemThisTurn || Boolean(state.turnMod);
          invHtml.push(
            `<button type="button" class="btn bl-inv-btn${isSelected ? ' active' : ''}" data-blinv="${i}" title="${escapeHtml(meta.desc)}" ${disabled ? 'disabled' : ''}>${meta.icon} ${escapeHtml(meta.name)}</button>`,
          );
        }
        if (me.shieldTurns > 0) {
          invHtml.push(`<span class="bl-shield-pill">🛡️ ${me.shieldTurns} lượt</span>`);
        }
        invHtml.push(
          `<div class="bl-react-strip">` +
            `<button type="button" class="btn bl-react-btn" data-blreact="🔥" title="Căng quá!">🔥</button>` +
            `<button type="button" class="btn bl-react-btn" data-blreact="👏" title="Hay quá!">👏</button>` +
          `</div>`,
        );
        dom['bl-inventory-row'].innerHTML = invHtml.join('');

        dom['bl-inventory-row'].onclick = async (e) => {
          const reactBtn = e.target.closest('button[data-blreact]');
          if (reactBtn) {
            await ctx.emitGameEvent('bl:react', { emoji: reactBtn.dataset.blreact });
            return;
          }
          const invBtn = e.target.closest('button[data-blinv]');
          if (!invBtn || invBtn.disabled) return;
          const slotIndex = Number(invBtn.dataset.blinv);
          const itemType = me.inventory[slotIndex];
          if (!itemType) return;

          if (itemType === 'DOUBLE_STEP' || itemType === 'PHASE_WALK') {
            await ctx.emitGameEvent('bl:usePowerup', { slotIndex });
            interactionMode = 'MOVE';
            wallPreview = null;
          } else if (itemType === 'WALL_BREAKER') {
            const hasBreakable = (state.walls || []).some((w) => !w.fixed);
            if (!hasBreakable) {
              ctx.showToast('Trên bàn chưa có tường của người chơi để phá.', true);
              return;
            }
            interactionMode = 'WALL_BREAKER';
            pendingBreakerSlot = slotIndex;
            pendingFreezeSlot = null;
            wallPreview = null;
            customHint = null;
            renderGame(ctx.getState());
          } else if (itemType === 'FREEZE') {
            pendingFreezeSlot = slotIndex;
            pendingBreakerSlot = null;
            wallPreview = null;
            renderOverlaySheet(ctx.getState());
          }
        };
      }
    }
  }

  function renderOverlaySheet(state) {
    const sheet = dom['bl-overlay-sheet'];
    if (!sheet) return;

    if (state.phase === 'GAME_OVER') {
      const isHost = state.hostId === state.myPlayerId;
      const winner = (state.pawns || []).find((p) => p.playerId === state.winnerId);
      const rows = (state.rankings || [])
        .map((rk, idx) => {
          const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
          const right = rk.isWinner
            ? '👑 Về đích'
            : `Cách ${rk.distanceLeft >= 999 ? '∞' : rk.distanceLeft} bước • 🧱${rk.wallsLeft}`;
          return `
            <div class="bl-rank-row${rk.isWinner ? ' winner' : ''}">
              <span>${medal} <span class="bl-chip-dot" style="display:inline-block;background:${escapeHtml(rk.color.hex)}"></span> <strong>${escapeHtml(rk.name)}</strong></span>
              <span>${right}</span>
            </div>
          `;
        })
        .join('');

      sheet.innerHTML = `
        <div class="bl-overlay-card">
          <h3>👑 ${escapeHtml(winner ? winner.name : 'Người chơi')} Chiến Thắng!</h3>
          <div class="bl-ranking-list">${rows}</div>
          ${
            isHost
              ? '<button type="button" id="btn-bl-restart" class="btn btn-primary btn-block">🔄 Về sảnh chơi ván mới</button>'
              : '<p class="hint" style="text-align:center;margin:4px 0 0">Đang chờ chủ phòng mở ván mới...</p>'
          }
        </div>
      `;
      sheet.classList.remove('hidden');

      const restartBtn = document.getElementById('btn-bl-restart');
      if (restartBtn) {
        restartBtn.onclick = () => ctx.emitAck('game:restart', {});
      }
      return;
    }

    if (pendingFreezeSlot !== null && state.activePlayerId === state.myPlayerId) {
      const targets = (state.pawns || []).filter((p) => !p.isSelf);
      const btns = targets
        .map((t) => {
          const blockedReason =
            t.shieldTurns > 0
              ? `🛡️ Khiên (${t.shieldTurns} lượt)`
              : t.frozenTurns > 0
              ? '❄️ Đang đóng băng'
              : t.freezeImmune
              ? '✨ Miễn nhiễm 1 lượt'
              : '';
          return `
            <button type="button" class="btn bl-target-btn" data-blfreezetarget="${escapeHtml(t.playerId)}" ${blockedReason ? 'disabled' : ''}>
              <span><span class="bl-chip-dot" style="display:inline-block;background:${escapeHtml(t.color.hex)}"></span> ${escapeHtml(t.name)}</span>
              <span class="hint">${blockedReason || `Cách ${t.distanceLeft ?? '?'} bước → Chọn`}</span>
            </button>
          `;
        })
        .join('');

      sheet.innerHTML = `
        <div class="bl-overlay-card">
          <h3>❄️ Chọn đối thủ để Đóng băng</h3>
          <div class="bl-target-list">${btns}</div>
          <button type="button" id="btn-bl-cancel-freeze" class="btn btn-ghost btn-block">Hủy</button>
        </div>
      `;
      sheet.classList.remove('hidden');

      sheet.onclick = async (e) => {
        const targetBtn = e.target.closest('button[data-blfreezetarget]');
        if (targetBtn && !targetBtn.disabled) {
          const res = await ctx.emitGameEvent('bl:usePowerup', {
            slotIndex: pendingFreezeSlot,
            targetPlayerId: targetBtn.dataset.blfreezetarget,
          });
          if (res && res.ok) {
            pendingFreezeSlot = null;
            sheet.classList.add('hidden');
          }
          return;
        }
        if (e.target.closest('#btn-bl-cancel-freeze')) {
          pendingFreezeSlot = null;
          sheet.classList.add('hidden');
          renderControls(ctx.getState());
        }
      };
      return;
    }

    sheet.classList.add('hidden');
  }

  function renderChat(state) {
    const msgs = state.chat || [];
    if (dom['bl-chat-badge']) {
      const unread = chatOpen ? 0 : Math.max(0, msgs.length - lastSeenChatCount);
      dom['bl-chat-badge'].textContent = String(unread);
      dom['bl-chat-badge'].classList.toggle('hidden', unread === 0);
    }
    if (!dom['bl-chat-messages']) return;
    dom['bl-chat-messages'].innerHTML = msgs
      .map(
        (m) => `
          <div class="chat-msg">
            <strong style="color:${escapeHtml(m.colorHex || '#facc15')}">${escapeHtml(m.name)}:</strong>
            <span>${escapeHtml(m.text)}</span>
          </div>
        `,
      )
      .join('');
    dom['bl-chat-messages'].scrollTop = dom['bl-chat-messages'].scrollHeight;
  }

  function renderLogs(state) {
    const logs = state.logs || [];
    if (dom['bl-log-badge']) {
      const unread = logsOpen ? 0 : Math.max(0, logs.length - lastSeenLogCount);
      dom['bl-log-badge'].textContent = String(unread);
      dom['bl-log-badge'].classList.toggle('hidden', unread === 0);
    }
    if (!dom['bl-log-list']) return;
    dom['bl-log-list'].innerHTML = logs
      .map((l) => `<li class="log-item">${escapeHtml(l.text)}</li>`)
      .join('');
  }

  function onStateChange(nextState, prevPhase) {
    if (nextState.phase === 'LOBBY') {
      resetTurnLocalMode();
      chatOpen = false;
      logsOpen = false;
      lastSeenChatCount = 0;
      lastSeenLogCount = 0;
      if (fx) fx.resetSeq();
      return;
    }
    if (prevPhase === 'LOBBY' && nextState.phase === 'BL_PLAYING') {
      resetTurnLocalMode();
      if (fx) fx.resetSeq();
    }
    if (nextState.activePlayerId !== nextState.myPlayerId) {
      resetTurnLocalMode();
    }
    if (fx && Array.isArray(nextState.fxEvents)) {
      fx.processEvents(nextState.fxEvents);
    }
  }

  function renderGame(state) {
    if (dom['bl-room-code']) dom['bl-room-code'].textContent = state.code || '-----';
    const activePawn = (state.pawns || []).find((p) => p.playerId === state.activePlayerId);
    const isMyTurn = state.phase === 'BL_PLAYING' && state.activePlayerId === state.myPlayerId;

    if (dom['bl-turn-pill']) {
      dom['bl-turn-pill'].className = `bl-turn-pill${isMyTurn ? ' is-mine' : ''}`;
      dom['bl-turn-pill'].textContent =
        state.phase === 'GAME_OVER'
          ? '🏁 Kết thúc'
          : isMyTurn
          ? '⚡ Lượt bạn'
          : `🎯 ${activePawn ? activePawn.name : '...'}`;
    }

    renderPlayerStrip(state);
    renderBoardSvg(state);
    renderControls(state);
    renderOverlaySheet(state);
    renderChat(state);
    renderLogs(state);
    syncFxButton();
  }

  function updateTimers(state, serverOffsetMs, timerTotalMs) {
    if (!state.timerEndsAt || state.phase !== 'BL_PLAYING') {
      if (dom['bl-timer-text']) dom['bl-timer-text'].textContent = '--';
      if (dom['bl-timer-bar']) dom['bl-timer-bar'].style.width = '0%';
      return;
    }
    const now = Date.now() + serverOffsetMs;
    const remMs = Math.max(0, state.timerEndsAt - now);
    const sec = (remMs / 1000).toFixed(1);
    const urgent = remMs <= 8000;
    const pct = Math.max(0, Math.min(100, (remMs / Math.max(1000, timerTotalMs)) * 100));

    if (dom['bl-timer-text']) {
      dom['bl-timer-text'].textContent = `${sec}s`;
      dom['bl-timer-text'].className = `bl-timer-pill${urgent ? ' urgent' : ''}`;
    }
    if (dom['bl-timer-bar']) {
      dom['bl-timer-bar'].style.width = `${pct}%`;
      dom['bl-timer-bar'].className = `bl-timer-bar${urgent ? ' urgent' : ''}`;
    }
  }

  window.GameRegistry.register({
    id: 'blocade',
    name: 'Chặn Đường',
    icon: '🧱',
    minPlayers: 2,
    maxPlayers: 8,
    viewId: 'view-blocade',
    lobbyContainerId: 'lobby-config-blocade',
    rulesContentId: 'rules-content-blocade',
    phaseDurationsMs: {
      BL_PLAYING: 45000,
    },
    init(pluginCtx) {
      ctx = pluginCtx;
      cacheDom();
      if (window.BlocadeFX && typeof window.BlocadeFX.createBlocadeFX === 'function') {
        fx = window.BlocadeFX.createBlocadeFX({
          layerEl: dom['bl-fx-layer'],
          svgEl: dom['bl-board-svg'],
          getCellCenter: cellCenter,
        });
      }
      bindEvents();
      syncFxButton();
      updateLobbyPreviewUI(4);
    },
    renderLobby,
    getStartStatus,
    onStateChange,
    renderGame,
    updateTimers,
    getNoteRoles: () => [],
    _testHelpers: {
      buildMinimapMarkup,
      validateWallClient,
      LOBBY_MAP_PRESETS,
    },
  });
})();
