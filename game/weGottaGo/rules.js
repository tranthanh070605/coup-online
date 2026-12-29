'use strict';

const WGG_PHASES = {
  LOBBY: 'LOBBY',
  PLAYING: 'WGG_PLAYING',
  ESCAPING: 'WGG_ESCAPING',
  GAME_OVER: 'WGG_GAME_OVER',
};

const WGG_MAPS = {
  mansion: {
    id: 'mansion',
    name: 'Biệt Thự Ma Ám',
    shortName: 'Biệt Thự',
    icon: '🏰',
    width: 84,
    height: 84,
  },
  mall: {
    id: 'mall',
    name: 'Siêu Thị & Hầm Mộ',
    shortName: 'Siêu Thị',
    icon: '🏬',
    width: 84,
    height: 84,
  },
  school: {
    id: 'school',
    name: 'Trường Học Đêm',
    shortName: 'Trường Đêm',
    icon: '🏫',
    width: 84,
    height: 84,
  },
};

const WGG_DIFFICULTIES = {
  easy: {
    id: 'easy',
    name: 'Dễ',
    keysRequired: 2,
    monsterCount: 1,
    shartK: 0.85,
    singleToilets: 3,
    passiveSolidPerSec: 0.75,
    passiveGasPerSec: 0.55,
    monsterSpeed: 3.1,
    monsterChaseSpeed: 4.3,
  },
  normal: {
    id: 'normal',
    name: 'Thường',
    keysRequired: 3,
    monsterCount: 1,
    shartK: 1.0,
    singleToilets: 2,
    passiveSolidPerSec: 1.0,
    passiveGasPerSec: 0.75,
    monsterSpeed: 3.4,
    monsterChaseSpeed: 4.7,
  },
  hard: {
    id: 'hard',
    name: 'Khó',
    keysRequired: 4,
    monsterCount: 2,
    shartK: 1.15,
    singleToilets: 2,
    passiveSolidPerSec: 1.25,
    passiveGasPerSec: 0.95,
    monsterSpeed: 3.7,
    monsterChaseSpeed: 5.1,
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
  jar: {
    id: 'jar',
    name: 'Lọ thủy tinh',
    short: 'Lọ',
    icon: '🫙',
    type: 'consumable',
    throwable: true,
    desc: 'Xả sạch áp lực đường ruột về 0 ở bất cứ đâu (dùng 1 lần).',
  },
  spare_pants: {
    id: 'spare_pants',
    name: 'Quần dự phòng',
    short: 'Quần',
    icon: '🩲',
    type: 'passive',
    throwable: true,
    desc: 'Giữ trong túi để tự động cứu 1 mạng khi rặn lỗi hoặc nổ áp lực.',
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
    type: 'utility',
    throwable: true,
    desc: 'Đẩy văng đồng đội (+18 áp lực) hoặc đẩy lùi nhẹ quái vật.',
  },
  stick: {
    id: 'stick',
    name: 'Gậy gỗ',
    short: 'Gậy gỗ',
    icon: '🪵',
    type: 'utility',
    throwable: true,
    desc: 'Chọc tầm xa đẩy đồng đội (+12 áp lực) hoặc làm quái khựng 1.5s.',
  },
};

const WGG_PHYSICS = {
  MIN_PLAYERS: 1,
  MAX_PLAYERS: 8,
  INVENTORY_SLOTS: 4,
  PLAYER_RADIUS: 0.48,
  MONSTER_RADIUS: 0.62,

  WALK_SPEED: 5.4,
  SPRINT_SPEED: 8.2,
  CRITICAL_SPEED_MULT: 0.65,
  CLENCH_SPEED_MULT: 0.45,
  GHOST_SPEED: 7.8,
  JUMP_VELOCITY: 6.2,
  GRAVITY: 18.0,
  EYE_HEIGHT: 1.55,
  CLENCH_EYE_HEIGHT: 1.25,
  GHOST_HEIGHT: 2.2,

  CRITICAL_THRESHOLD: 85,
  MAX_PRESSURE: 100,
  CLENCH_CAP_PRESSURE: 99.5,
  CLENCH_GAIN_MULT: 0.2,
  CLENCH_STAMINA_MAX: 100,
  CLENCH_DRAIN_PER_SEC: 22,
  CLENCH_REGEN_PER_SEC: 14,
  CLENCH_GRACE_MS: 600,

  SPRINT_SOLID_PER_SEC: 2.2,
  SPRINT_GAS_PER_SEC: 1.6,
  JUMP_SOLID_SPIKE: 2.4,
  JUMP_GAS_SPIKE: 1.4,

  FART_CD_MS: 2200,
  FART_GAS_REDUCE: 28,
  FART_SOLID_REDUCE: 6,
  FART_NOISE_RADIUS: 14,
  SPRINT_NOISE_RADIUS: 8.5,

  SPARE_PANTS_IMMUNE_MS: 3000,
  SINGLE_TOILET_SIT_MS: 3000,
  JAR_USE_MS: 1200,

  GRAB_RANGE: 2.8,
  INTERACT_RANGE: 3.2,
  KICK_RANGE: 2.0,
  KICK_CD_MS: 3000,
  KICK_PRESSURE_SPIKE: 10,
  KICK_KNOCKBACK: 3.2,

  POKE_RANGE: 1.8,
  POKE_CD_MS: 8000,
  POKE_PRESSURE_SPIKE: 45,
  POKE_FORCE_CHECK_AT: 60,
  POKE_BEHIND_COS: Math.cos((65 * Math.PI) / 180), // ~0.4226

  PLUNGER_RANGE: 2.2,
  PLUNGER_CD_MS: 2000,
  PLUNGER_PRESSURE_SPIKE: 18,
  PLUNGER_KNOCKBACK: 4.0,

  STICK_RANGE: 3.2,
  STICK_CD_MS: 1800,
  STICK_PRESSURE_SPIKE: 12,
  STICK_KNOCKBACK: 3.0,
  STICK_STUN_MS: 1500,

  THROW_SPEED: 14.0,
  THROW_UP_VELOCITY: 3.6,
  THROW_HIT_RADIUS: 0.9,
  THROW_PRESSURE_SPIKE: 15,

  GHOST_SPOOK_RANGE: 4.0,
  GHOST_SPOOK_CD_MS: 12000,
  GHOST_SPOOK_PRESSURE_SPIKE: 14,

  MONSTER_SIGHT_RANGE: 13.0,
  MONSTER_ATTACK_RANGE: 2.1,
  MONSTER_JUMPSCARE_SOLID: 32,
  MONSTER_JUMPSCARE_GAS: 15,
  MONSTER_VICTIM_CD_MS: 6000,
  MONSTER_STUN_MS: 1500,

  TRAP_TRIGGER_RANGE: 2.2,
  TRAP_CD_MS: 25000,
  TRAP_PRESSURE_SPIKE: 12,

  ESCAPE_DURATION_MS: 45000,
  TICK_MS: 67, // ~15 Hz
  ALLOWED_DURATIONS: [180, 240, 300],
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function calcShartChance(solidLevel, gasLevel, k = 1.0) {
  const s = clamp(Number(solidLevel) || 0, 0, 100);
  const g = clamp(Number(gasLevel) || 0, 0, 100);
  const gasBonus = g >= 20 ? 0.05 : 0;
  return clamp((s / 100) * (Number(k) || 1.0) - gasBonus, 0.05, 0.95);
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

function sanitizeConfig(cfg = {}) {
  const mapId = cfg && WGG_MAPS[cfg.mapId] ? cfg.mapId : 'mansion';
  const difficulty = cfg && WGG_DIFFICULTIES[cfg.difficulty] ? cfg.difficulty : 'normal';
  const allowSabotage = cfg && typeof cfg.allowSabotage === 'boolean' ? cfg.allowSabotage : true;
  const rawDur = Number(cfg && cfg.durationSec);
  const durationSec = WGG_PHYSICS.ALLOWED_DURATIONS.includes(rawDur) ? rawDur : 240;
  return {
    mapId,
    difficulty,
    allowSabotage,
    durationSec,
  };
}

module.exports = {
  WGG_PHASES,
  WGG_MAPS,
  WGG_DIFFICULTIES,
  WGG_ITEMS,
  WGG_PHYSICS,
  WGG_HATS,
  clamp,
  calcShartChance,
  sanitizeConfig,
};
