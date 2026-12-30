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
  const mobileInput = { mx: 0, mz: 0, jump: false, interact: false };
  let prevPhaseSeen = null;
  let portraitDismissed = false;

  function playSfx(name) {
    if (window.ScribbleWolfAudio && typeof window.ScribbleWolfAudio.play === 'function') {
      window.ScribbleWolfAudio.play(name);
    }
  }

  function isMobileDevice() {
    if (typeof window === 'undefined') return false;
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const touch = 'ontouchstart' in window || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
    return Boolean(coarse || (touch && Math.min(window.innerWidth, window.innerHeight) <= 900));
  }

  function updateRotateHint() {
    const overlay = qs('sw-rotate-overlay');
    if (!overlay || typeof window === 'undefined') return;
    const inGameView = Boolean(
      latestState &&
      latestState.gameType === 'scribble-wolf' &&
      latestState.phase !== SW_PHASES.LOBBY,
    );
    const portrait = window.innerHeight > window.innerWidth;
    const shouldShow = inGameView && isMobileDevice() && portrait && !portraitDismissed;
    overlay.classList.toggle('hidden', !shouldShow);
    if (!portrait && window.ScribbleWolf3D && typeof window.ScribbleWolf3D.handleResize === 'function') {
      window.ScribbleWolf3D.handleResize();
    }
  }

  async function tryLockLandscape() {
    if (typeof window === 'undefined') return;
    try {
      const view = qs('view-scribble-wolf');
      if (view && !document.fullscreenElement && typeof view.requestFullscreen === 'function') {
        await view.requestFullscreen();
      }
    } catch {}
    try {
      if (typeof screen !== 'undefined' && screen.orientation && typeof screen.orientation.lock === 'function') {
        await screen.orientation.lock('landscape');
      }
    } catch {}
    setTimeout(() => {
      if (window.ScribbleWolf3D && typeof window.ScribbleWolf3D.handleResize === 'function') {
        window.ScribbleWolf3D.handleResize();
      }
      updateRotateHint();
    }, 120);
  }

  function setSkillCooldown(btn, cdSec, smallText) {
    if (!btn) return;
    const sec = Math.max(0, Math.floor(Number(cdSec) || 0));
    const cdEl = btn.querySelector ? btn.querySelector('.sw-skill-cd') : null;
    if (cdEl) {
      cdEl.textContent = sec > 0 ? `${sec}s` : '';
    }
    btn.classList.toggle('on-cd', sec > 0);
    if (smallText !== undefined && btn.querySelector) {
      const sm = btn.querySelector('small');
      if (sm) sm.textContent = smallText;
    }
  }

  function onKeyDown(e) {
    const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea') return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (e.code === 'Space' && !pressedKeys.has('Space')) {
      playSfx('jump');
    } else if (e.code === 'KeyT' && latestState && latestState.phase === SW_PHASES.PLAYING) {
      e.preventDefault();
      toggleBubblePopover();
    } else if (e.code === 'KeyF' && latestState && latestState.phase === SW_PHASES.PLAYING) {
      handleItemButton();
    } else if (e.code === 'KeyG' && latestState && latestState.phase === SW_PHASES.PLAYING) {
      if (ctx) ctx.emitGameEvent('sw:sabotage', { kind: 'lights' });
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
      window.addEventListener('resize', updateRotateHint);
      keyListenersBound = true;
    } else if (!active && keyListenersBound) {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', updateRotateHint);
      pressedKeys.clear();
      mobileInput.mx = 0;
      mobileInput.mz = 0;
      mobileInput.jump = false;
      mobileInput.interact = false;
      keyListenersBound = false;
    }
  }

  function getKeyboardInput() {
    let mx = mobileInput.mx;
    let mz = mobileInput.mz;
    if (pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft')) mx -= 1;
    if (pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight')) mx += 1;
    if (pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp')) mz -= 1;
    if (pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown')) mz += 1;
    const clampedX = Math.max(-1, Math.min(1, mx));
    const clampedZ = Math.max(-1, Math.min(1, mz));
    return {
      mx: clampedX,
      mz: clampedZ,
      jump: pressedKeys.has('Space') || mobileInput.jump,
      interact: pressedKeys.has('KeyE') || mobileInput.interact,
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
    bindSeg('sw-cfg-items', 'itemsEnabled', (v) => v === 'true');
    bindSeg('sw-cfg-shownames', 'showNames', (v) => v === 'true');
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

    const muteBtn = qs('sw-btn-mute');
    if (muteBtn && !muteBtn.dataset.swBound) {
      muteBtn.dataset.swBound = '1';
      const syncMute = () => {
        const muted = window.ScribbleWolfAudio && window.ScribbleWolfAudio.isMuted();
        muteBtn.textContent = muted ? '🔇' : '🔊';
      };
      syncMute();
      muteBtn.addEventListener('click', () => {
        if (window.ScribbleWolfAudio) window.ScribbleWolfAudio.toggleMute();
        syncMute();
      });
    }

    // Mobile virtual joystick
    const joy = qs('sw-joystick');
    const knob = qs('sw-joystick-knob');
    if (joy && knob && !joy.dataset.swBound) {
      joy.dataset.swBound = '1';
      let joyId = null;
      const updateJoy = (ev) => {
        const rect = joy.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        const maxR = Math.max(18, rect.width * 0.36);
        let dx = ev.clientX - cx;
        let dy = ev.clientY - cy;
        const d = Math.hypot(dx, dy);
        if (d > maxR) {
          dx = (dx / d) * maxR;
          dy = (dy / d) * maxR;
        }
        mobileInput.mx = dx / maxR;
        mobileInput.mz = dy / maxR;
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
      };
      joy.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        joyId = e.pointerId;
        if (joy.setPointerCapture) { try { joy.setPointerCapture(e.pointerId); } catch {} }
        updateJoy(e);
      });
      joy.addEventListener('pointermove', (e) => {
        if (e.pointerId !== joyId) return;
        e.preventDefault();
        updateJoy(e);
      });
      const resetJoy = (e) => {
        if (e.pointerId !== joyId) return;
        joyId = null;
        mobileInput.mx = 0;
        mobileInput.mz = 0;
        knob.style.transform = 'translate(0px, 0px)';
      };
      joy.addEventListener('pointerup', resetJoy);
      joy.addEventListener('pointercancel', resetJoy);
    }

    const jumpBtn = qs('sw-act-jump');
    if (jumpBtn && !jumpBtn.dataset.swBound) {
      jumpBtn.dataset.swBound = '1';
      jumpBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        mobileInput.jump = true;
        playSfx('jump');
      });
      const rel = () => { mobileInput.jump = false; };
      jumpBtn.addEventListener('pointerup', rel);
      jumpBtn.addEventListener('pointercancel', rel);
    }

    const holdBtn = qs('sw-act-hold');
    if (holdBtn && !holdBtn.dataset.swBound) {
      holdBtn.dataset.swBound = '1';
      let holdDownAt = 0;
      holdBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        holdDownAt = Date.now();
        mobileInput.interact = true;
      });
      const rel = async () => {
        const heldMs = holdDownAt ? Date.now() - holdDownAt : 0;
        holdDownAt = 0;
        mobileInput.interact = false;
        // Quick tap triggers fetch/trace/spin taskAction when standing near a station
        if (heldMs < 320 && ctx && lastNearTaskId) {
          const res = await ctx.emitGameEvent('sw:taskAction', { taskId: lastNearTaskId });
          if (res && res.ok && res.openTrace) openTraceModal(res.taskId, res.templateId);
          else if (res && res.ok && res.openSpin) openSpinModal(res.taskId, res.spinLabel);
        }
      };
      holdBtn.addEventListener('pointerup', rel);
      holdBtn.addEventListener('pointercancel', rel);
    }

    const taskToggle = qs('sw-task-toggle');
    if (taskToggle && !taskToggle.dataset.swBound) {
      taskToggle.dataset.swBound = '1';
      taskToggle.addEventListener('click', () => {
        const panel = qs('sw-task-panel');
        if (!panel) return;
        const collapsed = panel.classList.toggle('is-collapsed');
        taskToggle.textContent = collapsed ? '▸' : '▾';
      });
    }

    const fsBtn = qs('sw-btn-fullscreen');
    if (fsBtn && !fsBtn.dataset.swBound) {
      fsBtn.dataset.swBound = '1';
      fsBtn.addEventListener('click', async () => {
        try {
          if (typeof document !== 'undefined' && !document.fullscreenElement) {
            await tryLockLandscape();
          } else if (typeof document !== 'undefined' && document.exitFullscreen) {
            await document.exitFullscreen();
          }
        } catch {}
      });
    }

    const enterLsBtn = qs('sw-btn-enter-landscape');
    if (enterLsBtn && !enterLsBtn.dataset.swBound) {
      enterLsBtn.dataset.swBound = '1';
      enterLsBtn.addEventListener('click', async () => {
        await tryLockLandscape();
        updateRotateHint();
      });
    }

    const dismissRotBtn = qs('sw-btn-dismiss-rotate');
    if (dismissRotBtn && !dismissRotBtn.dataset.swBound) {
      dismissRotBtn.dataset.swBound = '1';
      dismissRotBtn.addEventListener('click', () => {
        portraitDismissed = true;
        updateRotateHint();
      });
    }

    const viewEl = qs('view-scribble-wolf');
    if (viewEl && !viewEl.dataset.swTouchFsBound) {
      viewEl.dataset.swTouchFsBound = '1';
      viewEl.addEventListener('pointerdown', () => {
        if (isMobileDevice() && !portraitDismissed && typeof document !== 'undefined' && !document.fullscreenElement) {
          tryLockLandscape();
        }
      }, { once: true });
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
    bindClick('sw-act-sabotage', () => ctx && ctx.emitGameEvent('sw:sabotage', { kind: 'bomb' }));
    bindClick('sw-act-lights', () => ctx && ctx.emitGameEvent('sw:sabotage', { kind: 'lights' }));
    bindClick('sw-act-item', () => handleItemButton());
    bindClick('sw-act-bubble', () => toggleBubblePopover());
    bindClick('sw-bubble-close', () => closeBubblePopover());
    bindClick('sw-act-report', () => ctx && ctx.emitGameEvent('sw:report', {}));
    bindClick('sw-act-emergency', () => ctx && ctx.emitGameEvent('sw:emergency', {}));
    bindClick('sw-act-task', async () => {
      if (!ctx || !lastNearTaskId) return;
      const res = await ctx.emitGameEvent('sw:taskAction', { taskId: lastNearTaskId });
      if (res && res.ok && res.openTrace) openTraceModal(res.taskId, res.templateId);
      else if (res && res.ok && res.openSpin) openSpinModal(res.taskId, res.spinLabel);
    });
    bindClick('sw-spin-cancel', () => closeSpinModal());
    bindClick('sw-crime-scene-mosaic', () => {
      const ref = latestState && latestState.sw && latestState.sw.meeting && latestState.sw.meeting.crimeSceneRef;
      if (!ref) return;
      toggleMosaicRef(ref);
      const img = qs('sw-crime-scene-img');
      if (img) img.classList.toggle('sw-mosaiced', isRefMosaiced(ref));
      const b = qs('sw-crime-scene-mosaic');
      if (b) b.textContent = isRefMosaiced(ref) ? '👁️' : '🔲';
    });
    bindClick('sw-vote-skip', () => ctx && ctx.emitGameEvent('sw:vote', { target: 'skip' }));
    bindClick('sw-btn-restart', () => ctx && ctx.emitAck('game:restart', {}));
    bindClick('sw-skin-picker-close', () => {
      const m = qs('sw-skin-picker');
      if (m) m.classList.add('hidden');
    });
    bindClick('sw-trace-cancel', () => closeTraceModal());
    bindClick('sw-trace-clear', () => clearTraceCanvas());
    bindClick('sw-trace-submit', () => submitTraceModal());

    // Emote buttons
    if (typeof document !== 'undefined' && document.querySelectorAll) {
      document.querySelectorAll('[data-sw-emote]').forEach((btn) => {
        if (btn.dataset.swBound) return;
        btn.dataset.swBound = '1';
        btn.addEventListener('click', async () => {
          if (!ctx) return;
          const res = await ctx.emitGameEvent('sw:emote', { id: btn.dataset.swEmote });
          if (res && res.ok) playSfx('scribble');
        });
      });
    }

    // Text chat form (visible when chatMode === 'both')
    const chatForm = qs('sw-chat-form');
    if (chatForm && !chatForm.dataset.swBound) {
      chatForm.dataset.swBound = '1';
      chatForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = qs('sw-chat-input');
        if (!input || !input.value.trim() || !ctx) return;
        const text = input.value.trim().slice(0, SW_LIMITS.CHAT_MAX);
        const res = await ctx.emitGameEvent('sw:chat', { text });
        if (res && res.ok) input.value = '';
      });
    }
    const quickBox = qs('sw-quick-chats');
    if (quickBox && !quickBox.dataset.swBound) {
      quickBox.dataset.swBound = '1';
      (Shared.QUICK_CHATS || []).forEach((line) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'sw-dp-btn';
        b.textContent = line;
        b.addEventListener('click', () => ctx && ctx.emitGameEvent('sw:chat', { quick: line }));
        quickBox.appendChild(b);
      });
    }
  }

  let lastNearTaskId = null;
  let lastNearItemId = null;
  let lastHeldItem = null;
  let lastCanErase = false;
  let lastNearSwitch = false;
  let bubblePad = null;
  let summonPad = null;
  let traceState = null;
  let spinState = null;

  function displayNameFor(sw, p, idx) {
    if (sw && sw.config && sw.config.showNames) return p.name || `#${idx + 1}`;
    return p.isSelf ? `Bạn (#${idx + 1})` : `#${idx + 1}`;
  }

  function closeBubblePopover() {
    const pop = qs('sw-bubble-popover');
    if (pop) pop.classList.add('hidden');
    if (bubblePad) {
      bubblePad.destroy();
      bubblePad = null;
    }
  }

  function toggleBubblePopover() {
    const pop = qs('sw-bubble-popover');
    const host = qs('sw-bubble-pad-host');
    if (!pop || !host) return;
    if (!pop.classList.contains('hidden')) {
      closeBubblePopover();
      return;
    }
    pop.classList.remove('hidden');
    if (!bubblePad && window.ScribbleWolfDrawPad) {
      bubblePad = window.ScribbleWolfDrawPad.create(host, {
        mode: 'chat',
        width: SW_LIMITS.CHAT_CANVAS_W,
        height: SW_LIMITS.CHAT_CANVAS_H,
        doneLabel: 'Bắn thoại 💭',
        onDone: async (blob) => {
          const buf = await blob.arrayBuffer();
          const res = await ctx.emitGameEvent('sw:bubble', { png: buf });
          if (!res || !res.ok) throw new Error((res && res.error) || 'Gửi thất bại');
          if (res.ref) await cacheLocalBlob(res.ref, blob);
          closeBubblePopover();
        },
      });
    }
  }

  function closeSummonModal() {
    const ov = qs('sw-summon-overlay');
    if (ov) ov.classList.add('hidden');
    if (summonPad) {
      summonPad.destroy();
      summonPad = null;
    }
  }

  function openSummonModal() {
    const ov = qs('sw-summon-overlay');
    const host = qs('sw-summon-pad-host');
    if (!ov || !host) return;
    ov.classList.remove('hidden');
    if (summonPad) summonPad.destroy();
    if (window.ScribbleWolfDrawPad) {
      summonPad = window.ScribbleWolfDrawPad.create(host, {
        mode: 'skin',
        size: SW_LIMITS.CANVAS_SIZE,
        doneLabel: 'Triệu hồi! ✨',
        cancelLabel: 'Hủy',
        onCancel: closeSummonModal,
        onDone: async (blob) => {
          const buf = await blob.arrayBuffer();
          const res = await ctx.emitGameEvent('sw:useItem', { png: buf });
          if (!res || !res.ok) throw new Error((res && res.error) || 'Triệu hồi thất bại');
          if (res.ref) await cacheLocalBlob(res.ref, blob);
          closeSummonModal();
        },
      });
    }
  }

  async function handleItemButton() {
    if (!ctx) return;
    if (lastNearItemId) {
      const res = await ctx.emitGameEvent('sw:pickupItem', {});
      if (res && res.ok) playSfx('pickup');
      return;
    }
    if (!lastHeldItem) return;
    if (lastHeldItem === 'summon') {
      openSummonModal();
      return;
    }
    const res = await ctx.emitGameEvent('sw:useItem', {});
    if (res && res.ok) {
      playSfx(res.used === 'eraser' ? 'erase' : 'pickup');
    }
  }

  function openSpinModal(taskId, label) {
    const modal = qs('sw-spin-overlay');
    const dial = qs('sw-spin-dial');
    const knob = qs('sw-spin-knob');
    const pctEl = qs('sw-spin-pct');
    const stEl = qs('sw-spin-status');
    const title = qs('sw-spin-title');
    if (!modal || !dial) return;
    if (title) title.textContent = `💿 ${label || 'Xoay đĩa than'}`;
    if (pctEl) pctEl.textContent = '0%';
    if (stEl) stEl.textContent = '';
    spinState = { taskId, totalRad: 0, lastAng: null, startedAt: 0, dragging: false, submitting: false };
    if (knob) knob.style.transform = 'rotate(0deg) translateY(-68px)';

    if (!dial.dataset.swBound) {
      dial.dataset.swBound = '1';
      const angleAt = (ev) => {
        const r = dial.getBoundingClientRect();
        return Math.atan2(ev.clientY - (r.top + r.height * 0.5), ev.clientX - (r.left + r.width * 0.5));
      };
      const stepSpin = async (ev) => {
        if (!spinState || !spinState.dragging || spinState.submitting) return;
        const ang = angleAt(ev);
        if (spinState.lastAng !== null) {
          let d = ang - spinState.lastAng;
          while (d > Math.PI) d -= Math.PI * 2;
          while (d < -Math.PI) d += Math.PI * 2;
          spinState.totalRad += Math.abs(d);
        }
        spinState.lastAng = ang;
        const deg = (ang * 180) / Math.PI + 90;
        const knobNow = qs('sw-spin-knob');
        if (knobNow) knobNow.style.transform = `rotate(${deg}deg) translateY(-68px)`;
        const turns = spinState.totalRad / (Math.PI * 2);
        const pct = Math.min(100, Math.round((turns / SW_LIMITS.SPIN_MIN_TURNS) * 100));
        const pctNow = qs('sw-spin-pct');
        if (pctNow) pctNow.textContent = `${pct}%`;
        if (Math.random() < 0.14) playSfx('spin');
        if (turns >= SW_LIMITS.SPIN_MIN_TURNS && ctx) {
          spinState.submitting = true;
          const dur = Math.max(SW_LIMITS.SPIN_MIN_DURATION_MS, Date.now() - (spinState.startedAt || Date.now()));
          const res = await ctx.emitGameEvent('sw:submitSpin', { taskId: spinState.taskId, turns, durationMs: dur });
          if (res && res.ok) closeSpinModal();
          else {
            spinState.submitting = false;
            const statusNow = qs('sw-spin-status');
            if (statusNow) statusNow.textContent = (res && res.error) || 'Chưa hoàn thành.';
          }
        }
      };
      dial.addEventListener('pointerdown', (e) => {
        if (!spinState) return;
        e.preventDefault();
        if (dial.setPointerCapture) { try { dial.setPointerCapture(e.pointerId); } catch {} }
        if (!spinState.startedAt) spinState.startedAt = Date.now();
        spinState.dragging = true;
        spinState.lastAng = angleAt(e);
      });
      dial.addEventListener('pointermove', (e) => {
        if (!spinState || !spinState.dragging) return;
        e.preventDefault();
        stepSpin(e);
      });
      const end = () => { if (spinState) { spinState.dragging = false; spinState.lastAng = null; } };
      dial.addEventListener('pointerup', end);
      dial.addEventListener('pointercancel', end);
    }
    modal.classList.remove('hidden');
  }

  function closeSpinModal() {
    const modal = qs('sw-spin-overlay');
    if (modal) modal.classList.add('hidden');
    spinState = null;
  }

  function drawTraceTemplate(canvas, template) {
    const tctx = canvas.getContext('2d');
    if (!tctx) return;
    tctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!template || !Array.isArray(template.points)) return;
    tctx.save();
    tctx.strokeStyle = '#9ca3af';
    tctx.lineWidth = 4;
    tctx.setLineDash([8, 6]);
    tctx.beginPath();
    template.points.forEach(([nx, ny], i) => {
      const px = nx * canvas.width;
      const py = ny * canvas.height;
      if (i === 0) tctx.moveTo(px, py);
      else tctx.lineTo(px, py);
    });
    tctx.stroke();
    tctx.setLineDash([]);
    tctx.fillStyle = '#f59e0b';
    template.points.forEach(([nx, ny]) => {
      tctx.beginPath();
      tctx.arc(nx * canvas.width, ny * canvas.height, 5, 0, Math.PI * 2);
      tctx.fill();
    });
    tctx.restore();
  }

  function openTraceModal(taskId, templateId) {
    const modal = qs('sw-trace-overlay');
    const canvas = qs('sw-trace-canvas');
    const tpl = (Shared.TRACE_TEMPLATES || []).find((t) => t.id === templateId);
    if (!modal || !canvas || !tpl) return;
    const title = qs('sw-trace-title');
    if (title) title.textContent = `✍️ ${tpl.name}`;
    const stEl = qs('sw-trace-status');
    if (stEl) stEl.textContent = '';

    traceState = { taskId, template: tpl, points: [], startedAt: 0, drawing: false };
    drawTraceTemplate(canvas, tpl);

    if (!canvas.dataset.swBound) {
      canvas.dataset.swBound = '1';
      const addPt = (ev) => {
        if (!traceState) return;
        const rect = canvas.getBoundingClientRect();
        const x = (ev.clientX - rect.left) / Math.max(1, rect.width);
        const y = (ev.clientY - rect.top) / Math.max(1, rect.height);
        if (traceState.points.length < SW_LIMITS.MAX_TRACE_POINTS) {
          traceState.points.push([Number(x.toFixed(3)), Number(y.toFixed(3))]);
        }
        const tctx = canvas.getContext('2d');
        if (tctx) {
          tctx.fillStyle = '#1d4ed8';
          tctx.beginPath();
          tctx.arc(x * canvas.width, y * canvas.height, 6, 0, Math.PI * 2);
          tctx.fill();
        }
      };
      canvas.addEventListener('pointerdown', (e) => {
        if (!traceState) return;
        e.preventDefault();
        if (!traceState.startedAt) traceState.startedAt = Date.now();
        traceState.drawing = true;
        addPt(e);
      });
      canvas.addEventListener('pointermove', (e) => {
        if (!traceState || !traceState.drawing) return;
        e.preventDefault();
        addPt(e);
      });
      canvas.addEventListener('pointerup', () => { if (traceState) traceState.drawing = false; });
      canvas.addEventListener('pointercancel', () => { if (traceState) traceState.drawing = false; });
    }
    modal.classList.remove('hidden');
  }

  function clearTraceCanvas() {
    const canvas = qs('sw-trace-canvas');
    if (!traceState || !canvas) return;
    traceState.points = [];
    traceState.startedAt = 0;
    drawTraceTemplate(canvas, traceState.template);
  }

  function closeTraceModal() {
    const modal = qs('sw-trace-overlay');
    if (modal) modal.classList.add('hidden');
    traceState = null;
  }

  async function submitTraceModal() {
    if (!traceState || !ctx) return;
    const durationMs = traceState.startedAt ? Date.now() - traceState.startedAt : 0;
    const res = await ctx.emitGameEvent('sw:submitTrace', {
      taskId: traceState.taskId,
      points: traceState.points,
      durationMs,
    });
    if (res && res.ok) {
      closeTraceModal();
    } else {
      const stEl = qs('sw-trace-status');
      if (stEl) stEl.textContent = (res && res.error) || 'Chưa đạt yêu cầu.';
    }
  }

  function renderTaskPanel(state) {
    const sw = state.sw || {};
    const me = sw.me || {};
    const prog = sw.taskProgress || { pct: 0, done: 0, total: 0 };
    const fill = qs('sw-task-bar-fill');
    const lbl = qs('sw-task-bar-label');
    if (fill) fill.style.width = `${Math.round((prog.pct || 0) * 100)}%`;
    if (lbl) lbl.textContent = `Nhiệm vụ: ${Math.round((prog.pct || 0) * 100)}% (${prog.done}/${prog.total})`;

    const ul = qs('sw-task-list');
    if (ul) {
      ul.innerHTML = '';
      (me.tasks || []).forEach((t) => {
        const li = document.createElement('li');
        li.className = t.done ? 'is-done' : '';
        let prefix = t.done ? '✅ ' : '⬜ ';
        if (t.type === 'fetch' && !t.done && t.step === 1) prefix = '📦 ';
        if (t.fake) prefix = '🎭 ';
        li.textContent = `${prefix}${t.label}`;
        ul.appendChild(li);
      });
    }
  }

  function renderMeetingPhase(state) {
    const overlay = qs('sw-meeting-overlay');
    if (!overlay) return;
    overlay.classList.remove('hidden');

    const sw = state.sw || {};
    const me = sw.me || {};
    const meeting = sw.meeting;
    if (!meeting) return;

    const title = qs('sw-meeting-title');
    if (title) {
      title.textContent = meeting.reason === 'report' ? '📣 Báo cáo phát hiện xác!' : '🔔 Họp khẩn cấp!';
    }
    const badge = qs('sw-meeting-phase-badge');
    if (badge) {
      badge.textContent =
        state.phase === SW_PHASES.MEETING_DISCUSS ? 'Thảo luận'
          : state.phase === SW_PHASES.MEETING_VOTE ? 'Bỏ phiếu'
            : 'Kết quả';
    }

    const resEl = qs('sw-meeting-result');
    if (resEl) {
      if (state.phase === SW_PHASES.MEETING_RESULT && meeting.result) {
        resEl.classList.remove('hidden');
        const r = meeting.result;
        if (r.tie) resEl.textContent = '⚖️ Hòa phiếu — Không ai bị loại!';
        else if (r.skipped || !r.ejectedName) resEl.textContent = '⏭️ Bỏ qua — Không ai bị loại!';
        else {
          resEl.textContent = r.ejectedRole
            ? `🚪 ${r.ejectedName} bị loại! Vai: ${r.ejectedRole === 'wolf' ? '🐺 SÓI' : '🧑‍🎨 Người tốt'}`
            : `🚪 ${r.ejectedName} đã bị loại khỏi bàn!`;
        }
      } else {
        resEl.classList.add('hidden');
      }
    }

    const isVoting = state.phase === SW_PHASES.MEETING_VOTE && me.alive && !me.ghost && !meeting.myVote;
    const skipBtn = qs('sw-vote-skip');
    if (skipBtn) skipBtn.classList.toggle('hidden', !isVoting);

    const csBox = qs('sw-crime-scene-box');
    const csImg = qs('sw-crime-scene-img');
    const csBtn = qs('sw-crime-scene-mosaic');
    if (csBox && csImg) {
      if (meeting.reason === 'report' && meeting.crimeSceneRef) {
        csBox.classList.remove('hidden');
        applyImageElement(csImg, meeting.crimeSceneRef);
        if (csBtn) csBtn.textContent = isRefMosaiced(meeting.crimeSceneRef) ? '👁️' : '🔲';
      } else {
        csBox.classList.add('hidden');
      }
    }

    const playersBox = qs('sw-meeting-players');
    if (playersBox) {
      playersBox.innerHTML = '';
      (meeting.participants || []).forEach((p, idx) => {
        const card = document.createElement('div');
        card.className = `sw-mp-card${p.alive ? '' : ' is-dead'}`;
        const label = displayNameFor(sw, p, idx);
        const img = document.createElement('img');
        img.alt = label;
        applyImageElement(img, p.avatarRef);
        const nm = document.createElement('div');
        nm.className = 'sw-mp-name';
        const votedMark = (meeting.votedIds || []).includes(p.id) ? ' ✅' : '';
        nm.textContent = `${label}${votedMark}`;
        card.appendChild(img);
        card.appendChild(nm);

        if (isVoting && p.alive && !p.isSelf) {
          const vb = document.createElement('button');
          vb.type = 'button';
          vb.className = 'sw-mp-vote-btn';
          vb.textContent = 'Bỏ phiếu';
          vb.addEventListener('click', () => ctx && ctx.emitGameEvent('sw:vote', { target: p.id }));
          card.appendChild(vb);
        }
        playersBox.appendChild(card);
      });
    }

    const nameOf = {};
    (meeting.participants || []).forEach((p, idx) => {
      nameOf[p.id] = displayNameFor(sw, p, idx);
    });

    const msgBox = qs('sw-meeting-messages');
    if (msgBox) {
      msgBox.innerHTML = '';
      (meeting.messages || []).forEach((m) => {
        const row = document.createElement('div');
        row.className = 'sw-msg-bubble';
        const av = document.createElement('img');
        av.className = 'sw-msg-av';
        const shownSender = (sw.config && sw.config.showNames) ? (m.senderName || 'Ẩn danh') : (nameOf[m.senderId] || 'Ẩn danh');
        av.alt = shownSender;
        applyImageElement(av, m.avatarRef);
        const content = document.createElement('div');
        content.className = 'sw-msg-content';
        const sender = document.createElement('div');
        sender.className = 'sw-msg-sender';
        sender.textContent = shownSender;
        content.appendChild(sender);
        if (m.kind === 'image' && m.imageRef) {
          const img = document.createElement('img');
          img.className = 'sw-msg-img';
          img.alt = 'Tin viết tay';
          applyImageElement(img, m.imageRef);
          content.appendChild(img);

          const mBtn = document.createElement('button');
          mBtn.type = 'button';
          mBtn.className = 'sw-mini-btn';
          mBtn.style.position = 'absolute';
          mBtn.style.top = '4px';
          mBtn.style.right = '4px';
          mBtn.textContent = isRefMosaiced(m.imageRef) ? '👁️' : '🔲';
          mBtn.title = 'Làm mờ cục bộ';
          mBtn.addEventListener('click', () => {
            toggleMosaicRef(m.imageRef);
            img.classList.toggle('sw-mosaiced', isRefMosaiced(m.imageRef));
            mBtn.textContent = isRefMosaiced(m.imageRef) ? '👁️' : '🔲';
          });
          row.appendChild(mBtn);
        } else {
          const txt = document.createElement('div');
          txt.className = 'sw-msg-text';
          txt.textContent = m.text || '';
          content.appendChild(txt);
        }
        row.appendChild(av);
        row.appendChild(content);
        msgBox.appendChild(row);
      });
      msgBox.scrollTop = msgBox.scrollHeight;
    }

    const canChat = (state.phase === SW_PHASES.MEETING_DISCUSS || state.phase === SW_PHASES.MEETING_VOTE) && me.alive && !me.ghost;
    const padHost = qs('sw-chat-pad-host');
    if (padHost) {
      padHost.classList.toggle('hidden', !canChat);
      if (canChat && (!activeDrawPad || drawPadMode !== 'chat')) {
        destroyDrawPad();
        if (window.ScribbleWolfDrawPad) {
          activeDrawPad = window.ScribbleWolfDrawPad.create(padHost, {
            mode: 'chat',
            width: SW_LIMITS.CHAT_CANVAS_W,
            height: SW_LIMITS.CHAT_CANVAS_H,
            doneLabel: 'Gửi nét vẽ ✉️',
            onDone: async (blob) => {
              const buf = await blob.arrayBuffer();
              const res = await ctx.emitGameEvent('sw:chat', { png: buf });
              if (!res || !res.ok) throw new Error((res && res.error) || 'Gửi thất bại');
              if (res.ref) await cacheLocalBlob(res.ref, blob);
            },
          });
          drawPadMode = 'chat';
        }
      } else if (!canChat && drawPadMode === 'chat') {
        destroyDrawPad();
      }
    }

    const textBox = qs('sw-chat-text-box');
    if (textBox) {
      const allowText = canChat && sw.config && sw.config.chatMode === 'both';
      textBox.classList.toggle('hidden', !allowText);
    }
  }

  function renderGameOverPhase(state) {
    const ov = qs('sw-gameover-overlay');
    if (!ov) return;
    ov.classList.remove('hidden');
    const sw = state.sw || {};
    const win = sw.winner || { team: 'good', reason: '' };
    const banner = qs('sw-gameover-banner');
    if (banner) {
      banner.textContent = win.team === 'wolf' ? '🐺 PHE SÓI CHIẾN THẮNG!' : '🧑‍🎨 PHE NGƯỜI TỐT CHIẾN THẮNG!';
      banner.classList.toggle('is-wolf', win.team === 'wolf');
    }
    const reason = qs('sw-gameover-reason');
    if (reason) reason.textContent = win.reason || '';

    const rolesGrid = qs('sw-gameover-roles');
    if (rolesGrid) {
      rolesGrid.innerHTML = '';
      const avMap = {};
      (sw.drawPlayers || []).forEach((p) => { avMap[p.id] = p.avatarRef; });
      (sw.revealedRoles || []).forEach((r) => {
        const card = document.createElement('div');
        card.className = 'sw-avatar-card';
        const img = document.createElement('img');
        img.style.width = '72px';
        img.style.height = '72px';
        img.style.objectFit = 'contain';
        applyImageElement(img, avMap[r.id] || 'p:1');
        const nm = document.createElement('div');
        nm.className = 'sw-avatar-name';
        nm.textContent = r.name;
        const bd = document.createElement('div');
        bd.className = 'sw-avatar-badge';
        bd.textContent = r.role === 'wolf' ? '🐺 SÓI' : '🧑‍🎨 Người tốt';
        card.appendChild(img);
        card.appendChild(nm);
        card.appendChild(bd);
        rolesGrid.appendChild(card);
      });
    }

    const isHost = state.hostId === state.myPlayerId;
    const restartBtn = qs('sw-btn-restart');
    const waitEl = qs('sw-gameover-wait');
    if (restartBtn) restartBtn.classList.toggle('hidden', !isHost);
    if (waitEl) waitEl.classList.toggle('hidden', isHost);
  }

  function openSkinPicker() {
    if (!latestState || !latestState.sw) return;
    const modal = qs('sw-skin-picker');
    const grid = qs('sw-skin-picker-grid');
    if (!modal || !grid) return;
    grid.innerHTML = '';
    const targets = latestState.sw.skinTargets || [];
    const showNames = Boolean(latestState.sw.config && latestState.sw.config.showNames);
    targets.forEach((t, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sw-avatar-card sw-skin-pick-btn';
      const label = showNames ? t.name : `#${idx + 1}`;
      const img = document.createElement('img');
      img.alt = label;
      applyImageElement(img, t.avatarRef);
      img.style.width = '76px';
      img.style.height = '76px';
      img.style.objectFit = 'contain';
      const nm = document.createElement('div');
      nm.className = 'sw-avatar-name';
      nm.textContent = label;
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
    const skillCluster = qs('sw-skill-cluster');
    if (skillCluster) skillCluster.classList.toggle('sw-is-wolf', isWolf);

    if (isWolf) {
      const killBtn = qs('sw-act-kill');
      if (killBtn) {
        const kcd = Math.max(0, Math.ceil(((me.killCooldownUntil || 0) - now) / 1000));
        killBtn.disabled = !me.canKillNow;
        killBtn.classList.toggle('is-ready', Boolean(me.canKillNow));
        setSkillCooldown(killBtn, kcd, 'Chém');
      }
      const skinBtn = qs('sw-act-skin-open');
      if (skinBtn) {
        const scd = Math.max(0, Math.ceil(((me.skinCooldownUntil || 0) - now) / 1000));
        skinBtn.disabled = Boolean(me.disguised) || scd > 0;
        setSkillCooldown(skinBtn, scd, 'Vẽ da');
      }
      const disBtn = qs('sw-act-disguise');
      if (disBtn) {
        disBtn.disabled = !me.skinRef;
        setSkillCooldown(disBtn, 0, me.disguised ? 'Về gốc' : 'Mặc da');
      }
    }

    const ghostBadge = qs('sw-ghost-badge');
    if (ghostBadge) ghostBadge.classList.toggle('hidden', !me.ghost);

    updateBombBanner(state, 0);
    drawMinimap(performance.now());

    const repBtn = qs('sw-act-report');
    if (repBtn) {
      repBtn.disabled = !sw.canReport;
      repBtn.classList.toggle('is-ready', Boolean(sw.canReport));
    }
    const emgBtn = qs('sw-act-emergency');
    if (emgBtn) {
      emgBtn.disabled = !sw.canEmergency;
    }
    const sabBtn = qs('sw-act-sabotage');
    if (sabBtn && isWolf) {
      const scd = Math.max(0, Math.ceil(((me.sabotageCooldownUntil || 0) - now) / 1000));
      const busy = Boolean(sw.bomb) || (sw.lightsOutEndsAt || 0) > now;
      sabBtn.disabled = !sw.config.bombEnabled || busy || scd > 0;
      setSkillCooldown(sabBtn, scd, 'Bom');
    }
    const lightsBtn = qs('sw-act-lights');
    if (lightsBtn && isWolf) {
      const scd = Math.max(0, Math.ceil(((me.sabotageCooldownUntil || 0) - now) / 1000));
      const busy = Boolean(sw.bomb) || (sw.lightsOutEndsAt || 0) > now;
      lightsBtn.disabled = busy || scd > 0;
      setSkillCooldown(lightsBtn, scd, 'Đèn');
    }
    updateLightsBanner(state, 0);
    updateBuffsPill(state, 0);
    lastHeldItem = me.item || null;
    updateItemButton();

    renderTaskPanel(state);
    renderSkinDrawOverlay(state);
    renderDeathDecalOverlay(state);
  }

  function updateItemButton() {
    const btn = qs('sw-act-item');
    if (!btn) return;
    const itemMeta = lastHeldItem && Shared.SW_ITEMS ? Shared.SW_ITEMS[lastHeldItem] : null;
    if (lastNearItemId) {
      btn.classList.remove('hidden');
      btn.disabled = false;
      btn.classList.add('is-ready');
      const ico = btn.querySelector('.sw-ico');
      const sm = btn.querySelector('small');
      if (ico) ico.textContent = '🎁';
      if (sm) sm.textContent = 'Nhặt';
      return;
    }
    if (itemMeta) {
      btn.classList.remove('hidden');
      const disabled = lastHeldItem === 'eraser' && !lastCanErase;
      btn.disabled = disabled;
      btn.classList.toggle('is-ready', !disabled);
      const ico = btn.querySelector('.sw-ico');
      const sm = btn.querySelector('small');
      if (ico) ico.textContent = itemMeta.icon;
      if (sm) sm.textContent = itemMeta.short;
      return;
    }
    btn.classList.add('hidden');
  }

  function updateLightsBanner(state, serverOffsetMs) {
    const el = qs('sw-lights-banner');
    if (!el) return;
    const sw = state && state.sw;
    const end = sw && sw.lightsOutEndsAt ? sw.lightsOutEndsAt : 0;
    const leftSec = Math.max(0, Math.ceil((end - (Date.now() + (serverOffsetMs || 0))) / 1000));
    if (!sw || state.phase !== SW_PHASES.PLAYING || leftSec <= 0) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    const secEl = qs('sw-lights-sec');
    if (secEl) secEl.textContent = `💡 ${leftSec}s`;
  }

  function updateBuffsPill(state, serverOffsetMs) {
    const el = qs('sw-buffs-pill');
    if (!el) return;
    const me = state && state.sw && state.sw.me;
    if (!me || state.phase !== SW_PHASES.PLAYING) {
      el.classList.add('hidden');
      return;
    }
    const now = Date.now() + (serverOffsetMs || 0);
    const parts = [];
    if (me.magnifierUntil > now) parts.push(`🔍 ${Math.ceil((me.magnifierUntil - now) / 1000)}s`);
    if (me.speedUntil > now) parts.push(`⚡ ${Math.ceil((me.speedUntil - now) / 1000)}s`);
    if (parts.length === 0) el.classList.add('hidden');
    else {
      el.classList.remove('hidden');
      el.textContent = parts.join(' · ');
    }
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
    const showNames = Boolean(latestState && latestState.sw && latestState.sw.config && latestState.sw.config.showNames);
    list.forEach((p, idx) => {
      const card = document.createElement('div');
      card.className = 'sw-avatar-card';

      const shownName = showNames ? (p.name || `#${idx + 1}`) : (p.isSelf ? `Bạn (#${idx + 1})` : `#${idx + 1}`);
      const imgWrap = document.createElement('div');
      imgWrap.className = 'sw-avatar-img-wrap';
      const img = document.createElement('img');
      img.alt = shownName;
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
      nameEl.textContent = shownName;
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

  let minimapBaseCanvas = null;
  let lastBombTickSec = -1;
  let latestServerOffsetMs = 0;

  function ensureMinimapBase(w, h) {
    if (minimapBaseCanvas && minimapBaseCanvas.width === w && minimapBaseCanvas.height === h) {
      return minimapBaseCanvas;
    }
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const bctx = c.getContext('2d');
    if (!bctx) return null;
    const map = Shared.SW_MAP_DESK;
    const toX = (wx) => ((wx + map.halfW) / map.width) * w;
    const toY = (wz) => ((wz + map.halfD) / map.depth) * h;

    // Warm tabletop base
    bctx.fillStyle = '#e6d3b3';
    bctx.fillRect(0, 0, w, h);
    bctx.strokeStyle = '#6b4423';
    bctx.lineWidth = 3;
    bctx.strokeRect(1.5, 1.5, w - 3, h - 3);

    // Center plate (meeting zone)
    bctx.fillStyle = '#fefce8';
    bctx.strokeStyle = '#3b82f6';
    bctx.lineWidth = 1.5;
    bctx.beginPath();
    bctx.arc(toX(map.plateZone.x), toY(map.plateZone.z), (map.plateZone.r / map.width) * w, 0, Math.PI * 2);
    bctx.fill();
    bctx.stroke();

    // Blockers: tall brown, low light-blue
    map.blockers.forEach((b) => {
      const isLow = b.h < SW_LIMITS.LOW_OBSTACLE_MAX_H;
      bctx.fillStyle = isLow ? '#93c5fd' : '#785a3c';
      if (b.type === 'circle') {
        bctx.beginPath();
        bctx.arc(toX(b.x), toY(b.z), Math.max(2, (b.r / map.width) * w), 0, Math.PI * 2);
        bctx.fill();
      } else {
        const bw = (b.w / map.width) * w;
        const bh = (b.d / map.depth) * h;
        bctx.fillRect(toX(b.x) - bw * 0.5, toY(b.z) - bh * 0.5, bw, bh);
      }
    });

    minimapBaseCanvas = c;
    return c;
  }

  /**
   * Draw self-only minimap: ONLY local player dot (NO other players/bots),
   * own unfinished tasks, and active bomb marker + center countdown.
   */
  function drawMinimap(nowMs) {
    const canvas = qs('sw-minimap');
    if (!canvas || typeof canvas.getContext !== 'function') return;
    if (!latestState || latestState.phase !== SW_PHASES.PLAYING) return;
    const mctx = canvas.getContext('2d');
    if (!mctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const base = ensureMinimapBase(w, h);
    mctx.clearRect(0, 0, w, h);
    if (base) mctx.drawImage(base, 0, 0);

    const map = Shared.SW_MAP_DESK;
    const toX = (wx) => ((wx + map.halfW) / map.width) * w;
    const toY = (wz) => ((wz + map.halfD) / map.depth) * h;
    const tSec = (nowMs || 0) / 1000;
    const sw = latestState.sw || {};
    const me = sw.me || {};

    // Local player position (smooth from 3D predictor if mounted)
    const lp = window.ScribbleWolf3D && typeof window.ScribbleWolf3D.getLocalPos === 'function'
      ? window.ScribbleWolf3D.getLocalPos()
      : { x: me.x || 0, z: me.z || 0 };
    const px = toX(lp.x);
    const py = toY(lp.z);

    // 1. Own unfinished tasks (yellow = pick/hold/trace, green = fetch drop-off)
    const tasks = Array.isArray(me.tasks) ? me.tasks : [];
    tasks.forEach((t) => {
      if (t.done) return;
      const isDrop = t.type === 'fetch' && t.step === 1;
      const stId = isDrop ? t.dropStationId : t.stationId;
      const st = map.stations.find((s) => s.id === stId);
      if (!st) return;
      const tx = toX(st.x);
      const ty = toY(st.z);
      const pulse = 4.2 + Math.sin(tSec * 5) * 1.4;
      mctx.strokeStyle = isDrop ? '#16a34a' : '#ca8a04';
      mctx.lineWidth = 1.5;
      mctx.beginPath();
      mctx.arc(tx, ty, pulse, 0, Math.PI * 2);
      mctx.stroke();

      mctx.fillStyle = isDrop ? '#22c55e' : '#facc15';
      mctx.strokeStyle = '#1b1b1f';
      mctx.lineWidth = 1.2;
      mctx.beginPath();
      mctx.arc(tx, ty, 3.3, 0, Math.PI * 2);
      mctx.fill();
      mctx.stroke();
    });

    // 2. Active lamp switch beacon when lights are out
    if ((sw.lightsOutEndsAt || 0) > Date.now() + latestServerOffsetMs && map.lampSwitch) {
      const lx = toX(map.lampSwitch.x);
      const ly = toY(map.lampSwitch.z);
      mctx.save();
      mctx.strokeStyle = 'rgba(245, 158, 11, 0.9)';
      mctx.lineWidth = 1.5;
      mctx.setLineDash([4, 3]);
      mctx.beginPath();
      mctx.moveTo(px, py);
      mctx.lineTo(lx, ly);
      mctx.stroke();
      mctx.restore();

      const wave = 5 + ((tSec * 12) % 8);
      mctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
      mctx.lineWidth = 1.6;
      mctx.beginPath();
      mctx.arc(lx, ly, wave, 0, Math.PI * 2);
      mctx.stroke();

      mctx.fillStyle = '#facc15';
      mctx.strokeStyle = '#1b1b1f';
      mctx.lineWidth = 1.4;
      mctx.beginPath();
      mctx.arc(lx, ly, 4.2, 0, Math.PI * 2);
      mctx.fill();
      mctx.stroke();
    }

    // 3. Active bomb marker + dashed guide line + center countdown inside minimap
    if (sw.bomb) {
      const bx = toX(sw.bomb.x);
      const by = toY(sw.bomb.z);
      mctx.save();
      mctx.strokeStyle = 'rgba(220, 38, 38, 0.85)';
      mctx.lineWidth = 1.5;
      mctx.setLineDash([4, 3]);
      mctx.beginPath();
      mctx.moveTo(px, py);
      mctx.lineTo(bx, by);
      mctx.stroke();
      mctx.restore();

      const wave = 5 + ((tSec * 14) % 9);
      mctx.strokeStyle = 'rgba(220, 38, 38, 0.75)';
      mctx.lineWidth = 1.8;
      mctx.beginPath();
      mctx.arc(bx, by, wave, 0, Math.PI * 2);
      mctx.stroke();

      mctx.fillStyle = '#dc2626';
      mctx.strokeStyle = '#ffffff';
      mctx.lineWidth = 1.6;
      mctx.beginPath();
      mctx.arc(bx, by, 4.4, 0, Math.PI * 2);
      mctx.fill();
      mctx.stroke();

      const leftSec = Math.max(0, Math.ceil((sw.bomb.endsAt - (Date.now() + latestServerOffsetMs)) / 1000));
      mctx.save();
      mctx.font = '900 18px system-ui, sans-serif';
      mctx.textAlign = 'center';
      mctx.textBaseline = 'middle';
      mctx.fillStyle = 'rgba(185, 28, 28, 0.82)';
      mctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      mctx.lineWidth = 3;
      const txt = `${leftSec}s`;
      mctx.strokeText(txt, w * 0.5, h * 0.5);
      mctx.fillText(txt, w * 0.5, h * 0.5);
      mctx.restore();
    }

    // 3. ONLY local player dot (never draw any other player or bot)
    mctx.fillStyle = '#2563eb';
    mctx.strokeStyle = '#ffffff';
    mctx.lineWidth = 2;
    mctx.beginPath();
    mctx.arc(px, py, 4.6, 0, Math.PI * 2);
    mctx.fill();
    mctx.stroke();
  }

  function updateBombBanner(state, serverOffsetMs) {
    const bombBanner = qs('sw-bomb-banner');
    if (!bombBanner) return;
    const sw = state && state.sw;
    if (!sw || !sw.bomb || state.phase !== SW_PHASES.PLAYING) {
      bombBanner.classList.add('hidden');
      bombBanner.classList.remove('is-urgent');
      lastBombTickSec = -1;
      return;
    }
    const leftSec = Math.max(0, Math.ceil((sw.bomb.endsAt - (Date.now() + (serverOffsetMs || 0))) / 1000));
    const secEl = qs('sw-bomb-sec');
    const locEl = qs('sw-bomb-loc');
    if (secEl) secEl.textContent = `💣 ${leftSec}s`;
    if (locEl) locEl.textContent = `Gỡ tại ${sw.bomb.label} — Giữ E!`;
    if (!secEl && !locEl) {
      bombBanner.textContent = `💣 ${leftSec}s — Gỡ tại ${sw.bomb.label} (Giữ E!)`;
    }
    bombBanner.classList.remove('hidden');
    bombBanner.classList.toggle('is-urgent', leftSec <= 10);
    if (leftSec <= 10 && leftSec > 0 && leftSec !== lastBombTickSec) {
      lastBombTickSec = leftSec;
      playSfx('tick');
    }
  }

  function renderCurrentPhase(state) {
    const sw = state.sw || {};
    const isHost = state.hostId === state.myPlayerId;
    const endPracticeBtn = qs('sw-btn-end-practice');
    if (endPracticeBtn) {
      endPracticeBtn.classList.toggle('hidden', !(isHost && sw.practiceMode));
    }
    updateMosaicButtonUI();

    if (prevPhaseSeen !== state.phase) {
      if (state.phase === SW_PHASES.MEETING_DISCUSS) playSfx('bell');
      else if (state.phase === SW_PHASES.GAME_OVER) {
        const winTeam = sw.winner && sw.winner.team;
        const myRole = sw.me && sw.me.role;
        playSfx(winTeam === myRole ? 'win' : 'lose');
      } else if (state.phase === SW_PHASES.PLAYING) {
        tryLockLandscape();
      }
      prevPhaseSeen = state.phase;
    }
    updateRotateHint();

    const hideOverlays = (except) => {
      ['sw-phase-draw', 'sw-phase-preview', 'sw-playing-hud', 'sw-skin-draw-overlay', 'sw-decal-draw-overlay', 'sw-trace-overlay', 'sw-meeting-overlay', 'sw-gameover-overlay'].forEach((id) => {
        if (except && except.includes(id)) return;
        const el = qs(id);
        if (el) el.classList.add('hidden');
      });
    };

    if (state.phase === SW_PHASES.DRAW) {
      hideOverlays(['sw-phase-draw']);
      ensureKeyListeners(false);
      renderDrawPhase(state);
    } else if (state.phase === SW_PHASES.ROLE_REVEAL) {
      hideOverlays(['sw-phase-preview']);
      ensureKeyListeners(false);
      renderPreviewPhase(state);
    } else if (state.phase === SW_PHASES.PLAYING) {
      if (drawPadMode !== 'skin' && drawPadMode !== 'decal') destroyDrawPad();
      hideOverlays(['sw-playing-hud', 'sw-skin-draw-overlay', 'sw-decal-draw-overlay', 'sw-trace-overlay']);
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
          onFrameTick: (nowMs) => drawMinimap(nowMs),
        });
      }
      renderPlayingHud(state);
    } else if (
      state.phase === SW_PHASES.MEETING_DISCUSS ||
      state.phase === SW_PHASES.MEETING_VOTE ||
      state.phase === SW_PHASES.MEETING_RESULT
    ) {
      // Auto-submit pending death decal within the 3s meeting grace window
      if (drawPadMode === 'decal' && activeDrawPad && ctx) {
        const padRef = activeDrawPad;
        padRef.exportBlob(true).then(async (blob) => {
          if (!blob) return;
          const buf = await blob.arrayBuffer();
          await ctx.emitGameEvent('sw:submitDrawing', { kind: 'decal', png: buf });
        }).catch(() => {});
        destroyDrawPad();
      }
      hideOverlays(['sw-meeting-overlay']);
      ensureKeyListeners(false);
      closeTraceModal();
      closeSpinModal();
      closeBubblePopover();
      closeSummonModal();
      renderMeetingPhase(state);
    } else if (state.phase === SW_PHASES.GAME_OVER) {
      hideOverlays(['sw-gameover-overlay']);
      ensureKeyListeners(false);
      destroyDrawPad();
      closeTraceModal();
      closeSpinModal();
      closeBubblePopover();
      closeSummonModal();
      if (window.ScribbleWolf3D && typeof window.ScribbleWolf3D.unmount === 'function') {
        window.ScribbleWolf3D.unmount();
      }
      renderGameOverPhase(state);
    } else {
      hideOverlays([]);
      ensureKeyListeners(false);
      destroyDrawPad();
      closeTraceModal();
      closeSpinModal();
      closeBubblePopover();
      closeSummonModal();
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
      setGroup('sw-cfg-items', 'itemsEnabled', cfg.itemsEnabled !== false);
      setGroup('sw-cfg-shownames', 'showNames', Boolean(cfg.showNames));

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
      latestServerOffsetMs = serverOffsetMs || 0;
      const timerEl = qs('sw-hud-timer');
      if (timerEl) {
        if (!state || !state.timerEndsAt) {
          timerEl.textContent = '';
        } else {
          const leftMs = Math.max(0, state.timerEndsAt - (Date.now() + latestServerOffsetMs));
          const sec = Math.ceil(leftMs / 1000);
          timerEl.textContent = `${sec}s`;
        }
      }
      updateBombBanner(state, latestServerOffsetMs);
      updateLightsBanner(state, latestServerOffsetMs);
      updateBuffsPill(state, latestServerOffsetMs);
    },

    onRealtimeFrame(frame) {
      if (window.ScribbleWolf3D && typeof window.ScribbleWolf3D.onRealtimeFrame === 'function') {
        window.ScribbleWolf3D.onRealtimeFrame(frame);
      }
      drawMinimap(performance.now());
      if (!frame || !frame.me) return;
      const me = frame.me;
      lastNearTaskId = me.nearTaskId || null;
      lastNearItemId = me.nearItemId || null;
      lastHeldItem = me.item || null;
      lastCanErase = Boolean(me.canErase);
      lastNearSwitch = Boolean(me.nearSwitch);
      updateItemButton();

      const taskBtn = qs('sw-act-task');
      if (taskBtn) taskBtn.classList.toggle('hidden', !me.nearTaskId);

      const repBtn = qs('sw-act-report');
      if (repBtn) {
        repBtn.disabled = !me.canReport;
        repBtn.classList.toggle('is-ready', Boolean(me.canReport));
      }
      const emgBtn = qs('sw-act-emergency');
      if (emgBtn) emgBtn.disabled = !me.canEmergency;

      const killBtn = qs('sw-act-kill');
      if (killBtn && me.cds) {
        killBtn.disabled = !me.canKill;
        killBtn.classList.toggle('is-ready', Boolean(me.canKill));
        setSkillCooldown(killBtn, me.cds.kill, 'Chém');
      }
      const skinBtn = qs('sw-act-skin-open');
      if (skinBtn && me.cds) {
        setSkillCooldown(skinBtn, me.cds.skin, 'Vẽ da');
      }
      const sabBtn = qs('sw-act-sabotage');
      if (sabBtn && me.cds) {
        setSkillCooldown(sabBtn, me.cds.sab, 'Bom');
      }
      const lightsBtn = qs('sw-act-lights');
      if (lightsBtn && me.cds) {
        setSkillCooldown(lightsBtn, me.cds.sab, 'Đèn');
      }

      const holdWrap = qs('sw-hold-wrap');
      const holdFill = qs('sw-hold-fill');
      const holdLbl = qs('sw-hold-label');
      if (holdWrap && holdFill) {
        const activePct = me.morphPct > 0 ? me.morphPct : me.holdPct;
        holdWrap.classList.toggle('hidden', activePct <= 0);
        holdFill.style.width = `${Math.round(activePct * 100)}%`;
        if (holdLbl) {
          holdLbl.textContent = me.morphPct > 0
            ? '🎭 Đang biến hình…'
            : (me.nearBomb ? '💣 Đang gỡ bom…' : (lastNearSwitch ? '💡 Đang bật đèn…' : '⏳ Đang giữ E…'));
        }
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
