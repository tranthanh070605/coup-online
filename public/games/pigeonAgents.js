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

  const PA_WEAPONS_META = {
    pistol: { id: 'pistol', name: 'Súng lục giảm thanh', icon: '🔫', desc: 'Tầm trung • 1 HP • 6 viên' },
    shotgun: { id: 'shotgun', name: 'Shotgun', icon: '💥', desc: '5 tia chùm • Áp sát 2 HP • 2 viên' },
    sniper: { id: 'sniper', name: 'Súng tỉa', icon: '🎯', desc: 'Zoom 3.2x • 2 HP hạ ngay • 2 viên' },
  };

  const TURN_SPEED = 2.45;
  const MIN_PITCH = -0.75;
  const MAX_PITCH = 0.85;

  let ctx = null;
  let renderer3d = null;
  let lastState = null;
  let latestFrame = null;
  let cachedCrumbs = [];
  let inputLoopTimer = null;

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

  function emitInput(force = false) {
    if (!ctx || !lastState || lastState.phase !== PA_PHASES.PLAYING) return;
    const now = performance.now();
    if (!force && now - lastInputSentAt < 65) return;
    lastInputSentAt = now;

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
    if (res && res.ok && res.ateCrumbId) {
      cachedCrumbs = cachedCrumbs.filter((c) => c[0] !== res.ateCrumbId);
      if (renderer3d && typeof renderer3d.removeCrumbImmediate === 'function') {
        renderer3d.removeCrumbImmediate(res.ateCrumbId);
      }
      if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.playCrumbEat();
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
      const near = Boolean(me && (me.nearCrumbId || me.nearMissionId));
      btnEat.classList.toggle('ready', near);
      btnEat.classList.toggle('active', keys.eat);
    }

    const btnFire = qs('pa-btn-fire');
    const fireLabel = qs('pa-fire-label');
    const crosshair = qs('pa-crosshair');
    const locked = Boolean(me && me.gunLockedUntil && now < me.gunLockedUntil);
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
        : { width: 46, depth: 46, colliders: [] };
    const mapW = mapDef.width || 46;
    const mapD = mapDef.depth || 46;
    const toPxX = (wx) => (0.5 + wx / mapW) * size;
    const toPxY = (wz) => (0.5 + wz / mapD) * size;

    mCtx.clearRect(0, 0, size, size);
    mCtx.fillStyle = 'rgba(15, 25, 38, 0.72)';
    mCtx.fillRect(0, 0, size, size);

    // Subtle center crosshair grid
    mCtx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    mCtx.lineWidth = 1;
    mCtx.beginPath();
    mCtx.moveTo(size / 2, 0);
    mCtx.lineTo(size / 2, size);
    mCtx.moveTo(0, size / 2);
    mCtx.lineTo(size, size / 2);
    mCtx.stroke();

    // Map obstacles & landmarks (skip perimeter walls)
    for (const c of mapDef.colliders || []) {
      if (c.type === 'wall') continue;
      const rw = Math.max(2, (c.w / mapW) * size);
      const rh = Math.max(2, (c.d / mapD) * size);
      const rx = toPxX(c.x) - rw / 2;
      const ry = toPxY(c.z) - rh / 2;
      mCtx.fillStyle = c.perchable ? 'rgba(148, 163, 184, 0.42)' : 'rgba(71, 85, 105, 0.68)';
      mCtx.fillRect(rx, ry, rw, rh);
    }

    // Safe zone circle in Elimination mode
    if (frame.safeZone && frame.safeZone.active) {
      const rPx = (frame.safeZone.radius / mapW) * size;
      mCtx.save();
      mCtx.strokeStyle = 'rgba(248, 113, 113, 0.9)';
      mCtx.lineWidth = 1.6;
      if (typeof mCtx.setLineDash === 'function') mCtx.setLineDash([4, 3]);
      mCtx.beginPath();
      mCtx.arc(toPxX(frame.safeZone.x || 0), toPxY(frame.safeZone.z || 0), Math.max(2, rPx), 0, Math.PI * 2);
      mCtx.stroke();
      mCtx.restore();
    }

    // Small active breadcrumbs (from delta cache)
    mCtx.fillStyle = 'rgba(251, 191, 36, 0.85)';
    for (const c of cachedCrumbs) {
      mCtx.beginPath();
      mCtx.arc(toPxX(c[1]), toPxY(c[3]), 1.6, 0, Math.PI * 2);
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

    // Anti-cheat stealth rule: ONLY show alerted birds (outside safe zone) as red dots
    const myEid = frame.me ? frame.me.eid : null;
    let myBirdData = null;
    for (const raw of frame.birds || []) {
      const id = Array.isArray(raw) ? raw[0] : raw.id;
      const x = Array.isArray(raw) ? raw[1] : raw.x;
      const z = Array.isArray(raw) ? raw[3] : raw.z;
      const al = Array.isArray(raw) ? Boolean(raw[8] & 2) : Boolean(raw.al);
      if (id === myEid) {
        myBirdData = { x, z };
        continue;
      }
      if (al) {
        mCtx.fillStyle = '#ef4444';
        mCtx.beginPath();
        mCtx.arc(toPxX(x), toPxY(z), 3.6, 0, Math.PI * 2);
        mCtx.fill();
      }
    }

    // Player self directional arrow + subtle FOV wedge
    if (myBirdData && frame.me && frame.me.alive) {
      const sx = toPxX(myBirdData.x);
      const sy = toPxY(myBirdData.z);
      const fx = Math.sin(localYaw);
      const fz = Math.cos(localYaw);
      const rx = -fz;
      const rz = fx;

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

    const aliveEl = qs('pa-hud-alive');
    if (aliveEl) aliveEl.textContent = `${frame.aliveCount}/${frame.totalPlayers}`;

    const modeEl = qs('pa-hud-mode');
    if (modeEl && me) {
      if (frame.mode === 'mission') {
        modeEl.textContent = `🍞 ${me.completedMissions}/3`;
        modeEl.classList.remove('hidden');
      } else if (frame.mode === 'points_3r') {
        modeEl.textContent = `Hiệp ${frame.round}/${frame.totalRounds}`;
        modeEl.classList.remove('hidden');
      } else {
        modeEl.textContent = '🎯 Sinh tử';
        modeEl.classList.remove('hidden');
      }
    }

    if (me) {
      const hpEl = qs('pa-hud-hp');
      if (hpEl) {
        hpEl.textContent = '❤️'.repeat(Math.max(0, me.hp)) + '🖤'.repeat(Math.max(0, me.maxHp - me.hp));
      }

      const stamFill = qs('pa-stamina-fill');
      const stamText = qs('pa-stamina-text');
      const pct = Math.max(0, Math.min(100, (me.stamina / me.maxStamina) * 100));
      if (stamFill) {
        stamFill.style.width = `${pct}%`;
        stamFill.classList.toggle('low', me.stamina < 20);
      }
      if (stamText) stamText.textContent = `${me.stamina}`;

      const ammoEl = qs('pa-ammo-pill');
      if (ammoEl) {
        const w = PA_WEAPONS_META[me.weaponId] || PA_WEAPONS_META.pistol;
        if (me.reloadingUntil && now < me.reloadingUntil) {
          ammoEl.textContent = `${w.icon} Đang nạp...`;
        } else {
          ammoEl.textContent = `${w.icon} ${me.ammo}/${me.maxAmmo}${drawn ? ' (Rút)' : ' (Cất)'}`;
        }
      }

      const eatBar = qs('pa-eat-bar');
      const eatFill = qs('pa-eat-bar-fill');
      if (eatBar && eatFill) {
        const show = me.eatingProgress > 0.02;
        eatBar.classList.toggle('hidden', !show);
        eatFill.style.width = `${Math.round(me.eatingProgress * 100)}%`;
      }

      const specBar = qs('pa-spectate-bar');
      if (specBar) specBar.classList.toggle('hidden', me.alive || lastState?.phase !== PA_PHASES.PLAYING);
      const skillsEl = qs('pa-skills');
      if (skillsEl) skillsEl.classList.toggle('hidden', !me.alive);
      const joyEl = qs('pa-joystick');
      if (joyEl) joyEl.classList.toggle('hidden', !me.alive);
    }

    const panicBanner = qs('pa-panic-banner');
    if (panicBanner) {
      const rem = frame.panicRemainingMs || 0;
      panicBanner.classList.toggle('hidden', rem <= 0);
      if (rem > 0) {
        panicBanner.textContent = `🕊️ ĐÀN BỒ CÂU HOẢNG LOẠN — BAY LÊN NGAY! (${(rem / 1000).toFixed(1)}s)`;
      }
    }

    const lockBanner = qs('pa-lock-banner');
    if (lockBanner && me) {
      const lockRem = Math.max(0, (me.gunLockedUntil || 0) - now);
      lockBanner.classList.toggle('hidden', lockRem <= 0);
      if (lockRem > 0) {
        lockBanner.textContent = `🔒 Bắn nhầm NPC! Khóa súng ${(lockRem / 1000).toFixed(1)}s`;
      }
    }

    updateSkillStates();
  }

  function bindHoldButton(el, onDown, onUp) {
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.unlock();
      el.setPointerCapture?.(e.pointerId);
      onDown();
    });
    const end = (e) => {
      e.preventDefault();
      e.stopPropagation();
      onUp();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', () => onUp());
  }

  function bindControlsOnce() {
    const joy = qs('pa-joystick');
    const knob = qs('pa-joystick-knob');
    if (joy && knob) {
      const maxR = 38;
      joy.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.unlock();
        const rect = joy.getBoundingClientRect();
        joyState.active = true;
        joyState.id = e.pointerId;
        joyState.startX = rect.left + rect.width / 2;
        joyState.startY = rect.top + rect.height / 2;
        joy.setPointerCapture?.(e.pointerId);
      });
      joy.addEventListener('pointermove', (e) => {
        if (!joyState.active || e.pointerId !== joyState.id) return;
        let dx = e.clientX - joyState.startX;
        let dy = e.clientY - joyState.startY;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR) {
          dx = (dx / dist) * maxR;
          dy = (dy / dist) * maxR;
        }
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
        joyState.moveX = dx / maxR; // omnidirectional strafe relative to camera yaw
        joyState.moveZ = -dy / maxR; // up = forward
      });
      const resetJoy = (e) => {
        if (joyState.active && e.pointerId !== joyState.id && e.type !== 'pointercancel') return;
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
        if (e.button === 2) return;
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
      const endAim = () => {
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
    qs('pa-btn-scope')?.addEventListener('click', () => {
      if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.unlock();
      toggleScope();
    });
    qs('pa-btn-draw')?.addEventListener('click', () => {
      if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.unlock();
      toggleDraw();
    });
    qs('pa-btn-fire')?.addEventListener('click', () => {
      if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.unlock();
      fireWeapon();
    });
    qs('pa-btn-reload')?.addEventListener('click', () => reloadWeapon());

    qs('pa-btn-mute')?.addEventListener('click', () => {
      if (!window.PigeonAgentsAudio) return;
      const m = window.PigeonAgentsAudio.toggleMute();
      const b = qs('pa-btn-mute');
      if (b) b.textContent = m ? '🔇' : '🔊';
    });

    qs('pa-btn-fullscreen')?.addEventListener('click', async () => {
      try {
        if (!document.fullscreenElement) {
          await document.documentElement.requestFullscreen?.();
          await screen.orientation?.lock?.('landscape')?.catch(() => {});
        } else {
          await document.exitFullscreen?.();
        }
      } catch {
        // Ignore if unsupported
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

    // Weapon selection cards in PA_LOADOUT
    const wGrid = qs('pa-weapon-grid');
    if (wGrid) {
      wGrid.addEventListener('click', (e) => {
        const card = e.target.closest('button[data-weapon]');
        if (!card || !ctx) return;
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
        qs('pa-weapon-grid')?.querySelectorAll('button[data-weapon]').forEach((card) => {
          card.classList.toggle('selected', card.dataset.weapon === pa.myWeaponId);
        });
      }

      if (state.phase === PA_PHASES.PLAYING && !inputLoopTimer && typeof setInterval === 'function') {
        inputLoopTimer = setInterval(() => emitInput(false), 75);
      }
    },

    onRealtimeFrame(frame) {
      if (!frame) return;
      latestFrame = frame;
      if (Array.isArray(frame.crumbs)) {
        cachedCrumbs = frame.crumbs.map((c) => (Array.isArray(c) ? c : [c.id, c.x, c.y, c.z]));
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
      if (timerEl) timerEl.textContent = formatTime(rem);
      const loTimer = qs('pa-loadout-timer');
      if (loTimer && state.phase === PA_PHASES.LOADOUT) {
        loTimer.textContent = `${Math.max(0, Math.ceil(rem / 1000))}s`;
      }
    },

    onLeaveView() {
      if (typeof document !== 'undefined' && document.pointerLockElement && document.exitPointerLock) {
        try { document.exitPointerLock(); } catch {}
      }
      if (inputLoopTimer) {
        clearInterval(inputLoopTimer);
        inputLoopTimer = null;
      }
      Object.keys(keys).forEach((k) => {
        keys[k] = false;
      });
      joyState.active = false;
      drawn = false;
      scoping = false;
      yawSynced = false;
      latestFrame = null;
      cachedCrumbs = [];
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
