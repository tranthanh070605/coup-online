(() => {
  'use strict';

  const PA_PHASES = {
    LOBBY: 'LOBBY',
    LOADOUT: 'PA_LOADOUT',
    PLAYING: 'PA_PLAYING',
    ROUND_END: 'PA_ROUND_END',
    GAME_OVER: 'PA_GAME_OVER',
  };

  const PA_MODES = [
    { id: 'mission', label: '🍞 Điệp Vụ Mật' },
    { id: 'elimination', label: '🎯 Sinh Tử Thuần' },
    { id: 'points_3r', label: '🏆 Đấu 3 Hiệp' },
  ];

  const PA_MAPS = [
    { id: 'park', label: '⛲ Công Viên' },
    { id: 'rooftop', label: '🏙️ Sân Thượng' },
    { id: 'station', label: '🚆 Sân Ga' },
  ];

  const DEFAULT_WEAPON_SVG =
    '<svg viewBox="0 0 120 40" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M12 16h74l4 3h22v4H90l-4 2H68l-2 11h-8l1-11H42l-5 11H28l3-11H12v-9zm18-3h18v3H30v-3z"/></svg>';

  const PA_WEAPONS_META = {
    pistol: {
      id: 'pistol',
      name: 'Súng lục giảm thanh',
      icon: '🔫',
      desc: 'Tầm trung • 1 HP • 6 viên',
      svg: '<svg viewBox="0 0 120 40" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M22 12h54v4h30v6H76v2H62l-3 14h-11l3-14H32l-4-2v-6l-6-1v-3z"/></svg>',
    },
    shotgun: {
      id: 'shotgun',
      name: 'Shotgun',
      icon: '💥',
      desc: '5 tia chùm • Áp sát 2 HP • 2 viên',
      svg: '<svg viewBox="0 0 120 40" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M6 19l16-4h48v-2h44v5H84v4H68l-2 3H54l-2 9h-8l1-9H26L9 31l-3-12z"/></svg>',
    },
    sniper: {
      id: 'sniper',
      name: 'Súng tỉa',
      icon: '🎯',
      desc: 'Zoom 3.2x • 2 HP hạ ngay • 2 viên',
      svg: '<svg viewBox="0 0 120 40" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M4 21l18-3h26v-3h6v-3h20v3h6v3h38v3H80v2H60l-3 11h-8l2-11H38l-3 6h-7l1-6H6l-2-2z"/></svg>',
    },
  };

  const PA_ITEMS_META = {
    shield: { id: 'shield', name: 'Khiên Lông Thép', icon: '🛡️', short: 'Khiên' },
    whistle: { id: 'whistle', name: 'Còi Loạn Đàn', icon: '📢', short: 'Còi' },
    smoke: { id: 'smoke', name: 'Bom Khói Lông', icon: '💨', short: 'Khói' },
    turbo: { id: 'turbo', name: 'Hạt Tăng Lực', icon: '⚡', short: 'Tăng lực' },
    decoy: { id: 'decoy', name: 'Bù Nhìn Gây Nhiễu', icon: '📡', short: 'Bù nhìn' },
    radar: { id: 'radar', name: 'Xung Radar Mini', icon: '🔭', short: 'Radar' },
  };

  const TURN_SPEED = 2.45;
  const MIN_PITCH = -0.75;
  const MAX_PITCH = 0.85;

  let ctx = null;
  let renderer3d = null;
  let lastState = null;
  let latestFrame = null;
  let cachedCrumbs = [];
  let cachedCrates = [];
  let lastKnownItem = null;
  let autoLandscapeAttempted = false;
  let portraitDismissed = false;
  let minimapBgCache = { mapId: null, size: 0, canvas: null };
  let lastHudCache = {
    alive: '',
    kills: '',
    mode: '',
    hp: '',
    stamina: '',
    weaponId: '',
    ammo: '',
    barPct: '',
    panic: '',
    lock: '',
    zone: '',
    uav: '',
    buffs: '',
    item: '',
    slot0: '',
    slot1: '',
    timer: '',
  };

  // Local input state (camera yaw is strictly locked to pigeon facing direction!)
  const keys = {
    forward: false,
    back: false,
    left: false,
    right: false,
    sprint: false,
    fly: false,
    eat: false,
  };
  let joyState = { active: false, id: null, startX: 0, startY: 0, moveX: 0, moveZ: 0 };
  let aimDrag = { active: false, id: null, lastY: 0, lastX: 0 };

  let localYaw = 0;
  let localPitch = 0;
  let yawSynced = false;
  let drawn = false;
  let scoping = false;
  let lastInputSentAt = 0;
  let flapSoundCd = 0;
  let peckSoundCd = 0;

  function qs(id) {
    return typeof document !== 'undefined' ? document.getElementById(id) : null;
  }

  function escapeHtml(s) {
    if (window.GameRegistry && window.GameRegistry.escapeHtml) {
      return window.GameRegistry.escapeHtml(s);
    }
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function formatTime(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function ensureRenderer() {
    if (!renderer3d && typeof window.createPigeonAgents3D === 'function') {
      const wrap = qs('pa-canvas-wrap');
      if (wrap) renderer3d = window.createPigeonAgents3D(wrap);
    }
    return renderer3d;
  }

  function isMobileDevice() {
    if (typeof window === 'undefined') return false;
    try {
      if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
    } catch {}
    if (typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')) {
      return true;
    }
    return false;
  }

  async function requestLandscapeFullscreen() {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    try {
      if (!document.fullscreenElement && document.documentElement && typeof document.documentElement.requestFullscreen === 'function') {
        await document.documentElement.requestFullscreen();
      }
    } catch {}
    try {
      const orient = window.screen && window.screen.orientation;
      if (orient && typeof orient.lock === 'function') {
        await orient.lock('landscape');
      }
    } catch {}
    setTimeout(() => {
      if (renderer3d && typeof renderer3d.handleResize === 'function') {
        renderer3d.handleResize();
      }
      updateOrientationPrompt();
    }, 120);
  }

  function updateOrientationPrompt() {
    const overlay = qs('pa-rotate-overlay');
    if (!overlay) return;
    const inGameView = Boolean(lastState && lastState.gameType === 'pigeon-agents' && lastState.phase !== PA_PHASES.LOBBY);
    const isPortrait = typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
    const shouldShow = inGameView && isMobileDevice() && isPortrait && !portraitDismissed;
    overlay.classList.toggle('hidden', !shouldShow);
    if (!isPortrait && renderer3d && typeof renderer3d.handleResize === 'function') {
      renderer3d.handleResize();
    }
  }

  function getCurrentMoveInput() {
    let moveX = 0;
    let moveZ = 0;
    if (keys.forward) moveZ += 1;
    if (keys.back) moveZ -= 1;
    if (keys.left) moveX -= 1;
    if (keys.right) moveX += 1;
    if (joyState.active) {
      moveX = joyState.moveX;
      moveZ = joyState.moveZ;
    }
    return { moveX, moveZ };
  }

  function emitInput(force = false) {
    if (!ctx || !lastState || lastState.phase !== PA_PHASES.PLAYING) return;
    const now = performance.now();
    if (!force && now - lastInputSentAt < 55) return;
    lastInputSentAt = now;

    const { moveX, moveZ } = getCurrentMoveInput();
    const payload = {
      moveX,
      moveZ,
      turn: 0,
      yaw: localYaw,
      pitch: localPitch,
      sprint: keys.sprint,
      fly: keys.fly,
      eat: keys.eat,
      scoping,
      drawn,
    };

    if (typeof ctx.emitRealtime === 'function') {
      ctx.emitRealtime('pa:input', payload);
    }
  }

  function onFrameTick(dt) {
    if (!lastState || lastState.phase !== PA_PHASES.PLAYING) return;
    const me = latestFrame && latestFrame.me;
    if (!me || !me.alive) return;

    const { moveX, moveZ } = getCurrentMoveInput();
    if (renderer3d) {
      if (typeof renderer3d.setLocalViewState === 'function') {
        renderer3d.setLocalViewState({
          yaw: localYaw,
          pitch: localPitch,
          scoping,
          drawn,
          weaponId: me.weaponId,
        });
      } else {
        renderer3d.setLocalYawPitch(localYaw, localPitch);
      }
      if (typeof renderer3d.setLocalInput === 'function') {
        renderer3d.setLocalInput({
          moveX,
          moveZ,
          sprint: keys.sprint,
          fly: keys.fly,
          turbo: Boolean(me.turboMs > 0),
        });
      }
    }

    if (keys.fly && me.stamina > 0) {
      flapSoundCd -= dt;
      if (flapSoundCd <= 0 && window.PigeonAgentsAudio) {
        window.PigeonAgentsAudio.playFlap();
        flapSoundCd = 0.24;
      }
    }
    if (keys.eat) {
      peckSoundCd -= dt;
      if (peckSoundCd <= 0 && window.PigeonAgentsAudio) {
        window.PigeonAgentsAudio.playPeck();
        peckSoundCd = 0.34;
      }
    }

    emitInput(false);
  }

  async function fireWeapon() {
    if (!ctx || !lastState || lastState.phase !== PA_PHASES.PLAYING) return;
    const me = latestFrame && latestFrame.me;
    if (!me || !me.alive) return;
    if (!drawn) {
      drawn = true;
      if (renderer3d && typeof renderer3d.setLocalViewState === 'function') {
        renderer3d.setLocalViewState({ drawn: true });
      }
      updateSkillStates();
      emitInput(true);
    }
    const now = Date.now();
    if (me.gunLockedUntil && now < me.gunLockedUntil) {
      if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.playGunLock();
      const sec = ((me.gunLockedUntil - now) / 1000).toFixed(1);
      ctx.showToast(`🔒 Súng đang bị khóa ${sec}s do bắn nhầm bồ câu thường!`, true);
      return;
    }
    const aim =
      renderer3d && typeof renderer3d.getAimAnglesFromCrosshair === 'function'
        ? renderer3d.getAimAnglesFromCrosshair()
        : { yaw: localYaw, pitch: localPitch };
    const res = await ctx.emitGameEvent('pa:shoot', { yaw: aim.yaw, pitch: aim.pitch });
    if (res && res.ok && res.hitNpc && window.PigeonAgentsAudio) {
      window.PigeonAgentsAudio.playGunLock();
      ctx.showToast('🕊️ Bạn bắn nhầm bồ câu thường! Cả đàn hoảng loạn bay lên — khóa súng 5s!', true);
    }
  }

  function reloadWeapon() {
    if (!ctx || !lastState || lastState.phase !== PA_PHASES.PLAYING) return;
    ctx.emitGameEvent('pa:reload', {});
  }

  async function eatCrumbTap() {
    if (!ctx || !lastState || lastState.phase !== PA_PHASES.PLAYING) return;
    const me = latestFrame && latestFrame.me;
    if (!me || !me.alive) return;
    if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.playPeck();
    const res = await ctx.emitGameEvent('pa:eat', {});
    if (res && res.ok && res.swappedItemId && PA_ITEMS_META[res.swappedItemId]) {
      const meta = PA_ITEMS_META[res.swappedItemId];
      if (window.PigeonAgentsAudio && window.PigeonAgentsAudio.playCratePickup) {
        window.PigeonAgentsAudio.playCratePickup();
      }
      ctx.showToast(`🎒 Đã đổi sang ${meta.icon} ${meta.name}!`, false);
      return;
    }
    if (res && res.ok && res.ateCrumbId) {
      cachedCrumbs = cachedCrumbs.filter((c) => c[0] !== res.ateCrumbId);
      if (renderer3d && typeof renderer3d.removeCrumbImmediate === 'function') {
        renderer3d.removeCrumbImmediate(res.ateCrumbId);
      }
      if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.playCrumbEat();
    }
  }

  async function useHeldItem() {
    if (!ctx || !lastState || lastState.phase !== PA_PHASES.PLAYING) return;
    const me = latestFrame && latestFrame.me;
    if (!me || !me.alive || !me.item) return;
    const meta = PA_ITEMS_META[me.item];
    const res = await ctx.emitGameEvent('pa:useItem', {});
    if (res && res.ok && meta) {
      ctx.showToast(`${meta.icon} Đã dùng ${meta.name}!`, false);
      if (window.PigeonAgentsAudio) {
        if (res.usedItemId === 'smoke' && window.PigeonAgentsAudio.playSmoke) window.PigeonAgentsAudio.playSmoke();
        else if (res.usedItemId === 'turbo' && window.PigeonAgentsAudio.playTurbo) window.PigeonAgentsAudio.playTurbo();
        else if (res.usedItemId === 'radar' && window.PigeonAgentsAudio.playRadar) window.PigeonAgentsAudio.playRadar();
        else if (res.usedItemId === 'whistle' && window.PigeonAgentsAudio.playPanic) window.PigeonAgentsAudio.playPanic();
        else if (res.usedItemId === 'decoy' && window.PigeonAgentsAudio.playCratePickup) window.PigeonAgentsAudio.playCratePickup();
        else if (res.usedItemId === 'shield' && window.PigeonAgentsAudio.playCratePickup) window.PigeonAgentsAudio.playCratePickup();
      }
    }
  }

  function toggleDraw() {
    drawn = !drawn;
    if (renderer3d && typeof renderer3d.setLocalViewState === 'function') {
      renderer3d.setLocalViewState({ drawn });
    }
    updateSkillStates();
    emitInput(true);
  }

  function toggleScope() {
    scoping = !scoping;
    if (renderer3d && typeof renderer3d.setLocalViewState === 'function') {
      renderer3d.setLocalViewState({ scoping });
    }
    updateSkillStates();
    emitInput(true);
  }

  function updateSkillStates() {
    const me = latestFrame && latestFrame.me;
    const now = Date.now();

    const btnDraw = qs('pa-btn-draw');
    if (btnDraw) btnDraw.classList.toggle('active', drawn);
    const drawLabel = qs('pa-draw-label');
    if (drawLabel) drawLabel.textContent = drawn ? 'Đang cầm' : 'Đang cất';

    const btnScope = qs('pa-btn-scope');
    if (btnScope) btnScope.classList.toggle('active', scoping);

    const btnFly = qs('pa-btn-fly');
    if (btnFly) {
      btnFly.classList.toggle('active', keys.fly);
      btnFly.classList.toggle('low', Boolean(me && me.stamina < 18));
      const fill = qs('pa-fly-mini-fill');
      if (fill && me) {
        fill.style.width = `${Math.max(0, Math.min(100, (me.stamina / me.maxStamina) * 100))}%`;
        fill.style.background = me.stamina < 18 ? '#ef4444' : '#38bdf8';
      }
    }

    const btnEat = qs('pa-btn-eat');
    if (btnEat) {
      const near = Boolean(me && (me.nearCrumbId || me.nearMissionId || (me.item && me.nearCrate)));
      btnEat.classList.toggle('ready', near);
      btnEat.classList.toggle('active', keys.eat);
    }

    const slots =
      me && Array.isArray(me.skillSlots)
        ? me.skillSlots
        : [me && me.item ? { id: me.item, charges: 1 } : null, null];
    const slot0 = slots[0] || null;
    const slot1 = slots[1] || null;
    const meta0 = slot0 && slot0.id ? PA_ITEMS_META[slot0.id] : null;
    const key0 = slot0 && slot0.id ? `${slot0.id}:${slot0.charges || 1}` : '';

    const btnItem = qs('pa-btn-item');
    if (btnItem) {
      if (key0 !== lastHudCache.item) {
        lastHudCache.item = key0;
        btnItem.classList.toggle('empty', !meta0);
        btnItem.classList.toggle('ready', Boolean(meta0));
        const icoEl = qs('pa-item-ico');
        const lblEl = qs('pa-item-label');
        if (icoEl) icoEl.textContent = meta0 ? meta0.icon : '🎒';
        if (lblEl) lblEl.textContent = meta0 ? meta0.short : 'Trống';
      }
      btnItem.classList.toggle('hidden', !me || !me.alive);
    }

    const slot0El = qs('pa-slot-skill-0');
    if (slot0El && key0 !== lastHudCache.slot0) {
      lastHudCache.slot0 = key0;
      slot0El.classList.toggle('empty', !meta0);
      slot0El.classList.toggle('ready', Boolean(meta0));
      const icoEl = qs('pa-slot0-ico');
      const lblEl = qs('pa-slot0-label');
      if (icoEl) icoEl.textContent = meta0 ? meta0.icon : '🎒';
      if (lblEl) lblEl.textContent = meta0 ? meta0.short : 'Trống';
    }

    const slot1El = qs('pa-slot-skill-1');
    if (slot1El) {
      const meta1 = slot1 && slot1.id ? PA_ITEMS_META[slot1.id] : null;
      const key1 = slot1 && slot1.id ? `${slot1.id}:${slot1.charges || 1}` : '';
      slot1El.classList.toggle('hidden', !slot1);
      if (key1 !== lastHudCache.slot1) {
        lastHudCache.slot1 = key1;
        slot1El.classList.toggle('ready', Boolean(slot1));
        const icoEl = qs('pa-slot1-ico');
        const lblEl = qs('pa-slot1-label');
        if (icoEl) icoEl.textContent = meta1 ? meta1.icon : (slot1 ? slot1.icon || '✨' : '');
        if (lblEl) lblEl.textContent = meta1 ? meta1.short : (slot1 ? slot1.short || slot1.id : '');
      }
    }

    const btnFire = qs('pa-btn-fire');
    const fireLabel = qs('pa-fire-label');
    const crosshair = qs('pa-crosshair');
    const locked = Boolean(me && me.gunLockedUntil && now < me.gunLockedUntil);
    if (btnDraw) btnDraw.classList.toggle('locked', locked);
    if (btnFire) btnFire.classList.toggle('locked', locked);
    if (crosshair) crosshair.classList.toggle('locked', locked);
    if (fireLabel) {
      if (locked) {
        const s = Math.ceil((me.gunLockedUntil - now) / 1000);
        fireLabel.textContent = `Khóa ${s}s`;
      } else {
        fireLabel.textContent = 'Bắn';
      }
    }

    const scopeOverlay = qs('pa-scope-overlay');
    const binoSvg = qs('pa-bino-svg');
    if (scopeOverlay) {
      const isSniper = scoping && drawn && me && me.weaponId === 'sniper';
      scopeOverlay.classList.toggle('hidden', !scoping);
      scopeOverlay.classList.toggle('binocular', scoping && !isSniper);
      scopeOverlay.classList.toggle('sniper', isSniper);
      if (binoSvg) {
        binoSvg.classList.toggle('hidden', !(scoping && !isSniper));
      }
    }
  }

  function drawStaticMinimapBg(targetCtx, mapDef, size) {
    const mapW = mapDef.width || 46;
    const mapD = mapDef.depth || 46;
    const toPxX = (wx) => (0.5 + wx / mapW) * size;
    const toPxY = (wz) => (0.5 + wz / mapD) * size;

    targetCtx.fillStyle = 'rgba(15, 25, 38, 0.82)';
    targetCtx.fillRect(0, 0, size, size);

    // Subtle center crosshair grid
    targetCtx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    targetCtx.lineWidth = 1;
    targetCtx.beginPath();
    targetCtx.moveTo(size / 2, 0);
    targetCtx.lineTo(size / 2, size);
    targetCtx.moveTo(0, size / 2);
    targetCtx.lineTo(size, size / 2);
    targetCtx.stroke();

    // Map obstacles & landmarks (skip perimeter walls)
    for (const c of mapDef.colliders || []) {
      if (c.type === 'wall') continue;
      const rw = Math.max(2, (c.w / mapW) * size);
      const rh = Math.max(2, (c.d / mapD) * size);
      const rx = toPxX(c.x) - rw / 2;
      const ry = toPxY(c.z) - rh / 2;
      targetCtx.fillStyle = c.perchable ? 'rgba(148, 163, 184, 0.44)' : 'rgba(71, 85, 105, 0.72)';
      targetCtx.fillRect(rx, ry, rw, rh);
    }
  }

  function getMinimapBg(mapDef, size) {
    const mapId = mapDef.id || 'park';
    if (minimapBgCache.mapId === mapId && minimapBgCache.size === size && minimapBgCache.canvas) {
      return minimapBgCache.canvas;
    }
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      return null;
    }
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const oCtx = off.getContext && off.getContext('2d');
    if (!oCtx) return null;
    drawStaticMinimapBg(oCtx, mapDef, size);
    minimapBgCache = { mapId, size, canvas: off };
    return off;
  }

  function renderMinimap(frame) {
    const canvas = qs('pa-minimap');
    if (!canvas || typeof canvas.getContext !== 'function' || !frame) return;
    const hideMap = !lastState || lastState.phase !== PA_PHASES.PLAYING;
    canvas.classList.toggle('hidden', hideMap);
    if (hideMap) return;

    const mCtx = canvas.getContext('2d');
    if (!mCtx) return;
    const size = canvas.width || 128;
    const mapDef =
      window.PigeonAgentsMaps && typeof window.PigeonAgentsMaps.getMap === 'function'
        ? window.PigeonAgentsMaps.getMap(frame.mapId || 'park')
        : { id: frame.mapId || 'park', width: 46, depth: 46, colliders: [] };
    const mapW = mapDef.width || 46;
    const mapD = mapDef.depth || 46;
    const toPxX = (wx) => (0.5 + wx / mapW) * size;
    const toPxY = (wz) => (0.5 + wz / mapD) * size;

    mCtx.clearRect(0, 0, size, size);
    const bg = getMinimapBg(mapDef, size);
    if (bg && typeof mCtx.drawImage === 'function') {
      mCtx.drawImage(bg, 0, 0);
    } else {
      drawStaticMinimapBg(mCtx, mapDef, size);
    }

    // Safe zone circle in Elimination mode (shade danger area outside zone!)
    if (frame.safeZone && frame.safeZone.active) {
      const zcx = toPxX(frame.safeZone.x || 0);
      const zcy = toPxY(frame.safeZone.z || 0);
      const rPxX = Math.max(0.5, (frame.safeZone.radius / mapW) * size);
      const rPxY = Math.max(0.5, (frame.safeZone.radius / mapD) * size);

      mCtx.save();
      // Danger overlay outside the safe circle via even-odd rule
      if (typeof mCtx.rect === 'function' && typeof mCtx.ellipse === 'function') {
        mCtx.fillStyle = frame.safeZone.overtime ? 'rgba(220, 38, 38, 0.34)' : 'rgba(220, 38, 38, 0.22)';
        mCtx.beginPath();
        mCtx.rect(0, 0, size, size);
        mCtx.ellipse(zcx, zcy, rPxX, rPxY, 0, 0, Math.PI * 2);
        try {
          mCtx.fill('evenodd');
        } catch {
          mCtx.fill();
        }
      }

      // Dashed shrinking boundary ring
      mCtx.strokeStyle = frame.safeZone.overtime ? 'rgba(254, 202, 202, 0.95)' : 'rgba(248, 113, 113, 0.95)';
      mCtx.lineWidth = 1.8;
      if (typeof mCtx.setLineDash === 'function') mCtx.setLineDash([4, 3]);
      mCtx.beginPath();
      if (typeof mCtx.ellipse === 'function') {
        mCtx.ellipse(zcx, zcy, rPxX, rPxY, 0, 0, Math.PI * 2);
      } else {
        mCtx.arc(zcx, zcy, Math.max(1, rPxX), 0, Math.PI * 2);
      }
      mCtx.stroke();
      if (typeof mCtx.setLineDash === 'function') mCtx.setLineDash([]);

      // Random zone center crosshair marker
      mCtx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      mCtx.lineWidth = 1.2;
      mCtx.beginPath();
      mCtx.moveTo(zcx - 4, zcy);
      mCtx.lineTo(zcx + 4, zcy);
      mCtx.moveTo(zcx, zcy - 4);
      mCtx.lineTo(zcx, zcy + 4);
      mCtx.stroke();
      mCtx.restore();
    }

    // Active smoke clouds
    if (Array.isArray(frame.smokes) && frame.smokes.length > 0) {
      mCtx.fillStyle = 'rgba(203, 213, 225, 0.45)';
      for (const s of frame.smokes) {
        const rx = (s[4] / mapW) * size;
        mCtx.beginPath();
        mCtx.arc(toPxX(s[1]), toPxY(s[3]), Math.max(4, rx), 0, Math.PI * 2);
        mCtx.fill();
      }
    }

    // UAV flight path warning + live scanning circle
    if (frame.uav) {
      const u = frame.uav;
      mCtx.save();
      mCtx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      mCtx.lineWidth = 1.6;
      if (typeof mCtx.setLineDash === 'function') mCtx.setLineDash([4, 3]);
      mCtx.beginPath();
      mCtx.moveTo(toPxX(u.sx), toPxY(u.sz));
      mCtx.lineTo(toPxX(u.ex), toPxY(u.ez));
      mCtx.stroke();
      if (typeof mCtx.setLineDash === 'function') mCtx.setLineDash([]);

      if (u.ph === 'sweep') {
        const ux = toPxX(u.x);
        const uy = toPxY(u.z);
        const ur = Math.max(4, (u.r / mapW) * size);
        mCtx.fillStyle = 'rgba(14, 165, 233, 0.24)';
        mCtx.strokeStyle = 'rgba(125, 211, 252, 0.95)';
        mCtx.lineWidth = 1.5;
        mCtx.beginPath();
        mCtx.arc(ux, uy, ur, 0, Math.PI * 2);
        mCtx.fill();
        mCtx.stroke();

        // Drone center diamond
        mCtx.fillStyle = '#38bdf8';
        mCtx.beginPath();
        mCtx.arc(ux, uy, 3.2, 0, Math.PI * 2);
        mCtx.fill();
      }
      mCtx.restore();
    }

    // Mystery crates (purple dots with white rim)
    for (const cr of cachedCrates) {
      mCtx.fillStyle = '#c084fc';
      mCtx.beginPath();
      mCtx.arc(toPxX(cr[1]), toPxY(cr[3]), 3.1, 0, Math.PI * 2);
      mCtx.fill();
      mCtx.strokeStyle = '#ffffff';
      mCtx.lineWidth = 0.9;
      mCtx.stroke();
    }

    // Small active breadcrumbs (from delta cache)
    mCtx.fillStyle = 'rgba(251, 191, 36, 0.85)';
    for (const c of cachedCrumbs) {
      mCtx.beginPath();
      mCtx.arc(toPxX(c[1]), toPxY(c[3]), 1.5, 0, Math.PI * 2);
      mCtx.fill();
    }

    // Private Golden Mission spots
    if (frame.me && Array.isArray(frame.me.missionSpots)) {
      for (const m of frame.me.missionSpots) {
        if (m.done) continue;
        const mx = toPxX(m.x);
        const my = toPxY(m.z);
        mCtx.fillStyle = '#fde047';
        mCtx.beginPath();
        mCtx.arc(mx, my, 3.8, 0, Math.PI * 2);
        mCtx.fill();
        mCtx.strokeStyle = '#ffffff';
        mCtx.lineWidth = 1;
        mCtx.stroke();
      }
    }

    // Anti-cheat stealth rule: ONLY show alerted birds (touching/outside safe zone) as pulsing red dots
    const pulse = 0.5 + 0.5 * Math.sin(Date.now() * 0.012);
    const myEid = frame.me ? frame.me.eid : null;
    let myBirdData = null;
    for (const raw of frame.birds || []) {
      const id = Array.isArray(raw) ? raw[0] : raw.id;
      const x = Array.isArray(raw) ? raw[1] : raw.x;
      const z = Array.isArray(raw) ? raw[3] : raw.z;
      const al = Array.isArray(raw) ? Boolean(raw[8] & 2) : Boolean(raw.al);
      if (id === myEid) {
        myBirdData = { x, z, al };
        continue;
      }
      if (al) {
        const ax = toPxX(x);
        const ay = toPxY(z);
        mCtx.strokeStyle = `rgba(255, 255, 255, ${0.45 + pulse * 0.5})`;
        mCtx.lineWidth = 1.4;
        mCtx.beginPath();
        mCtx.arc(ax, ay, 4.4 + pulse * 2.2, 0, Math.PI * 2);
        mCtx.stroke();
        mCtx.fillStyle = '#ef4444';
        mCtx.beginPath();
        mCtx.arc(ax, ay, 3.5, 0, Math.PI * 2);
        mCtx.fill();
      }
    }

    // Decoy fake red dots (look IDENTICAL to alerted enemies!)
    if (Array.isArray(frame.decoys) && frame.decoys.length > 0) {
      for (const d of frame.decoys) {
        const dx = toPxX(d[0]);
        const dy = toPxY(d[1]);
        mCtx.strokeStyle = `rgba(255, 255, 255, ${0.45 + pulse * 0.5})`;
        mCtx.lineWidth = 1.4;
        mCtx.beginPath();
        mCtx.arc(dx, dy, 4.4 + pulse * 2.2, 0, Math.PI * 2);
        mCtx.stroke();
        mCtx.fillStyle = '#ef4444';
        mCtx.beginPath();
        mCtx.arc(dx, dy, 3.5, 0, Math.PI * 2);
        mCtx.fill();
      }
    }

    // Private mini-radar hits (visible ONLY to radar owner)
    if (Array.isArray(frame.radarHits) && frame.radarHits.length > 0) {
      for (const rh of frame.radarHits) {
        const hx = toPxX(rh[0]);
        const hy = toPxY(rh[1]);
        mCtx.strokeStyle = `rgba(52, 211, 153, ${0.5 + pulse * 0.5})`;
        mCtx.lineWidth = 1.8;
        mCtx.beginPath();
        mCtx.arc(hx, hy, 5.2 + pulse * 3, 0, Math.PI * 2);
        mCtx.stroke();
        mCtx.fillStyle = '#fb7185';
        mCtx.beginPath();
        mCtx.arc(hx, hy, 3.5, 0, Math.PI * 2);
        mCtx.fill();
      }
    }

    // Player self directional arrow + subtle FOV wedge (+ red warning halo if touching bo / scanned by UAV)
    if (myBirdData && frame.me && frame.me.alive) {
      const sx = toPxX(myBirdData.x);
      const sy = toPxY(myBirdData.z);
      const fx = Math.sin(localYaw);
      const fz = Math.cos(localYaw);
      const rx = -fz;
      const rz = fx;

      if (myBirdData.al || frame.me.outsideZone || frame.me.uavScanned) {
        mCtx.strokeStyle = `rgba(239, 68, 68, ${0.55 + pulse * 0.45})`;
        mCtx.lineWidth = 2;
        mCtx.beginPath();
        mCtx.arc(sx, sy, 7.5 + pulse * 2.5, 0, Math.PI * 2);
        mCtx.stroke();
      }

      // Live expanding emerald mini-radar sonar sweep on minimap when radar is active
      if (frame.me.radarMs > 0) {
        const rangePx = (14 / mapW) * size;
        const wave = (Date.now() % 1100) / 1100;
        mCtx.save();
        mCtx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
        mCtx.lineWidth = 1.2;
        if (typeof mCtx.setLineDash === 'function') mCtx.setLineDash([3, 3]);
        mCtx.beginPath();
        mCtx.arc(sx, sy, rangePx, 0, Math.PI * 2);
        mCtx.stroke();
        if (typeof mCtx.setLineDash === 'function') mCtx.setLineDash([]);

        mCtx.fillStyle = `rgba(52, 211, 153, ${(1 - wave) * 0.16})`;
        mCtx.strokeStyle = `rgba(52, 211, 153, ${(1 - wave) * 0.9})`;
        mCtx.lineWidth = 1.6;
        mCtx.beginPath();
        mCtx.arc(sx, sy, Math.max(2, rangePx * wave), 0, Math.PI * 2);
        mCtx.fill();
        mCtx.stroke();
        mCtx.restore();
      }

      // Subtle FOV wedge
      const spread = 0.55;
      const fovLen = 18;
      mCtx.fillStyle = 'rgba(56, 189, 248, 0.22)';
      mCtx.beginPath();
      mCtx.moveTo(sx, sy);
      mCtx.lineTo(sx + (fx - rx * spread) * fovLen, sy + (fz - rz * spread) * fovLen);
      mCtx.lineTo(sx + (fx + rx * spread) * fovLen, sy + (fz + rz * spread) * fovLen);
      mCtx.closePath();
      mCtx.fill();

      // Bright cyan directional triangle
      mCtx.fillStyle = '#38bdf8';
      mCtx.strokeStyle = '#ffffff';
      mCtx.lineWidth = 1;
      mCtx.beginPath();
      mCtx.moveTo(sx + fx * 6.5, sy + fz * 6.5);
      mCtx.lineTo(sx - fx * 4.5 + rx * 4.2, sy - fz * 4.5 + rz * 4.2);
      mCtx.lineTo(sx - fx * 4.5 - rx * 4.2, sy - fz * 4.5 - rz * 4.2);
      mCtx.closePath();
      mCtx.fill();
      mCtx.stroke();
    }
  }

  function updateHudFromFrame(frame) {
    if (!frame) return;
    const now = Date.now();
    const me = frame.me;

    const aliveText = `${frame.aliveCount}`;
    if (aliveText !== lastHudCache.alive) {
      lastHudCache.alive = aliveText;
      const aliveEl = qs('pa-hud-alive');
      if (aliveEl) aliveEl.textContent = aliveText;
    }

    if (me) {
      const killsText = `${me.kills || 0}`;
      if (killsText !== lastHudCache.kills) {
        lastHudCache.kills = killsText;
        const killsEl = qs('pa-hud-kills');
        if (killsEl) killsEl.textContent = killsText;
      }
    }

    const modeEl = qs('pa-hud-mode');
    if (modeEl && me) {
      const modeText =
        frame.mode === 'mission'
          ? `🍞 ${me.completedMissions}/3`
          : frame.mode === 'points_3r'
          ? `Hiệp ${frame.round}/${frame.totalRounds}`
          : '🎯 Sinh tử';
      if (modeText !== lastHudCache.mode) {
        lastHudCache.mode = modeText;
        modeEl.textContent = modeText;
        modeEl.classList.remove('hidden');
      }
    }

    if (me) {
      const hpText = '❤️'.repeat(Math.max(0, me.hp)) + '🖤'.repeat(Math.max(0, me.maxHp - me.hp));
      if (hpText !== lastHudCache.hp) {
        lastHudCache.hp = hpText;
        const hpEl = qs('pa-hud-hp');
        if (hpEl) hpEl.textContent = hpText;
      }

      const stamTextVal = `${me.stamina}`;
      if (stamTextVal !== lastHudCache.stamina) {
        lastHudCache.stamina = stamTextVal;
        const stamFill = qs('pa-stamina-fill');
        const stamText = qs('pa-stamina-text');
        const pct = Math.max(0, Math.min(100, (me.stamina / me.maxStamina) * 100));
        if (stamFill) {
          stamFill.style.width = `${pct}%`;
          stamFill.classList.toggle('low', me.stamina < 20);
        }
        if (stamText) stamText.textContent = stamTextVal;
      }

      const wId = me.weaponId || 'pistol';
      const w = PA_WEAPONS_META[wId] || PA_WEAPONS_META.pistol;
      if (wId !== lastHudCache.weaponId) {
        lastHudCache.weaponId = wId;
        const svgEl = qs('pa-weapon-svg');
        if (svgEl) svgEl.innerHTML = w.svg || DEFAULT_WEAPON_SVG;
        const drawBox = qs('pa-btn-draw');
        if (drawBox) drawBox.title = `${w.name} — Cất / Rút súng (Q)`;
      }

      const reloading = Boolean(me.reloadingUntil && now < me.reloadingUntil);
      const ammoText = reloading
        ? `${((me.reloadingUntil - now) / 1000).toFixed(1)}s`
        : `${me.ammo}/${me.maxAmmo}`;
      if (ammoText !== lastHudCache.ammo) {
        lastHudCache.ammo = ammoText;
        const ammoEl = qs('pa-weapon-ammo');
        if (ammoEl) ammoEl.textContent = ammoText;
      }

      const drawBox = qs('pa-btn-draw');
      if (drawBox) drawBox.classList.toggle('reloading', reloading);
      const barFill = qs('pa-weapon-bar-fill');
      if (barFill) {
        let pct = me.maxAmmo > 0 ? (me.ammo / me.maxAmmo) * 100 : 0;
        if (reloading && me.reloadingDurationMs > 0) {
          const remain = Math.max(0, me.reloadingUntil - now);
          pct = Math.max(0, Math.min(100, (1 - remain / me.reloadingDurationMs) * 100));
        }
        const pctStr = `${Math.round(pct)}%`;
        if (pctStr !== lastHudCache.barPct) {
          lastHudCache.barPct = pctStr;
          barFill.style.width = pctStr;
        }
      }

      const eatBar = qs('pa-eat-bar');
      const eatFill = qs('pa-eat-bar-fill');
      if (eatBar && eatFill) {
        const show = me.eatingProgress > 0.02;
        eatBar.classList.toggle('hidden', !show);
        if (show) eatFill.style.width = `${Math.round(me.eatingProgress * 100)}%`;
      }

      const specBar = qs('pa-spectate-bar');
      if (specBar) specBar.classList.toggle('hidden', me.alive || lastState?.phase !== PA_PHASES.PLAYING);
      const skillsEl = qs('pa-skills');
      if (skillsEl) skillsEl.classList.toggle('hidden', !me.alive);
      const joyEl = qs('pa-joystick');
      if (joyEl) joyEl.classList.toggle('hidden', !me.alive);
      const drawEl = qs('pa-btn-draw');
      if (drawEl) drawEl.classList.toggle('hidden', !me.alive);
      const subSlotsEl = qs('pa-sub-slots');
      if (subSlotsEl) subSlotsEl.classList.toggle('hidden', !me.alive);
    }

    const panicBanner = qs('pa-panic-banner');
    if (panicBanner) {
      const rem = frame.panicRemainingMs || 0;
      const panicText = rem > 0 ? `🕊️ ĐÀN BỒ CÂU HOẢNG LOẠN — BAY LÊN NGAY! (${(rem / 1000).toFixed(1)}s)` : '';
      if (panicText !== lastHudCache.panic) {
        lastHudCache.panic = panicText;
        panicBanner.classList.toggle('hidden', !panicText);
        if (panicText) panicBanner.textContent = panicText;
      }
    }

    const lockBanner = qs('pa-lock-banner');
    if (lockBanner && me) {
      const lockRem = Math.max(0, (me.gunLockedUntil || 0) - now);
      const lockText = lockRem > 0 ? `🔒 Bắn nhầm NPC! Khóa súng ${(lockRem / 1000).toFixed(1)}s` : '';
      if (lockText !== lastHudCache.lock) {
        lastHudCache.lock = lockText;
        lockBanner.classList.toggle('hidden', !lockText);
        if (lockText) lockBanner.textContent = lockText;
      }
    }

    // Safe zone alert banner & red screen border vignette
    const zoneBanner = qs('pa-zone-banner');
    const viewEl = qs('view-pigeon-agents');
    const zoneActive = Boolean(frame.safeZone && frame.safeZone.active);
    const outsideZone = Boolean(me && me.alive && me.outsideZone && zoneActive);
    if (viewEl) viewEl.classList.toggle('zone-hit', outsideZone);
    if (zoneBanner) {
      let zoneKey = '';
      if (outsideZone) {
        zoneKey = 'danger';
      } else if (zoneActive && me && me.alive) {
        zoneKey = frame.safeZone.overtime ? 'overtime' : 'safe';
      }
      if (zoneKey !== lastHudCache.zone) {
        lastHudCache.zone = zoneKey;
        zoneBanner.classList.toggle('hidden', !zoneKey);
        zoneBanner.classList.toggle('safe-hint', zoneKey === 'safe');
        if (zoneKey === 'danger') {
          zoneBanner.textContent = '⚠️ CHẠM BO — VỊ TRÍ CỦA BẠN ĐANG LỘ TRÊN MINIMAP!';
        } else if (zoneKey === 'overtime') {
          zoneBanner.textContent = '🔴 BO CUỐI ĐANG KHÉP — HẠ ĐỐI THỦ CUỐI CÙNG!';
        } else if (zoneKey === 'safe') {
          zoneBanner.textContent = '🌀 Bo an toàn đang thu hẹp — chạm bo sẽ lộ minimap!';
        }
      }
    }

    // UAV radar warning banner
    const uavBanner = qs('pa-uav-banner');
    if (uavBanner) {
      let uavKey = '';
      if (me && me.alive && me.uavScanned) {
        uavKey = 'scanned';
      } else if (frame.uav && frame.uav.ph === 'warn') {
        uavKey = 'warn';
      } else if (frame.uav && frame.uav.ph === 'sweep') {
        uavKey = 'sweep';
      }
      if (uavKey !== lastHudCache.uav) {
        lastHudCache.uav = uavKey;
        uavBanner.classList.toggle('hidden', !uavKey);
        uavBanner.classList.toggle('danger', uavKey === 'scanned');
        if (uavKey === 'scanned') {
          uavBanner.textContent = '🛸 UAV ĐÃ QUÉT TRÚNG BẠN — LỘ VỊ TRÍ!';
        } else if (uavKey === 'warn') {
          uavBanner.textContent = '🛸 UAV chuẩn bị bay qua! Xem đường bay trên minimap';
        } else if (uavKey === 'sweep') {
          uavBanner.textContent = '🛸 UAV đang quét — núp dưới tán cây / cầu vượt / khói!';
        }
      }
    }

    // Active buff chips (Shield, Turbo, Jammer, Radar)
    const buffsEl = qs('pa-buff-pills');
    if (buffsEl && me) {
      const chips = [];
      if (me.shieldMs > 0) chips.push(`<span class="pa-buff-chip shield">🛡️ ${Math.ceil(me.shieldMs / 1000)}s</span>`);
      if (me.turboMs > 0) chips.push(`<span class="pa-buff-chip turbo">⚡ ${Math.ceil(me.turboMs / 1000)}s</span>`);
      if (me.jamMs > 0) chips.push(`<span class="pa-buff-chip jam">📡 ${Math.ceil(me.jamMs / 1000)}s</span>`);
      if (me.radarMs > 0) chips.push(`<span class="pa-buff-chip radar">🔭 ${Math.ceil(me.radarMs / 1000)}s</span>`);
      const buffsKey = chips.join('');
      if (buffsKey !== lastHudCache.buffs) {
        lastHudCache.buffs = buffsKey;
        buffsEl.innerHTML = buffsKey;
      }
    }

    updateSkillStates();
  }

  function bindHoldButton(el, onDown, onUp) {
    if (!el) return;
    let activePointerId = null;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (activePointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      activePointerId = e.pointerId !== undefined ? e.pointerId : -1;
      if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.unlock();
      el.classList?.add('pressed');
      el.setPointerCapture?.(e.pointerId);
      onDown();
    });
    const end = (e) => {
      const pid = e && e.pointerId !== undefined ? e.pointerId : -1;
      if (activePointerId === null || (e && e.type !== 'pointercancel' && pid !== activePointerId)) return;
      e?.preventDefault?.();
      e?.stopPropagation?.();
      activePointerId = null;
      el.classList?.remove('pressed');
      onUp();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
  }

  function bindTapButton(el, onTap) {
    if (!el) return;
    let lastPointerAt = 0;
    let pressTimer = null;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      lastPointerAt = Date.now();
      if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.unlock();
      el.classList?.add('pressed');
      if (pressTimer) clearTimeout(pressTimer);
      pressTimer = setTimeout(() => {
        el.classList?.remove('pressed');
        pressTimer = null;
      }, 110);
      onTap();
    });
    el.addEventListener('click', (e) => {
      if (Date.now() - lastPointerAt <= 400) {
        e?.preventDefault?.();
        return;
      }
      if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.unlock();
      onTap();
    });
  }

  function bindControlsOnce() {
    const joy = qs('pa-joystick');
    const knob = qs('pa-joystick-knob');
    if (joy && knob) {
      const maxR = 38;
      const updateJoyPos = (clientX, clientY) => {
        let dx = clientX - joyState.startX;
        let dy = clientY - joyState.startY;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR) {
          dx = (dx / dist) * maxR;
          dy = (dy / dist) * maxR;
        }
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
        joyState.moveX = dx / maxR; // omnidirectional strafe relative to camera yaw
        joyState.moveZ = -dy / maxR; // up = forward
      };
      joy.addEventListener('pointerdown', (e) => {
        if (joyState.active) return;
        e.preventDefault();
        e.stopPropagation();
        if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.unlock();
        const rect = joy.getBoundingClientRect();
        joyState.active = true;
        joyState.id = e.pointerId;
        joyState.startX = rect.left + rect.width / 2;
        joyState.startY = rect.top + rect.height / 2;
        joy.setPointerCapture?.(e.pointerId);
        if (typeof e.clientX === 'number' && typeof e.clientY === 'number') {
          updateJoyPos(e.clientX, e.clientY);
          emitInput(true);
        }
      });
      joy.addEventListener('pointermove', (e) => {
        if (!joyState.active || e.pointerId !== joyState.id) return;
        updateJoyPos(e.clientX, e.clientY);
      });
      const resetJoy = (e) => {
        if (!joyState.active) return;
        if (e && e.pointerId !== joyState.id && e.type !== 'pointercancel') return;
        joyState.active = false;
        joyState.id = null;
        joyState.moveX = 0;
        joyState.moveZ = 0;
        knob.style.transform = 'translate(0, 0)';
        emitInput(true);
      };
      joy.addEventListener('pointerup', resetJoy);
      joy.addEventListener('pointercancel', resetJoy);
    }

    // Full-screen drag zone behind UI for decoupled smooth aiming (lower sensitivity when zoomed)
    const aimZone = qs('pa-aim-zone');
    if (aimZone) {
      aimZone.addEventListener('pointerdown', (e) => {
        if (e.button === 2 || aimDrag.active) return;
        aimDrag.active = true;
        aimDrag.id = e.pointerId;
        aimDrag.lastY = e.clientY;
        aimDrag.lastX = e.clientX;
        aimZone.setPointerCapture?.(e.pointerId);
      });
      aimZone.addEventListener('pointermove', (e) => {
        if (!aimDrag.active || e.pointerId !== aimDrag.id) return;
        const dy = e.clientY - aimDrag.lastY;
        const dx = e.clientX - aimDrag.lastX;
        aimDrag.lastY = e.clientY;
        aimDrag.lastX = e.clientX;
        const sens = scoping ? 0.0022 : 0.006;
        localPitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, localPitch - dy * sens));
        localYaw -= dx * sens;
      });
      const endAim = (e) => {
        if (!aimDrag.active) return;
        if (e && e.pointerId !== aimDrag.id && e.type !== 'pointercancel') return;
        aimDrag.active = false;
        aimDrag.id = null;
      };
      aimZone.addEventListener('pointerup', endAim);
      aimZone.addEventListener('pointercancel', endAim);

      // PC: click canvas to request Pointer Lock for effortless FPS-style aiming
      aimZone.addEventListener('click', () => {
        if (!lastState || lastState.phase !== PA_PHASES.PLAYING) return;
        if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
          if (typeof document !== 'undefined' && document.pointerLockElement !== aimZone && aimZone.requestPointerLock) {
            try { aimZone.requestPointerLock(); } catch {}
          }
        }
      });
      aimZone.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        toggleScope();
      });
    }

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('mousemove', (e) => {
        if (!lastState || lastState.gameType !== 'pigeon-agents' || lastState.phase !== PA_PHASES.PLAYING) return;
        if (document.pointerLockElement !== qs('pa-aim-zone')) return;
        const sens = scoping ? 0.0012 : 0.0032;
        localYaw -= (e.movementX || 0) * sens;
        localPitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, localPitch - (e.movementY || 0) * sens));
      });
      document.addEventListener('mousedown', (e) => {
        if (!lastState || lastState.gameType !== 'pigeon-agents' || lastState.phase !== PA_PHASES.PLAYING) return;
        if (document.pointerLockElement !== qs('pa-aim-zone')) return;
        if (e.button === 0) fireWeapon();
        else if (e.button === 2) toggleScope();
      });
    }

    // Skill buttons
    bindHoldButton(
      qs('pa-btn-fly'),
      () => {
        keys.fly = true;
        emitInput(true);
      },
      () => {
        keys.fly = false;
        emitInput(true);
      },
    );
    bindHoldButton(
      qs('pa-btn-eat'),
      () => {
        keys.eat = true;
        eatCrumbTap();
        emitInput(true);
      },
      () => {
        keys.eat = false;
        emitInput(true);
      },
    );
    bindTapButton(qs('pa-btn-scope'), () => toggleScope());
    bindTapButton(qs('pa-btn-draw'), () => toggleDraw());
    bindTapButton(qs('pa-btn-fire'), () => fireWeapon());
    bindTapButton(qs('pa-btn-reload'), () => reloadWeapon());
    bindTapButton(qs('pa-btn-item'), () => useHeldItem());
    bindTapButton(qs('pa-slot-skill-0'), () => useHeldItem());
    bindTapButton(qs('pa-slot-skill-1'), () => {});
    bindTapButton(qs('pa-btn-settings'), () => {
      qs('pa-settings-menu')?.classList.toggle('hidden');
    });

    qs('pa-btn-mute')?.addEventListener('click', () => {
      if (!window.PigeonAgentsAudio) return;
      const m = window.PigeonAgentsAudio.toggleMute();
      const b = qs('pa-btn-mute');
      if (b) b.textContent = m ? '🔇' : '🔊';
    });

    qs('pa-btn-fullscreen')?.addEventListener('click', async () => {
      try {
        if (!document.fullscreenElement) {
          await requestLandscapeFullscreen();
        } else {
          await document.exitFullscreen?.();
        }
      } catch {
        // Ignore if unsupported
      }
    });

    qs('pa-btn-enter-landscape')?.addEventListener('click', async () => {
      await requestLandscapeFullscreen();
      updateOrientationPrompt();
    });

    qs('pa-btn-dismiss-rotate')?.addEventListener('click', () => {
      portraitDismissed = true;
      updateOrientationPrompt();
    });

    // Auto-landscape on first touch gesture inside Pigeon Agents view on mobile
    qs('view-pigeon-agents')?.addEventListener('pointerdown', () => {
      if (isMobileDevice() && !autoLandscapeAttempted) {
        autoLandscapeAttempted = true;
        requestLandscapeFullscreen();
      }
    });

    // Auto-landscape when host taps Start Game from lobby on mobile
    qs('btn-start-game')?.addEventListener('click', () => {
      if (lastState && lastState.gameType === 'pigeon-agents' && isMobileDevice()) {
        autoLandscapeAttempted = true;
        requestLandscapeFullscreen();
      }
    });

    qs('pa-btn-end-game')?.addEventListener('click', () => {
      if (ctx) ctx.emitGameEvent('pa:hostEndGame', {});
    });

    qs('pa-btn-spectate-next')?.addEventListener('click', () => {
      if (renderer3d) renderer3d.nextSpectate();
    });

    qs('pa-btn-back-lobby')?.addEventListener('click', () => {
      if (ctx) ctx.emitAck('game:restart', {});
    });

    // Weapon selection cards in PA_LOADOUT (also triggers mobile auto-landscape!)
    const wGrid = qs('pa-weapon-grid');
    if (wGrid) {
      wGrid.addEventListener('click', (e) => {
        const card = e.target.closest('button[data-weapon]');
        if (!card || !ctx) return;
        if (isMobileDevice()) {
          autoLandscapeAttempted = true;
          requestLandscapeFullscreen();
        }
        ctx.emitGameEvent('pa:pickWeapon', { weaponId: card.dataset.weapon });
      });
    }

    // Lobby config buttons (flat payload!)
    qs('pa-cfg-mode')?.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-pamode]');
      if (!b || !lastState || lastState.hostId !== lastState.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { mode: b.dataset.pamode });
    });
    qs('pa-cfg-map')?.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-pamap]');
      if (!b || !lastState || lastState.hostId !== lastState.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { mapId: b.dataset.pamap });
    });
    qs('pa-cfg-npc')?.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-panpc]');
      if (!b || !lastState || lastState.hostId !== lastState.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { npcCount: Number(b.dataset.panpc) });
    });
    qs('pa-cfg-dur')?.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-padur]');
      if (!b || !lastState || lastState.hostId !== lastState.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { roundDurationSec: Number(b.dataset.padur) });
    });
    qs('pa-cfg-extras')?.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-paextras]');
      if (!b || !lastState || lastState.hostId !== lastState.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { enableExtras: b.dataset.paextras === '1' });
    });

    // Keyboard controls for PC
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('keydown', (e) => {
        if (!lastState || lastState.gameType !== 'pigeon-agents' || lastState.phase !== PA_PHASES.PLAYING) return;
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
        const code = e.code;
        if (code === 'KeyW' || code === 'ArrowUp') keys.forward = true;
        else if (code === 'KeyS' || code === 'ArrowDown') keys.back = true;
        else if (code === 'KeyA' || code === 'ArrowLeft') keys.left = true;
        else if (code === 'KeyD' || code === 'ArrowRight') keys.right = true;
        else if (code === 'ShiftLeft' || code === 'ShiftRight') keys.sprint = true;
        else if (code === 'Space') {
          e.preventDefault();
          keys.fly = true;
        } else if (code === 'KeyE') {
          if (!keys.eat) eatCrumbTap();
          keys.eat = true;
        }
        else if (code === 'KeyQ' || code === 'Digit1') toggleDraw();
        else if (code === 'KeyF') toggleScope();
        else if (code === 'KeyR') reloadWeapon();
        else if (code === 'KeyG') useHeldItem();
      });

      window.addEventListener('keyup', (e) => {
        const code = e.code;
        if (code === 'KeyW' || code === 'ArrowUp') keys.forward = false;
        else if (code === 'KeyS' || code === 'ArrowDown') keys.back = false;
        else if (code === 'KeyA' || code === 'ArrowLeft') keys.left = false;
        else if (code === 'KeyD' || code === 'ArrowRight') keys.right = false;
        else if (code === 'ShiftLeft' || code === 'ShiftRight') keys.sprint = false;
        else if (code === 'Space') keys.fly = false;
        else if (code === 'KeyE') keys.eat = false;
      });

      window.addEventListener('resize', () => {
        updateOrientationPrompt();
      });
      window.addEventListener('orientationchange', () => {
        updateOrientationPrompt();
        setTimeout(() => {
          updateOrientationPrompt();
          if (renderer3d && typeof renderer3d.handleResize === 'function') renderer3d.handleResize();
        }, 180);
      });
    }
  }

  function renderScoreboardRows(rows) {
    return (rows || [])
      .map(
        (r, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${escapeHtml(r.name)}${r.alive ? '' : ' 💀'}</td>
        <td>${r.kills}</td>
        <td>${r.npcHits}</td>
        <td>${r.completedMissions}</td>
        <td><strong>${r.score}</strong></td>
      </tr>`,
      )
      .join('');
  }

  const plugin = {
    id: 'pigeon-agents',
    name: 'Pigeon Agents 3D',
    icon: '🕊️',
    minPlayers: 2,
    maxPlayers: 10,
    viewId: 'view-pigeon-agents',
    lobbyContainerId: 'lobby-config-pigeon-agents',
    rulesContentId: 'rules-pigeon-agents',
    rulesTabLabel: '🕊️ Pigeon Agents 3D',
    phaseDurationsMs: {
      [PA_PHASES.LOADOUT]: 10000,
      [PA_PHASES.PLAYING]: 180000,
      [PA_PHASES.ROUND_END]: 6000,
    },

    init(pluginCtx) {
      ctx = pluginCtx;
      bindControlsOnce();
    },

    getStartStatus(state, isHost) {
      const count = (state && Array.isArray(state.players) && state.players.length) || 0;
      if (!isHost) return { canStart: false, label: 'Chờ chủ phòng bắt đầu...' };
      if (count < 2) return { canStart: false, label: `Cần thêm ${2 - count} người chơi` };
      if (count > 10) return { canStart: false, label: 'Tối đa 10 người chơi' };
      return { canStart: true, label: '🕊️ Bắt đầu Pigeon Agents 3D' };
    },

    renderLobby(state, isHost) {
      lastState = state;
      const cfg = (state && state.lobbyConfigs && state.lobbyConfigs['pigeon-agents']) || state.paConfig || {
        mode: 'mission',
        mapId: 'park',
        npcCount: 28,
        roundDurationSec: 180,
      };
      qs('pa-cfg-mode')?.querySelectorAll('button[data-pamode]').forEach((b) => {
        b.classList.toggle('active', b.dataset.pamode === cfg.mode);
        b.disabled = !isHost;
      });
      qs('pa-cfg-map')?.querySelectorAll('button[data-pamap]').forEach((b) => {
        b.classList.toggle('active', b.dataset.pamap === cfg.mapId);
        b.disabled = !isHost;
      });
      qs('pa-cfg-npc')?.querySelectorAll('button[data-panpc]').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.panpc) === Number(cfg.npcCount));
        b.disabled = !isHost;
      });
      qs('pa-cfg-dur')?.querySelectorAll('button[data-padur]').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.padur) === Number(cfg.roundDurationSec));
        b.disabled = !isHost;
      });
      const extrasOn = cfg.enableExtras !== false;
      qs('pa-cfg-extras')?.querySelectorAll('button[data-paextras]').forEach((b) => {
        b.classList.toggle('active', (b.dataset.paextras === '1') === extrasOn);
        b.disabled = !isHost;
      });
    },

    renderGame(state) {
      lastState = state;
      const pa = state.pa || {};
      const isHost = state.hostId === state.myPlayerId;

      const r3d = ensureRenderer();
      if (r3d) {
        r3d.mount(pa.mapId || 'park', { onFrameTick });
      }

      const endBtn = qs('pa-btn-end-game');
      if (endBtn) endBtn.classList.toggle('hidden', !isHost || state.phase === PA_PHASES.GAME_OVER);

      const loadoutEl = qs('pa-loadout-overlay');
      const resultEl = qs('pa-result-overlay');
      if (loadoutEl) loadoutEl.classList.toggle('hidden', state.phase !== PA_PHASES.LOADOUT);
      if (resultEl) {
        const showResult = state.phase === PA_PHASES.ROUND_END || state.phase === PA_PHASES.GAME_OVER;
        resultEl.classList.toggle('hidden', !showResult);
        if (showResult) {
          const titleEl = qs('pa-result-title');
          const subEl = qs('pa-result-sub');
          const bodyEl = qs('pa-result-tbody');
          const backBtn = qs('pa-btn-back-lobby');
          if (titleEl) {
            titleEl.textContent = state.phase === PA_PHASES.ROUND_END ? `🏁 Hết hiệp ${pa.round}/${pa.totalRounds}` : '🏆 Kết thúc trận đấu!';
          }
          if (subEl) {
            subEl.textContent =
              state.phase === PA_PHASES.ROUND_END && pa.roundSummary
                ? pa.roundSummary.reason
                : pa.winReason || '';
          }
          if (bodyEl) {
            bodyEl.innerHTML = renderScoreboardRows(pa.scoreboard || []);
          }
          if (backBtn) {
            backBtn.classList.toggle('hidden', state.phase !== PA_PHASES.GAME_OVER || !isHost);
          }
        }
      }

      if (state.phase === PA_PHASES.LOADOUT) {
        yawSynced = false;
        drawn = false;
        scoping = false;
        cachedCrumbs = [];
        cachedCrates = [];
        lastKnownItem = null;
        autoLandscapeAttempted = false;
        portraitDismissed = false;
        qs('pa-weapon-grid')?.querySelectorAll('button[data-weapon]').forEach((card) => {
          card.classList.toggle('selected', card.dataset.weapon === pa.myWeaponId);
        });
      }

      if (isMobileDevice()) {
        try {
          if (window.screen && window.screen.orientation && typeof window.screen.orientation.lock === 'function') {
            window.screen.orientation.lock('landscape').catch(() => {});
          }
        } catch {}
      }
      updateOrientationPrompt();
    },

    onRealtimeFrame(frame) {
      if (!frame) return;
      latestFrame = frame;
      if (Array.isArray(frame.crumbs)) {
        cachedCrumbs = frame.crumbs.map((c) => (Array.isArray(c) ? c : [c.id, c.x, c.y, c.z]));
      }
      if (Array.isArray(frame.crates)) {
        cachedCrates = frame.crates.map((c) => (Array.isArray(c) ? c : [c.id, c.x, c.y, c.z]));
      }
      if (frame.me && frame.me.item !== lastKnownItem) {
        if (frame.me.item && PA_ITEMS_META[frame.me.item] && lastKnownItem === null) {
          const meta = PA_ITEMS_META[frame.me.item];
          if (ctx && typeof ctx.showToast === 'function') {
            ctx.showToast(`🎒 Nhặt được ${meta.icon} ${meta.name}! (Bấm G / 🎒 để dùng)`, false);
          }
          if (window.PigeonAgentsAudio && window.PigeonAgentsAudio.playCratePickup) {
            window.PigeonAgentsAudio.playCratePickup();
          }
        }
        lastKnownItem = frame.me.item || null;
      }
      if (!yawSynced && frame.me && frame.birds) {
        const myBird = frame.birds.find((b) => (Array.isArray(b) ? b[0] === frame.me.eid : b.id === frame.me.eid));
        if (myBird) {
          localYaw = (Array.isArray(myBird) ? myBird[4] : myBird.yaw) || 0;
          localPitch = (Array.isArray(myBird) ? myBird[5] : myBird.pitch) || 0;
          yawSynced = true;
        }
      }
      if (renderer3d) {
        renderer3d.applyRealtimeFrame(frame);
      }
      updateHudFromFrame(frame);
      renderMinimap(frame);
    },

    updateTimers(state, serverOffsetMs) {
      const timerEl = qs('pa-hud-timer');
      if (!state || !state.timerEndsAt) return;
      const rem = state.timerEndsAt - (Date.now() + (serverOffsetMs || 0));
      const isElimOvertime = Boolean(
        state.pa && state.pa.mode === 'elimination' && state.phase === PA_PHASES.PLAYING && rem <= 0,
      );
      if (timerEl) {
        const nextText = isElimOvertime ? '🔴 BO CUỐI' : formatTime(rem);
        if (nextText !== lastHudCache.timer) {
          lastHudCache.timer = nextText;
          timerEl.textContent = nextText;
          timerEl.classList.toggle('overtime', isElimOvertime);
        }
      }
      const loTimer = qs('pa-loadout-timer');
      if (loTimer && state.phase === PA_PHASES.LOADOUT) {
        loTimer.textContent = `${Math.max(0, Math.ceil(rem / 1000))}s`;
      }
    },

    onLeaveView() {
      if (typeof document !== 'undefined' && document.pointerLockElement && document.exitPointerLock) {
        try { document.exitPointerLock(); } catch {}
      }
      if (typeof window !== 'undefined' && window.screen && window.screen.orientation && typeof window.screen.orientation.unlock === 'function') {
        try { window.screen.orientation.unlock(); } catch {}
      }
      if (typeof document !== 'undefined' && document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        try { document.exitFullscreen().catch?.(() => {}); } catch {}
      }
      Object.keys(keys).forEach((k) => {
        keys[k] = false;
      });
      joyState.active = false;
      drawn = false;
      scoping = false;
      yawSynced = false;
      autoLandscapeAttempted = false;
      portraitDismissed = false;
      latestFrame = null;
      cachedCrumbs = [];
      cachedCrates = [];
      lastKnownItem = null;
      lastHudCache = {
        alive: '',
        kills: '',
        mode: '',
        hp: '',
        stamina: '',
        weaponId: '',
        ammo: '',
        barPct: '',
        panic: '',
        lock: '',
        zone: '',
        uav: '',
        buffs: '',
        item: '',
        slot0: '',
        slot1: '',
        timer: '',
      };
      qs('pa-settings-menu')?.classList.add('hidden');
      qs('pa-rotate-overlay')?.classList.add('hidden');
      qs('pa-zone-banner')?.classList.add('hidden');
      qs('pa-uav-banner')?.classList.add('hidden');
      qs('view-pigeon-agents')?.classList.remove('zone-hit');
      if (renderer3d) renderer3d.unmount();
    },

    getNoteRoles() {
      return [];
    },
  };

  if (window.GameRegistry) {
    window.GameRegistry.register(plugin);
  }
})();
