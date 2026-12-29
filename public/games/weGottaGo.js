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

  const WGG_BUFF_META = {
    gas_meds: { label: '💊 Kháng gas', bad: false },
    bound: { label: '🍌 Cầm ruột', bad: false },
    burrito: { label: '🌯 Burrito', bad: false },
    supp_jump: { label: '🚀 Nhảy rắm', bad: false },
    supp_sprint: { label: '⚡ Nước rút', bad: false },
    fart_boost: { label: '💨 Boost', bad: false },
    soiled: { label: '💦 Dính quần', bad: true },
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
  const FART_MAX_HOLD_MS = 2600;
  const POO_SPEED = 3.0;

  let ctx = null;
  let renderer3d = null;
  let lastState = null;
  let latestFrame = null;
  let lastMapKey = null;

  // Local camera & prediction state
  let localX = 0;
  let localY = 0;
  let localZ = 31.5;
  let localYaw = 0;
  let localPitch = 0;
  let posSynced = false;
  let lastSentAt = 0;
  let lastHeartbeatAt = 0;
  let portraitDismissed = false;
  let minimapCache = { key: null, size: 0, canvas: null };

  const keys = {
    forward: false,
    back: false,
    left: false,
    right: false,
    sprint: false,
    jump: false,
    clench: false,
  };
  let mobileSprintHeld = false;
  let mobileJumpHeld = false;
  let mobileClenchHeld = false;

  // Perfect Fart local charge tracking
  let fartHeld = false;
  let fartStartLocal = 0;
  let fartWindow = null; // { winStart, winEnd, maxMs }

  let joyState = { active: false, id: null, startX: 0, startY: 0, moveX: 0, moveZ: 0 };
  let lookDrag = { active: false, id: null, lastX: 0, lastY: 0 };

  function qs(id) {
    return typeof document !== 'undefined' ? document.getElementById(id) : null;
  }

  function escapeHtml(s) {
    if (window.GameRegistry && typeof window.GameRegistry.escapeHtml === 'function') {
      return window.GameRegistry.escapeHtml(s);
    }
    return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function formatTime(ms) {
    const sec = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function showToast(msg, isError = false) {
    if (!msg) return;
    if (ctx && typeof ctx.showToast === 'function') ctx.showToast(msg, isError);
  }

  function isMobileDevice() {
    if (typeof window === 'undefined') return false;
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const touch = typeof navigator !== 'undefined' && navigator && navigator.maxTouchPoints > 0;
    return Boolean(coarse || touch || window.innerWidth <= 900);
  }

  function updateOrientationPrompt() {
    const el = qs('wgg-rotate-overlay');
    if (!el) return;
    const active = lastState && (lastState.phase === WGG_PHASES.PLAYING || lastState.phase === WGG_PHASES.ESCAPING);
    const isPortrait = typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
    el.classList.toggle('hidden', !(active && isMobileDevice() && isPortrait && !portraitDismissed));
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
    if (!ctx) return;
    if (typeof ctx.emitAck === 'function') {
      ctx.emitAck('lobby:updateConfig', patch);
    }
  }

  function getMoveAxes() {
    const kbX = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const kbZ = (keys.forward ? 1 : 0) - (keys.back ? 1 : 0);
    const mx = Math.max(-1, Math.min(1, kbX + joyState.moveX));
    const mz = Math.max(-1, Math.min(1, kbZ + joyState.moveZ));
    return { moveX: mx, moveZ: mz };
  }

  function emitRealtimeInput(force = false) {
    if (!ctx || typeof ctx.emitRealtime !== 'function') return;
    if (!lastState || (lastState.phase !== WGG_PHASES.PLAYING && lastState.phase !== WGG_PHASES.ESCAPING)) return;
    const now = performance.now();
    if (!force && now - lastSentAt < 65) return;
    lastSentAt = now;

    const { moveX, moveZ } = getMoveAxes();
    const clench = Boolean(mobileClenchHeld || keys.clench);
    const sprint = Boolean(keys.sprint || mobileSprintHeld);
    const jump = Boolean(keys.jump || mobileJumpHeld);

    ctx.emitRealtime('wgg:input', {
      moveX,
      moveZ,
      yaw: localYaw,
      pitch: localPitch,
      sprint,
      jump,
      clench,
    });
  }

  function ensureRenderer() {
    if (renderer3d) return renderer3d;
    const wrap = qs('wgg-canvas-wrap');
    if (!wrap || typeof window.createWeGottaGo3D !== 'function') return null;
    renderer3d = window.createWeGottaGo3D(wrap);
    return renderer3d;
  }

  function beginFartCharge() {
    if (fartHeld) return;
    if (!lastState || (lastState.phase !== WGG_PHASES.PLAYING && lastState.phase !== WGG_PHASES.ESCAPING)) return;
    const me = latestFrame && latestFrame.me;
    if (me && (!me.alive || me.ghost)) return;
    fartHeld = true;
    fartStartLocal = performance.now();
    fartWindow = null;
    emit('wgg:fartStart', {}, true).then((res) => {
      if (!res || !res.ok) {
        fartHeld = false;
        fartWindow = null;
        return;
      }
      if (fartHeld) {
        fartWindow = {
          winStart: res.winStart,
          winEnd: res.winEnd,
          maxMs: res.maxMs || FART_MAX_HOLD_MS,
        };
      }
    });
  }

  function endFartCharge() {
    if (!fartHeld) return;
    const holdMs = Math.max(0, Math.round(performance.now() - fartStartLocal));
    fartHeld = false;
    fartWindow = null;
    emit('wgg:fartRelease', { holdMs }, false);
    const meter = qs('wgg-fart-meter');
    if (meter) meter.classList.add('hidden');
  }

  function updateFartMeter() {
    const meter = qs('wgg-fart-meter');
    if (!meter) return;
    const me = latestFrame && latestFrame.me;
    const srv = me && me.fart;
    const active = Boolean(fartHeld && (fartWindow || srv));
    if (!active) {
      meter.classList.add('hidden');
      return;
    }
    const winStart = fartWindow ? fartWindow.winStart : srv.winStart;
    const winEnd = fartWindow ? fartWindow.winEnd : srv.winEnd;
    const maxMs = fartWindow ? fartWindow.maxMs : (srv.maxMs || FART_MAX_HOLD_MS);
    const elapsed = Math.min(maxMs, Math.max(0, performance.now() - fartStartLocal));

    meter.classList.remove('hidden');
    const zone = qs('wgg-fart-zone');
    const needle = qs('wgg-fart-needle');
    if (zone && zone.style) {
      zone.style.left = `${(winStart / maxMs) * 100}%`;
      zone.style.width = `${Math.max(4, ((winEnd - winStart) / maxMs) * 100)}%`;
    }
    if (needle && needle.style) {
      needle.style.left = `${(elapsed / maxMs) * 100}%`;
    }
  }

  function onFrameTick(dt, sec) {
    if (!lastState || (lastState.phase !== WGG_PHASES.PLAYING && lastState.phase !== WGG_PHASES.ESCAPING)) return;
    const me = latestFrame && latestFrame.me ? latestFrame.me : {};
    const { moveX, moveZ } = getMoveAxes();
    const mag = Math.hypot(moveX, moveZ);
    const clenchNow = Boolean(me.clenching || mobileClenchHeld || keys.clench);
    const isGrabbed = (me.grabbedMs || 0) > 0;
    const isCarried = Boolean(me.carriedBy);
    const isSeated = me.seatedSingleToiletIdx !== null && me.seatedSingleToiletIdx !== undefined ||
      me.seatedExitIdx !== null && me.seatedExitIdx !== undefined;

    if (mag > 0.05 && !isSeated && !isGrabbed && !isCarried) {
      const mx = mag > 1 ? moveX / mag : moveX;
      const mz = mag > 1 ? moveZ / mag : moveZ;
      const sprinting = (keys.sprint || mobileSprintHeld) && !clenchNow && !fartHeld && !me.ghost;
      let speed = me.ghost ? POO_SPEED : (sprinting ? 8.2 : 5.4);
      if (!me.ghost && me.critical) speed *= 0.7;
      if (!me.ghost && clenchNow) speed *= 0.45;
      if (!me.ghost && me.carryingId) speed *= 0.8;
      if (!me.ghost && fartHeld) speed *= 0.8;

      const sinY = Math.sin(localYaw);
      const cosY = Math.cos(localYaw);
      const wx = mx * cosY - mz * sinY;
      const wz = -mx * sinY - mz * cosY;

      if (window.WeGottaGoMaps && latestFrame) {
        const mapObj = window.WeGottaGoMaps.getMap(latestFrame.themeId || 'mansion', latestFrame.mapSeed || 1);
        const res = window.WeGottaGoMaps.resolveMovementClient(
          mapObj,
          localX,
          localZ,
          0.48,
          wx * speed * dt,
          wz * speed * dt,
          Boolean(latestFrame.doorOpen),
          { solidPits: Boolean(me.ghost) },
        );
        localX = res.x;
        localZ = res.z;
      } else {
        localX += wx * speed * dt;
        localZ += wz * speed * dt;
      }
    }

    if (renderer3d) {
      const heldItem = Array.isArray(me.inventory) ? me.inventory[me.selectedSlot || 0] : null;
      renderer3d.updateCamera(localX, localY, localZ, localYaw, localPitch, {
        clenching: clenchNow,
        critical: Boolean(me.critical),
        ghost: Boolean(me.ghost),
        moving: mag > 0.05 && !isGrabbed && !isCarried,
        time: sec,
        flashlightOn: Boolean(me.flashlightOn),
        selectedItem: heldItem,
      });
    }

    updateFartMeter();
    emitRealtimeInput(false);
  }

  function updateCdButton(btnId, cdMs) {
    const btn = qs(btnId);
    if (!btn) return;
    const cdEl = btn.querySelector ? btn.querySelector('.wgg-skill-cd') : null;
    if (cdMs > 50) {
      btn.classList.add('on-cd');
      if (cdEl) cdEl.textContent = (cdMs / 1000).toFixed(1);
    } else {
      btn.classList.remove('on-cd');
      if (cdEl) cdEl.textContent = '';
    }
  }

  function updateHud(frame) {
    if (!frame || !frame.me) return;
    const me = frame.me;
    const view = qs('view-we-gotta-go');
    if (view) {
      view.classList.toggle('critical-pulse', Boolean(me.critical && me.alive));
      view.classList.toggle('jumpscare-flash', Boolean(me.jumpscareActive));
      view.classList.toggle('ghost-mode', Boolean(me.ghost));
    }

    const theme = WGG_THEMES[frame.themeId] || WGG_THEMES.mansion;
    const lvlEl = qs('wgg-hud-level');
    if (lvlEl) {
      lvlEl.textContent = `Màn ${(frame.levelIndex || 0) + 1}/${frame.levelCount || 1} · ${theme.shortName}`;
    }

    const coinsEl = qs('wgg-hud-coins');
    if (coinsEl) coinsEl.textContent = `🪙 ${me.coins || 0}`;

    const solidPct = Math.max(0, Math.min(100, me.solidLevel || 0));
    const gasPct = Math.max(0, Math.min(100, me.gasLevel || 0));
    const totalPct = Math.min(100, Math.round(me.totalPressure || solidPct + gasPct));
    const solidEl = qs('wgg-solid-fill');
    const gasEl = qs('wgg-gas-fill');
    if (solidEl && solidEl.style) solidEl.style.height = `${solidPct}%`;
    if (gasEl && gasEl.style) gasEl.style.height = `${gasPct}%`;

    const pVal = qs('wgg-pressure-val');
    if (pVal) pVal.textContent = `${totalPct}%`;

    const stFill = qs('wgg-stamina-fill');
    if (stFill && stFill.style) stFill.style.width = `${me.clenchStamina || 0}%`;

    const clenchRing = qs('wgg-clench-ring');
    if (clenchRing && clenchRing.style) {
      const pct = Math.max(0, Math.min(100, me.clenchStamina || 0));
      clenchRing.style.background = `conic-gradient(${me.graceActive ? '#4ade80' : '#38bdf8'} ${pct}%, transparent 0%)`;
    }

    const riskEl = qs('wgg-risk-label');
    if (riskEl) riskEl.textContent = `Khí ${Math.round(gasPct)}%`;

    const clenchBtn = qs('wgg-btn-clench');
    if (clenchBtn) {
      clenchBtn.classList.toggle('active', Boolean(me.clenching || mobileClenchHeld || keys.clench));
      clenchBtn.classList.toggle('grace', Boolean(me.graceActive));
    }

    // Active buffs bar
    const buffsBar = qs('wgg-buffs-bar');
    if (buffsBar) {
      const buffs = Array.isArray(me.buffs) ? me.buffs : [];
      buffsBar.innerHTML = buffs
        .map(([bId, msLeft]) => {
          const meta = WGG_BUFF_META[bId] || { label: bId, bad: false };
          return `<span class="wgg-buff-chip${meta.bad ? ' bad' : ''}">${meta.label} ${Math.ceil(msLeft / 1000)}s</span>`;
        })
        .join('');
    }

    // Status banner (poo / carried / carrying / grabbed)
    const banner = qs('wgg-status-banner');
    if (banner) {
      let text = '';
      if (me.ghost && me.carriedBy) {
        text = '💩 Bạn đang được đồng đội bế đi xả nước...';
      } else if (me.ghost) {
        text = '💩 Bạn đã thành cục phân! Chờ đồng đội lau quần (🩲) hoặc bế tới bồn cầu.';
      } else if (me.grabbedMs > 0) {
        text = '🧻 BỊ XÁC ƯỚP TÚM CHẶT! Không thể di chuyển!';
      } else if (me.carryingId) {
        text = '🤲 Đang bế cục phân — tới bồn cầu bấm E để xả nước hồi sinh (hoặc G để ném)!';
      }
      if (text) {
        banner.textContent = text;
        banner.classList.remove('hidden');
      } else {
        banner.classList.add('hidden');
      }
    }

    // Toggle normal vs poo skills
    const normalIds = ['wgg-btn-clench', 'wgg-btn-interact', 'wgg-btn-use', 'wgg-btn-fart', 'wgg-btn-pull', 'wgg-btn-kick', 'wgg-btn-poke', 'wgg-btn-throw'];
    normalIds.forEach((id) => {
      const el = qs(id);
      if (el && el.style) el.style.display = me.ghost ? 'none' : 'flex';
    });
    const spBtn = qs('wgg-btn-spook');
    if (spBtn && spBtn.style) spBtn.style.display = me.ghost ? 'flex' : 'none';

    updateCdButton('wgg-btn-fart', me.fartCdMs || 0);
    updateCdButton('wgg-btn-pull', me.pullCdMs || 0);
    updateCdButton('wgg-btn-kick', me.kickCdMs || 0);
    updateCdButton('wgg-btn-poke', me.pokeCdMs || 0);
    updateCdButton('wgg-btn-spook', me.spookCdMs || 0);

    // Heartbeat audio at critical
    if (me.critical && me.alive && window.WeGottaGoAudio) {
      const now = performance.now();
      if (now - lastHeartbeatAt > 950) {
        lastHeartbeatAt = now;
        window.WeGottaGoAudio.playHeartbeat();
      }
    }

    // Keys & Alive chips
    const unlocked = Math.max(0, (frame.keysRequired || 3) - (frame.locksRemaining || 0));
    const keysEl = qs('wgg-hud-keys');
    if (keysEl) keysEl.textContent = `🔑 ${unlocked}/${frame.keysRequired || 3}`;
    const livingCount = (frame.players || []).filter((p) => Boolean(p[8] & 1)).length;
    const aliveEl = qs('wgg-hud-alive');
    if (aliveEl) aliveEl.textContent = `🧑 ${livingCount}/${(frame.players || []).length}`;

    // Inventory 4 slots
    for (let i = 0; i < 4; i += 1) {
      const slotEl = qs(`wgg-slot-${i}`);
      if (!slotEl) continue;
      const itemId = me.inventory ? me.inventory[i] : null;
      slotEl.classList.toggle('selected', i === me.selectedSlot);
      const iconSpan = slotEl.querySelector ? slotEl.querySelector('.wgg-slot-icon') : null;
      if (iconSpan) {
        if (itemId === 'bumtek_blaster' && me.blasterCharges > 0) {
          iconSpan.textContent = `${WGG_ITEM_ICONS[itemId]}${me.blasterCharges}`;
        } else {
          iconSpan.textContent = itemId ? (WGG_ITEM_ICONS[itemId] || '📦') : '';
        }
      }
      slotEl.title = itemId ? `${WGG_ITEM_NAMES[itemId] || itemId}: ${WGG_ITEM_DESCS[itemId] || ''}` : 'Ô trống';
    }

    // Contextual prompt
    const promptEl = qs('wgg-context-prompt');
    if (promptEl && promptEl.style) {
      let prompt = '';
      if (me.seatedSingleToiletIdx !== null && me.seatedSingleToiletIdx !== undefined) {
        prompt = `🚽 Đang xả áp... ${(me.sitRemainingMs / 1000).toFixed(1)}s`;
      } else if (me.seatedExitIdx !== null && me.seatedExitIdx !== undefined) {
        prompt = '✅ Đã yên vị trên bồn cầu! Chờ đồng đội...';
      } else if (me.carryingId) {
        prompt = 'E: Xả nước tại bồn cầu / Đặt xuống · G: Ném';
      } else if (!me.ghost && frame.items) {
        const nearIt = frame.items.find((it) => it[1] !== 'coin' && Math.hypot(it[2] - localX, it[3] - localZ) <= 2.8);
        if (nearIt) {
          prompt = `Nhấn E: Nhặt ${WGG_ITEM_ICONS[nearIt[1]] || ''} ${WGG_ITEM_NAMES[nearIt[1]] || ''}`;
        }
      }
      if (!prompt && !me.ghost && frame.players) {
        const nearPoo = frame.players.find((pt) => pt[0] !== me.id && Boolean(pt[8] & 2) && !pt[13] && Math.hypot(pt[2] - localX, pt[4] - localZ) <= 2.6);
        if (nearPoo) {
          const hasPants = Array.isArray(me.inventory) && me.inventory.includes('clean_pants');
          prompt = hasPants ? 'Nhấn E: Lau quần hồi sinh đồng đội!' : 'Nhấn E: Bế đồng đội cục phân tới bồn cầu!';
        }
      }
      if (!prompt && !me.ghost && window.WeGottaGoMaps) {
        const m = window.WeGottaGoMaps.getMap(frame.themeId || 'mansion', frame.mapSeed || 1);
        if (m && frame.locksRemaining > 0 && Math.hypot(m.exitDoor.x - localX, m.exitDoor.z - localZ) <= 3.2) {
          prompt = me.inventory && me.inventory.includes('key') ? 'Nhấn E: Mở 1 ổ khóa tím!' : `🔒 Còn ${frame.locksRemaining} ổ khóa tím`;
        }
      }
      promptEl.textContent = prompt;
      promptEl.style.display = prompt ? 'block' : 'none';
    }
  }

  function renderMinimap(frame) {
    const canvas = qs('wgg-minimap');
    if (!canvas || !canvas.getContext || !window.WeGottaGoMaps || !frame) return;
    const ctx2d = canvas.getContext('2d');
    const size = canvas.clientWidth || 124;
    if (canvas.width !== size || canvas.height !== size) {
      canvas.width = size;
      canvas.height = size;
    }

    const themeId = frame.themeId || frame.mapId || 'mansion';
    const seed = frame.mapSeed || 1;
    const map = window.WeGottaGoMaps.getMap(themeId, seed);
    if (!map) return;
    const span = map.half * 2;
    const toPx = (v) => ((v + map.half) / span) * size;
    const cacheKey = `${themeId}:${seed}`;

    // Cache static walls & pits on offscreen canvas
    if (minimapCache.key !== cacheKey || minimapCache.size !== size || !minimapCache.canvas) {
      const off = document.createElement('canvas');
      off.width = size;
      off.height = size;
      const octx = off.getContext('2d');
      octx.fillStyle = themeId === 'poothulu' ? '#121f13' : themeId === 'crypt' ? '#1a1612' : '#141022';
      octx.fillRect(0, 0, size, size);

      // Pits (black with crimson border)
      (map.pits || []).forEach((pit) => {
        const px = toPx(pit.minX);
        const pz = toPx(pit.minZ);
        const pw = Math.max(2, (pit.w / span) * size);
        const pd = Math.max(2, (pit.d / span) * size);
        octx.fillStyle = '#050308';
        octx.fillRect(px, pz, pw, pd);
        octx.strokeStyle = '#ef4444';
        octx.lineWidth = 1;
        octx.strokeRect(px, pz, pw, pd);
      });

      // Walls
      map.walls.forEach((w) => {
        octx.fillStyle = w.kind === 'restroom' ? '#0284c7' : themeId === 'poothulu' ? '#4d7c0f' : themeId === 'crypt' ? '#78716c' : '#64748b';
        octx.fillRect(toPx(w.minX), toPx(w.minZ), Math.max(1.2, (w.w / span) * size), Math.max(1.2, (w.d / span) * size));
      });
      minimapCache = { key: cacheKey, size, canvas: off };
    }

    ctx2d.clearRect(0, 0, size, size);
    ctx2d.drawImage(minimapCache.canvas, 0, 0);

    // Exit door marker
    ctx2d.fillStyle = frame.doorOpen ? '#4ade80' : '#c084fc';
    ctx2d.fillRect(toPx(map.exitDoor.x) - 4, toPx(map.exitDoor.z) - 4, 8, 8);

    // Discovered single toilets
    (frame.toilets || []).forEach((t) => {
      const [, tx, tz, , discovered] = t;
      if (!discovered) return;
      ctx2d.fillStyle = '#38bdf8';
      ctx2d.beginPath();
      ctx2d.arc(toPx(tx), toPx(tz), 3.2, 0, Math.PI * 2);
      ctx2d.fill();
    });

    // Teammates (living dot or poo marker)
    const myId = frame.me ? frame.me.id : null;
    (frame.players || []).forEach((pt) => {
      const [id, , px, , pz, , , , flags] = pt;
      if (id === myId) return;
      const isPoo = Boolean(flags & 2);
      ctx2d.fillStyle = isPoo ? '#b45309' : '#60a5fa';
      ctx2d.beginPath();
      ctx2d.arc(toPx(px), toPx(pz), isPoo ? 3.5 : 3.0, 0, Math.PI * 2);
      ctx2d.fill();
      if (isPoo) {
        ctx2d.strokeStyle = '#fde047';
        ctx2d.lineWidth = 1;
        ctx2d.stroke();
      }
    });

    // Self position + directional facing wedge
    const sx = toPx(localX);
    const sz = toPx(localZ);
    const fwdX = -Math.sin(localYaw);
    const fwdZ = -Math.cos(localYaw);
    const angle = Math.atan2(fwdZ, fwdX);

    ctx2d.fillStyle = 'rgba(250, 204, 21, 0.3)';
    ctx2d.beginPath();
    ctx2d.moveTo(sx, sz);
    ctx2d.arc(sx, sz, 14, angle - 0.55, angle + 0.55);
    ctx2d.closePath();
    ctx2d.fill();

    ctx2d.fillStyle = '#fde047';
    ctx2d.beginPath();
    ctx2d.arc(sx, sz, 3.8, 0, Math.PI * 2);
    ctx2d.fill();
    ctx2d.strokeStyle = '#111118';
    ctx2d.lineWidth = 1.2;
    ctx2d.stroke();
  }

  function handleFxAudio(fxEvents) {
    const audio = window.WeGottaGoAudio;
    if (!audio || !Array.isArray(fxEvents)) return;
    fxEvents.forEach((fx) => {
      if (fx.type === 'fart' || fx.type === 'fart_weak') audio.playFart();
      else if (fx.type === 'fart_perfect') audio.playPerfectFart ? audio.playPerfectFart() : audio.playFart();
      else if (fx.type === 'shart_spill') audio.playStrain ? audio.playStrain() : audio.playShart();
      else if (fx.type === 'shart' || fx.type === 'fall_abyss') audio.playShart();
      else if (fx.type === 'jumpscare' || fx.type === 'trap' || fx.type === 'mummy_grab') audio.playJumpscare();
      else if (fx.type === 'tapeworm_emerge') audio.playTapeworm ? audio.playTapeworm() : audio.playJumpscare();
      else if (fx.type === 'poke') audio.playPoke();
      else if (fx.type === 'kick') audio.playKick();
      else if (fx.type === 'unlock') audio.playUnlock();
      else if (fx.type === 'flush') audio.playFlush();
      else if (fx.type === 'revive' || fx.type === 'flush_revive') audio.playRevive ? audio.playRevive() : audio.playUnlock();
      else if (fx.type === 'finger_pull') audio.playFingerPull ? audio.playFingerPull() : audio.playFart();
      else if (fx.type === 'pickup' || fx.type === 'jar_fill') audio.playPickup();
      else if (fx.type === 'coin') audio.playCoin ? audio.playCoin() : audio.playPickup();
      else if (fx.type === 'throw' || fx.type === 'carry_throw') audio.playThrow();
      else if (fx.type === 'gas_cloud') audio.playGasCloud ? audio.playGasCloud() : audio.playFart();
      else if (fx.type === 'monster_die') audio.playMonsterDie ? audio.playMonsterDie() : audio.playKick();
      else if (fx.type === 'blaster_shot') audio.playBlaster ? audio.playBlaster() : audio.playKick();
      else if (fx.type === 'ghost_spook') audio.playGhostSpook();
      else if (fx.type === 'buy') audio.playBuy ? audio.playBuy() : audio.playPickup();
      else if (fx.type === 'emote' && fx.emote === 'sos') audio.playEmoteSos();
      else if (fx.type === 'emote' && fx.emote === 'twerk') audio.playEmoteTwerk();
    });
  }

  function renderShop(state) {
    const ov = qs('wgg-shop-overlay');
    if (!ov) return;
    const isShop = state.phase === WGG_PHASES.SHOP;
    ov.classList.toggle('hidden', !isShop);
    if (!isShop || !state.wgg || !state.wgg.shop) return;

    const myId = state.myPlayerId;
    const myCoins = (state.wgg.coins && state.wgg.coins[myId]) || 0;
    const myMoves = (state.wgg.moves && state.wgg.moves[myId]) || [];
    const shop = state.wgg.shop;

    const coinsEl = qs('wgg-shop-coins');
    if (coinsEl) coinsEl.textContent = `🪙 ${myCoins}`;
    const nextEl = qs('wgg-shop-next');
    if (nextEl) {
      const th = WGG_THEMES[shop.nextThemeId] || WGG_THEMES.mansion;
      nextEl.textContent = `Điểm đến tiếp theo: ${th.icon} ${th.name}`;
    }

    const grid = qs('wgg-shop-grid');
    if (grid) {
      const offers = Array.isArray(shop.offers) ? shop.offers : WGG_SHOP_OFFERS;
      grid.innerHTML = offers
        .map((o) => {
          const isMove = o.kind === 'move';
          const owned = isMove && myMoves.includes(o.id);
          const meta = isMove
            ? WGG_MOVES[o.id] || { name: o.id, icon: '🥋', desc: '' }
            : { name: WGG_ITEM_NAMES[o.id] || o.id, icon: WGG_ITEM_ICONS[o.id] || '📦', desc: WGG_ITEM_DESCS[o.id] || '' };
          const canBuy = !owned && myCoins >= o.price;
          return `<div class="wgg-shop-item${isMove ? ' move' : ''}">
            <div class="wgg-shop-item-head"><span>${meta.icon}</span><span>${escapeHtml(meta.name)}</span></div>
            <div class="wgg-shop-item-desc">${escapeHtml(meta.desc)}</div>
            <button type="button" class="btn btn-xs ${canBuy ? 'btn-primary' : 'btn-secondary'}" data-buy-id="${escapeHtml(o.id)}" ${canBuy ? '' : 'disabled'}>
              ${owned ? '✓ Đã có' : `🪙 ${o.price}`}
            </button>
          </div>`;
        })
        .join('');
      if (grid.querySelectorAll) {
        grid.querySelectorAll('button[data-buy-id]').forEach((btn) => {
          btn.addEventListener('click', () => {
            emit('wgg:buy', { offerId: btn.dataset.buyId }, true);
          });
        });
      }
    }

    const invEl = qs('wgg-shop-inv');
    if (invEl) {
      const meP = (state.players || []).find((p) => p.id === myId);
      const inv = (meP && Array.isArray(meP.inventory)) ? meP.inventory : [null, null, null, null];
      invEl.innerHTML = inv
        .map((it) => `<div class="wgg-shop-inv-slot">${it ? (WGG_ITEM_ICONS[it] || '📦') : ''}</div>`)
        .join('');
    }

    const readyList = qs('wgg-shop-ready-list');
    if (readyList) {
      readyList.innerHTML = (state.players || [])
        .map((p) => `<span>${shop.ready && shop.ready[p.id] ? '✅' : '⏳'} ${escapeHtml(p.name)}</span>`)
        .join('');
    }

    const readyBtn = qs('wgg-btn-shop-ready');
    if (readyBtn) {
      const amReady = Boolean(shop.ready && shop.ready[myId]);
      readyBtn.textContent = amReady ? '↩ Hủy sẵn sàng' : '✅ Sẵn sàng';
      readyBtn.dataset.ready = amReady ? '1' : '0';
    }
  }

  function renderLevelClear(state) {
    const ov = qs('wgg-clear-overlay');
    if (!ov) return;
    const active = state.phase === WGG_PHASES.LEVEL_CLEAR;
    ov.classList.toggle('hidden', !active);
    if (!active || !state.wgg) return;
    const results = state.wgg.levelResults || [];
    const last = results[results.length - 1] || {};
    const th = WGG_THEMES[last.theme] || WGG_THEMES.mansion;
    const title = qs('wgg-clear-title');
    if (title) title.textContent = `🎉 Hoàn thành ${th.icon} ${th.name}!`;
    const rank = qs('wgg-clear-rank');
    if (rank) rank.textContent = last.rank || 'A';
    const sub = qs('wgg-clear-sub');
    if (sub) sub.textContent = `${last.seatedCount || 0}/${last.totalCount || 0} người ngồi kịp (+3🪙 thưởng) · Đang tới Trạm Xăng...`;
  }

  function renderResultRows(summary) {
    if (!summary || !Array.isArray(summary.players)) return '';
    return summary.players
      .map((p) => {
        const status = p.escaped ? '🚽 Thoát' : p.alive ? '⏳ Chưa kịp' : '💩 Phân';
        return `<tr>
          <td>${escapeHtml(p.name)}</td>
          <td>${status}</td>
          <td>${p.kills || 0}/${p.revives || 0}</td>
          <td>${p.perfectFarts || 0}/${p.fingersPulled || 0}</td>
          <td>🔑${p.keysUnlocked || 0} 🪙${p.coins || 0}</td>
        </tr>`;
      })
      .join('');
  }

  function bindControls() {
    if (typeof document === 'undefined') return;

    // Lobby config buttons (flat config object!)
    qs('wgg-cfg-mode')?.querySelectorAll('button[data-wggmode]').forEach((b) => {
      b.addEventListener('click', () => sendLobbyConfig({ mode: b.dataset.wggmode }));
    });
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

    // Hold-to-charge Perfect Fart button (mobile + mouse)
    const fartBtn = qs('wgg-btn-fart');
    if (fartBtn) {
      fartBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        fartBtn.setPointerCapture?.(e.pointerId);
        beginFartCharge();
      });
      const release = (e) => {
        e.preventDefault();
        e.stopPropagation();
        endFartCharge();
      };
      fartBtn.addEventListener('pointerup', release);
      fartBtn.addEventListener('pointercancel', release);
    }

    // Pull my finger button
    qs('wgg-btn-pull')?.addEventListener('click', (e) => {
      e.stopPropagation();
      emit('wgg:pullFinger');
    });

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
      const endJump = (e) => {
        e.preventDefault();
        e.stopPropagation();
        mobileJumpHeld = false;
        emitRealtimeInput(true);
      };
      jumpBtn.addEventListener('pointerup', endJump);
      jumpBtn.addEventListener('pointercancel', endJump);
    }

    // Action skill buttons
    qs('wgg-btn-interact')?.addEventListener('click', (e) => {
      e.stopPropagation();
      renderer3d?.triggerSwing();
      emit('wgg:interact');
    });
    qs('wgg-btn-use')?.addEventListener('click', (e) => {
      e.stopPropagation();
      renderer3d?.triggerSwing();
      emit('wgg:use');
    });
    qs('wgg-btn-kick')?.addEventListener('click', (e) => {
      e.stopPropagation();
      renderer3d?.triggerSwing();
      emit('wgg:kick');
    });
    qs('wgg-btn-poke')?.addEventListener('click', (e) => {
      e.stopPropagation();
      renderer3d?.triggerSwing();
      emit('wgg:poke');
    });
    qs('wgg-btn-throw')?.addEventListener('click', (e) => {
      e.stopPropagation();
      renderer3d?.triggerSwing();
      emit('wgg:throw');
    });
    qs('wgg-btn-spook')?.addEventListener('click', (e) => {
      e.stopPropagation();
      emit('wgg:ghostSpook');
    });
    qs('wgg-btn-emote-sos')?.addEventListener('click', (e) => {
      e.stopPropagation();
      emit('wgg:emote', { emote: 'sos' });
    });
    qs('wgg-btn-emote-twerk')?.addEventListener('click', (e) => {
      e.stopPropagation();
      emit('wgg:emote', { emote: 'twerk' });
    });

    // Shop ready toggle
    qs('wgg-btn-shop-ready')?.addEventListener('click', (e) => {
      const amReady = e.currentTarget.dataset.ready === '1';
      emit('wgg:shopReady', { ready: !amReady }, true);
    });

    // Top utilities
    qs('wgg-btn-mute')?.addEventListener('click', (e) => {
      if (!window.WeGottaGoAudio) return;
      const m = window.WeGottaGoAudio.toggleMute();
      e.currentTarget.textContent = m ? '🔇' : '🔊';
    });
    qs('wgg-btn-help')?.addEventListener('click', () => qs('wgg-help-overlay')?.classList.remove('hidden'));
    qs('wgg-btn-close-help')?.addEventListener('click', () => qs('wgg-help-overlay')?.classList.add('hidden'));
    qs('wgg-btn-dismiss-rotate')?.addEventListener('click', () => {
      portraitDismissed = true;
      updateOrientationPrompt();
    });
    qs('wgg-btn-end-game')?.addEventListener('click', () => emit('wgg:hostEndGame'));
    qs('wgg-btn-back-lobby')?.addEventListener('click', () => {
      if (ctx && typeof ctx.emitAck === 'function') ctx.emitAck('game:restart');
    });

    // Aim / Camera look zone
    const aimZone = qs('wgg-aim-zone');
    if (aimZone) {
      qs('wgg-btn-lock')?.addEventListener('click', () => aimZone.requestPointerLock?.());
      aimZone.addEventListener('dblclick', () => {
        if (!isMobileDevice()) aimZone.requestPointerLock?.();
      });
      aimZone.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        renderer3d?.triggerSwing();
        emit('wgg:poke');
      });
      aimZone.addEventListener('pointerdown', (e) => {
        if (document.pointerLockElement === aimZone) return;
        lookDrag.active = true;
        lookDrag.id = e.pointerId;
        lookDrag.lastX = e.clientX;
        lookDrag.lastY = e.clientY;
        aimZone.setPointerCapture?.(e.pointerId);
      });
      aimZone.addEventListener('pointermove', (e) => {
        if (document.pointerLockElement === aimZone) {
          localYaw -= (e.movementX || 0) * 0.0024;
          localPitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, localPitch - (e.movementY || 0) * 0.0022));
          return;
        }
        if (!lookDrag.active || lookDrag.id !== e.pointerId) return;
        const dx = e.clientX - lookDrag.lastX;
        const dy = e.clientY - lookDrag.lastY;
        lookDrag.lastX = e.clientX;
        lookDrag.lastY = e.clientY;
        localYaw -= dx * 0.0055;
        localPitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, localPitch - dy * 0.0045));
      });
      const endLook = (e) => {
        if (lookDrag.id === e.pointerId) {
          lookDrag.active = false;
          lookDrag.id = null;
        }
      };
      aimZone.addEventListener('pointerup', endLook);
      aimZone.addEventListener('pointercancel', endLook);
    }

    // Virtual Joystick
    const joy = qs('wgg-joystick');
    const knob = qs('wgg-joystick-knob');
    if (joy && knob) {
      const resetJoy = () => {
        joyState.active = false;
        joyState.id = null;
        joyState.moveX = 0;
        joyState.moveZ = 0;
        knob.style.transform = 'translate(0px, 0px)';
        emitRealtimeInput(true);
      };
      const updateJoy = (clientX, clientY) => {
        const dx = clientX - joyState.startX;
        const dy = clientY - joyState.startY;
        const maxR = 38;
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
      else if (code === 'Space') { e.preventDefault(); keys.jump = true; emitRealtimeInput(true); }
      else if (code === 'KeyC') { keys.clench = true; emitRealtimeInput(true); }
      else if (code === 'KeyF' && !fartHeld && !e.repeat) beginFartCharge();
      else if (code === 'KeyT') emit('wgg:pullFinger');
      else if (code === 'KeyE') { renderer3d?.triggerSwing(); emit('wgg:interact'); }
      else if (code === 'KeyQ') { renderer3d?.triggerSwing(); emit('wgg:use'); }
      else if (code === 'KeyG') { renderer3d?.triggerSwing(); emit('wgg:throw'); }
      else if (code === 'KeyV') { renderer3d?.triggerSwing(); emit('wgg:kick'); }
      else if (code === 'KeyR') { renderer3d?.triggerSwing(); emit('wgg:poke'); }
      else if (code === 'KeyZ') emit('wgg:emote', { emote: 'sos' });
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
      else if (code === 'KeyC') { keys.clench = false; emitRealtimeInput(true); }
      else if (code === 'KeyF' && fartHeld) endFartCharge();
    });

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('resize', updateOrientationPrompt);
      window.addEventListener('orientationchange', updateOrientationPrompt);
    }
  }

  const plugin = {
    id: 'we-gotta-go',
    name: 'We Gotta Go 3D',
    icon: '🚽',
    minPlayers: 1,
    maxPlayers: 8,
    viewId: 'view-we-gotta-go',
    lobbyContainerId: 'lobby-config-we-gotta-go',
    phases: [WGG_PHASES.SHOP, WGG_PHASES.PLAYING, WGG_PHASES.ESCAPING, WGG_PHASES.LEVEL_CLEAR, WGG_PHASES.GAME_OVER],

    init(gameCtx) {
      ctx = gameCtx;
      bindControls();
    },

    getStartStatus(state, isHost) {
      const count = state && Array.isArray(state.players) ? state.players.length : 0;
      if (!isHost) return { canStart: false, label: 'Chờ chủ phòng bắt đầu…' };
      if (count < 1) return { canStart: false, label: 'Cần tối thiểu 1 người chơi' };
      if (count > 8) return { canStart: false, label: 'Tối đa 8 người chơi' };
      return { canStart: true, label: count === 1 ? 'Chơi đơn (Luyện tập)' : `Bắt đầu (${count} người)` };
    },

    renderLobby(state, isHost) {
      const cfg = (state && state.lobbyConfigs && state.lobbyConfigs['we-gotta-go']) || {
        mode: 'journey',
        mapId: 'mansion',
        difficulty: 'normal',
        allowSabotage: true,
        durationSec: 0,
      };
      const mode = cfg.mode === 'single' ? 'single' : 'journey';
      const setGroup = (groupId, attr, val) => {
        const g = qs(groupId);
        if (!g || !g.querySelectorAll) return;
        g.querySelectorAll('button').forEach((b) => {
          b.disabled = !isHost;
          b.classList.toggle('active', String(b.dataset[attr]) === String(val));
        });
      };
      setGroup('wgg-cfg-mode', 'wggmode', mode);
      setGroup('wgg-cfg-map', 'wggmap', cfg.mapId);
      setGroup('wgg-cfg-diff', 'wggdiff', cfg.difficulty);
      setGroup('wgg-cfg-sab', 'wggsab', cfg.allowSabotage ? '1' : '0');
      setGroup('wgg-cfg-dur', 'wggdur', cfg.durationSec);

      const mapBlock = qs('wgg-cfg-map-block');
      if (mapBlock && mapBlock.classList) {
        mapBlock.classList.toggle('hidden', mode !== 'single');
      }
    },

    renderGame(state) {
      lastState = state;
      const isHost = Boolean(state && state.hostId === state.myPlayerId);
      const endBtn = qs('wgg-btn-end-game');
      if (endBtn) endBtn.classList.toggle('hidden', !isHost || state.phase === WGG_PHASES.GAME_OVER);

      const muteBtn = qs('wgg-btn-mute');
      if (muteBtn && window.WeGottaGoAudio) {
        muteBtn.textContent = window.WeGottaGoAudio.isMuted() ? '🔇' : '🔊';
      }

      if (state.phase === WGG_PHASES.PLAYING || state.phase === WGG_PHASES.ESCAPING) {
        const themeId = (state.wgg && (state.wgg.themeId || state.wgg.mapId)) || 'mansion';
        const mapSeed = (state.wgg && state.wgg.mapSeed) || 1;
        const mapKey = `${themeId}:${mapSeed}`;
        if (lastMapKey !== mapKey) {
          lastMapKey = mapKey;
          posSynced = false;
        }
        const r3d = ensureRenderer();
        if (r3d) {
          r3d.mount(themeId, mapSeed, { onFrameTick });
        }
        updateOrientationPrompt();
      } else {
        qs('wgg-rotate-overlay')?.classList.add('hidden');
      }

      renderShop(state);
      renderLevelClear(state);

      const resOv = qs('wgg-result-overlay');
      if (state.phase === WGG_PHASES.GAME_OVER && state.wgg && state.wgg.summary) {
        const sum = state.wgg.summary;
        const title = qs('wgg-result-title');
        if (title) title.textContent = sum.won ? `🏆 CHIẾN THẮNG — HẠNG ${sum.rank}!` : '💀 THẤT BẠI (HẠNG F)';
        const sub = qs('wgg-result-sub');
        if (sub) sub.textContent = sum.reason || '';
        const levelsEl = qs('wgg-result-levels');
        if (levelsEl) {
          const lrs = Array.isArray(sum.levelResults) ? sum.levelResults : [];
          levelsEl.innerHTML = lrs
            .map((lr, i) => {
              const th = WGG_THEMES[lr.theme] || WGG_THEMES.mansion;
              return `<span class="wgg-chip">${i + 1}. ${th.icon} ${th.shortName}: ${lr.rank}</span>`;
            })
            .join('');
        }
        const tbody = qs('wgg-result-tbody');
        if (tbody) tbody.innerHTML = renderResultRows(sum);
        const backBtn = qs('wgg-btn-back-lobby');
        if (backBtn) backBtn.classList.toggle('hidden', !isHost);
        resOv?.classList.remove('hidden');
        if (sum.won && window.WeGottaGoAudio) window.WeGottaGoAudio.playVictory();
      } else {
        resOv?.classList.add('hidden');
      }
    },

    onRealtimeFrame(data) {
      const frame = data && typeof data === 'object' && data.payload ? data.payload : data;
      if (!frame || !frame.me) return;
      latestFrame = frame;

      const mePt = (frame.players || []).find((p) => p[0] === frame.me.id);
      if (mePt) {
        const sx = mePt[2];
        const sy = mePt[3];
        const sz = mePt[4];
        const dist = Math.hypot(sx - localX, sz - localZ);
        if (!posSynced || dist > 2.8 || frame.me.carriedBy) {
          localX = sx;
          localZ = sz;
          posSynced = true;
        } else {
          localX += (sx - localX) * 0.25;
          localZ += (sz - localZ) * 0.25;
        }
        localY = sy;
      }

      if (renderer3d) {
        const themeId = frame.themeId || frame.mapId || 'mansion';
        const mapSeed = frame.mapSeed || 1;
        const mapKey = `${themeId}:${mapSeed}`;
        if (lastMapKey !== mapKey) {
          lastMapKey = mapKey;
          posSynced = false;
          renderer3d.mount(themeId, mapSeed, { onFrameTick });
        }
        renderer3d.applyRealtimeFrame(frame);
      }

      updateHud(frame);
      renderMinimap(frame);
      handleFxAudio(frame.fxEvents);
    },

    onRealtime(data) {
      return this.onRealtimeFrame(data);
    },

    updateTimers(state, serverOffsetMs) {
      const timerEl = qs('wgg-hud-timer');
      const shopTimer = qs('wgg-shop-timer');
      if (!state) return;

      if (!state.timerEndsAt) {
        if (timerEl) {
          timerEl.textContent = '⏱ ∞';
          timerEl.classList.remove('escaping');
        }
        if (shopTimer) shopTimer.textContent = '⏱ ∞';
        return;
      }

      const rem = Math.max(0, state.timerEndsAt - (Date.now() + (serverOffsetMs || 0)));
      if (state.phase === WGG_PHASES.SHOP) {
        const txt = `⛽ ${Math.ceil(rem / 1000)}s`;
        if (shopTimer) shopTimer.textContent = txt;
        if (timerEl) timerEl.textContent = `⛽ Trạm xăng: ${Math.ceil(rem / 1000)}s`;
      } else if (state.phase === WGG_PHASES.LEVEL_CLEAR) {
        if (timerEl) timerEl.textContent = `🎉 Qua màn: ${Math.ceil(rem / 1000)}s`;
      } else if (state.phase === WGG_PHASES.ESCAPING) {
        if (timerEl) {
          timerEl.textContent = `🚽 ${Math.ceil(rem / 1000)}s`;
          timerEl.classList.add('escaping');
        }
      } else {
        if (timerEl) {
          timerEl.textContent = `⏱ ${formatTime(rem)}`;
          timerEl.classList.remove('escaping');
        }
      }
    },

    onLeaveView() {
      if (renderer3d) renderer3d.unmount();
      if (typeof document !== 'undefined' && document.pointerLockElement && document.exitPointerLock) {
        document.exitPointerLock();
      }
      posSynced = false;
      lastMapKey = null;
      latestFrame = null;
      fartHeld = false;
      fartWindow = null;
      keys.forward = keys.back = keys.left = keys.right = keys.sprint = keys.jump = keys.clench = false;
      mobileClenchHeld = mobileSprintHeld = mobileJumpHeld = false;
    },

    getNoteRoles() {
      return [];
    },
  };

  if (typeof window !== 'undefined' && window.GameRegistry && typeof window.GameRegistry.register === 'function') {
    window.GameRegistry.register(plugin);
  }
})();
