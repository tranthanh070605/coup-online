'use strict';

const PA_PHASES = {
  LOBBY: 'LOBBY',
  LOADOUT: 'PA_LOADOUT',
  PLAYING: 'PA_PLAYING',
  ROUND_END: 'PA_ROUND_END',
  GAME_OVER: 'PA_GAME_OVER',
};

const PA_MODES = {
  MISSION: 'mission',
  ELIMINATION: 'elimination',
  POINTS_3R: 'points_3r',
};

const PA_MODE_LIST = [
  {
    id: PA_MODES.MISSION,
    name: 'Điệp Vụ Mật',
    icon: '🍞',
    desc: 'Sống sót cuối cùng HOẶC hoàn thành 3 điểm mổ bánh vàng bí mật để thắng ngay.',
  },
  {
    id: PA_MODES.ELIMINATION,
    name: 'Sinh Tử Thuần',
    icon: '🎯',
    desc: 'Đấu sinh tồn tới người cuối cùng; 45s cuối random tâm bo thu hẹp — chạm bo sẽ lộ ngay vị trí trên minimap.',
  },
  {
    id: PA_MODES.POINTS_3R,
    name: 'Đấu 3 Hiệp',
    icon: '🏆',
    desc: '3 hiệp nhanh tính điểm: hạ +3đ, sống sót cuối hiệp +2đ.',
  },
];

const PA_MAPS = {
  PARK: 'park',
  ROOFTOP: 'rooftop',
  STATION: 'station',
};

const PA_MAP_LIST = [
  { id: PA_MAPS.PARK, name: 'Quảng Trường Công Viên', icon: '⛲' },
  { id: PA_MAPS.ROOFTOP, name: 'Sân Thượng Đô Thị', icon: '🏙️' },
  { id: PA_MAPS.STATION, name: 'Sân Ga Tàu Điện', icon: '🚆' },
];

const PA_WEAPONS = {
  pistol: {
    id: 'pistol',
    name: 'Súng lục giảm thanh',
    icon: '🔫',
    desc: 'Cân bằng, ít lộ tiếng, 6 viên/băng.',
    range: 28,
    damage: 1,
    closeDamage: 1,
    closeRange: 28,
    pellets: 1,
    spread: 0.008,
    magSize: 6,
    reloadMs: 1800,
    cooldownMs: 420,
    zoomFov: 52,
    tracerColor: 0xffe082,
    tracerWidth: 0.03,
    tracerMs: 180,
  },
  shotgun: {
    id: 'shotgun',
    name: 'Shotgun',
    icon: '💥',
    desc: 'Bắn chùm 5 tia, áp sát ≤8.5m hạ ngay 2 HP!',
    range: 13,
    damage: 1,
    closeDamage: 2,
    closeRange: 8.5,
    pellets: 5,
    spread: 0.09,
    magSize: 2,
    reloadMs: 2400,
    cooldownMs: 850,
    zoomFov: 56,
    tracerColor: 0xffa726,
    tracerWidth: 0.04,
    tracerMs: 220,
  },
  sniper: {
    id: 'sniper',
    name: 'Súng tỉa',
    icon: '🎯',
    desc: 'Ngắm zoom 3.2x, 2 HP hạ ngay, để lại vệt khói dài.',
    range: 65,
    damage: 2,
    closeDamage: 2,
    closeRange: 65,
    pellets: 1,
    spread: 0.002,
    magSize: 2,
    reloadMs: 2800,
    cooldownMs: 1100,
    zoomFov: 20,
    tracerColor: 0xffffff,
    tracerWidth: 0.06,
    tracerMs: 650,
  },
};

const PA_WEAPON_IDS = Object.keys(PA_WEAPONS);

const PA_ITEMS = {
  shield: {
    id: 'shield',
    name: 'Khiên Lông Thép',
    icon: '🛡️',
    desc: 'Chặn hoàn toàn 1 phát bắn kế tiếp trong 30s.',
  },
  whistle: {
    id: 'whistle',
    name: 'Còi Loạn Đàn',
    icon: '📢',
    desc: 'Ép toàn đàn NPC hoảng loạn bay lên 4s mà không bị khóa súng.',
  },
  smoke: {
    id: 'smoke',
    name: 'Bom Khói Lông',
    icon: '💨',
    desc: 'Tạo mây khói bán kính 5m trong 6s, che tầm nhìn & miễn nhiễm UAV/Bo.',
  },
  turbo: {
    id: 'turbo',
    name: 'Hạt Tăng Lực',
    icon: '⚡',
    desc: 'Hồi đầy 100 thể lực + tăng 35% tốc độ, không hao thể lực trong 7s.',
  },
  decoy: {
    id: 'decoy',
    name: 'Bù Nhìn Gây Nhiễu',
    icon: '📡',
    desc: 'Thả chấm đỏ giả trên minimap & miễn nhiễm UAV trong 10s.',
  },
  radar: {
    id: 'radar',
    name: 'Xung Radar Mini',
    icon: '🔭',
    desc: 'Quét 14m trong 3s, hiện điệp viên gần nhất trên minimap riêng của bạn.',
  },
};

const PA_ITEM_IDS = Object.keys(PA_ITEMS);

