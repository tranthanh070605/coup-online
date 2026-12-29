(() => {
  'use strict';

  const WGG_PHASES = {
    LOBBY: 'LOBBY',
    SHOP: 'WGG_SHOP',
    PLAYING: 'WGG_PLAYING',
    ESCAPING: 'WGG_ESCAPING',
    LEVEL_CLEAR: 'WGG_LEVEL_CLEAR',
    GAME_OVER: 'WGG_GAME_OVER',
  };

  const WGG_THEMES = {
    mansion: { id: 'mansion', name: 'Biệt Thự Ma Ám', shortName: 'Biệt Thự', icon: '🏰' },
    crypt: { id: 'crypt', name: 'Hầm Mộ Phân', shortName: 'Hầm Mộ', icon: '⚰️' },
    poothulu: { id: 'poothulu', name: 'Thánh Địa Poothulu', shortName: 'Poothulu', icon: '🐙' },
  };

  const WGG_ITEM_ICONS = {
    key: '🔑',
    flashlight: '🔦',
    plunger: '🪠',
    poop_knife: '🔪',
    toilet_paper: '🧻',
    jar: '🫙',
    jar_full: '🟢',
    clean_pants: '🩲',
    gas_meds: '💊',
    binder: '🍌',
    burrito: '🌯',
    supp_jump: '🚀',
    supp_sprint: '⚡',
    bumtek_blaster: '🔫',
    coin: '🪙',
  };

  const WGG_ITEM_NAMES = {
    key: 'Chìa khóa',
    flashlight: 'Đèn pin',
    plunger: 'Cây thông',
    poop_knife: 'Dao phân',
    toilet_paper: 'Giấy VS',
    jar: 'Lọ rỗng',
    jar_full: 'Lọ rắm',
    clean_pants: 'Quần sạch',
    gas_meds: 'Thuốc hơi',
    binder: 'Chuối xanh',
    burrito: 'Burrito',
    supp_jump: 'Supp Nhảy',
    supp_sprint: 'Supp Chạy',
    bumtek_blaster: 'BumTek',
    coin: 'Xu',
  };

  const WGG_ITEM_DESCS = {
    key: 'Mở 1 ổ khóa tím trên cửa Nhà Vệ Sinh Công Cộng.',
    flashlight: 'Bật/tắt chùm sáng soi đường & quái vật.',
    plunger: 'Đập quái (1 dmg + choáng 1.2s) hoặc đẩy đồng đội.',
    poop_knife: 'Chém nhanh tầm gần (2 dmg).',
    toilet_paper: 'Ném quái (1 dmg, ×3 lên Xác ướp giấy VS).',
    jar: 'Nhấn Q khi gas ≥ 20 để đóng Lọ rắm.',
    jar_full: 'Ném (G) tạo mây độc bán kính 4m (2 dmg + choáng).',
    clean_pants: 'Hồi sinh đồng đội đang là cục phân (E hoặc Q).',
    gas_meds: 'Giảm 35 gas, giảm 50% tốc độ tăng gas (25s).',
    binder: 'Giảm 12 mass, giảm 65% mass tự tăng (30s).',
    burrito: '+18 mass nhưng chạy +10% & free sprint gas (20s).',
    supp_jump: 'Nhảy không tốn áp lực, tốn 8 gas nhảy cao ×1.6 (40s).',
    supp_sprint: 'Chạy +15%, free sprint gas, bỏ chậm nguy kịch (40s).',
    bumtek_blaster: 'Bắn tia hơi tầm 9m (8 phát): 1 dmg + choáng 2s.',
  };

  const WGG_MOVES = {
    kp_kick: { id: 'kp_kick', name: 'Cước Kung-Poo', icon: '🥋', desc: 'Đá (V) trúng quái gây 1 dmg + choáng 1s.' },
    kp_fartdash: { id: 'kp_fartdash', name: 'Lướt Rắm', icon: '💨', desc: 'Perfect Fart lướt tới trước 4m.' },
    kp_iron_gut: { id: 'kp_iron_gut', name: 'Ruột Thép', icon: '🛡️', desc: 'Giảm 25% mass từ bị dọa / bị đánh.' },
  };

  const WGG_SHOP_OFFERS = [
    { id: 'clean_pants', kind: 'item', price: 8 },
    { id: 'gas_meds', kind: 'item', price: 6 },
    { id: 'binder', kind: 'item', price: 5 },
    { id: 'burrito', kind: 'item', price: 3 },
    { id: 'supp_jump', kind: 'item', price: 9 },
    { id: 'supp_sprint', kind: 'item', price: 9 },
    { id: 'plunger', kind: 'item', price: 6 },
    { id: 'poop_knife', kind: 'item', price: 9 },
    { id: 'toilet_paper', kind: 'item', price: 3 },
    { id: 'jar', kind: 'item', price: 6 },
    { id: 'flashlight', kind: 'item', price: 4 },
    { id: 'bumtek_blaster', kind: 'item', price: 18 },
    { id: 'kp_kick', kind: 'move', price: 15 },
    { id: 'kp_fartdash', kind: 'move', price: 15 },
    { id: 'kp_iron_gut', kind: 'move', price: 20 },
  ];

  const MIN_PITCH = -1.05;
  const MAX_PITCH = 1.05;
  const TAP_VS_HOLD_MS = 300;

  let ctx = null;
  let renderer3d = null;
  let lastState = null;
  let latestFrame = null;

  // Local camera & prediction state
  let localX = 0;
  let localY = 0;
  let localZ = 22;
  let localYaw = 0;
  let localPitch = 0;
  let posSynced = false;
  let lastSentAt = 0;
  let lastHeartbeatAt = 0;
  let portraitDismissed = false;
  let minimapCache = { mapId: null, size: 0, canvas: null };

  const keys = {
    forward: false,
    back: false,
    left: false,
    right: false,
    sprint: false,
    jump: false,
  };
  let mobileSprintHeld = false;
  let mobileJumpHeld = false;
  let mobileClenchHeld = false;
  let fDownAt = 0;
  let fHeld = false;
  let joyState = { active: false, id: null, startX: 0, startY: 0, moveX: 0, moveZ: 0 };
  let lookDrag = { active: false, id: null, lastX: 0, lastY: 0 };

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

  function showToast(msg, isError = false) {
    if (ctx && typeof ctx.showToast === 'function' && msg) {
      ctx.showToast(msg, isError);
    }
  }

  function isMobileDevice() {
    if (typeof window === 'undefined') return false;
    try {
      if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
    } catch {}
    return typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  }

  function updateOrientationPrompt() {
    const ov = qs('wgg-rotate-overlay');
    if (!ov) return;
    const isPortrait = typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
    const playing = lastState && (lastState.phase === WGG_PHASES.PLAYING || lastState.phase === WGG_PHASES.ESCAPING);
    ov.classList.toggle('hidden', !(playing && isMobileDevice() && isPortrait && !portraitDismissed));
  }

  async function emit(event, payload = {}, showErr = true) {
    if (!ctx || typeof ctx.emitGameEvent !== 'function') return null;
    try {
      const res = await ctx.emitGameEvent(event, payload);
      if (showErr && res && res.ok === false && res.error) {
        showToast(res.error, true);
      }
      return res;
    } catch {
      return null;
    }
  }

  function sendLobbyConfig(patch) {
    if (!ctx || !patch) return;
    if (typeof ctx.emitAck === 'function') {
      ctx.emitAck('lobby:updateConfig', patch);
    }
  }

  function getMoveAxes() {
    const moveX = Math.max(-1, Math.min(1, (keys.right ? 1 : 0) - (keys.left ? 1 : 0) + joyState.moveX));
    // At yaw = 0, forward is -Z, which in backend engine corresponds to moveZ = +1!
    const moveZ = Math.max(-1, Math.min(1, (keys.forward ? 1 : 0) - (keys.back ? 1 : 0) + joyState.moveZ));
    return { moveX, moveZ };
  }

  function emitRealtimeInput(force = false) {
    if (!ctx || typeof ctx.emitRealtime !== 'function') return;
    const now = performance.now();
    if (!force && now - lastSentAt < 62) return;
    lastSentAt = now;

    const { moveX, moveZ } = getMoveAxes();
    const clench = Boolean(mobileClenchHeld || (fHeld && now - fDownAt >= TAP_VS_HOLD_MS));

    ctx.emitRealtime('wgg:input', {
      moveX: Number(moveX.toFixed(2)),
      moveZ: Number(moveZ.toFixed(2)),
      yaw: Number(localYaw.toFixed(3)),
      pitch: Number(localPitch.toFixed(3)),
      sprint: Boolean(keys.sprint || mobileSprintHeld),
      jump: Boolean(keys.jump || mobileJumpHeld),
      clench,
    });
  }

  function ensureRenderer() {
    if (!renderer3d && typeof window.createWeGottaGo3D === 'function') {
      const wrap = qs('wgg-canvas-wrap');
      if (wrap) renderer3d = window.createWeGottaGo3D(wrap);
    }
    return renderer3d;
  }

  function onFrameTick(dt, sec) {
    if (!latestFrame || !latestFrame.me) return;
    const me = latestFrame.me;
    const { moveX, moveZ } = getMoveAxes();
    const mag = Math.hypot(moveX, moveZ);
    const clenchNow = Boolean(me.clenching || mobileClenchHeld || (fHeld && performance.now() - fDownAt >= TAP_VS_HOLD_MS));
    const sprinting = Boolean((keys.sprint || mobileSprintHeld) && !clenchNow);

    if (mag > 0.02 && me.seatedSingleToiletIdx === null && me.seatedExitIdx === null) {
      const nx = moveX / Math.max(1, mag);
      const nz = moveZ / Math.max(1, mag);
      const sinY = Math.sin(localYaw);
      const cosY = Math.cos(localYaw);
      const wx = nx * cosY - nz * sinY;
      const wz = -nx * sinY - nz * cosY;
      let speed = me.ghost ? 7.8 : sprinting ? 8.2 : 5.4;
      if (!me.ghost && me.critical) speed *= 0.65;
      if (!me.ghost && clenchNow) speed *= 0.45;
      if (!me.ghost && window.WeGottaGoMaps) {
        const res = window.WeGottaGoMaps.resolveMovementClient(
          latestFrame.mapId || 'mansion',
          localX,
          localZ,
          0.48,
          wx * speed * dt,
          wz * speed * dt,
          Boolean(latestFrame.doorOpen),
        );
        localX = res.x;
        localZ = res.z;
      } else {
        localX = Math.max(-41, Math.min(41, localX + wx * speed * dt));
        localZ = Math.max(-41, Math.min(41, localZ + wz * speed * dt));
      }
    }

    if (renderer3d) {
      renderer3d.updateCamera(localX, localY, localZ, localYaw, localPitch, {
        clenching: clenchNow,
        critical: Boolean(me.critical),
        ghost: Boolean(me.ghost),
        moving: mag > 0.05,
        time: sec,
        flashlightOn: Boolean(me.flashlightOn),
        selectedItem: me.inventory ? me.inventory[me.selectedSlot] : null,
      });
    }

    emitRealtimeInput(false);
  }

  function updateCdButton(btnId, cdMs) {
    const btn = qs(btnId);
    if (!btn) return;
    const onCd = cdMs > 50;
    btn.classList.toggle('on-cd', onCd);
    const cdEl = btn.querySelector('.wgg-skill-cd');
    if (cdEl && onCd) {
      cdEl.textContent = (cdMs / 1000).toFixed(cdMs >= 1000 ? 0 : 1);
    }
  }

  function updateHud(frame) {
    if (!frame || !frame.me) return;
    const me = frame.me;
    const view = qs('view-we-gotta-go');
    if (view) {
      view.classList.toggle('critical-pulse', Boolean(me.critical && !me.ghost));
      view.classList.toggle('jumpscare-flash', Boolean(me.jumpscareActive));
      view.classList.toggle('ghost-mode', Boolean(me.ghost));
    }

    const now = Date.now();
    if (!me.ghost && me.totalPressure >= 75 && now - lastHeartbeatAt > (me.critical ? 650 : 1100)) {
      lastHeartbeatAt = now;
      if (window.WeGottaGoAudio) window.WeGottaGoAudio.playHeartbeat();
    }

    const solidEl = qs('wgg-solid-fill');
    const gasEl = qs('wgg-gas-fill');
    const valEl = qs('wgg-pressure-val');
    const stamEl = qs('wgg-stamina-fill');
    const riskEl = qs('wgg-risk-label');
    if (solidEl) solidEl.style.height = `${Math.min(100, me.solidLevel)}%`;
    if (gasEl) gasEl.style.height = `${Math.max(0, Math.min(100 - me.solidLevel, me.gasLevel))}%`;
    if (valEl) valEl.textContent = `${Math.round(me.totalPressure)}%`;
    if (stamEl) stamEl.style.width = `${Math.max(0, Math.min(100, me.clenchStamina))}%`;
    if (riskEl) riskEl.textContent = `Rủi ro ${Math.round((me.shartChance || 0) * 100)}%`;

    const clenchBtn = qs('wgg-btn-clench');
    const clenchRing = qs('wgg-clench-ring');
    if (clenchBtn) {
      clenchBtn.classList.toggle('active', Boolean(me.clenching));
      clenchBtn.classList.toggle('grace', Boolean(me.graceActive));
    }
    if (clenchRing) {
      const pct = Math.max(0, Math.min(100, Math.round(me.clenchStamina || 0)));
      clenchRing.style.background = `conic-gradient(${me.graceActive ? '#4ade80' : '#38bdf8'} ${pct}%, transparent 0%)`;
    }

    const keysEl = qs('wgg-hud-keys');
    if (keysEl) {
      const done = Math.max(0, (frame.keysRequired || 0) - (frame.locksRemaining || 0));
      keysEl.textContent = `🔑 ${done}/${frame.keysRequired || 0}`;
    }
    const aliveEl = qs('wgg-hud-alive');
    if (aliveEl) {
      const aliveCount = (frame.players || []).filter((p) => Boolean(p[8] & 1)).length;
      aliveEl.textContent = `🧑 ${aliveCount}/${(frame.players || []).length}`;
    }

    const inv = me.inventory || [null, null, null, null];
    for (let i = 0; i < 4; i += 1) {
      const slotBtn = qs(`wgg-slot-${i}`);
      if (!slotBtn) continue;
      slotBtn.classList.toggle('selected', i === me.selectedSlot);
      const iconSpan = slotBtn.querySelector('.wgg-slot-icon');
      const itemId = inv[i];
      if (iconSpan) iconSpan.textContent = itemId ? WGG_ITEM_ICONS[itemId] || '📦' : '';
      slotBtn.title = itemId ? WGG_ITEM_NAMES[itemId] || itemId : 'Ô trống';
    }

    const showGhost = Boolean(me.ghost);
    ['wgg-btn-clench', 'wgg-btn-interact', 'wgg-btn-use', 'wgg-btn-fart', 'wgg-btn-kick', 'wgg-btn-poke', 'wgg-btn-throw'].forEach((id) => {
      const el = qs(id);
      if (el) el.style.display = showGhost ? 'none' : 'flex';
    });
    ['wgg-btn-spook', 'wgg-ghost-up', 'wgg-ghost-down'].forEach((id) => {
      const el = qs(id);
      if (el) el.style.display = showGhost ? 'flex' : 'none';
    });

    updateCdButton('wgg-btn-fart', me.fartCdMs || 0);
    updateCdButton('wgg-btn-kick', me.kickCdMs || 0);
    updateCdButton('wgg-btn-poke', me.pokeCdMs || 0);
    updateCdButton('wgg-btn-spook', me.spookCdMs || 0);

    const fartRisk = qs('wgg-fart-risk');
    if (fartRisk) fartRisk.textContent = `${Math.round((me.shartChance || 0) * 100)}%`;

    const promptEl = qs('wgg-context-prompt');
    if (promptEl) {
      let text = '';
      if (me.ghost) {
        text = '💩 BẠN ĐÃ BIẾN THÀNH MA PHÂN! Bay soi map & bấm Hù nhẹ';
      } else if (me.seatedSingleToiletIdx !== null) {
        text = `🚽 Đang xả áp... ${(Math.max(0, me.sitRemainingMs || 0) / 1000).toFixed(1)}s`;
      } else if (me.seatedExitIdx !== null) {
        text = '✅ Đã an toàn trên bồn cầu! Chờ đồng đội...';
      } else if (frame.items && frame.items.some((it) => Math.hypot(it[2] - localX, it[3] - localZ) <= 2.8)) {
        const near = frame.items.find((it) => Math.hypot(it[2] - localX, it[3] - localZ) <= 2.8);
        text = `[E / ✋] Nhặt ${WGG_ITEM_NAMES[near[1]] || near[1]}`;
      } else if (window.WeGottaGoMaps) {
        const m = window.WeGottaGoMaps.getMap(frame.mapId || 'mall');
        if (!frame.doorOpen && Math.hypot(m.exitDoor.x - localX, m.exitDoor.z - localZ) <= 3.2) {
          text = inv.includes('key') ? '[E / ✋] Mở khóa tím cửa NVS!' : `🔒 Cần Chìa khóa (còn ${frame.locksRemaining})`;
        } else if (frame.doorOpen && m.exitToilets.some((et) => Math.hypot(et.x - localX, et.z - localZ) <= 2.5)) {
          text = '[E / ✋] Ngồi bồn cầu Thoát hiểm!';
        } else if ((frame.toilets || []).some((t) => Math.hypot(t[1] - localX, t[2] - localZ) <= 2.4)) {
          text = '[E / ✋] Ngồi bồn cầu đơn';
        }
      }
      promptEl.textContent = text;
      promptEl.style.display = text ? 'block' : 'none';
    }
  }

  function renderMinimap(frame) {
    const canvas = qs('wgg-minimap');
    if (!canvas || !canvas.getContext || !window.WeGottaGoMaps || !frame) return;
    const size = 124;
    if (canvas.width !== size) {
      canvas.width = size;
      canvas.height = size;
    }
    const mapId = frame.mapId || 'mansion';
    const map = window.WeGottaGoMaps.getMap(mapId);
    const scale = size / (map.half * 2);
    const toPx = (wx, wz) => [(wx + map.half) * scale, (wz + map.half) * scale];

    if (minimapCache.mapId !== mapId || minimapCache.size !== size || !minimapCache.canvas) {
      const bg = document.createElement('canvas');
      bg.width = size;
      bg.height = size;
      const bctx = bg.getContext('2d');
      bctx.fillStyle = '#1b152c';
      bctx.fillRect(0, 0, size, size);
      bctx.fillStyle = '#64748b';
      map.walls.forEach((w) => {
        const [px, py] = toPx(w.minX, w.minZ);
        bctx.fillRect(px, py, Math.max(1.5, w.w * scale), Math.max(1.5, w.d * scale));
      });
      minimapCache = { mapId, size, canvas: bg };
    }

    const g = canvas.getContext('2d');
    g.drawImage(minimapCache.canvas, 0, 0);

    const [dx, dy] = toPx(map.exitDoor.x, map.exitDoor.z);
    g.fillStyle = frame.doorOpen ? '#4ade80' : '#c084fc';
    g.fillRect(dx - 5, dy - 5, 10, 10);

    (frame.toilets || []).forEach((t) => {
      if (!t[4]) return;
      const [tx, ty] = toPx(t[1], t[2]);
      g.fillStyle = '#38bdf8';
      g.beginPath();
      g.arc(tx, ty, 3, 0, Math.PI * 2);
      g.fill();
    });

    (frame.items || []).forEach((it) => {
      if (it[1] !== 'key') return;
      const [ix, iy] = toPx(it[2], it[3]);
      g.fillStyle = '#fde047';
      g.beginPath();
      g.arc(ix, iy, 3, 0, Math.PI * 2);
      g.fill();
    });

    (frame.monsters || []).forEach((m) => {
      const dist = Math.hypot(m[1] - localX, m[2] - localZ);
      if (dist <= 16) {
        const [mx, my] = toPx(m[1], m[2]);
        g.strokeStyle = 'rgba(239, 68, 68, 0.9)';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(mx, my, 5 + (Date.now() % 600) / 100, 0, Math.PI * 2);
        g.stroke();
      }
    });

    const myId = frame.me ? frame.me.id : null;
    (frame.players || []).forEach((p) => {
      const [px, py] = toPx(p[2], p[4]);
      const isMe = p[0] === myId;
      const isCrit = Boolean(p[8] & 8);
      const isGhost = Boolean(p[8] & 2);
      if (isMe) {
        g.save();
        g.translate(px, py);
        g.rotate(-localYaw);
        g.fillStyle = '#fde047';
        g.beginPath();
        g.moveTo(0, -6);
        g.lineTo(-4, 4);
        g.lineTo(4, 4);
        g.closePath();
        g.fill();
        g.restore();
      } else {
        g.fillStyle = isGhost ? 'rgba(203, 213, 225, 0.5)' : isCrit ? '#ef4444' : '#4ade80';
        g.beginPath();
        g.arc(px, py, 3.2, 0, Math.PI * 2);
        g.fill();
      }
    });
  }

  function handleFxAudio(fxEvents) {
    const audio = window.WeGottaGoAudio;
    const myId = latestFrame && latestFrame.me ? latestFrame.me.id : null;
    if (!Array.isArray(fxEvents)) return;
    fxEvents.forEach((fx) => {
      if (fx.type === 'fart') {
        audio?.playFart();
        if (fx.playerId === myId) showToast(`💨 Xì hơi thành công! Giảm ${fx.reduced || 0}% áp lực.`, false);
      } else if (fx.type === 'shart') {
        audio?.playShart();
        if (fx.playerId === myId) showToast('💩 Rặn lỗi! Bạn đã bị loại và trở thành Hồn Ma!', true);
      } else if (fx.type === 'pants_saved') {
        audio?.playUnlock();
        if (fx.playerId === myId) showToast('🩲 Quần dự phòng đã cứu bạn 1 mạng!', false);
      } else if (fx.type === 'pickup') {
        audio?.playPickup();
        if (fx.playerId === myId) showToast(`🎒 Đã nhặt ${WGG_ITEM_NAMES[fx.itemId] || fx.itemId}!`, false);
      } else if (fx.type === 'jumpscare' || fx.type === 'trap') {
        audio?.playJumpscare();
      } else if (fx.type === 'poke') {
        audio?.playPoke();
        if (fx.targetId === myId) showToast('👆 Bạn vừa bị ÁM SÁT NGHÌN NĂM!', true);
      } else if (fx.type === 'kick') {
        audio?.playKick();
      } else if (fx.type === 'unlock') {
        audio?.playUnlock();
        showToast(fx.locksRemaining === 0 ? '🚪 Cửa Nhà Vệ Sinh ĐÃ MỞ! Chạy vào ngồi bồn cầu (45s)!' : `🔓 Đã mở 1 ổ khóa! Còn ${fx.locksRemaining} ổ.`, false);
      } else if (fx.type === 'flush') {
        audio?.playFlush();
      } else if (fx.type === 'throw') {
        audio?.playThrow();
      } else if (fx.type === 'ghost_spook') {
        audio?.playGhostSpook();
      } else if (fx.type === 'emote') {
        if (fx.emote === 'sos') audio?.playEmoteSos?.();
        else if (fx.emote === 'twerk') audio?.playEmoteTwerk?.();
      }
    });
  }

  function bindControls() {
    if (typeof document === 'undefined') return;

    // Lobby config buttons (using ctx.emitAck('lobby:updateConfig', flatPatch)!)
    qs('wgg-cfg-map')?.querySelectorAll('button[data-wggmap]').forEach((b) => {
      b.addEventListener('click', () => sendLobbyConfig({ mapId: b.dataset.wggmap }));
    });
    qs('wgg-cfg-diff')?.querySelectorAll('button[data-wggdiff]').forEach((b) => {
      b.addEventListener('click', () => sendLobbyConfig({ difficulty: b.dataset.wggdiff }));
    });
    qs('wgg-cfg-sab')?.querySelectorAll('button[data-wggsab]').forEach((b) => {
      b.addEventListener('click', () => sendLobbyConfig({ allowSabotage: b.dataset.wggsab === '1' }));
    });
    qs('wgg-cfg-dur')?.querySelectorAll('button[data-wggdur]').forEach((b) => {
      b.addEventListener('click', () => sendLobbyConfig({ durationSec: Number(b.dataset.wggdur) }));
    });

    // Item slots 1-4
    for (let i = 0; i < 4; i += 1) {
      qs(`wgg-slot-${i}`)?.addEventListener('click', () => emit('wgg:selectSlot', { slot: i }, false));
    }

    // BIGGEST button: Clench (Nhịn) with 0.6s grace buffer support
    const clenchBtn = qs('wgg-btn-clench');
    if (clenchBtn) {
      const startClench = (e) => {
        e.preventDefault();
        e.stopPropagation();
        clenchBtn.setPointerCapture?.(e.pointerId);
        mobileClenchHeld = true;
        emitRealtimeInput(true);
      };
      const endClench = (e) => {
        e.preventDefault();
        e.stopPropagation();
        mobileClenchHeld = false;
        emitRealtimeInput(true);
      };
      clenchBtn.addEventListener('pointerdown', startClench);
      clenchBtn.addEventListener('pointerup', endClench);
      clenchBtn.addEventListener('pointercancel', endClench);
    }

    // Mobile Sprint & Jump buttons
    const sprintBtn = qs('wgg-btn-sprint');
    if (sprintBtn) {
      sprintBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        mobileSprintHeld = !mobileSprintHeld;
        sprintBtn.classList.toggle('active', mobileSprintHeld);
        emitRealtimeInput(true);
      });
    }
    const jumpBtn = qs('wgg-btn-jump');
    if (jumpBtn) {
      jumpBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        mobileJumpHeld = true;
        emitRealtimeInput(true);
      });
      const stopJump = () => {
        mobileJumpHeld = false;
        emitRealtimeInput(true);
      };
      jumpBtn.addEventListener('pointerup', stopJump);
      jumpBtn.addEventListener('pointercancel', stopJump);
    }

    qs('wgg-btn-interact')?.addEventListener('click', () => {
      renderer3d?.triggerSwing();
      emit('wgg:interact');
    });
    qs('wgg-btn-use')?.addEventListener('click', () => {
      renderer3d?.triggerSwing();
      emit('wgg:use');
    });
    qs('wgg-btn-fart')?.addEventListener('click', () => emit('wgg:fart'));
    qs('wgg-btn-kick')?.addEventListener('click', () => {
      renderer3d?.triggerSwing();
      emit('wgg:kick');
    });
    qs('wgg-btn-poke')?.addEventListener('click', () => {
      renderer3d?.triggerSwing();
      emit('wgg:poke');
    });
    qs('wgg-btn-throw')?.addEventListener('click', () => {
      renderer3d?.triggerSwing();
      emit('wgg:throw');
    });
    qs('wgg-btn-spook')?.addEventListener('click', () => emit('wgg:ghostSpook'));
    qs('wgg-btn-emote-sos')?.addEventListener('click', () => emit('wgg:emote', { emote: 'sos' }));
    qs('wgg-btn-emote-twerk')?.addEventListener('click', () => emit('wgg:emote', { emote: 'twerk' }));
    qs('wgg-ghost-up')?.addEventListener('pointerdown', () => { keys.jump = true; });
    qs('wgg-ghost-up')?.addEventListener('pointerup', () => { keys.jump = false; });
    qs('wgg-ghost-down')?.addEventListener('pointerdown', () => { keys.sprint = true; });
    qs('wgg-ghost-down')?.addEventListener('pointerup', () => { keys.sprint = false; });

    // Topbar buttons
    qs('wgg-btn-lock')?.addEventListener('click', () => {
      const wrap = qs('wgg-canvas-wrap');
      if (wrap && wrap.requestPointerLock) {
        try { wrap.requestPointerLock(); } catch {}
      }
    });
    qs('wgg-btn-mute')?.addEventListener('click', (e) => {
      if (window.WeGottaGoAudio) {
        const m = window.WeGottaGoAudio.toggleMute();
        e.currentTarget.textContent = m ? '🔇' : '🔊';
      }
    });
    qs('wgg-btn-help')?.addEventListener('click', () => qs('wgg-help-overlay')?.classList.remove('hidden'));
    qs('wgg-btn-close-help')?.addEventListener('click', () => qs('wgg-help-overlay')?.classList.add('hidden'));
    qs('wgg-btn-end-game')?.addEventListener('click', () => emit('wgg:hostEndGame'));
    qs('wgg-btn-back-lobby')?.addEventListener('click', () => {
      if (ctx && typeof ctx.emitAck === 'function') {
        ctx.emitAck('game:restart', {});
      }
    });
    qs('wgg-btn-dismiss-rotate')?.addEventListener('click', () => {
      portraitDismissed = true;
      updateOrientationPrompt();
    });

    // Always-visible MOBA virtual joystick (with setPointerCapture & correct forward sign)
    const joy = qs('wgg-joystick');
    const knob = qs('wgg-joystick-knob');
    if (joy && knob) {
      const maxR = 38;
      const updateJoyPos = (clientX, clientY) => {
        const dx = clientX - joyState.startX;
        const dy = clientY - joyState.startY;
        const d = Math.hypot(dx, dy);
        const clamped = Math.min(maxR, d);
        const ang = Math.atan2(dy, dx);
        const kx = Math.cos(ang) * clamped;
        const ky = Math.sin(ang) * clamped;
        knob.style.transform = `translate(${kx}px, ${ky}px)`;
        joyState.moveX = kx / maxR; // right = +1
        joyState.moveZ = -ky / maxR; // up = +1 (FORWARD toward -Z)
      };
      joy.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        joyState.active = true;
        joyState.id = e.pointerId;
        const rect = joy.getBoundingClientRect();
        joyState.startX = rect.left + rect.width / 2;
        joyState.startY = rect.top + rect.height / 2;
        joy.setPointerCapture?.(e.pointerId);
        if (typeof e.clientX === 'number' && typeof e.clientY === 'number') {
          updateJoyPos(e.clientX, e.clientY);
          emitRealtimeInput(true);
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
        emitRealtimeInput(true);
      };
      joy.addEventListener('pointerup', resetJoy);
      joy.addEventListener('pointercancel', resetJoy);
    }

    // Full-screen drag zone supporting BOTH touch drag AND mouse drag (no Pointer Lock required!)
    const aimZone = qs('wgg-aim-zone');
    const wrap = qs('wgg-canvas-wrap');
    if (aimZone) {
      aimZone.addEventListener('pointerdown', (e) => {
        if (e.button === 2) {
          renderer3d?.triggerSwing();
          emit('wgg:poke');
          return;
        }
        lookDrag.active = true;
        lookDrag.id = e.pointerId;
        lookDrag.lastX = e.clientX;
        lookDrag.lastY = e.clientY;
        aimZone.setPointerCapture?.(e.pointerId);
      });
      aimZone.addEventListener('pointermove', (e) => {
        if (!lookDrag.active || e.pointerId !== lookDrag.id) return;
        const dx = e.clientX - lookDrag.lastX;
        const dy = e.clientY - lookDrag.lastY;
        lookDrag.lastX = e.clientX;
        lookDrag.lastY = e.clientY;
        const sens = e.pointerType === 'touch' ? 0.0055 : 0.0042;
        localYaw -= dx * sens;
        localPitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, localPitch - dy * sens * 0.85));
      });
      const stopDrag = (e) => {
        if (lookDrag.active && (!e || e.pointerId === lookDrag.id || e.type === 'pointercancel')) {
          lookDrag.active = false;
          lookDrag.id = null;
        }
      };
      aimZone.addEventListener('pointerup', stopDrag);
      aimZone.addEventListener('pointercancel', stopDrag);
      aimZone.addEventListener('dblclick', () => {
        if (!isMobileDevice() && wrap && wrap.requestPointerLock) {
          try { wrap.requestPointerLock(); } catch {}
        }
      });
      aimZone.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    document.addEventListener('mousemove', (e) => {
      if (wrap && document.pointerLockElement === wrap) {
        localYaw -= (e.movementX || 0) * 0.0024;
        localPitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, localPitch - (e.movementY || 0) * 0.0022));
      }
    });

    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('resize', updateOrientationPrompt);
    }

    // Keyboard controls
    document.addEventListener('keydown', (e) => {
      if (!lastState || (lastState.phase !== WGG_PHASES.PLAYING && lastState.phase !== WGG_PHASES.ESCAPING)) return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const code = e.code;
      if (code === 'KeyW' || code === 'ArrowUp') keys.forward = true;
      else if (code === 'KeyS' || code === 'ArrowDown') keys.back = true;
      else if (code === 'KeyA' || code === 'ArrowLeft') keys.left = true;
      else if (code === 'KeyD' || code === 'ArrowRight') keys.right = true;
      else if (code === 'ShiftLeft' || code === 'ShiftRight') keys.sprint = true;
      else if (code === 'Space') keys.jump = true;
      else if (code === 'KeyF' && !fHeld) {
        fHeld = true;
        fDownAt = performance.now();
      } else if (code === 'KeyE') {
        renderer3d?.triggerSwing();
        emit('wgg:interact');
      } else if (code === 'KeyQ') {
        renderer3d?.triggerSwing();
        emit('wgg:use');
      } else if (code === 'KeyG') {
        renderer3d?.triggerSwing();
        emit('wgg:throw');
      } else if (code === 'KeyV') {
        renderer3d?.triggerSwing();
        emit('wgg:kick');
      } else if (code === 'KeyR') {
        renderer3d?.triggerSwing();
        emit('wgg:poke');
      } else if (code === 'KeyZ') emit('wgg:emote', { emote: 'sos' });
      else if (code === 'KeyX') emit('wgg:emote', { emote: 'twerk' });
      else if (code === 'Digit1') emit('wgg:selectSlot', { slot: 0 }, false);
      else if (code === 'Digit2') emit('wgg:selectSlot', { slot: 1 }, false);
      else if (code === 'Digit3') emit('wgg:selectSlot', { slot: 2 }, false);
      else if (code === 'Digit4') emit('wgg:selectSlot', { slot: 3 }, false);
    });

    document.addEventListener('keyup', (e) => {
      const code = e.code;
      if (code === 'KeyW' || code === 'ArrowUp') keys.forward = false;
      else if (code === 'KeyS' || code === 'ArrowDown') keys.back = false;
      else if (code === 'KeyA' || code === 'ArrowLeft') keys.left = false;
      else if (code === 'KeyD' || code === 'ArrowRight') keys.right = false;
      else if (code === 'ShiftLeft' || code === 'ShiftRight') keys.sprint = false;
      else if (code === 'Space') keys.jump = false;
      else if (code === 'KeyF' && fHeld) {
        const heldMs = performance.now() - fDownAt;
        fHeld = false;
        if (heldMs < TAP_VS_HOLD_MS) {
          emit('wgg:fart');
        }
        emitRealtimeInput(true);
      }
    });
  }

  function renderResultRows(summary) {
    if (!summary || !Array.isArray(summary.players)) return '';
    return summary.players
      .map((p) => {
        const status = p.escaped ? '🚽 Thoát hiểm' : p.alive ? '⏳ Chưa kịp' : '👻 Bị loại';
        return `<tr>
          <td>${escapeHtml(p.name)}</td>
          <td>${status}</td>
          <td>🔑 ${p.keysUnlocked}</td>
          <td>💨 ${p.fartCount} / 💩 ${p.shartCount}</td>
        </tr>`;
      })
      .join('');
  }

  const plugin = {
    id: 'we-gotta-go',
    name: 'We Gotta Go 3D',
    icon: '🚽',
    minPlayers: 1,
    maxPlayers: 8,
    viewId: 'view-we-gotta-go',
    lobbyContainerId: 'lobby-config-we-gotta-go',

    init(gameCtx) {
      ctx = gameCtx;
      bindControls();
    },

    getStartStatus(state, isHost) {
      const count = state && Array.isArray(state.players) ? state.players.length : 0;
      if (!isHost) return { canStart: false, label: 'Chờ chủ phòng bắt đầu...' };
      if (count < 1) return { canStart: false, label: 'Cần tối thiểu 1 người chơi' };
      if (count > 8) return { canStart: false, label: 'Tối đa 8 người chơi' };
      return { canStart: true, label: '🚽 Bắt đầu We Gotta Go 3D' };
    },

    renderLobby(state, isHost) {
      lastState = state;
      const cfg = (state && state.lobbyConfigs && state.lobbyConfigs['we-gotta-go']) || state.wggConfig || {
        mapId: 'mansion',
        difficulty: 'normal',
        allowSabotage: true,
        durationSec: 240,
      };
      qs('wgg-cfg-map')?.querySelectorAll('button[data-wggmap]').forEach((b) => {
        b.classList.toggle('active', b.dataset.wggmap === cfg.mapId);
        b.disabled = !isHost;
      });
      qs('wgg-cfg-diff')?.querySelectorAll('button[data-wggdiff]').forEach((b) => {
        b.classList.toggle('active', b.dataset.wggdiff === cfg.difficulty);
        b.disabled = !isHost;
      });
      qs('wgg-cfg-sab')?.querySelectorAll('button[data-wggsab]').forEach((b) => {
        b.classList.toggle('active', (b.dataset.wggsab === '1') === (cfg.allowSabotage !== false));
        b.disabled = !isHost;
      });
      qs('wgg-cfg-dur')?.querySelectorAll('button[data-wggdur]').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.wggdur) === Number(cfg.durationSec));
        b.disabled = !isHost;
      });
    },

    renderGame(state) {
      lastState = state;
      const wgg = state.wgg || {};
      const isHost = state.hostId === state.myPlayerId;
      const r3d = ensureRenderer();
      if (r3d && (state.phase === WGG_PHASES.PLAYING || state.phase === WGG_PHASES.ESCAPING)) {
        r3d.mount(wgg.mapId || 'mansion', { onFrameTick });
      }
      const endBtn = qs('wgg-btn-end-game');
      if (endBtn) endBtn.classList.toggle('hidden', !isHost || state.phase === WGG_PHASES.GAME_OVER);

      const resOverlay = qs('wgg-result-overlay');
      if (resOverlay) {
        const showRes = state.phase === WGG_PHASES.GAME_OVER;
        resOverlay.classList.toggle('hidden', !showRes);
        if (showRes && wgg.summary) {
          if (wgg.summary.won && window.WeGottaGoAudio) window.WeGottaGoAudio.playVictory();
          const tEl = qs('wgg-result-title');
          const sEl = qs('wgg-result-sub');
          const bEl = qs('wgg-result-tbody');
          const back = qs('wgg-btn-back-lobby');
          if (tEl) tEl.textContent = wgg.summary.won ? `🏆 THOÁT HIỂM! Hạng ${wgg.summary.rank}` : '💥 THẤT BẠI!';
          if (sEl) sEl.textContent = wgg.summary.reason || '';
          if (bEl) bEl.innerHTML = renderResultRows(wgg.summary);
          if (back) back.classList.toggle('hidden', !isHost);
        }
      }

      if (state.phase === WGG_PHASES.PLAYING && !posSynced) {
        minimapCache = { mapId: null, size: 0, canvas: null };
        portraitDismissed = false;
      }
      updateOrientationPrompt();
    },

    onRealtimeFrame(frame) {
      if (!frame) return;
      latestFrame = frame;
      if (frame.me && Array.isArray(frame.players)) {
        const meTuple = frame.players.find((p) => p[0] === frame.me.id);
        if (meTuple) {
          const sx = meTuple[2];
          const sy = meTuple[3];
          const sz = meTuple[4];
          const syaw = meTuple[5];
          if (!posSynced || Math.hypot(sx - localX, sz - localZ) > 2.2) {
            localX = sx;
            localY = sy;
            localZ = sz;
            localYaw = syaw;
            posSynced = true;
          } else {
            localX += (sx - localX) * 0.25;
            localY += (sy - localY) * 0.35;
            localZ += (sz - localZ) * 0.25;
          }
        }
      }
      handleFxAudio(frame.fxEvents);
      if (renderer3d) renderer3d.applyRealtimeFrame(frame);
      updateHud(frame);
      renderMinimap(frame);
    },

    updateTimers(state, serverOffsetMs) {
      const timerEl = qs('wgg-hud-timer');
      if (!timerEl || !state || !state.timerEndsAt) return;
      const rem = state.timerEndsAt - (Date.now() + (serverOffsetMs || 0));
      const isEsc = state.phase === WGG_PHASES.ESCAPING;
      timerEl.textContent = isEsc ? `🚽 ${formatTime(rem)}` : `⏱ ${formatTime(rem)}`;
      timerEl.classList.toggle('escaping', isEsc);
    },

    onLeaveView() {
      if (typeof document !== 'undefined' && document.pointerLockElement && document.exitPointerLock) {
        try { document.exitPointerLock(); } catch {}
      }
      Object.keys(keys).forEach((k) => { keys[k] = false; });
      mobileSprintHeld = false;
      mobileJumpHeld = false;
      mobileClenchHeld = false;
      fHeld = false;
      posSynced = false;
      latestFrame = null;
      qs('wgg-rotate-overlay')?.classList.add('hidden');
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
