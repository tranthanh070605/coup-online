'use strict';

const FMO_PHASES = {
  LOBBY: 'LOBBY',
  COUNTDOWN: 'FMO_COUNTDOWN',
  PLAYING: 'FMO_PLAYING',
  ROUND_END: 'FMO_ROUND_END',
  GAME_OVER: 'FMO_GAME_OVER',
};

const FMO_MODES = {
  SURVIVAL: 'survival',
  TEAM: 'team',
  DEATHMATCH: 'deathmatch',
};

const FMO_MAP_IDS = ['santorini', 'office', 'warehouse', 'plaza'];
const FMO_DIGIT_COUNTS = [3, 4, 5, 6];
const FMO_ROUND_OPTIONS = [1, 3];
const FMO_DURATION_OPTIONS = [120, 180, 240];
const FMO_ANTI_CAMP_OPTIONS = [0, 10, 15, 25, 40];
const FMO_BOT_COUNTS = [0, 2, 4, 6, 8];
const FMO_BOT_DIFFICULTIES = ['easy', 'normal', 'hard'];

const FMO_UTILITIES = {
  VISOR: 'visor',
  REROLL: 'reroll',
};

const FMO_STANCES = {
  STAND: 'stand',
  CROUCH: 'crouch',
  PRONE: 'prone',
};

// Weighted loot table heavily favoring Smoke & Flash drops on ground
const FMO_CRATE_LOOT = ['smoke', 'smoke', 'smoke', 'smoke', 'flash', 'flash', 'flash', 'visor', 'visor', 'reroll'];

const FMO_PHYSICS = {
  MIN_PLAYERS: 1,
  MAX_PLAYERS: 12,
  TICK_HZ: 15,
  PLAYER_RADIUS: 0.42,
  STAND_HEIGHT: 1.85,
  CROUCH_HEIGHT: 1.15,
  PRONE_HEIGHT: 0.62,
  STAND_EYE_Y: 1.60,
  CROUCH_EYE_Y: 0.96,
  PRONE_EYE_Y: 0.42,
  STAND_FOREHEAD_Y: 1.66,
  CROUCH_FOREHEAD_Y: 1.02,
  PRONE_FOREHEAD_Y: 0.48,
  WALK_SPEED: 4.6,
  SPRINT_SPEED: 7.2,
  CROUCH_SPEED: 2.7,
  PRONE_SPEED: 1.55,
  ZOOM_SPEED_MULT: 0.55,
  JUMP_VEL: 7.4,
  GRAVITY: -20,
  STAMINA_MAX: 100,
  STAMINA_DRAIN: 28,
  STAMINA_REGEN: 18,
  STAMINA_REGEN_DELAY_MS: 800,
  CAMERA_CD_MS: 12000,
  PHOTO_HOLD_MS: 5000,
  TYPE_LOCK_MS: 2500,
  EXPOSED_MS: 2000,
  SMOKE_RADIUS: 4.6,
  SMOKE_DURATION_MS: 7000,
  SMOKE_FUSE_MS: 1150,
  FLASH_RADIUS: 11.0,
  FLASH_FUSE_MS: 1250,
  FLASH_FULL_MS: 2500,
  FLASH_GLANCE_MS: 550,
  VISOR_DURATION_MS: 4000,
  START_GROUND_PICKUPS: 6,
  CRATE_MAX: 8,
  CRATE_FIRST_MS: 4000,
  CRATE_INTERVAL_MS: 10000,
  CRATE_PICKUP_RADIUS: 1.7,
  WALL_CAMP_DIST: 1.35,
  CORNER_MARGIN: 5.0,
  CAMP_WARN_LEAD_SEC: 5,
  FORCE_SPIN_MS: 1500,
  FORCE_SPIN_EXPOSED_MS: 3000,
  ZONE_START_REMAINING_MS: 45000,
  ZONE_INITIAL_RADIUS: 30,
  ZONE_MIN_RADIUS: 2.5,
  ZONE_OVERTIME_MIN_RADIUS: 1.2,
  ZONE_DMG_PER_SEC: 18,
  RESPAWN_MS: 3500,
  DEATHMATCH_TARGET: 8,
  START_SMOKE: 1,
  START_FLASH: 1,
  MAX_GRENADE_STACK: 3,
  SOLO_AUTO_BOTS: 3,
  GRENADE_SPEED: 14.0,
  GRENADE_GRAVITY: -18.0,
  COUNTDOWN_MS: 4000,
  ROUND_END_MS: 5000,
  SCORE_ELIM: 3,
  SCORE_SURVIVE: 2,
};

