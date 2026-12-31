(() => {
  'use strict';

  const FMO_PHASES = {
    LOBBY: 'LOBBY',
    COUNTDOWN: 'FMO_COUNTDOWN',
    PLAYING: 'FMO_PLAYING',
    ROUND_END: 'FMO_ROUND_END',
    GAME_OVER: 'FMO_GAME_OVER',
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

  const WALK_SPEED = 4.6;
  const SPRINT_SPEED = 7.2;
  const CROUCH_SPEED = 2.7;
  const PRONE_SPEED = 1.55;
  const ZOOM_SPEED_MULT = 0.55;
  const JUMP_VEL = 7.4;
  const GRAVITY = -20;
  const PLAYER_RADIUS = 0.42;
  const STAND_HEIGHT = 1.85;
  const CROUCH_HEIGHT = 1.15;
  const PRONE_HEIGHT = 0.62;
  const PHOTO_HOLD_MS = 6500;
  const PHOTO_ZOOM_MIN_MS = 4500;
  const TYPE_LOCK_MS = 2500;
  const CAMERA_CD_MS = 12000;
  const FREECAM_MIN_Y = 1.2;
  const FREECAM_MAX_Y = 28.0;
  const FREECAM_START_Y = 9.0;
  const FREECAM_SPEED = 11.0;
  const FREECAM_FAST_SPEED = 22.0;
  const FREECAM_VERT_SPEED = 9.5;
  const FREECAM_EDGE_PAD = 8.0;

  let ctx = null;
  let renderer3d = null;
  let lastState = null;
  let latestFrame = null;
  let activeMapId = null;
  let mounted3d = false;

  // Local prediction & input state
  let localX = 0;
  let localY = 0;
  let localZ = 0;
  let localVy = 0;
  let localGrounded = true;
  let localYaw = 0;
  let localPitch = 0;
  let posSynced = false;
  let lastSentAt = 0;

  const keys = {
    forward: false,
    back: false,
    left: false,
    right: false,
    sprint: false,
    crouch: false,
    jump: false,
    zoom: false,
    flyUp: false,
    flyDown: false,
  };
  let zoomToggled = false;
  let localStance = 'stand'; // 'stand' | 'crouch' | 'prone'
  let jumpQueued = false;
  let keypadOpen = false;
  let mobileSprintToggled = false;
  let joyState = { active: false, id: null, startX: 0, startY: 0, moveX: 0, moveZ: 0 };
  let swipeState = { active: false, id: null, lastX: 0, lastY: 0 };

  let typedDigits = '';
  let photoEndsAt = 0;
  let photoTotalMs = PHOTO_HOLD_MS;
  let photoZoomed = false;
  let photoTimerId = null;
  let minimapExpanded = false;
  let portraitDismissed = false;
  let spectateIdx = 0;
  let spectateMode = 'freecam'; // 'freecam' | 'follow'
  let freeCam = { initialized: false, x: 0, y: FREECAM_START_Y, z: 0 };
  let flyUpHeld = false;
  let flyDownHeld = false;
  let lastCountdownNum = null;
  let lastCampWarnSec = -1;
  let aimingGrenade = null; // 'smoke' | 'flash' | null
  let aimBtnPointerId = null;
  let aimBtnLastX = 0;
  let aimBtnLastY = 0;
  const seenAudioFxIds = new Set();

  function qs(id) {
    return typeof document !== 'undefined' ? document.getElementById(id) : null;
  }

  function escapeHtml(str) {
    if (typeof window !== 'undefined' && window.GameRegistry && window.GameRegistry.escapeHtml) {
      return window.GameRegistry.escapeHtml(str);
    }
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function showToast(msg, isError = false) {
    if (ctx && typeof ctx.showToast === 'function') ctx.showToast(msg, isError);
  }

  function isMobileDevice() {
    if (typeof window === 'undefined') return false;
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const touch = typeof navigator !== 'undefined' && navigator && navigator.maxTouchPoints > 0;
    return Boolean(coarse || touch || window.innerWidth <= 900);
  }

  function updateOrientationPrompt() {
    const el = qs('fmo-rotate-overlay');
    if (!el) return;
    const active = lastState && (lastState.phase === FMO_PHASES.COUNTDOWN || lastState.phase === FMO_PHASES.PLAYING);
    const isPortrait = typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
    el.classList.toggle('hidden', !(active && isMobileDevice() && isPortrait && !portraitDismissed));
  }

  function sendLobbyConfig(patch) {
    if (ctx && typeof ctx.emitAck === 'function') {
      ctx.emitAck('lobby:updateConfig', patch);
    }
  }

  async function emit(event, payload = {}, showErr = true) {
    if (!ctx || typeof ctx.emitGameEvent !== 'function') return null;
    try {
      const res = await ctx.emitGameEvent(event, payload);
      if (showErr && res && res.ok === false && res.error) showToast(res.error, true);
      return res;
    } catch {
      return null;
    }
  }

  function formatTime(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function getDigitCount() {
    return (lastState && lastState.config && lastState.config.digitCount) || 4;
  }

  function isZooming() {
    return Boolean(keys.zoom || zoomToggled);
  }

  function isCrouching() {
    return localStance === 'crouch' || (localStance === 'stand' && keys.crouch);
  }

  function isProne() {
    return localStance === 'prone';
  }

  function getActiveStance() {
    if (localStance === 'prone') return 'prone';
    if (localStance === 'crouch' || keys.crouch) return 'crouch';
    return 'stand';
  }

  function syncPostureButtons() {
    qs('fmo-btn-crouch')?.classList.toggle('active', getActiveStance() === 'crouch');
    qs('fmo-btn-prone')?.classList.toggle('active', getActiveStance() === 'prone');
    qs('fmo-btn-sprint')?.classList.toggle('active', mobileSprintToggled);
    qs('fmo-btn-zoom')?.classList.toggle('active', isZooming());
  }

  function toggleCrouch() {
    localStance = localStance === 'crouch' ? 'stand' : 'crouch';
    syncPostureButtons();
    emitRealtimeInput(true);
  }

  function toggleProne() {
    localStance = localStance === 'prone' ? 'stand' : 'prone';
    syncPostureButtons();
    emitRealtimeInput(true);
  }

  function triggerJump() {
    if (!lastState || lastState.phase !== FMO_PHASES.PLAYING) return;
    const me = latestFrame && latestFrame.me;
    if (!me || !me.alive) return;
    if (localStance !== 'stand') {
      localStance = 'stand';
      syncPostureButtons();
    }
    if (localGrounded) {
      localVy = JUMP_VEL;
      localGrounded = false;
      jumpQueued = true;
      emitRealtimeInput(true);
      jumpQueued = false;
    }
  }

  function setKeypadOpen(open) {
    keypadOpen = Boolean(open);
    qs('fmo-numpad-modal')?.classList.toggle('hidden', !keypadOpen);
    qs('fmo-btn-open-keypad')?.classList.toggle('active', keypadOpen);
    if (keypadOpen) renderCodePad();
  }

  function renderCodePad() {
    const wrap = qs('fmo-code-slots');
    const count = getDigitCount();
    let html = '';
    const previewParts = [];
    for (let i = 0; i < count; i += 1) {
      const ch = typedDigits[i] !== undefined ? typedDigits[i] : '';
      html += `<span class="fmo-digit-box${ch ? ' filled' : ''}">${ch || '_'}</span>`;
      previewParts.push(ch || '_');
    }
    if (wrap) wrap.innerHTML = html;
    const prevEl = qs('fmo-numpad-preview');
    if (prevEl) prevEl.textContent = previewParts.join(' ');
  }

  function triggerShake() {
    const pad = qs('fmo-code-panel');
    if (!pad) return;
    pad.classList.remove('shake');
    // Force reflow for repeated shake
    void pad.offsetWidth;
    pad.classList.add('shake');
  }

  async function submitTypedCode() {
    const count = getDigitCount();
    if (typedDigits.length !== count) return;
    if (!lastState || lastState.phase !== FMO_PHASES.PLAYING) return;
    const me = latestFrame && latestFrame.me;
    if (!me || !me.alive || me.typeLockMs > 0) return;

    const code = typedDigits;
    typedDigits = '';
    renderCodePad();
    if (keypadOpen) setKeypadOpen(false);

    const res = await emit('fmo:submitCode', { code }, false);
    if (res && res.ok) {
      if (res.hit) {
        if (window.FigureMeOutAudio) window.FigureMeOutAudio.playElimHit();
        showToast(`🎯 Hạ gục ${res.victimName}!`);
      } else {
        if (window.FigureMeOutAudio) window.FigureMeOutAudio.playWrongBuzz();
        triggerShake();
        showToast('❌ Sai mã! Bị khóa gõ 2.5s & lộ vị trí 2s.', true);
      }
    } else if (res && res.error) {
      triggerShake();
    }
  }

  function appendDigit(digit) {
    if (!lastState || lastState.phase !== FMO_PHASES.PLAYING) return;
    const me = latestFrame && latestFrame.me;
    if (!me || !me.alive) return;
    if (me.typeLockMs > 0) {
      triggerShake();
      return;
    }
    const count = getDigitCount();
    if (typedDigits.length >= count) return;
    typedDigits += String(digit);
    renderCodePad();
    if (window.FigureMeOutAudio) window.FigureMeOutAudio.playKeyClick();
    if (typedDigits.length === count) {
      submitTypedCode();
    }
  }

  function backspaceDigit() {
    if (typedDigits.length === 0) return;
    typedDigits = typedDigits.slice(0, -1);
    renderCodePad();
    if (window.FigureMeOutAudio) window.FigureMeOutAudio.playKeyBack();
  }

  function clearDigits() {
    typedDigits = '';
    renderCodePad();
  }

  function schedulePolaroidDismiss(ms) {
    if (photoTimerId) clearTimeout(photoTimerId);
    photoTotalMs = Math.max(ms, PHOTO_HOLD_MS);
    photoEndsAt = Date.now() + ms;
    photoTimerId = setTimeout(() => {
      dismissPolaroid();
    }, ms);
  }

  function showPolaroid(dataUrl) {
    const frame = qs('fmo-polaroid');
    const img = qs('fmo-polaroid-img');
    const hint = qs('fmo-polaroid-hint');
    if (!frame || !img || !dataUrl) return;
    img.src = dataUrl;
    photoZoomed = false;
    frame.classList.remove('zoomed');
    frame.classList.remove('hidden');
    if (hint) hint.textContent = '🔍 Chạm ảnh để phóng to';
    schedulePolaroidDismiss(PHOTO_HOLD_MS);
  }

  function togglePolaroidZoom() {
    const frame = qs('fmo-polaroid');
    const hint = qs('fmo-polaroid-hint');
    if (!frame || frame.classList.contains('hidden')) return;
    photoZoomed = !photoZoomed;
    frame.classList.toggle('zoomed', photoZoomed);
    if (hint) hint.textContent = photoZoomed ? '🔍 Chạm để thu nhỏ' : '🔍 Chạm ảnh để phóng to';
    if (photoZoomed) {
      const rem = photoEndsAt - Date.now();
      if (rem < PHOTO_ZOOM_MIN_MS) {
        schedulePolaroidDismiss(PHOTO_ZOOM_MIN_MS);
      }
    }
  }

  function dismissPolaroid() {
    photoEndsAt = 0;
    photoZoomed = false;
    if (photoTimerId) {
      clearTimeout(photoTimerId);
      photoTimerId = null;
    }
    const frame = qs('fmo-polaroid');
    if (frame) {
      frame.classList.remove('zoomed');
      frame.classList.add('hidden');
    }
  }

  async function takeCameraSnap() {
    if (!lastState || lastState.phase !== FMO_PHASES.PLAYING) return;
    const me = latestFrame && latestFrame.me;
    if (!me || !me.alive || me.cameraCdMs > 0) return;
    const res = await emit('fmo:cameraSnap', {});
    if (res && res.ok) {
      if (window.FigureMeOutAudio) window.FigureMeOutAudio.playCameraSnap();
      const flashEl = qs('fmo-shutter-flash');
      if (flashEl) {
        flashEl.classList.remove('hidden');
        setTimeout(() => flashEl.classList.add('hidden'), 140);
      }
      if (renderer3d && typeof renderer3d.requestSnapshot === 'function') {
        renderer3d.requestSnapshot((dataUrl) => {
          if (dataUrl) showPolaroid(dataUrl);
        });
      }
    }
  }

  function canUseGodFreeCam(frame = latestFrame) {
    return Boolean(
      lastState &&
      lastState.phase === FMO_PHASES.PLAYING &&
      frame &&
      frame.me &&
      !frame.me.alive &&
      frame.godModeSpectate,
    );
  }

  function enterFreeCam(me) {
    spectateMode = 'freecam';
    if (renderer3d) {
      renderer3d.setSpectateMode?.('freecam');
      renderer3d.setSpectateTarget?.(null);
    }
    if (me && !freeCam.initialized) {
      freeCam.x = Number(me.x) || 0;
      freeCam.y = Math.min(FREECAM_MAX_Y, Math.max(FREECAM_START_Y, (Number(me.y) || 0) + 7.5));
      freeCam.z = Number(me.z) || 0;
      freeCam.initialized = true;
      localYaw = Math.atan2(-freeCam.x, -freeCam.z);
      localPitch = -0.48;
    }
    const modeBtn = qs('fmo-btn-spectate-mode');
    if (modeBtn) modeBtn.textContent = '🎥 Theo người';
    const label = qs('fmo-spectate-name');
    if (label) label.textContent = `🏔️ ${freeCam.y.toFixed(1)}m`;
  }

  function cycleSpectateTarget() {
    if (!latestFrame || !latestFrame.me || latestFrame.me.alive) return;
    const alive = (latestFrame.players || []).filter((p) => Boolean(p[7] & FMO_FLAGS.ALIVE));
    if (alive.length === 0) return;
    spectateMode = 'follow';
    spectateIdx = (spectateIdx + 1) % alive.length;
    const tgt = alive[spectateIdx];
    if (renderer3d) {
      renderer3d.setSpectateMode?.('follow');
      renderer3d.setSpectateTarget(tgt[0]);
    }
    const label = qs('fmo-spectate-name');
    if (label) label.textContent = tgt[1];
    const modeBtn = qs('fmo-btn-spectate-mode');
    if (modeBtn) modeBtn.textContent = '🕊️ Bay tự do';
    updateHud(latestFrame);
  }

  function toggleSpectateMode() {
    if (!canUseGodFreeCam()) return;
    if (spectateMode === 'freecam') {
      cycleSpectateTarget();
    } else {
      enterFreeCam(latestFrame.me);
      updateHud(latestFrame);
    }
  }

  function emitRealtimeInput(force = false) {
    if (!ctx || typeof ctx.emitRealtime !== 'function') return;
    if (!lastState || (lastState.phase !== FMO_PHASES.PLAYING && lastState.phase !== FMO_PHASES.COUNTDOWN)) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!force && now - lastSentAt < 65) return;
    lastSentAt = now;

    const kbX = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const kbZ = (keys.forward ? 1 : 0) - (keys.back ? 1 : 0);
    const moveX = Math.max(-1, Math.min(1, kbX + joyState.moveX));
    const moveZ = Math.max(-1, Math.min(1, kbZ + joyState.moveZ));
    const joyAutoSprint = joyState.active && joyState.moveZ > 0.92;
    const stance = getActiveStance();

    ctx.emitRealtime('fmo:input', {
      moveX,
      moveZ,
      yaw: localYaw,
      pitch: localPitch,
      sprint: Boolean(keys.sprint || mobileSprintToggled || joyAutoSprint),
      stance,
      crouch: stance === 'crouch',
      prone: stance === 'prone',
      jump: jumpQueued,
      zooming: isZooming(),
    });
  }

  function onFrameTick(dt) {
    if (!lastState || !latestFrame || !latestFrame.me) return;
    const me = latestFrame.me;
    if (!me.alive || lastState.phase !== FMO_PHASES.PLAYING) {
      if (!me.alive && lastState.phase === FMO_PHASES.PLAYING && canUseGodFreeCam(latestFrame) && spectateMode === 'freecam') {
        if (!freeCam.initialized) enterFreeCam(me);
        const kbX = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
        const kbZ = (keys.forward ? 1 : 0) - (keys.back ? 1 : 0);
        const mx = Math.max(-1, Math.min(1, kbX + joyState.moveX));
        const mz = Math.max(-1, Math.min(1, kbZ + joyState.moveZ));
        const fx = Math.sin(localYaw);
        const fz = Math.cos(localYaw);
        const rx = -Math.cos(localYaw);
        const rz = Math.sin(localYaw);
        let wx = fx * mz + rx * mx;
        let wz = fz * mz + rz * mx;
        const mag = Math.hypot(wx, wz);
        if (mag > 1) { wx /= mag; wz /= mag; }

        const joyAutoSprint = joyState.active && joyState.moveZ > 0.92;
        const fast = Boolean(keys.sprint || mobileSprintToggled || joyAutoSprint);
        const speed = fast ? FREECAM_FAST_SPEED : FREECAM_SPEED;
        const vInput = (keys.flyUp || flyUpHeld ? 1 : 0) - (keys.flyDown || flyDownHeld ? 1 : 0);
        const vSpeed = FREECAM_VERT_SPEED * (fast ? 1.45 : 1);

        const mapApi = typeof window !== 'undefined' ? window.FigureMeOutMaps : null;
        const map = mapApi ? mapApi.getMap(activeMapId || 'santorini') : null;
        const maxX = map ? map.width / 2 + FREECAM_EDGE_PAD : 31;
        const maxZ = map ? map.depth / 2 + FREECAM_EDGE_PAD : 31;

        freeCam.x = Math.max(-maxX, Math.min(maxX, freeCam.x + wx * speed * dt));
        freeCam.z = Math.max(-maxZ, Math.min(maxZ, freeCam.z + wz * speed * dt));
        freeCam.y = Math.max(FREECAM_MIN_Y, Math.min(FREECAM_MAX_Y, freeCam.y + vInput * vSpeed * dt));

        if (renderer3d) {
          renderer3d.setLocalPose({
            x: freeCam.x, y: freeCam.y, z: freeCam.z,
            yaw: localYaw, pitch: localPitch,
            crouch: false, prone: false, zoom: false, freeCam: true,
          });
        }
        const label = qs('fmo-spectate-name');
        if (label) label.textContent = `🏔️ ${freeCam.y.toFixed(1)}m`;
        return;
      }
      if (renderer3d) {
        renderer3d.setLocalPose({ x: localX, y: localY, z: localZ, yaw: localYaw, pitch: localPitch, crouch: false, prone: false, zoom: false, freeCam: false });
      }
      return;
    }

    const kbX = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const kbZ = (keys.forward ? 1 : 0) - (keys.back ? 1 : 0);
    const mx = Math.max(-1, Math.min(1, kbX + joyState.moveX));
    const mz = Math.max(-1, Math.min(1, kbZ + joyState.moveZ));

    const fx = Math.sin(localYaw);
    const fz = Math.cos(localYaw);
    const rx = -Math.cos(localYaw);
    const rz = Math.sin(localYaw);
    let wx = fx * mz + rx * mx;
    let wz = fz * mz + rz * mx;
    const mag = Math.hypot(wx, wz);
    if (mag > 1) { wx /= mag; wz /= mag; }

    const joyAutoSprint = joyState.active && joyState.moveZ > 0.92;
    const wantSprintRaw = Boolean(keys.sprint || mobileSprintToggled || joyAutoSprint);
    if (wantSprintRaw && mag > 0.15 && !isZooming() && me.stamina > 2 && localStance !== 'stand') {
      localStance = 'stand';
      syncPostureButtons();
    }

    const stance = getActiveStance();
    const crouch = stance === 'crouch';
    const prone = stance === 'prone';
    const zoom = isZooming();
    const sprint = wantSprintRaw && mag > 0.08 && stance === 'stand' && !zoom && me.stamina > 2;
    let speed = prone ? PRONE_SPEED : crouch ? CROUCH_SPEED : sprint ? SPRINT_SPEED : WALK_SPEED;
    if (zoom) speed *= ZOOM_SPEED_MULT;

    const mapApi = typeof window !== 'undefined' ? window.FigureMeOutMaps : null;
    const map = mapApi ? mapApi.getMap(activeMapId || 'office') : null;
    if (map && mapApi) {
      const colH = prone ? PRONE_HEIGHT : crouch ? CROUCH_HEIGHT : STAND_HEIGHT;
      const res = mapApi.resolveMovement(map, localX, localY, localZ, wx * speed * dt, wz * speed * dt, PLAYER_RADIUS, colH);
      localX = res.x;
      localZ = res.z;
      localVy += GRAVITY * dt;
      localY += localVy * dt;
      const gY = mapApi.getGroundHeightAt(map, localX, localZ, localY);
      if (localY <= gY) {
        localY = gY;
        localVy = 0;
        localGrounded = true;
      } else {
        localGrounded = false;
      }
    }

    if (renderer3d) {
      if (me.forceSpinMs > 0) {
        let diff = (me.forcedYaw ?? localYaw) - localYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        localYaw += diff * Math.min(1, dt * 16);
      }
      renderer3d.setLocalPose({ x: localX, y: localY, z: localZ, yaw: localYaw, pitch: localPitch, crouch, prone, zoom, freeCam: false });
    }
    emitRealtimeInput(false);
  }

  function renderMinimap(frame) {
    const canvas = qs('fmo-minimap');
    if (!canvas || !canvas.getContext) return;
    const c = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const mapApi = typeof window !== 'undefined' ? window.FigureMeOutMaps : null;
    const map = mapApi ? mapApi.getMap(frame.mapId || 'santorini') : null;
    if (!map) return;

    const titleEl = qs('fmo-minimap-title');
    if (titleEl) titleEl.textContent = `${map.icon || '🗺️'} ${map.name || 'Bản đồ'}`;

    const sc = W / 160;
    const pad = 6 * sc;
    const innerW = W - pad * 2;
    const innerH = H - pad * 2;
    const toPx = (x, z) => [
      pad + ((x + map.width / 2) / map.width) * innerW,
      pad + ((z + map.depth / 2) / map.depth) * innerH,
    ];
    const toLen = (v) => (v / map.width) * innerW;

    // Radar background
    c.clearRect(0, 0, W, H);
    c.fillStyle = map.id === 'santorini' ? '#0f1f33' : (map.isNight ? '#0b1120' : '#162032');
    c.fillRect(0, 0, W, H);

    // Subtle 4x4 tactical grid
    c.strokeStyle = map.id === 'santorini' ? 'rgba(56, 189, 248, 0.14)' : 'rgba(148, 163, 184, 0.13)';
    c.lineWidth = Math.max(1, 0.8 * sc);
    for (let i = 0; i <= 4; i += 1) {
      const gx = pad + (innerW * i) / 4;
      const gy = pad + (innerH * i) / 4;
      c.beginPath(); c.moveTo(gx, pad); c.lineTo(gx, pad + innerH); c.stroke();
      c.beginPath(); c.moveTo(pad, gy); c.lineTo(pad + innerW, gy); c.stroke();
    }

    // Arena boundary outline
    c.strokeStyle = map.id === 'santorini' ? 'rgba(56, 189, 248, 0.45)' : 'rgba(148, 163, 184, 0.35)';
    c.lineWidth = 1.6 * sc;
    c.strokeRect(pad, pad, innerW, innerH);

    // Santorini central turquoise fountain basin
    if (map.id === 'santorini') {
      const [fx, fy] = toPx(-2.8, -2.8);
      c.fillStyle = 'rgba(34, 211, 238, 0.32)';
      c.fillRect(fx, fy, toLen(5.6), toLen(5.6));
    }

    // Styled map obstacles by collider kind
    for (const col of map.colliders || []) {
      if (col.kind === 'lamp_post') continue;
      const [px, py] = toPx(col.x - col.w / 2, col.z - col.d / 2);
      const pw = toLen(col.w);
      const ph = toLen(col.d);

      if (col.ramp) {
        c.fillStyle = 'rgba(148, 163, 184, 0.38)';
        c.fillRect(px, py, pw, ph);
        c.strokeStyle = 'rgba(226, 232, 240, 0.35)';
        c.lineWidth = Math.max(1, 0.9 * sc);
        const steps = 4;
        for (let s = 1; s < steps; s += 1) {
          c.beginPath();
          if (col.ramp === 'north' || col.ramp === 'south') {
            const sy = py + (ph * s) / steps;
            c.moveTo(px + 2, sy); c.lineTo(px + pw - 2, sy);
          } else {
            const sx = px + (pw * s) / steps;
            c.moveTo(sx, py + 2); c.lineTo(sx, py + ph - 2);
          }
          c.stroke();
        }
      } else if (col.kind === 'terrace' || col.kind === 'platform') {
        c.fillStyle = 'rgba(100, 116, 139, 0.42)';
        c.fillRect(px, py, pw, ph);
        c.strokeStyle = 'rgba(226, 232, 240, 0.42)';
        c.lineWidth = 1.2 * sc;
        c.strokeRect(px, py, pw, ph);
      } else if (col.kind === 'bell_tower') {
        c.fillStyle = 'rgba(241, 245, 249, 0.82)';
        c.fillRect(px, py, pw, ph);
        const [cx, cy] = toPx(col.x, col.z);
        c.fillStyle = '#2563eb';
        c.beginPath();
        c.arc(cx, cy, Math.min(pw, ph) * 0.44, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = '#93c5fd';
        c.lineWidth = Math.max(1, 0.9 * sc);
        c.stroke();
      } else if (col.kind === 'planter_med' || col.kind === 'glb_planter') {
        c.fillStyle = 'rgba(226, 232, 240, 0.58)';
        c.fillRect(px, py, pw, ph);
        const [cx, cy] = toPx(col.x, col.z);
        c.fillStyle = col.kind === 'glb_planter' ? '#22c55e' : '#ec4899';
        c.beginPath();
        c.arc(cx, cy, Math.max(1.8 * sc, Math.min(pw, ph) * 0.36), 0, Math.PI * 2);
        c.fill();
      } else if (col.kind === 'glb_bench') {
        c.fillStyle = 'rgba(214, 211, 209, 0.72)';
        c.fillRect(px, py, pw, ph);
      } else if (col.kind === 'cafe_stall') {
        c.fillStyle = '#0284c7';
        c.fillRect(px, py, pw, ph);
        c.fillStyle = 'rgba(255,255,255,0.82)';
        c.fillRect(px, py + ph * 0.35, pw, ph * 0.3);
      } else if (col.kind === 'fountain_spire') {
        const [cx, cy] = toPx(col.x, col.z);
        c.fillStyle = '#22d3ee';
        c.beginPath(); c.arc(cx, cy, Math.max(2 * sc, pw * 0.55), 0, Math.PI * 2); c.fill();
      } else if (col.kind === 'fountain_rim' || col.kind === 'marble_pillar' || col.kind === 'limestone_wall' || col.kind === 'parapet' || col.kind === 'pedestal') {
        c.fillStyle = 'rgba(241, 245, 249, 0.68)';
        c.fillRect(px, py, pw, ph);
      } else {
        c.fillStyle = col.color || 'rgba(148, 163, 184, 0.55)';
        c.globalAlpha = 0.72;
        c.fillRect(px, py, pw, ph);
        c.globalAlpha = 1;
        c.strokeStyle = 'rgba(255, 255, 255, 0.16)';
        c.lineWidth = Math.max(1, 0.6 * sc);
        c.strokeRect(px, py, pw, ph);
      }
    }

    // Safe Zone circle
    if (frame.zone && frame.zone.active) {
      const [zx, zy] = toPx(frame.zone.x, frame.zone.z);
      const zr = toLen(frame.zone.radius);
      c.strokeStyle = '#ef4444';
      c.lineWidth = 2.2 * sc;
      c.beginPath();
      c.arc(zx, zy, Math.max(2, zr), 0, Math.PI * 2);
      c.stroke();
    }

    // Glowing circular pickup dots (Smoke / Flash / Visor / Reroll)
    const lootStyles = {
      smoke: { fill: '#f1f5f9', glow: 'rgba(226, 232, 240, 0.36)' },
      flash: { fill: '#facc15', glow: 'rgba(250, 204, 21, 0.42)' },
      visor: { fill: '#22d3ee', glow: 'rgba(34, 211, 238, 0.42)' },
      reroll: { fill: '#c084fc', glow: 'rgba(192, 132, 252, 0.42)' },
    };
    for (const cr of frame.crates || []) {
      const st = lootStyles[cr[1]] || lootStyles.smoke;
      const [cx, cy] = toPx(cr[2], cr[4]);
      c.fillStyle = st.glow;
      c.beginPath(); c.arc(cx, cy, 5.4 * sc, 0, Math.PI * 2); c.fill();
      c.fillStyle = st.fill;
      c.beginPath(); c.arc(cx, cy, 3.0 * sc, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#090d16';
      c.lineWidth = Math.max(1, 0.8 * sc);
      c.strokeStyle = 'rgba(15, 23, 42, 0.65)';
      c.stroke();
    }

    // Players (respect fog of war & godModeSpectate!)
    const me = frame.me;
    const myId = me ? me.id : null;
    const godSpectate = Boolean(me && !me.alive && frame.godModeSpectate);

    for (const p of frame.players || []) {
      const [id, _name, px, _py, pz, yaw, _pitch, flags, teamCode] = p;
      if (!(flags & FMO_FLAGS.ALIVE)) continue;
      const isSelf = id === myId;
      const isExposed = Boolean(flags & FMO_FLAGS.EXPOSED);
      const isOutZone = Boolean(flags & FMO_FLAGS.OUT_ZONE);
      const isTeammate = !isSelf && frame.mode === 'team' && me && me.team !== 0 && teamCode === me.team;

      if (!isSelf && !isTeammate && !isExposed && !isOutZone && !godSpectate) continue;

      const [mx, my] = toPx(px, pz);
      if (isSelf) {
        // Vision FOV cone wedge pointing in exact look direction
        const lookAngle = Math.atan2(Math.cos(yaw), Math.sin(yaw));
        c.fillStyle = 'rgba(34, 197, 94, 0.28)';
        c.beginPath();
        c.moveTo(mx, my);
        c.arc(mx, my, 18 * sc, lookAngle - 0.56, lookAngle + 0.56);
        c.closePath();
        c.fill();
      }

      c.beginPath();
      c.arc(mx, my, (isSelf ? 4.4 : 3.8) * sc, 0, Math.PI * 2);
      if (isSelf) c.fillStyle = '#22c55e';
      else if (isExposed || isOutZone) c.fillStyle = '#ef4444';
      else if (isTeammate) c.fillStyle = teamCode === 1 ? '#f87171' : '#60a5fa';
      else c.fillStyle = '#facc15';
      c.fill();
      c.strokeStyle = isSelf ? '#dcfce7' : '#090d16';
      c.lineWidth = (isSelf ? 1.5 : 1.0) * sc;
      c.stroke();
    }

    // God Mode Free-Cam position + FOV cone on minimap
    if (me && !me.alive && frame.godModeSpectate && spectateMode === 'freecam' && freeCam.initialized) {
      const cx = Math.max(-map.width / 2, Math.min(map.width / 2, freeCam.x));
      const cz = Math.max(-map.depth / 2, Math.min(map.depth / 2, freeCam.z));
      const [fx, fy] = toPx(cx, cz);
      const lookAngle = Math.atan2(Math.cos(localYaw), Math.sin(localYaw));
      c.fillStyle = 'rgba(56, 189, 248, 0.28)';
      c.beginPath();
      c.moveTo(fx, fy);
      c.arc(fx, fy, 18 * sc, lookAngle - 0.56, lookAngle + 0.56);
      c.closePath();
      c.fill();

      c.beginPath();
      c.arc(fx, fy, 4.6 * sc, 0, Math.PI * 2);
      c.fillStyle = '#38bdf8';
      c.fill();
      c.strokeStyle = '#e0f2fe';
      c.lineWidth = 1.6 * sc;
      c.stroke();
    }
  }

  function updateHud(frame) {
    const me = frame.me;
    if (!me) return;

    const aliveCount = (frame.players || []).filter((p) => Boolean(p[7] & FMO_FLAGS.ALIVE)).length;
    const aliveEl = qs('fmo-hud-alive');
    const killsEl = qs('fmo-hud-kills');
    const scoreEl = qs('fmo-hud-score');
    if (aliveEl) aliveEl.textContent = String(aliveCount);
    if (killsEl) killsEl.textContent = String(me.kills || 0);
    if (scoreEl) scoreEl.textContent = String(me.score || 0);

    // Team pill
    const teamPill = qs('fmo-hud-team');
    if (teamPill) {
      if (frame.mode === 'team' && me.team) {
        teamPill.classList.remove('hidden');
        teamPill.textContent = me.team === 1 ? '🔴 Đội Đỏ' : '🔵 Đội Xanh';
        teamPill.classList.toggle('team-red', me.team === 1);
        teamPill.classList.toggle('team-blue', me.team === 2);
      } else {
        teamPill.classList.add('hidden');
      }
    }

    // Stamina bar
    const stamFill = qs('fmo-stamina-fill');
    if (stamFill) stamFill.style.width = `${Math.max(0, Math.min(100, me.stamina))}%`;

    // Zoom binocular overlay + posture active states
    const binoEl = qs('fmo-bino-overlay');
    if (binoEl) binoEl.classList.toggle('hidden', !(isZooming() && me.alive));
    syncPostureButtons();

    // Dense smoke mist overlay when standing inside a smoke cloud
    const smokeOv = qs('fmo-smoke-overlay');
    if (smokeOv) {
      smokeOv.classList.toggle('hidden', !(me.inSmoke && me.alive));
    }

    // Anti-Corner-Camp warning / force-spin penalty banner
    const campBanner = qs('fmo-camp-banner');
    if (campBanner) {
      const limit = Number(me.campLimitSec) || 0;
      const remCamp = limit - (Number(me.campSec) || 0);
      if (me.forceSpinMs > 0 && me.alive) {
        campBanner.classList.remove('hidden');
        campBanner.classList.add('punish');
        campBanner.textContent = '🌀 BỊ PHẠT XOAY RA DO NÚP GÓC QUÁ LÂU!';
      } else if (limit > 0 && me.alive && remCamp <= 5 && remCamp > 0) {
        const whole = Math.ceil(remCamp);
        campBanner.classList.remove('hidden', 'punish');
        campBanner.textContent = `⚠️ Đừng úp mặt vào tường/góc! Xoay ra sau ${whole}s...`;
        if (whole !== lastCampWarnSec) {
          lastCampWarnSec = whole;
          if (window.FigureMeOutAudio && window.FigureMeOutAudio.playCampWarn) window.FigureMeOutAudio.playCampWarn();
        }
      } else {
        campBanner.classList.add('hidden');
        campBanner.classList.remove('punish');
        lastCampWarnSec = -1;
      }
    }

    // Flashbang white blind overlay
    const blindEl = qs('fmo-blind-overlay');
    if (blindEl) {
      if (me.blindMs > 0 && me.alive) {
        const alpha = Math.min(1, (me.blindMs / 1800) * (me.blindStrength || 1));
        blindEl.style.opacity = String(alpha.toFixed(3));
        blindEl.classList.remove('hidden');
      } else {
        blindEl.style.opacity = '0';
        blindEl.classList.add('hidden');
      }
    }

    // Out-of-zone warning
    const zoneBanner = qs('fmo-zone-banner');
    if (zoneBanner) {
      zoneBanner.classList.toggle('hidden', !(me.outOfZone && me.alive));
      if (me.outOfZone) zoneBanner.textContent = `⚠️ NGOÀI BO! Độ bền: ${me.zoneHp}%`;
    }

    // Typing lock bar
    const lockBar = qs('fmo-lock-bar');
    const lockFill = qs('fmo-lock-fill');
    const codePanel = qs('fmo-code-panel');
    if (me.typeLockMs > 0) {
      lockBar?.classList.remove('hidden');
      codePanel?.classList.add('locked');
      if (lockFill) lockFill.style.width = `${Math.min(100, (me.typeLockMs / TYPE_LOCK_MS) * 100)}%`;
    } else {
      lockBar?.classList.add('hidden');
      codePanel?.classList.remove('locked');
    }

    // Gadget counts & cooldowns
    const camBtn = qs('fmo-btn-camera');
    const camCd = qs('fmo-cam-cd');
    if (camBtn) camBtn.disabled = !me.alive || me.cameraCdMs > 0;
    if (camCd) camCd.textContent = me.cameraCdMs > 0 ? `${Math.ceil(me.cameraCdMs / 1000)}s` : 'Ảnh';

    const smokeCount = qs('fmo-smoke-count');
    const flashCount = qs('fmo-flash-count');
    if (smokeCount) smokeCount.textContent = String(me.smokeCount || 0);
    if (flashCount) flashCount.textContent = String(me.flashCount || 0);
    const smokeBtn = qs('fmo-btn-smoke');
    const flashBtn = qs('fmo-btn-flash');
    if (smokeBtn) smokeBtn.disabled = !me.alive || me.smokeCount <= 0;
    if (flashBtn) flashBtn.disabled = !me.alive || me.flashCount <= 0;

    const utilBtn = qs('fmo-btn-utility');
    const utilIco = qs('fmo-util-ico');
    const utilLbl = qs('fmo-util-lbl');
    if (utilBtn && utilIco && utilLbl) {
      if (me.utility === 'visor') {
        utilBtn.disabled = !me.alive;
        utilBtn.classList.remove('empty');
        utilBtn.classList.add('ready');
        utilIco.textContent = '🛡️';
        utilLbl.textContent = 'Mặt nạ';
      } else if (me.utility === 'reroll') {
        utilBtn.disabled = !me.alive;
        utilBtn.classList.remove('empty');
        utilBtn.classList.add('ready');
        utilIco.textContent = '🔀';
        utilLbl.textContent = 'Đổi số';
      } else {
        utilBtn.disabled = true;
        utilBtn.classList.add('empty');
        utilBtn.classList.remove('ready');
        utilIco.textContent = '🎒';
        utilLbl.textContent = 'Trống';
      }
    }

    // Visor active badge
    const visorBadge = qs('fmo-visor-badge');
    if (visorBadge) {
      visorBadge.classList.toggle('hidden', !(me.visorMs > 0 && me.alive));
      if (me.visorMs > 0) visorBadge.textContent = `🛡️ Đang che trán (${(me.visorMs / 1000).toFixed(1)}s)`;
    }

    // Polaroid countdown bar
    if (photoEndsAt > 0) {
      const rem = Math.max(0, photoEndsAt - Date.now());
      const bar = qs('fmo-polaroid-bar');
      if (bar) bar.style.width = `${Math.min(100, (rem / (photoTotalMs || PHOTO_HOLD_MS)) * 100)}%`;
    }

    // Spectator / Respawn banner & Free-Cam HUD switching
    const isDeadPlaying = Boolean(!me.alive && lastState && lastState.phase === FMO_PHASES.PLAYING);
    const inFreeCam = isDeadPlaying && Boolean(frame.godModeSpectate) && spectateMode === 'freecam';
    qs('fmo-skill-cluster')?.classList.toggle('hidden', isDeadPlaying);
    qs('fmo-center-dock')?.classList.toggle('hidden', isDeadPlaying);
    qs('fmo-freecam-controls')?.classList.toggle('hidden', !inFreeCam);
    qs('fmo-move-cluster')?.classList.toggle('hidden', isDeadPlaying && !inFreeCam);
    if (isDeadPlaying) {
      setKeypadOpen(false);
      cancelGrenadeAim();
    }

    const specBar = qs('fmo-spectate-bar');
    if (specBar) {
      if (isDeadPlaying) {
        specBar.classList.remove('hidden');
        const modeText = frame.mode === 'deathmatch'
          ? `⏳ Hồi sinh sau ${(me.respawnMs / 1000).toFixed(1)}s`
          : (inFreeCam ? '🕊️ Thượng Đế • Bay tự do' : '🎥 Đang theo dõi');
        const st = qs('fmo-spectate-status');
        if (st) st.textContent = modeText;
        const modeBtn = qs('fmo-btn-spectate-mode');
        if (modeBtn) {
          modeBtn.classList.toggle('hidden', !frame.godModeSpectate);
          modeBtn.textContent = inFreeCam ? '🎥 Theo người' : '🕊️ Bay tự do';
        }
        const label = qs('fmo-spectate-name');
        if (label && inFreeCam) {
          label.textContent = `🏔️ ${freeCam.y.toFixed(1)}m`;
        }
      } else {
        specBar.classList.add('hidden');
      }
    }

    // One-shot audio FX
    for (const fx of frame.fxEvents || []) {
      if (seenAudioFxIds.has(fx.id)) continue;
      seenAudioFxIds.add(fx.id);
      if (!window.FigureMeOutAudio) continue;
      if (fx.type === 'smoke_pop') window.FigureMeOutAudio.playSmokePop();
      else if (fx.type === 'flash_boom') window.FigureMeOutAudio.playFlashBang();
      else if (fx.type === 'grenade_bounce') window.FigureMeOutAudio.playGrenadeBounce?.();
      else if (fx.type === 'crate_pick' && fx.actorId === me.id) {
        window.FigureMeOutAudio.playCratePickup();
        const names = { smoke: '💨 Nhặt +1 Bom khói!', flash: '⚡ Nhặt +1 Bom sáng!', visor: '🛡️ Nhặt Mặt nạ che trán!', reroll: '🔀 Nhặt Đổi số mới!' };
        if (names[fx.loot]) showToast(names[fx.loot]);
      } else if (fx.type === 'visor_on' && fx.actorId === me.id) window.FigureMeOutAudio.playVisorOn();
      else if (fx.type === 'code_reroll' && fx.actorId === me.id) window.FigureMeOutAudio.playReroll();
      else if (fx.type === 'force_spin' && fx.actorId === me.id) {
        if (window.FigureMeOutAudio.playForceSpin) window.FigureMeOutAudio.playForceSpin();
        showToast('🌀 Núp góc quá lâu — bị xoay ra & lộ vị trí 3s!', true);
      }
    }
    if (seenAudioFxIds.size > 160) {
      Array.from(seenAudioFxIds).slice(0, 80).forEach((id) => seenAudioFxIds.delete(id));
    }
  }

  function renderKillFeed(state) {
    const el = qs('fmo-killfeed');
    if (!el) return;
    const feed = (state && state.killFeed) || [];
    el.innerHTML = feed.slice(0, 4).map((item) => (
      `<div class="fmo-kf-item"><b>${escapeHtml(item.killerName)}</b> <span class="fmo-kf-code">${escapeHtml(item.code)}</span> ➜ ${escapeHtml(item.victimName)}</div>`
    )).join('');
  }

  function bindLobbyControls() {
    const mapGroup = (containerId, attr, key, isNum = false) => {
      const el = qs(containerId);
      if (!el) return;
      el.addEventListener('click', (e) => {
        const btn = e.target.closest(`button[data-${attr}]`);
        if (!btn || !lastState || lastState.hostId !== lastState.myPlayerId) return;
        const raw = btn.dataset[attr];
        sendLobbyConfig({ [key]: isNum ? Number(raw) : raw });
      });
    };
    mapGroup('fmo-cfg-mode', 'fmomode', 'mode', false);
    mapGroup('fmo-cfg-map', 'fmomap', 'mapId', false);
    mapGroup('fmo-cfg-digits', 'fmodigits', 'digitCount', true);
    mapGroup('fmo-cfg-rounds', 'fmorounds', 'rounds', true);
    mapGroup('fmo-cfg-dur', 'fmodur', 'roundDurationSec', true);
    mapGroup('fmo-cfg-anticamp', 'fmoanticamp', 'antiCampSec', true);
    mapGroup('fmo-cfg-bots', 'fmobots', 'botCount', true);
    mapGroup('fmo-cfg-botdiff', 'fmobotdiff', 'botDifficulty', false);
  }

  function beginGrenadeAim(kind) {
    if (!lastState || lastState.phase !== FMO_PHASES.PLAYING) return;
    const me = latestFrame && latestFrame.me;
    if (!me || !me.alive) return;
    if (kind === 'smoke' && !(me.smokeCount > 0)) return;
    if (kind === 'flash' && !(me.flashCount > 0)) return;
    if (aimingGrenade === kind) return;

    aimingGrenade = kind;
    renderer3d?.setGrenadeAim?.(kind);
    if (window.FigureMeOutAudio && window.FigureMeOutAudio.playPinPull) {
      window.FigureMeOutAudio.playPinPull();
    }
    const bar = qs('fmo-throw-bar');
    const lbl = qs('fmo-throw-label');
    if (bar) bar.classList.remove('hidden');
    if (lbl) {
      lbl.textContent = kind === 'smoke'
        ? '💨 Đang ngắm Bom Khói — Thả để ném!'
        : '⚡ Đang ngắm Flashbang — Thả để ném!';
    }
    qs('fmo-btn-smoke')?.classList.toggle('active', kind === 'smoke');
    qs('fmo-btn-flash')?.classList.toggle('active', kind === 'flash');
  }

  function cancelGrenadeAim() {
    if (!aimingGrenade && aimBtnPointerId === null) return;
    aimingGrenade = null;
    aimBtnPointerId = null;
    renderer3d?.setGrenadeAim?.(null);
    qs('fmo-throw-bar')?.classList.add('hidden');
    qs('fmo-btn-smoke')?.classList.remove('active');
    qs('fmo-btn-flash')?.classList.remove('active');
  }

  function releaseGrenadeThrow() {
    if (!aimingGrenade) return;
    const kind = aimingGrenade;
    aimingGrenade = null;
    aimBtnPointerId = null;
    qs('fmo-throw-bar')?.classList.add('hidden');
    qs('fmo-btn-smoke')?.classList.remove('active');
    qs('fmo-btn-flash')?.classList.remove('active');
    renderer3d?.setGrenadeAim?.(null);
    renderer3d?.triggerThrowAnim?.(kind);
    if (window.FigureMeOutAudio && window.FigureMeOutAudio.playThrowWhoosh) {
      window.FigureMeOutAudio.playThrowWhoosh();
    }
    emit(kind === 'smoke' ? 'fmo:throwSmoke' : 'fmo:throwFlash', { yaw: localYaw, pitch: localPitch });
  }

  function bindGrenadeHoldButton(id, kind) {
    const btn = qs(id);
    if (!btn) return;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (window.FigureMeOutAudio) window.FigureMeOutAudio.unlock();
      aimBtnPointerId = e.pointerId;
      aimBtnLastX = e.clientX;
      aimBtnLastY = e.clientY;
      btn.setPointerCapture?.(e.pointerId);
      beginGrenadeAim(kind);
    });
    btn.addEventListener('pointermove', (e) => {
      if (aimingGrenade !== kind || aimBtnPointerId !== e.pointerId) return;
      if (latestFrame && latestFrame.me && latestFrame.me.forceSpinMs > 0) return;
      const dx = e.clientX - aimBtnLastX;
      const dy = e.clientY - aimBtnLastY;
      aimBtnLastX = e.clientX;
      aimBtnLastY = e.clientY;
      const sens = isZooming() ? 0.0022 : 0.0052;
      localYaw -= dx * sens;
      localPitch = Math.max(-1.2, Math.min(1.2, localPitch - dy * sens));
    });
    btn.addEventListener('pointerup', (e) => {
      if (aimBtnPointerId !== e.pointerId) return;
      e.preventDefault();
      e.stopPropagation();
      releaseGrenadeThrow();
    });
    btn.addEventListener('pointercancel', (e) => {
      if (aimBtnPointerId !== e.pointerId) return;
      cancelGrenadeAim();
    });
  }

  function bindGameControls() {
    const aimZone = qs('fmo-aim-zone');
    const bindInstant = (id, handler) => {
      const btn = qs(id);
      if (!btn) return;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (window.FigureMeOutAudio) window.FigureMeOutAudio.unlock();
        handler(e);
      });
    };

    // Unified aim/look zone: supports BOTH touch drag & mouse drag, plus optional PC Pointer Lock
    if (aimZone) {
      aimZone.addEventListener('contextmenu', (e) => e.preventDefault());
      aimZone.addEventListener('dblclick', () => {
        if (!isMobileDevice() && aimZone.requestPointerLock) {
          try { aimZone.requestPointerLock(); } catch {}
        }
      });
      aimZone.addEventListener('mousedown', (e) => {
        if (!lastState || lastState.phase !== FMO_PHASES.PLAYING) return;
        if (e.button === 2 && aimingGrenade) {
          cancelGrenadeAim();
          return;
        }
        if (document.pointerLockElement !== aimZone) return;
        if (e.button === 2) {
          keys.zoom = true;
          emitRealtimeInput(true);
        } else if (e.button === 0) {
          if (aimingGrenade) releaseGrenadeThrow();
          else takeCameraSnap();
        }
      });
      aimZone.addEventListener('pointerdown', (e) => {
        if (!lastState || (lastState.phase !== FMO_PHASES.PLAYING && lastState.phase !== FMO_PHASES.COUNTDOWN)) return;
        if (document.pointerLockElement === aimZone) return;
        if (window.FigureMeOutAudio) window.FigureMeOutAudio.unlock();
        swipeState.active = true;
        swipeState.id = e.pointerId;
        swipeState.lastX = e.clientX;
        swipeState.lastY = e.clientY;
        aimZone.setPointerCapture?.(e.pointerId);
      });
      aimZone.addEventListener('pointermove', (e) => {
        if (!lastState || (lastState.phase !== FMO_PHASES.PLAYING && lastState.phase !== FMO_PHASES.COUNTDOWN)) return;
        if (latestFrame && latestFrame.me && latestFrame.me.forceSpinMs > 0) return;
        if (document.pointerLockElement === aimZone) {
          const sens = isZooming() ? 0.0010 : 0.0024;
          const minPitch = (canUseGodFreeCam() && spectateMode === 'freecam') ? -1.48 : -1.2;
          localYaw -= (e.movementX || 0) * sens;
          localPitch = Math.max(minPitch, Math.min(1.2, localPitch - (e.movementY || 0) * sens));
          return;
        }
        if (!swipeState.active || swipeState.id !== e.pointerId) return;
        const dx = e.clientX - swipeState.lastX;
        const dy = e.clientY - swipeState.lastY;
        swipeState.lastX = e.clientX;
        swipeState.lastY = e.clientY;
        const sens = isZooming() ? 0.0022 : 0.0052;
        const minPitch = (canUseGodFreeCam() && spectateMode === 'freecam') ? -1.48 : -1.2;
        localYaw -= dx * sens;
        localPitch = Math.max(minPitch, Math.min(1.2, localPitch - dy * sens));
      });
      const endLook = (e) => {
        if (swipeState.id === e.pointerId) {
          swipeState.active = false;
          swipeState.id = null;
        }
      };
      aimZone.addEventListener('pointerup', endLook);
      aimZone.addEventListener('pointercancel', endLook);
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('mouseup', (e) => {
        if (e.button === 2) {
          keys.zoom = false;
          emitRealtimeInput(true);
        }
      });

      document.addEventListener('mousedown', (e) => {
        if (e.button === 2 && aimingGrenade) {
          cancelGrenadeAim();
        }
      });

      document.addEventListener('keydown', (e) => {
        if (!lastState || (lastState.phase !== FMO_PHASES.PLAYING && lastState.phase !== FMO_PHASES.COUNTDOWN)) return;
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;

        const code = e.code;
        if (code === 'Escape' && aimingGrenade) { e.preventDefault(); cancelGrenadeAim(); return; }
        if (canUseGodFreeCam()) {
          if (code === 'KeyF' && !e.repeat) { toggleSpectateMode(); return; }
          if (spectateMode === 'freecam') {
            if (code === 'Space' || code === 'KeyE') {
              if (code === 'Space') e.preventDefault();
              keys.flyUp = true;
              return;
            }
            if (code === 'KeyC' || code === 'ControlLeft' || code === 'ControlRight' || code === 'KeyQ') {
              keys.flyDown = true;
              return;
            }
          }
        }
        if (code === 'KeyW' || code === 'ArrowUp') keys.forward = true;
        else if (code === 'KeyS' || code === 'ArrowDown') keys.back = true;
        else if (code === 'KeyA' || code === 'ArrowLeft') keys.left = true;
        else if (code === 'KeyD' || code === 'ArrowRight') keys.right = true;
        else if (code === 'ShiftLeft' || code === 'ShiftRight') keys.sprint = true;
        else if ((code === 'ControlLeft' || code === 'ControlRight' || code === 'KeyC') && !e.repeat) toggleCrouch();
        else if ((code === 'KeyZ' || code === 'KeyX') && !e.repeat) toggleProne();
        else if (code === 'Space' && !e.repeat) { e.preventDefault(); triggerJump(); }
        else if (code === 'KeyV' && !e.repeat) { zoomToggled = !zoomToggled; syncPostureButtons(); emitRealtimeInput(true); }
        else if (code === 'KeyR' && !e.repeat) takeCameraSnap();
        else if (code === 'KeyQ' && !e.repeat) beginGrenadeAim('smoke');
        else if (code === 'KeyE' && !e.repeat) beginGrenadeAim('flash');
        else if (code === 'KeyF' && !e.repeat) emit('fmo:useUtility');
        else if (code === 'Tab') { e.preventDefault(); cycleSpectateTarget(); }
        else if (code === 'Backspace') { e.preventDefault(); backspaceDigit(); }
        else if (/^(Digit|Numpad)[0-9]$/.test(code) && !e.repeat) {
          appendDigit(code.slice(-1));
        }
      });

      document.addEventListener('keyup', (e) => {
        const code = e.code;
        if (code === 'KeyW' || code === 'ArrowUp') keys.forward = false;
        else if (code === 'KeyS' || code === 'ArrowDown') keys.back = false;
        else if (code === 'KeyA' || code === 'ArrowLeft') keys.left = false;
        else if (code === 'KeyD' || code === 'ArrowRight') keys.right = false;
        else if (code === 'ShiftLeft' || code === 'ShiftRight') keys.sprint = false;
        else if (code === 'Space' || code === 'KeyE') {
          keys.flyUp = false;
          if (code === 'KeyE' && aimingGrenade === 'flash') releaseGrenadeThrow();
        } else if (code === 'KeyC' || code === 'ControlLeft' || code === 'ControlRight' || code === 'KeyQ') {
          keys.flyDown = false;
          if (code === 'KeyQ' && aimingGrenade === 'smoke') releaseGrenadeThrow();
        }
      });
    }

    // Topbar controls (Pointer lock, Fullscreen + landscape lock, Mute, End game)
    qs('fmo-btn-lock')?.addEventListener('click', () => {
      if (aimZone && aimZone.requestPointerLock) {
        try { aimZone.requestPointerLock(); } catch {}
      }
    });
    qs('fmo-btn-fullscreen')?.addEventListener('click', async () => {
      try {
        if (!document.fullscreenElement) {
          await document.documentElement.requestFullscreen?.();
          await screen?.orientation?.lock?.('landscape')?.catch?.(() => {});
        } else {
          await document.exitFullscreen?.();
        }
      } catch {}
    });
    // Big Center Keypad Button + Close button
    bindInstant('fmo-btn-open-keypad', () => setKeypadOpen(!keypadOpen));
    bindInstant('fmo-btn-close-keypad', () => setKeypadOpen(false));

    // Tap-to-zoom minimap card
    bindInstant('fmo-minimap-box', () => {
      minimapExpanded = !minimapExpanded;
      qs('fmo-minimap-box')?.classList.toggle('expanded', minimapExpanded);
      if (latestFrame) renderMinimap(latestFrame);
    });

    // UI action buttons (instant pointerdown so taps never lag or drag camera)
    qs('fmo-polaroid')?.addEventListener('click', togglePolaroidZoom);
    qs('fmo-polaroid-close')?.addEventListener('click', (e) => {
      e.stopPropagation();
      dismissPolaroid();
    });
    bindInstant('fmo-btn-camera', takeCameraSnap);
    bindInstant('fmo-btn-zoom', () => {
      zoomToggled = !zoomToggled;
      syncPostureButtons();
      emitRealtimeInput(true);
    });
    bindGrenadeHoldButton('fmo-btn-smoke', 'smoke');
    bindGrenadeHoldButton('fmo-btn-flash', 'flash');
    bindInstant('fmo-btn-cancel-throw', cancelGrenadeAim);
    bindInstant('fmo-btn-utility', () => emit('fmo:useUtility'));
    bindInstant('fmo-btn-crouch', toggleCrouch);
    bindInstant('fmo-btn-prone', toggleProne);
    bindInstant('fmo-btn-jump', triggerJump);
    bindInstant('fmo-btn-sprint', () => {
      mobileSprintToggled = !mobileSprintToggled;
      syncPostureButtons();
      emitRealtimeInput(true);
    });
    qs('fmo-btn-spectate-mode')?.addEventListener('click', toggleSpectateMode);
    qs('fmo-btn-spectate-next')?.addEventListener('click', cycleSpectateTarget);
    const bindHoldBtn = (id, onChange) => {
      const btn = qs(id);
      if (!btn) return;
      const setState = (val) => {
        onChange(val);
        btn.classList.toggle('active', val);
      };
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        btn.setPointerCapture?.(e.pointerId);
        setState(true);
      });
      const release = () => setState(false);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
    };
    bindHoldBtn('fmo-btn-fly-up', (v) => { flyUpHeld = v; });
    bindHoldBtn('fmo-btn-fly-down', (v) => { flyDownHeld = v; });
    qs('fmo-btn-mute')?.addEventListener('click', () => {
      if (!window.FigureMeOutAudio) return;
      const muted = window.FigureMeOutAudio.toggleMute();
      const b = qs('fmo-btn-mute');
      if (b) b.textContent = muted ? '🔇' : '🔊';
    });
    qs('fmo-btn-end-game')?.addEventListener('click', () => emit('fmo:hostEndGame'));
    qs('fmo-btn-back-lobby')?.addEventListener('click', () => {
      if (ctx && typeof ctx.emitAck === 'function') ctx.emitAck('game:restart', {});
    });
    qs('fmo-dismiss-rotate')?.addEventListener('click', () => {
      portraitDismissed = true;
      updateOrientationPrompt();
    });

    // Always-visible 3x4 numeric keypad (instant pointerdown)
    const numpad = qs('fmo-numpad');
    if (numpad) {
      numpad.addEventListener('pointerdown', (e) => {
        const btn = e.target.closest('button[data-key]');
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        if (window.FigureMeOutAudio) window.FigureMeOutAudio.unlock();
        const k = btn.dataset.key;
        if (k === 'back') backspaceDigit();
        else if (k === 'clear') clearDigits();
        else appendDigit(k);
      });
    }

    // Always-visible left virtual joystick
    const joy = qs('fmo-joystick');
    const knob = qs('fmo-joystick-knob');
    if (joy && knob) {
      const resetJoy = () => {
        joyState.active = false;
        joyState.id = null;
        joyState.moveX = 0;
        joyState.moveZ = 0;
        knob.style.transform = 'translate(0px, 0px)';
        emitRealtimeInput(true);
      };
      const updateJoy = (cx, cy) => {
        const dx = cx - joyState.startX;
        const dy = cy - joyState.startY;
        const maxR = 36;
        const dist = Math.hypot(dx, dy);
        const clamped = Math.min(dist, maxR);
        const nx = dist > 0.01 ? dx / dist : 0;
        const ny = dist > 0.01 ? dy / dist : 0;
        knob.style.transform = `translate(${nx * clamped}px, ${ny * clamped}px)`;
        joyState.moveX = (nx * clamped) / maxR;
        joyState.moveZ = -(ny * clamped) / maxR;
      };
      joy.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const rect = joy.getBoundingClientRect();
        joyState.active = true;
        joyState.id = e.pointerId;
        joyState.startX = rect.left + rect.width / 2;
        joyState.startY = rect.top + rect.height / 2;
        joy.setPointerCapture?.(e.pointerId);
        updateJoy(e.clientX, e.clientY);
      });
      joy.addEventListener('pointermove', (e) => {
        if (!joyState.active || joyState.id !== e.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        updateJoy(e.clientX, e.clientY);
      });
      joy.addEventListener('pointerup', (e) => { if (joyState.id === e.pointerId) resetJoy(); });
      joy.addEventListener('pointercancel', (e) => { if (joyState.id === e.pointerId) resetJoy(); });
    }

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('resize', updateOrientationPrompt);
      window.addEventListener('orientationchange', updateOrientationPrompt);
    }
  }

  const plugin = {
    id: 'figure-me-out',
    name: 'Figure Me Out 3D',
    icon: '🔢',
    minPlayers: 1,
    maxPlayers: 12,
    viewId: 'view-figure-me-out',
    lobbyContainerId: 'lobby-config-figure-me-out',
    rulesContentId: 'rules-content-figure-me-out',
    rulesTabLabel: '🔢 Figure Me Out',
    phaseDurationsMs: {
      FMO_COUNTDOWN: 4000,
      FMO_PLAYING: 180000,
      FMO_ROUND_END: 5000,
    },

    init(pluginCtx) {
      ctx = pluginCtx;
      bindLobbyControls();
      bindGameControls();
    },

    getStartStatus(state, isHost) {
      const count = (state && state.players && state.players.length) || 0;
      if (!isHost) {
        return { canStart: false, label: 'Chờ chủ phòng bắt đầu...' };
      }
      if (count < 1) {
        return { canStart: false, label: 'Cần tối thiểu 1 người chơi' };
      }
      if (count > 12) {
        return { canStart: false, label: 'Tối đa 12 người chơi' };
      }
      const cfg = (state && state.lobbyConfigs && state.lobbyConfigs['figure-me-out']) || {};
      if (count === 1 && !(cfg.botCount > 0)) {
        return { canStart: true, label: 'Bắt đầu (Tự kèm 3 Bot AI)' };
      }
      return { canStart: true, label: 'Bắt đầu Figure Me Out 3D' };
    },

    renderLobby(state, isHost) {
      lastState = state;
      const cfg = (state && state.lobbyConfigs && state.lobbyConfigs['figure-me-out']) || {};
      const mark = (containerId, attr, val) => {
        const el = qs(containerId);
        if (!el) return;
        el.querySelectorAll('button').forEach((btn) => {
          btn.classList.toggle('active', String(btn.dataset[attr]) === String(val));
          btn.disabled = !isHost;
        });
      };
      mark('fmo-cfg-mode', 'fmomode', cfg.mode || 'survival');
      mark('fmo-cfg-map', 'fmomap', cfg.mapId || 'santorini');
      mark('fmo-cfg-digits', 'fmodigits', cfg.digitCount || 4);
      mark('fmo-cfg-rounds', 'fmorounds', cfg.rounds || 1);
      mark('fmo-cfg-dur', 'fmodur', cfg.roundDurationSec || 180);
      mark('fmo-cfg-anticamp', 'fmoanticamp', cfg.antiCampSec !== undefined ? cfg.antiCampSec : 15);
      mark('fmo-cfg-bots', 'fmobots', cfg.botCount || 0);
      mark('fmo-cfg-botdiff', 'fmobotdiff', cfg.botDifficulty || 'normal');
    },

    onStateChange(nextState) {
      lastState = nextState;
      if (!nextState || nextState.phase === FMO_PHASES.LOBBY || nextState.gameType !== 'figure-me-out') {
        this.onLeaveView();
      }
    },

    renderGame(state) {
      lastState = state;
      const isHost = state.hostId === state.myPlayerId;
      const endBtn = qs('fmo-btn-end-game');
      if (endBtn) endBtn.classList.toggle('hidden', !isHost || state.phase === FMO_PHASES.GAME_OVER);

      const roundEl = qs('fmo-hud-round');
      if (roundEl) {
        roundEl.textContent = state.totalRounds > 1 ? `Hiệp ${state.round}/${state.totalRounds}` : (state.config?.mode === 'deathmatch' ? 'Đấu Điểm' : (state.config?.mode === 'team' ? 'Đấu Đội' : 'Sinh Tử'));
      }

      // Mount 3D scene when entering match
      const wrap = qs('fmo-canvas-wrap');
      const mapId = (state.config && state.config.mapId) || 'santorini';
      if (wrap && typeof window.createFigureMeOut3D === 'function') {
        if (!renderer3d) renderer3d = window.createFigureMeOut3D(wrap);
        if (!mounted3d || activeMapId !== mapId) {
          mounted3d = true;
          activeMapId = mapId;
          posSynced = false;
          renderer3d.mount(mapId, { onFrameTick });
        }
      }

      renderCodePad();
      renderKillFeed(state);
      updateOrientationPrompt();

      // Countdown Overlay
      const cdOv = qs('fmo-countdown-overlay');
      if (cdOv) cdOv.classList.toggle('hidden', state.phase !== FMO_PHASES.COUNTDOWN);

      // Round End Overlay
      const reOv = qs('fmo-round-end-overlay');
      if (reOv) {
        const show = state.phase === FMO_PHASES.ROUND_END && state.roundSummary;
        reOv.classList.toggle('hidden', !show);
        if (show) {
          const rs = state.roundSummary;
          const title = qs('fmo-re-title');
          if (title) title.textContent = `Hết Hiệp ${rs.round}/${rs.totalRounds} — ${rs.winnerName || 'Kết thúc'}`;
          const list = qs('fmo-re-codes');
          if (list) {
            list.innerHTML = (rs.revealedCodes || []).map((r) => (
              `<div class="fmo-reveal-chip"><span>${escapeHtml(r.name)}</span><b>${escapeHtml(r.code)}</b></div>`
            )).join('');
          }
        }
      }

      // Game Over Overlay
      const goOv = qs('fmo-game-over-overlay');
      if (goOv) {
        const show = state.phase === FMO_PHASES.GAME_OVER && state.finalSummary;
        goOv.classList.toggle('hidden', !show);
        if (show) {
          if (document.pointerLockElement && document.exitPointerLock) {
            try { document.exitPointerLock(); } catch {}
          }
          const fs = state.finalSummary;
          const title = qs('fmo-go-title');
          if (title) title.textContent = `🏆 Chiến thắng: ${fs.winnerName || 'Hoàn tất'}`;
          const tbody = qs('fmo-go-tbody');
          if (tbody) {
            tbody.innerHTML = (fs.rankings || []).map((r, i) => (
              `<tr><td>#${i + 1}</td><td>${escapeHtml(r.name)}${r.isBot ? ' 🤖' : ''}</td><td>${r.kills}</td><td>${r.deaths}</td><td>${r.wrongGuesses}</td><td><b>${r.score}</b></td></tr>`
            )).join('');
          }
          const backBtn = qs('fmo-btn-back-lobby');
          if (backBtn) backBtn.classList.toggle('hidden', !isHost);
          if (window.FigureMeOutAudio) window.FigureMeOutAudio.playVictory();
        }
      }
    },

    onRealtimeFrame(frame) {
      if (!frame || !frame.me) return;
      latestFrame = frame;
      const me = frame.me;

      const dist = Math.hypot(me.x - localX, me.z - localZ);
      if (!posSynced || dist > 3.5 || !me.alive) {
        localX = me.x;
        localY = me.y;
        localZ = me.z;
        localVy = 0;
        localGrounded = true;
        if (!posSynced) {
          localYaw = me.yaw;
          localPitch = me.pitch;
        }
        posSynced = true;
      } else {
        localX += (me.x - localX) * 0.18;
        localZ += (me.z - localZ) * 0.18;
        // Smooth vertical reconciliation so jumping feels crisp and never rubber-bands
        const dy = Math.abs(me.y - localY);
        if (dy > 1.6) {
          localY = me.y;
        } else if (localGrounded && dy > 0.15) {
          localY += (me.y - localY) * 0.25;
        }
      }

      if (renderer3d) renderer3d.applyRealtimeFrame(frame);
      if (me.alive) {
        freeCam.initialized = false;
        spectateMode = 'freecam';
        flyUpHeld = false;
        flyDownHeld = false;
        keys.flyUp = false;
        keys.flyDown = false;
        localPitch = Math.max(-1.2, Math.min(1.2, localPitch));
      } else if (frame.godModeSpectate && spectateMode === 'freecam' && !freeCam.initialized) {
        enterFreeCam(me);
      } else if (!frame.godModeSpectate && spectateMode !== 'follow') {
        cycleSpectateTarget();
      }
      updateHud(frame);
      renderMinimap(frame);
    },

    updateTimers(state, serverOffsetMs) {
      if (!state || !state.timerEndsAt) return;
      const rem = Math.max(0, state.timerEndsAt - (Date.now() + (serverOffsetMs || 0)));
      const timerEl = qs('fmo-hud-timer');
      if (timerEl) {
        timerEl.textContent = formatTime(rem);
        timerEl.classList.toggle('urgent', state.phase === FMO_PHASES.PLAYING && rem <= 45000);
      }
      if (state.phase === FMO_PHASES.COUNTDOWN) {
        const sec = Math.max(0, Math.ceil(rem / 1000));
        const numEl = qs('fmo-countdown-num');
        if (numEl) numEl.textContent = sec > 0 ? String(sec) : 'GÕ!';
        if (sec !== lastCountdownNum) {
          lastCountdownNum = sec;
          if (window.FigureMeOutAudio) window.FigureMeOutAudio.playCountdownBeep(sec === 0);
        }
      } else {
        lastCountdownNum = null;
      }
    },

    onLeaveView() {
      if (renderer3d) renderer3d.unmount();
      mounted3d = false;
      activeMapId = null;
      posSynced = false;
      latestFrame = null;
      typedDigits = '';
      zoomToggled = false;
      localStance = 'stand';
      jumpQueued = false;
      setKeypadOpen(false);
      cancelGrenadeAim();
      mobileSprintToggled = false;
      localVy = 0;
      localGrounded = true;
      dismissPolaroid();
      minimapExpanded = false;
      qs('fmo-minimap-box')?.classList.remove('expanded');
      seenAudioFxIds.clear();
      freeCam.initialized = false;
      spectateMode = 'freecam';
      flyUpHeld = false;
      flyDownHeld = false;
      qs('fmo-skill-cluster')?.classList.remove('hidden');
      qs('fmo-center-dock')?.classList.remove('hidden');
      qs('fmo-move-cluster')?.classList.remove('hidden');
      qs('fmo-freecam-controls')?.classList.add('hidden');
      keys.forward = keys.back = keys.left = keys.right = keys.sprint = keys.crouch = keys.jump = keys.zoom = keys.flyUp = keys.flyDown = false;
      if (typeof document !== 'undefined' && document.pointerLockElement && document.exitPointerLock) {
        try { document.exitPointerLock(); } catch {}
      }
    },

    getNoteRoles() {
      return [];
    },
  };

  if (typeof window !== 'undefined' && window.GameRegistry && typeof window.GameRegistry.register === 'function') {
    window.GameRegistry.register(plugin);
  }
})();
