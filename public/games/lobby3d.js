(() => {
  'use strict';

  let emitAckFn = async () => ({ ok: false });
  let showToastFn = () => {};
  let scene3d = null;
  let initialized = false;
  let lastState = null;
  let openSheet = 'game'; // 'game' | 'avatars' | 'players' | null
  let emoteBarOpen = false;

  const els = {};

  function cacheEls() {
    els.canvasWrap = document.getElementById('lobby3d-canvas-wrap');
    els.seatOverlay = document.getElementById('lobby3d-seat-overlay');
    els.fallbackBanner = document.getElementById('lobby3d-fallback-banner');
    els.focusBar = document.getElementById('lobby3d-focus-bar');
    els.focusName = document.getElementById('lobby3d-focus-name');
    els.btnClearFocus = document.getElementById('btn-l3d-clear-focus');
    els.gameBanner = document.getElementById('lobby3d-game-banner');

    els.btnToggleCam = document.getElementById('btn-l3d-toggle-cam');
    els.btnZoomIn = document.getElementById('btn-l3d-zoom-in');
    els.btnZoomOut = document.getElementById('btn-l3d-zoom-out');

    els.sheetGame = document.getElementById('lobby3d-sheet-game');
    els.sheetAvatars = document.getElementById('lobby3d-sheet-avatars');
    els.sheetPlayers = document.getElementById('lobby3d-sheet-players');
    els.avatarGrid = document.getElementById('lobby3d-avatar-grid');

    els.btnSheetGame = document.getElementById('btn-l3d-sheet-game');
    els.btnSheetAvatars = document.getElementById('btn-l3d-sheet-avatars');
    els.btnSheetPlayers = document.getElementById('btn-l3d-sheet-players');
    els.btnCollapseSheet = document.getElementById('btn-l3d-collapse');
    els.dockPlayerBadge = document.getElementById('l3d-dock-player-count');

    els.btnEmoteToggle = document.getElementById('btn-l3d-emote');
    els.emoteBar = document.getElementById('lobby3d-emote-bar');
  }

  function updateSheetUI() {
    const map = {
      game: [els.sheetGame, els.btnSheetGame],
      avatars: [els.sheetAvatars, els.btnSheetAvatars],
      players: [els.sheetPlayers, els.btnSheetPlayers],
    };
    Object.entries(map).forEach(([key, [sheet, btn]]) => {
      const isOpen = openSheet === key;
      if (sheet) sheet.classList.toggle('hidden', !isOpen);
      if (btn) btn.classList.toggle('active', isOpen);
    });
    if (els.btnCollapseSheet) {
      els.btnCollapseSheet.textContent = openSheet ? '▼' : '▲';
      els.btnCollapseSheet.title = openSheet ? 'Thu gọn bảng để ngắm phòng 3D' : 'Mở lại bảng Chọn game';
    }
  }

  function toggleSheet(name) {
    openSheet = openSheet === name ? null : name;
    updateSheetUI();
    if (openSheet === 'avatars') renderAvatarGrid();
  }

  function renderAvatarGrid() {
    if (!els.avatarGrid || !window.Room3DCatalog) return;
    const myPlayer = lastState && Array.isArray(lastState.players)
      ? lastState.players.find((p) => p.isSelf)
      : null;
    const myAvatarId = (myPlayer && myPlayer.avatarId) || 'bear';

    els.avatarGrid.innerHTML = '';
    for (const av of window.Room3DCatalog.listAvatars()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `l3d-avatar-card${av.id === myAvatarId ? ' selected' : ''}`;
      btn.dataset.avatarId = av.id;

      const swatch = document.createElement('div');
      swatch.className = 'l3d-avatar-swatch';
      swatch.style.background = av.primary;
      swatch.textContent = av.emoji;
      btn.appendChild(swatch);

      const label = document.createElement('span');
      label.className = 'l3d-avatar-name';
      label.textContent = av.name;
      btn.appendChild(label);

      btn.addEventListener('click', async () => {
        const res = await emitAckFn('lobby:setAvatar', { avatarId: av.id });
        if (res && res.ok) {
          showToastFn(`Đã đổi sang ${av.name}!`);
        }
      });

      els.avatarGrid.appendChild(btn);
    }
  }

  function renderEmoteBar() {
    if (!els.emoteBar || !window.Room3DCatalog) return;
    els.emoteBar.innerHTML = '';
    for (const em of window.Room3DCatalog.listEmotes()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'l3d-emote-btn';
      btn.title = em.label;
      btn.setAttribute('aria-label', em.label);
      btn.textContent = em.icon;
      btn.addEventListener('click', async () => {
        emoteBarOpen = false;
        els.emoteBar.classList.add('hidden');
        await emitAckFn('lobby:emote', { emoteId: em.id });
      });
      els.emoteBar.appendChild(btn);
    }
  }

  function updateCameraButtonLabel(mode) {
    if (!els.btnToggleCam) return;
    if (mode === 'overview' || mode === 'god') {
      els.btnToggleCam.textContent = '🪑 Ngồi bàn';
      els.btnToggleCam.title = 'Quay lại góc nhìn ngồi tại ghế của bạn';
      els.btnToggleCam.classList.add('active');
    } else {
      els.btnToggleCam.textContent = '👁️ Toàn cảnh';
      els.btnToggleCam.title = 'Xem toàn cảnh cả bàn tròn và nhân vật của bạn';
      els.btnToggleCam.classList.remove('active');
    }
  }

  function handleLobbyFocusChange(player) {
    if (!els.focusBar || !els.focusName) return;
    if (player) {
      els.focusName.textContent = `Đang nhìn: ${player.name}`;
      els.focusBar.classList.remove('hidden');
    } else {
      els.focusBar.classList.add('hidden');
    }
  }

  function bindEvents() {
    if (els.btnSheetGame) els.btnSheetGame.addEventListener('click', () => toggleSheet('game'));
    if (els.btnSheetAvatars) els.btnSheetAvatars.addEventListener('click', () => toggleSheet('avatars'));
    if (els.btnSheetPlayers) els.btnSheetPlayers.addEventListener('click', () => toggleSheet('players'));
    if (els.btnCollapseSheet) {
      els.btnCollapseSheet.addEventListener('click', () => {
        openSheet = openSheet ? null : 'game';
        updateSheetUI();
      });
    }

    document.querySelectorAll('[data-l3d-close-sheet]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openSheet = null;
        updateSheetUI();
      });
    });

    if (els.btnToggleCam) {
      els.btnToggleCam.addEventListener('click', () => {
        if (scene3d) scene3d.toggleCameraMode();
      });
    }
    if (els.btnZoomIn) {
      els.btnZoomIn.addEventListener('click', () => {
        if (scene3d) scene3d.adjustZoom(1);
      });
    }
    if (els.btnZoomOut) {
      els.btnZoomOut.addEventListener('click', () => {
        if (scene3d) scene3d.adjustZoom(-1);
      });
    }
    if (els.btnClearFocus) {
      els.btnClearFocus.addEventListener('click', () => {
        if (scene3d) scene3d.clearFocus();
      });
    }

    if (els.btnEmoteToggle && els.emoteBar) {
      els.btnEmoteToggle.addEventListener('click', () => {
        emoteBarOpen = !emoteBarOpen;
        els.emoteBar.classList.toggle('hidden', !emoteBarOpen);
      });
    }
  }

  function ensureScene() {
    if (scene3d) return scene3d;
    cacheEls();
    if (!els.canvasWrap || !window.CozyRoom3D) return null;
    scene3d = new window.CozyRoom3D({
      canvasWrap: els.canvasWrap,
      overlayEl: els.seatOverlay,
      onPlayerFocusChange: handleLobbyFocusChange,
      onCameraModeChange: updateCameraButtonLabel,
      onFallback: () => {
        if (els.fallbackBanner) els.fallbackBanner.classList.remove('hidden');
      },
    });
    return scene3d;
  }

  function init(opts = {}) {
    if (initialized) return;
    initialized = true;
    emitAckFn = typeof opts.emitAck === 'function' ? opts.emitAck : emitAckFn;
    showToastFn = typeof opts.showToast === 'function' ? opts.showToast : showToastFn;

    cacheEls();
    if (!els.canvasWrap || !window.CozyRoom3D) return;

    renderEmoteBar();
    renderAvatarGrid();
    updateSheetUI();
    bindEvents();

    ensureScene();
  }

  function setActive(active) {
    const s = active ? ensureScene() : scene3d;
    if (!s) return;
    if (active) {
      if (typeof s.setGodMode === 'function') s.setGodMode(false);
      if (typeof s.attachHost === 'function') {
        s.attachHost({
          canvasWrap: els.canvasWrap,
          overlayEl: els.seatOverlay,
          mode: 'lobby',
          onPlayerClick: null,
          onPlayerFocusChange: handleLobbyFocusChange,
          onCameraModeChange: updateCameraButtonLabel,
          onFallback: () => {
            if (els.fallbackBanner) els.fallbackBanner.classList.remove('hidden');
          },
        });
      }
      if (typeof s.resetSeatsForLobby === 'function') {
        s.resetSeatsForLobby();
      }
      if (lastState && Array.isArray(lastState.players)) {
        s.syncPlayers(lastState.players, lastState.gameType || 'coup');
      }
      s.setActive(true);
    } else {
      s.setActive(false);
      emoteBarOpen = false;
      if (els.emoteBar) els.emoteBar.classList.add('hidden');
    }
  }

  function syncState(state, meta = {}) {
    lastState = state;
    if (!initialized) return;

    const plugin = meta.activePlugin;
    if (els.gameBanner) {
      els.gameBanner.textContent = plugin ? `${plugin.icon} ${plugin.name}` : 'Phòng chờ 3D';
    }
    if (els.dockPlayerBadge && state && Array.isArray(state.players)) {
      els.dockPlayerBadge.textContent = `${state.players.length}/${state.roomMaxPlayers || 12}`;
    }

    if (scene3d && state) {
      scene3d.syncPlayers(state.players || [], state.gameType || 'coup');
    }

    if (openSheet === 'avatars') {
      renderAvatarGrid();
    }
  }

  function focusPlayer(playerId) {
    openSheet = null;
    updateSheetUI();
    if (scene3d) scene3d.focusPlayer(playerId);
  }

  function onRemoteEmote(payload) {
    if (!payload || !payload.playerId || !payload.emoteId) return;
    if (scene3d) {
      scene3d.triggerEmote(payload.playerId, payload.emoteId);
    }
  }

  window.Lobby3D = {
    init,
    setActive,
    syncState,
    focusPlayer,
    onRemoteEmote,
    getScene: () => scene3d,
    getOrInitScene: () => ensureScene(),
  };
})();