const PA_PHYSICS = {
  MAX_HP: 2,
  MAX_STAMINA: 100,
  WALK_SPEED: 4.2,
  BACK_SPEED: 2.8,
  SPRINT_SPEED: 7.4,
  TURN_SPEED: 2.45,
  FLY_SPEED: 6.4,
  FLY_ASCEND_VEL: 5.2,
  JUMP_VEL: 5.6,
  GRAVITY: 15.5,
  MAX_FALL_VEL: -12.0,
  STAMINA_FLY_DRAIN: 28,
  STAMINA_SPRINT_DRAIN: 14,
  STAMINA_REGEN: 0, // User rule: NO passive regen; must eat breadcrumbs!
  CRUMB_STAMINA_GAIN: 35,
  CRUMB_EAT_RADIUS: 2.05,
  CRUMB_EAT_SEC: 0.35,
  CRUMB_RESPAWN_MIN_MS: 6000,
  CRUMB_RESPAWN_MAX_MS: 9000,
  INITIAL_CRUMB_COUNT: 38,
  MAX_ACTIVE_CRUMBS: 52,
  CRUMB_DROP_INTERVAL_MS: 4500,
  CRUMB_DROP_BATCH: 3,
  MISSION_EAT_RADIUS: 2.05,
  MISSION_EAT_SEC: 1.0,
  MISSION_TARGET_COUNT: 3,
  NPC_PANIC_MS: 4000,
  NPC_GUN_LOCK_MS: 5000,
  NPC_RESPAWN_MS: 8000,
  BIRD_RADIUS: 0.36,
  BIRD_HEIGHT: 0.56,
  HIT_SPHERE_RADIUS: 0.48,
  EYE_HEIGHT: 0.42,
  MIN_PITCH: -0.75,
  MAX_PITCH: 0.85,
  MAX_HEAD_YAW: 1.31,        // ~75 deg natural neck turn left/right
  MAX_HEAD_PITCH: 0.70,      // ~40 deg natural head look up/down
  BODY_FOLLOW_SPEED: 9.5,    // rad/s when body turns to match movement
  BODY_AIM_SPEED: 16.0,      // rad/s when body snaps to aim on draw/shoot
  HEAD_MOVE_SPEED: 14.0,     // rad/s head turn speed toward movement heading
  HEAD_TRACK_SPEED: 15.0,    // rad/s smooth head tracking speed toward camera when standing still
  TICK_HZ: 15,
  SAFE_ZONE_TRIGGER_SEC: 45,
  SAFE_ZONE_GRACE_MS: 0,
  SAFE_ZONE_END_RADIUS: 3.0,
  SAFE_ZONE_FINAL_CLOSE_SEC: 10,
  UAV_FIRST_DELAY_MS: 18000,
  UAV_MIN_INTERVAL_MS: 28000,
  UAV_MAX_INTERVAL_MS: 38000,
  UAV_WARN_MS: 2500,
  UAV_SPEED: 7.5,
  UAV_RADIUS: 8.5,
  UAV_LINGER_MS: 2500,
  CRATE_FIRST_SPAWN_MS: 10000,
  CRATE_SPAWN_INTERVAL_MS: 22000,
  CRATE_MAX_ACTIVE: 3,
  CRATE_PICKUP_RADIUS: 1.65,
  CRATE_SWAP_RADIUS: 2.15,
  SHIELD_DURATION_MS: 30000,
  SMOKE_DURATION_MS: 6000,
  SMOKE_RADIUS: 5.0,
  TURBO_DURATION_MS: 7000,
  TURBO_SPEED_MULT: 1.35,
  DECOY_DURATION_MS: 10000,
  RADAR_DURATION_MS: 3000,
  RADAR_RADIUS: 14.0,
  POINTS_TOTAL_ROUNDS: 3,
  POINTS_KILL: 3,
  POINTS_SURVIVE: 2,
  MIN_PLAYERS: 2,
  MAX_PLAYERS: 10,
  BINOCULAR_FOV: 26,
  BASE_FOV: 62,
};

const PA_PHASE_DURATIONS_MS = {
  [PA_PHASES.LOADOUT]: 10000,
  [PA_PHASES.PLAYING]: 180000,
  [PA_PHASES.ROUND_END]: 6000,
};

const PA_NPC_COUNTS = [20, 28, 36];
const PA_DURATION_OPTIONS = [120, 180, 240];

const PA_DEFAULT_CONFIG = {
  mode: PA_MODES.MISSION,
  mapId: PA_MAPS.PARK,
  npcCount: 28,
  roundDurationSec: 180,
  enableExtras: true,
};

function sanitizeConfig(raw = {}, prev = PA_DEFAULT_CONFIG) {
  const base = { ...PA_DEFAULT_CONFIG, ...(prev || {}) };
  const mode = Object.values(PA_MODES).includes(raw.mode) ? raw.mode : base.mode;
  const mapId = Object.values(PA_MAPS).includes(raw.mapId) ? raw.mapId : base.mapId;
  const npcNum = Number(raw.npcCount);
  const npcCount = PA_NPC_COUNTS.includes(npcNum) ? npcNum : base.npcCount;
  const durNum = Number(raw.roundDurationSec);
  const roundDurationSec = PA_DURATION_OPTIONS.includes(durNum) ? durNum : base.roundDurationSec;
  const enableExtras = typeof raw.enableExtras === 'boolean' ? raw.enableExtras : Boolean(base.enableExtras);
  return { mode, mapId, npcCount, roundDurationSec, enableExtras };
}

function getWeapon(weaponId) {
  return PA_WEAPONS[weaponId] || PA_WEAPONS.pistol;
}

module.exports = {
  PA_PHASES,
  PA_MODES,
  PA_MODE_LIST,
  PA_MAPS,
  PA_MAP_LIST,
  PA_WEAPONS,
  PA_WEAPON_IDS,
  PA_ITEMS,
  PA_ITEM_IDS,
  PA_PHYSICS,
  PA_PHASE_DURATIONS_MS,
  PA_NPC_COUNTS,
  PA_DURATION_OPTIONS,
  PA_DEFAULT_CONFIG,
  sanitizeConfig,
  getWeapon,
};
