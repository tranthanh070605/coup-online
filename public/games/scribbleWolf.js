(() => {
  'use strict';

  const Shared = window.ScribbleWolfShared;
  const SW_PHASES = Shared.SW_PHASES;
  const SW_LIMITS = Shared.SW_LIMITS;

  let ctx = null;
  let latestState = null;
  let activeDrawPad = null;
  let drawPadMode = null;

  const pressedKeys = new Set();
  let keyListenersBound = false;

  function onKeyDown(e) {
    const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea') return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    pressedKeys.add(e.code);
  }

  function onKeyUp(e) {
    pressedKeys.delete(e.code);
  }

  function ensureKeyListeners(active) {
    if (typeof window === 'undefined') return;
    if (active && !keyListenersBound) {
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      keyListenersBound = true;
    } else if (!active && keyListenersBound) {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      pressedKeys.clear();
      keyListenersBound = false;
    }
  }

  function getKeyboardInput() {
    let mx = 0;
    let mz = 0;
    if (pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft')) mx -= 1;
    if (pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight')) mx += 1;
    if (pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp')) mz -= 1;
    if (pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown')) mz += 1;
    return {
      mx,
      mz,
      jump: pressedKeys.has('Space'),
      interact: pressedKeys.has('KeyE'),
    };
  }

  // Image cache: ref -> { url, bitmap?, pending?, failed? }
  const imageCache = new Map();
  const fetchQueue = [];
  let fetchInFlight = false;

  // Per-client local Mosaic filter (no server call needed)
  const mosaicRefs = new Set();
  let mosaicAll = false;

  function qs(id) {
    return typeof document !== 'undefined' ? document.getElementById(id) : null;
  }

  function createMosaicCanvas(source, blockSize = 8) {
    if (typeof document === 'undefined' || !source) return null;
    const w = source.width || source.naturalWidth || 256;
    const h = source.height || source.naturalHeight || 256;
    if (!w || !h) return null;
    const bs = Math.max(2, Math.floor(blockSize));
    const sw = Math.max(1, Math.floor(w / bs));
    const sh = Math.max(1, Math.floor(h / bs));

    const small = document.createElement('canvas');
    small.width = sw;
    small.height = sh;
    const sctx = small.getContext('2d');
    if (!sctx) return null;
    sctx.imageSmoothingEnabled = false;
    try {
      sctx.drawImage(source, 0, 0, sw, sh);
    } catch {
      return null;
    }

    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const octx = out.getContext('2d');
    if (!octx) return null;
    octx.imageSmoothingEnabled = false;
    octx.drawImage(small, 0, 0, sw, sh, 0, 0, w, h);
    return out;
  }

  function isRefMosaiced(ref) {
    if (mosaicAll) return true;
    return typeof ref === 'string' && mosaicRefs.has(ref);
  }

  function toggleMosaicRef(ref) {
    if (typeof ref !== 'string' || !ref) return false;
    if (mosaicRefs.has(ref)) {
      mosaicRefs.delete(ref);
      return false;
    }
    mosaicRefs.add(ref);
    return true;
  }

  function toggleMosaicAll() {
    mosaicAll = !mosaicAll;
    return mosaicAll;
  }

  function staticAssetUrl(ref) {
    if (typeof ref !== 'string') return '';
    if (ref.startsWith('p:')) {
      const n = Number(ref.slice(2)) || 1;
      return `/assets/scribble-wolf/presets/${Math.max(1, Math.min(8, n))}.svg`;
    }
    if (ref.startsWith('d:')) {
      const n = Number(ref.slice(2)) || 1;
      return `/assets/scribble-wolf/decals/${Math.max(1, Math.min(3, n))}.svg`;
    }
    return '';
  }

  function resolveImageUrl(ref) {
    if (typeof ref !== 'string' || !ref) return '';
    const staticUrl = staticAssetUrl(ref);
    if (staticUrl) return staticUrl;
    const entry = imageCache.get(ref);
    if (entry && entry.url) return entry.url;
    if (ref.startsWith('i:')) {
      enqueueFetch(ref);
    }
    return '';
  }

  function enqueueFetch(ref) {
    if (!ctx || !ref || !ref.startsWith('i:')) return;
    if (imageCache.has(ref) || fetchQueue.includes(ref)) return;
    imageCache.set(ref, { url: '', pending: true });
    fetchQueue.push(ref);
    drainFetchQueue();
  }

  function toBlobFromWire(raw) {
    if (!raw || typeof Blob === 'undefined') return null;
    if (raw instanceof Blob) return raw;
    if (raw instanceof ArrayBuffer) return new Blob([raw], { type: 'image/png' });
    if (ArrayBuffer.isView(raw)) {
      return new Blob([raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)], { type: 'image/png' });
    }
    if (raw && raw.type === 'Buffer' && Array.isArray(raw.data)) {
      return new Blob([new Uint8Array(raw.data)], { type: 'image/png' });
    }
    return null;
  }

  async function cacheLocalBlob(ref, blob) {
    if (!ref || !blob) return;
    const prev = imageCache.get(ref);
    if (prev && prev.url && prev.url.startsWith('blob:')) {
      // keep existing cached URL
      return;
    }
    const url = typeof URL !== 'undefined' && URL.createObjectURL ? URL.createObjectURL(blob) : '';
    let bitmap = null;
    if (typeof createImageBitmap === 'function') {
      try { bitmap = await createImageBitmap(blob); } catch {}
    }
    imageCache.set(ref, { url, bitmap, pending: false });
  }

  async function drainFetchQueue() {
    if (fetchInFlight || fetchQueue.length === 0 || !ctx) return;
    fetchInFlight = true;
    const batch = fetchQueue.splice(0, SW_LIMITS.MAX_FETCH_REFS);
    try {
      const res = await ctx.emitGameEvent('sw:fetchImages', { refs: batch });
      const map = res && res.ok && res.images ? res.images : {};
      for (const ref of batch) {
        const blob = toBlobFromWire(map[ref]);
        if (!blob) {
          imageCache.set(ref, { url: '', failed: true, pending: false });
          continue;
        }
        const url = typeof URL !== 'undefined' && URL.createObjectURL ? URL.createObjectURL(blob) : '';
        let bitmap = null;
        if (typeof createImageBitmap === 'function') {
          try { bitmap = await createImageBitmap(blob); } catch {}
        }
        imageCache.set(ref, { url, bitmap, pending: false });
      }
      if (latestState && latestState.gameType === 'scribble-wolf') {
        renderCurrentPhase(latestState);
      }
    } catch {
      for (const ref of batch) {
        imageCache.set(ref, { url: '', failed: true, pending: false });
      }
    } finally {
      fetchInFlight = false;
      if (fetchQueue.length > 0) drainFetchQueue();
    }
  }

  function applyImageElement(imgEl, ref) {
    if (!imgEl) return;
    const url = resolveImageUrl(ref);
    imgEl.src = url || staticAssetUrl('p:1');
    imgEl.classList.toggle('sw-mosaiced', isRefMosaiced(ref));
  }

  function updateMosaicButtonUI() {
    const btn = qs('sw-btn-mosaic-all');
    if (btn) {
      btn.classList.toggle('active', mosaicAll);
      btn.textContent = mosaicAll ? '🔲 Đang làm mờ' : '🔲 Mosaic';
    }
  }

  function destroyDrawPad() {
    if (activeDrawPad) {
      activeDrawPad.destroy();
      activeDrawPad = null;
      drawPadMode = null;
    }
  }

  function bindLobbyControls() {
    const bindSeg = (groupId, attr, transform) => {
      const g = qs(groupId);
      if (!g || g.dataset.swBound) return;
      g.dataset.swBound = '1';
      g.addEventListener('click', (e) => {
        const btn = e.target.closest('button');
        if (!btn || btn.disabled || !ctx) return;
        const val = transform ? transform(btn.dataset[attr]) : btn.dataset[attr];
        ctx.emitAck('lobby:updateConfig', { [attr]: val });
      });
    };

    bindSeg('sw-cfg-draw', 'drawSeconds', (v) => Number(v));
    bindSeg('sw-cfg-wolves', 'wolfCount', (v) => (v === 'auto' ? 'auto' : Number(v)));
    bindSeg('sw-cfg-chat', 'chatMode');
    bindSeg('sw-cfg-practice-role', 'practiceRole');
    bindSeg('sw-cfg-confirm', 'confirmEjects', (v) => v === 'true');
    bindSeg('sw-cfg-bomb', 'bombEnabled', (v) => v === 'true');
  }

  function bindHudControls() {
    const mosaicBtn = qs('sw-btn-mosaic-all');
    if (mosaicBtn && !mosaicBtn.dataset.swBound) {
      mosaicBtn.dataset.swBound = '1';
      mosaicBtn.addEventListener('click', () => {
        toggleMosaicAll();
        updateMosaicButtonUI();
        if (latestState) renderCurrentPhase(latestState);
      });
    }

    const endPracticeBtn = qs('sw-btn-end-practice');
    if (endPracticeBtn && !endPracticeBtn.dataset.swBound) {
      endPracticeBtn.dataset.swBound = '1';
      endPracticeBtn.addEventListener('click', () => {
        if (ctx) ctx.emitGameEvent('sw:endPractice', {});
      });
    }

    const bindClick = (id, fn) => {
      const el = qs(id);
      if (el && !el.dataset.swBound) {
        el.dataset.swBound = '1';
        el.addEventListener('click', fn);
      }
    };

    bindClick('sw-act-kill', () => ctx && ctx.emitGameEvent('sw:kill', {}));
    bindClick('sw-act-disguise', () => ctx && ctx.emitGameEvent('sw:toggleDisguise', {}));
    bindClick('sw-act-skin-open', () => openSkinPicker());
    bindClick('sw-skin-picker-close', () => {
      const m = qs('sw-skin-picker');
      if (m) m.classList.add('hidden');
    });
  }

  function openSkinPicker() {
    if (!latestState || !latestState.sw) return;
    const modal = qs('sw-skin-picker');
    const grid = qs('sw-skin-picker-grid');
    if (!modal || !grid) return;
    grid.innerHTML = '';
    const targets = latestState.sw.skinTargets || [];
    targets.forEach((t) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sw-avatar-card sw-skin-pick-btn';
      const img = document.createElement('img');
      img.alt = t.name;
      applyImageElement(img, t.avatarRef);
      img.style.width = '76px';
      img.style.height = '76px';
      img.style.objectFit = 'contain';
      const nm = document.createElement('div');
      nm.className = 'sw-avatar-name';
      nm.textContent = t.name;
      btn.appendChild(img);
      btn.appendChild(nm);
      btn.addEventListener('click', async () => {
        modal.classList.add('hidden');
        await ctx.emitGameEvent('sw:startSkinDraw', { targetPid: t.id });
      });
      grid.appendChild(btn);
    });
    modal.classList.remove('hidden');
  }

  function renderSkinDrawOverlay(state) {
    const sw = state.sw || {};
    const me = sw.me || {};
    const host = qs('sw-skin-draw-overlay');
    const padHost = qs('sw-skin-draw-host');
    if (!host || !padHost) return;
    const active = state.phase === SW_PHASES.PLAYING && me.drawingSkinUntil > (state.serverNow || Date.now());
    if (!active) {
      host.classList.add('hidden');
      if (drawPadMode === 'skin') destroyDrawPad();
      return;
    }
    host.classList.remove('hidden');
    if (!activeDrawPad || drawPadMode !== 'skin') {
      destroyDrawPad();
      if (window.ScribbleWolfDrawPad) {
        activeDrawPad = window.ScribbleWolfDrawPad.create(padHost, {
          mode: 'skin',
          size: SW_LIMITS.CANVAS_SIZE,
          referenceUrl: resolveImageUrl(me.skinTargetRef),
          referenceLabel: `Mẫu: ${me.skinTargetName || 'Nạn nhân'}`,
          doneLabel: 'Lưu Da Giả ✓',
          cancelLabel: 'Hủy',
          onCancel: () => ctx && ctx.emitGameEvent('sw:cancelSkinDraw', {}),
          onDone: async (blob) => {
            const buf = await blob.arrayBuffer();
            const res = await ctx.emitGameEvent('sw:submitDrawing', { kind: 'skin', png: buf });
            if (!res || !res.ok) throw new Error((res && res.error) || 'Lưu da giả thất bại');
            if (res.ref) await cacheLocalBlob(res.ref, blob);
          },
        });
        drawPadMode = 'skin';
      }
    }
  }

  function renderDeathDecalOverlay(state) {
    const sw = state.sw || {};
    const me = sw.me || {};
    const host = qs('sw-decal-draw-overlay');
    const padHost = qs('sw-decal-draw-host');
    if (!host || !padHost) return;
    const active = state.phase === SW_PHASES.PLAYING && !me.alive && !me.ghost && me.deathDrawUntil > 0;
    if (!active) {
      host.classList.add('hidden');
      if (drawPadMode === 'decal') destroyDrawPad();
      return;
    }
    host.classList.remove('hidden');
    if (!activeDrawPad || drawPadMode !== 'decal') {
      destroyDrawPad();
      if (window.ScribbleWolfDrawPad) {
        activeDrawPad = window.ScribbleWolfDrawPad.create(padHost, {
          mode: 'decal',
          size: SW_LIMITS.CANVAS_SIZE,
          doneLabel: 'Để lại lời trăn trối!',
          onDone: async (blob) => {
            const buf = await blob.arrayBuffer();
            const res = await ctx.emitGameEvent('sw:submitDrawing', { kind: 'decal', png: buf });
            if (!res || !res.ok) throw new Error((res && res.error) || 'Gửi lời trăn trối thất bại');
            if (res.ref) await cacheLocalBlob(res.ref, blob);
          },
        });
        drawPadMode = 'decal';
      }
    }
  }

  function renderPlayingHud(state) {
    const sw = state.sw || {};
    const me = sw.me || {};
    const now = state.serverNow || Date.now();
    const hud = qs('sw-playing-hud');
    if (!hud) return;
    hud.classList.toggle('hidden', state.phase !== SW_PHASES.PLAYING);

    const isWolf = me.role === 'wolf' && me.alive && !me.ghost;
    const wolfBar = qs('sw-wolf-actions');
    if (wolfBar) wolfBar.classList.toggle('hidden', !isWolf);

    if (isWolf) {
      const killBtn = qs('sw-act-kill');
      if (killBtn) {
        const kcd = Math.max(0, Math.ceil(((me.killCooldownUntil || 0) - now) / 1000));
        killBtn.disabled = !me.canKillNow;
        killBtn.classList.toggle('is-ready', Boolean(me.canKillNow));
        killBtn.textContent = kcd > 0 ? `🔪 Chém (${kcd}s)` : '🔪 Chém';
      }
      const skinBtn = qs('sw-act-skin-open');
      if (skinBtn) {
        const scd = Math.max(0, Math.ceil(((me.skinCooldownUntil || 0) - now) / 1000));
        skinBtn.disabled = Boolean(me.disguised) || scd > 0;
        skinBtn.textContent = scd > 0 ? `🖍️ Vẽ da (${scd}s)` : '🖍️ Vẽ da';
      }
      const disBtn = qs('sw-act-disguise');
      if (disBtn) {
        disBtn.disabled = !me.skinRef;
        disBtn.textContent = me.disguised ? '🎭 Lột da (Về gốc)' : '🎭 Mặc da giả';
      }
    }

    const ghostBadge = qs('sw-ghost-badge');
    if (ghostBadge) ghostBadge.classList.toggle('hidden', !me.ghost);

    renderSkinDrawOverlay(state);
    renderDeathDecalOverlay(state);
  }

  function renderDrawPhase(state) {
    const drawOverlay = qs('sw-phase-draw');
    const previewOverlay = qs('sw-phase-preview');
    if (previewOverlay) previewOverlay.classList.add('hidden');
    if (!drawOverlay) return;
    drawOverlay.classList.remove('hidden');

    const sw = state.sw || {};
    const me = sw.me || {};
    const progressEl = qs('sw-draw-progress');
    if (progressEl) {
      progressEl.textContent = `Đã vẽ xong: ${sw.drawDoneCount || 0}/${sw.drawTotalCount || 0}`;
    }

    const padHost = qs('sw-draw-pad-host');
    const waitBox = qs('sw-draw-wait');
    if (me.drawDone) {
      destroyDrawPad();
      if (padHost) padHost.classList.add('hidden');
      if (waitBox) {
        waitBox.classList.remove('hidden');
        renderAvatarGrid(qs('sw-draw-wait-grid'), sw.drawPlayers || [], state.hostId === state.myPlayerId);
      }
      return;
    }

    if (waitBox) waitBox.classList.add('hidden');
    if (padHost) padHost.classList.remove('hidden');

    if (!activeDrawPad || drawPadMode !== 'avatar') {
      destroyDrawPad();
      if (padHost && window.ScribbleWolfDrawPad) {
        activeDrawPad = window.ScribbleWolfDrawPad.create(padHost, {
          mode: 'avatar',
          size: SW_LIMITS.CANVAS_SIZE,
          doneLabel: 'DONE! ✓',
          onKeepOld: me.prevAvatarRef
            ? async () => {
                await ctx.emitGameEvent('sw:keepAvatar', {});
              }
            : null,
          onDone: async (blob) => {
            const buf = await blob.arrayBuffer();
            const res = await ctx.emitGameEvent('sw:submitDrawing', { kind: 'avatar', png: buf });
            if (!res || !res.ok) {
              throw new Error((res && res.error) || 'Gửi avatar thất bại');
            }
            if (res.ref) {
              await cacheLocalBlob(res.ref, blob);
            }
          },
        });
        drawPadMode = 'avatar';
      }
    }
  }

  function renderAvatarGrid(container, list, isHost) {
    if (!container) return;
    container.innerHTML = '';
    list.forEach((p) => {
      const card = document.createElement('div');
      card.className = 'sw-avatar-card';

      const imgWrap = document.createElement('div');
      imgWrap.className = 'sw-avatar-img-wrap';
      const img = document.createElement('img');
      img.alt = p.name || 'Nhân vật';
      applyImageElement(img, p.avatarRef);
      imgWrap.appendChild(img);

      const tools = document.createElement('div');
      tools.className = 'sw-avatar-tools';

      const mBtn = document.createElement('button');
      mBtn.type = 'button';
      mBtn.className = 'sw-mini-btn';
      mBtn.textContent = isRefMosaiced(p.avatarRef) ? '👁️' : '🔲';
      mBtn.title = 'Làm mờ cục bộ (chỉ màn hình bạn)';
      mBtn.addEventListener('click', () => {
        toggleMosaicRef(p.avatarRef);
        img.classList.toggle('sw-mosaiced', isRefMosaiced(p.avatarRef));
        mBtn.textContent = isRefMosaiced(p.avatarRef) ? '👁️' : '🔲';
      });
      tools.appendChild(mBtn);

      if (isHost && p.avatarRef && p.avatarRef.startsWith('i:')) {
        const hideBtn = document.createElement('button');
        hideBtn.type = 'button';
        hideBtn.className = 'sw-mini-btn sw-mini-danger';
        hideBtn.textContent = '🚫';
        hideBtn.title = 'Chủ phòng: Ẩn tranh phản cảm cho cả phòng';
        hideBtn.addEventListener('click', () => {
          if (ctx) ctx.emitGameEvent('sw:hostHideImage', { ref: p.avatarRef });
        });
        tools.appendChild(hideBtn);
      }

      imgWrap.appendChild(tools);
      card.appendChild(imgWrap);

      const nameEl = document.createElement('div');
      nameEl.className = 'sw-avatar-name';
      nameEl.textContent = p.name || 'Người chơi';
      card.appendChild(nameEl);

      const badge = document.createElement('div');
      badge.className = `sw-avatar-badge${p.drawDone ? ' is-done' : ''}`;
      badge.textContent = p.isBot ? 'BOT ✓' : p.drawDone ? 'DONE ✓' : 'Đang vẽ…';
      card.appendChild(badge);

      container.appendChild(card);
    });
  }

  function renderPreviewPhase(state) {
    destroyDrawPad();
    const drawOverlay = qs('sw-phase-draw');
    const previewOverlay = qs('sw-phase-preview');
    if (drawOverlay) drawOverlay.classList.add('hidden');
    if (!previewOverlay) return;
    previewOverlay.classList.remove('hidden');

    const sw = state.sw || {};
    const me = sw.me || {};
    const roleEl = qs('sw-role-banner');
    if (roleEl) {
      roleEl.textContent = me.role === 'wolf'
        ? '🐺 Bạn là SÓI — Hãy vẽ nhái & trà trộn!'
        : '🧑‍🎨 Bạn là NGƯỜI TỐT — Quan sát thật kỹ nét vẽ!';
      roleEl.classList.toggle('is-wolf', me.role === 'wolf');
    }
    renderAvatarGrid(qs('sw-preview-grid'), sw.drawPlayers || [], state.hostId === state.myPlayerId);
  }

  function renderCurrentPhase(state) {
    const sw = state.sw || {};
    const isHost = state.hostId === state.myPlayerId;
    const endPracticeBtn = qs('sw-btn-end-practice');
    if (endPracticeBtn) {
      endPracticeBtn.classList.toggle('hidden', !(isHost && sw.practiceMode));
    }
    updateMosaicButtonUI();

    if (state.phase === SW_PHASES.DRAW) {
      ensureKeyListeners(false);
      renderDrawPhase(state);
    } else if (state.phase === SW_PHASES.ROLE_REVEAL) {
      ensureKeyListeners(false);
      renderPreviewPhase(state);
    } else if (state.phase === SW_PHASES.PLAYING) {
      destroyDrawPad();
      const d = qs('sw-phase-draw');
      const p = qs('sw-phase-preview');
      if (d) d.classList.add('hidden');
      if (p) p.classList.add('hidden');
      ensureKeyListeners(true);
      const stage = qs('sw-stage-3d');
      if (stage && window.ScribbleWolf3D && typeof window.ScribbleWolf3D.mount === 'function') {
        window.ScribbleWolf3D.mount(stage, {
          getState: () => latestState,
          getInput: getKeyboardInput,
          sendInput: (inp) => ctx && ctx.emitRealtime && ctx.emitRealtime('sw:input', inp),
          resolveImageUrl,
          isMosaiced: isRefMosaiced,
          createMosaicCanvas,
        });
      }
      renderPlayingHud(state);
    } else {
      const hud = qs('sw-playing-hud');
      if (hud) hud.classList.add('hidden');
      const sOverlay = qs('sw-skin-draw-overlay');
      if (sOverlay) sOverlay.classList.add('hidden');
      const dOverlay = qs('sw-decal-draw-overlay');
      if (dOverlay) dOverlay.classList.add('hidden');
      ensureKeyListeners(false);
      destroyDrawPad();
      if (window.ScribbleWolf3D && typeof window.ScribbleWolf3D.unmount === 'function') {
        window.ScribbleWolf3D.unmount();
      }
    }
  }

  const plugin = {
    id: 'scribble-wolf',
    name: 'Sói Vẽ Bậy — Scribble Wolf',
    icon: '🖍️',
    minPlayers: 1,
    maxPlayers: 10,
    viewId: 'view-scribble-wolf',
    lobbyContainerId: 'lobby-config-scribble-wolf',
    rulesContentId: 'rules-content-scribble-wolf',
    rulesTabLabel: '🖍️ Sói Vẽ Bậy (1–10)',
    phaseDurationsMs: {
      DRAW: 90000,
      ROLE_REVEAL: 4000,
      MEETING_DISCUSS: 60000,
      MEETING_VOTE: 30000,
      MEETING_RESULT: 5000,
    },

    init(gameCtx) {
      ctx = gameCtx;
      bindLobbyControls();
      bindHudControls();
    },

    getStartStatus(state, isHost) {
      const count = state && Array.isArray(state.players) ? state.players.length : 0;
      if (!isHost) return { canStart: false, label: 'Chờ chủ phòng bắt đầu…' };
      if (count < 1) return { canStart: false, label: 'Cần tối thiểu 1 người chơi' };
      if (count > 10) return { canStart: false, label: 'Tối đa 10 người chơi' };
      if (count === 1) return { canStart: true, label: 'Luyện tập đơn (1 người + 5 Bot)' };
      if (count < 4) return { canStart: false, label: 'Cần ≥ 4 người (hoặc chơi 1 mình luyện tập)' };
      return { canStart: true, label: `Bắt đầu (${count} người)` };
    },

    renderLobby(state, isHost) {
      const cfg = (state && state.lobbyConfigs && state.lobbyConfigs['scribble-wolf']) || Shared.DEFAULT_CONFIG;
      const count = state && Array.isArray(state.players) ? state.players.length : 0;

      const setGroup = (groupId, attr, val) => {
        const g = qs(groupId);
        if (!g || !g.querySelectorAll) return;
        g.querySelectorAll('button').forEach((b) => {
          b.disabled = !isHost;
          b.classList.toggle('active', String(b.dataset[attr]) === String(val));
        });
      };

      setGroup('sw-cfg-draw', 'drawSeconds', cfg.drawSeconds);
      setGroup('sw-cfg-wolves', 'wolfCount', cfg.wolfCount);
      setGroup('sw-cfg-chat', 'chatMode', cfg.chatMode);
      setGroup('sw-cfg-practice-role', 'practiceRole', cfg.practiceRole);
      setGroup('sw-cfg-confirm', 'confirmEjects', cfg.confirmEjects);
      setGroup('sw-cfg-bomb', 'bombEnabled', cfg.bombEnabled);

      const practiceBlock = qs('sw-practice-role-block');
      if (practiceBlock) {
        practiceBlock.classList.toggle('hidden', count !== 1);
      }
      const wolfBlock = qs('sw-wolf-count-block');
      if (wolfBlock) {
        wolfBlock.classList.toggle('hidden', count === 1);
      }
    },

    renderGame(state) {
      latestState = state;
      bindHudControls();
      renderCurrentPhase(state);
    },

    updateTimers(state, serverOffsetMs) {
      const timerEl = qs('sw-hud-timer');
      if (!timerEl) return;
      if (!state || !state.timerEndsAt) {
        timerEl.textContent = '';
        return;
      }
      const leftMs = Math.max(0, state.timerEndsAt - (Date.now() + (serverOffsetMs || 0)));
      const sec = Math.ceil(leftMs / 1000);
      timerEl.textContent = `${sec}s`;
    },

    onRealtimeFrame(frame) {
      if (window.ScribbleWolf3D && typeof window.ScribbleWolf3D.onRealtimeFrame === 'function') {
        window.ScribbleWolf3D.onRealtimeFrame(frame);
      }
    },

    getNoteRoles() {
      return [
        { id: 'wolf', label: '🐺 Sói' },
        { id: 'good', label: '🧑‍🎨 Người tốt' },
      ];
    },

    // Helper API for tests & 3D renderer
    _mosaic: {
      isRefMosaiced,
      toggleMosaicRef,
      toggleMosaicAll,
      createMosaicCanvas,
      reset() {
        mosaicRefs.clear();
        mosaicAll = false;
      },
      getState() {
        return { mosaicAll, mosaicRefs: Array.from(mosaicRefs) };
      },
    },
    _resolveImageUrl: resolveImageUrl,
  };

  window.GameRegistry.register(plugin);
})();
