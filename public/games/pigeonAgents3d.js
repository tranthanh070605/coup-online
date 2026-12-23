(() => {
  'use strict';

  const PIGEON_MODEL_URL = '/assets/models/city-pigeon.glb';
  const PIGEON_TARGET_HEIGHT = 0.56;

  function createPigeonAgents3D(containerEl) {
    let THREE = null;
    let GLTFLoader = null;
    let renderer = null;
    let scene = null;
    let camera = null;
    let mapGroup = null;
    let crumbGroup = null;
    let missionGroup = null;
    let fxGroup = null;
    let birdGroup = null;
    let safeZoneMesh = null;
    let pigeonTemplate = null; // normalized Group wrapping city-pigeon.glb
    let modelReady = false;
    let modelLoadPromise = null;
    let currentMapId = null;
    let currentMapDef = null;

    const birdRigs = new Map(); // eid -> rig
    const crumbMeshes = new Map(); // id -> mesh
    const missionMeshes = new Map(); // id -> mesh
    const particles = [];
    const tracers = [];
    const seenFxIds = new Set();

    let mounted = false;
    let rafId = 0;
    let lastTime = 0;
    let latestFrame = null;
    let myPredicted = null; // { yaw, pitch, scoping, drawn, weaponId }
    let spectateIdx = 0;
    let onFrameTick = null;
    const localHiddenCrumbs = new Set();

    function createSkyDome(topHex, bottomHex) {
      const geo = new THREE.SphereGeometry(120, 24, 16);
      const canvas = document.createElement('canvas');
      canvas.width = 16;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, '#' + topHex.toString(16).padStart(6, '0'));
      g.addColorStop(0.55, '#' + bottomHex.toString(16).padStart(6, '0'));
      g.addColorStop(1, '#' + bottomHex.toString(16).padStart(6, '0'));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 16, 128);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false, fog: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData.isSkyDome = true;
      return mesh;
    }

    function createWingMesh(side) {
      const geo = new THREE.BufferGeometry();
      const s = side; // -1 right, +1 left
      const verts = new Float32Array([
        0, 0.02, 0.14,
        s * 0.42, 0.04, 0.02,
        0, 0, -0.14,

        s * 0.42, 0.04, 0.02,
        s * 0.62, -0.02, -0.18,
        0, 0, -0.14,
      ]);
      geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      geo.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        color: 0x6f7a87,
        roughness: 0.72,
        metalness: 0.08,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      return mesh;
    }

    function createWeaponMesh(weaponId) {
      const g = new THREE.Group();
      const steel = new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.4, metalness: 0.7 });
      const wood = new THREE.MeshStandardMaterial({ color: 0x6d4729, roughness: 0.75 });
      const accent = new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.3, metalness: 0.8 });

      if (weaponId === 'shotgun') {
        const stock = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.22), wood);
        stock.position.set(0, -0.02, -0.12);
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.24), steel);
        body.position.set(0, 0.01, 0.08);
        const barrel1 = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 8), steel);
        barrel1.rotation.x = Math.PI / 2;
        barrel1.position.set(-0.018, 0.02, 0.34);
        const barrel2 = barrel1.clone();
        barrel2.position.x = 0.018;
        g.add(stock, body, barrel1, barrel2);
      } else if (weaponId === 'sniper') {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.075, 0.38), wood);
        body.position.set(0, 0, -0.04);
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.66, 8), steel);
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(0, 0.025, 0.36);
        const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.18, 10), accent);
        scope.rotation.x = Math.PI / 2;
        scope.position.set(0, 0.08, 0.08);
        g.add(body, barrel, scope);
      } else {
        // Silenced pistol
        const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.09, 0.055), accent);
        grip.position.set(0, -0.04, -0.02);
        grip.rotation.x = 0.2;
        const slide = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.05, 0.18), steel);
        slide.position.set(0, 0.02, 0.04);
        const silencer = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.16, 8), accent);
        silencer.rotation.x = Math.PI / 2;
        silencer.position.set(0, 0.02, 0.2);
        g.add(grip, slide, silencer);
      }
      g.position.set(-0.19, 0.32, 0.12);
      return g;
    }

    function createAlertSprite() {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#e53935';
      ctx.beginPath();
      ctx.arc(32, 32, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 40px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', 32, 34);
      const tex = new THREE.CanvasTexture(canvas);
      const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false });
      const sp = new THREE.Sprite(mat);
      sp.scale.set(0.45, 0.45, 0.45);
      sp.position.set(0, 0.92, 0);
      sp.renderOrder = 10;
      return sp;
    }

    function createFallbackPigeon() {
      const g = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0x8b95a1, roughness: 0.7 });
      const neckMat = new THREE.MeshStandardMaterial({ color: 0x3f6d68, roughness: 0.5, metalness: 0.3 });
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), bodyMat);
      body.scale.set(0.85, 0.85, 1.3);
      body.position.set(0, 0.24, 0);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), neckMat);
      head.position.set(0, 0.42, 0.16);
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 6), new THREE.MeshStandardMaterial({ color: 0x333333 }));
      beak.rotation.x = Math.PI / 2;
      beak.position.set(0, 0.41, 0.28);
      g.add(body, head, beak);
      return g;
    }

    function createBirdRig(eid) {
      const root = new THREE.Group();
      const bodyPivot = new THREE.Group();
      root.add(bodyPivot);

      const model = pigeonTemplate ? pigeonTemplate.clone(true) : createFallbackPigeon();
      bodyPivot.add(model);

      // Articulated wings (visible when flapping/flying)
      const wingL = new THREE.Group();
      wingL.position.set(0.12, 0.32, 0.02);
      wingL.add(createWingMesh(1));
      const wingR = new THREE.Group();
      wingR.position.set(-0.12, 0.32, 0.02);
      wingR.add(createWingMesh(-1));
      wingL.visible = false;
      wingR.visible = false;
      bodyPivot.add(wingL, wingR);

      // Weapons (hidden unless drawn)
      const weapons = {
        pistol: createWeaponMesh('pistol'),
        shotgun: createWeaponMesh('shotgun'),
        sniper: createWeaponMesh('sniper'),
      };
      Object.values(weapons).forEach((w) => {
        w.visible = false;
        bodyPivot.add(w);
      });

      const alertSprite = createAlertSprite();
      alertSprite.visible = false;
      root.add(alertSprite);

      // Ground contact shadow disc
      const shadowGeo = new THREE.CircleGeometry(0.26, 12);
      shadowGeo.rotateX(-Math.PI / 2);
      const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false });
      const blobShadow = new THREE.Mesh(shadowGeo, shadowMat);
      blobShadow.position.y = 0.02;
      root.add(blobShadow);

      birdGroup.add(root);

      const rig = {
        eid,
        root,
        bodyPivot,
        wingL,
        wingR,
        weapons,
        alertSprite,
        blobShadow,
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        pitch: 0,
        tx: 0,
        ty: 0,
        tz: 0,
        tyaw: 0,
        tpitch: 0,
        anim: 'idle',
        fl: false,
        wp: null,
        al: false,
        phase: Math.random() * Math.PI * 2,
      };
      birdRigs.set(eid, rig);
      return rig;
    }

    function buildMapMesh(mapDef) {
      if (!mapGroup) return;
      while (mapGroup.children.length > 0) {
        mapGroup.remove(mapGroup.children[0]);
      }

      const textures = window.PigeonAgentsMaps.createTextures(THREE, mapDef.id);
      scene.background = new THREE.Color(mapDef.fogColor);
      scene.fog = new THREE.Fog(mapDef.fogColor, mapDef.fogNear, mapDef.fogFar);

      // Sky dome
      mapGroup.add(createSkyDome(mapDef.skyTop, mapDef.skyBottom));

      // Ground plane
      const groundMat = new THREE.MeshStandardMaterial({
        map: textures.ground,
        roughness: mapDef.id === 'rooftop' ? 0.92 : 0.85,
        metalness: 0.04,
      });
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(mapDef.width + 6, mapDef.depth + 6), groundMat);
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      mapGroup.add(ground);

      // Park perimeter lawn strips
      if (mapDef.id === 'park' && textures.grass) {
        const grassMat = new THREE.MeshStandardMaterial({ map: textures.grass, roughness: 0.95 });
        const stripN = new THREE.Mesh(new THREE.PlaneGeometry(mapDef.width, 7.5), grassMat);
        stripN.rotation.x = -Math.PI / 2;
        stripN.position.set(0, 0.015, -18.5);
        stripN.receiveShadow = true;
        const stripS = stripN.clone();
        stripS.position.z = 18.5;
        const stripW = new THREE.Mesh(new THREE.PlaneGeometry(7.5, mapDef.depth), grassMat);
        stripW.rotation.x = -Math.PI / 2;
        stripW.position.set(-18.5, 0.015, 0);
        stripW.receiveShadow = true;
        const stripE = stripW.clone();
        stripE.position.x = 18.5;
        mapGroup.add(stripN, stripS, stripW, stripE);
      }

      // Station recessed train tracks
      if (mapDef.id === 'station') {
        const railMat = new THREE.MeshStandardMaterial({ color: 0x8f9aa3, metalness: 0.85, roughness: 0.35 });
        const sleeperMat = new THREE.MeshStandardMaterial({ color: 0x4b382a, roughness: 0.9 });
        [-1.1, 1.1].forEach((rz) => {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(mapDef.width, 0.14, 0.16), railMat);
          rail.position.set(0, 0.12, rz);
          rail.receiveShadow = true;
          mapGroup.add(rail);
        });
        for (let x = -23; x <= 23; x += 1.4) {
          const sl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 3.2), sleeperMat);
          sl.position.set(x, 0.04, 0);
          sl.receiveShadow = true;
          mapGroup.add(sl);
        }
      }

      // Rooftop distant skyline silhouettes
      if (mapDef.id === 'rooftop') {
        const skylineMat = new THREE.MeshStandardMaterial({ color: 0x4a5568, roughness: 0.9 });
        for (let i = 0; i < 20; i += 1) {
          const ang = (i / 20) * Math.PI * 2;
          const dist = 42 + (i % 3) * 11;
          const bw = 9 + (i % 4) * 4;
          const bh = 16 + (i % 5) * 8;
          const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bw), skylineMat);
          b.position.set(Math.cos(ang) * dist, bh / 2 - 12, Math.sin(ang) * dist);
          mapGroup.add(b);
        }
      }

      // Build collider props with crisp visual detail
      for (const c of mapDef.colliders) {
        const kind = (c.visual && c.visual.kind) || c.type;
        const g = new THREE.Group();
        const cy = c.baseY + c.h / 2;

        if (kind === 'hedge') {
          const m = new THREE.Mesh(
            new THREE.BoxGeometry(c.w, c.h, c.d),
            new THREE.MeshStandardMaterial({ color: 0x3f6a3b, roughness: 0.95 }),
          );
          m.position.set(c.x, cy, c.z);
          m.castShadow = true;
          m.receiveShadow = true;
          g.add(m);
        } else if (kind === 'fountain_rim') {
          const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd0cac0, roughness: 0.78 });
          const rim = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.h, c.d), stoneMat);
          rim.position.set(c.x, cy, c.z);
          rim.castShadow = true;
          rim.receiveShadow = true;
          const water = new THREE.Mesh(
            new THREE.BoxGeometry(c.w - 0.9, 0.12, c.d - 0.9),
            new THREE.MeshStandardMaterial({ color: 0x3a9bd5, roughness: 0.15, metalness: 0.25, transparent: true, opacity: 0.88 }),
          );
          water.position.set(c.x, c.h + 0.01, c.z);
          g.add(rim, water);
        } else if (kind === 'fountain_pedestal') {
          const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c7, roughness: 0.72 });
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, c.h, 16), stoneMat);
          col.position.set(c.x, cy, c.z);
          col.castShadow = true;
          const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 0.7, 0.38, 16), stoneMat);
          bowl.position.set(c.x, c.h - 0.12, c.z);
          bowl.castShadow = true;
          const spout = new THREE.Mesh(
            new THREE.CylinderGeometry(0.28, 0.35, 0.5, 12),
            new THREE.MeshStandardMaterial({ color: 0x8ed1f5, transparent: true, opacity: 0.65 }),
          );
          spout.position.set(c.x, c.h + 0.2, c.z);
          g.add(col, bowl, spout);
        } else if (kind === 'bench') {
          const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5b35, roughness: 0.8 });
          const ironMat = new THREE.MeshStandardMaterial({ color: 0x2c3036, metalness: 0.65, roughness: 0.45 });
          const seat = new THREE.Mesh(new THREE.BoxGeometry(c.w, 0.18, c.d), woodMat);
          seat.position.set(c.x, c.baseY + c.h - 0.09, c.z);
          seat.castShadow = true;
          seat.receiveShadow = true;
          const base = new THREE.Mesh(new THREE.BoxGeometry(c.w * 0.86, c.h - 0.18, c.d * 0.7), ironMat);
          base.position.set(c.x, c.baseY + (c.h - 0.18) / 2, c.z);
          base.castShadow = true;
          g.add(seat, base);
        } else if (kind === 'kiosk') {
          const bodyMat = new THREE.MeshStandardMaterial({ color: c.visual.color || 0x3b6e5c, roughness: 0.68 });
          const roofMat = new THREE.MeshStandardMaterial({ color: 0x263238, roughness: 0.6 });
          const body = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.h - 0.25, c.d), bodyMat);
          body.position.set(c.x, c.baseY + (c.h - 0.25) / 2, c.z);
          body.castShadow = true;
          body.receiveShadow = true;
          const roof = new THREE.Mesh(new THREE.BoxGeometry(c.w + 0.45, 0.28, c.d + 0.45), roofMat);
          roof.position.set(c.x, c.baseY + c.h - 0.12, c.z);
          roof.castShadow = true;
          roof.receiveShadow = true;
          g.add(body, roof);
        } else if (kind === 'planter') {
          const brickMat = new THREE.MeshStandardMaterial({ color: 0xa6634b, roughness: 0.88 });
          const soilMat = new THREE.MeshStandardMaterial({ color: 0x4b7f3e, roughness: 0.95 });
          const box = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.h, c.d), brickMat);
          box.position.set(c.x, cy, c.z);
          box.castShadow = true;
          box.receiveShadow = true;
          const top = new THREE.Mesh(new THREE.BoxGeometry(c.w - 0.35, 0.08, c.d - 0.35), soilMat);
          top.position.set(c.x, c.baseY + c.h + 0.01, c.z);
          g.add(box, top);
        } else if (kind === 'tree') {
          const trunk = new THREE.Mesh(
            new THREE.CylinderGeometry(0.42, 0.56, 3.6, 10),
            new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.95 }),
          );
          trunk.position.set(c.x, 1.8, c.z);
          trunk.castShadow = true;
          const foliageMat = new THREE.MeshStandardMaterial({ color: 0x3f7d3a, roughness: 0.9 });
          const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(2.5, 1), foliageMat);
          crown1.position.set(c.x, 4.9, c.z);
          crown1.castShadow = true;
          const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.75, 1), new THREE.MeshStandardMaterial({ color: 0x569648, roughness: 0.9 }));
          crown2.position.set(c.x + 1.0, 5.7, c.z - 0.6);
          crown2.castShadow = true;
          g.add(trunk, crown1, crown2);
        } else if (kind === 'lamp') {
          const poleMat = new THREE.MeshStandardMaterial({ color: 0x22262b, metalness: 0.75, roughness: 0.35 });
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, c.h, 8), poleMat);
          pole.position.set(c.x, cy, c.z);
          pole.castShadow = true;
          const globe = new THREE.Mesh(
            new THREE.SphereGeometry(0.32, 12, 10),
            new THREE.MeshBasicMaterial({ color: 0xfff5cc }),
          );
          globe.position.set(c.x, c.h + 0.25, c.z);
          g.add(pole, globe);
        } else if (kind === 'train') {
          const trainColor = c.visual.color || 0x2b5f8f;
          const body = new THREE.Mesh(
            new THREE.BoxGeometry(c.w, c.h - 0.25, c.d),
            new THREE.MeshStandardMaterial({ color: trainColor, roughness: 0.4, metalness: 0.35 }),
          );
          body.position.set(c.x, c.baseY + (c.h - 0.25) / 2, c.z);
          body.castShadow = true;
          body.receiveShadow = true;
          const roof = new THREE.Mesh(
            new THREE.BoxGeometry(c.w - 0.1, 0.28, c.d - 0.1),
            new THREE.MeshStandardMaterial({ color: 0xd0d6dc, roughness: 0.55, metalness: 0.4 }),
          );
          roof.position.set(c.x, c.baseY + c.h - 0.14, c.z);
          roof.receiveShadow = true;
          // Painted stripe
          const stripe = new THREE.Mesh(
            new THREE.BoxGeometry(c.w + 0.04, 0.22, c.d + 0.04),
            new THREE.MeshBasicMaterial({ color: 0xf5c842 }),
          );
          stripe.position.set(c.x, c.baseY + 1.15, c.z);
          // Windows
          const winMat = new THREE.MeshStandardMaterial({ color: 0x1b2a38, roughness: 0.15, metalness: 0.8 });
          for (let wx = -c.w / 2 + 1.4; wx <= c.w / 2 - 1.4; wx += 2.2) {
            const win = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.72, c.d + 0.06), winMat);
            win.position.set(c.x + wx, c.baseY + 1.85, c.z);
            g.add(win);
          }
          g.add(body, roof, stripe);
        } else if (kind === 'platform') {
          const tex = textures.platform;
          const plat = new THREE.Mesh(
            new THREE.BoxGeometry(c.w, c.h, c.d),
            new THREE.MeshStandardMaterial({ map: tex || null, color: 0xc8ccd0, roughness: 0.8 }),
          );
          plat.position.set(c.x, cy, c.z);
          plat.receiveShadow = true;
          // Yellow safety line facing tracks
          const lineZ = c.z < 0 ? c.z + c.d / 2 - 0.45 : c.z - c.d / 2 + 0.45;
          const safety = new THREE.Mesh(
            new THREE.BoxGeometry(c.w, 0.04, 0.36),
            new THREE.MeshBasicMaterial({ color: 0xfbc02d }),
          );
          safety.position.set(c.x, c.baseY + c.h + 0.015, lineZ);
          g.add(plat, safety);
        } else if (kind === 'wood_bridge' || kind === 'crate') {
          const m = new THREE.Mesh(
            new THREE.BoxGeometry(c.w, c.h, c.d),
            new THREE.MeshStandardMaterial({ color: kind === 'crate' ? 0x9b6b3b : 0x8d633d, roughness: 0.85 }),
          );
          m.position.set(c.x, cy, c.z);
          m.castShadow = true;
          m.receiveShadow = true;
          g.add(m);
        } else if (kind === 'water_tower') {
          const legMat = new THREE.MeshStandardMaterial({ color: 0x3b3f46, metalness: 0.65, roughness: 0.45 });
          const tank = new THREE.Mesh(
            new THREE.CylinderGeometry(1.75, 1.85, c.h - 0.6, 14),
            new THREE.MeshStandardMaterial({ color: 0x8c6d53, roughness: 0.82 }),
          );
          tank.position.set(c.x, c.baseY + c.h - (c.h - 0.6) / 2, c.z);
          tank.castShadow = true;
          tank.receiveShadow = true;
          const base = new THREE.Mesh(new THREE.BoxGeometry(c.w * 0.72, 0.6, c.d * 0.72), legMat);
          base.position.set(c.x, c.baseY + 0.3, c.z);
          g.add(tank, base);
        } else if (kind === 'ac_unit' || kind === 'vent') {
          const m = new THREE.Mesh(
            new THREE.BoxGeometry(c.w, c.h, c.d),
            new THREE.MeshStandardMaterial({ color: 0xaab2ba, roughness: 0.55, metalness: 0.45 }),
          );
          m.position.set(c.x, cy, c.z);
          m.castShadow = true;
          m.receiveShadow = true;
          const fan = new THREE.Mesh(
            new THREE.CylinderGeometry(0.45, 0.45, 0.08, 12),
            new THREE.MeshStandardMaterial({ color: 0x262a2e, roughness: 0.6 }),
          );
          fan.position.set(c.x, c.baseY + c.h + 0.02, c.z);
          g.add(m, fan);
        } else if (kind === 'skylight') {
          const frame = new THREE.Mesh(
            new THREE.BoxGeometry(c.w, c.h, c.d),
            new THREE.MeshStandardMaterial({ color: 0x7cb9e8, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.72 }),
          );
          frame.position.set(c.x, cy, c.z);
          frame.receiveShadow = true;
          g.add(frame);
        } else {
          const color = (c.visual && c.visual.color) || (kind === 'parapet' ? 0x56595e : kind === 'station_wall' ? 0x4b5866 : 0x727880);
          const m = new THREE.Mesh(
            new THREE.BoxGeometry(c.w, c.h, c.d),
            new THREE.MeshStandardMaterial({ color, roughness: 0.82 }),
          );
          m.position.set(c.x, cy, c.z);
          m.castShadow = true;
          m.receiveShadow = true;
          g.add(m);
        }

        mapGroup.add(g);
      }
    }

    function spawnFeatherBurst(x, y, z, big = true) {
      const count = big ? 26 : 12;
      const geo = new THREE.PlaneGeometry(0.14, 0.06);
      const palette = [0x9aa4b0, 0x6f7b89, 0xdbe1e8, 0x3b605c];
      for (let i = 0; i < count; i += 1) {
        const mat = new THREE.MeshBasicMaterial({
          color: palette[i % palette.length],
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.95,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, y + 0.25, z);
        const ang = Math.random() * Math.PI * 2;
        const spd = 1.4 + Math.random() * 3.8;
        fxGroup.add(mesh);
        particles.push({
          mesh,
          vx: Math.cos(ang) * spd,
          vy: 1.5 + Math.random() * 3.6,
          vz: Math.sin(ang) * spd,
          rx: Math.random() * 6,
          ry: Math.random() * 6,
          life: 1.1 + Math.random() * 0.7,
          maxLife: 1.8,
        });
      }
    }

    function spawnTracer(fx) {
      const start = new THREE.Vector3(fx.sx, fx.sy, fx.sz);
      const end = new THREE.Vector3(fx.ex, fx.ey, fx.ez);
      const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
      const mat = new THREE.LineBasicMaterial({
        color: fx.color || 0xffe082,
        transparent: true,
        opacity: 0.9,
      });
      const line = new THREE.Line(geo, mat);
      fxGroup.add(line);
      tracers.push({
        line,
        life: (fx.durationMs || 220) / 1000,
        maxLife: (fx.durationMs || 220) / 1000,
      });
    }

    function spawnCrumbPop(x, y, z) {
      if (!fxGroup || !THREE) return;
      const geo = new THREE.DodecahedronGeometry(0.03, 0);
      const palette = [0xd99b4e, 0xe8b972, 0xc47e35];
      for (let i = 0; i < 8; i += 1) {
        const mat = new THREE.MeshBasicMaterial({ color: palette[i % palette.length], transparent: true, opacity: 0.95 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, y + 0.06, z);
        const ang = Math.random() * Math.PI * 2;
        const spd = 0.6 + Math.random() * 1.4;
        fxGroup.add(mesh);
        particles.push({
          mesh,
          vx: Math.cos(ang) * spd,
          vy: 1.0 + Math.random() * 1.6,
          vz: Math.sin(ang) * spd,
          rx: Math.random() * 8,
          ry: Math.random() * 8,
          life: 0.45 + Math.random() * 0.25,
          maxLife: 0.7,
        });
      }
    }

    function removeCrumbImmediate(id) {
      if (!id) return;
      localHiddenCrumbs.add(id);
      const mesh = crumbMeshes.get(id);
      if (mesh) {
        spawnCrumbPop(mesh.position.x, mesh.position.y, mesh.position.z);
        crumbGroup.remove(mesh);
        crumbMeshes.delete(id);
      }
    }

    function syncCrumbs(crumbs) {
      const activeIds = new Set();
      for (const raw of crumbs || []) {
        const c = Array.isArray(raw) ? { id: raw[0], x: raw[1], y: raw[2], z: raw[3] } : raw;
        if (localHiddenCrumbs.has(c.id)) continue;
        activeIds.add(c.id);
        let mesh = crumbMeshes.get(c.id);
        if (!mesh) {
          const g = new THREE.Group();
          const crumbMat = new THREE.MeshStandardMaterial({ color: 0xd99b4e, roughness: 0.85, emissive: 0x3b2408 });
          const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.048, 0), crumbMat);
          c1.scale.set(1.2, 0.7, 1.0);
          c1.position.set(0, 0.038, 0);
          const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.034, 0), crumbMat);
          c2.position.set(0.06, 0.028, 0.04);
          const c3 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.028, 0), crumbMat);
          c3.position.set(-0.055, 0.024, 0.02);
          const halo = new THREE.Mesh(
            new THREE.RingGeometry(0.095, 0.135, 16),
            new THREE.MeshBasicMaterial({ color: 0xf7d070, side: THREE.DoubleSide, transparent: true, opacity: 0.48 }),
          );
          halo.rotation.x = -Math.PI / 2;
          halo.position.y = 0.015;
          g.add(c1, c2, c3, halo);
          crumbGroup.add(g);
          crumbMeshes.set(c.id, g);
          mesh = g;
        }
        mesh.position.set(c.x, c.y, c.z);
        mesh.visible = true;
      }
      for (const [id, mesh] of crumbMeshes.entries()) {
        if (!activeIds.has(id)) {
          crumbGroup.remove(mesh);
          crumbMeshes.delete(id);
        }
      }
    }

    function syncMissionSpots(spots) {
      const activeIds = new Set();
      for (const m of spots || []) {
        if (m.done) continue;
        activeIds.add(m.id);
        let g = missionMeshes.get(m.id);
        if (!g) {
          g = new THREE.Group();
          const star = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.28, 0),
            new THREE.MeshStandardMaterial({ color: 0xffd54f, emissive: 0xff9800, emissiveIntensity: 0.75, roughness: 0.25 }),
          );
          star.position.y = 0.36;
          const beam = new THREE.Mesh(
            new THREE.CylinderGeometry(0.18, 0.45, 5.5, 12, 1, true),
            new THREE.MeshBasicMaterial({ color: 0xffd54f, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }),
          );
          beam.position.y = 2.75;
          g.add(star, beam);
          missionGroup.add(g);
          missionMeshes.set(m.id, g);
        }
        g.position.set(m.x, m.y, m.z);
        g.visible = true;
      }
      for (const [id, g] of missionMeshes.entries()) {
        if (!activeIds.has(id)) {
          missionGroup.remove(g);
          missionMeshes.delete(id);
        }
      }
    }

    function syncSafeZone(zone) {
      if (!zone || !zone.active) {
        if (safeZoneMesh) safeZoneMesh.visible = false;
        return;
      }
      if (!safeZoneMesh) {
        const geo = new THREE.CylinderGeometry(1, 1, 9, 48, 1, true);
        const mat = new THREE.MeshBasicMaterial({
          color: 0xff5252,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        safeZoneMesh = new THREE.Mesh(geo, mat);
        safeZoneMesh.position.y = 4.5;
        scene.add(safeZoneMesh);
      }
      safeZoneMesh.visible = true;
      safeZoneMesh.position.x = zone.x || 0;
      safeZoneMesh.position.z = zone.z || 0;
      safeZoneMesh.scale.set(zone.radius, 1, zone.radius);
    }

    function loadPigeonModel() {
      if (modelLoadPromise) return modelLoadPromise;
      modelLoadPromise = new Promise((resolve) => {
        if (!GLTFLoader) {
          resolve(false);
          return;
        }
        const loader = new GLTFLoader();
        loader.load(
          PIGEON_MODEL_URL,
          (gltf) => {
            const raw = gltf.scene;
            const box = new THREE.Box3().setFromObject(raw);
            const size = new THREE.Vector3();
            const center = new THREE.Vector3();
            box.getSize(size);
            box.getCenter(center);

            const scale = size.y > 0.01 ? PIGEON_TARGET_HEIGHT / size.y : 0.35;
            raw.scale.setScalar(scale);
            raw.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
            raw.traverse((obj) => {
              if (obj.isMesh) {
                obj.castShadow = true;
                obj.receiveShadow = true;
                if (obj.material) {
                  obj.material.roughness = Math.min(1, Math.max(0.45, obj.material.roughness || 0.72));
                  obj.material.metalness = Math.min(0.25, obj.material.metalness || 0.05);
                }
              }
            });

            const wrapper = new THREE.Group();
            wrapper.add(raw);
            pigeonTemplate = wrapper;
            modelReady = true;

            // Upgrade any rigs that were spawned before GLB finished loading
            for (const rig of birdRigs.values()) {
              const oldFirst = rig.bodyPivot.children[0];
              if (oldFirst) rig.bodyPivot.remove(oldFirst);
              rig.bodyPivot.add(pigeonTemplate.clone(true));
              // Ensure model is first child for tidy updates
            }
            resolve(true);
          },
          undefined,
          (err) => {
            console.warn('[PigeonAgents3D] Failed to load GLB, using fallback:', err);
            resolve(false);
          },
        );
      });
      return modelLoadPromise;
    }

    async function mount(mapId, callbacks = {}) {
      onFrameTick = callbacks.onFrameTick || null;
      if (!containerEl) return false;
      if (mounted && currentMapId === mapId) return true;

      if (!THREE) {
        const [threeMod, loaderMod] = await Promise.all([
          import('three'),
          import('three/addons/loaders/GLTFLoader.js'),
        ]);
        THREE = threeMod;
        GLTFLoader = loaderMod.GLTFLoader;
      }

      if (!renderer) {
        renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.08;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.domElement.className = 'pa-canvas';
        containerEl.innerHTML = '';
        containerEl.appendChild(renderer.domElement);

        scene = new THREE.Scene();
        camera = new THREE.PerspectiveCamera(62, Math.max(1, containerEl.clientWidth) / Math.max(1, containerEl.clientHeight), 0.15, 220);

        // Rich balanced outdoor lighting
        const hemi = new THREE.HemisphereLight(0xebf4ff, 0x6f6858, 1.15);
        scene.add(hemi);
        const sun = new THREE.DirectionalLight(0xfff4df, 1.75);
        sun.position.set(22, 34, 18);
        sun.castShadow = true;
        sun.shadow.mapSize.set(1024, 1024);
        sun.shadow.camera.near = 4;
        sun.shadow.camera.far = 90;
        const d = 28;
        sun.shadow.camera.left = -d;
        sun.shadow.camera.right = d;
        sun.shadow.camera.top = d;
        sun.shadow.camera.bottom = -d;
        sun.shadow.bias = -0.0005;
        scene.add(sun);

        mapGroup = new THREE.Group();
        crumbGroup = new THREE.Group();
        missionGroup = new THREE.Group();
        birdGroup = new THREE.Group();
        fxGroup = new THREE.Group();
        scene.add(mapGroup, crumbGroup, missionGroup, birdGroup, fxGroup);

        window.addEventListener('resize', handleResize);
      }

      handleResize();
      currentMapId = mapId || 'park';
      currentMapDef = window.PigeonAgentsMaps.getMap(currentMapId);
      buildMapMesh(currentMapDef);
      loadPigeonModel();

      if (!mounted) {
        mounted = true;
        lastTime = performance.now();
        rafId = requestAnimationFrame(animate);
      }
      return true;
    }

    function handleResize() {
      if (!renderer || !camera || !containerEl) return;
      const w = Math.max(1, containerEl.clientWidth || window.innerWidth);
      const h = Math.max(1, containerEl.clientHeight || window.innerHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }

    function clearDynamicEntities() {
      if (birdGroup) {
        while (birdGroup.children.length > 0) birdGroup.remove(birdGroup.children[0]);
      }
      birdRigs.clear();
      if (crumbGroup) {
        while (crumbGroup.children.length > 0) crumbGroup.remove(crumbGroup.children[0]);
      }
      crumbMeshes.clear();
      if (missionGroup) {
        while (missionGroup.children.length > 0) missionGroup.remove(missionGroup.children[0]);
      }
      missionMeshes.clear();
      seenFxIds.clear();
      localHiddenCrumbs.clear();
      myPredicted = null;
      latestFrame = null;
    }

    function unmount() {
      mounted = false;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      clearDynamicEntities();
      currentMapId = null;
    }

    function applyRealtimeFrame(frame) {
      if (!frame || !THREE) return;
      if (frame.mapId && frame.mapId !== currentMapId) {
        currentMapId = frame.mapId;
        currentMapDef = window.PigeonAgentsMaps.getMap(currentMapId);
        buildMapMesh(currentMapDef);
      }
      latestFrame = frame;

      const ANIM_DECODE = ['idle', 'walk', 'run', 'peck', 'fly'];
      const WP_DECODE = [null, 'pistol', 'shotgun', 'sniper'];
      const aliveIds = new Set();
      for (const raw of frame.birds || []) {
        const b = Array.isArray(raw)
          ? {
              id: raw[0],
              x: raw[1],
              y: raw[2],
              z: raw[3],
              yaw: raw[4],
              pitch: raw[5] || 0,
              anim: ANIM_DECODE[raw[6]] || 'idle',
              wp: WP_DECODE[raw[7]] || null,
              fl: Boolean(raw[8] & 1),
              al: Boolean(raw[8] & 2),
            }
          : raw;
        aliveIds.add(b.id);
        let rig = birdRigs.get(b.id);
        if (!rig) {
          rig = createBirdRig(b.id);
          rig.x = b.x;
          rig.y = b.y;
          rig.z = b.z;
          rig.yaw = b.yaw;
          rig.pitch = b.pitch || 0;
        }
        rig.tx = b.x;
        rig.ty = b.y;
        rig.tz = b.z;
        rig.tyaw = b.yaw;
        rig.tpitch = b.pitch || 0;
        rig.anim = b.anim || 'idle';
        rig.fl = Boolean(b.fl);
        rig.wp = b.wp || null;
        rig.al = Boolean(b.al);
      }
      for (const [id, rig] of birdRigs.entries()) {
        if (!aliveIds.has(id)) {
          birdGroup.remove(rig.root);
          birdRigs.delete(id);
        }
      }

      if (Array.isArray(frame.crumbs)) {
        syncCrumbs(frame.crumbs);
      }
      if (frame.me) {
        syncMissionSpots(frame.me.missionSpots);
      }
      syncSafeZone(frame.safeZone);

      // Process new FX events once each
      for (const f of frame.fx || []) {
        if (seenFxIds.has(f.id)) continue;
        seenFxIds.add(f.id);
        if (f.type === 'feather_burst') {
          spawnFeatherBurst(f.x, f.y, f.z, f.big);
          if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.playFeatherBurst();
        } else if (f.type === 'tracer') {
          spawnTracer(f);
          if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.playShot(f.weaponId);
        } else if (f.type === 'flock_panic') {
          if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.playPanic();
        } else if (f.type === 'crumb_eat') {
          if (f.crumbId) removeCrumbImmediate(f.crumbId);
          else spawnCrumbPop(f.x, f.y, f.z);
          if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.playCrumbEat();
        } else if (f.type === 'mission_done') {
          if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.playMissionDone();
        }
      }
      if (seenFxIds.size > 200) {
        const arr = Array.from(seenFxIds);
        seenFxIds.clear();
        arr.slice(-80).forEach((k) => seenFxIds.add(k));
      }
    }

    function setLocalYawPitch(yaw, pitch) {
      if (!myPredicted) myPredicted = { yaw, pitch, scoping: false, drawn: false, weaponId: 'pistol' };
      myPredicted.yaw = yaw;
      myPredicted.pitch = pitch;
    }

    function setLocalViewState(patch = {}) {
      if (!myPredicted) myPredicted = { yaw: 0, pitch: 0, scoping: false, drawn: false, weaponId: 'pistol' };
      if (typeof patch.yaw === 'number') myPredicted.yaw = patch.yaw;
      if (typeof patch.pitch === 'number') myPredicted.pitch = patch.pitch;
      if (typeof patch.scoping === 'boolean') myPredicted.scoping = patch.scoping;
      if (typeof patch.drawn === 'boolean') myPredicted.drawn = patch.drawn;
      if (typeof patch.weaponId === 'string') myPredicted.weaponId = patch.weaponId;
    }

    function getAimAnglesFromCrosshair() {
      const myEid = latestFrame && latestFrame.me ? latestFrame.me.eid : null;
      const fallbackYaw = myPredicted ? myPredicted.yaw : 0;
      const fallbackPitch = myPredicted ? myPredicted.pitch : 0;
      if (!THREE || !camera || !myEid) return { yaw: fallbackYaw, pitch: fallbackPitch };
      const targetRig = birdRigs.get(myEid);
      if (!targetRig) return { yaw: fallbackYaw, pitch: fallbackPitch };

      const scoping = myPredicted ? Boolean(myPredicted.scoping) : Boolean(latestFrame.me && latestFrame.me.scoping);
      // When scoped, camera IS at exact eye position looking straight down crosshair -> 100% exact!
      if (scoping) {
        return { yaw: fallbackYaw, pitch: fallbackPitch };
      }

      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);

      const candidates = [];
      for (const rig of birdRigs.values()) {
        if (rig.eid !== myEid) candidates.push(rig.root);
      }
      if (mapGroup) {
        for (const ch of mapGroup.children) {
          if (!ch.userData || !ch.userData.isSkyDome) candidates.push(ch);
        }
      }

      const hits = raycaster.intersectObjects(candidates, true);
      let targetPoint = null;
      if (hits.length > 0 && hits[0].distance > 0.6) {
        targetPoint = hits[0].point;
      } else {
        targetPoint = new THREE.Vector3();
        raycaster.ray.at(45, targetPoint);
      }

      const eyeX = targetRig.x;
      const eyeY = targetRig.y + 0.42;
      const eyeZ = targetRig.z;
      const dx = targetPoint.x - eyeX;
      const dy = targetPoint.y - eyeY;
      const dz = targetPoint.z - eyeZ;
      const horiz = Math.hypot(dx, dz);
      if (horiz < 0.05) return { yaw: fallbackYaw, pitch: fallbackPitch };
      const yaw = Math.atan2(dx, dz);
      const pitch = Math.max(-0.75, Math.min(0.85, Math.atan2(dy, horiz)));
      return { yaw, pitch };
    }

    function nextSpectate() {
      spectateIdx += 1;
    }

    function lerpAngle(a, b, t) {
      let diff = b - a;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      return a + diff * t;
    }

    function animate(nowMs) {
      if (!mounted) return;
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastTime) / 1000));
      lastTime = nowMs;

      if (typeof onFrameTick === 'function') {
        onFrameTick(dt);
      }

      const myEid = latestFrame && latestFrame.me ? latestFrame.me.eid : null;
      const myAlive = latestFrame && latestFrame.me ? latestFrame.me.alive : false;
      const lerpFactor = Math.min(1, dt * 14);
      const sec = nowMs * 0.001;

      for (const rig of birdRigs.values()) {
        rig.x += (rig.tx - rig.x) * lerpFactor;
        rig.y += (rig.ty - rig.y) * lerpFactor;
        rig.z += (rig.tz - rig.z) * lerpFactor;
        if (rig.eid === myEid && myPredicted && typeof myPredicted.yaw === 'number') {
          rig.yaw = lerpAngle(rig.yaw, myPredicted.yaw, Math.min(1, dt * 22));
          rig.pitch = myPredicted.pitch || 0;
        } else {
          rig.yaw = lerpAngle(rig.yaw, rig.tyaw, lerpFactor);
          rig.pitch += (rig.tpitch - rig.pitch) * lerpFactor;
        }

        rig.root.position.set(rig.x, rig.y, rig.z);
        rig.root.rotation.y = rig.yaw;

        // Ground shadow projection stays on nearest perchable surface below bird
        const gY = currentMapDef ? window.PigeonAgentsMaps.getGroundHeightClient(currentMapDef, rig.x, rig.z, rig.y) : 0;
        const heightAbove = Math.max(0, rig.y - gY);
        rig.blobShadow.position.y = -heightAbove + 0.025;
        const shadowScale = Math.max(0.35, 1 - heightAbove * 0.12);
        rig.blobShadow.scale.setScalar(shadowScale);

        // Realistic procedural bird animation
        if (rig.fl || heightAbove > 0.16) {
          rig.wingL.visible = true;
          rig.wingR.visible = true;
          const flap = Math.sin(sec * 24 + rig.phase) * 0.85;
          rig.wingL.rotation.z = flap + 0.15;
          rig.wingR.rotation.z = -flap - 0.15;
          rig.bodyPivot.rotation.x = 0.08 + Math.sin(sec * 12 + rig.phase) * 0.06;
          rig.bodyPivot.rotation.z = Math.sin(sec * 6 + rig.phase) * 0.06;
          rig.bodyPivot.position.y = Math.sin(sec * 12 + rig.phase) * 0.03;
        } else {
          rig.wingL.visible = false;
          rig.wingR.visible = false;
          if (rig.anim === 'peck') {
            rig.bodyPivot.rotation.x = 0.42 + Math.max(0, Math.sin(sec * 16 + rig.phase)) * 0.34;
            rig.bodyPivot.rotation.z = 0;
            rig.bodyPivot.position.y = -0.02;
          } else if (rig.anim === 'walk' || rig.anim === 'run') {
            const spd = rig.anim === 'run' ? 18 : 11;
            rig.bodyPivot.rotation.z = Math.sin(sec * spd + rig.phase) * (rig.anim === 'run' ? 0.14 : 0.085);
            rig.bodyPivot.rotation.x = Math.sin(sec * spd * 2 + rig.phase) * 0.06 + (rig.anim === 'run' ? 0.12 : 0.02);
            rig.bodyPivot.position.y = Math.abs(Math.sin(sec * spd + rig.phase)) * 0.035;
          } else {
            rig.bodyPivot.rotation.x = Math.sin(sec * 1.8 + rig.phase) * 0.025;
            rig.bodyPivot.rotation.z = 0;
            rig.bodyPivot.position.y = 0;
          }
        }

        // Toggle weapon visibility (hidden when holstered!)
        Object.entries(rig.weapons).forEach(([id, mesh]) => {
          mesh.visible = rig.wp === id;
        });

        rig.alertSprite.visible = Boolean(rig.al);
        if (rig.al) {
          rig.alertSprite.position.y = 0.92 + Math.sin(sec * 9) * 0.06;
        }
      }

      // Spin golden mission spots gently
      for (const mg of missionMeshes.values()) {
        if (mg.children[0]) {
          mg.children[0].rotation.y = sec * 2.2;
          mg.children[0].position.y = 0.38 + Math.sin(sec * 3.5) * 0.08;
        }
      }

      // Animate feathers & tracers
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          fxGroup.remove(p.mesh);
          particles.splice(i, 1);
          continue;
        }
        p.vy -= 4.2 * dt;
        p.vx *= 0.97;
        p.vz *= 0.97;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y = Math.max(0.03, p.mesh.position.y + p.vy * dt);
        p.mesh.position.z += p.vz * dt;
        p.mesh.rotation.x += p.rx * dt;
        p.mesh.rotation.y += p.ry * dt;
        p.mesh.material.opacity = Math.min(1, p.life / 0.5);
      }

      for (let i = tracers.length - 1; i >= 0; i -= 1) {
        const t = tracers[i];
        t.life -= dt;
        if (t.life <= 0) {
          fxGroup.remove(t.line);
          tracers.splice(i, 1);
          continue;
        }
        t.line.material.opacity = Math.max(0, t.life / t.maxLife);
      }

      // Camera behind pigeon (third-person) or exact eye-level (binoculars / sniper scope)
      const targetRig = myAlive && myEid ? birdRigs.get(myEid) : null;
      const scoping = Boolean(
        myPredicted && typeof myPredicted.scoping === 'boolean'
          ? myPredicted.scoping
          : latestFrame && latestFrame.me && latestFrame.me.scoping,
      );

      // Hide own bird mesh while scoping so it NEVER blocks binoculars/sniper view!
      for (const rig of birdRigs.values()) {
        rig.root.visible = !(rig.eid === myEid && scoping);
      }

      if (targetRig) {
        const me = latestFrame.me;
        const drawnLocal = myPredicted && typeof myPredicted.drawn === 'boolean' ? myPredicted.drawn : Boolean(me.drawn);
        const wId = (myPredicted && myPredicted.weaponId) || me.weaponId;
        const sniperZoom = scoping && drawnLocal && wId === 'sniper';
        const wantFov = sniperZoom ? 20 : scoping ? 26 : 62;
        if (Math.abs(camera.fov - wantFov) > 0.2) {
          camera.fov += (wantFov - camera.fov) * Math.min(1, dt * 15);
          camera.updateProjectionMatrix();
        }

        const camYaw = targetRig.yaw;
        const camPitch = targetRig.pitch || 0;
        const dirX = Math.sin(camYaw);
        const dirZ = Math.cos(camYaw);

        if (scoping) {
          // Exact first-person eye camera aligned 1:1 with server bullet ray
          camera.position.set(targetRig.x, targetRig.y + 0.42, targetRig.z);
          const lookDist = 25;
          camera.lookAt(
            targetRig.x + dirX * Math.cos(camPitch) * lookDist,
            targetRig.y + 0.42 + Math.sin(camPitch) * lookDist,
            targetRig.z + dirZ * Math.cos(camPitch) * lookDist,
          );
        } else {
          const backDist = 3.1;
          const heightOffset = 1.25;
          const desiredX = targetRig.x - dirX * backDist;
          const desiredZ = targetRig.z - dirZ * backDist;
          const desiredY = targetRig.y + heightOffset - Math.sin(camPitch) * 1.15;

          const hw = (currentMapDef ? currentMapDef.width / 2 : 22) - 1.4;
          const hd = (currentMapDef ? currentMapDef.depth / 2 : 22) - 1.4;
          camera.position.set(
            Math.max(-hw, Math.min(hw, desiredX)),
            Math.max(0.45, desiredY),
            Math.max(-hd, Math.min(hd, desiredZ)),
          );

          const lookDist = 18;
          camera.lookAt(
            targetRig.x + dirX * Math.cos(camPitch) * lookDist,
            targetRig.y + 0.48 + Math.sin(camPitch) * lookDist,
            targetRig.z + dirZ * Math.cos(camPitch) * lookDist,
          );
        }
      } else {
        // Spectator camera orbiting remaining anonymous birds
        const list = Array.from(birdRigs.values());
        if (list.length > 0) {
          const rig = list[spectateIdx % list.length];
          const ang = sec * 0.35;
          camera.position.set(rig.x + Math.sin(ang) * 4.5, rig.y + 2.4, rig.z + Math.cos(ang) * 4.5);
          camera.lookAt(rig.x, rig.y + 0.35, rig.z);
        } else {
          camera.position.set(0, 15, 22);
          camera.lookAt(0, 0, 0);
        }
      }

      renderer.render(scene, camera);
    }

    return {
      mount,
      unmount,
      applyRealtimeFrame,
      setLocalYawPitch,
      setLocalViewState,
      getAimAnglesFromCrosshair,
      removeCrumbImmediate,
      nextSpectate,
      isModelReady: () => modelReady,
    };
  }

  window.createPigeonAgents3D = createPigeonAgents3D;
})();
