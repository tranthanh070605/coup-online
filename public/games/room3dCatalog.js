(() => {
  'use strict';

  const AVATARS = [
    { id: 'bear', name: 'Gấu Nâu', emoji: '🐻', primary: '#b97b4c', secondary: '#e8c49e', accent: '#3d2415', belly: '#f0d4b6' },
    { id: 'duck', name: 'Vịt Vàng', emoji: '🐥', primary: '#f6d658', secondary: '#ff9d2e', accent: '#e07a16', belly: '#fff2b2' },
    { id: 'bunny', name: 'Thỏ Trắng Tím', emoji: '🐰', primary: '#ebe3f2', secondary: '#c8b6db', accent: '#ff99b8', belly: '#ffffff' },
    { id: 'frog', name: 'Ếch Xanh', emoji: '🐸', primary: '#8bc34a', secondary: '#dcedc8', accent: '#558b2f', belly: '#e9f4c9' },
    { id: 'capybara', name: 'Capybara', emoji: '🦫', primary: '#c5925d', secondary: '#8f5e33', accent: '#4a2e19', belly: '#d9b082' },
    { id: 'cat', name: 'Mèo Cam', emoji: '🐱', primary: '#f2a65a', secondary: '#ffffff', accent: '#d97329', belly: '#fff5e6' },
    { id: 'fox', name: 'Cáo Đỏ', emoji: '🦊', primary: '#df6b32', secondary: '#fff2e2', accent: '#3b2419', belly: '#fff5eb' },
    { id: 'panda', name: 'Gấu Trúc', emoji: '🐼', primary: '#f4f4f6', secondary: '#2f2f35', accent: '#222226', belly: '#ececf0' },
    { id: 'shiba', name: 'Chó Shiba', emoji: '🐶', primary: '#df9d52', secondary: '#fff2dc', accent: '#3b2618', belly: '#fff5e4' },
    { id: 'penguin', name: 'Chim Cánh Cụt', emoji: '🐧', primary: '#3a4a63', secondary: '#f5f7fa', accent: '#f6a623', belly: '#ffffff' },
    { id: 'pig', name: 'Lợn Hồng', emoji: '🐷', primary: '#f7b2c4', secondary: '#eb839f', accent: '#7a3346', belly: '#fcd6e0' },
    { id: 'sheep', name: 'Cừu Bông', emoji: '🐑', primary: '#f7f1e3', secondary: '#d5b99b', accent: '#4a3525', belly: '#ffffff' },
  ];

  const EMOTES = [
    { id: 'wave', icon: '👋', label: 'Vẫy tay' },
    { id: 'laugh', icon: '😆', label: 'Cười' },
    { id: 'love', icon: '💖', label: 'Thả tim' },
    { id: 'think', icon: '🤔', label: 'Suy nghĩ' },
    { id: 'clap', icon: '👏', label: 'Vỗ tay' },
    { id: 'fire', icon: '🔥', label: 'Sẵn sàng' },
  ];

  const avatarMap = new Map(AVATARS.map((a) => [a.id, a]));
  const emoteMap = new Map(EMOTES.map((e) => [e.id, e]));

  window.Room3DCatalog = {
    AVATARS,
    EMOTES,
    listAvatars: () => AVATARS.slice(),
    listEmotes: () => EMOTES.slice(),
    getAvatar: (id) => avatarMap.get(id) || AVATARS[0],
    getEmote: (id) => emoteMap.get(id) || null,
  };
})();
