(() => {
  'use strict';

  const CAMERA_MODES = ['pov', 'overview'];
  let cfg = {
    canvasWrap: null,
    overlayEl: null,
    onCameraModeChange: null,
    onFallback: null,
  };

  let scene = null;
  let active = false;
  let propsRoot = null;
  let decorGroup = null;
  let lastState = null;
  let lastDecorSig = '';
  let lastFxId = null;
  let cameraMode = 'pov';

  const textureCache = new Map();
  const foreheadMeshes = new Map(); // playerId -> { mesh, headGroup }

  function init(options = {}) {
    cfg = { ...cfg, ...options };
  }

  function clearTextureCache() {
    for (const tex of textureCache.values()) {
      if (tex && typeof tex.dispose === 'function') tex.dispose();
    }
    textureCache.clear();
  }

  function removeAllForeheadCards() {
    for (const entry of foreheadMeshes.values()) {
      if (entry.headGroup && entry.mesh) {
        entry.headGroup.remove(entry.mesh);
      }
      if (entry.mesh) {
        if (entry.mesh.geometry && typeof entry.mesh.geometry.dispose === 'function') {
          entry.mesh.geometry.dispose();
        }
        if (Array.isArray(entry.mesh.material)) {
          entry.mesh.material.forEach((m) => {
            if (m && typeof m.dispose === 'function') m.dispose();
          });
        }
      }
    }
    foreheadMeshes.clear();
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

  function drawCardContent(ctx, animal, img, opts = {}) {
    if (opts.hidden) {
      const grad = ctx.createLinearGradient(0, 0, 256, 300);
      grad.addColorStop(0, '#5a3219');
      grad.addColorStop(1, '#361a0a');
      ctx.fillStyle = grad;
      makeRoundedRect(ctx, 8, 8, 240, 284, 22);
      ctx.fill();
      ctx.strokeStyle = '#e5b95c';
      ctx.lineWidth = 10;
      ctx.stroke();
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 160px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 128, 158);
      return;
    }

    // Outer wooden/gold card frame matching reference screenshot
    ctx.fillStyle = '#9a6537';
    ctx.fillRect(0, 0, 256, 300);
    ctx.fillStyle = '#fff9ec';
    makeRoundedRect(ctx, 12, 12, 232, 276, 16);
    ctx.fill();
    ctx.strokeStyle = opts.mythical ? '#a855f7' : '#d4a656';
    ctx.lineWidth = 8;
    ctx.stroke();

    if (img) {
      ctx.drawImage(img, 26, 22, 204, 204);
    } else {
      ctx.font = '132px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#4a2a12';
      ctx.fillText((animal && animal.emoji) || '🐾', 128, 130);
    }

    ctx.fillStyle = '#3a1f0d';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = (animal && animal.name) || '';
    const trimmed = label.length > 14 ? `${label.slice(0, 13)}…` : label;
    ctx.fillText(trimmed, 128, 256);
  }

  function buildCardTexture(THREE, animal, opts = {}) {
    const key = opts.hidden
      ? '__hidden__'
      : `${animal ? animal.id : 'none'}:${opts.mythical ? 1 : 0}`;
    if (textureCache.has(key)) return textureCache.get(key);

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 300;
    const ctx = canvas.getContext('2d');
    drawCardContent(ctx, animal, null, opts);

    const tex = new THREE.CanvasTexture(canvas);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    textureCache.set(key, tex);

    if (!opts.hidden && animal && animal.id && typeof Image !== 'undefined') {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        drawCardContent(ctx, animal, img, opts);
        tex.needsUpdate = true;
      };
      img.onerror = () => {};
      img.src = `/assets/animal-guess/${animal.id}.webp`;
    }

    return tex;
  }

  function buildRackTileTexture(THREE) {
    const key = '__rack_q_tile__';
    if (textureCache.has(key)) return textureCache.get(key);

    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f8e6c2';
    makeRoundedRect(ctx, 4, 4, 120, 152, 12);
    ctx.fill();
    ctx.strokeStyle = '#c49448';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = '#7c4b22';
    ctx.font = 'bold 92px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 64, 84);

    const tex = new THREE.CanvasTexture(canvas);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    textureCache.set(key, tex);
    return tex;
  }

  function ensureGroups() {
    if (!scene || !scene.ready) return false;
    const THREE = scene.getTHREE();
    const root = scene.getGamePropsGroup();
    if (!THREE || !root) return false;
    if (!propsRoot || propsRoot.parent !== root) {
      propsRoot = new THREE.Group();
      decorGroup = new THREE.Group();
      propsRoot.add(decorGroup);
      root.add(propsRoot);
    }
    return true;
  }

  function createStarMedallion(THREE, tableTopY) {
    const g = new THREE.Group();
    g.position.set(0, tableTopY + 0.015, 0);

    // Cream saucer plate with red rim
    const saucer = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.42, 0.035, 32),
      new THREE.MeshStandardMaterial({ color: '#f8eed6', roughness: 0.55 }),
    );
    saucer.receiveShadow = true;
    saucer.castShadow = true;
    g.add(saucer);

    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.44, 0.022, 10, 32),
      new THREE.MeshStandardMaterial({ color: '#b94132', roughness: 0.45 }),
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.018;
    g.add(rim);

    // Red raised star pedestal + golden crown cap
    const baseStar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.28, 0.08, 6),
      new THREE.MeshStandardMaterial({ color: '#d9534f', roughness: 0.38, metalness: 0.12 }),
    );
    baseStar.position.y = 0.055;
    baseStar.castShadow = true;
    g.add(baseStar);

    const goldTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.15, 0.045, 5),
      new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.26, metalness: 0.65 }),
    );
    goldTop.position.y = 0.11;
    goldTop.rotation.y = Math.PI / 5;
    goldTop.castShadow = true;
    g.add(goldTop);

    return g;
  }

  function createWoodenRack(THREE, tileTex) {
    const rack = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({ color: '#5c2c16', roughness: 0.65, metalness: 0.06 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#d4a656', roughness: 0.35, metalness: 0.55 });
    const tileSideMat = new THREE.MeshStandardMaterial({ color: '#e5cf9e', roughness: 0.6 });
    const tileFaceMat = new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.55 });

    // Wooden tray base & lip
    const trayW = 0.96;
    const base = new THREE.Mesh(new THREE.BoxGeometry(trayW, 0.07, 0.22), woodMat);
    base.position.set(0, 0.035, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    rack.add(base);

    const frontLip = new THREE.Mesh(new THREE.BoxGeometry(trayW + 0.02, 0.09, 0.03), woodMat);
    frontLip.position.set(0, 0.05, 0.105);
    frontLip.castShadow = true;
    rack.add(frontLip);

    const goldTrim = new THREE.Mesh(new THREE.BoxGeometry(trayW + 0.03, 0.018, 0.036), trimMat);
    goldTrim.position.set(0, 0.09, 0.105);
    rack.add(goldTrim);

    // 8 upright mini '?' clue tiles in the rack
    const tileCount = 8;
    const tileGeo = new THREE.BoxGeometry(0.102, 0.16, 0.02);
    const span = trayW - 0.14;
    for (let i = 0; i < tileCount; i += 1) {
      const tx = -span / 2 + (i / (tileCount - 1)) * span;
      const tile = new THREE.Mesh(tileGeo, [
        tileSideMat,
        tileSideMat,
        tileSideMat,
        tileSideMat,
        tileFaceMat,
        tileSideMat,
      ]);
      tile.position.set(tx, 0.145, -0.02);
      tile.rotation.x = -0.22;
      tile.castShadow = true;
      rack.add(tile);
    }

    return rack;
  }

  function rebuildTableDecor(state) {
    const THREE = scene.getTHREE();
    if (!decorGroup || !THREE) return;
    const players = Array.isArray(state.players) ? state.players : [];
    const sig = players.map((p) => `${p.id}:${p.isSelf ? 1 : 0}`).join('|');
    if (sig === lastDecorSig && decorGroup.children.length > 0) return;
    lastDecorSig = sig;

    while (decorGroup.children.length > 0) {
      decorGroup.remove(decorGroup.children[0]);
    }

    let tableTopY = 0.78;
    const tileTex = buildRackTileTexture(THREE);
    players.forEach((p) => {
      const tr = scene.getSeatTransform ? scene.getSeatTransform(p.id) : null;
      if (!tr) return;
      if (typeof tr.tableTopY === 'number') tableTopY = tr.tableTopY;
      if (tr.isSelf) return;

      const rack = createWoodenRack(THREE, tileTex);
      const radiusScale = 0.9;
      rack.position.set(tr.tableEdgeX * radiusScale, tr.tableTopY, tr.tableEdgeZ * radiusScale);
      rack.rotation.y = tr.seatAngle + Math.PI;
      decorGroup.add(rack);
    });

    decorGroup.add(createStarMedallion(THREE, tableTopY));
  }

  function syncForeheadCards(state) {
    const THREE = scene.getTHREE();
    if (!THREE) return;
    const players = Array.isArray(state.players) ? state.players : [];
    const activeIds = new Set(players.map((p) => p.id));

    for (const [pid, rec] of foreheadMeshes.entries()) {
      if (!activeIds.has(pid)) {
        if (rec.headGroup && rec.mesh) rec.headGroup.remove(rec.mesh);
        foreheadMeshes.delete(pid);
      }
    }

    const sideMat = new THREE.MeshStandardMaterial({ color: '#8f5829', roughness: 0.55, metalness: 0.1 });
    const cardGeo = new THREE.BoxGeometry(0.46, 0.52, 0.032);
    const clipGeo = new THREE.BoxGeometry(0.14, 0.06, 0.055);
    const clipMat = new THREE.MeshStandardMaterial({ color: '#d4a656', roughness: 0.35, metalness: 0.55 });

    players.forEach((p) => {
      const tr = scene.getSeatTransform ? scene.getSeatTransform(p.id) : null;
      if (!tr || !tr.charObj || !tr.charObj.rig || !tr.charObj.rig.headGroup) return;

      const headGroup = tr.charObj.rig.headGroup;
      const hidden = Boolean(
        p.isSelf && !p.revealed && state.phase !== 'ROUND_END' && state.phase !== 'GAME_OVER',
      );
      const tex = buildCardTexture(THREE, p.animal, {
        hidden,
        mythical: Boolean(p.animal && p.animal.mythical),
      });
      const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.04 });
      const cardSig = hidden ? '__hidden__' : (p.animal ? p.animal.id : '__empty__');

      let rec = foreheadMeshes.get(p.id);
      if (!rec || rec.headGroup !== headGroup) {
        if (rec && rec.headGroup && rec.mesh) rec.headGroup.remove(rec.mesh);
        const group = new THREE.Group();
        group.userData.agForeheadCard = true;

        const mesh = new THREE.Mesh(cardGeo, [sideMat, sideMat, sideMat, sideMat, faceMat, faceMat]);
        mesh.castShadow = true;
        group.add(mesh);

        const clip = new THREE.Mesh(clipGeo, clipMat);
        clip.position.set(0, -0.27, 0.006);
        group.add(clip);

        // Attach to plushie headGroup so it nods & shakes naturally with the character!
        const localTopY = Math.max(0.46, (Number(tr.charObj.headTopY) || 1.15) - 0.72 + 0.16);
        group.position.set(0, localTopY, 0.08);
        group.rotation.set(-0.08, 0, 0);
        headGroup.add(group);

        rec = { mesh: group, cardMesh: mesh, headGroup, sig: cardSig };
        foreheadMeshes.set(p.id, rec);
      } else if (rec.sig !== cardSig) {
        rec.cardMesh.material = [sideMat, sideMat, sideMat, sideMat, faceMat, faceMat];
        rec.sig = cardSig;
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
        // Hide default lobby pill inside Animal Guess so we show the exact wooden/gold nameplate
        if (entry.pillEl) entry.pillEl.style.display = 'none';

        let box = entry.pillWrap.querySelector('.ag-seat-overlay');
        if (!box) {
          box = document.createElement('div');
          box.className = 'ag-seat-overlay';
          entry.pillWrap.appendChild(box);
        }

        const isAsker = p.id === askerId && state.phase !== 'ROUND_END' && state.phase !== 'GAME_OVER';
        const hidden = Boolean(
          p.isSelf && !p.revealed && state.phase !== 'ROUND_END' && state.phase !== 'GAME_OVER',
        );

        let topEl = box.querySelector('.ag-seat-pill');
        if (!topEl) {
          topEl = document.createElement('div');
          box.appendChild(topEl);
        }
        topEl.className = `ag-seat-pill${isAsker ? ' is-asker' : ''}${p.correct ? ' is-done' : ''}`;
        const icon = isAsker ? '⏱ ' : '• ';
        topEl.textContent = `${icon}${p.name}  ${p.totalStars || 0}★`;

        let subEl = box.querySelector('.ag-seat-animal');
        if (!subEl) {
          subEl = document.createElement('div');
          box.appendChild(subEl);
        }
        if (hidden) {
          subEl.className = 'ag-seat-animal is-hidden';
          subEl.textContent = '❓';
        } else if (p.animal) {
          subEl.className = 'ag-seat-animal';
          subEl.textContent = p.animal.name;
        } else {
          subEl.textContent = '';
        }

        let ansBubble = box.querySelector('.ag-seat-answer-bubble');
        if (p.answer && (state.phase === 'ANSWER' || state.phase === 'GUESS')) {
          if (!ansBubble) {
            ansBubble = document.createElement('div');
            box.appendChild(ansBubble);
          }
          const map = { yes: ['Có ✓', 'yes'], no: ['Không ✕', 'no'], unsure: ['? Không chắc', 'unsure'] };
          const info = map[p.answer] || ['', ''];
          ansBubble.className = `ag-seat-answer-bubble ${info[1]}`;
          ansBubble.textContent = info[0];
        } else if (ansBubble) {
          ansBubble.remove();
        }
      });
    });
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

    cameraMode = options.defaultCameraMode === 'overview' ? 'overview' : 'pov';
    scene.attachHost({
      canvasWrap: cfg.canvasWrap,
      overlayEl: cfg.overlayEl,
      mode: 'animal-guess',
      onCanvasClick: () => false,
      onCanvasHover: () => {},
      onPlayerClick: () => false,
      onCameraModeChange: (mode) => {
        cameraMode = mode === 'overview' ? 'overview' : 'pov';
        if (typeof cfg.onCameraModeChange === 'function') cfg.onCameraModeChange(cameraMode);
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
      scene.setCameraMode(cameraMode);
    }
    scene.setActive(true);
    ensureGroups();
    if (lastState) syncState(lastState);
    return true;
  }

  function deactivate() {
    active = false;
    lastDecorSig = '';
    lastFxId = null;
    removeAllForeheadCards();
    clearTextureCache();
    if (scene) {
      if (typeof scene.resetSeatsForLobby === 'function') {
        scene.resetSeatsForLobby();
      }
      const g = scene.getGamePropsGroup ? scene.getGamePropsGroup() : null;
      if (g) {
        while (g.children.length > 0) g.remove(g.children[0]);
      }
      propsRoot = null;
      decorGroup = null;
    }
  }

  function syncState(state) {
    lastState = state;
    if (!active || !scene || !scene.ready || !state) return;
    if (!ensureGroups()) return;
    scene.setTableMode('animal-guess');
    scene.syncPlayers(state.players || [], 'animal-guess');
    rebuildTableDecor(state);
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
          if (ev.value === 'yes') scene.triggerReaction(ev.playerId, 'nod', 1.35);
          else if (ev.value === 'no') scene.triggerReaction(ev.playerId, 'shake', 1.35);
        } else if (ev.type === 'guess-correct' && ev.playerId) {
          scene.triggerReaction(ev.playerId, 'celebrate', 1.8);
        } else if (ev.type === 'guess-wrong' && ev.playerId) {
          scene.triggerReaction(ev.playerId, 'hit', 1.4);
        }
      }
      if (typeof scene.setAutoGlanceTarget === 'function' && ev.type === 'ask' && ev.askerId) {
        scene.setAutoGlanceTarget(ev.askerId, 2000);
      }
    });
    lastFxId = fxEvents[fxEvents.length - 1].id;
  }

  function resetFx() {
    lastFxId = null;
  }

  function cycleCameraMode() {
    cameraMode = cameraMode === 'pov' ? 'overview' : 'pov';
    if (scene && typeof scene.setCameraMode === 'function') {
      scene.setCameraMode(cameraMode);
    }
    return cameraMode;
  }

  function getCameraMode() {
    return cameraMode;
  }

  function triggerEmote(playerId, emoteId) {
    if (scene && typeof scene.triggerEmote === 'function') {
      scene.triggerEmote(playerId, emoteId);
    }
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
    triggerEmote,
    adjustZoom,
    clearFocus,
  };
})();
