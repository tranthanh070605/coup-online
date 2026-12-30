(() => {
  'use strict';

  const Shared = window.ScribbleWolfShared;
  const SW_MAP_DESK = Shared.SW_MAP_DESK;
  const SW_LIMITS = Shared.SW_LIMITS;

  let THREE = null;
  let mountedContainer = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let rafId = null;
  let worldGroup = null;
  let dynamicGroup = null;
  let fogMesh = null;
  let fogCanvas = null;
  let fogCtx = null;
  let fogTex = null;

  let callbacks = {
    getState: () => null,
    getInput: () => ({ mx: 0, mz: 0, jump: false, interact: false }),
    sendInput: () => {},
    resolveImageUrl: () => '',
    isMosaiced: () => false,
    createMosaicCanvas: null,
    onFrameTick: () => {},
  };

  const localPos = { x: 0, y: 0, z: 0, vy: 0, face: 1, jumpCooldownUntil: 0, moving: false };
  let localGhost = false;
  let localAvatarRef = 'p:1';
  let localMesh = null;
  let localLandBounceUntil = 0;
  let prevGrounded = true;
  let inputSeq = 0;
  const inputHistory = [];
  let lastSendAt = 0;
  let lastInputSig = '';
  let lastFrameAt = 0;
  let shakeIntensity = 0;

  const remoteMap = new Map();
  const texCache = new Map();
  const loadingTex = new Set();
  const bodyMeshes = new Map();
  const decalMeshes = new Map();
  const activeVfx = [];
  const taskMarkerMeshes = [];
  let bombMarker = null;
  let bombTimerSprite = null;
  let bombTimerCanvas = null;
  let bombTimerCtx = null;
  let bombTimerTex = null;
  let lastBombSecShown = -1;
  let placeholderTex = null;

  function makePlaceholderTex() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(32, 24, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b1b1f';
    ctx.fillRect(24, 38, 16, 18);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function getSpriteTexture(ref) {
    if (!THREE) return null;
    const keyRef = ref || 'p:1';
    const mos = callbacks.isMosaiced ? Boolean(callbacks.isMosaiced(keyRef)) : false;
    const key = `${keyRef}|${mos ? 1 : 0}`;
    if (texCache.has(key)) return texCache.get(key);

    const url = callbacks.resolveImageUrl ? callbacks.resolveImageUrl(keyRef) : '';
    if (!url) return placeholderTex;

    if (!loadingTex.has(key)) {
      loadingTex.add(key);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        loadingTex.delete(key);
        if (!THREE) return;
        let tex;
        if (mos && callbacks.createMosaicCanvas) {
          const mc = callbacks.createMosaicCanvas(img, 10);
          tex = mc ? new THREE.CanvasTexture(mc) : new THREE.Texture(img);
        } else {
          tex = new THREE.Texture(img);
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        texCache.set(key, tex);
      };
      img.onerror = () => loadingTex.delete(key);
      img.src = url;
    }
    return placeholderTex;
  }

  function createBillboardEntity(ref) {
    const group = new THREE.Group();
    const shadowGeo = new THREE.CircleGeometry(0.45, 20);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI * 0.5;
    shadow.position.y = 0.03;
    group.add(shadow);

    const spriteGeo = new THREE.PlaneGeometry(1.25, 1.65);
    spriteGeo.translate(0, 0.825, 0);
    const spriteMat = new THREE.MeshBasicMaterial({
      map: getSpriteTexture(ref),
      transparent: true,
      alphaTest: 0.1,
      side: THREE.DoubleSide,
    });
    const sprite = new THREE.Mesh(spriteGeo, spriteMat);
    sprite.castShadow = true;
    group.add(sprite);

    return { group, sprite, shadow, spriteMat, shadowMat };
  }

  function disposeGroup(grp) {
    if (!grp) return;
    grp.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  }

  function makeCanvasTex(w, h, drawFn, repeatX = 1, repeatY = 1) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    drawFn(ctx, w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    if (repeatX !== 1 || repeatY !== 1) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeatX, repeatY);
    }
    return t;
  }

  function addDeskProp(b) {
    const g = new THREE.Group();
    g.position.set(b.x, 0, b.z);

    if (b.kind === 'comb') {
      const mat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45 });
      const spine = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h * 0.45, b.d * 0.42), mat);
      spine.position.set(0, b.h * 0.77, -b.d * 0.25);
      spine.castShadow = true;
      spine.receiveShadow = true;
      g.add(spine);
      // Teeth via InstancedMesh
      const teethCount = 18;
      const toothGeo = new THREE.BoxGeometry(0.18, b.h * 0.65, b.d * 0.78);
      const teeth = new THREE.InstancedMesh(toothGeo, mat, teethCount);
      teeth.castShadow = true;
      const dummy = new THREE.Object3D();
      for (let i = 0; i < teethCount; i += 1) {
        const tx = -b.w * 0.46 + (i / (teethCount - 1)) * (b.w * 0.92);
        dummy.position.set(tx, b.h * 0.32, 0.05);
        dummy.updateMatrix();
        teeth.setMatrixAt(i, dummy.matrix);
      }
      teeth.instanceMatrix.needsUpdate = true;
      g.add(teeth);
    } else if (b.kind === 'matchbox') {
      const labelTex = makeCanvasTex(256, 128, (ctx, w, h) => {
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#991b1b';
        ctx.lineWidth = 10;
        ctx.strokeRect(8, 8, w - 16, h - 16);
        ctx.fillStyle = '#b91c1c';
        ctx.font = 'bold 34px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('DIÊM THỐNG NHẤT', w / 2, h / 2 + 10);
      });
      const sideMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
      const topMat = new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.7 });
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(b.w, b.h, b.d),
        [sideMat, sideMat, topMat, sideMat, sideMat, sideMat],
      );
      box.position.y = b.h * 0.5;
      box.castShadow = true;
      box.receiveShadow = true;
      g.add(box);
    } else if (b.kind === 'notebooks') {
      const colors = [0x1e40af, 0x059669, 0xe11d48];
      const sh = b.h / 3;
      colors.forEach((col, i) => {
        const nb = new THREE.Mesh(
          new THREE.BoxGeometry(b.w - i * 0.25, sh, b.d - i * 0.2),
          new THREE.MeshStandardMaterial({ color: col, roughness: 0.7 }),
        );
        nb.position.set(i * 0.08, sh * 0.5 + i * sh, 0);
        nb.rotation.y = (i - 1) * 0.04;
        nb.castShadow = true;
        nb.receiveShadow = true;
        g.add(nb);
      });
    } else if (b.kind === 'vinyl') {
      const sleeve = new THREE.Mesh(
        new THREE.BoxGeometry(b.w * 0.65, b.h, b.d),
        new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.8 }),
      );
      sleeve.position.set(-0.2, b.h * 0.5, 0);
      sleeve.castShadow = true;
      sleeve.receiveShadow = true;
      g.add(sleeve);
      const discTex = makeCanvasTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2;
        for (let r = 46; r < 120; r += 8) {
          ctx.beginPath();
          ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, 34, 0, Math.PI * 2);
        ctx.fill();
      });
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(b.d * 0.45, b.d * 0.45, 0.14, 32),
        new THREE.MeshStandardMaterial({ map: discTex, roughness: 0.35 }),
      );
      disc.rotation.z = Math.PI * 0.5;
      disc.position.set(0.35, b.h * 0.52, 0);
      disc.castShadow = true;
      g.add(disc);
    } else if (b.kind === 'pencup') {
      const cup = new THREE.Mesh(
        new THREE.CylinderGeometry(b.r, b.r * 0.9, b.h, 24),
        new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.5 }),
      );
      cup.position.y = b.h * 0.5;
      cup.castShadow = true;
      cup.receiveShadow = true;
      g.add(cup);
      [0xfacc15, 0xef4444, 0x22c55e].forEach((col, i) => {
        const pen = new THREE.Mesh(
          new THREE.CylinderGeometry(0.18, 0.18, b.h + 1.8, 10),
          new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 }),
        );
        pen.position.set((i - 1) * 0.55, b.h * 0.72, (i === 1 ? 0.35 : -0.2));
        pen.rotation.z = (i - 1) * 0.16;
        pen.castShadow = true;
        g.add(pen);
      });
    } else if (b.kind === 'tape') {
      const roll = new THREE.Mesh(
        new THREE.CylinderGeometry(b.r, b.r, b.h, 24),
        new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.45 }),
      );
      roll.position.y = b.h * 0.5;
      roll.castShadow = true;
      roll.receiveShadow = true;
      g.add(roll);
      const hole = new THREE.Mesh(
        new THREE.CylinderGeometry(b.r * 0.55, b.r * 0.55, b.h + 0.04, 18),
        new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.9 }),
      );
      hole.position.y = b.h * 0.5;
      g.add(hole);
    } else if (b.kind === 'stapler') {
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(b.w, b.h * 0.45, b.d),
        new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.4 }),
      );
      base.position.y = b.h * 0.22;
      base.castShadow = true;
      g.add(base);
      const top = new THREE.Mesh(
        new THREE.BoxGeometry(b.w * 0.92, b.h * 0.5, b.d * 0.88),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 }),
      );
      top.position.set(0, b.h * 0.72, 0.1);
      top.rotation.x = 0.09;
      top.castShadow = true;
      g.add(top);
    } else if (b.kind === 'milkbox') {
      const tex = makeCanvasTex(128, 128, (ctx, w, h) => {
        ctx.fillStyle = '#eff6ff';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#2563eb';
        ctx.fillRect(0, h * 0.58, w, h * 0.42);
        ctx.fillStyle = '#1e3a8a';
        ctx.font = 'bold 26px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('SỮA', w / 2, 46);
      });
      const milk = new THREE.Mesh(
        new THREE.BoxGeometry(b.w, b.h, b.d),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }),
      );
      milk.position.y = b.h * 0.5;
      milk.castShadow = true;
      milk.receiveShadow = true;
      g.add(milk);
    } else if (b.kind === 'eraser') {
      const pink = new THREE.Mesh(
        new THREE.BoxGeometry(b.w, b.h, b.d * 0.62),
        new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.85 }),
      );
      pink.position.set(0, b.h * 0.5, -b.d * 0.19);
      g.add(pink);
      const blue = new THREE.Mesh(
        new THREE.BoxGeometry(b.w, b.h, b.d * 0.38),
        new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.85 }),
      );
      blue.position.set(0, b.h * 0.5, b.d * 0.31);
      g.add(blue);
    } else if (b.kind === 'pencil') {
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(b.w * 0.82, b.h, b.d),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55 }),
      );
      body.position.set(-b.w * 0.09, b.h * 0.5, 0);
      g.add(body);
      const tip = new THREE.Mesh(
        new THREE.BoxGeometry(b.w * 0.18, b.h * 0.85, b.d * 0.72),
        new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.8 }),
      );
      tip.position.set(b.w * 0.41, b.h * 0.42, 0);
      g.add(tip);
    } else if (b.kind === 'ruler') {
      const rTex = makeCanvasTex(256, 48, (ctx, w, h) => {
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 2;
        for (let x = 8; x < w; x += 12) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, x % 36 === 8 ? 22 : 12);
          ctx.stroke();
        }
      });
      const ruler = new THREE.Mesh(
        new THREE.BoxGeometry(b.w, b.h, b.d),
        new THREE.MeshStandardMaterial({ map: rTex, roughness: 0.5 }),
      );
      ruler.position.y = b.h * 0.5;
      g.add(ruler);
    } else if (b.kind === 'crayon') {
      const crayon = new THREE.Mesh(
        new THREE.BoxGeometry(b.w, b.h, b.d),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.65 }),
      );
      crayon.position.y = b.h * 0.5;
      g.add(crayon);
    } else {
      const mat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.72 });
      const geo = b.type === 'circle'
        ? new THREE.CylinderGeometry(b.r, b.r, b.h, 24)
        : new THREE.BoxGeometry(b.w, b.h, b.d);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = b.h * 0.5;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
    }

    worldGroup.add(g);
  }

  function buildGreyboxDesk() {
    if (worldGroup) {
      disposeGroup(worldGroup);
      scene.remove(worldGroup);
    }
    worldGroup = new THREE.Group();
    taskMarkerMeshes.length = 0;

    // Wood grain desk texture
    const woodTex = makeCanvasTex(512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#d9b98b';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 6) {
        ctx.fillStyle = y % 18 === 0 ? 'rgba(139, 94, 52, 0.16)' : 'rgba(180, 134, 84, 0.08)';
        ctx.fillRect(0, y, w, 3 + (y % 4));
      }
      ctx.strokeStyle = 'rgba(105, 65, 30, 0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.5);
      ctx.lineTo(w, h * 0.5);
      ctx.stroke();
    }, 3, 2);

    const floorGeo = new THREE.PlaneGeometry(SW_MAP_DESK.width + 8, SW_MAP_DESK.depth + 8);
    const floorMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.85, metalness: 0.02 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI * 0.5;
    floor.receiveShadow = true;
    worldGroup.add(floor);

    // Center ceramic plate (meeting point)
    const plateTex = makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#fefce8';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#3b82f6';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, w * 0.44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, w * 0.34, 0, Math.PI * 2);
      ctx.stroke();
    });
    const plateGeo = new THREE.CylinderGeometry(SW_MAP_DESK.plateZone.r, SW_MAP_DESK.plateZone.r + 0.15, 0.08, 36);
    const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.32 });
    const plate = new THREE.Mesh(plateGeo, plateMat);
    plate.position.set(SW_MAP_DESK.plateZone.x, 0.04, SW_MAP_DESK.plateZone.z);
    plate.receiveShadow = true;
    worldGroup.add(plate);

    const borderMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 });
    const hw = SW_MAP_DESK.halfW;
    const hd = SW_MAP_DESK.halfD;
    [
      [0, -hd - 0.5, SW_MAP_DESK.width + 2, 1, 1.1],
      [0, hd + 0.5, SW_MAP_DESK.width + 2, 1, 1.1],
      [-hw - 0.5, 0, 1, SW_MAP_DESK.depth, 1.1],
      [hw + 0.5, 0, 1, SW_MAP_DESK.depth, 1.1],
    ].forEach(([x, z, w, d, h]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), borderMat);
      m.position.set(x, h * 0.5, z);
      m.receiveShadow = true;
      worldGroup.add(m);
    });

    SW_MAP_DESK.blockers.forEach(addDeskProp);

    // Subtle yellow task station rings (shown only for own active tasks)
    SW_MAP_DESK.stations.forEach((st) => {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.65, 0.92, 24),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI * 0.5;
      ring.position.set(st.x, 0.05, st.z);
      ring.visible = false;
      ring.userData.stationId = st.id;
      worldGroup.add(ring);
      taskMarkerMeshes.push(ring);
    });

    // Pulsing red bomb marker + floating 3D countdown sprite
    bombMarker = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.52, 0.95, 16),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0x991b1b, emissiveIntensity: 0.8 }),
    );
    bombMarker.visible = false;
    worldGroup.add(bombMarker);

    bombTimerCanvas = document.createElement('canvas');
    bombTimerCanvas.width = 128;
    bombTimerCanvas.height = 64;
    bombTimerCtx = bombTimerCanvas.getContext('2d');
    bombTimerTex = new THREE.CanvasTexture(bombTimerCanvas);
    bombTimerTex.colorSpace = THREE.SRGBColorSpace;
    const btMat = new THREE.SpriteMaterial({ map: bombTimerTex, transparent: true, depthTest: false });
    bombTimerSprite = new THREE.Sprite(btMat);
    bombTimerSprite.scale.set(2.2, 1.1, 1);
    bombTimerSprite.renderOrder = 20;
    bombTimerSprite.visible = false;
    lastBombSecShown = -1;
    worldGroup.add(bombTimerSprite);

    fogCanvas = document.createElement('canvas');
    fogCanvas.width = 512;
    fogCanvas.height = 512;
    fogCtx = fogCanvas.getContext('2d');
    fogTex = new THREE.CanvasTexture(fogCanvas);
    const fogGeo = new THREE.PlaneGeometry(SW_MAP_DESK.width, SW_MAP_DESK.depth);
    const fogMat = new THREE.MeshBasicMaterial({
      map: fogTex,
      transparent: true,
      depthWrite: false,
    });
    fogMesh = new THREE.Mesh(fogGeo, fogMat);
    fogMesh.rotation.x = -Math.PI * 0.5;
    fogMesh.position.y = 0.025;
    worldGroup.add(fogMesh);

    scene.add(worldGroup);
    if (renderer) renderer.shadowMap.needsUpdate = true;
  }

  function updateFogOfWar(origin, radius, isGhost) {
    if (!fogCtx || !fogTex) return;
    const cw = fogCanvas.width;
    const ch = fogCanvas.height;
    fogCtx.clearRect(0, 0, cw, ch);
    if (isGhost) {
      fogTex.needsUpdate = true;
      return;
    }

    fogCtx.fillStyle = 'rgba(24, 18, 12, 0.56)';
    fogCtx.fillRect(0, 0, cw, ch);

    const toPxX = (wx) => ((wx + SW_MAP_DESK.halfW) / SW_MAP_DESK.width) * cw;
    const toPxY = (wz) => ((wz + SW_MAP_DESK.halfD) / SW_MAP_DESK.depth) * ch;

    const rays = 180;
    fogCtx.save();
    fogCtx.globalCompositeOperation = 'destination-out';
    fogCtx.beginPath();
    for (let i = 0; i < rays; i += 1) {
      const angle = (i / rays) * Math.PI * 2;
      const dist = Shared.raycastVision(origin, angle, radius, SW_MAP_DESK);
      const px = toPxX(origin.x + Math.cos(angle) * dist);
      const py = toPxY(origin.z + Math.sin(angle) * dist);
      if (i === 0) fogCtx.moveTo(px, py);
      else fogCtx.lineTo(px, py);
    }
    fogCtx.closePath();
    fogCtx.fillStyle = 'rgba(0,0,0,1)';
    fogCtx.fill();
    fogCtx.restore();
    fogTex.needsUpdate = true;
  }

  function applyWobbleAndJump(ent, isMoving, y, face, timeSec, landBounceActive, groundY = 0) {
    const baseScaleX = face < 0 ? -1 : 1;
    const airY = Math.max(0, y - groundY);
    let scaleY = 1;
    let scaleX = baseScaleX;
    let rotZ = 0;

    if (airY > 0.05) {
      scaleY = 1.18;
      scaleX = baseScaleX * 0.88;
    } else if (landBounceActive) {
      scaleY = 0.84;
      scaleX = baseScaleX * 1.14;
    } else if (isMoving) {
      rotZ = Math.sin(timeSec * 11) * 0.12;
      scaleY = 1 + Math.abs(Math.sin(timeSec * 11)) * 0.07;
    }

    ent.sprite.scale.set(scaleX, scaleY, 1);
    ent.sprite.rotation.z = rotZ;
    ent.sprite.position.y = y;

    if (camera) {
      ent.sprite.rotation.y = Math.atan2(
        camera.position.x - ent.group.position.x,
        camera.position.z - ent.group.position.z,
      );
    }

    // Place contact shadow on whatever surface the character is standing/jumping over
    ent.shadow.position.y = groundY + 0.03;
    const shadowScale = Math.max(0.45, 1 - airY * 0.28);
    ent.shadow.scale.set(shadowScale, shadowScale, 1);
    ent.shadowMat.opacity = Math.max(0.08, 0.28 - airY * 0.09);
  }

  function onRealtimeFrame(frame) {
    if (!frame || !frame.me) return;
    const now = performance.now();
    const me = frame.me;
    localGhost = Boolean(me.ghost);

    const hist = inputHistory.find((h) => h.seq === me.seq);
    if (!hist) {
      const dx = me.x - localPos.x;
      const dz = me.z - localPos.z;
      if (dx * dx + dz * dz > 1.0) {
        localPos.x = me.x;
        localPos.z = me.z;
      } else {
        localPos.x += dx * 0.15;
        localPos.z += dz * 0.15;
      }
    } else {
      const errX = me.x - hist.x;
      const errZ = me.z - hist.z;
      const errSq = errX * errX + errZ * errZ;
      if (errSq > 1.0) {
        localPos.x = me.x;
        localPos.z = me.z;
      } else if (errSq > 0.02) {
        localPos.x += errX * 0.15;
        localPos.z += errZ * 0.15;
      }
    }
    if (typeof me.y === 'number' && Math.abs(me.y - localPos.y) > 0.5) {
      localPos.y = me.y;
    }

    const seen = new Set();
    const list = Array.isArray(frame.e) ? frame.e : [];
    for (let i = 0; i < list.length; i += 1) {
      const [eid, x, y, z, face, anim, skinRef, flags] = list[i];
      seen.add(eid);
      let ent = remoteMap.get(eid);
      if (!ent) {
        const bb = createBillboardEntity(skinRef);
        bb.group.position.set(x, 0, z);
        if (dynamicGroup) dynamicGroup.add(bb.group);
        ent = {
          ...bb,
          curX: x, curY: y, curZ: z,
          targetX: x, targetY: y, targetZ: z,
          face, anim, skinRef, flags,
          lastSeenAt: now,
          fadeOutAt: 0,
        };
        remoteMap.set(eid, ent);
      } else {
        ent.targetX = x;
        ent.targetY = y;
        ent.targetZ = z;
        ent.face = face;
        ent.anim = anim;
        ent.skinRef = skinRef;
        ent.flags = flags;
        ent.lastSeenAt = now;
        ent.fadeOutAt = 0;
      }
    }

    for (const [eid, ent] of remoteMap.entries()) {
      if (!seen.has(eid) && !ent.fadeOutAt) {
        ent.fadeOutAt = now;
      }
    }

    // Bodies
    const seenBodies = new Set();
    const bList = Array.isArray(frame.b) ? frame.b : [];
    for (let i = 0; i < bList.length; i += 1) {
      const [bid, bx, bz, bRef] = bList[i];
      seenBodies.add(bid);
      let bm = bodyMeshes.get(bid);
      if (!bm && THREE && dynamicGroup) {
        const g = new THREE.Group();
        const puddle = new THREE.Mesh(
          new THREE.CircleGeometry(0.95, 20),
          new THREE.MeshBasicMaterial({ color: 0x7a0010, transparent: true, opacity: 0.45, depthWrite: false }),
        );
        puddle.rotation.x = -Math.PI * 0.5;
        puddle.position.y = 0.032;
        g.add(puddle);
        const bodyPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(1.15, 1.35),
          new THREE.MeshBasicMaterial({ map: getSpriteTexture(bRef), transparent: true, alphaTest: 0.1, side: THREE.DoubleSide }),
        );
        bodyPlane.rotation.x = -Math.PI * 0.5;
        bodyPlane.rotation.z = 0.6;
        bodyPlane.position.y = 0.06;
        g.add(bodyPlane);
        g.position.set(bx, 0, bz);
        dynamicGroup.add(g);
        bm = { group: g, bodyPlane, ref: bRef };
        bodyMeshes.set(bid, bm);
      } else if (bm) {
        bm.bodyPlane.material.map = getSpriteTexture(bRef);
      }
    }
    for (const [bid, bm] of bodyMeshes.entries()) {
      if (!seenBodies.has(bid)) {
        if (dynamicGroup) dynamicGroup.remove(bm.group);
        disposeGroup(bm.group);
        bodyMeshes.delete(bid);
      }
    }

    // Decals (combine visible non-public from snapshot + public decals from game state)
    const stNow = callbacks.getState ? callbacks.getState() : null;
    const allDecals = [];
    if (Array.isArray(frame.d)) {
      for (const row of frame.d) allDecals.push({ id: row[0], x: row[1], z: row[2], ref: row[3], rot: row[4] });
    }
    if (stNow && stNow.sw && Array.isArray(stNow.sw.publicDecals)) {
      for (const pd of stNow.sw.publicDecals) allDecals.push(pd);
    }
    const seenDecals = new Set();
    for (const d of allDecals) {
      seenDecals.add(d.id);
      let dm = decalMeshes.get(d.id);
      if (!dm && THREE && dynamicGroup) {
        const geo = new THREE.PlaneGeometry(2.2, 2.2);
        const mat = new THREE.MeshBasicMaterial({
          map: getSpriteTexture(d.ref),
          transparent: true,
          alphaTest: 0.05,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -2,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.rotation.x = -Math.PI * 0.5;
        mesh.rotation.z = d.rot || 0;
        mesh.position.set(d.x, 0.04, d.z);
        dynamicGroup.add(mesh);
        dm = { mesh, ref: d.ref };
        decalMeshes.set(d.id, dm);
      } else if (dm) {
        dm.mesh.material.map = getSpriteTexture(d.ref);
      }
    }
    for (const [did, dm] of decalMeshes.entries()) {
      if (!seenDecals.has(did)) {
        if (dynamicGroup) dynamicGroup.remove(dm.mesh);
        dm.mesh.geometry.dispose();
        dm.mesh.material.dispose();
        decalMeshes.delete(did);
      }
    }

    // FX events
    if (Array.isArray(frame.fx) && THREE && dynamicGroup) {
      for (const [type, fx, fz] of frame.fx) {
        spawnVfx(type, fx, fz, now);
      }
    }
  }

  function spawnVfx(type, x, z, nowMs) {
    if (!THREE || !dynamicGroup) return;
    if (type === 'slash') {
      const geo = new THREE.PlaneGeometry(2.0, 0.28);
      const mat = new THREE.MeshBasicMaterial({ color: 0xe0102f, transparent: true, opacity: 0.95, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, 0.9, z);
      mesh.rotation.z = -0.65;
      dynamicGroup.add(mesh);
      activeVfx.push({ mesh, startedAt: nowMs, duration: 360, type });
      shakeIntensity = Math.max(shakeIntensity, 0.35);
    } else if (type === 'morph') {
      const geo = new THREE.RingGeometry(0.35, 0.95, 16);
      const mat = new THREE.MeshBasicMaterial({ color: 0xfffbeb, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI * 0.5;
      mesh.position.set(x, 0.2, z);
      dynamicGroup.add(mesh);
      activeVfx.push({ mesh, startedAt: nowMs, duration: 550, type });
    } else if (type === 'ink') {
      const geo = new THREE.CircleGeometry(1.1, 18);
      const mat = new THREE.MeshBasicMaterial({ color: 0xb3001b, transparent: true, opacity: 0.65, depthWrite: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI * 0.5;
      mesh.position.set(x, 0.05, z);
      dynamicGroup.add(mesh);
      activeVfx.push({ mesh, startedAt: nowMs, duration: 500, type });
    }
  }

  function resizeRenderer() {
    if (!renderer || !camera || !mountedContainer) return;
    const w = mountedContainer.clientWidth || window.innerWidth;
    const h = mountedContainer.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }

  function animate(nowMs) {
    const viewEl = document.getElementById('view-scribble-wolf');
    const st = callbacks.getState ? callbacks.getState() : null;
    if (!viewEl || !viewEl.classList.contains('active') || !st || st.gameType !== 'scribble-wolf') {
      unmount();
      return;
    }

    rafId = requestAnimationFrame(animate);
    const dt = lastFrameAt ? Math.min(0.1, (nowMs - lastFrameAt) / 1000) : 0.016;
    lastFrameAt = nowMs;
    const timeSec = nowMs / 1000;

    if (st.phase === Shared.SW_PHASES.PLAYING) {
      const inp = callbacks.getInput ? callbacks.getInput() : { mx: 0, mz: 0, jump: false, interact: false };
      const nowEpoch = Date.now();
      const moved = Shared.resolveMove(localPos, inp, dt, SW_MAP_DESK, { ghost: localGhost, now: nowEpoch });
      const grounded = (moved.y - (moved.groundY || 0)) <= 0.005;
      if (!prevGrounded && grounded) localLandBounceUntil = nowMs + 120;
      prevGrounded = grounded;
      Object.assign(localPos, moved);

      const sig = `${inp.mx.toFixed(1)}:${inp.mz.toFixed(1)}:${inp.jump ? 1 : 0}:${inp.interact ? 1 : 0}`;
      if (sig !== lastInputSig || nowMs - lastSendAt >= 66) {
        lastInputSig = sig;
        lastSendAt = nowMs;
        inputSeq += 1;
        inputHistory.push({ seq: inputSeq, x: localPos.x, z: localPos.z });
        if (inputHistory.length > 30) inputHistory.shift();
        if (callbacks.sendInput) {
          callbacks.sendInput({ mx: inp.mx, mz: inp.mz, jump: Boolean(inp.jump), interact: Boolean(inp.interact), seq: inputSeq });
        }
      }
    }

    if (localMesh) {
      const sw = st.sw || {};
      const ref = (sw.me && sw.me.disguised && sw.me.skinRef)
        ? sw.me.skinRef
        : ((sw.me && sw.me.avatarRef) || localAvatarRef);
      localAvatarRef = ref;
      localMesh.spriteMat.map = getSpriteTexture(ref);
      localMesh.spriteMat.opacity = localGhost ? 0.52 : 1;
      localMesh.group.position.set(localPos.x, 0, localPos.z);
      applyWobbleAndJump(
        localMesh,
        localPos.moving,
        localPos.y,
        localPos.face,
        timeSec,
        nowMs < localLandBounceUntil,
        localPos.groundY || 0,
      );
    }

    // Animate & clean transient VFX
    for (let i = activeVfx.length - 1; i >= 0; i -= 1) {
      const v = activeVfx[i];
      const p = (nowMs - v.startedAt) / v.duration;
      if (p >= 1) {
        if (dynamicGroup) dynamicGroup.remove(v.mesh);
        v.mesh.geometry.dispose();
        v.mesh.material.dispose();
        activeVfx.splice(i, 1);
      } else {
        v.mesh.material.opacity = 1 - p;
        const s = 1 + p * (v.type === 'morph' ? 1.4 : 0.6);
        v.mesh.scale.set(s, s, 1);
      }
    }

    const lerpAmt = Math.min(1, dt * 10);
    for (const [eid, ent] of remoteMap.entries()) {
      ent.curX += (ent.targetX - ent.curX) * lerpAmt;
      ent.curY += (ent.targetY - ent.curY) * lerpAmt;
      ent.curZ += (ent.targetZ - ent.curZ) * lerpAmt;
      ent.group.position.set(ent.curX, 0, ent.curZ);
      ent.spriteMat.map = getSpriteTexture(ent.skinRef);
      const isDisc = Boolean(ent.flags & 4);
      let alpha = isDisc ? 0.42 : 1;
      if (ent.fadeOutAt) {
        const f = 1 - (nowMs - ent.fadeOutAt) / 150;
        if (f <= 0) {
          if (dynamicGroup) dynamicGroup.remove(ent.group);
          ent.sprite.geometry.dispose();
          ent.spriteMat.dispose();
          ent.shadow.geometry.dispose();
          ent.shadowMat.dispose();
          remoteMap.delete(eid);
          continue;
        }
        alpha *= f;
      }
      ent.spriteMat.opacity = alpha;
      const rGroundY = Shared.getSupportHeight
        ? Shared.getSupportHeight(ent.curX, ent.curZ, ent.curY, SW_LIMITS.PLAYER_RADIUS, SW_MAP_DESK, false)
        : 0;
      applyWobbleAndJump(ent, ent.anim === 1, ent.curY, ent.face, timeSec, false, rGroundY);
    }

    if (camera) {
      let sx = 0;
      let sz = 0;
      if (shakeIntensity > 0.01) {
        sx = (Math.random() - 0.5) * shakeIntensity;
        sz = (Math.random() - 0.5) * shakeIntensity;
        shakeIntensity *= 0.88;
      }
      const targetCamX = localPos.x + sx;
      const targetCamY = 14;
      const targetCamZ = localPos.z + 10 + sz;
      camera.position.x += (targetCamX - camera.position.x) * Math.min(1, dt * 7);
      camera.position.y += (targetCamY - camera.position.y) * Math.min(1, dt * 7);
      camera.position.z += (targetCamZ - camera.position.z) * Math.min(1, dt * 7);
      camera.lookAt(localPos.x, 0.5, localPos.z - 0.4);
    }

    // Highlight player's own active task stations & pulsing bomb
    const activeTaskStations = new Set();
    if (st.sw && st.sw.me && Array.isArray(st.sw.me.tasks)) {
      st.sw.me.tasks.forEach((t) => {
        if (t.done) return;
        activeTaskStations.add(t.type === 'fetch' && t.step === 1 ? t.dropStationId : t.stationId);
      });
    }
    taskMarkerMeshes.forEach((m) => {
      const show = activeTaskStations.has(m.userData.stationId);
      m.visible = show;
      if (show) {
        const pulse = 1 + Math.sin(timeSec * 5) * 0.1;
        m.scale.set(pulse, pulse, 1);
      }
    });
    if (bombMarker) {
      if (st.sw && st.sw.bomb) {
        bombMarker.visible = true;
        bombMarker.position.set(st.sw.bomb.x, 0.5 + Math.abs(Math.sin(timeSec * 8)) * 0.15, st.sw.bomb.z);
        bombMarker.material.emissiveIntensity = 0.5 + Math.abs(Math.sin(timeSec * 12)) * 0.9;
        if (bombTimerSprite && bombTimerCtx && bombTimerTex) {
          const leftSec = Math.max(0, Math.ceil((st.sw.bomb.endsAt - Date.now()) / 1000));
          bombTimerSprite.visible = true;
          bombTimerSprite.position.set(st.sw.bomb.x, 1.9 + Math.sin(timeSec * 6) * 0.08, st.sw.bomb.z);
          if (leftSec !== lastBombSecShown) {
            lastBombSecShown = leftSec;
            const cw = bombTimerCanvas.width;
            const ch = bombTimerCanvas.height;
            bombTimerCtx.clearRect(0, 0, cw, ch);
            bombTimerCtx.fillStyle = leftSec <= 10 ? '#991b1b' : '#dc2626';
            bombTimerCtx.strokeStyle = '#1b1b1f';
            bombTimerCtx.lineWidth = 6;
            bombTimerCtx.beginPath();
            bombTimerCtx.roundRect(6, 6, cw - 12, ch - 12, 16);
            bombTimerCtx.fill();
            bombTimerCtx.stroke();
            bombTimerCtx.fillStyle = '#fef08a';
            bombTimerCtx.font = 'bold 34px system-ui, sans-serif';
            bombTimerCtx.textAlign = 'center';
            bombTimerCtx.textBaseline = 'middle';
            bombTimerCtx.fillText(`💣 ${leftSec}s`, cw / 2, ch / 2 + 1);
            bombTimerTex.needsUpdate = true;
          }
        }
      } else {
        bombMarker.visible = false;
        if (bombTimerSprite) bombTimerSprite.visible = false;
        lastBombSecShown = -1;
      }
    }

    const vr = st.sw && st.sw.me && st.sw.me.role === 'wolf'
      ? SW_LIMITS.VISION_RADIUS_WOLF
      : SW_LIMITS.VISION_RADIUS_GOOD;
    updateFogOfWar(localPos, vr, localGhost);

    if (callbacks.onFrameTick) callbacks.onFrameTick(nowMs, localPos);
    if (renderer && scene && camera) renderer.render(scene, camera);
  }

  async function mount(container, opts = {}) {
    if (!container) return;
    if (opts) callbacks = { ...callbacks, ...opts };
    if (mountedContainer === container && renderer) return;

    unmount();
    mountedContainer = container;

    try {
      THREE = await import('three');
    } catch {
      mountedContainer = null;
      return;
    }

    if (mountedContainer !== container) return;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdfd0b4);

    camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 120);
    camera.position.set(0, 14, 10);

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xfffbeb, 0x9c8260, 0.95));
    const dir = new THREE.DirectionalLight(0xfff7e6, 0.9);
    dir.position.set(14, 24, 12);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    dir.shadow.camera.left = -24;
    dir.shadow.camera.right = 24;
    dir.shadow.camera.top = 18;
    dir.shadow.camera.bottom = -18;
    dir.shadow.camera.near = 2;
    dir.shadow.camera.far = 70;
    scene.add(dir);

    placeholderTex = makePlaceholderTex();
    buildGreyboxDesk();

    dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);

    const st = callbacks.getState ? callbacks.getState() : null;
    if (st && st.sw && st.sw.me) {
      localPos.x = st.sw.me.x || 0;
      localPos.z = st.sw.me.z || 0;
      localAvatarRef = st.sw.me.avatarRef || 'p:1';
    }
    localMesh = createBillboardEntity(localAvatarRef);
    dynamicGroup.add(localMesh.group);

    resizeRenderer();
    window.addEventListener('resize', resizeRenderer);
    lastFrameAt = 0;
    rafId = requestAnimationFrame(animate);
  }

  function unmount() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    window.removeEventListener('resize', resizeRenderer);
    remoteMap.clear();
    bodyMeshes.clear();
    decalMeshes.clear();
    activeVfx.length = 0;
    inputHistory.length = 0;
    if (scene) {
      disposeGroup(scene);
      scene = null;
    }
    for (const tex of texCache.values()) tex.dispose();
    texCache.clear();
    loadingTex.clear();
    if (placeholderTex) {
      placeholderTex.dispose();
      placeholderTex = null;
    }
    if (fogTex) {
      fogTex.dispose();
      fogTex = null;
    }
    if (bombTimerTex) {
      bombTimerTex.dispose();
      bombTimerTex = null;
    }
    bombTimerSprite = null;
    bombTimerCanvas = null;
    bombTimerCtx = null;
    lastBombSecShown = -1;
    if (renderer) {
      renderer.dispose();
      if (renderer.domElement && renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
      renderer = null;
    }
    localMesh = null;
    worldGroup = null;
    dynamicGroup = null;
    fogMesh = null;
    mountedContainer = null;
    camera = null;
  }

  window.ScribbleWolf3D = {
    mount,
    unmount,
    handleResize: resizeRenderer,
    isMounted: () => Boolean(renderer),
    onRealtimeFrame,
    triggerShake: (amt = 0.6) => { shakeIntensity = Math.max(shakeIntensity, amt); },
    getLocalPos: () => ({ x: localPos.x, y: localPos.y, z: localPos.z }),
  };
})();
