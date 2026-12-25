(() => {
  'use strict';

  const CAMERA_MODES = ['seat', 'board', 'overview'];
  let cfg = {
    canvasWrap: null,
    overlayEl: null,
    onTileClick: null,
    onCameraModeChange: null,
    onFallback: null,
  };

  let scene = null;
  let active = false;
  let propsRoot = null;
  let boardGroup = null;
  let foreheadGroup = null;
  let lastState = null;
  let lastOpts = { struckIds: new Set() };
  let lastBoardSig = '';
  let lastFxId = null;
  let cameraModeIdx = 0;

  const textureCache = new Map();
  const tileMeshes = [];
  const seatCardMeshes = new Map();
  let hoveredMesh = null;

  function init(options = {}) {
    cfg = { ...cfg, ...options };
  }

  function clearTextureCache() {
    for (const tex of textureCache.values()) {
      if (tex && typeof tex.dispose === 'function') tex.dispose();
    }
    textureCache.clear();
  }

  function makeRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function buildCardCanvasTexture(THREE, animal, opts = {}) {
    const key = opts.hidden
      ? '__hidden__'
      : `${animal ? animal.id : 'none'}:${opts.struck ? 1 : 0}:${opts.mythical ? 1 : 0}`;
    if (textureCache.has(key)) return textureCache.get(key);

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 300;
    const ctx = canvas.getContext('2d');

    if (opts.hidden) {
      const grad = ctx.createLinearGradient(0, 0, 256, 300);
      grad.addColorStop(0, '#4c1d95');
      grad.addColorStop(1, '#7e22ce');
      ctx.fillStyle = grad;
      makeRoundedRect(ctx, 8, 8, 240, 284, 24);
      ctx.fill();
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 10;
      ctx.stroke();
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 168px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 128, 158);
    } else {
      ctx.fillStyle = opts.mythical ? '#f5ecff' : '#fff7e6';
      makeRoundedRect(ctx, 6, 6, 244, 288, 22);
      ctx.fill();
      ctx.strokeStyle = opts.mythical ? '#9333ea' : '#d4a656';
      ctx.lineWidth = 10;
      ctx.stroke();

      // Emoji fallback immediately visible
      ctx.font = '128px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#4a2a12';
      ctx.fillText((animal && animal.emoji) || '🐾', 128, 128);

      // Name label
      ctx.fillStyle = '#4a2a12';
      ctx.font = 'bold 30px sans-serif';
      const label = (animal && animal.name) || '';
      ctx.fillText(label.length > 14 ? `${label.slice(0, 13)}…` : label, 128, 246);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    textureCache.set(key, tex);

    // Async upgrade texture with AI sticker webp if available
    if (!opts.hidden && animal && animal.id && typeof Image !== 'undefined') {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        ctx.fillStyle = opts.mythical ? '#f5ecff' : '#fff7e6';
        makeRoundedRect(ctx, 6, 6, 244, 288, 22);
        ctx.fill();
        ctx.strokeStyle = opts.mythical ? '#9333ea' : '#d4a656';
        ctx.lineWidth = 10;
        ctx.stroke();
        ctx.drawImage(img, 32, 24, 192, 192);
        ctx.fillStyle = '#4a2a12';
        ctx.font = 'bold 30px sans-serif';
        const label = animal.name || '';
        ctx.fillText(label.length > 14 ? `${label.slice(0, 13)}…` : label, 128, 250);
        if (opts.struck) {
          ctx.fillStyle = 'rgba(30,20,40,0.45)';
          ctx.fillRect(0, 0, 256, 300);
          ctx.strokeStyle = '#dc2626';
          ctx.lineWidth = 14;
          ctx.beginPath();
          ctx.moveTo(36, 36);
          ctx.lineTo(220, 264);
          ctx.moveTo(220, 36);
          ctx.lineTo(36, 264);
          ctx.stroke();
        }
        tex.needsUpdate = true;
      };
      img.onerror = () => {};
      img.src = `/assets/animal-guess/${animal.id}.webp`;
    }

    return tex;
  }

  function ensureGroups() {
    if (!scene || !scene.ready) return false;
    const THREE = scene.getTHREE();
    const root = scene.getGamePropsGroup();
    if (!THREE || !root) return false;
    if (!propsRoot || propsRoot.parent !== root) {
      propsRoot = new THREE.Group();
      boardGroup = new THREE.Group();
      foreheadGroup = new THREE.Group();
      propsRoot.add(boardGroup);
      propsRoot.add(foreheadGroup);
      root.add(propsRoot);
    }
    return true;
  }

  function rebuildBoard(state) {
    const THREE = scene.getTHREE();
    if (!boardGroup || !THREE) return;
    const board = Array.isArray(state.board) ? state.board : [];
    const struckIds = lastOpts.struckIds instanceof Set ? lastOpts.struckIds : new Set();
    const sig = board.map((b) => `${b.id}:${struckIds.has(b.id) ? 1 : 0}`).join('|');
    if (sig === lastBoardSig && tileMeshes.length === board.length) return;
    lastBoardSig = sig;

    while (boardGroup.children.length > 0) {
      boardGroup.remove(boardGroup.children[0]);
    }
    tileMeshes.length = 0;

    if (board.length === 0) return;

    const cols = board.length <= 16 ? 8 : board.length <= 24 ? 8 : 8;
    const rows = Math.ceil(board.length / cols);
    const tileW = 0.24;
    const tileH = 0.28;
    const gapX = 0.03;
    const gapZ = 0.09;
    const totalW = cols * tileW + (cols - 1) * gapX;
    const totalD = rows * 0.22 + (rows - 1) * gapZ;

    // Wooden stand base
    const baseMat = new THREE.MeshStandardMaterial({ color: '#5c361a', roughness: 0.72 });
    const baseMesh = new THREE.Mesh(new THREE.BoxGeometry(totalW + 0.16, 0.04, totalD + 0.18), baseMat);
    baseMesh.position.set(0, 0.02, 0);
    baseMesh.receiveShadow = true;
    boardGroup.add(baseMesh);

    const tileGeo = new THREE.BoxGeometry(tileW, tileH, 0.022);
    const sideMat = new THREE.MeshStandardMaterial({ color: '#d4a656', roughness: 0.55 });

    board.forEach((animal, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = -totalW / 2 + tileW / 2 + col * (tileW + gapX);
      const z = -totalD / 2 + 0.11 + row * (0.22 + gapZ);
      const isStruck = struckIds.has(animal.id);
      const frontTex = buildCardCanvasTexture(THREE, animal, {
        struck: isStruck,
        mythical: Boolean(animal.mythical),
      });
      const frontMat = new THREE.MeshStandardMaterial({
        map: frontTex,
        roughness: 0.5,
        opacity: isStruck ? 0.5 : 1,
        transparent: isStruck,
      });
      const mesh = new THREE.Mesh(tileGeo, [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat]);
      mesh.position.set(x, tileH / 2 + 0.03, z);
      mesh.rotation.x = -0.35;
      mesh.castShadow = true;
      mesh.userData = { tileId: animal.id, tileName: animal.name, baseY: tileH / 2 + 0.03 };
      boardGroup.add(mesh);
      tileMeshes.push(mesh);
    });
  }

  function syncForeheadCards(state) {
    const THREE = scene.getTHREE();
    if (!foreheadGroup || !THREE) return;
    const players = Array.isArray(state.players) ? state.players : [];
    const activeIds = new Set(players.map((p) => p.id));

    for (const [pid, mesh] of seatCardMeshes.entries()) {
      if (!activeIds.has(pid)) {
        foreheadGroup.remove(mesh);
        seatCardMeshes.delete(pid);
      }
    }

    const cardGeo = new THREE.BoxGeometry(0.42, 0.48, 0.028);
    const sideMat = new THREE.MeshStandardMaterial({ color: '#d4a656', roughness: 0.45 });

    players.forEach((p) => {
      const tr = scene.getSeatTransform ? scene.getSeatTransform(p.id) : null;
      if (!tr || !tr.position) return;
      const hidden = Boolean(p.isSelf && !p.revealed && state.phase !== 'ROUND_END' && state.phase !== 'GAME_OVER');
      const tex = buildCardCanvasTexture(THREE, p.animal, {
        hidden,
        mythical: Boolean(p.animal && p.animal.mythical),
      });
      const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 });
      let mesh = seatCardMeshes.get(p.id);
      if (!mesh) {
        mesh = new THREE.Mesh(cardGeo, [sideMat, sideMat, sideMat, sideMat, faceMat, faceMat]);
        mesh.castShadow = true;
        foreheadGroup.add(mesh);
        seatCardMeshes.set(p.id, mesh);
      } else {
        mesh.material = [sideMat, sideMat, sideMat, sideMat, faceMat, faceMat];
      }
      mesh.position.set(tr.position.x, tr.position.y + 1.48, tr.position.z);
      mesh.userData = { baseY: tr.position.y + 1.48, phase: p.id.length };
      if (tr.rotationY !== undefined) {
        mesh.rotation.set(0, tr.rotationY, 0);
      }
    });
  }

  function syncPlayerOverlays(state) {
    if (!scene || typeof scene.updateSeatOverlay !== 'function') return;
    const players = Array.isArray(state.players) ? state.players : [];
    const askerId = state.askerId;

    players.forEach((p) => {
      if (typeof scene.setTurnHighlight === 'function') {
        scene.setTurnHighlight(p.id, p.id === askerId && state.phase !== 'GAME_OVER', '#fbbf24', 5.0);
      }
      if (typeof scene.setExpression === 'function') {
        if (p.correct) scene.setExpression(p.id, 'happy');
        else if (p.id === askerId) scene.setExpression(p.id, 'thinking');
        else scene.setExpression(p.id, 'neutral');
      }
      scene.updateSeatOverlay(p.id, (entry) => {
        if (!entry || !entry.pillWrap) return;
        let badge = entry.pillWrap.querySelector('.ag-seat-card-badge');
        if (!badge) {
          badge = document.createElement('div');
          badge.className = 'ag-seat-card-badge';
          entry.pillWrap.appendChild(badge);
        }
        const hidden = Boolean(p.isSelf && !p.revealed && state.phase !== 'ROUND_END' && state.phase !== 'GAME_OVER');
        if (hidden) {
          badge.className = 'ag-seat-card-badge hidden-self';
          badge.textContent = `❓ Bạn · ${p.totalStars || 0}★`;
        } else if (p.animal) {
          badge.className = 'ag-seat-card-badge';
          badge.textContent = `${p.animal.emoji} ${p.animal.name} · ${p.totalStars || 0}★`;
        }

        let ansBubble = entry.pillWrap.querySelector('.ag-seat-answer-bubble');
        if (p.answer && (state.phase === 'ANSWER' || state.phase === 'GUESS')) {
          if (!ansBubble) {
            ansBubble = document.createElement('div');
            entry.pillWrap.appendChild(ansBubble);
          }
          const map = { yes: ['Có ✓', 'yes'], no: ['Không ✕', 'no'], unsure: ['Không chắc ?', 'unsure'] };
          const info = map[p.answer] || ['', ''];
          ansBubble.className = `ag-seat-answer-bubble ${info[1]}`;
          ansBubble.textContent = info[0];
        } else if (ansBubble) {
          ansBubble.remove();
        }
      });
    });
  }

  function handleCanvasClick(event, raycaster, camera) {
    if (!active || !lastState || tileMeshes.length === 0) return false;
    if (lastState.phase !== 'GUESS' || lastState.askerId !== lastState.myPlayerId) return false;
    const hits = raycaster.intersectObjects(tileMeshes, false);
    if (hits.length > 0 && hits[0].object && hits[0].object.userData.tileId) {
      if (typeof cfg.onTileClick === 'function') {
        cfg.onTileClick(hits[0].object.userData.tileId);
      }
      return true;
    }
    return false;
  }

  function handleCanvasHover(event, raycaster) {
    if (!active || tileMeshes.length === 0) return;
    const hits = raycaster.intersectObjects(tileMeshes, false);
    const next = hits.length > 0 ? hits[0].object : null;
    if (hoveredMesh && hoveredMesh !== next) {
      hoveredMesh.position.y = hoveredMesh.userData.baseY;
    }
    hoveredMesh = next;
    if (hoveredMesh && lastState && lastState.phase === 'GUESS' && lastState.askerId === lastState.myPlayerId) {
      hoveredMesh.position.y = hoveredMesh.userData.baseY + 0.06;
      if (cfg.canvasWrap) cfg.canvasWrap.style.cursor = 'pointer';
    } else if (cfg.canvasWrap) {
      cfg.canvasWrap.style.cursor = '';
    }
  }

  function updateLoop(dt, elapsed) {
    for (const mesh of seatCardMeshes.values()) {
      const baseY = mesh.userData.baseY || 1.5;
      const phase = mesh.userData.phase || 0;
      mesh.position.y = baseY + Math.sin(elapsed * 2.2 + phase) * 0.035;
    }
  }

  async function activate(options = {}) {
    if (active) return true;
    const lobby3d = typeof window !== 'undefined' ? window.Lobby3D : null;
    if (!lobby3d || typeof lobby3d.getOrInitScene !== 'function') {
      if (typeof cfg.onFallback === 'function') cfg.onFallback(new Error('Lobby3D scene unavailable'));
      return false;
    }
    active = true;
    scene = lobby3d.getOrInitScene();
    if (!scene) {
      active = false;
      if (typeof cfg.onFallback === 'function') cfg.onFallback(new Error('CozyRoom3D unavailable'));
      return false;
    }

    scene.attachHost({
      canvasWrap: cfg.canvasWrap,
      overlayEl: cfg.overlayEl,
      mode: 'animal-guess',
      onCanvasClick: handleCanvasClick,
      onCanvasHover: handleCanvasHover,
      onPlayerClick: () => false,
      onCameraModeChange: (mode) => {
        if (typeof cfg.onCameraModeChange === 'function') cfg.onCameraModeChange(mode);
      },
      onFallback: (err) => {
        active = false;
        if (typeof cfg.onFallback === 'function') cfg.onFallback(err);
      },
    });

    const ok = await scene.init();
    if (!ok || !active) {
      if (!ok && typeof cfg.onFallback === 'function') {
        cfg.onFallback(new Error('WebGL initialization failed'));
      }
      return false;
    }

    scene.setTableMode('animal-guess');
    if (typeof scene.setCameraMode === 'function') {
      scene.setCameraMode(options.defaultCameraMode || 'overview');
    }
    scene.registerUpdateHook('animalGuess3d', updateLoop);
    scene.setActive(true);
    ensureGroups();
    if (lastState) syncState(lastState, lastOpts);
    return true;
  }

  function deactivate() {
    active = false;
    hoveredMesh = null;
    lastBoardSig = '';
    lastFxId = null;
    seatCardMeshes.clear();
    tileMeshes.length = 0;
    clearTextureCache();
    if (cfg.canvasWrap) cfg.canvasWrap.style.cursor = '';
    if (scene) {
      if (typeof scene.unregisterUpdateHook === 'function') {
        scene.unregisterUpdateHook('animalGuess3d');
      }
      const g = scene.getGamePropsGroup ? scene.getGamePropsGroup() : null;
      if (g) {
        while (g.children.length > 0) g.remove(g.children[0]);
      }
      propsRoot = null;
      boardGroup = null;
      foreheadGroup = null;
    }
  }

  function syncState(state, opts = {}) {
    lastState = state;
    lastOpts = { ...lastOpts, ...opts };
    if (!active || !scene || !scene.ready || !state) return;
    if (!ensureGroups()) return;
    scene.setTableMode('animal-guess');
    scene.syncPlayers(state.players || [], 'animal-guess');
    rebuildBoard(state);
    syncForeheadCards(state);
    syncPlayerOverlays(state);
  }

  function enqueueFx(fxEvents, opts = {}) {
    if (!active || !scene || !Array.isArray(fxEvents) || fxEvents.length === 0) return;
    const replayAll = Boolean(opts.replayAll);
    if (lastFxId === null && !replayAll) {
      lastFxId = fxEvents[fxEvents.length - 1].id;
      return;
    }
    const startIdx = replayAll ? 0 : fxEvents.findIndex((e) => e.id === lastFxId) + 1;
    const batch = startIdx > 0 ? fxEvents.slice(startIdx) : replayAll ? fxEvents : [];
    batch.forEach((ev) => {
      if (typeof scene.triggerReaction === 'function') {
        if (ev.type === 'answer' && ev.playerId) {
          if (ev.value === 'yes') scene.triggerReaction(ev.playerId, 'nod', 1.3);
          else if (ev.value === 'no') scene.triggerReaction(ev.playerId, 'shake', 1.3);
        } else if (ev.type === 'guess-correct' && ev.playerId) {
          scene.triggerReaction(ev.playerId, 'celebrate', 1.8);
        } else if (ev.type === 'guess-wrong' && ev.playerId) {
          scene.triggerReaction(ev.playerId, 'hit', 1.4);
        }
      }
    });
    lastFxId = fxEvents[fxEvents.length - 1].id;
  }

  function resetFx() {
    lastFxId = null;
  }

  function cycleCameraMode() {
    cameraModeIdx = (cameraModeIdx + 1) % CAMERA_MODES.length;
    const mode = CAMERA_MODES[cameraModeIdx];
    if (scene && typeof scene.setCameraMode === 'function') {
      scene.setCameraMode(mode === 'board' ? 'topdown' : mode === 'seat' ? 'pov' : 'overview');
    }
    return mode;
  }

  function getCameraMode() {
    return CAMERA_MODES[cameraModeIdx];
  }

  function adjustZoom(delta) {
    if (scene && typeof scene.adjustZoom === 'function') scene.adjustZoom(delta);
  }

  function clearFocus() {
    if (scene && typeof scene.clearFocus === 'function') scene.clearFocus();
  }

  window.AnimalGuess3D = {
    init,
    activate,
    deactivate,
    syncState,
    enqueueFx,
    resetFx,
    cycleCameraMode,
    getCameraMode,
    adjustZoom,
    clearFocus,
  };
})();
