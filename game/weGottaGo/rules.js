'use strict';

const WGG_PHASES = {
  LOBBY: 'LOBBY',
  SHOP: 'WGG_SHOP',
  PLAYING: 'WGG_PLAYING',
  ESCAPING: 'WGG_ESCAPING',
  LEVEL_CLEAR: 'WGG_LEVEL_CLEAR',
  GAME_OVER: 'WGG_GAME_OVER',
};

const WGG_THEMES = {
  mansion: {
    id: 'mansion',
    name: 'Biệt Thự Ma Ám',
    shortName: 'Biệt Thự',
    icon: '🏰',
    width: 84,
    height: 84,
  },
  crypt: {
    id: 'crypt',
    name: 'Hầm Mộ Phân',
    shortName: 'Hầm Mộ',
    icon: '⚰️',
    width: 84,
    height: 84,
  },
  poothulu: {
    id: 'poothulu',
    name: 'Thánh Địa Poothulu',
    shortName: 'Poothulu',
    icon: '🐙',
    width: 84,
    height: 84,
  },
};

const WGG_MAPS = WGG_THEMES;
const WGG_JOURNEY = ['mansion', 'crypt', 'poothulu'];

const WGG_DIFFICULTIES = {
  easy: {
    id: 'easy',
    name: 'Dễ',
    keysRequired: 2,
    singleToilets: 3,
    passiveMassPerSec: 0.35,
    passiveGasPerSec: 0.2,
    scareMult: 0.8,
    fartWindowMs: 380,
    monsterSpeedMult: 0.9,
    turdCap: 4,
    turdSpawnEveryMs: 50000,
    startCoins: 10,
  },
  normal: {
    id: 'normal',
    name: 'Thường',
    keysRequired: 3,
    singleToilets: 2,
    passiveMassPerSec: 0.45,
    passiveGasPerSec: 0.25,
    scareMult: 1.0,
    fartWindowMs: 280,
    monsterSpeedMult: 1.0,
    turdCap: 6,
    turdSpawnEveryMs: 40000,
    startCoins: 6,
  },
  hard: {
    id: 'hard',
    name: 'Khó',
    keysRequired: 4,
    singleToilets: 2,
    passiveMassPerSec: 0.6,
    passiveGasPerSec: 0.32,
    scareMult: 1.25,
    fartWindowMs: 200,
    monsterSpeedMult: 1.12,
    turdCap: 9,
    turdSpawnEveryMs: 30000,
    startCoins: 4,
  },
};

const WGG_MONSTER_ROSTER = {
  mansion: {
    easy: { tp_mummy: 1 },
    normal: { tp_mummy: 2 },
    hard: { tp_mummy: 2, turdSpawner: true },
  },
  crypt: {
    easy: { tp_mummy: 1, turdSpawner: true },
    normal: { tp_mummy: 1, tapeworm: 1, turdSpawner: true },
    hard: { tp_mummy: 2, tapeworm: 1, turdSpawner: true },
  },
  poothulu: {
    easy: { tp_mummy: 1, tapeworm: 1, turdSpawner: true },
    normal: { tp_mummy: 2, tapeworm: 1, turdSpawner: true },
    hard: { tp_mummy: 2, tapeworm: 2, turdSpawner: true },
  },
};

const WGG_MONSTER_TYPES = {
  tp_mummy: {
    id: 'tp_mummy',
    name: 'Xác ướp giấy VS',
    hp: 4,
    radius: 0.62,
    patrolSpeed: 3.2,
    chaseSpeed: 4.6,
    sightRange: 13,
    atkRange: 1.9,
    grabMs: 1200,
    hitMass: 14,
    hitGas: 4,
    victimCdMs: 5000,
    coins: 4,
    respawnMs: 45000,
  },
  turd_mob: {
    id: 'turd_mob',
    name: 'Quái phân nhân ngô',
    hp: 1,
    radius: 0.35,
    patrolSpeed: 3.5,
    chaseSpeed: 5.0,
    sightRange: 10,
    atkRange: 1.1,
    hitMass: 5,
    hitGas: 0,
    victimCdMs: 2500,
    coins: 1,
    respawnMs: 0,
  },
  tapeworm: {
    id: 'tapeworm',
    name: 'Sán dây',
    hp: 3,
    radius: 0.5,
    patrolSpeed: 4.0,
    chaseSpeed: 4.0,
    sightRange: 14,
    emergeRange: 2.2,
    atkRange: 2.6,
    windupMs: 600,
    retreatMs: 2000,
    hitMass: 18,
    hitGas: 0,
    victimCdMs: 6000,
    coins: 6,
    respawnMs: 60000,
  },
};

