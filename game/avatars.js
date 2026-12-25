'use strict';

const AVATARS = [
  { id: 'bear', name: 'Gấu Nâu', emoji: '🐻' },
  { id: 'duck', name: 'Vịt Vàng', emoji: '🐥' },
  { id: 'bunny', name: 'Thỏ Trắng Tím', emoji: '🐰' },
  { id: 'frog', name: 'Ếch Xanh', emoji: '🐸' },
  { id: 'capybara', name: 'Capybara', emoji: '🦫' },
  { id: 'cat', name: 'Mèo Cam', emoji: '🐱' },
  { id: 'fox', name: 'Cáo Đỏ', emoji: '🦊' },
  { id: 'panda', name: 'Gấu Trúc', emoji: '🐼' },
  { id: 'shiba', name: 'Chó Shiba', emoji: '🐶' },
  { id: 'penguin', name: 'Chim Cánh Cụt', emoji: '🐧' },
  { id: 'pig', name: 'Lợn Hồng', emoji: '🐷' },
  { id: 'sheep', name: 'Cừu Bông', emoji: '🐑' },
];

const AVATAR_IDS = AVATARS.map((a) => a.id);
const AVATAR_ID_SET = new Set(AVATAR_IDS);

const LOBBY_EMOTES = [
  { id: 'wave', icon: '👋', label: 'Vẫy tay' },
  { id: 'laugh', icon: '😆', label: 'Cười' },
  { id: 'love', icon: '💖', label: 'Thả tim' },
  { id: 'think', icon: '🤔', label: 'Suy nghĩ' },
  { id: 'clap', icon: '👏', label: 'Vỗ tay' },
  { id: 'fire', icon: '🔥', label: 'Sẵn sàng' },
];

const LOBBY_EMOTE_IDS = LOBBY_EMOTES.map((e) => e.id);
const LOBBY_EMOTE_ID_SET = new Set(LOBBY_EMOTE_IDS);

function isValidAvatarId(id) {
  return typeof id === 'string' && AVATAR_ID_SET.has(id);
}

function isValidEmoteId(id) {
  return typeof id === 'string' && LOBBY_EMOTE_ID_SET.has(id);
}

function pickDefaultAvatarId(existingPlayers = []) {
  const used = new Set(
    existingPlayers
      .map((p) => p && p.avatarId)
      .filter((id) => isValidAvatarId(id)),
  );
  for (const id of AVATAR_IDS) {
    if (!used.has(id)) return id;
  }
  return AVATAR_IDS[existingPlayers.length % AVATAR_IDS.length];
}

module.exports = {
  AVATARS,
  AVATAR_IDS,
  LOBBY_EMOTES,
  LOBBY_EMOTE_IDS,
  isValidAvatarId,
  isValidEmoteId,
  pickDefaultAvatarId,
};
