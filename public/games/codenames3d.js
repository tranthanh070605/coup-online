(() => {
  'use strict';

  const TEAM_COLORS = {
    RED: '#ef4444',
    BLUE: '#3b82f6',
    NEUTRAL: '#c8b896',
    ASSASSIN: '#18181b',
  };

  const AGENT_IMAGES = {
    RED: [
      '/assets/codenames/red-agent-1.webp',
      '/assets/codenames/red-agent-2.webp',
      '/assets/codenames/red-agent-3.webp',
    ],
    BLUE: [
      '/assets/codenames/blue-agent-1.webp',
      '/assets/codenames/blue-agent-2.webp',
      '/assets/codenames/blue-agent-3.webp',
    ],
    NEUTRAL: [
      '/assets/codenames/bystander-1.webp',
      '/assets/codenames/bystander-2.webp',
    ],
    ASSASSIN: ['/assets/codenames/assassin.webp'],
  };

  const USABLE_GRID_W = 3.30;
  const USABLE_GRID_D = 2.16;
  const STACK_RED_X = -1.86;
  const STACK_BLUE_X = 1.86;
  const STACK_Z = 0;

  let cfg = {
    canvasWrap: null,
    overlayEl: null,
    toastLayerEl: null,
    focusBarEl: null,
    focusNameEl: null,
    onCardSelect: null,
    onCameraModeChange: null,
    onFallback: null,
  };

  let scene = null;
  let active = false;
  let cachedTHREE = null;
  let resourcesReady = false;
  let audioCtx = null;

  let propsRoot = null;
  let boardGroup = null;
  let keycardGroup = null;
  let stacksGroup = null;
  let lampsGroup = null;
  let fxGroup = null;

  let cardHitMeshes = [];
  let cardEntries = new Map(); // cardIndex -> { group, baseY, cardMesh, faceMat, tex, sig, chipGroup, coverMesh, hoverFrame, cardW, cardD, x, z }
  let cardTextureCache = new Map(); // cardIndex -> { sig, texture, canvas }
  let agentMaterials = {}; // `${color}_${idx}` -> MeshStandardMaterial
  let shared = null;

  let lastState = null;
  let lastOpts = {
    localShowMeaning: true,
    spymasterOperativeView: false,
    inspectedCardIndex: null,
    fxEnabled: true,
    audioEnabled: true,
  };
  let lastBoardSize = 0;
  let lastKeycardSig = '';
  let lastFxId = null;
  let hoveredCardIndex = null;
  let activeFxAnims = [];
  let lampPulseRed = 0;
  let lampPulseBlue = 0;

  function escapeText(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function ensureAudioContext() {
    if (audioCtx) return audioCtx;
    const AudioCtor = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AudioCtor) return null;
    try {
      audioCtx = new AudioCtor();
    } catch {
      audioCtx = null;
    }
    return audioCtx;
  }

  function playSfx(type, enabled) {
    if (!enabled) return;
    const ctx = ensureAudioContext();
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (type === 'reveal_ok') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(780, now + 0.14);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        osc.start(now);
        osc.stop(now + 0.29);
      } else if (type === 'reveal_neutral') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(310, now);
        osc.frequency.exponentialRampToValueAtTime(220, now + 0.2);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.start(now);
        osc.stop(now + 0.25);
      } else if (type === 'reveal_enemy') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.exponentialRampToValueAtTime(125, now + 0.28);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        osc.start(now);
        osc.stop(now + 0.35);
      } else if (type === 'assassin') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(120, now);
        osc.frequency.exponentialRampToValueAtTime(36, now + 0.65);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
        osc.start(now);
        osc.stop(now + 0.74);
      } else if (type === 'clue') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(640, now);
        osc.frequency.setValueAtTime(840, now + 0.08);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.start(now);
        osc.stop(now + 0.25);
      }
    } catch {
      // ignore audio errors
    }
  }

  function showFloatingToast(icon, text, tone = 'info', duration = 1800) {
    if (!cfg.toastLayerEl) return;
    const item = document.createElement('div');
    item.className = `cn3d-toast tone-${tone}`;
    item.innerHTML = `<span class="cn3d-toast-icon">${escapeText(icon)}</span><span>${escapeText(text)}</span>`;
    cfg.toastLayerEl.appendChild(item);
    setTimeout(() => {
      item.classList.add('is-leaving');
      setTimeout(() => {
        if (item.parentNode) item.parentNode.removeChild(item);
      }, 280);
    }, duration);
  }

  function ensureSharedResources(THREE) {
    if (resourcesReady && cachedTHREE === THREE && shared) return shared;
    cachedTHREE = THREE;

    const loader = THREE.TextureLoader ? new THREE.TextureLoader() : null;
    agentMaterials = {};

    const loadAgentMat = (url, fallbackColor) => {
      if (loader && typeof loader.load === 'function') {
        try {
          const tex = loader.load(url);
          if (tex) {
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.anisotropy = 4;
          }
          return new THREE.MeshStandardMaterial({
            map: tex,
            roughness: 0.4,
            metalness: 0.08,
          });
        } catch {
          // fallback solid material
        }
      }
      return new THREE.MeshStandardMaterial({
        color: fallbackColor,
        roughness: 0.45,
        metalness: 0.1,
      });
    };

    for (const [colorKey, urls] of Object.entries(AGENT_IMAGES)) {
      urls.forEach((url, idx) => {
        agentMaterials[`${colorKey}_${idx}`] = loadAgentMat(url, TEAM_COLORS[colorKey] || '#94a3b8');
      });
    }

    shared = {
      cardEdgeMat: new THREE.MeshStandardMaterial({
        color: '#d9cbb3',
        roughness: 0.58,
        metalness: 0.06,
      }),
      hoverFrameMat: new THREE.MeshBasicMaterial({
        color: '#fbbf24',
        transparent: true,
        opacity: 0.92,
      }),
      selectFrameMat: new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.95,
      }),
      chipGeo: new THREE.CylinderGeometry(0.032, 0.036, 0.02, 16),
      chipRedMat: new THREE.MeshStandardMaterial({
        color: '#ef4444',
        emissive: '#991b1b',
        emissiveIntensity: 0.55,
        roughness: 0.25,
        metalness: 0.35,
      }),
      chipBlueMat: new THREE.MeshStandardMaterial({
        color: '#3b82f6',
        emissive: '#1e3a8a',
        emissiveIntensity: 0.55,
        roughness: 0.25,
        metalness: 0.35,
      }),
      stackRedMat: new THREE.MeshStandardMaterial({
        color: '#b91c1c',
        roughness: 0.42,
        metalness: 0.14,
      }),
      stackBlueMat: new THREE.MeshStandardMaterial({
        color: '#1d4ed8',
        roughness: 0.42,
        metalness: 0.14,
      }),
      standWoodMat: new THREE.MeshStandardMaterial({
        color: '#5c3c24',
        roughness: 0.55,
        metalness: 0.2,
      }),
      brassMat: new THREE.MeshStandardMaterial({
        color: '#d4a656',
        roughness: 0.32,
        metalness: 0.65,
      }),
      shockRingGeo: new THREE.RingGeometry(0.06, 0.12, 28),
      smokeGeo: new THREE.SphereGeometry(0.09, 10, 8),
    };
    resourcesReady = true;
    return shared;
  }

  function getAgentMaterial(colorKey, cardIndex = 0) {
    const urls = AGENT_IMAGES[colorKey] || AGENT_IMAGES.NEUTRAL;
    const variant = Math.abs(Number(cardIndex) || 0) % urls.length;
    return agentMaterials[`${colorKey}_${variant}`] || agentMaterials.NEUTRAL_0;
  }

  function computeGridLayout(boardSize) {
    const size = Math.max(5, Math.min(7, Number(boardSize) || 5));
    const gapX = size === 7 ? 0.042 : size === 6 ? 0.052 : 0.064;
    const gapZ = size === 7 ? 0.04 : size === 6 ? 0.048 : 0.058;
    const cardW = (USABLE_GRID_W - gapX * (size - 1)) / size;
    const cardD = (USABLE_GRID_D - gapZ * (size - 1)) / size;
    return { size, gapX, gapZ, cardW, cardD };
  }

  function getCardDisplayTexts(card, state, opts) {
    const langMode = (state.config && state.config.languageMode) || 'bilingual';
    const assistMode = (state.config && state.config.meaningAssist) || 'show';
    const isSpymasterView = state.myRole === 'SPYMASTER' && !opts.spymasterOperativeView;
    const isGameOver = state.phase === 'GAME_OVER';
    const allowMeaning =
      card.revealed ||
      isGameOver ||
      isSpymasterView ||
      (assistMode !== 'off' && opts.localShowMeaning !== false);

    if (langMode === 'vi') {
      return {
        primary: card.vi || card.en || '',
        secondary: card.revealed || isGameOver || isSpymasterView ? card.en || '' : '',
        badge: card.pos || '',
      };
    }
    if (langMode === 'mixed' && card.displayLang === 'vi' && !card.revealed && !isGameOver) {
      return {
        primary: card.vi || card.en || '',
        secondary: isSpymasterView ? card.en || '' : '',
        badge: card.pos || '',
      };
    }
    return {
      primary: card.en || card.vi || '',
      secondary: allowMeaning ? card.vi || '' : '',
      badge: card.ipa || card.pos || '',
    };
  }

  function wrapLines(ctx, text, maxWidth, maxLines = 2) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const lines = [];
    let current = words[0];
    for (let i = 1; i < words.length; i += 1) {
      const next = `${current} ${words[i]}`;
      if (ctx.measureText(next).width <= maxWidth) {
        current = next;
      } else {
        lines.push(current);
        if (lines.length >= maxLines - 1) {
          current = words.slice(i).join(' ');
          break;
        }
        current = words[i];
      }
    }
    lines.push(current);
    return lines.slice(0, maxLines);
  }

  function drawCardCanvas(canvas, card, state, opts, spyColor) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Base ivory card background
    let bg = '#f5ede0';
    let border = '#b8a88d';
    let headerFill = '#e2d4ba';
    let primaryColor = '#18181b';
    let secondaryColor = '#475569';

    if (spyColor && !card.revealed) {
      if (spyColor === 'RED') {
        bg = '#fee2e2';
        border = '#ef4444';
        headerFill = '#ef4444';
        primaryColor = '#7f1d1d';
        secondaryColor = '#991b1b';
      } else if (spyColor === 'BLUE') {
        bg = '#dbeafe';
        border = '#3b82f6';
        headerFill = '#2563eb';
        primaryColor = '#1e3a8a';
        secondaryColor = '#1d4ed8';
      } else if (spyColor === 'NEUTRAL') {
        bg = '#ede6d6';
        border = '#a89a80';
        headerFill = '#b5a68c';
        primaryColor = '#44403c';
        secondaryColor = '#57534e';
      } else if (spyColor === 'ASSASSIN') {
        bg = '#1c1917';
        border = '#dc2626';
        headerFill = '#dc2626';
        primaryColor = '#fef2f2';
        secondaryColor = '#fca5a5';
      }
    }

    // Card surface
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Border frame
    ctx.strokeStyle = border;
    ctx.lineWidth = spyColor ? 18 : 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);

    // Top accent bar
    ctx.fillStyle = headerFill;
    ctx.fillRect(10, 10, w - 20, spyColor ? 34 : 26);

    // Card coordinate/index label
    const boardSize = Number(state.config && state.config.boardSize) || 5;
    const row = Math.floor(card.index / boardSize) + 1;
    const col = String.fromCharCode(65 + (card.index % boardSize));
    ctx.fillStyle = spyColor && spyColor !== 'NEUTRAL' ? '#ffffff' : '#3f3f46';
    ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${col}${row}`, 22, spyColor ? 27 : 23);

    if (spyColor === 'ASSASSIN' && !card.revealed) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#fef2f2';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText('SÁT THỦ', w - 22, 27);
    }

    const texts = getCardDisplayTexts(card, state, opts);
    const maxTextW = w - 40;

    // Primary word (uppercased for classic Codenames punch)
    const primaryStr = String(texts.primary || '').toUpperCase();
    const fontSize = primaryStr.length > 13 ? 46 : primaryStr.length > 9 ? 54 : 62;
    ctx.fillStyle = primaryColor;
    ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const pLines = wrapLines(ctx, primaryStr, maxTextW, 2);
    const hasSecondary = Boolean(texts.secondary);
    const centerY = hasSecondary ? h * 0.48 : h * 0.56;
    const lineStep = fontSize * 1.08;
    pLines.forEach((line, i) => {
      const y = centerY + (i - (pLines.length - 1) / 2) * lineStep;
      ctx.fillText(line, w / 2, y, maxTextW);
    });

    // Divider line + Vietnamese meaning
    if (hasSecondary) {
      ctx.strokeStyle = spyColor === 'ASSASSIN' ? 'rgba(255,255,255,0.22)' : 'rgba(24,24,27,0.16)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(w * 0.16, h * 0.67);
      ctx.lineTo(w * 0.84, h * 0.67);
      ctx.stroke();

      ctx.fillStyle = secondaryColor;
      ctx.font = '600 35px system-ui, -apple-system, sans-serif';
      const sLines = wrapLines(ctx, texts.secondary, maxTextW, 1);
      ctx.fillText(sLines[0] || '', w / 2, h * 0.81, maxTextW);
    }
  }

  function drawFooterStripTexture(THREE, word) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.fillRect(0, 0, 512, 96);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 44px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(word || '').toUpperCase(), 256, 48, 484);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function drawKeycardTexture(THREE, board, boardSize, startingTeam) {
    const canvas = document.createElement('canvas');
    canvas.width = 384;
    canvas.height = 384;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#111827';
      ctx.fillRect(0, 0, 384, 384);

      const borderCol = startingTeam === 'RED' ? '#ef4444' : '#3b82f6';
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 22;
      ctx.strokeRect(11, 11, 362, 362);

      const pad = 38;
      const gap = 8;
      const cellSize = (384 - pad * 2 - gap * (boardSize - 1)) / boardSize;
      for (const card of board) {
        const r = Math.floor(card.index / boardSize);
        const c = card.index % boardSize;
        const x = pad + c * (cellSize + gap);
        const y = pad + r * (cellSize + gap);
        const col =
          card.color === 'RED'
            ? '#ef4444'
            : card.color === 'BLUE'
              ? '#3b82f6'
              : card.color === 'ASSASSIN'
                ? '#09090b'
                : '#c8b896';
        ctx.fillStyle = col;
        ctx.fillRect(x, y, cellSize, cellSize);
        if (card.color === 'ASSASSIN') {
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(x + 8, y + 8);
          ctx.lineTo(x + cellSize - 8, y + cellSize - 8);
          ctx.moveTo(x + cellSize - 8, y + 8);
          ctx.lineTo(x + 8, y + cellSize - 8);
          ctx.stroke();
        }
        if (card.revealed) {
          ctx.fillStyle = 'rgba(255,255,255,0.45)';
          ctx.fillRect(x, y, cellSize, cellSize);
        }
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function ensureGroups() {
    if (!scene || !scene.ready) return false;
    const THREE = scene.getTHREE();
    ensureSharedResources(THREE);
    const root = scene.getGamePropsGroup();
    if (!root) return false;

    if (!propsRoot || propsRoot.parent !== root) {
      propsRoot = new THREE.Group();
      propsRoot.name = 'codenames3d-root';
      root.add(propsRoot);

      boardGroup = new THREE.Group();
      boardGroup.name = 'cn3d-board';
      propsRoot.add(boardGroup);

      keycardGroup = new THREE.Group();
      keycardGroup.name = 'cn3d-keycard';
      propsRoot.add(keycardGroup);

      stacksGroup = new THREE.Group();
      stacksGroup.name = 'cn3d-stacks';
      propsRoot.add(stacksGroup);

      lampsGroup = new THREE.Group();
      lampsGroup.name = 'cn3d-lamps';
      propsRoot.add(lampsGroup);

      fxGroup = new THREE.Group();
      fxGroup.name = 'cn3d-fx';
      propsRoot.add(fxGroup);

      lastBoardSize = 0;
      lastKeycardSig = '';
      cardEntries.clear();
      cardHitMeshes = [];
    }
    return true;
  }

  function disposeGroupChildren(group) {
    if (!group) return;
    while (group.children.length > 0) {
      const child = group.children.pop();
      child.traverse((obj) => {
        if (obj.geometry && typeof obj.geometry.dispose === 'function' && !isSharedGeo(obj.geometry)) {
          obj.geometry.dispose();
        }
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            if (m && m.map && typeof m.map.dispose === 'function' && !isCachedCardTexture(m.map) && !isAgentMat(m)) {
              m.map.dispose();
            }
            if (m && typeof m.dispose === 'function' && !isSharedMat(m) && !isAgentMat(m)) {
              m.dispose();
            }
          });
        }
      });
    }
  }

  function isSharedGeo(g) {
    if (!shared) return false;
    return g === shared.chipGeo || g === shared.shockRingGeo || g === shared.smokeGeo;
  }

  function isSharedMat(m) {
    if (!shared) return false;
    return (
      m === shared.cardEdgeMat ||
      m === shared.hoverFrameMat ||
      m === shared.selectFrameMat ||
      m === shared.chipRedMat ||
      m === shared.chipBlueMat ||
      m === shared.stackRedMat ||
      m === shared.stackBlueMat ||
      m === shared.standWoodMat ||
      m === shared.brassMat
    );
  }

  function isAgentMat(m) {
    return Object.values(agentMaterials).includes(m);
  }

  function isCachedCardTexture(tex) {
    for (const entry of cardTextureCache.values()) {
      if (entry.texture === tex) return true;
    }
    return false;
  }

  function clearCardCache() {
    for (const entry of cardTextureCache.values()) {
      if (entry.texture && typeof entry.texture.dispose === 'function') {
        entry.texture.dispose();
      }
    }
    cardTextureCache.clear();
  }

  function rebuildBoardStructure(THREE, boardSize) {
    disposeGroupChildren(boardGroup);
    cardEntries.clear();
    cardHitMeshes = [];

    const layout = computeGridLayout(boardSize);
    const { size, gapX, gapZ, cardW, cardD } = layout;
    const totalW = size * cardW + (size - 1) * gapX;
    const totalD = size * cardD + (size - 1) * gapZ;
    const tableTopY = scene.tableTopY || 0.78;
    const baseY = tableTopY + 0.032;

    const cardGeo = new THREE.BoxGeometry(cardW, 0.014, cardD);
    const frameGeo = new THREE.BoxGeometry(cardW + 0.022, 0.008, cardD + 0.022);

    for (let idx = 0; idx < size * size; idx += 1) {
      const r = Math.floor(idx / size);
      const c = idx % size;
      const x = -totalW / 2 + c * (cardW + gapX) + cardW / 2;
      const z = -totalD / 2 + r * (cardD + gapZ) + cardD / 2;

      const cardGroup = new THREE.Group();
      cardGroup.position.set(x, baseY, z);
      cardGroup.userData.cardIndex = idx;

      const faceMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.45,
        metalness: 0.04,
      });
      const mats = [
        shared.cardEdgeMat,
        shared.cardEdgeMat,
        faceMat,
        shared.cardEdgeMat,
        shared.cardEdgeMat,
        shared.cardEdgeMat,
      ];
      const cardMesh = new THREE.Mesh(cardGeo, mats);
      cardMesh.castShadow = true;
      cardMesh.receiveShadow = true;
      cardMesh.userData.cardIndex = idx;
      cardGroup.add(cardMesh);
      cardHitMeshes.push(cardMesh);

      const hoverFrame = new THREE.Mesh(frameGeo, shared.hoverFrameMat);
      hoverFrame.position.y = -0.004;
      hoverFrame.visible = false;
      cardGroup.add(hoverFrame);

      const chipGroup = new THREE.Group();
      chipGroup.name = `cn3d-chips-${idx}`;
      chipGroup.position.set(cardW * 0.28, 0.016, -cardD * 0.3);
      cardGroup.add(chipGroup);

      boardGroup.add(cardGroup);
      cardEntries.set(idx, {
        group: cardGroup,
        baseY,
        cardMesh,
        faceMat,
        hoverFrame,
        chipGroup,
        coverGroup: null,
        cardW,
        cardD,
        x,
        z,
      });
    }

    lastBoardSize = size;
  }

  function syncCards(state, opts) {
    if (!ensureGroups()) return;
    const THREE = scene.getTHREE();
    const board = Array.isArray(state.board) ? state.board : [];
    const boardSize = Number(state.config && state.config.boardSize) || Math.round(Math.sqrt(board.length)) || 5;

    if (lastBoardSize !== boardSize || cardEntries.size !== board.length) {
      rebuildBoardStructure(THREE, boardSize);
    }

    const isSpymasterView = state.myRole === 'SPYMASTER' && !opts.spymasterOperativeView;
    const playersById = new Map((state.players || []).map((p) => [p.id, p]));

    for (const card of board) {
      const entry = cardEntries.get(card.index);
      if (!entry) continue;

      const spyColor = isSpymasterView && card.color ? card.color : null;
      const texts = getCardDisplayTexts(card, state, opts);
      const isSelected = opts.inspectedCardIndex === card.index;
      const sig = [
        card.en || '',
        card.vi || '',
        texts.primary,
        texts.secondary,
        card.revealed ? 1 : 0,
        spyColor || '',
        isSelected ? 1 : 0,
      ].join('|');

      let cache = cardTextureCache.get(card.index);
      if (!cache || cache.sig !== sig) {
        const canvas = (cache && cache.canvas) || document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 352;
        drawCardCanvas(canvas, card, state, opts, spyColor);
        if (cache && cache.texture) {
          cache.texture.needsUpdate = true;
          cache.sig = sig;
        } else {
          const texture = new THREE.CanvasTexture(canvas);
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = 4;
          cache = { sig, texture, canvas };
          cardTextureCache.set(card.index, cache);
        }
        entry.faceMat.map = cache.texture;
        entry.faceMat.needsUpdate = true;
      }

      // Revealed Neo-Noir agent cover tile
      if (card.revealed && card.color) {
        if (!entry.coverGroup) {
          const coverGroup = new THREE.Group();
          coverGroup.position.y = 0.014;
          const coverGeo = new THREE.BoxGeometry(entry.cardW * 0.96, 0.012, entry.cardD * 0.94);
          const agentMat = getAgentMaterial(card.color, card.index);
          const coverMats = [
            shared.cardEdgeMat,
            shared.cardEdgeMat,
            agentMat,
            shared.cardEdgeMat,
            shared.cardEdgeMat,
            shared.cardEdgeMat,
          ];
          const coverMesh = new THREE.Mesh(coverGeo, coverMats);
          coverMesh.castShadow = true;
          coverMesh.receiveShadow = true;
          coverMesh.userData.cardIndex = card.index;
          coverGroup.add(coverMesh);
          cardHitMeshes.push(coverMesh);

          // Small footer word strip on top of agent cover
          const stripTex = drawFooterStripTexture(THREE, card.en || card.vi || '');
          const stripMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(entry.cardW * 0.92, entry.cardD * 0.24),
            new THREE.MeshBasicMaterial({ map: stripTex, transparent: true }),
          );
          stripMesh.rotation.x = -Math.PI / 2;
          stripMesh.position.set(0, 0.007, entry.cardD * 0.34);
          stripMesh.userData.cardIndex = card.index;
          coverGroup.add(stripMesh);

          entry.group.add(coverGroup);
          entry.coverGroup = coverGroup;
        }
      } else if (entry.coverGroup) {
        entry.group.remove(entry.coverGroup);
        cardHitMeshes = cardHitMeshes.filter((m) => m.parent !== entry.coverGroup && m !== entry.coverGroup);
        entry.coverGroup = null;
      }

      // Draft mark chips (3D glowing cylinders for each teammate marking this card)
      while (entry.chipGroup.children.length > 0) {
        entry.chipGroup.remove(entry.chipGroup.children.pop());
      }
      if (!card.revealed && Array.isArray(card.markedBy) && card.markedBy.length > 0) {
        const shownMarks = card.markedBy.slice(0, 4);
        shownMarks.forEach((pid, i) => {
          const pl = playersById.get(pid);
          const team = (pl && pl.team) || state.currentTeam || 'RED';
          const chip = new THREE.Mesh(
            shared.chipGeo,
            team === 'BLUE' ? shared.chipBlueMat : shared.chipRedMat,
          );
          chip.position.set(-i * 0.068, 0, 0);
          chip.castShadow = true;
          entry.chipGroup.add(chip);
        });
      }

      // Selection highlight frame
      const isHovered = hoveredCardIndex === card.index;
      entry.hoverFrame.visible = isSelected || isHovered;
      entry.hoverFrame.material = isSelected ? shared.selectFrameMat : shared.hoverFrameMat;
    }
  }

  function rebuildKeycardStand(state, opts) {
    disposeGroupChildren(keycardGroup);
    const isSpymasterView = state.myRole === 'SPYMASTER' && !opts.spymasterOperativeView && state.phase !== 'GAME_OVER';
    if (!isSpymasterView) {
      lastKeycardSig = '';
      return;
    }
    const board = Array.isArray(state.board) ? state.board : [];
    const boardSize = Number(state.config && state.config.boardSize) || 5;
    const sig = `${boardSize}|${state.startingTeam || 'RED'}|` + board.map((c) => `${c.color || ''}${c.revealed ? 1 : 0}`).join('');
    if (sig === lastKeycardSig && keycardGroup.children.length > 0) return;
    lastKeycardSig = sig;

    const THREE = scene.getTHREE();
    const tableTopY = scene.tableTopY || 0.78;
    const stand = new THREE.Group();
    stand.position.set(1.66, tableTopY + 0.02, 1.06);
    stand.rotation.y = -0.35;

    // Brass/wood base slot
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.14), shared.standWoodMat);
    base.position.y = 0.02;
    base.castShadow = true;
    stand.add(base);

    // Keycard panel angled toward viewer
    const kcTex = drawKeycardTexture(THREE, board, boardSize, state.startingTeam || 'RED');
    const kcFaceMat = new THREE.MeshStandardMaterial({
      map: kcTex,
      roughness: 0.35,
      metalness: 0.08,
    });
    const kcPanel = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.018), [
      shared.brassMat,
      shared.brassMat,
      shared.brassMat,
      shared.brassMat,
      kcFaceMat,
      shared.standWoodMat,
    ]);
    kcPanel.position.set(0, 0.22, -0.02);
    kcPanel.rotation.x = -0.32;
    kcPanel.castShadow = true;
    stand.add(kcPanel);

    keycardGroup.add(stand);
  }

  function rebuildAgentStacksAndLamps(state) {
    disposeGroupChildren(stacksGroup);
    disposeGroupChildren(lampsGroup);
    const THREE = scene.getTHREE();
    const tableTopY = scene.tableTopY || 0.78;

    const buildStack = (xPos, count, mat) => {
      const clamped = Math.max(0, Math.min(18, Number(count) || 0));
      if (clamped <= 0) return;
      const height = clamped * 0.022;
      const stackMesh = new THREE.Mesh(new THREE.BoxGeometry(0.26, height, 0.34), mat);
      stackMesh.position.set(xPos, tableTopY + 0.022 + height / 2, STACK_Z);
      stackMesh.castShadow = true;
      stackMesh.receiveShadow = true;
      stacksGroup.add(stackMesh);
    };

    const redRem = state.remaining && typeof state.remaining.RED === 'number' ? state.remaining.RED : state.redRemaining;
    const blueRem = state.remaining && typeof state.remaining.BLUE === 'number' ? state.remaining.BLUE : state.blueRemaining;
    buildStack(STACK_RED_X, redRem, shared.stackRedMat);
    buildStack(STACK_BLUE_X, blueRem, shared.stackBlueMat);

    // Spymaster tactical desk lamps at near/far table edge
    const selfPlayer = (state.players || []).find((p) => p.isSelf);
    const nearTeam = (selfPlayer && selfPlayer.team) || 'RED';
    const farTeam = nearTeam === 'RED' ? 'BLUE' : 'RED';
    const buildLamp = (zPos, team) => {
      const isTurn = state.phase === 'CN_CLUE' && state.currentTeam === team;
      const lampColor = team === 'RED' ? '#ef4444' : '#3b82f6';
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.03, 16), shared.brassMat);
      base.position.set(-0.55, tableTopY + 0.036, zPos);
      lampsGroup.add(base);

      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(0.048, 14, 10),
        new THREE.MeshStandardMaterial({
          color: lampColor,
          emissive: lampColor,
          emissiveIntensity: isTurn ? 1.5 : 0.25,
          roughness: 0.2,
        }),
      );
      orb.position.set(-0.55, tableTopY + 0.095, zPos);
      orb.userData.team = team;
      lampsGroup.add(orb);
    };

    buildLamp(1.16, nearTeam);
    buildLamp(-1.16, farTeam);
  }

  function syncPlayerOverlays(state) {
    if (!scene || !scene.ready) return;
    const players = Array.isArray(state.players) ? state.players : [];
    for (const p of players) {
      const isTurnTeam = state.phase !== 'GAME_OVER' && p.team && p.team === state.currentTeam;
      const teamColor = p.team === 'RED' ? '#ef4444' : '#3b82f6';
      if (typeof scene.setTurnHighlight === 'function') {
        scene.setTurnHighlight(p.id, Boolean(isTurnTeam), teamColor, isTurnTeam ? 3.5 : 1);
      }
      if (typeof scene.updateSeatOverlay === 'function') {
        scene.updateSeatOverlay(p.id, (entry) => {
          if (!entry || !entry.pillEl) return;
          entry.pillEl.classList.toggle('cn3d-team-red', p.team === 'RED');
          entry.pillEl.classList.toggle('cn3d-team-blue', p.team === 'BLUE');
          entry.pillEl.classList.toggle('cn3d-is-spymaster', p.role === 'SPYMASTER');
          entry.pillEl.classList.toggle('cn3d-turn-active', Boolean(isTurnTeam));
          let badge = entry.pillEl.querySelector('.cn3d-role-tag');
          if (!badge) {
            badge = document.createElement('span');
            badge.className = 'cn3d-role-tag';
            entry.pillEl.appendChild(badge);
          }
          const teamIcon = p.team === 'RED' ? '🔴' : p.team === 'BLUE' ? '🔵' : '';
          badge.textContent = p.role === 'SPYMASTER' ? `${teamIcon} ĐT` : teamIcon;
        });
      }
    }
  }

  function spawnFlyingTile(cardIndex, colorKey) {
    if (!scene || !fxGroup) return;
    const entry = cardEntries.get(cardIndex);
    if (!entry) return;
    const THREE = scene.getTHREE();
    const startX = colorKey === 'RED' ? STACK_RED_X : colorKey === 'BLUE' ? STACK_BLUE_X : 0;
    const startZ = colorKey === 'RED' || colorKey === 'BLUE' ? STACK_Z : -1.2;
    const startY = (scene.tableTopY || 0.78) + 0.25;

    const tileMat = getAgentMaterial(colorKey, cardIndex);
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(entry.cardW * 0.96, 0.016, entry.cardD * 0.94),
      [shared.cardEdgeMat, shared.cardEdgeMat, tileMat, shared.cardEdgeMat, shared.cardEdgeMat, shared.cardEdgeMat],
    );
    mesh.position.set(startX, startY, startZ);
    mesh.castShadow = true;
    fxGroup.add(mesh);

    activeFxAnims.push({
      type: 'flyTile',
      mesh,
      t: 0,
      dur: 0.55,
      from: { x: startX, y: startY, z: startZ },
      to: { x: entry.x, y: entry.baseY + 0.018, z: entry.z },
      colorKey,
    });
  }

  function spawnShockwave(x, y, z, colorHex) {
    if (!scene || !fxGroup) return;
    const THREE = scene.getTHREE();
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(shared.shockRingGeo, mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, y + 0.025, z);
    fxGroup.add(ring);

    activeFxAnims.push({
      type: 'shockRing',
      mesh: ring,
      mat,
      t: 0,
      dur: 0.65,
    });
  }

  function spawnAssassinSmoke(x, y, z) {
    if (!scene || !fxGroup) return;
    const THREE = scene.getTHREE();
    for (let i = 0; i < 8; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? '#1c1917' : '#991b1b',
        transparent: true,
        opacity: 0.78,
      });
      const puff = new THREE.Mesh(shared.smokeGeo, mat);
      puff.position.set(x, y + 0.05, z);
      fxGroup.add(puff);
      const angle = (i / 8) * Math.PI * 2;
      activeFxAnims.push({
        type: 'smoke',
        mesh: puff,
        mat,
        t: 0,
        dur: 1.15,
        vx: Math.cos(angle) * 0.45,
        vy: 0.6 + (i % 3) * 0.25,
        vz: Math.sin(angle) * 0.45,
      });
    }
  }

  function clearFxAnims() {
    for (const a of activeFxAnims) {
      if (a.mesh && fxGroup) fxGroup.remove(a.mesh);
      if (a.mat && typeof a.mat.dispose === 'function') a.mat.dispose();
    }
    activeFxAnims = [];
  }

  function playFxEvent(ev, opts = {}) {
    if (!ev || !ev.type) return;
    const fxEnabled = opts.enabled !== false;
    const audioEnabled = opts.audioEnabled !== false;

    if (ev.type === 'CN_CARD_REVEAL') {
      const entry = cardEntries.get(ev.cardIndex);
      if (fxEnabled) {
        spawnFlyingTile(ev.cardIndex, ev.color || 'NEUTRAL');
        if (entry) {
          const ringColor = ev.color === 'ASSASSIN' ? '#dc2626' : TEAM_COLORS[ev.color] || '#fbbf24';
          spawnShockwave(entry.x, entry.baseY, entry.z, ringColor);
        }
      }
      if (ev.color === 'ASSASSIN') {
        playSfx('assassin', audioEnabled);
        if (fxEnabled && entry) spawnAssassinSmoke(entry.x, entry.baseY, entry.z);
        if (scene && typeof scene.triggerRoomFlash === 'function') {
          scene.triggerRoomFlash('#dc2626', 1400);
        }
        if (scene && typeof scene.triggerCameraShake === 'function') {
          scene.triggerCameraShake(0.14, 750);
        }
        showFloatingToast('💀', `SÁT THỦ! ${ev.en || ''}`, 'danger', 2400);
      } else if (ev.color === ev.team) {
        playSfx('reveal_ok', audioEnabled);
        showFloatingToast('✅', `Chính xác: ${ev.en || ''}`, 'success', 1400);
      } else if (ev.color === 'NEUTRAL') {
        playSfx('reveal_neutral', audioEnabled);
        showFloatingToast('⚪', `Dân thường: ${ev.en || ''}`, 'warn', 1500);
      } else {
        playSfx('reveal_enemy', audioEnabled);
        showFloatingToast('💥', `Nhầm thẻ đối thủ: ${ev.en || ''}`, 'danger', 1700);
      }
    } else if (ev.type === 'CN_CLUE_GIVEN') {
      playSfx('clue', audioEnabled);
      if (ev.team === 'RED') lampPulseRed = 1;
      else lampPulseBlue = 1;
      const cnt = ev.count === 'INFINITY' ? '∞' : ev.count;
      showFloatingToast('🧭', `${ev.team === 'RED' ? 'Đỏ' : 'Xanh'}: "${ev.word}" — ${cnt}`, ev.team === 'RED' ? 'danger' : 'info', 2100);
    } else if (ev.type === 'SEAT_REACTION') {
      const emoteMap = { NICE: 'clap', THINK: 'think', SCARED: 'shock' };
      if (scene && typeof scene.triggerReaction === 'function') {
        scene.triggerReaction(ev.fromId, emoteMap[ev.reaction] || 'clap', 2200);
      }
    } else if (ev.type === 'CN_GAME_OVER') {
      playSfx('reveal_ok', audioEnabled);
      const winLabel = ev.winnerTeam === 'RED' ? 'Đội Đỏ' : 'Đội Xanh';
      showFloatingToast('🏆', `${winLabel} chiến thắng!`, 'success', 2600);
    }
  }

  function updateLoop(dt) {
    if (!active) return;

    // Gentle hover / selection lift on cards
    for (const [idx, entry] of cardEntries.entries()) {
      const isSelected = lastOpts.inspectedCardIndex === idx;
      const isHovered = hoveredCardIndex === idx;
      const targetY = entry.baseY + (isSelected ? 0.032 : isHovered ? 0.018 : 0);
      entry.group.position.y += (targetY - entry.group.position.y) * Math.min(1, dt * 12);
    }

    // Pulse desk lamp glow briefly after clue
    if (lampsGroup && (lampPulseRed > 0.01 || lampPulseBlue > 0.01)) {
      lampPulseRed = Math.max(0, lampPulseRed - dt * 1.4);
      lampPulseBlue = Math.max(0, lampPulseBlue - dt * 1.4);
      for (const child of lampsGroup.children) {
        if (child.userData && child.userData.team && child.material) {
          const boost = child.userData.team === 'RED' ? lampPulseRed : lampPulseBlue;
          child.material.emissiveIntensity = 1.2 + boost * 2.4;
        }
      }
    }

    // Step active FX animations
    for (let i = activeFxAnims.length - 1; i >= 0; i -= 1) {
      const a = activeFxAnims[i];
      a.t += dt;
      const p = Math.min(1, a.t / a.dur);

      if (a.type === 'flyTile') {
        const ease = 1 - Math.pow(1 - p, 3);
        const arc = Math.sin(p * Math.PI) * 0.45;
        a.mesh.position.x = a.from.x + (a.to.x - a.from.x) * ease;
        a.mesh.position.y = a.from.y + (a.to.y - a.from.y) * ease + arc;
        a.mesh.position.z = a.from.z + (a.to.z - a.from.z) * ease;
        a.mesh.rotation.y = (1 - ease) * 0.7;
        if (p >= 1) {
          if (fxGroup) fxGroup.remove(a.mesh);
          activeFxAnims.splice(i, 1);
        }
      } else if (a.type === 'shockRing') {
        const s = 1 + p * 3.8;
        a.mesh.scale.set(s, s, 1);
        a.mat.opacity = 0.9 * (1 - p);
        if (p >= 1) {
          if (fxGroup) fxGroup.remove(a.mesh);
          a.mat.dispose();
          activeFxAnims.splice(i, 1);
        }
      } else if (a.type === 'smoke') {
        a.mesh.position.x += a.vx * dt;
        a.mesh.position.y += a.vy * dt;
        a.mesh.position.z += a.vz * dt;
        const s = 1 + p * 2.1;
        a.mesh.scale.set(s, s, s);
        a.mat.opacity = 0.78 * (1 - p);
        if (p >= 1) {
          if (fxGroup) fxGroup.remove(a.mesh);
          a.mat.dispose();
          activeFxAnims.splice(i, 1);
        }
      }
    }
  }

  function handleCanvasClick(raycaster) {
    if (!active || !raycaster || cardHitMeshes.length === 0) return false;
    const hits = raycaster.intersectObjects(cardHitMeshes, false);
    if (hits.length > 0) {
      const idx = hits[0].object && hits[0].object.userData && hits[0].object.userData.cardIndex;
      if (typeof idx === 'number') {
        if (typeof cfg.onCardSelect === 'function') cfg.onCardSelect(idx);
        return true;
      }
    }
    return false;
  }

  function handleCanvasHover(raycaster) {
    if (!active || !raycaster || cardHitMeshes.length === 0) return;
    const hits = raycaster.intersectObjects(cardHitMeshes, false);
    const nextIdx =
      hits.length > 0 && hits[0].object && hits[0].object.userData
        ? hits[0].object.userData.cardIndex
        : null;
    if (nextIdx !== hoveredCardIndex) {
      hoveredCardIndex = typeof nextIdx === 'number' ? nextIdx : null;
      for (const [idx, entry] of cardEntries.entries()) {
        const isSelected = lastOpts.inspectedCardIndex === idx;
        entry.hoverFrame.visible = isSelected || idx === hoveredCardIndex;
        entry.hoverFrame.material = isSelected ? shared.selectFrameMat : shared.hoverFrameMat;
      }
      if (cfg.canvasWrap) {
        cfg.canvasWrap.style.cursor = hoveredCardIndex !== null ? 'pointer' : '';
      }
    }
  }

  function handleFocusChange(player) {
    if (!cfg.focusBarEl || !cfg.focusNameEl) return;
    if (player && active) {
      cfg.focusNameEl.textContent = `Đang nhìn: ${player.name}`;
      cfg.focusBarEl.classList.remove('hidden');
    } else {
      cfg.focusBarEl.classList.add('hidden');
    }
  }

  function init(options = {}) {
    cfg = { ...cfg, ...options };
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
      mode: 'codenames',
      onCanvasClick: handleCanvasClick,
      onCanvasHover: handleCanvasHover,
      onPlayerClick: () => false,
      onPlayerFocusChange: handleFocusChange,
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

    scene.setTableMode('codenames');
    if (typeof scene.setCameraMode === 'function') {
      scene.setCameraMode(options.defaultCameraMode || 'topdown');
    }
    scene.registerUpdateHook('codenames3d', updateLoop);
    scene.setActive(true);
    ensureGroups();
    if (lastState) {
      syncState(lastState, lastOpts);
    }
    return true;
  }

  function deactivate() {
    active = false;
    hoveredCardIndex = null;
    clearFxAnims();
    clearCardCache();
    cardEntries.clear();
    cardHitMeshes = [];
    lastBoardSize = 0;
    lastKeycardSig = '';
    lastFxId = null;
    if (cfg.focusBarEl) cfg.focusBarEl.classList.add('hidden');
    if (cfg.canvasWrap) cfg.canvasWrap.style.cursor = '';
    if (scene) {
      if (typeof scene.unregisterUpdateHook === 'function') {
        scene.unregisterUpdateHook('codenames3d');
      }
      const g = scene.getGamePropsGroup ? scene.getGamePropsGroup() : null;
      if (g) {
        while (g.children.length > 0) g.remove(g.children[0]);
      }
      propsRoot = null;
    }
  }

  function syncState(state, opts = {}) {
    lastState = state;
    lastOpts = { ...lastOpts, ...opts };
    if (!active || !scene || !scene.ready || !state) return;
    if (!ensureGroups()) return;

    scene.setTableMode('codenames');
    scene.syncPlayers(state.players || [], 'codenames');
    syncCards(state, lastOpts);
    rebuildKeycardStand(state, lastOpts);
    rebuildAgentStacksAndLamps(state);
    syncPlayerOverlays(state);
  }

  function enqueueFx(fxEvents, opts = {}) {
    if (!active || !Array.isArray(fxEvents) || fxEvents.length === 0) return;
    const replayAll = Boolean(opts.replayAll);
    if (lastFxId === null && !replayAll) {
      lastFxId = fxEvents[fxEvents.length - 1].id;
      return;
    }
    const startIdx = replayAll
      ? 0
      : Math.max(0, fxEvents.findIndex((e) => e.id === lastFxId) + 1);
    const slice = fxEvents.slice(startIdx);
    for (const ev of slice) {
      if (!ev || !ev.id) continue;
      lastFxId = ev.id;
      playFxEvent(ev, opts);
    }
  }

  function resetFx() {
    clearFxAnims();
    lastFxId = null;
  }

  function cycleCameraMode() {
    if (!scene || !scene.setCameraMode) return 'topdown';
    const cur = scene.getCameraMode ? scene.getCameraMode() : 'topdown';
    const next = cur === 'topdown' ? 'pov' : cur === 'pov' ? 'overview' : 'topdown';
    scene.setCameraMode(next);
    return next;
  }

  window.Codenames3D = {
    init,
    activate,
    deactivate,
    syncState,
    enqueueFx,
    resetFx,
    isActive: () => active,
    getCameraMode: () => (scene && scene.getCameraMode ? scene.getCameraMode() : 'topdown'),
    setCameraMode: (mode) => {
      if (scene && scene.setCameraMode) scene.setCameraMode(mode);
    },
    cycleCameraMode,
    adjustZoom: (delta) => {
      if (scene && scene.adjustZoom) scene.adjustZoom(delta);
    },
    focusPlayer: (playerId) => {
      if (scene && scene.focusPlayer) scene.focusPlayer(playerId);
    },
    clearFocus: () => {
      if (scene && scene.clearFocus) scene.clearFocus();
    },
  };
})();