const FMO_FLAGS = {
  ALIVE: 1,
  CROUCH: 2,
  EXPOSED: 4,
  VISOR: 8,
  BLIND: 16,
  ZOOM: 32,
  LOCKED: 64,
  OUT_ZONE: 128,
  BOT: 256,
  SPRINT: 512,
  PRONE: 1024,
};

const FMO_DEFAULT_CONFIG = {
  mode: FMO_MODES.SURVIVAL,
  mapId: 'santorini',
  digitCount: 4,
  rounds: 1,
  roundDurationSec: 180,
  antiCampSec: 15,
  botCount: 0,
  botDifficulty: 'normal',
};

const FMO_EVENTS = [
  'fmo:submitCode',
  'fmo:cameraSnap',
  'fmo:throwSmoke',
  'fmo:throwFlash',
  'fmo:useUtility',
  'fmo:hostEndGame',
];

function sanitizeConfig(patch = {}, prev = FMO_DEFAULT_CONFIG) {
  const base = { ...FMO_DEFAULT_CONFIG, ...(prev || {}) };
  if (!patch || typeof patch !== 'object') return base;

  if (patch.mode !== undefined && Object.values(FMO_MODES).includes(patch.mode)) {
    base.mode = patch.mode;
  }
  if (patch.mapId !== undefined && FMO_MAP_IDS.includes(patch.mapId)) {
    base.mapId = patch.mapId;
  }
  if (patch.digitCount !== undefined) {
    const d = Number(patch.digitCount);
    if (FMO_DIGIT_COUNTS.includes(d)) base.digitCount = d;
  }
  if (patch.rounds !== undefined) {
    const r = Number(patch.rounds);
    if (FMO_ROUND_OPTIONS.includes(r)) base.rounds = r;
  }
  if (patch.roundDurationSec !== undefined) {
    const sec = Number(patch.roundDurationSec);
    if (FMO_DURATION_OPTIONS.includes(sec)) base.roundDurationSec = sec;
  }
  if (patch.antiCampSec !== undefined) {
    const ac = Number(patch.antiCampSec);
    if (FMO_ANTI_CAMP_OPTIONS.includes(ac)) base.antiCampSec = ac;
  }
  if (patch.botCount !== undefined) {
    const bc = Number(patch.botCount);
    if (FMO_BOT_COUNTS.includes(bc)) base.botCount = bc;
  }
  if (patch.botDifficulty !== undefined && FMO_BOT_DIFFICULTIES.includes(patch.botDifficulty)) {
    base.botDifficulty = patch.botDifficulty;
  }

  if (base.mode === FMO_MODES.DEATHMATCH) {
    base.rounds = 1;
  }

  return base;
}

function generateUniqueCode(digitCount = 4, usedSet = new Set()) {
  const len = Math.max(3, Math.min(6, Number(digitCount) || 4));
  const maxVal = Math.pow(10, len);
  const allSameRe = /^(\d)\1+$/;

  for (let attempt = 0; attempt < 200; attempt += 1) {
    const num = Math.floor(Math.random() * maxVal);
    const code = String(num).padStart(len, '0');
    if (allSameRe.test(code)) continue;
    if (!usedSet.has(code)) return code;
  }

  // Deterministic fallback scan
  for (let n = 0; n < maxVal; n += 1) {
    const code = String(n).padStart(len, '0');
    if (!allSameRe.test(code) && !usedSet.has(code)) return code;
  }
  return '1234'.slice(0, len).padEnd(len, '5');
}

function flipOneDigit(code) {
  if (!code || code.length === 0) return '0';
  const idx = Math.floor(Math.random() * code.length);
  const cur = Number(code[idx]);
  const delta = 1 + Math.floor(Math.random() * 9);
  const next = String((cur + delta) % 10);
  return code.slice(0, idx) + next + code.slice(idx + 1);
}

module.exports = {
  FMO_PHASES,
  FMO_MODES,
  FMO_MAP_IDS,
  FMO_DIGIT_COUNTS,
  FMO_ROUND_OPTIONS,
  FMO_DURATION_OPTIONS,
  FMO_ANTI_CAMP_OPTIONS,
  FMO_BOT_COUNTS,
  FMO_BOT_DIFFICULTIES,
  FMO_UTILITIES,
  FMO_STANCES,
  FMO_CRATE_LOOT,
  FMO_PHYSICS,
  FMO_FLAGS,
  FMO_DEFAULT_CONFIG,
  FMO_EVENTS,
  sanitizeConfig,
  generateUniqueCode,
  flipOneDigit,
};
