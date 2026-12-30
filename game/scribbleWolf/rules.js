'use strict';

const shared = require('../../public/games/scribbleWolfShared.js');

const SERVER_ONLY = Object.freeze({
  MIN_DISCUSS_SEC: 15,
  MAX_DISCUSS_SEC: 120,
  MIN_VOTE_SEC: 10,
  MAX_VOTE_SEC: 90,
  MIN_KILL_CD_SEC: 10,
  MAX_KILL_CD_SEC: 60,
  MIN_TASKS: 1,
  MAX_TASKS: 6,
  DRAW_OPTIONS: Object.freeze([90, 120]),
  PRESET_COUNT: 8,
  DECAL_PRESET_COUNT: 3,
  ANIM: Object.freeze({
    IDLE: 0,
    WALK: 1,
    SLASH: 2,
    MORPH: 3,
    DRAW: 4,
    JUMP: 5,
  }),
  FLAGS: Object.freeze({
    CARRYING: 1,
    HOLDING: 2,
    DISCONNECTED: 4,
  }),
  DEFAULT_TIMERS: Object.freeze({
    roleRevealMs: shared.SW_LIMITS.ROLE_REVEAL_MS,
    meetingResultMs: shared.SW_LIMITS.MEETING_RESULT_MS,
    tickMs: Math.round(1000 / shared.SW_LIMITS.TICK_HZ),
    deathDrawMs: shared.SW_LIMITS.DEATH_DRAW_MS,
    botDecalDelayMs: shared.SW_LIMITS.BOT_DECAL_DELAY_MS,
    meetingDecalGraceMs: shared.SW_LIMITS.MEETING_DECAL_GRACE_MS,
    morphMs: shared.SW_LIMITS.MORPH_MS,
    skinDrawMs: shared.SW_LIMITS.SKIN_DRAW_SEC * 1000,
    skinCooldownMs: shared.SW_LIMITS.SKIN_COOLDOWN_SEC * 1000,
    bombDurationMs: shared.SW_LIMITS.BOMB_DURATION_SEC * 1000,
    bombCooldownInitMs: shared.SW_LIMITS.BOMB_COOLDOWN_INIT_SEC * 1000,
    bombCooldownAfterMeetingMs: shared.SW_LIMITS.BOMB_COOLDOWN_AFTER_MEETING_SEC * 1000,
    bombCooldownMs: shared.SW_LIMITS.BOMB_COOLDOWN_SEC * 1000,
    lightsOutMs: shared.SW_LIMITS.LIGHTS_OUT_SEC * 1000,
    switchHoldMs: shared.SW_LIMITS.SWITCH_HOLD_MS,
    itemRespawnMs: shared.SW_LIMITS.ITEM_RESPAWN_MS,
    summonDurationMs: shared.SW_LIMITS.SUMMON_DURATION_MS,
    magnifierMs: shared.SW_LIMITS.MAGNIFIER_MS,
    speedInkMs: shared.SW_LIMITS.SPEED_INK_MS,
    bubbleMs: shared.SW_LIMITS.BUBBLE_MS,
    bubbleCooldownMs: shared.SW_LIMITS.BUBBLE_COOLDOWN_MS,
    holdDurationMs: shared.SW_LIMITS.HOLD_DURATION_MS,
    disconnectFadeMs: shared.SW_LIMITS.DISCONNECT_FADE_MS,
    disconnectLeftMs: shared.SW_LIMITS.DISCONNECT_LEFT_MS,
    emoteCooldownMs: shared.SW_LIMITS.EMOTE_COOLDOWN_MS,
  }),
});

module.exports = {
  ...shared,
  SERVER_ONLY,
};
