(() => {
  'use strict';

  const GAME_EMBLEM_COLORS = {
    coup: '#d97706',
    werewolf: '#4c1d95',
    'secret-hitler': '#b91c1c',
    'love-letter': '#db2777',
    'exploding-kittens': '#ea580c',
    undercover: '#0f766e',
    codenames: '#1d4ed8',
    bang: '#92400e',
    blocade: '#15803d',
    'king-of-tokyo': '#6d28d9',
    deception: '#334155',
    'pigeon-agents': '#0284c7',
    'animal-guess': '#9333ea',
  };

  function makeStarTexture(THREE) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 384;
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 384);
    grad.addColorStop(0, '#3a2a60');
    grad.addColorStop(0.55, '#6b4785');
    grad.addColorStop(1, '#c48394');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 384);

    // Distant soft purple hills
    ctx.fillStyle = 'rgba(54, 34, 82, 0.55)';
    ctx.beginPath();
    ctx.moveTo(0, 310);
    ctx.quadraticCurveTo(120, 235, 255, 290);
    ctx.quadraticCurveTo(390, 340, 512, 260);
    ctx.lineTo(512, 384);
    ctx.lineTo(0, 384);
    ctx.closePath();
    ctx.fill();

    // Glowing moon
    ctx.fillStyle = 'rgba(255, 244, 214, 0.25)';
    ctx.beginPath();
    ctx.arc(385, 110, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff3d1';
    ctx.beginPath();
    ctx.arc(385, 110, 26, 0, Math.PI * 2);
    ctx.fill();

    // Twinkling stars
    for (let i = 0; i < 42; i += 1) {
      const x = ((i * 97 + 31) % 490) + 10;
      const y = ((i * 53 + 17) % 210) + 12;
      const r = i % 5 === 0 ? 2.4 : 1.3;
      ctx.fillStyle = i % 3 === 0 ? '#fff6dc' : 'rgba(255,255,255,0.75)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function makeRugTexture(THREE) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#9a6573';
    ctx.fillRect(0, 0, 512, 512);
    const rings = [
      [250, '#a66f7d'],
      [230, '#e8cfa6'],
      [212, '#8b5768'],
      [168, '#b87d89'],
      [152, '#f2dfb8'],
      [135, '#9d6876'],
    ];
    for (const [r, col] of rings) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(256, 256, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function makeClockTexture(THREE) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff6e5';
    ctx.beginPath();
    ctx.arc(64, 64, 60, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#5a3825';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = '#4a2e1d';
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(64 + Math.cos(a) * 44, 64 + Math.sin(a) * 44, i % 3 === 0 ? 4 : 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#4a2e1d';
    ctx.lineCap = 'round';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(64, 64);
    ctx.lineTo(64, 34);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(64, 64);
    ctx.lineTo(86, 68);
    ctx.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  class CozyRoom3D {
    constructor(opts = {}) {
      this.canvasWrap = opts.canvasWrap;
      this.overlayEl = opts.overlayEl;
      this.onPlayerClick = typeof opts.onPlayerClick === 'function' ? opts.onPlayerClick : null;
      this.onCanvasClick = typeof opts.onCanvasClick === 'function' ? opts.onCanvasClick : null;
      this.onCanvasHover = typeof opts.onCanvasHover === 'function' ? opts.onCanvasHover : null;
      this.onPlayerFocusChange = typeof opts.onPlayerFocusChange === 'function' ? opts.onPlayerFocusChange : () => {};
      this.onCameraModeChange = typeof opts.onCameraModeChange === 'function' ? opts.onCameraModeChange : () => {};
      this.onFallback = typeof opts.onFallback === 'function' ? opts.onFallback : () => {};

      this.THREE = null;
      this.renderer = null;
      this.scene = null;
      this.camera = null;
      this.hemiLight = null;
      this.dirLight = null;
      this.tableLampLight = null;
      this.windowRimLight = null;
      this.pendantLampGroup = null;
      this.tableGroup = null;
      this.feltMat = null;
      this.feltRingMat = null;
      this.tableCenterGroup = null;
      this.lobbyEmblemGroup = null;
      this.gamePropsGroup = null;
      this.tableEmblemMesh = null;
      this.tableEmblemMat = null;
      this.tableMatTop = null;
      this.chairsGroup = null;
      this.charactersGroup = null;

      this.tableMode = 'lobby';
      this.tableShape = 'round'; // 'round' | 'rect'
      this.rectTableSize = { width: 4.15, depth: 2.75 };
      this.godModeEnabled = false;
      this.updateHooks = new Map();
      this.lastUserDragAt = 0;
      this.autoGlance = null; // { playerId, until }
      this.shakeState = null; // { intensity, startedAt, durationMs }
      this.flashState = null; // { colorHex, startedAt, durationMs }

      this.ready = false;
      this.initializing = false;
      this.failed = false;
      this.active = false;
      this.rafId = null;
      this.lastTime = 0;
      this.elapsed = 0;

      this.currentPlayers = [];
      this.currentGameType = 'coup';
      this.lastPlayersSig = '';
      this.seatRadius = 2.05;
      this.tableRadius = 1.78;
      this.tableTopY = 0.78;
      this.chairSeatY = 0.44;

      // playerId -> { player, charObj, seatAngle, worldX, worldZ, pillEl, bubbleEl, bubbleTimer, isSelf }
      this.seatEntries = new Map();
      this.pendingEmotes = new Map(); // playerId -> { emoteId, until }
      this.characterHitMeshes = [];

      // Camera state
      this.cameraMode = 'pov'; // 'pov' | 'topdown' | 'overview' | 'focus' | 'god'
      this.prevCameraMode = 'pov';
      this.focusedPlayerId = null;

      this.povYaw = 0;
      this.povPitch = -0.14;
      this.povFov = 54;

      this.topdownDist = 3.95;
      this.topdownPanX = 0;
      this.topdownPanZ = 0;

      this.orbitTheta = 0.45;
      this.orbitPhi = 0.88;
      this.orbitDist = 6.2;

      this.focusFov = 40;
      this.targetCamPos = null;
      this.targetLookAt = null;
      this.currentLookAt = null;
      this.targetFov = 54;

      // Pointer & touch gestures
      this.isDragging = false;
      this.pointerStartX = 0;
      this.pointerStartY = 0;
      this.lastPointerX = 0;
      this.lastPointerY = 0;
      this.pointerMoved = 0;
      this.activePointers = new Map();
      this.lastPinchDist = null;
      this.raycaster = null;
      this.resizeObserver = null;
    }

    async init() {
      if (this.ready || this.initializing || this.failed) return this.ready;
      this.initializing = true;
      try {
        const THREE = await import('three');
        this.THREE = THREE;
        this._buildScene(THREE);
        this._bindEvents();
        this.ready = true;
        this.initializing = false;
        this.syncPlayers(this.currentPlayers, this.currentGameType);
        this._resize();
        if (this.active) this._startLoop();
        return true;
      } catch (err) {
        console.warn('[CozyRoom3D] WebGL fallback triggered:', err);
        this.failed = true;
        this.initializing = false;
        this.onFallback(err);
        return false;
      }
    }

    _buildScene(THREE) {
      const w = Math.max(1, this.canvasWrap.clientWidth || window.innerWidth);
      const h = Math.max(1, this.canvasWrap.clientHeight || window.innerHeight);

      this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      this.renderer.setSize(w, h);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;

      this.canvasWrap.innerHTML = '';
      this.canvasWrap.appendChild(this.renderer.domElement);

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color('#3b2833');
      this.scene.fog = new THREE.Fog('#3b2833', 10, 22);

      this.camera = new THREE.PerspectiveCamera(54, w / h, 0.1, 40);
      this.targetCamPos = new THREE.Vector3(0, 1.88, 2.35);
      this.targetLookAt = new THREE.Vector3(0, 1.15, -0.4);
      this.currentLookAt = new THREE.Vector3(0, 1.15, -0.4);
      this.camera.position.copy(this.targetCamPos);
      this.camera.lookAt(this.currentLookAt);

      this.raycaster = new THREE.Raycaster();

      // Lighting: warm cozy evening living room
      const hemi = new THREE.HemisphereLight('#ffe9cc', '#6f4e5c', 1.1);
      this.hemiLight = hemi;
      this.scene.add(hemi);

      const dir = new THREE.DirectionalLight('#ffd9a8', 1.25);
      dir.position.set(3.8, 6.2, 4.2);
      dir.castShadow = true;
      dir.shadow.mapSize.set(1024, 1024);
      dir.shadow.camera.near = 1;
      dir.shadow.camera.far = 18;
      const d = 5.5;
      dir.shadow.camera.left = -d;
      dir.shadow.camera.right = d;
      dir.shadow.camera.top = d;
      dir.shadow.camera.bottom = -d;
      dir.shadow.bias = -0.0005;
      this.dirLight = dir;
      this.scene.add(dir);

      const tableLampLight = new THREE.PointLight('#ffcf8a', 2.6, 11, 1.4);
      tableLampLight.position.set(0, 3.35, 0);
      this.tableLampLight = tableLampLight;
      this.scene.add(tableLampLight);

      const windowRim = new THREE.PointLight('#9e7bd9', 1.4, 10, 1.5);
      windowRim.position.set(0, 2.3, -5.2);
      this.windowRimLight = windowRim;
      this.scene.add(windowRim);

      this._buildRoomEnvironment(THREE);

      this.tableGroup = new THREE.Group();
      this.scene.add(this.tableGroup);

      this.chairsGroup = new THREE.Group();
      this.scene.add(this.chairsGroup);

      this.charactersGroup = new THREE.Group();
      this.scene.add(this.charactersGroup);

      this.tableCenterGroup = new THREE.Group();
      this.tableCenterGroup.position.set(0, this.tableTopY + 0.025, 0);
      this.scene.add(this.tableCenterGroup);

      this.gamePropsGroup = new THREE.Group();
      this.scene.add(this.gamePropsGroup);

      this._buildTable(THREE, this.tableRadius);
      this._buildTableCenterEmblem(THREE);
      this._applyTableThemeImmediate();
    }

    _buildRoomEnvironment(THREE) {
      // Floor
      const floor = new THREE.Mesh(
        new THREE.CircleGeometry(10.5, 48),
        new THREE.MeshStandardMaterial({ color: '#8f603f', roughness: 0.78, metalness: 0.04 }),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.receiveShadow = true;
      this.scene.add(floor);

      // Woven round rug under table
      const rug = new THREE.Mesh(
        new THREE.CircleGeometry(3.45, 48),
        new THREE.MeshStandardMaterial({ map: makeRugTexture(THREE), roughness: 0.92, metalness: 0.0 }),
      );
      rug.rotation.x = -Math.PI / 2;
      rug.position.y = 0.008;
      rug.receiveShadow = true;
      this.scene.add(rug);

      // Cozy cream-beige cylindrical wall enclosure
      const wall = new THREE.Mesh(
        new THREE.CylinderGeometry(8.2, 8.2, 5.4, 36, 1, true),
        new THREE.MeshStandardMaterial({
          color: '#e7cfa9',
          roughness: 0.92,
          side: THREE.BackSide,
        }),
      );
      wall.position.y = 2.6;
      this.scene.add(wall);

      // Warm wooden baseboard wainscot
      const wainscot = new THREE.Mesh(
        new THREE.CylinderGeometry(8.12, 8.12, 1.35, 36, 1, true),
        new THREE.MeshStandardMaterial({
          color: '#7a4b2c',
          roughness: 0.85,
          side: THREE.BackSide,
        }),
      );
      wainscot.position.y = 0.67;
      this.scene.add(wainscot);

      // Ceiling
      const ceiling = new THREE.Mesh(
        new THREE.CircleGeometry(8.3, 36),
        new THREE.MeshStandardMaterial({ color: '#c9a882', roughness: 0.95 }),
      );
      ceiling.rotation.x = Math.PI / 2;
      ceiling.position.y = 5.25;
      this.scene.add(ceiling);

      // Hanging pendant lamp above table center (hidden in topdown / high camera views)
      this.pendantLampGroup = new THREE.Group();
      this.pendantLampGroup.name = 'pendant-lamp';
      const cord = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.025, 1.6, 8),
        new THREE.MeshStandardMaterial({ color: '#3b2416', roughness: 0.7 }),
      );
      cord.position.set(0, 4.45, 0);
      this.pendantLampGroup.add(cord);

      const shade = new THREE.Mesh(
        new THREE.ConeGeometry(0.75, 0.42, 24, 1, true),
        new THREE.MeshStandardMaterial({ color: '#f3cf8d', emissive: '#e69d40', emissiveIntensity: 0.35, side: THREE.DoubleSide, roughness: 0.6 }),
      );
      shade.position.set(0, 3.62, 0);
      this.pendantLampGroup.add(shade);

      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 14, 12),
        new THREE.MeshBasicMaterial({ color: '#fff3cc' }),
      );
      bulb.position.set(0, 3.45, 0);
      this.pendantLampGroup.add(bulb);
      this.scene.add(this.pendantLampGroup);

      // Back starry window (z = -7.6)
      const winGroup = new THREE.Group();
      winGroup.position.set(0, 2.55, -7.85);
      this.scene.add(winGroup);

      const skyPane = new THREE.Mesh(
        new THREE.PlaneGeometry(3.8, 2.7),
        new THREE.MeshBasicMaterial({ map: makeStarTexture(THREE) }),
      );
      winGroup.add(skyPane);

      const frameMat = new THREE.MeshStandardMaterial({ color: '#6b4024', roughness: 0.75 });
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.16, 0.18), frameMat);
      topBar.position.y = 1.38;
      winGroup.add(topBar);
      const botBar = new THREE.Mesh(new THREE.BoxGeometry(4.15, 0.18, 0.24), frameMat);
      botBar.position.y = -1.38;
      winGroup.add(botBar);
      const leftBar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.9, 0.18), frameMat);
      leftBar.position.x = -1.96;
      winGroup.add(leftBar);
      const rightBar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.9, 0.18), frameMat);
      rightBar.position.x = 1.96;
      winGroup.add(rightBar);
      const midV = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.75, 0.12), frameMat);
      winGroup.add(midV);
      const midH = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.1, 0.12), frameMat);
      midH.position.y = 0.05;
      winGroup.add(midH);

      // Draped purple curtains flanking the window
      const curtainMat = new THREE.MeshStandardMaterial({ color: '#7a4d84', roughness: 0.88 });
      for (const side of [-1, 1]) {
        const curtain = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 3.6, 12), curtainMat);
        curtain.position.set(side * 2.28, -0.18, 0.18);
        curtain.scale.set(1.1, 1, 0.52);
        winGroup.add(curtain);
      }

      // Cozy round wall clock on right side of back wall
      const clock = new THREE.Mesh(
        new THREE.CircleGeometry(0.42, 24),
        new THREE.MeshBasicMaterial({ map: makeClockTexture(THREE) }),
      );
      clock.position.set(3.5, 2.65, -7.1);
      clock.rotation.y = -0.45;
      this.scene.add(clock);

      // Cozy side potted plants
      const potPositions = [
        [-4.5, -5.8],
        [4.8, -5.5],
        [-5.8, 1.8],
        [5.6, 2.2],
      ];
      const potMat = new THREE.MeshStandardMaterial({ color: '#c4724a', roughness: 0.8 });
      const leafMat = new THREE.MeshStandardMaterial({ color: '#5c9145', roughness: 0.78 });
      for (const [px, pz] of potPositions) {
        const pGroup = new THREE.Group();
        pGroup.position.set(px, 0, pz);
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.23, 0.46, 14), potMat);
        pot.position.y = 0.23;
        pot.castShadow = true;
        pGroup.add(pot);
        const bush = new THREE.Mesh(new THREE.SphereGeometry(0.46, 14, 12), leafMat);
        bush.position.y = 0.72;
        bush.scale.set(1, 1.15, 1);
        bush.castShadow = true;
        pGroup.add(bush);
        this.scene.add(pGroup);
      }
    }

    _buildTable(THREE, radius) {
      while (this.tableGroup.children.length > 0) {
        const child = this.tableGroup.children.pop();
        if (child.geometry) child.geometry.dispose();
        if (child.material) child.material.dispose();
      }

      const theme = this._getTableTheme(this.tableMode);
      const woodMat = new THREE.MeshStandardMaterial({ color: '#b57b46', roughness: 0.62, metalness: 0.05 });
      const darkWoodMat = new THREE.MeshStandardMaterial({ color: '#6b4022', roughness: 0.72 });
      const feltMat = new THREE.MeshStandardMaterial({ color: theme.felt, roughness: 0.92 });
      this.feltMat = feltMat;

      // Tabletop wood disc
      const top = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.98, 0.14, 48), woodMat);
      top.position.y = this.tableTopY - 0.07;
      top.castShadow = true;
      top.receiveShadow = true;
      this.tableGroup.add(top);

      // Thick rounded wood rim
      const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.07, 14, 48), darkWoodMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = this.tableTopY - 0.02;
      rim.receiveShadow = true;
      this.tableGroup.add(rim);

      // Soft felt playmat in center (color shifts per tableMode: lobby lavender <-> coup crimson)
      const mat = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.8, radius * 0.8, 0.022, 48), feltMat);
      mat.position.y = this.tableTopY + 0.011;
      mat.receiveShadow = true;
      this.tableGroup.add(mat);

      // Inner decorative ring on felt
      const ringMat = new THREE.MeshBasicMaterial({ color: theme.ring, side: THREE.DoubleSide });
      this.feltRingMat = ringMat;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(radius * 0.44, radius * 0.47, 48),
        ringMat,
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = this.tableTopY + 0.024;
      this.tableGroup.add(ring);

      // Central pedestal leg + base
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, this.tableTopY - 0.12, 20), darkWoodMat);
      ped.position.y = (this.tableTopY - 0.12) / 2;
      ped.castShadow = true;
      this.tableGroup.add(ped);

      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.82, 0.09, 24), darkWoodMat);
      foot.position.y = 0.045;
      foot.castShadow = true;
      foot.receiveShadow = true;
      this.tableGroup.add(foot);
      this.tableShape = 'round';
    }

    _buildRectangularTable(THREE, width = 3.9, depth = 2.65) {
      while (this.tableGroup.children.length > 0) {
        const child = this.tableGroup.children.pop();
        if (child.geometry) child.geometry.dispose();
        if (child.material) child.material.dispose();
      }

      const theme = this._getTableTheme(this.tableMode);
      const woodMat = new THREE.MeshStandardMaterial({ color: '#473021', roughness: 0.62, metalness: 0.08 });
      const darkWoodMat = new THREE.MeshStandardMaterial({ color: '#2b1b12', roughness: 0.72, metalness: 0.1 });
      const trimMat = new THREE.MeshStandardMaterial({ color: '#a88446', roughness: 0.38, metalness: 0.55 });
      const feltMat = new THREE.MeshStandardMaterial({ color: theme.felt, roughness: 0.9 });
      this.feltMat = feltMat;

      // Rectangular walnut tabletop
      const top = new THREE.Mesh(new THREE.BoxGeometry(width, 0.14, depth), woodMat);
      top.position.y = this.tableTopY - 0.07;
      top.castShadow = true;
      top.receiveShadow = true;
      this.tableGroup.add(top);

      // Raised bevel rail around all 4 sides
      const railH = 0.045;
      const railT = 0.09;
      const frontRail = new THREE.Mesh(new THREE.BoxGeometry(width + railT * 2, railH, railT), darkWoodMat);
      frontRail.position.set(0, this.tableTopY + railH / 2 - 0.01, depth / 2 + railT / 2 - 0.02);
      frontRail.castShadow = true;
      frontRail.receiveShadow = true;
      this.tableGroup.add(frontRail);

      const backRail = frontRail.clone();
      backRail.position.z = -(depth / 2 + railT / 2 - 0.02);
      this.tableGroup.add(backRail);

      const leftRail = new THREE.Mesh(new THREE.BoxGeometry(railT, railH, depth), darkWoodMat);
      leftRail.position.set(-(width / 2 + railT / 2 - 0.02), this.tableTopY + railH / 2 - 0.01, 0);
      leftRail.castShadow = true;
      leftRail.receiveShadow = true;
      this.tableGroup.add(leftRail);

      const rightRail = leftRail.clone();
      rightRail.position.x = width / 2 + railT / 2 - 0.02;
      this.tableGroup.add(rightRail);

      // Rectangular tactical felt playmat
      const feltW = Math.max(1.2, width - 0.28);
      const feltD = Math.max(0.9, depth - 0.28);
      const mat = new THREE.Mesh(new THREE.BoxGeometry(feltW, 0.022, feltD), feltMat);
      mat.position.y = this.tableTopY + 0.011;
      mat.receiveShadow = true;
      this.tableGroup.add(mat);

      // Rectangular brass border line on felt
      const ringMat = new THREE.MeshBasicMaterial({ color: theme.ring, side: THREE.DoubleSide });
      this.feltRingMat = ringMat;
      const bThick = 0.022;
      const bY = this.tableTopY + 0.024;
      const bTop = new THREE.Mesh(new THREE.PlaneGeometry(feltW - 0.14, bThick), ringMat);
      bTop.rotation.x = -Math.PI / 2;
      bTop.position.set(0, bY, -(feltD - 0.14) / 2);
      this.tableGroup.add(bTop);

      const bBot = bTop.clone();
      bBot.position.z = (feltD - 0.14) / 2;
      this.tableGroup.add(bBot);

      const bLeft = new THREE.Mesh(new THREE.PlaneGeometry(bThick, feltD - 0.14), ringMat);
      bLeft.rotation.x = -Math.PI / 2;
      bLeft.position.set(-(feltW - 0.14) / 2, bY, 0);
      this.tableGroup.add(bLeft);

      const bRight = bLeft.clone();
      bRight.position.x = (feltW - 0.14) / 2;
      this.tableGroup.add(bRight);

      // Four sturdy corner legs + brass feet
      const legH = this.tableTopY - 0.14;
      const legGeo = new THREE.BoxGeometry(0.14, legH, 0.14);
      const footGeo = new THREE.BoxGeometry(0.17, 0.06, 0.17);
      const lx = width / 2 - 0.28;
      const lz = depth / 2 - 0.26;
      for (const [x, z] of [[-lx, -lz], [lx, -lz], [-lx, lz], [lx, lz]]) {
        const leg = new THREE.Mesh(legGeo, darkWoodMat);
        leg.position.set(x, legH / 2, z);
        leg.castShadow = true;
        leg.receiveShadow = true;
        this.tableGroup.add(leg);

        const cap = new THREE.Mesh(footGeo, trimMat);
        cap.position.set(x, 0.03, z);
        this.tableGroup.add(cap);
      }

      // Crossbar strut for visual weight
      const strut = new THREE.Mesh(new THREE.BoxGeometry(lx * 2, 0.08, 0.1), darkWoodMat);
      strut.position.set(0, 0.22, 0);
      strut.castShadow = true;
      this.tableGroup.add(strut);

      this.tableShape = 'rect';
      this.rectTableSize = { width, depth };
    }

    _rebuildTableForMode() {
      if (!this.THREE || !this.tableGroup) return;
      if (this.tableMode === 'codenames') {
        this._buildRectangularTable(this.THREE, this.rectTableSize.width, this.rectTableSize.depth);
      } else {
        this._buildTable(this.THREE, this.tableRadius);
      }
    }

    _buildTableCenterEmblem(THREE) {
      // Reusable lobby centerpiece (hidden in game modes like Coup so gamePropsGroup owns the center)
      const emblemGroup = new THREE.Group();
      this.lobbyEmblemGroup = emblemGroup;
      this.tableCenterGroup.add(emblemGroup);

      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.5, 0.06, 24),
        new THREE.MeshStandardMaterial({ color: '#fff3da', roughness: 0.7 }),
      );
      disc.position.y = 0.03;
      disc.receiveShadow = true;
      emblemGroup.add(disc);

      this.tableEmblemMat = new THREE.MeshStandardMaterial({
        color: GAME_EMBLEM_COLORS[this.currentGameType] || '#d97706',
        roughness: 0.38,
        metalness: 0.18,
      });
      this.tableEmblemMesh = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.5), this.tableEmblemMat);
      this.tableEmblemMesh.position.y = 0.13;
      this.tableEmblemMesh.castShadow = true;
      emblemGroup.add(this.tableEmblemMesh);

      const starCap = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.11, 0),
        new THREE.MeshStandardMaterial({ color: '#ffd166', roughness: 0.28, metalness: 0.55 }),
      );
      starCap.position.y = 0.34;
      starCap.name = 'center-star';
      emblemGroup.add(starCap);
    }

    _buildChair(THREE) {
      const g = new THREE.Group();
      const woodMat = new THREE.MeshStandardMaterial({ color: '#8f5830', roughness: 0.72 });
      const cushionMat = new THREE.MeshStandardMaterial({ color: '#e6c28b', roughness: 0.9 });

      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.07, 18), woodMat);
      seat.position.y = this.chairSeatY;
      seat.castShadow = true;
      seat.receiveShadow = true;
      g.add(seat);

      const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.34, 0.05, 18), cushionMat);
      cushion.position.y = this.chairSeatY + 0.05;
      cushion.receiveShadow = true;
      g.add(cushion);

      // Four legs
      const legGeo = new THREE.CylinderGeometry(0.036, 0.03, this.chairSeatY, 8);
      for (const [lx, lz] of [[-0.24, -0.22], [0.24, -0.22], [-0.24, 0.22], [0.24, 0.22]]) {
        const leg = new THREE.Mesh(legGeo, woodMat);
        leg.position.set(lx, this.chairSeatY / 2, lz);
        leg.castShadow = true;
        g.add(leg);
      }

      // Rounded backrest (behind player, at local -z since chair faces +z toward table center)
      const backTop = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.16, 0.06), woodMat);
      backTop.position.set(0, this.chairSeatY + 0.56, -0.32);
      backTop.castShadow = true;
      g.add(backTop);

      for (const bx of [-0.24, 0, 0.24]) {
        const slat = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.54, 8), woodMat);
        slat.position.set(bx, this.chairSeatY + 0.27, -0.32);
        slat.castShadow = true;
        g.add(slat);
      }
      return g;
    }

    _getTableTheme(mode) {
      if (mode === 'codenames') {
        return {
          hemi: 0.56,
          dir: 0.78,
          lamp: 4.1,
          felt: '#152236',
          ring: '#d4a656',
          showEmblem: false,
        };
      }
      if (mode === 'coup') {
        return {
          hemi: 0.72,
          dir: 0.92,
          lamp: 3.65,
          felt: '#5c1a29',
          ring: '#e5b95c',
          showEmblem: false,
        };
      }
      if (mode === 'animal-guess') {
        return {
          hemi: 1.05,
          dir: 1.15,
          lamp: 3.1,
          felt: '#a072ab',
          ring: '#f7e1bc',
          showEmblem: false,
        };
      }
      return {
        hemi: 1.1,
        dir: 1.25,
        lamp: 2.6,
        felt: '#a57aa8',
        ring: '#f8e6c8',
        showEmblem: true,
      };
    }

    _applyTableThemeImmediate() {
      const theme = this._getTableTheme(this.tableMode);
      if (this.hemiLight) this.hemiLight.intensity = theme.hemi;
      if (this.dirLight) this.dirLight.intensity = theme.dir;
      if (this.tableLampLight) this.tableLampLight.intensity = theme.lamp;
      if (this.feltMat) this.feltMat.color.set(theme.felt);
      if (this.feltRingMat) this.feltRingMat.color.set(theme.ring);
      if (this.lobbyEmblemGroup) this.lobbyEmblemGroup.visible = theme.showEmblem;
    }

    setTableMode(mode = 'lobby') {
      const next = mode === 'coup' || mode === 'codenames' || mode === 'animal-guess' ? mode : 'lobby';
      const prevShape = this.tableShape;
      this.tableMode = next;
      const desiredShape = next === 'codenames' ? 'rect' : 'round';
      if (this.ready && prevShape !== desiredShape) {
        this._rebuildTableForMode();
        this.lastPlayersSig = '';
      }
      const theme = this._getTableTheme(this.tableMode);
      if (this.lobbyEmblemGroup) this.lobbyEmblemGroup.visible = theme.showEmblem;
      if (!this.active || !this.ready) {
        this._applyTableThemeImmediate();
      }
    }

    attachHost(opts = {}) {
      if (opts.canvasWrap) this.canvasWrap = opts.canvasWrap;
      if (opts.overlayEl) this.overlayEl = opts.overlayEl;
      this.onPlayerClick = typeof opts.onPlayerClick === 'function' ? opts.onPlayerClick : null;
      this.onCanvasClick = typeof opts.onCanvasClick === 'function' ? opts.onCanvasClick : null;
      this.onCanvasHover = typeof opts.onCanvasHover === 'function' ? opts.onCanvasHover : null;
      if (typeof opts.onPlayerFocusChange === 'function') this.onPlayerFocusChange = opts.onPlayerFocusChange;
      if (typeof opts.onCameraModeChange === 'function') this.onCameraModeChange = opts.onCameraModeChange;
      if (typeof opts.onFallback === 'function') this.onFallback = opts.onFallback;

      if (this.renderer && this.renderer.domElement && this.canvasWrap) {
        if (this.renderer.domElement.parentNode !== this.canvasWrap) {
          this.canvasWrap.innerHTML = '';
          this.canvasWrap.appendChild(this.renderer.domElement);
        }
      }

      if (this.overlayEl) {
        this.overlayEl.innerHTML = '';
        for (const entry of this.seatEntries.values()) {
          if (entry.pillWrap) {
            this.overlayEl.appendChild(entry.pillWrap);
          }
        }
      }

      if (this.resizeObserver && this.canvasWrap) {
        this.resizeObserver.disconnect();
        this.resizeObserver.observe(this.canvasWrap);
      }

      if (opts.mode) {
        this.setTableMode(opts.mode);
      }

      if (this.ready) {
        this._resize();
      }
    }

    resetSeatsForLobby() {
      for (const entry of this.seatEntries.values()) {
        if (entry.charObj) {
          entry.charObj.setHoldingCards(0);
          entry.charObj.setTurnHighlight(false);
          entry.charObj.setExpression('neutral');
          const headGroup = entry.charObj.rig && entry.charObj.rig.headGroup;
          if (headGroup && Array.isArray(headGroup.children)) {
            for (let i = headGroup.children.length - 1; i >= 0; i -= 1) {
              const ch = headGroup.children[i];
              if (ch && ch.userData && ch.userData.agForeheadCard) {
                headGroup.remove(ch);
              }
            }
          }
        }
        if (entry.pillEl) {
          entry.pillEl.style.display = '';
          this._renderDefaultLobbyPill(entry);
        }
        if (entry.pillWrap) {
          entry.pillWrap.querySelectorAll('.ag-seat-overlay').forEach((n) => n.remove());
        }
      }
    }

    _renderDefaultLobbyPill(entry) {
      const p = entry.player;
      if (!entry.pillEl || !p) return;
      entry.pillEl.className = `l3d-nameplate${p.isSelf ? ' is-self' : ''}${p.isHost ? ' is-host' : ''}${!p.connected ? ' is-offline' : ''}`;
      const statusDot = `<span class="l3d-dot"></span>`;
      const hostCrown = p.isHost ? '<span class="l3d-crown" title="Chủ phòng">👑</span>' : '';
      const nameText = document.createElement('span');
      nameText.className = 'l3d-name-text';
      nameText.textContent = p.name;
      entry.pillEl.innerHTML = `${statusDot}${hostCrown}`;
      entry.pillEl.appendChild(nameText);
      if (!p.connected) {
        const off = document.createElement('span');
        off.className = 'l3d-off-tag';
        off.textContent = 'Mất mạng';
        entry.pillEl.appendChild(off);
      }
      entry.pillEl.title = `Bấm để phóng to nhìn rõ ${p.name}`;
      if (entry.extraOverlayEl && entry.extraOverlayEl.parentNode) {
        entry.extraOverlayEl.parentNode.removeChild(entry.extraOverlayEl);
        entry.extraOverlayEl = null;
      }
    }

    getTHREE() {
      return this.THREE;
    }

    getGamePropsGroup() {
      return this.gamePropsGroup;
    }

    getTableCenterGroup() {
      return this.tableCenterGroup;
    }

    getSeatTransform(playerId) {
      const entry = this.seatEntries.get(playerId);
      if (!entry) return null;
      const edgeR = this.tableRadius * 0.72;
      return {
        seatAngle: entry.seatAngle,
        worldX: entry.worldX,
        worldZ: entry.worldZ,
        tableEdgeX: Math.sin(entry.seatAngle) * edgeR,
        tableEdgeZ: Math.cos(entry.seatAngle) * edgeR,
        tableTopY: this.tableTopY,
        tableRadius: this.tableRadius,
        charObj: entry.charObj,
        isSelf: entry.isSelf,
        player: entry.player,
      };
    }

    getAllSeatEntries() {
      return Array.from(this.seatEntries.values());
    }

    registerUpdateHook(key, fn) {
      if (!key || typeof fn !== 'function') return;
      this.updateHooks.set(key, fn);
    }

    unregisterUpdateHook(key) {
      if (!key) return;
      this.updateHooks.delete(key);
    }

    setAutoGlanceTarget(playerId, durationMs = 2400) {
      if (!playerId || !this.seatEntries.has(playerId)) {
        this.autoGlance = null;
        return;
      }
      this.autoGlance = { playerId, until: performance.now() + durationMs };
    }

    updateSeatOverlay(playerId, updaterFn) {
      const entry = this.seatEntries.get(playerId);
      if (!entry || typeof updaterFn !== 'function') return;
      updaterFn(entry);
    }

    setTurnHighlight(playerId, active, color, pulseSpeed) {
      const entry = this.seatEntries.get(playerId);
      if (entry && entry.charObj) entry.charObj.setTurnHighlight(active, color, pulseSpeed);
    }

    setExpression(playerId, mood) {
      const entry = this.seatEntries.get(playerId);
      if (entry && entry.charObj) entry.charObj.setExpression(mood);
    }

    triggerReaction(playerId, reactionId, duration) {
      const entry = this.seatEntries.get(playerId);
      if (entry && entry.charObj && typeof entry.charObj.triggerReaction === 'function') {
        entry.charObj.triggerReaction(reactionId, duration);
      }
    }

    getCameraMode() {
      return this.cameraMode;
    }

    setGodMode(enabled) {
      const next = Boolean(enabled);
      if (this.godModeEnabled === next) return;
      this.godModeEnabled = next;
      if (next) {
        this.orbitPhi = 0.72;
        this.orbitDist = 5.4;
        this.setCameraMode('god');
      } else if (this.cameraMode === 'god') {
        this.orbitDist = Math.max(3.6, Math.min(9.2, this.orbitDist));
        this.setCameraMode('pov');
      }
    }

    setActive(active) {
      this.active = Boolean(active);
      if (this.active) {
        if (!this.ready && !this.failed) {
          this.init();
        } else if (this.ready) {
          this._resize();
          this._startLoop();
        }
      } else {
        this._stopLoop();
      }
    }

    triggerCameraShake(intensity = 0.12, durationMs = 700) {
      this.shakeState = {
        intensity: Math.max(0.01, Number(intensity) || 0.12),
        startedAt: performance.now(),
        durationMs: Math.max(120, Number(durationMs) || 700),
      };
    }

    triggerRoomFlash(colorHex = '#dc2626', durationMs = 1200) {
      this.flashState = {
        colorHex: colorHex || '#dc2626',
        startedAt: performance.now(),
        durationMs: Math.max(150, Number(durationMs) || 1200),
      };
    }

    setCameraMode(mode) {
      let next = 'pov';
      if (mode === 'god' && this.godModeEnabled) next = 'god';
      else if (mode === 'topdown') {
        next = 'topdown';
        this.topdownPanX = 0;
        this.topdownPanZ = 0;
      } else if (mode === 'overview' || mode === 'god') next = 'overview';
      this.cameraMode = next;
      this.prevCameraMode = next;
      this.focusedPlayerId = null;
      this.onPlayerFocusChange(null);
      this.onCameraModeChange(next);
    }

    toggleCameraMode() {
      if (this.cameraMode === 'pov') {
        this.setCameraMode(this.godModeEnabled ? 'god' : 'overview');
      } else {
        this.setCameraMode('pov');
      }
    }

    adjustZoom(delta) {
      // delta > 0 => zoom IN, delta < 0 => zoom OUT
      if (this.cameraMode === 'topdown') {
        this.topdownDist = Math.max(2.4, Math.min(5.4, this.topdownDist - delta * 0.5));
      } else if (this.cameraMode === 'overview' || this.cameraMode === 'god') {
        const minD = this.godModeEnabled ? 2.4 : 3.6;
        const maxD = this.godModeEnabled ? 10.5 : 9.2;
        this.orbitDist = Math.max(minD, Math.min(maxD, this.orbitDist - delta * 0.9));
      } else if (this.cameraMode === 'focus') {
        this.focusFov = Math.max(26, Math.min(58, this.focusFov - delta * 6));
      } else {
        this.povFov = Math.max(28, Math.min(68, this.povFov - delta * 6));
      }
    }

    focusPlayer(playerId) {
      if (!playerId || !this.seatEntries.has(playerId)) return;
      if (this.cameraMode !== 'focus') {
        this.prevCameraMode = this.cameraMode;
      }
      this.cameraMode = 'focus';
      this.focusedPlayerId = playerId;
      this.focusFov = 40;
      const entry = this.seatEntries.get(playerId);
      this.onPlayerFocusChange(entry.player);
      this.onCameraModeChange('focus');
    }

    clearFocus() {
      if (this.cameraMode !== 'focus') return;
      this.focusedPlayerId = null;
      this.cameraMode = this.prevCameraMode || 'pov';
      this.onPlayerFocusChange(null);
      this.onCameraModeChange(this.cameraMode);
    }

    triggerEmote(playerId, emoteId) {
      const entry = this.seatEntries.get(playerId);
      const now = performance.now();
      this.pendingEmotes.set(playerId, { emoteId, until: now + 2600 });
      if (!entry) return;
      if (entry.charObj) entry.charObj.triggerEmote(emoteId);
      this._showBubbleForEntry(entry, emoteId);
    }

    _showBubbleForEntry(entry, emoteId) {
      if (!entry || !entry.bubbleEl) return;
      const em = window.Room3DCatalog ? window.Room3DCatalog.getEmote(emoteId) : null;
      if (!em) return;
      entry.bubbleEl.textContent = em.icon;
      entry.bubbleEl.classList.remove('hidden');
      entry.bubbleEl.classList.remove('pop');
      void entry.bubbleEl.offsetWidth;
      entry.bubbleEl.classList.add('pop');
      if (entry.bubbleTimer) clearTimeout(entry.bubbleTimer);
      entry.bubbleTimer = setTimeout(() => {
        if (entry.bubbleEl) entry.bubbleEl.classList.add('hidden');
      }, 2500);
    }

    syncPlayers(players = [], gameType = 'coup') {
      this.currentPlayers = Array.isArray(players) ? players : [];
      this.currentGameType = gameType || 'coup';

      if (this.tableEmblemMat) {
        this.tableEmblemMat.color.set(GAME_EMBLEM_COLORS[this.currentGameType] || '#d97706');
      }

      if (!this.ready || !this.THREE) return;
      const sig = `${this.tableMode}|` + this.currentPlayers
        .map((p) => `${p.id}|${p.name}|${p.avatarId || ''}|${p.isHost ? 1 : 0}|${p.isSelf ? 1 : 0}|${p.connected ? 1 : 0}|${p.team || ''}|${p.role || ''}`)
        .join(';');
      if (sig === this.lastPlayersSig) return;
      this.lastPlayersSig = sig;
      const THREE = this.THREE;

      const isRectMode = this.tableMode === 'codenames';
      const seatPositions = [];

      if (isRectMode) {
        if (this.tableShape !== 'rect') {
          this._buildRectangularTable(THREE, this.rectTableSize.width, this.rectTableSize.depth);
        }
        const halfD = this.rectTableSize.depth / 2;
        const sideZ = halfD + 0.58;
        const selfPlayer = this.currentPlayers.find((p) => p.isSelf) || null;
        const nearTeam = (selfPlayer && selfPlayer.team) || 'RED';
        const farTeam = nearTeam === 'RED' ? 'BLUE' : 'RED';
        const nearPlayers = this.currentPlayers.filter((p) => (p.team || 'RED') === nearTeam);
        const farPlayers = this.currentPlayers.filter((p) => (p.team || 'RED') === farTeam);

        const layoutSide = (list, zPos, rotY, seatAngle) => {
          const spy = list.find((p) => p.role === 'SPYMASTER');
          const ops = list.filter((p) => p !== spy);
          const orderedSide = [];
          if (spy) {
            orderedSide.push({ player: spy, x: 0, z: zPos, rotY, seatAngle });
            const offsets = [-1.15, 1.15, -1.78, 1.78, -0.62, 0.62];
            ops.forEach((op, i) => {
              const xOff = i < offsets.length ? offsets[i] : (i % 2 === 0 ? -1 : 1) * (1.2 + i * 0.25);
              orderedSide.push({ player: op, x: xOff, z: zPos, rotY, seatAngle });
            });
          } else {
            const count = list.length;
            const span = Math.min(2.9, Math.max(1.2, (count - 1) * 1.05));
            list.forEach((pl, i) => {
              const xOff = count <= 1 ? 0 : -span / 2 + (i / (count - 1)) * span;
              orderedSide.push({ player: pl, x: xOff, z: zPos, rotY, seatAngle });
            });
          }
          return orderedSide;
        };

        seatPositions.push(...layoutSide(nearPlayers, sideZ, Math.PI, 0));
        seatPositions.push(...layoutSide(farPlayers, -sideZ, 0, Math.PI));

        // Rebuild chairs matching the two opposite sides
        while (this.chairsGroup.children.length > 0) {
          const c = this.chairsGroup.children.pop();
          c.traverse((obj) => {
            if (obj.geometry) obj.geometry.dispose();
            if (obj.material) obj.material.dispose();
          });
        }
        for (const sp of seatPositions) {
          const chair = this._buildChair(THREE);
          chair.position.set(sp.x, 0, sp.z);
          chair.rotation.y = sp.rotY;
          this.chairsGroup.add(chair);
        }
      } else {
        const seatCount = Math.max(4, Math.min(12, this.currentPlayers.length));
        const newTableRadius = seatCount <= 6 ? 1.72 : Math.min(2.38, 1.72 + (seatCount - 6) * 0.11);
        const newSeatRadius = newTableRadius + 0.56;

        if (this.tableShape !== 'round' || Math.abs(newTableRadius - this.tableRadius) > 0.02) {
          this.tableRadius = newTableRadius;
          this.seatRadius = newSeatRadius;
          this._buildTable(THREE, this.tableRadius);
        } else {
          this.seatRadius = newSeatRadius;
        }

        // Rebuild chairs to match flexible seatCount
        while (this.chairsGroup.children.length > 0) {
          const c = this.chairsGroup.children.pop();
          c.traverse((obj) => {
            if (obj.geometry) obj.geometry.dispose();
            if (obj.material) obj.material.dispose();
          });
        }
        for (let i = 0; i < seatCount; i += 1) {
          const angle = (i / seatCount) * Math.PI * 2; // 0 is +Z (self)
          const chair = this._buildChair(THREE);
          chair.position.set(Math.sin(angle) * this.seatRadius, 0, Math.cos(angle) * this.seatRadius);
          chair.rotation.y = angle + Math.PI;
          this.chairsGroup.add(chair);
        }

        // Arrange players so isSelf is always at seat index 0 (+Z side)
        const selfIdx = this.currentPlayers.findIndex((p) => p.isSelf);
        const ordered = [];
        if (selfIdx !== -1) {
          ordered.push(this.currentPlayers[selfIdx]);
          for (let i = 1; i < this.currentPlayers.length; i += 1) {
            ordered.push(this.currentPlayers[(selfIdx + i) % this.currentPlayers.length]);
          }
        } else {
          ordered.push(...this.currentPlayers);
        }

        ordered.forEach((p, idx) => {
          let angle = 0;
          if (idx === 0) {
            angle = 0;
          } else if (ordered.length === 2) {
            angle = Math.PI;
          } else {
            const otherCount = ordered.length - 1;
            const arcSpan = Math.min(Math.PI * 1.66, Math.max(Math.PI * 0.9, (otherCount / seatCount) * Math.PI * 2));
            angle = Math.PI - arcSpan / 2 + (otherCount === 1 ? 0 : (idx - 1) / (otherCount - 1)) * arcSpan;
          }
          seatPositions.push({
            player: p,
            x: Math.sin(angle) * this.seatRadius,
            z: Math.cos(angle) * this.seatRadius,
            rotY: angle + Math.PI,
            seatAngle: angle,
          });
        });
      }

      // Clean up old characters & overlay elements
      for (const entry of this.seatEntries.values()) {
        if (entry.bubbleTimer) clearTimeout(entry.bubbleTimer);
        if (entry.charObj) entry.charObj.dispose();
        if (entry.pillWrap && entry.pillWrap.parentNode) entry.pillWrap.parentNode.removeChild(entry.pillWrap);
      }
      this.seatEntries.clear();
      while (this.charactersGroup.children.length > 0) {
        this.charactersGroup.children.pop();
      }
      this.characterHitMeshes = [];

      seatPositions.forEach((sp) => {
        const p = sp.player;
        const angle = sp.seatAngle;
        const charObj = window.Room3DCharacters.createAnimalCharacter(THREE, p.avatarId || 'bear');
        const wx = sp.x;
        const wz = sp.z;
        charObj.group.position.set(wx, this.chairSeatY + 0.05, wz);
        charObj.group.rotation.y = sp.rotY; // face table center
        charObj.group.userData.playerId = p.id;

        charObj.group.traverse((m) => {
          if (m.isMesh && m.material.depthWrite !== false) {
            m.userData.playerId = p.id;
            this.characterHitMeshes.push(m);
          }
        });
        this.charactersGroup.add(charObj.group);

        // Build overhead nameplate pill + emote bubble
        const pillWrap = document.createElement('div');
        pillWrap.className = 'l3d-seat-anchor';
        pillWrap.dataset.playerId = p.id;

        const bubbleEl = document.createElement('div');
        bubbleEl.className = 'l3d-emote-bubble hidden';
        pillWrap.appendChild(bubbleEl);

        const pillEl = document.createElement('button');
        pillEl.type = 'button';
        pillEl.className = `l3d-nameplate${p.isSelf ? ' is-self' : ''}${p.isHost ? ' is-host' : ''}${!p.connected ? ' is-offline' : ''}`;
        const statusDot = `<span class="l3d-dot"></span>`;
        const hostCrown = p.isHost ? '<span class="l3d-crown" title="Chủ phòng">👑</span>' : '';
        const nameText = document.createElement('span');
        nameText.className = 'l3d-name-text';
        nameText.textContent = p.name;
        pillEl.innerHTML = `${statusDot}${hostCrown}`;
        pillEl.appendChild(nameText);
        if (!p.connected) {
          const off = document.createElement('span');
          off.className = 'l3d-off-tag';
          off.textContent = 'Mất mạng';
          pillEl.appendChild(off);
        }
        pillEl.title = `Bấm để phóng to nhìn rõ ${p.name}`;
        pillEl.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (this.onPlayerClick && this.onPlayerClick(p.id)) {
            return;
          }
          this.focusPlayer(p.id);
        });
        pillWrap.appendChild(pillEl);

        if (this.overlayEl) {
          this.overlayEl.appendChild(pillWrap);
        }

        const entry = {
          player: p,
          charObj,
          seatAngle: angle,
          worldX: wx,
          worldZ: wz,
          pillWrap,
          pillEl,
          bubbleEl,
          bubbleTimer: null,
          isSelf: Boolean(p.isSelf),
        };
        this.seatEntries.set(p.id, entry);

        // Restore active emote bubble if state refreshed mid-emote
        const pending = this.pendingEmotes.get(p.id);
        if (pending && pending.until > performance.now()) {
          this._showBubbleForEntry(entry, pending.emoteId);
        }
      });

      // Keep focus valid if focused player left
      if (this.focusedPlayerId && !this.seatEntries.has(this.focusedPlayerId)) {
        this.clearFocus();
      }
    }

    _updateCameraTarget() {
      const THREE = this.THREE;
      if (!THREE) return;

      if (this.cameraMode === 'focus' && this.focusedPlayerId) {
        const entry = this.seatEntries.get(this.focusedPlayerId);
        if (entry) {
          const headWorldY = this.chairSeatY + 0.05 + 0.72;
          const dirX = -Math.sin(entry.seatAngle);
          const dirZ = -Math.cos(entry.seatAngle);
          this.targetCamPos.set(
            entry.worldX + dirX * 1.48,
            headWorldY + 0.16,
            entry.worldZ + dirZ * 1.48,
          );
          this.targetLookAt.set(entry.worldX, headWorldY + 0.02, entry.worldZ);
          this.targetFov = this.focusFov;
          return;
        }
      }

      if (this.cameraMode === 'topdown') {
        const aspect = this.camera ? Math.max(0.5, this.camera.aspect || 1.6) : 1.6;
        const aspectBoost = aspect < 1.35 ? (1.35 - aspect) * 2.1 : 0;
        const effectiveDist = this.topdownDist + aspectBoost;
        this.targetCamPos.set(
          this.topdownPanX,
          this.tableTopY + effectiveDist,
          0.55 + this.topdownPanZ,
        );
        this.targetLookAt.set(this.topdownPanX, this.tableTopY, -0.22 + this.topdownPanZ);
        this.targetFov = 46;
        return;
      }

      if (this.cameraMode === 'overview' || this.cameraMode === 'god') {
        const sinP = Math.sin(this.orbitPhi);
        const yBoost = this.cameraMode === 'god' ? 0.8 : 0.55;
        this.targetCamPos.set(
          Math.sin(this.orbitTheta) * sinP * this.orbitDist,
          Math.cos(this.orbitPhi) * this.orbitDist + yBoost,
          Math.cos(this.orbitTheta) * sinP * this.orbitDist,
        );
        this.targetLookAt.set(0, this.cameraMode === 'god' ? 0.85 : 0.95, 0);
        this.targetFov = this.cameraMode === 'god' ? 50 : 48;
        return;
      }

      // Default 'pov': seated at self chair (+Z) looking across the cozy table
      const camZ = this.seatRadius + 0.32;
      const camY = 1.66;
      this.targetCamPos.set(0, camY, camZ);
      const lookDist = 3.2;
      this.targetLookAt.set(
        Math.sin(this.povYaw) * Math.cos(this.povPitch) * lookDist,
        camY + Math.sin(this.povPitch) * lookDist,
        camZ - Math.cos(this.povYaw) * Math.cos(this.povPitch) * lookDist,
      );
      this.targetFov = this.povFov;
    }

    _updateNameplates() {
      if (!this.overlayEl || !this.camera || !this.THREE) return;
      const THREE = this.THREE;
      const rect = this.canvasWrap.getBoundingClientRect();
      const width = rect.width || window.innerWidth;
      const height = rect.height || window.innerHeight;
      const proj = new THREE.Vector3();

      for (const entry of this.seatEntries.values()) {
        // In POV mode, hide self character mesh & self overhead nameplate so camera isn't blocked
        const hideSelf = entry.isSelf && this.cameraMode === 'pov';
        entry.charObj.group.visible = !hideSelf;

        if (hideSelf) {
          entry.pillWrap.style.opacity = '0';
          entry.pillWrap.style.pointerEvents = 'none';
          continue;
        }

        const isAG = this.tableMode === 'animal-guess';
        if (isAG) {
          proj.set(entry.worldX * 0.78, this.tableTopY + 0.16, entry.worldZ * 0.78);
        } else {
          const anchorY = this.chairSeatY + 0.05 + entry.charObj.headTopY + 0.22;
          proj.set(entry.worldX, anchorY, entry.worldZ);
        }
        proj.project(this.camera);

        if (proj.z > 1 || proj.z < -1) {
          entry.pillWrap.style.opacity = '0';
          entry.pillWrap.style.pointerEvents = 'none';
          continue;
        }

        const sx = (proj.x * 0.5 + 0.5) * width;
        const sy = (-proj.y * 0.5 + 0.5) * height;
        const onScreen = sx > -80 && sx < width + 80 && sy > -40 && sy < height + 40;
        entry.pillWrap.style.opacity = onScreen ? '1' : '0';
        entry.pillWrap.style.pointerEvents = onScreen ? 'auto' : 'none';
        entry.pillWrap.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
    }

    _startLoop() {
      if (this.rafId !== null) return;
      this.lastTime = performance.now();
      const tick = (now) => {
        if (!this.active || !this.ready) {
          this.rafId = null;
          return;
        }
        const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
        this.lastTime = now;
        this.elapsed += dt;

        // Animate table centerpiece emblem gently (only when visible in lobby)
        if (this.lobbyEmblemGroup && this.lobbyEmblemGroup.visible) {
          if (this.tableEmblemMesh) {
            this.tableEmblemMesh.rotation.y += dt * 0.55;
          }
          const star = this.lobbyEmblemGroup.getObjectByName('center-star');
          if (star) {
            star.rotation.y -= dt * 1.1;
            star.position.y = 0.34 + Math.sin(this.elapsed * 2.5) * 0.03;
          }
        }

        // Smooth table theme transition (lighting + felt color)
        const theme = this._getTableTheme(this.tableMode);
        const tk = 1 - Math.exp(-dt * 4.5);
        if (this.hemiLight) this.hemiLight.intensity += (theme.hemi - this.hemiLight.intensity) * tk;
        if (this.dirLight) this.dirLight.intensity += (theme.dir - this.dirLight.intensity) * tk;
        if (this.tableLampLight) {
          let targetLamp = theme.lamp;
          if (this.flashState && this.THREE) {
            const elapsedFlash = now - this.flashState.startedAt;
            if (elapsedFlash < this.flashState.durationMs) {
              const p = elapsedFlash / this.flashState.durationMs;
              const strobe = Math.abs(Math.sin(elapsedFlash * 0.028));
              const flashCol = new this.THREE.Color(this.flashState.colorHex);
              if (this.tableLampLight.color) this.tableLampLight.color.lerp(flashCol, strobe * (1 - p));
              targetLamp = theme.lamp + strobe * 4.5 * (1 - p);
            } else {
              this.flashState = null;
              if (this.tableLampLight.color) this.tableLampLight.color.set('#ffe4b8');
            }
          } else if (this.tableLampLight.color) {
            this.tableLampLight.color.lerp(new this.THREE.Color('#ffe4b8'), tk);
          }
          this.tableLampLight.intensity += (targetLamp - this.tableLampLight.intensity) * tk;
        }
        if (this.feltMat && this.THREE) this.feltMat.color.lerp(new this.THREE.Color(theme.felt), tk);
        if (this.feltRingMat && this.THREE) this.feltRingMat.color.lerp(new this.THREE.Color(theme.ring), tk);

        // Gentle POV auto-glance toward active challenger/actor (yields to manual drag for 3.5s)
        if (
          this.autoGlance &&
          this.cameraMode === 'pov' &&
          performance.now() - this.lastUserDragAt > 3500
        ) {
          if (performance.now() < this.autoGlance.until) {
            const glanceEntry = this.seatEntries.get(this.autoGlance.playerId);
            if (glanceEntry && !glanceEntry.isSelf) {
              const targetYaw = Math.max(-0.92, Math.min(0.92, -Math.sin(glanceEntry.seatAngle) * 0.85));
              this.povYaw += (targetYaw - this.povYaw) * (1 - Math.exp(-dt * 3.8));
            }
          } else {
            this.autoGlance = null;
          }
        }

        // Update all plush character rigs
        for (const entry of this.seatEntries.values()) {
          entry.charObj.update(dt, this.elapsed);
        }

        // Invoke active game adapter update hooks (e.g. Coup3D flying coins & cards)
        for (const hookFn of this.updateHooks.values()) {
          hookFn(dt, this.elapsed);
        }

        // Smooth camera damping
        this._updateCameraTarget();
        const k = 1 - Math.exp(-dt * 7.5);
        this.camera.position.lerp(this.targetCamPos, k);
        this.currentLookAt.lerp(this.targetLookAt, k);
        if (this.shakeState) {
          const elapsedShake = now - this.shakeState.startedAt;
          if (elapsedShake < this.shakeState.durationMs) {
            const decay = 1 - elapsedShake / this.shakeState.durationMs;
            const amp = this.shakeState.intensity * decay;
            this.camera.position.x += (Math.random() - 0.5) * 2 * amp;
            this.camera.position.y += (Math.random() - 0.5) * 1.4 * amp;
            this.camera.position.z += (Math.random() - 0.5) * 2 * amp;
          } else {
            this.shakeState = null;
          }
        }
        this.camera.lookAt(this.currentLookAt);
        if (Math.abs(this.camera.fov - this.targetFov) > 0.05) {
          this.camera.fov += (this.targetFov - this.camera.fov) * k;
          this.camera.updateProjectionMatrix();
        }

        // Hide hanging ceiling pendant lamp when viewing from topdown or high angle so it never blocks the board
        if (this.pendantLampGroup) {
          this.pendantLampGroup.visible = this.cameraMode !== 'topdown' && this.camera.position.y < 2.95;
        }

        this.renderer.render(this.scene, this.camera);
        this._updateNameplates();
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    _stopLoop() {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    _resize() {
      if (!this.renderer || !this.camera || !this.canvasWrap) return;
      const w = Math.max(1, this.canvasWrap.clientWidth || window.innerWidth);
      const h = Math.max(1, this.canvasWrap.clientHeight || window.innerHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    }

    _bindEvents() {
      const dom = this.renderer.domElement;
      dom.style.touchAction = 'none';

      dom.addEventListener('pointerdown', (e) => {
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.activePointers.size === 1) {
          this.isDragging = true;
          this.pointerStartX = e.clientX;
          this.pointerStartY = e.clientY;
          this.lastPointerX = e.clientX;
          this.lastPointerY = e.clientY;
          this.pointerMoved = 0;
        } else if (this.activePointers.size === 2) {
          this.isDragging = false;
          const pts = Array.from(this.activePointers.values());
          this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        }
        try {
          dom.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      });

      dom.addEventListener('pointermove', (e) => {
        if (!this.activePointers.has(e.pointerId)) {
          if (this.onCanvasHover && this.raycaster && this.camera && this.THREE) {
            const rect = this.renderer.domElement.getBoundingClientRect();
            const ndc = new this.THREE.Vector2(
              ((e.clientX - rect.left) / rect.width) * 2 - 1,
              -((e.clientY - rect.top) / rect.height) * 2 + 1,
            );
            this.raycaster.setFromCamera(ndc, this.camera);
            this.onCanvasHover(this.raycaster, e);
          }
          return;
        }
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (this.activePointers.size === 2) {
          const pts = Array.from(this.activePointers.values());
          const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (this.lastPinchDist !== null) {
            const delta = (dist - this.lastPinchDist) * 0.015;
            this.adjustZoom(delta);
          }
          this.lastPinchDist = dist;
          return;
        }

        if (!this.isDragging) return;
        const dx = e.clientX - this.lastPointerX;
        const dy = e.clientY - this.lastPointerY;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.pointerMoved += Math.hypot(dx, dy);

        if (this.cameraMode === 'topdown') {
          const panScale = 0.0022 * this.topdownDist;
          this.topdownPanX = Math.max(-1.1, Math.min(1.1, this.topdownPanX - dx * panScale));
          this.topdownPanZ = Math.max(-0.85, Math.min(0.85, this.topdownPanZ - dy * panScale));
          this.lastUserDragAt = performance.now();
        } else if (this.cameraMode === 'overview' || this.cameraMode === 'god') {
          this.orbitTheta -= dx * 0.0065;
          const minPhi = this.cameraMode === 'god' ? 0.2 : 0.32;
          const maxPhi = this.cameraMode === 'god' ? 1.38 : 1.28;
          this.orbitPhi = Math.max(minPhi, Math.min(maxPhi, this.orbitPhi - dy * 0.0055));
          this.lastUserDragAt = performance.now();
        } else if (this.cameraMode === 'pov') {
          this.povYaw = Math.max(-1.25, Math.min(1.25, this.povYaw - dx * 0.005));
          this.povPitch = Math.max(-0.42, Math.min(0.38, this.povPitch - dy * 0.004));
          this.lastUserDragAt = performance.now();
        }
      });

      const endPointer = (e) => {
        const wasSingleClick = this.isDragging && this.activePointers.size === 1 && this.pointerMoved < 6;
        this.activePointers.delete(e.pointerId);
        if (this.activePointers.size < 2) this.lastPinchDist = null;
        if (this.activePointers.size === 0) this.isDragging = false;

        if (wasSingleClick) {
          this._handleCanvasClick(e.clientX, e.clientY);
        }
      };

      dom.addEventListener('pointerup', endPointer);
      dom.addEventListener('pointercancel', endPointer);

      dom.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          const dir = e.deltaY < 0 ? 0.65 : -0.65;
          this.adjustZoom(dir);
        },
        { passive: false },
      );

      this.resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this._resize()) : null;
      if (this.resizeObserver) {
        this.resizeObserver.observe(this.canvasWrap);
      }
      window.addEventListener('resize', () => this._resize());
    }

    _handleCanvasClick(clientX, clientY) {
      if (!this.raycaster || !this.camera) return;
      const rect = this.renderer.domElement.getBoundingClientRect();
      const ndc = new this.THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
      this.raycaster.setFromCamera(ndc, this.camera);
      if (this.onCanvasClick && this.onCanvasClick(this.raycaster, { clientX, clientY })) {
        return;
      }
      const visibleMeshes = this.characterHitMeshes.filter((m) => m.parent && m.visible);
      const hits = this.raycaster.intersectObjects(visibleMeshes, false);
      if (hits.length > 0) {
        const pid = hits[0].object.userData.playerId;
        if (pid) {
          if (this.onPlayerClick && this.onPlayerClick(pid)) {
            return;
          }
          this.focusPlayer(pid);
          return;
        }
      }
      if (this.cameraMode === 'focus') {
        this.clearFocus();
      }
    }
  }

  window.CozyRoom3D = CozyRoom3D;
})();