const WGG_ITEMS = {
  key: {
    id: 'key',
    name: 'Chìa khóa NVS',
    short: 'Chìa khóa',
    icon: '🔑',
    type: 'quest',
    throwable: true,
    desc: 'Mở 1 ổ khóa tím trên cửa Nhà Vệ Sinh Công Cộng.',
  },
  flashlight: {
    id: 'flashlight',
    name: 'Đèn pin',
    short: 'Đèn pin',
    icon: '🔦',
    type: 'utility',
    throwable: true,
    desc: 'Bật/tắt chùm sáng soi rõ bản đồ tối, chìa khóa và quái vật.',
  },
  plunger: {
    id: 'plunger',
    name: 'Cây thông bồn cầu',
    short: 'Cây thông',
    icon: '🪠',
    type: 'weapon',
    throwable: true,
    desc: 'Đập quái (1 dmg + choáng 1.2s + đẩy lùi) hoặc đẩy đồng đội.',
  },
  poop_knife: {
    id: 'poop_knife',
    name: 'Dao xắn phân',
    short: 'Dao phân',
    icon: '🔪',
    type: 'weapon',
    throwable: true,
    desc: 'Chém nhanh tầm gần (2 dmg) cực hiệu quả lên quái vật.',
  },
  toilet_paper: {
    id: 'toilet_paper',
    name: 'Cuộn giấy vệ sinh',
    short: 'Giấy VS',
    icon: '🧻',
    type: 'weapon',
    throwable: true,
    desc: 'Ném vào quái (1 dmg, ×3 sát thương lên Xác ướp giấy VS).',
  },
  jar: {
    id: 'jar',
    name: 'Lọ rỗng',
    short: 'Lọ rỗng',
    icon: '🫙',
    type: 'utility',
    throwable: true,
    desc: 'Nhấn Q khi gas ≥ 20 để xì hơi đóng lọ thành Lọ rắm.',
  },
  jar_full: {
    id: 'jar_full',
    name: 'Lọ rắm',
    short: 'Lọ rắm',
    icon: '🟢',
    type: 'weapon',
    throwable: true,
    desc: 'Ném (G) tạo đám mây khí độc bán kính 4m (2 dmg + choáng 2.5s).',
  },
  clean_pants: {
    id: 'clean_pants',
    name: 'Quần sạch',
    short: 'Quần sạch',
    icon: '🩲',
    type: 'coop',
    throwable: true,
    desc: 'Lau quần hồi sinh đồng đội đang là cục phân (bấm E hoặc Q gần họ).',
  },
  gas_meds: {
    id: 'gas_meds',
    name: 'Thuốc chống đầy hơi',
    short: 'Thuốc hơi',
    icon: '💊',
    type: 'consumable',
    throwable: true,
    desc: 'Giảm 35 gas ngay và giảm 50% tốc độ tăng gas trong 25s.',
  },
  binder: {
    id: 'binder',
    name: 'Chuối xanh cầm phân',
    short: 'Chuối xanh',
    icon: '🍌',
    type: 'consumable',
    throwable: true,
    desc: 'Giảm 12 mass ngay và giữ ruột chắc 25s–30s (giảm 65% mass tự tăng).',
  },
  burrito: {
    id: 'burrito',
    name: 'Burrito trạm xăng',
    short: 'Burrito',
    icon: '🌯',
    type: 'consumable',
    throwable: true,
    desc: 'Liều ăn nhiều: +18 mass nhưng chạy +10% và không tốn gas chạy nhanh trong 20s.',
  },
  supp_jump: {
    id: 'supp_jump',
    name: 'Supp Phản Lực',
    short: 'Supp Nhảy',
    icon: '🚀',
    type: 'consumable',
    throwable: true,
    desc: 'Trong 40s, nhảy không tốn áp lực và dùng 8 gas để nhảy cao ×1.6.',
  },
  supp_sprint: {
    id: 'supp_sprint',
    name: 'Supp Nước Rút',
    short: 'Supp Chạy',
    icon: '⚡',
    type: 'consumable',
    throwable: true,
    desc: 'Trong 40s, chạy nhanh không tốn gas, nhanh hơn +15% và bỏ qua chậm nguy kịch.',
  },
  bumtek_blaster: {
    id: 'bumtek_blaster',
    name: 'Súng hơi BumTek',
    short: 'BumTek',
    icon: '🔫',
    type: 'weapon',
    throwable: true,
    desc: 'Bắn tia hơi tầm 9m (8 phát): gây 1 dmg và làm quái choáng 2s.',
  },
};

const WGG_MOVES = {
  kp_kick: {
    id: 'kp_kick',
    name: 'Cước Kung-Poo',
    icon: '🥋',
    desc: 'Đá (V) trúng quái gây 1 sát thương + choáng 1s, dùng được cả khi tắt Sabotage.',
  },
  kp_fartdash: {
    id: 'kp_fartdash',
    name: 'Lướt Rắm',
    icon: '💨',
    desc: 'Perfect Fart lướt tới trước 4m.',
  },
  kp_iron_gut: {
    id: 'kp_iron_gut',
    name: 'Ruột Thép',
    icon: '🛡️',
    desc: 'Giảm 25% mass nhận từ bị dọa / bị đánh.',
  },
};

