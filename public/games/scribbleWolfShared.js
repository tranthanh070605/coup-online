(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ScribbleWolfShared = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SW_PHASES = Object.freeze({
    LOBBY: 'LOBBY',
    DRAW: 'DRAW',
    ROLE_REVEAL: 'ROLE_REVEAL',
    PLAYING: 'PLAYING',
    MEETING_DISCUSS: 'MEETING_DISCUSS',
    MEETING_VOTE: 'MEETING_VOTE',
    MEETING_RESULT: 'MEETING_RESULT',
    GAME_OVER: 'GAME_OVER',
  });

  const SW_LIMITS = Object.freeze({
    MIN_PLAYERS: 1,
    MULTI_MIN_PLAYERS: 4,
    MAX_PLAYERS: 10,
    PRACTICE_BOT_COUNT: 5,
    IMAGE_MAX_BYTES: 48 * 1024,
    IMAGE_MIN_BYTES: 68,
    CHAT_IMAGE_MAX_BYTES: 16 * 1024,
    CANVAS_SIZE: 256,
    CANVAS_FALLBACK_SIZE: 128,
    CHAT_CANVAS_W: 256,
    CHAT_CANVAS_H: 96,
    CHAT_FALLBACK_W: 128,
    CHAT_FALLBACK_H: 48,
    MAX_ROOM_IMAGES: 150,
    MAX_FETCH_REFS: 6,
    CHAT_MAX: 60,
    MAX_MEETING_MESSAGES: 30,
    MAX_TRACE_POINTS: 300,
    TRACE_MIN_COVERAGE: 0.7,
    TRACE_TOLERANCE: 0.045,
    TRACE_MIN_DURATION_MS: 2500,
    MIN_DRAW_ALPHA_PIXELS: 50,
    SKIN_DRAW_SEC: 45,
    SKIN_COOLDOWN_SEC: 30,
    MORPH_MS: 1500,
    DEATH_DRAW_MS: 15000,
    BOT_DECAL_DELAY_MS: 1500,
    MEETING_DECAL_GRACE_MS: 3000,
    KILL_RANGE: 1.8,
    REPORT_RANGE: 2.0,
    STATION_RANGE: 1.6,
    HOLD_RANGE: 1.4,
    HOLD_DURATION_MS: 3000,
    BOMB_DURATION_SEC: 40,
    BOMB_COOLDOWN_INIT_SEC: 20,
    BOMB_COOLDOWN_AFTER_MEETING_SEC: 20,
    BOMB_COOLDOWN_SEC: 45,
    LIGHTS_OUT_SEC: 25,
    LIGHTS_VISION_GOOD: 3.4,
    SWITCH_HOLD_MS: 1500,
    ITEM_RESPAWN_MS: 20000,
    MAX_MAP_ITEMS: 3,
    ITEM_PICKUP_RANGE: 1.6,
    ERASE_RANGE: 2.6,
    MAX_SUMMONS: 4,
    SUMMON_DURATION_MS: 30000,
    SUMMON_MAX_BYTES: 24 * 1024,
    MAGNIFIER_MS: 12000,
    MAGNIFIER_BONUS: 1.45,
    SPEED_INK_MS: 5500,
    SPEED_INK_MULT: 1.35,
    BUBBLE_MS: 5500,
    BUBBLE_COOLDOWN_MS: 2500,
    SPIN_MIN_TURNS: 3,
    SPIN_MIN_DURATION_MS: 1600,
    EMOTE_COOLDOWN_MS: 2000,
    VISION_RADIUS_GOOD: 7.0,
    VISION_RADIUS_WOLF: 8.4,
    PLAYER_SPEED: 3.2,
    PLAYER_RADIUS: 0.35,
    JUMP_VY: 5.6,
    GRAVITY: 16.0,
    JUMP_COOLDOWN_MS: 200,
    LOW_OBSTACLE_MAX_H: 0.6,
    LOS_MIN_H: 1.0,
    INPUT_STALE_MS: 500,
    DISCONNECT_FADE_MS: 10000,
    DISCONNECT_LEFT_MS: 60000,
    TICK_HZ: 15,
    ROLE_REVEAL_MS: 4000,
    MEETING_RESULT_MS: 5000,
  });

  const PALETTE_20 = Object.freeze([
    '#1b1b1f', '#ffffff', '#6b7280', '#9ca3af',
    '#dc2626', '#ef4444', '#f97316', '#f59e0b',
    '#facc15', '#84cc16', '#22c55e', '#14b8a6',
    '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6',
    '#ec4899', '#f43f5e', '#92400e', '#fde68a',
  ]);

  const DECAL_PALETTE = Object.freeze(['#7a0010', '#b3001b', '#e0102f']);

  const CHAT_PALETTE = Object.freeze(['#1b1b1f', '#c81e1e', '#1d4ed8']);

  const BRUSH_SIZES = Object.freeze([3, 6, 12, 24]);

  const CHAT_BRUSH_SIZES = Object.freeze([3, 6]);

  const QUICK_CHATS = Object.freeze([
    'DAD SUS',
    'Not me',
    'YOU LIAR',
    'Tôi thấy…',
    'Skip đi',
  ]);

  const EMOTES = Object.freeze([
    { id: 'wave', label: '👋' },
    { id: 'sus', label: '🧐' },
    { id: 'panic', label: '😱' },
    { id: 'love', label: '❤️' },
    { id: 'point', label: '👉' },
    { id: 'laugh', label: '😂' },
  ]);

  const BOT_NAMES = Object.freeze([
    'Bút Chì',
    'Cục Tẩy',
    'Sổ Tay',
    'Ghim Kẹp',
    'Băng Keo',
  ]);

  const BOT_CHAT_LINES = Object.freeze([
    'Tôi vừa ở gần hộp diêm!',
    'Ai đi ngang đĩa than vậy?',
    'Tôi thấy có người lấp ló sau lược',
    'Không phải tôi đâu nhé!',
    'Tôi đang làm nhiệm vụ cúc áo',
    'Hình vẽ này trông khả nghi lắm',
    'Mọi người xem kỹ vết mực đỏ đi',
    'Khoan đã, để tôi nghĩ lại',
    'Skip lượt này cũng được',
    'Ai đứng gần cái đĩa hồi nãy?',
  ]);

  const SW_ITEMS = Object.freeze({
    summon: Object.freeze({ id: 'summon', icon: '✏️', name: 'Triệu hồi vẽ', short: 'Vẽ', color: '#f59e0b' }),
    eraser: Object.freeze({ id: 'eraser', icon: '🧽', name: 'Cục tẩy', short: 'Tẩy', color: '#ec4899' }),
    magnifier: Object.freeze({ id: 'magnifier', icon: '🔍', name: 'Kính lúp', short: 'Lúp', color: '#06b6d4' }),
    speed: Object.freeze({ id: 'speed', icon: '⚡', name: 'Mực tăng tốc', short: 'Tốc', color: '#22c55e' }),
  });

  const DEFAULT_CONFIG = Object.freeze({
    drawSeconds: 90,
    wolfCount: 'auto',
    killCooldownSec: 25,
    discussSec: 60,
    voteSec: 30,
    confirmEjects: false,
    tasksPerPlayer: 4,
    bombEnabled: true,
    itemsEnabled: true,
    showNames: false,
    chatMode: 'handwriting',
    practiceRole: 'wolf',
  });

  function wolfCountFor(playerCount) {
    const n = Number(playerCount) || 0;
    if (n >= 7) return 2;
    return 1;
  }

  function resolveWolfCount(playerCount, configWolfCount) {
    const n = Number(playerCount) || 0;
    if (configWolfCount === 'auto' || configWolfCount === undefined || configWolfCount === null) {
      return wolfCountFor(n);
    }
    const parsed = Math.floor(Number(configWolfCount));
    if (!Number.isFinite(parsed) || parsed < 1) return wolfCountFor(n);
    const maxAllowed = Math.max(1, Math.min(3, Math.floor((n - 1) / 2)));
    return Math.min(parsed, maxAllowed);
  }

  // Normalized [0..1] trace templates used for both UI guides and server validation
  const TRACE_TEMPLATES = Object.freeze([
    {
      id: 'star',
      name: 'Vẽ ngôi sao',
      points: [
        [0.5, 0.12], [0.56, 0.28], [0.62, 0.4], [0.76, 0.4], [0.88, 0.41],
        [0.77, 0.5], [0.67, 0.57], [0.71, 0.72], [0.75, 0.85], [0.62, 0.76],
        [0.5, 0.68], [0.38, 0.76], [0.25, 0.85], [0.29, 0.72], [0.33, 0.57],
        [0.23, 0.5], [0.12, 0.41], [0.24, 0.4], [0.38, 0.4], [0.44, 0.28],
      ],
    },
    {
      id: 'spiral',
      name: 'Nối dây xoắn',
      points: (function () {
        const pts = [];
        for (let i = 0; i < 20; i += 1) {
          const t = i / 19;
          const angle = t * Math.PI * 3.5;
          const r = 0.08 + t * 0.34;
          pts.push([
            Number((0.5 + Math.cos(angle) * r).toFixed(3)),
            Number((0.5 + Math.sin(angle) * r).toFixed(3)),
          ]);
        }
        return pts;
      })(),
    },
    {
      id: 'wave',
      name: 'Tô sóng mực',
      points: (function () {
        const pts = [];
        for (let i = 0; i < 20; i += 1) {
          const t = i / 19;
          const x = 0.1 + t * 0.8;
          const y = 0.5 + Math.sin(t * Math.PI * 3) * 0.28;
          pts.push([Number(x.toFixed(3)), Number(y.toFixed(3))]);
        }
        return pts;
      })(),
    },
    {
      id: 'crown',
      name: 'Vẽ vương miện',
      points: [
        [0.14, 0.72], [0.16, 0.54], [0.18, 0.34], [0.28, 0.48], [0.36, 0.58],
        [0.43, 0.38], [0.5, 0.2], [0.57, 0.38], [0.64, 0.58], [0.72, 0.48],
        [0.82, 0.34], [0.84, 0.54], [0.86, 0.72], [0.72, 0.74], [0.58, 0.74],
        [0.44, 0.74], [0.3, 0.74], [0.18, 0.74],
      ],
    },
    {
      id: 'paw',
      name: 'Vẽ dấu chân sói',
      points: [
        [0.5, 0.78], [0.38, 0.74], [0.34, 0.62], [0.42, 0.52], [0.5, 0.5],
        [0.58, 0.52], [0.66, 0.62], [0.62, 0.74],
        [0.24, 0.44], [0.22, 0.36], [0.28, 0.32],
        [0.4, 0.34], [0.4, 0.24], [0.46, 0.22],
        [0.56, 0.22], [0.62, 0.26],
        [0.72, 0.34], [0.78, 0.4], [0.76, 0.46],
      ],
    },
    {
      id: 'key',
      name: 'Vẽ chìa khóa',
      points: [
        [0.22, 0.5], [0.24, 0.38], [0.32, 0.34], [0.4, 0.38], [0.42, 0.5],
        [0.38, 0.62], [0.3, 0.66], [0.24, 0.6],
        [0.44, 0.5], [0.54, 0.5], [0.64, 0.5], [0.74, 0.5], [0.84, 0.5],
        [0.84, 0.6], [0.84, 0.68], [0.74, 0.5], [0.74, 0.64], [0.68, 0.64],
      ],
    },
  ]);

  function scoreTraceCoverage(templatePoints, submittedPoints, tolerance) {
    const tol = typeof tolerance === 'number' ? tolerance : SW_LIMITS.TRACE_TOLERANCE;
    if (!Array.isArray(templatePoints) || templatePoints.length === 0) return 0;
    if (!Array.isArray(submittedPoints) || submittedPoints.length === 0) return 0;
    const tolSq = tol * tol;
    let covered = 0;
    for (let i = 0; i < templatePoints.length; i += 1) {
      const tx = Number(templatePoints[i][0]);
      const ty = Number(templatePoints[i][1]);
      let hit = false;
      for (let j = 0; j < submittedPoints.length; j += 1) {
        const p = submittedPoints[j];
        if (!Array.isArray(p) || p.length < 2) continue;
        const sx = Number(p[0]);
        const sy = Number(p[1]);
        if (!Number.isFinite(sx) || !Number.isFinite(sy)) continue;
        const dx = sx - tx;
        const dy = sy - ty;
        if (dx * dx + dy * dy <= tolSq) {
          hit = true;
          break;
        }
      }
      if (hit) covered += 1;
    }
    return covered / templatePoints.length;
  }

  // Desk miniature map v2: 48m x 32m centered at (0,0) -> x in [-24,24], z in [-16,16]
  const SW_MAP_DESK = Object.freeze({
    id: 'desk',
    name: 'Bàn học',
    width: 48,
    depth: 32,
    halfW: 24,
    halfD: 16,
    plateZone: Object.freeze({ x: 0, z: 0, r: 3.1 }),
    spawnRing: Object.freeze({ x: 0, z: 0, r: 2.35 }),
    lampSwitch: Object.freeze({ id: 'lamp_switch', label: 'Công tắc Đèn Bàn', x: 17.4, z: 11.6 }),
    zones: Object.freeze([
      Object.freeze({ id: 'z_plate', name: 'Đĩa Sứ', x: 0, z: 0, w: 10, d: 8, color: 'rgba(254, 249, 195, 0.55)' }),
      Object.freeze({ id: 'z_nw', name: 'Góc Sổ Tay', x: -16.5, z: -8.5, w: 13, d: 13, color: 'rgba(219, 234, 254, 0.4)' }),
      Object.freeze({ id: 'z_ne', name: 'Kệ Đĩa Than', x: 15.5, z: -8.5, w: 15, d: 13, color: 'rgba(243, 232, 255, 0.4)' }),
      Object.freeze({ id: 'z_w', name: 'Văn Phòng Phẩm', x: -16.5, z: 7.5, w: 13, d: 15, color: 'rgba(220, 252, 231, 0.38)' }),
      Object.freeze({ id: 'z_se', name: 'Pháo Đài Hộp Diêm', x: 15.5, z: 7.5, w: 15, d: 15, color: 'rgba(254, 226, 226, 0.38)' }),
      Object.freeze({ id: 'z_s', name: 'Hộp Sữa & Lược', x: -0.5, z: 11.0, w: 14, d: 8.5, color: 'rgba(254, 243, 199, 0.38)' }),
    ]),
    blockers: Object.freeze([
      // 13 High blockers (h >= 1.0: block both movement & LOS)
      Object.freeze({ id: 'comb', kind: 'comb', type: 'box', x: -7.0, z: -10.5, w: 7.6, d: 1.4, h: 2.4, rot: 0 }),
      Object.freeze({ id: 'pencup', kind: 'pencup', type: 'circle', x: 2.2, z: -10.8, r: 1.85, h: 3.8 }),
      Object.freeze({ id: 'notebooks_nw', kind: 'notebooks', type: 'box', x: -16.8, z: -8.2, w: 6.0, d: 4.2, h: 2.8, rot: 0 }),
      Object.freeze({ id: 'book_divider_w', kind: 'bookwall', type: 'box', x: -11.2, z: -2.2, w: 1.8, d: 5.8, h: 2.5, rot: 0 }),
      Object.freeze({ id: 'tape_roll', kind: 'tape', type: 'circle', x: -18.5, z: 1.6, r: 1.65, h: 1.9 }),
      Object.freeze({ id: 'notebooks_sw', kind: 'notebooks', type: 'box', x: -13.5, z: 9.2, w: 5.8, d: 3.8, h: 2.6, rot: 0 }),
      Object.freeze({ id: 'milk_box', kind: 'milkbox', type: 'box', x: -0.8, z: 10.6, w: 4.8, d: 2.3, h: 3.0, rot: 0 }),
      Object.freeze({ id: 'vinyl_turntable', kind: 'turntable', type: 'box', x: 15.8, z: -8.6, w: 5.8, d: 5.4, h: 2.1, rot: 0 }),
      Object.freeze({ id: 'vinyl', kind: 'vinyl', type: 'box', x: 9.8, z: -3.2, w: 1.5, d: 6.0, h: 4.2, rot: 0 }),
      Object.freeze({ id: 'matchbox', kind: 'matchbox', type: 'box', x: 14.8, z: 6.8, w: 5.6, d: 3.2, h: 2.3, rot: 0 }),
      Object.freeze({ id: 'stapler', kind: 'stapler', type: 'box', x: 19.2, z: 0.4, w: 2.2, d: 4.8, h: 1.7, rot: 0 }),
      Object.freeze({ id: 'desk_lamp', kind: 'desklamp', type: 'circle', x: 20.2, z: 11.6, r: 1.7, h: 5.5 }),
      Object.freeze({ id: 'ink_bottle', kind: 'inkbottle', type: 'circle', x: -19.6, z: 11.4, r: 1.45, h: 2.6 }),
      // 6 Low obstacles / jump bridges (h < 0.6: block walking, CAN jump onto & over, do NOT block LOS)
      Object.freeze({ id: 'eraser', kind: 'eraser', type: 'box', x: -6.2, z: 0.6, w: 1.8, d: 3.0, h: 0.42, rot: 0 }),
      Object.freeze({ id: 'ruler_bridge_w', kind: 'ruler', type: 'box', x: -6.4, z: 5.4, w: 5.2, d: 1.0, h: 0.32, rot: 0 }),
      Object.freeze({ id: 'pencil_h', kind: 'pencil', type: 'box', x: 5.8, z: 2.6, w: 4.6, d: 0.65, h: 0.34, rot: 0 }),
      Object.freeze({ id: 'ruler_flat', kind: 'ruler', type: 'box', x: 4.8, z: -5.4, w: 4.8, d: 1.0, h: 0.28, rot: 0 }),
      Object.freeze({ id: 'crayon', kind: 'crayon', type: 'box', x: 6.2, z: 8.8, w: 3.6, d: 0.65, h: 0.34, rot: 0 }),
      Object.freeze({ id: 'eraser_nw', kind: 'eraser', type: 'box', x: -14.8, z: -2.4, w: 2.2, d: 1.4, h: 0.40, rot: 0 }),
    ]),
    // 10 Hiding spots occluded from plate center (0,0)
    hidingSpots: Object.freeze([
      Object.freeze({ id: 'behind_comb', x: -7.0, z: -13.0 }),
      Object.freeze({ id: 'behind_pencup', x: 2.6, z: -13.8 }),
      Object.freeze({ id: 'behind_notebooks_nw', x: -21.2, z: -10.5 }),
      Object.freeze({ id: 'behind_book_w', x: -14.5, z: -4.6 }),
      Object.freeze({ id: 'behind_turntable', x: 20.6, z: -11.2 }),
      Object.freeze({ id: 'behind_vinyl', x: 13.2, z: -3.2 }),
      Object.freeze({ id: 'behind_stapler', x: 21.8, z: 0.4 }),
      Object.freeze({ id: 'behind_matchbox', x: 19.6, z: 8.2 }),
      Object.freeze({ id: 'behind_milkbox', x: -0.8, z: 13.6 }),
      Object.freeze({ id: 'behind_notebooks_sw', x: -16.2, z: 12.6 }),
    ]),
    // 12 Task stations covering fetch, hold, trace & spin
    stations: Object.freeze([
      Object.freeze({ id: 'st_button', label: 'Khay cúc áo', x: -20.8, z: -12.2, group: 'fetch_src', carryKind: 'button' }),
      Object.freeze({ id: 'st_matches', label: 'Hộp diêm', x: 14.8, z: 10.2, group: 'fetch_dst' }),
      Object.freeze({ id: 'st_comb', label: 'Sau cái lược', x: -7.0, z: -13.2, group: 'hold' }),
      Object.freeze({ id: 'st_vinyl', label: 'Máy đĩa than', x: 15.8, z: -4.2, group: 'spin', spinLabel: 'Xoay đĩa than' }),
      Object.freeze({ id: 'st_notes', label: 'Góc sổ tay', x: -16.8, z: -12.2, group: 'trace' }),
      Object.freeze({ id: 'st_cup', label: 'Chân cốc bút', x: 2.2, z: -13.8, group: 'trace' }),
      Object.freeze({ id: 'st_box', label: 'Cạnh hộp sữa', x: -0.8, z: 13.4, group: 'fetch_src', carryKind: 'clip' }),
      Object.freeze({ id: 'st_stapler', label: 'Đầu dập ghim', x: 16.4, z: 0.4, group: 'fetch_dst' }),
      Object.freeze({ id: 'st_corner_sw', label: 'Lọ mực xanh', x: -16.6, z: 12.2, group: 'hold' }),
      Object.freeze({ id: 'st_corner_se', label: 'Góc giấy nhớ', x: 9.8, z: 12.4, group: 'trace' }),
      Object.freeze({ id: 'st_sharpener', label: 'Bàn gọt bút chì', x: -19.8, z: 5.4, group: 'spin', spinLabel: 'Gọt bút chì' }),
      Object.freeze({ id: 'st_sketchpad', label: 'Trang giấy phác', x: -8.2, z: -6.8, group: 'hold' }),
    ]),
    // 6 Item spawn spots
    itemSpots: Object.freeze([
      Object.freeze({ id: 'it_nw', x: -12.6, z: -12.6 }),
      Object.freeze({ id: 'it_ne', x: 10.8, z: -12.2 }),
      Object.freeze({ id: 'it_e', x: 14.2, z: 2.2 }),
      Object.freeze({ id: 'it_se', x: 10.6, z: 10.6 }),
      Object.freeze({ id: 'it_sw', x: -9.2, z: 11.4 }),
      Object.freeze({ id: 'it_w', x: -15.2, z: 4.6 }),
    ]),
    bombSites: Object.freeze([
      Object.freeze({ id: 'bomb_north', label: 'khu Bắc (gần Cốc bút)', x: 6.2, z: -11.2 }),
      Object.freeze({ id: 'bomb_south', label: 'khu Nam (gần Hộp sữa)', x: -6.2, z: 11.2 }),
    ]),
  });

  function clamp(v, min, max) {
    if (v < min) return min;
    if (v > max) return max;
    return v;
  }

  function dist2D(ax, az, bx, bz) {
    const dx = bx - ax;
    const dz = bz - az;
    return Math.sqrt(dx * dx + dz * dz);
  }

  function getMap(map) {
    return map && Array.isArray(map.blockers) ? map : SW_MAP_DESK;
  }

  function pushOutOfBox(x, z, r, b) {
    const hw = b.w * 0.5;
    const hd = b.d * 0.5;
    const minX = b.x - hw;
    const maxX = b.x + hw;
    const minZ = b.z - hd;
    const maxZ = b.z + hd;
    const closestX = clamp(x, minX, maxX);
    const closestZ = clamp(z, minZ, maxZ);
    const dx = x - closestX;
    const dz = z - closestZ;
    const dSq = dx * dx + dz * dz;
    if (dSq >= r * r) return { x, z, hit: false };
    if (dSq > 1e-8) {
      const d = Math.sqrt(dSq);
      const push = r - d;
      return { x: x + (dx / d) * push, z: z + (dz / d) * push, hit: true };
    }
    // Center is inside box: push out via nearest face
    const left = x - minX;
    const right = maxX - x;
    const top = z - minZ;
    const bottom = maxZ - z;
    const m = Math.min(left, right, top, bottom);
    if (m === left) return { x: minX - r, z, hit: true };
    if (m === right) return { x: maxX + r, z, hit: true };
    if (m === top) return { x, z: minZ - r, hit: true };
    return { x, z: maxZ + r, hit: true };
  }

  function pushOutOfCircle(x, z, r, b) {
    const dx = x - b.x;
    const dz = z - b.z;
    const minDist = r + b.r;
    const dSq = dx * dx + dz * dz;
    if (dSq >= minDist * minDist) return { x, z, hit: false };
    if (dSq > 1e-8) {
      const d = Math.sqrt(dSq);
      const push = minDist - d;
      return { x: x + (dx / d) * push, z: z + (dz / d) * push, hit: true };
    }
    return { x: b.x + minDist, z: b.z, hit: true };
  }

  function getSupportHeight(x, z, currentY, r, mapArg, ignoreBlockers) {
    if (ignoreBlockers) return 0;
    const map = getMap(mapArg);
    const footR = r * 0.65;
    let supportY = 0;
    for (let i = 0; i < map.blockers.length; i += 1) {
      const b = map.blockers[i];
      if (b.h >= SW_LIMITS.LOW_OBSTACLE_MAX_H) continue;
      if (currentY < b.h - 0.12) continue;
      let onTop = false;
      if (b.type === 'circle') {
        const dx = x - b.x;
        const dz = z - b.z;
        const dMax = b.r + footR;
        onTop = dx * dx + dz * dz <= dMax * dMax;
      } else {
        const hw = b.w * 0.5;
        const hd = b.d * 0.5;
        const cx = clamp(x, b.x - hw, b.x + hw);
        const cz = clamp(z, b.z - hd, b.z + hd);
        const dx = x - cx;
        const dz = z - cz;
        onTop = dx * dx + dz * dz <= footR * footR;
      }
      if (onTop && b.h > supportY) {
        supportY = b.h;
      }
    }
    return supportY;
  }

  function resolveCollisions(x, z, y, r, map, ignoreBlockers) {
    let nx = clamp(x, -map.halfW + r, map.halfW - r);
    let nz = clamp(z, -map.halfD + r, map.halfD - r);
    if (ignoreBlockers) return { x: nx, z: nz };

    for (let pass = 0; pass < 3; pass += 1) {
      let anyHit = false;
      for (let i = 0; i < map.blockers.length; i += 1) {
        const b = map.blockers[i];
        // Allow jumping onto and walking over low obstacles when feet clear top edge
        if (b.h < SW_LIMITS.LOW_OBSTACLE_MAX_H && y >= b.h - 0.08) {
          continue;
        }
        const res = b.type === 'circle'
          ? pushOutOfCircle(nx, nz, r, b)
          : pushOutOfBox(nx, nz, r, b);
        if (res.hit) {
          nx = res.x;
          nz = res.z;
          anyHit = true;
        }
      }
      nx = clamp(nx, -map.halfW + r, map.halfW - r);
      nz = clamp(nz, -map.halfD + r, map.halfD - r);
      if (!anyHit) break;
    }
    return { x: nx, z: nz };
  }

  function isPointInsideAnyBlocker(x, z, r, map, minHeight) {
    const m = getMap(map);
    const minH = typeof minHeight === 'number' ? minHeight : 0;
    for (let i = 0; i < m.blockers.length; i += 1) {
      const b = m.blockers[i];
      if (b.h < minH) continue;
      if (b.type === 'circle') {
        const dx = x - b.x;
        const dz = z - b.z;
        const minD = b.r + r;
        if (dx * dx + dz * dz < minD * minD - 1e-4) return true;
      } else {
        const hw = b.w * 0.5;
        const hd = b.d * 0.5;
        const cx = clamp(x, b.x - hw, b.x + hw);
        const cz = clamp(z, b.z - hd, b.z + hd);
        const dx = x - cx;
        const dz = z - cz;
        if (dx * dx + dz * dz < r * r - 1e-4) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Shared deterministic movement & light jump resolver (client prediction + server auth).
   * pos: { x, y?, vy?, z, face?, jumpCooldownUntil? }
   * input: { mx, mz, jump? }
   */
  function resolveMove(pos, inputOrMx, mzArg, dtArg, mapArg, optsArg) {
    // Support both resolveMove(pos, {mx,mz,jump}, dt, map, opts) and resolveMove(pos, mx, mz, dt, map, opts)
    let mx;
    let mz;
    let jump = false;
    let dt;
    let map;
    let opts;
    if (typeof inputOrMx === 'object' && inputOrMx !== null) {
      mx = Number(inputOrMx.mx) || 0;
      mz = Number(inputOrMx.mz) || 0;
      jump = Boolean(inputOrMx.jump);
      dt = Number(mzArg) || 0;
      map = getMap(dtArg);
      opts = mapArg || {};
    } else {
      mx = Number(inputOrMx) || 0;
      mz = Number(mzArg) || 0;
      dt = Number(dtArg) || 0;
      map = getMap(mapArg);
      opts = optsArg || {};
      jump = Boolean(opts.jump);
    }

    const safeDt = clamp(dt, 0, 0.15);
    const speed = typeof opts.speed === 'number' ? opts.speed : SW_LIMITS.PLAYER_SPEED;
    const radius = typeof opts.radius === 'number' ? opts.radius : SW_LIMITS.PLAYER_RADIUS;
    const ghost = Boolean(opts.ghost);
    const locked = Boolean(opts.locked);
    const now = typeof opts.now === 'number' ? opts.now : 0;

    let x = Number(pos.x) || 0;
    let z = Number(pos.z) || 0;
    let y = Number(pos.y) || 0;
    let vy = Number(pos.vy) || 0;
    let face = pos.face === -1 ? -1 : 1;
    let jumpCooldownUntil = Number(pos.jumpCooldownUntil) || 0;

    // Normalize & clamp movement vector so diagonal or spoofed input never exceeds speed
    mx = clamp(mx, -1, 1);
    mz = clamp(mz, -1, 1);
    const len = Math.sqrt(mx * mx + mz * mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }

    if (locked) {
      mx = 0;
      mz = 0;
      jump = false;
    }

    if (Math.abs(mx) > 0.05) {
      face = mx < 0 ? -1 : 1;
    }

    // Light jump physics with landing/standing support on low desk props
    let groundY = 0;
    if (!ghost) {
      const prevGroundY = getSupportHeight(x, z, y, radius, map, false);
      const grounded = y <= prevGroundY + 0.01 && vy <= 0;
      if (jump && grounded && !locked && now >= jumpCooldownUntil) {
        vy = SW_LIMITS.JUMP_VY;
      }

      // Integrate vertical motion first and clamp onto previous support surface
      // so fast downward velocity never tunnels below top face and triggers side ejection
      const prevY = y;
      if (vy > 0 || y > prevGroundY + 0.001) {
        vy -= SW_LIMITS.GRAVITY * safeDt;
        y += vy * safeDt;
        if (prevY >= prevGroundY - 0.05 && y < prevGroundY) {
          y = prevGroundY;
        }
      }

      // Move horizontally & resolve collisions using safe clamped height y
      const nxRaw = x + mx * speed * safeDt;
      const nzRaw = z + mz * speed * safeDt;
      const resolved = resolveCollisions(nxRaw, nzRaw, y, radius, map, false);
      x = resolved.x;
      z = resolved.z;

      groundY = getSupportHeight(x, z, Math.max(y, prevY), radius, map, false);
      if (y <= groundY) {
        const wasAirborne = vy < -0.2;
        y = groundY;
        vy = 0;
        if (wasAirborne) {
          jumpCooldownUntil = now + SW_LIMITS.JUMP_COOLDOWN_MS;
        }
      } else if (vy === 0 && y > groundY + 0.001) {
        // Walked off edge of a low prop: begin falling smoothly
        vy = -0.1;
      }
    } else {
      y = 0.6;
      vy = 0;
      const nxRaw = x + mx * speed * safeDt;
      const nzRaw = z + mz * speed * safeDt;
      const resolved = resolveCollisions(nxRaw, nzRaw, y, radius, map, true);
      x = resolved.x;
      z = resolved.z;
    }

    return {
      x,
      y,
      vy,
      z,
      face,
      groundY: ghost ? 0 : groundY,
      moving: !locked && len > 0.05,
      jumping: !ghost && y - groundY > 0.04,
      jumpCooldownUntil,
    };
  }

  function segmentIntersectsBox(ax, az, bx, bz, box) {
    const hw = box.w * 0.5;
    const hd = box.d * 0.5;
    const minX = box.x - hw;
    const maxX = box.x + hw;
    const minZ = box.z - hd;
    const maxZ = box.z + hd;
    const dx = bx - ax;
    const dz = bz - az;
    let tMin = 0;
    let tMax = 1;

    if (Math.abs(dx) < 1e-8) {
      if (ax < minX || ax > maxX) return false;
    } else {
      const inv = 1 / dx;
      let t1 = (minX - ax) * inv;
      let t2 = (maxX - ax) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return false;
    }

    if (Math.abs(dz) < 1e-8) {
      if (az < minZ || az > maxZ) return false;
    } else {
      const inv = 1 / dz;
      let t1 = (minZ - az) * inv;
      let t2 = (maxZ - az) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return false;
    }

    return tMax >= tMin && tMin <= 1 && tMax >= 0;
  }

  function segmentIntersectsCircle(ax, az, bx, bz, circle) {
    const dx = bx - ax;
    const dz = bz - az;
    const fx = ax - circle.x;
    const fz = az - circle.z;
    const a = dx * dx + dz * dz;
    if (a < 1e-8) {
      return fx * fx + fz * fz < circle.r * circle.r;
    }
    const b = 2 * (fx * dx + fz * dz);
    const c = fx * fx + fz * fz - circle.r * circle.r;
    let disc = b * b - 4 * a * c;
    if (disc < 0) return false;
    disc = Math.sqrt(disc);
    const t1 = (-b - disc) / (2 * a);
    const t2 = (-b + disc) / (2 * a);
    return (t1 >= 0 && t1 <= 1) || (t2 >= 0 && t2 <= 1) || (t1 < 0 && t2 > 1);
  }

  function hasLineOfSight(a, b, mapArg) {
    const map = getMap(mapArg);
    const ax = Number(a.x) || 0;
    const az = Number(a.z) || 0;
    const bx = Number(b.x) || 0;
    const bz = Number(b.z) || 0;
    for (let i = 0; i < map.blockers.length; i += 1) {
      const bl = map.blockers[i];
      if (bl.h < SW_LIMITS.LOS_MIN_H) continue;
      if (bl.type === 'circle') {
        if (segmentIntersectsCircle(ax, az, bx, bz, bl)) return false;
      } else if (segmentIntersectsBox(ax, az, bx, bz, bl)) {
        return false;
      }
    }
    return true;
  }

  /**
   * Raycast 2D from origin along (dx, dz) unit vector up to maxDist.
   * Returns distance to nearest LOS-blocking obstacle (h >= LOS_MIN_H) or maxDist.
   */
  function raycastVision(origin, angle, maxDist, mapArg) {
    const map = getMap(mapArg);
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    let closest = maxDist;

    for (let i = 0; i < map.blockers.length; i += 1) {
      const bl = map.blockers[i];
      if (bl.h < SW_LIMITS.LOS_MIN_H) continue;
      if (bl.type === 'circle') {
        const fx = origin.x - bl.x;
        const fz = origin.z - bl.z;
        const b = 2 * (fx * dx + fz * dz);
        const c = fx * fx + fz * fz - bl.r * bl.r;
        const disc = b * b - 4 * c;
        if (disc >= 0) {
          const t = (-b - Math.sqrt(disc)) * 0.5;
          if (t >= 0 && t < closest) closest = t;
        }
      } else {
        const minX = bl.x - bl.w * 0.5;
        const maxX = bl.x + bl.w * 0.5;
        const minZ = bl.z - bl.d * 0.5;
        const maxZ = bl.z + bl.d * 0.5;
        let tMin = 0;
        let tMax = closest;
        let hit = true;
        if (Math.abs(dx) < 1e-8) {
          if (origin.x < minX || origin.x > maxX) hit = false;
        } else {
          const inv = 1 / dx;
          let t1 = (minX - origin.x) * inv;
          let t2 = (maxX - origin.x) * inv;
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
          tMin = Math.max(tMin, t1);
          tMax = Math.min(tMax, t2);
          if (tMin > tMax) hit = false;
        }
        if (hit) {
          if (Math.abs(dz) < 1e-8) {
            if (origin.z < minZ || origin.z > maxZ) hit = false;
          } else {
            const inv = 1 / dz;
            let t1 = (minZ - origin.z) * inv;
            let t2 = (maxZ - origin.z) * inv;
            if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
            tMin = Math.max(tMin, t1);
            tMax = Math.min(tMax, t2);
            if (tMin > tMax) hit = false;
          }
        }
        if (hit && tMin >= 0 && tMin < closest) {
          closest = tMin;
        }
      }
    }
    return closest;
  }

  function getSpawnPositions(count, mapArg) {
    const map = getMap(mapArg);
    const ring = map.spawnRing || { x: 0, z: 0, r: 2.2 };
    const positions = [];
    for (let i = 0; i < count; i += 1) {
      const angle = (i / Math.max(1, count)) * Math.PI * 2 - Math.PI * 0.5;
      positions.push({
        x: Number((ring.x + Math.cos(angle) * ring.r).toFixed(2)),
        z: Number((ring.z + Math.sin(angle) * ring.r).toFixed(2)),
        face: Math.cos(angle) < 0 ? 1 : -1,
      });
    }
    return positions;
  }

  function isInPlateZone(pos, mapArg) {
    const map = getMap(mapArg);
    const p = map.plateZone || { x: 0, z: 0, r: 2.8 };
    return dist2D(pos.x, pos.z, p.x, p.z) <= p.r;
  }

  const PROP_LABELS = Object.freeze({
    comb: 'Cái lược',
    pencup: 'Cốc bút',
    notebooks_nw: 'Chồng sổ tay',
    book_divider_w: 'Vách sách',
    tape_roll: 'Cuộn băng dính',
    notebooks_sw: 'Sổ tay góc Nam',
    milk_box: 'Hộp sữa',
    vinyl_turntable: 'Máy đĩa than',
    vinyl: 'Đĩa than',
    matchbox: 'Hộp diêm',
    stapler: 'Dập ghim',
    desk_lamp: 'Đèn bàn',
    ink_bottle: 'Lọ mực xanh',
    eraser: 'Cục tẩy',
    ruler_bridge_w: 'Cầu thước kẻ',
    pencil_h: 'Bút chì',
    ruler_flat: 'Thước kẻ',
    crayon: 'Bút sáp',
    eraser_nw: 'Tẩy nhỏ',
  });

  function describeBombZone(x, z, map) {
    let dir = '';
    if (z < -3.5) dir += 'Bắc';
    else if (z > 3.5) dir += 'Nam';
    if (x < -5.5) dir = dir ? `${dir} Tây` : 'Tây';
    else if (x > 5.5) dir = dir ? `${dir} Đông` : 'Đông';
    // Use natural Vietnamese ordering: Tây Bắc, Đông Bắc, Tây Nam, Đông Nam
    if (dir === 'Bắc Tây') dir = 'Tây Bắc';
    else if (dir === 'Bắc Đông') dir = 'Đông Bắc';
    else if (dir === 'Nam Tây') dir = 'Tây Nam';
    else if (dir === 'Nam Đông') dir = 'Đông Nam';
    const zoneText = dir ? `khu ${dir}` : 'Giữa bàn';

    let nearest = null;
    let bestD = Infinity;
    for (let i = 0; i < map.blockers.length; i += 1) {
      const b = map.blockers[i];
      const d = dist2D(x, z, b.x, b.z);
      if (d < bestD) {
        bestD = d;
        nearest = b;
      }
    }
    const propName = nearest ? PROP_LABELS[nearest.id] : '';
    return propName ? `${zoneText} (gần ${propName})` : zoneText;
  }

  function pickRandomBombSpot(mapArg, rng) {
    const map = getMap(mapArg);
    const rand = typeof rng === 'function' ? rng : Math.random;
    const edgeMargin = 1.4;
    const minX = -map.halfW + edgeMargin;
    const maxX = map.halfW - edgeMargin;
    const minZ = -map.halfD + edgeMargin;
    const maxZ = map.halfD - edgeMargin;
    const plate = map.plateZone;
    const clearance = 0.95;

    for (let attempt = 0; attempt < 120; attempt += 1) {
      const x = minX + rand() * (maxX - minX);
      const z = minZ + rand() * (maxZ - minZ);
      if (isPointInsideAnyBlocker(x, z, clearance, map, 0)) continue;
      if (plate && dist2D(x, z, plate.x, plate.z) < plate.r + 0.6) continue;
      const rx = Math.round(x * 100) / 100;
      const rz = Math.round(z * 100) / 100;
      return {
        id: 'bomb_rand',
        label: describeBombZone(rx, rz, map),
        x: rx,
        z: rz,
      };
    }

    if (Array.isArray(map.bombSites) && map.bombSites.length > 0) {
      const fb = map.bombSites[Math.floor(rand() * map.bombSites.length)];
      return {
        id: fb.id,
        label: fb.label,
        x: fb.x,
        z: fb.z,
      };
    }
    return { id: 'bomb_rand', label: 'khu Bắc (gần Cốc bút)', x: 3.4, z: -9.6 };
  }

  return {
    SW_PHASES,
    SW_LIMITS,
    PALETTE_20,
    DECAL_PALETTE,
    CHAT_PALETTE,
    BRUSH_SIZES,
    CHAT_BRUSH_SIZES,
    QUICK_CHATS,
    EMOTES,
    BOT_NAMES,
    BOT_CHAT_LINES,
    SW_ITEMS,
    DEFAULT_CONFIG,
    TRACE_TEMPLATES,
    SW_MAP_DESK,
    wolfCountFor,
    resolveWolfCount,
    scoreTraceCoverage,
    clamp,
    dist2D,
    resolveMove,
    resolveCollisions,
    getSupportHeight,
    isPointInsideAnyBlocker,
    hasLineOfSight,
    raycastVision,
    getSpawnPositions,
    isInPlateZone,
    pickRandomBombSpot,
  };
});