const WGG_SHOP_OFFERS = [
  { id: 'clean_pants', kind: 'item', price: 8 },
  { id: 'gas_meds', kind: 'item', price: 6 },
  { id: 'binder', kind: 'item', price: 5 },
  { id: 'burrito', kind: 'item', price: 3 },
  { id: 'supp_jump', kind: 'item', price: 9 },
  { id: 'supp_sprint', kind: 'item', price: 9 },
  { id: 'plunger', kind: 'item', price: 6 },
  { id: 'poop_knife', kind: 'item', price: 9 },
  { id: 'toilet_paper', kind: 'item', price: 3 },
  { id: 'jar', kind: 'item', price: 6 },
  { id: 'flashlight', kind: 'item', price: 4 },
  { id: 'bumtek_blaster', kind: 'item', price: 18 },
  { id: 'kp_kick', kind: 'move', price: 15 },
  { id: 'kp_fartdash', kind: 'move', price: 15 },
  { id: 'kp_iron_gut', kind: 'move', price: 20 },
];

const WGG_PHYSICS = {
  MIN_PLAYERS: 1,
  MAX_PLAYERS: 8,
  INVENTORY_SLOTS: 4,
  PLAYER_RADIUS: 0.48,
  MONSTER_RADIUS: 0.62,

  WALK_SPEED: 5.4,
  SPRINT_SPEED: 8.2,
  CRITICAL_SPEED_MULT: 0.7,
  CLENCH_SPEED_MULT: 0.45,
  JUMP_VELOCITY: 6.2,
  GRAVITY: 18.0,
  EYE_HEIGHT: 1.55,
  CLENCH_EYE_HEIGHT: 1.25,

  START_MASS: 10,
  START_GAS: 5,
  CRITICAL_THRESHOLD: 85,
  MAX_PRESSURE: 100,
  CLENCH_CAP_PRESSURE: 99.5,
  CLENCH_GAIN_MULT: 0.2,
  CLENCH_STAMINA_MAX: 100,
  CLENCH_DRAIN_PER_SEC: 22,
  CLENCH_REGEN_PER_SEC: 14,
  CLENCH_GRACE_MS: 600,

  SPRINT_GAS_PER_SEC: 2.4,
  JUMP_GAS_SPIKE: 2.0,
  CARRY_GAS_PER_SEC: 1.0,
  SWING_GAS: 0.8,
  SPRINT_NOISE_RADIUS: 8.5,

  TRAP_MASS: 10,
  SPOOK_MASS: 8,
  KICK_MASS: 6,
  KICK_GAS: 4,
  THROW_HIT_MASS: 8,
  TP_HIT_PLAYER_MASS: 4,
  KNIFE_HIT_PLAYER_MASS: 8,

  FART_MAX_HOLD_MS: 2600,
  FART_WINDOW_MIN_CENTER: 900,
  FART_WINDOW_MAX_CENTER: 1700,
  FART_CD_MS: 2500,
  FART_MIN_GAS: 5,
  FART_PERFECT_GAS: 45,
  FART_PERFECT_MASS: 6,
  FART_WEAK_BASE: 10,
  FART_WEAK_SCALE: 10,
  FART_STRAIN_MASS: 12,
  FART_STRAIN_GAS: 15,
  FART_BOOST_MS: 1500,
  FART_BOOST_MULT: 1.3,
  FART_DASH_DIST: 4.0,
  SOILED_MS: 4000,
  SOILED_MULT: 0.85,
  FART_LATENCY_SLACK_EARLY: 400,
  FART_LATENCY_SLACK_LATE: 150,
  FART_WEAK_NOISE_RADIUS: 8,
  FART_STRAIN_NOISE_RADIUS: 10,
  FART_NOISE_RADIUS: 14,

  PULL_FINGER_RANGE: 2.4,
  PULL_FINGER_CD_MS: 6000,

  POO_SPEED: 3.0,
  CARRY_SPEED_MULT: 0.8,
  CARRY_RANGE: 2.4,
  CARRY_THROW_DIST: 5.0,
  REVIVE_RANGE: 2.6,
  REVIVE_MASS: 25,
  REVIVE_GAS: 10,
  REVIVE_IMMUNE_MS: 2000,

  SINGLE_TOILET_SIT_MS: 3000,
  GRAB_RANGE: 2.8,
  INTERACT_RANGE: 3.2,
  KICK_RANGE: 2.0,
  KICK_CD_MS: 3000,
  KICK_KNOCKBACK: 3.2,

  POKE_RANGE: 1.8,
  POKE_CD_MS: 8000,
  POKE_PRESSURE_SPIKE: 45,
  POKE_BEHIND_COS: Math.cos((65 * Math.PI) / 180), // ~0.4226

  PLUNGER_RANGE: 2.2,
  PLUNGER_CD_MS: 1200,
  PLUNGER_DMG: 1,
  PLUNGER_STUN_MS: 1200,
  PLUNGER_MONSTER_KNOCKBACK: 2.5,
  PLUNGER_KNOCKBACK: 4.0,

  KNIFE_RANGE: 1.8,
  KNIFE_CD_MS: 700,
  KNIFE_DMG: 2,
  KNIFE_KNOCKBACK: 1.5,

  TP_DMG: 1,
  TP_MUMMY_MULT: 3,

  JAR_FILL_MIN_GAS: 20,
  JAR_FILL_GAS: 30,

  GAS_CLOUD_RADIUS: 4.0,
  GAS_CLOUD_STUN_MS: 2500,
  GAS_CLOUD_DMG: 2,
  GAS_CLOUD_PLAYER_GAS: 12,

  GAS_MEDS_GAS: 35,
  GAS_MEDS_MS: 25000,
  GAS_MEDS_GAS_MULT: 0.5,

  BINDER_MASS: 12,
  BINDER_MS: 30000,
  BINDER_MULT: 0.35,

  BURRITO_MASS: 18,
  BURRITO_MS: 20000,
  BURRITO_SPEED_MULT: 1.1,

  SUPP_MS: 40000,
  SUPP_JUMP_GAS: 8,
  SUPP_JUMP_MIN_GAS: 10,
  SUPP_JUMP_MULT: 1.6,
  SUPP_SPRINT_MULT: 1.15,

  BLASTER_CHARGES: 8,
  BLASTER_RANGE: 9.0,
  BLASTER_STUN_MS: 2000,
  BLASTER_DMG: 1,
  BLASTER_CONE_COS: Math.cos((12 * Math.PI) / 180),

  KP_KICK_DMG: 1,
  KP_KICK_STUN_MS: 1000,
  KP_IRON_GUT_MULT: 0.75,

  THROW_SPEED: 14.0,
  THROW_UP_VELOCITY: 3.6,
  THROW_HIT_RADIUS: 0.9,

  GHOST_SPOOK_RANGE: 4.0,
  GHOST_SPOOK_CD_MS: 12000,

  TRAP_TRIGGER_RANGE: 2.2,
  TRAP_CD_MS: 25000,

  COIN_PICKUP_RADIUS: 1.2,
  LEVEL_CLEAR_COIN_BONUS: 3,

  SHOP_FIRST_MS: 30000,
  SHOP_MS: 45000,
  LEVEL_CLEAR_MS: 6000,
  ESCAPE_DURATION_MS: 45000,
  TICK_MS: 67, // ~15 Hz
  ALLOWED_DURATIONS: [0, 180, 240, 300],
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

const WGG_HATS = [
  'tp_crown',
  'plunger_hat',
  'sunglasses',
  'rubber_duck',
  'propeller',
  'gold_crown',
  'party_cone',
  'chef_hat',
];

function normalizeThemeId(id) {
  if (id === 'mall') return 'crypt';
  if (id === 'school') return 'poothulu';
  return WGG_THEMES[id] ? id : 'mansion';
}

function sanitizeConfig(cfg = {}) {
  const mode = cfg && cfg.mode === 'single' ? 'single' : 'journey';
  const mapId = normalizeThemeId(cfg && cfg.mapId);
  const difficulty = cfg && WGG_DIFFICULTIES[cfg.difficulty] ? cfg.difficulty : 'normal';
  const allowSabotage = cfg && typeof cfg.allowSabotage === 'boolean' ? cfg.allowSabotage : true;
  const rawDur = cfg && cfg.durationSec !== undefined && cfg.durationSec !== null && cfg.durationSec !== ''
    ? Number(cfg.durationSec)
    : NaN;
  const durationSec = WGG_PHYSICS.ALLOWED_DURATIONS.includes(rawDur) ? rawDur : 0;
  return {
    mode,
    mapId,
    difficulty,
    allowSabotage,
    durationSec,
  };
}

module.exports = {
  WGG_PHASES,
  WGG_THEMES,
  WGG_MAPS,
  WGG_JOURNEY,
  WGG_DIFFICULTIES,
  WGG_MONSTER_ROSTER,
  WGG_MONSTER_TYPES,
  WGG_ITEMS,
  WGG_MOVES,
  WGG_SHOP_OFFERS,
  WGG_PHYSICS,
  WGG_HATS,
  clamp,
  normalizeThemeId,
  sanitizeConfig,
};
