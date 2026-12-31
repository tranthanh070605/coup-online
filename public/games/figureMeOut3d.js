(() => {
  'use strict';

  const FALLBACK_ANIMALS = {
    bear: { id: 'bear', primary: '#b97b4c', secondary: '#e8c49e', accent: '#3d2415', belly: '#f0d4b6' },
    duck: { id: 'duck', primary: '#f6d658', secondary: '#ff9d2e', accent: '#e07a16', belly: '#fff2b2' },
    bunny: { id: 'bunny', primary: '#ebe3f2', secondary: '#c8b6db', accent: '#ff99b8', belly: '#ffffff' },
    frog: { id: 'frog', primary: '#8bc34a', secondary: '#dcedc8', accent: '#558b2f', belly: '#e9f4c9' },
    capybara: { id: 'capybara', primary: '#c5925d', secondary: '#8f5e33', accent: '#4a2e19', belly: '#d9b082' },
    cat: { id: 'cat', primary: '#f2a65a', secondary: '#ffffff', accent: '#d97329', belly: '#fff5e6' },
    fox: { id: 'fox', primary: '#df6b32', secondary: '#fff2e2', accent: '#3b2419', belly: '#fff5eb' },
    panda: { id: 'panda', primary: '#f4f4f6', secondary: '#2f2f35', accent: '#222226', belly: '#ececf0' },
    shiba: { id: 'shiba', primary: '#df9d52', secondary: '#fff2dc', accent: '#3b2618', belly: '#fff5e4' },
    penguin: { id: 'penguin', primary: '#3a4a63', secondary: '#f5f7fa', accent: '#f6a623', belly: '#ffffff' },
    pig: { id: 'pig', primary: '#f7b2c4', secondary: '#eb839f', accent: '#7a3346', belly: '#fcd6e0' },
    sheep: { id: 'sheep', primary: '#f7f1e3', secondary: '#d5b99b', accent: '#4a3525', belly: '#ffffff' },
  };

  // Must match game/figureMeOut/rules.js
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

  const STAND_EYE_Y = 1.60;
  const CROUCH_EYE_Y = 0.96;
  const PRONE_EYE_Y = 0.42;

  function getAnimalPalette(avatarId) {
    if (typeof window !== 'undefined' && window.Room3DCatalog && typeof window.Room3DCatalog.getAvatar === 'function') {
      return window.Room3DCatalog.getAvatar(avatarId);
    }
    return FALLBACK_ANIMALS[avatarId] || FALLBACK_ANIMALS.bear;
  }

  function createBumpTexture(THREE, kind) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 128, 128);

    if (kind === 'floor_santorini') {
      ctx.fillStyle = '#d4d4d4';
      [[0, 0, 64, 32], [64, 0, 64, 32], [0, 32, 32, 32], [32, 32, 64, 32], [96, 32, 32, 32], [0, 64, 64, 32], [64, 64, 64, 32], [0, 96, 48, 32], [48, 96, 80, 32]].forEach(([x, y, w, h]) => {
        ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
      });
      ctx.strokeStyle = '#2a2a2a';
      ctx.lineWidth = 3;
      [[0, 0, 64, 32], [64, 0, 64, 32], [0, 32, 32, 32], [32, 32, 64, 32], [96, 32, 32, 32], [0, 64, 64, 32], [64, 64, 64, 32], [0, 96, 48, 32], [48, 96, 80, 32]].forEach(([x, y, w, h]) => {
        ctx.strokeRect(x, y, w, h);
      });
    } else if (kind === 'sea') {
      for (let y = 0; y < 128; y += 8) {
        ctx.strokeStyle = y % 16 === 0 ? '#dadada' : '#555555';
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let x = 0; x <= 128; x += 8) {
          const wy = y + Math.sin((x / 128) * Math.PI * 4) * 3;
          if (x === 0) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.stroke();
      }
    } else if (kind === 'container') {
      for (let x = 0; x < 128; x += 16) {
        ctx.fillStyle = '#e0e0e0'; ctx.fillRect(x, 0, 7, 128);
        ctx.fillStyle = '#383838'; ctx.fillRect(x + 7, 0, 9, 128);
      }
    } else if (kind === 'marble_pillar' || kind === 'pedestal') {
      for (let x = 0; x < 128; x += 16) {
        ctx.fillStyle = '#dcdcdc'; ctx.fillRect(x + 2, 0, 8, 128);
        ctx.fillStyle = '#4c4c4c'; ctx.fillRect(x + 10, 0, 6, 128);
      }
    } else {
      ctx.fillStyle = '#999999';
      for (let i = 0; i < 180; i += 1) {
        ctx.fillRect((i * 47) % 128, (i * 89) % 128, 3, 3);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  function createSeaColorTexture(THREE) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, '#0369a1');
    g.addColorStop(0.5, '#0284c7');
    g.addColorStop(1, '#0ea5e9');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.34)';
    ctx.lineWidth = 3;
    for (let y = 12; y < 256; y += 22) {
      ctx.beginPath();
      for (let x = 0; x <= 256; x += 16) {
        const wy = y + Math.sin((x / 256) * Math.PI * 4 + y) * 4;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(14, 14);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function createSkyDomeTexture(THREE) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#0369a1');
    grad.addColorStop(0.28, '#38bdf8');
    grad.addColorStop(0.49, '#bae6fd');
    grad.addColorStop(0.54, '#fef3c7');
    grad.addColorStop(0.68, '#7dd3fc');
    grad.addColorStop(1.0, '#0284c7');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function createFloorTexture(THREE, map) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = map.floorColor;
    ctx.fillRect(0, 0, 256, 256);

    if (map.id === 'santorini') {
      // Warm sunlit Mediterranean limestone flagstones
      ctx.fillStyle = '#f5efe6';
      ctx.fillRect(0, 0, 256, 256);
      const tiles = [[0, 0, 128, 64, '#f8f4ec'], [128, 0, 128, 64, '#ece4d7'], [0, 64, 64, 64, '#efe7da'], [64, 64, 128, 64, '#faf6ef'], [192, 64, 64, 64, '#e9dfd1'], [0, 128, 128, 64, '#f3ece1'], [128, 128, 128, 64, '#f8f4ec'], [0, 192, 96, 64, '#ece4d7'], [96, 192, 160, 64, '#f6f1e8']];
      tiles.forEach(([x, y, w, h, col]) => {
        ctx.fillStyle = col;
        ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
      });
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 3;
      tiles.forEach(([x, y, w, h]) => ctx.strokeRect(x, y, w, h));
    } else if (map.id === 'office') {
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.28)';
      ctx.lineWidth = 2;
      for (let i = 0; i <= 256; i += 64) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillRect(128, 128, 64, 64);
    } else if (map.id === 'warehouse') {
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      for (let i = 0; i < 600; i += 1) {
        ctx.fillRect((i * 73) % 256, (i * 137) % 256, 2, 2);
      }
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.28)';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, 248, 248);
    } else {
      // Neon Plaza grid
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.lineWidth = 2;
      for (let i = 0; i <= 256; i += 64) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(236, 72, 153, 0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(128, 0); ctx.lineTo(128, 256); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 128); ctx.lineTo(256, 128); ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(11, 11);
    return tex;
  }

  function createBoxTexture(THREE, kind, hex) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = hex;
    ctx.fillRect(0, 0, 128, 128);

    if (kind === 'container') {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      for (let x = 0; x < 128; x += 16) ctx.fillRect(x, 0, 6, 128);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      for (let x = 8; x < 128; x += 16) ctx.fillRect(x, 0, 3, 128);
      ctx.strokeStyle = 'rgba(0,0,0,0.28)';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, 122, 122);
    } else if (kind === 'crate') {
      ctx.strokeStyle = 'rgba(69, 26, 3, 0.55)';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, 120, 120);
      ctx.beginPath();
      ctx.moveTo(10, 10); ctx.lineTo(118, 118);
      ctx.moveTo(118, 10); ctx.lineTo(10, 118);
      ctx.stroke();
    } else if (kind === 'cubicle') {
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(0, 0, 128, 14);
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 124, 124);
    } else if (kind === 'neon_pillar' || kind === 'neon_spire') {
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(10, 0, 18, 128);
      ctx.fillRect(100, 0, 18, 128);
    } else if (kind === 'platform' || kind === 'ramp') {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.5)';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, 118, 118);
    } else if (kind === 'cafe_stall' || kind === 'limestone_wall' || kind === 'parapet' || kind === 'bell_tower' || kind === 'planter_med' || kind === 'fountain_rim') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.fillRect(0, 0, 128, 18);
      ctx.fillStyle = 'rgba(14, 165, 233, 0.22)';
      if (kind === 'bell_tower') ctx.fillRect(42, 26, 44, 52);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 124, 124);
    } else if (kind === 'marble_pillar' || kind === 'pedestal') {
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      for (let x = 8; x < 128; x += 24) ctx.fillRect(x, 0, 10, 128);
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.22)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 124, 124);
    } else {
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.16)';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, 122, 122);
    }

    return new THREE.CanvasTexture(canvas);
  }

  function createLedCanvas() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 96;
    return canvas;
  }

  function drawLedTexture(canvas, text, mode) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (mode === 'visor') {
      ctx.fillStyle = '#083344';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#67e8f9';
      ctx.font = 'bold 46px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('####', w / 2, h / 2 + 2);
      return;
    }

    if (mode === 'team_red' || mode === 'team_blue') {
      ctx.fillStyle = mode === 'team_red' ? '#7f1d1d' : '#1e3a8a';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = mode === 'team_red' ? '#f87171' : '#60a5fa';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 42px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('TEAM', w / 2, h / 2 + 2);
      return;
    }

    // Crisp enemy forehead code LED plate
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = mode === 'exposed' ? '#ef4444' : '#38bdf8';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    const digits = text || '----';
    const fontSize = digits.length >= 6 ? 50 : digits.length === 5 ? 58 : 66;
    ctx.font = `900 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#facc15';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#fde047';
    ctx.fillText(digits, w / 2, h / 2 + 3);
    ctx.shadowBlur = 0;
  }

  function createFaceCanvas(avatarId, pal) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = pal.primary;
    ctx.fillRect(0, 0, 128, 128);

    // Panda eye patches
    if (avatarId === 'panda') {
      ctx.fillStyle = '#222226';
      ctx.beginPath(); ctx.ellipse(40, 68, 16, 14, -0.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(88, 68, 16, 14, 0.2, 0, Math.PI * 2); ctx.fill();
    }

    // Blush cheeks
    ctx.fillStyle = 'rgba(245, 154, 167, 0.7)';
    ctx.beginPath(); ctx.ellipse(26, 86, 12, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(102, 86, 12, 7, 0, 0, Math.PI * 2); ctx.fill();

    // Eyes (kept slightly low so forehead LED band sits cleanly above them!)
    ctx.fillStyle = '#1e1815';
    if (avatarId !== 'frog') {
      ctx.beginPath(); ctx.arc(42, 68, 8.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(86, 68, 8.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(45, 65, 3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(89, 65, 3, 0, Math.PI * 2); ctx.fill();
    }

    // Cute nose & smile
    if (avatarId !== 'duck' && avatarId !== 'penguin' && avatarId !== 'pig') {
      ctx.fillStyle = '#2f1e14';
      ctx.beginPath(); ctx.ellipse(64, 84, 7, 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#2f1e14';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(64, 90, 9, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    }
    return canvas;
  }

  function createAnimalRig(THREE, avatarId, teamCode) {
    const pal = getAnimalPalette(avatarId);
    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    root.add(bodyPivot);

    const std = (color, rough = 0.78) =>
      new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.05 });

    const priMat = std(pal.primary);
    const secMat = std(pal.secondary);
    const accMat = std(pal.accent);
    const bellyMat = std(pal.belly);

    // Legs (pivots at hip y=0.44)
    const legL = new THREE.Group();
    legL.position.set(-0.14, 0.44, 0);
    const legMeshL = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.25, 4, 8), priMat);
    legMeshL.position.y = -0.22;
    legMeshL.castShadow = true;
    legL.add(legMeshL);

    const legR = new THREE.Group();
    legR.position.set(0.14, 0.44, 0);
    const legMeshR = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.25, 4, 8), priMat);
    legMeshR.position.y = -0.22;
    legMeshR.castShadow = true;
    legR.add(legMeshR);
    bodyPivot.add(legL, legR);

    // Plush Torso
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.36, 6, 12), priMat);
    torso.position.set(0, 0.80, 0);
    torso.scale.set(1.04, 1.0, 0.90);
    torso.castShadow = true;
    torso.receiveShadow = true;
    bodyPivot.add(torso);

    // Belly patch
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), bellyMat);
    belly.position.set(0, 0.78, 0.19);
    belly.scale.set(0.9, 1.05, 0.45);
    bodyPivot.add(belly);

    // Team scarf/vest accent (visible only in Team mode)
    const teamColor = teamCode === 1 ? '#ef4444' : teamCode === 2 ? '#3b82f6' : null;
    if (teamColor) {
      const scarf = new THREE.Mesh(
        new THREE.TorusGeometry(0.24, 0.065, 8, 18),
        new THREE.MeshStandardMaterial({ color: teamColor, roughness: 0.5, emissive: teamColor, emissiveIntensity: 0.18 }),
      );
      scarf.rotation.x = Math.PI / 2;
      scarf.position.set(0, 1.12, 0);
      bodyPivot.add(scarf);
    }

    // Arms
    const armL = new THREE.Group();
    armL.position.set(-0.34, 1.02, 0);
    const armMeshL = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.28, 4, 8), priMat);
    armMeshL.position.y = -0.18;
    armMeshL.castShadow = true;
    armL.add(armMeshL);

    const armR = new THREE.Group();
    armR.position.set(0.34, 1.02, 0);
    const armMeshR = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.28, 4, 8), priMat);
    armMeshR.position.y = -0.18;
    armMeshR.castShadow = true;
    armR.add(armMeshR);
    bodyPivot.add(armL, armR);

    // Head Group (center at y=1.42 so forehead LED band aligns with STAND_FOREHEAD_Y=1.66!)
    const head = new THREE.Group();
    head.position.set(0, 1.42, 0);
    bodyPivot.add(head);

    const headSphere = new THREE.Mesh(new THREE.SphereGeometry(0.33, 18, 14), priMat);
    headSphere.castShadow = true;
    headSphere.receiveShadow = true;
    head.add(headSphere);

    // Face decal plane on +Z front cheek/eye area
    const faceTex = new THREE.CanvasTexture(createFaceCanvas(avatarId, pal));
    const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.85, transparent: false });
    const facePlane = new THREE.Mesh(new THREE.CircleGeometry(0.24, 16), faceMat);
    facePlane.position.set(0, -0.05, 0.305);
    head.add(facePlane);

    // Species-specific cute ears/snouts/tails
    if (avatarId === 'bunny') {
      [-0.14, 0.14].forEach((x) => {
        const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.36, 4, 8), priMat);
        ear.position.set(x, 0.48, -0.06);
        ear.rotation.z = x < 0 ? 0.12 : -0.12;
        const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.26, 4, 6), accMat);
        inner.position.set(0, 0, 0.045);
        ear.add(inner);
        head.add(ear);
      });
      const tail = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), bellyMat);
      tail.position.set(0, 0.62, -0.27);
      bodyPivot.add(tail);
    } else if (avatarId === 'frog') {
      [-0.19, 0.19].forEach((x) => {
        const bump = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), priMat);
        bump.position.set(x, 0.18, 0.16);
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        eye.position.set(0, 0.01, 0.08);
        const pup = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), new THREE.MeshBasicMaterial({ color: 0x111827 }));
        pup.position.z = 0.048;
        eye.add(pup);
        bump.add(eye);
        head.add(bump);
      });
    } else if (avatarId === 'duck' || avatarId === 'penguin') {
      const beak = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.19), std(avatarId === 'duck' ? '#ff9d2e' : '#f6a623', 0.45));
      beak.position.set(0, -0.12, 0.32);
      head.add(beak);
    } else if (avatarId === 'capybara') {
      const snout = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.22), secMat);
      snout.position.set(0, -0.14, 0.30);
      head.add(snout);
      [-0.26, 0.26].forEach((x) => {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), secMat);
        ear.position.set(x, 0.28, -0.06);
        head.add(ear);
      });
    } else if (avatarId === 'cat' || avatarId === 'fox' || avatarId === 'shiba') {
      [-0.18, 0.18].forEach((x) => {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.26, 4), priMat);
        ear.position.set(x, 0.36, -0.04);
        ear.rotation.z = x < 0 ? 0.22 : -0.22;
        head.add(ear);
      });
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.32, 4, 8), avatarId === 'fox' ? priMat : secMat);
      tail.position.set(0, 0.68, -0.32);
      tail.rotation.x = avatarId === 'shiba' ? 0.55 : 0.95;
      bodyPivot.add(tail);
    } else if (avatarId === 'pig') {
      const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.10, 10), secMat);
      snout.rotation.x = Math.PI / 2;
      snout.position.set(0, -0.12, 0.32);
      head.add(snout);
      [-0.24, 0.24].forEach((x) => {
        const ear = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.15, 0.06), secMat);
        ear.position.set(x, 0.28, -0.02);
        ear.rotation.z = x < 0 ? 0.45 : -0.45;
        head.add(ear);
      });
    } else if (avatarId === 'sheep') {
      [[-0.14, 0.34, -0.04], [0.14, 0.34, -0.04], [0, 0.37, -0.06], [-0.22, 0.24, -0.12], [0.22, 0.24, -0.12]].forEach(([x, y, z]) => {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), bellyMat);
        puff.position.set(x, y, z);
        head.add(puff);
      });
    } else {
      // bear & panda round ears
      [-0.24, 0.24].forEach((x) => {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.10, 8, 8), avatarId === 'panda' ? accMat : priMat);
        ear.position.set(x, 0.31, -0.05);
        head.add(ear);
      });
    }

    // ---- LED Forehead Number Headband (strictly FrontSide on +Z!) ----
    const bandY = avatarId === 'frog' ? 0.32 : 0.24;
    const strap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.305, 0.325, 0.10, 20, 1, true),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.6 }),
    );
    strap.position.set(0, bandY - 0.02, 0);
    head.add(strap);

    const ledCanvas = createLedCanvas();
    const ledTex = new THREE.CanvasTexture(ledCanvas);
    ledTex.needsUpdate = true;
    const ledMat = new THREE.MeshBasicMaterial({
      map: ledTex,
      side: THREE.FrontSide,
    });
    const ledHousing = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.22, 0.05),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.4 }),
    );
    ledHousing.position.set(0, bandY, 0.315);
    head.add(ledHousing);

    const ledScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.19), ledMat);
    ledScreen.position.set(0, bandY, 0.343); // Strictly facing +Z forward!
    head.add(ledScreen);

    // Wrong-guess exposure sonar ring on floor
    const expoRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.78, 24),
      new THREE.MeshBasicMaterial({ color: '#ef4444', side: THREE.DoubleSide, transparent: true, opacity: 0.0, depthWrite: false }),
    );
    expoRing.rotation.x = -Math.PI / 2;
    expoRing.position.y = 0.05;
    root.add(expoRing);

    return {
      root,
      bodyPivot,
      head,
      legL,
      legR,
      armL,
      armR,
      ledCanvas,
      ledTex,
      expoRing,
      avatarId,
      teamCode,
      lastLedKey: '',
      walkPhase: Math.random() * Math.PI * 2,
      curCrouch: 0,
      curProne: 0,
      wantCrouch: false,
      wantProne: false,
      tx: 0, ty: 0, tz: 0, tyaw: 0,
      initialized: false,
    };
  }

  function createFigureMeOut3D(containerEl) {
    let THREE = null;
    let renderer = null;
    let scene = null;
    let camera = null;
    let mapGroup = null;
    let actorsGroup = null;
    let fxGroup = null;
    let zoneMesh = null;
    let mounted = false;
    let rafId = 0;
    let lastTime = 0;
    let currentMapId = null;
    let currentMap = null;
    let latestFrame = null;
    let onFrameTick = null;
    let snapshotCb = null;
    let localPose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, crouch: false, prone: false, zoom: false };
    let curEyeY = STAND_EYE_Y;
    let spectateTargetId = null;
    let spectateMode = 'freecam';

    const rigs = new Map();
    const smokeMeshes = new Map();
    const grenadeMeshes = new Map();
    const crateMeshes = new Map();
    const particles = [];
    const seenFxIds = new Set();
    let neonHalo = null;
    const clouds = [];
    let fountainWater = null;
    let seaTex = null;
    let seaBump = null;
    const fountainDrops = [];
    const petals = [];
    const sailboats = [];
    const flashLights = [];
    const shockwaves = [];
    let GLTFLoaderCtor = null;
    const glbCache = new Map();
    let mapBuildGen = 0;

    // Free Fire Grenade Aim Preview + 1st-Person Handheld Viewmodel + Flight Ribbons
    let aimGrenadeKind = null; // 'smoke' | 'flash' | null
    let aimPreviewGroup = null;
    let aimArcLine = null;
    let aimArcBeads = [];
    let aimLandingGroup = null;
    let aimOuterRing = null;
    let aimInnerRing = null;
    let viewmodelGroup = null;
    let vmBodyMat = null;
    let vmBandMat = null;
    let throwAnimTime = 0;
    const THROW_ANIM_DUR = 0.26;
    const grenadeRibbons = new Map(); // gid -> { line, points[] }
    const ARC_STEPS = 26;

    function initGrenadeVisuals() {
      if (!THREE || !scene || !camera || aimPreviewGroup) return;

      // 3D Parabolic Aim Preview Arc + Landing Zone Rings
      aimPreviewGroup = new THREE.Group();
      aimPreviewGroup.visible = false;
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((ARC_STEPS + 1) * 3), 3));
      const lineMat = new THREE.LineBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.92 });
      aimArcLine = new THREE.Line(lineGeo, lineMat);
      aimPreviewGroup.add(aimArcLine);

      const beadGeo = new THREE.SphereGeometry(0.075, 6, 6);
      const beadMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 });
      aimArcBeads = [];
      for (let i = 0; i < ARC_STEPS; i += 1) {
        const b = new THREE.Mesh(beadGeo, beadMat);
        aimPreviewGroup.add(b);
        aimArcBeads.push(b);
      }

      aimLandingGroup = new THREE.Group();
      aimOuterRing = new THREE.Mesh(
        new THREE.RingGeometry(0.92, 1.0, 48),
        new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide, transparent: true, opacity: 0.62, depthWrite: false }),
      );
      aimOuterRing.rotation.x = -Math.PI / 2;
      aimInnerRing = new THREE.Mesh(
        new THREE.RingGeometry(0.35, 0.58, 32),
        new THREE.MeshBasicMaterial({ color: '#facc15', side: THREE.DoubleSide, transparent: true, opacity: 0.92, depthWrite: false }),
      );
      aimInnerRing.rotation.x = -Math.PI / 2;
      aimLandingGroup.add(aimOuterRing, aimInnerRing);
      aimPreviewGroup.add(aimLandingGroup);
      scene.add(aimPreviewGroup);

      // 1st-Person Handheld Grenade Viewmodel attached to camera
      viewmodelGroup = new THREE.Group();
      viewmodelGroup.visible = false;
      vmBodyMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.35, metalness: 0.3 });
      vmBandMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.16, 14), vmBodyMat);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.036, 14), vmBandMat);
      band.position.y = 0.025;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 0.04, 10), new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.6, roughness: 0.3 }));
      cap.position.y = 0.095;
      const spoon = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.12, 0.012), new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.8, roughness: 0.2 }));
      spoon.position.set(0.058, 0.03, 0);
      const pinRing = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.004, 6, 14), new THREE.MeshBasicMaterial({ color: '#fde047' }));
      pinRing.position.set(-0.042, 0.09, 0.02);
      viewmodelGroup.add(body, band, cap, spoon, pinRing);
      viewmodelGroup.position.set(0.32, -0.25, -0.56);
      viewmodelGroup.rotation.set(0.18, -0.25, 0.15);
      camera.add(viewmodelGroup);
      scene.add(camera);
    }

    function updateGrenadeAimPreview(nowMs) {
      if (!aimPreviewGroup || !currentMap) return;
      const me = latestFrame && latestFrame.me;
      const showAim = Boolean(aimGrenadeKind && me && me.alive && !localPose.zoom);
      aimPreviewGroup.visible = showAim;

      if (showAim) {
        const isSmoke = aimGrenadeKind === 'smoke';
        const mainColor = isSmoke ? '#38bdf8' : '#facc15';
        const outerR = isSmoke ? 4.6 : 3.4;
        aimArcLine.material.color.set(mainColor);
        aimOuterRing.material.color.set(mainColor);
        aimInnerRing.material.color.set(isSmoke ? '#e0f2fe' : '#fef08a');
        aimOuterRing.scale.setScalar(outerR);

        const eyeY = localPose.y + curEyeY;
        const cp = Math.cos(localPose.pitch);
        const dx = Math.sin(localPose.yaw) * cp;
        const dy = Math.sin(localPose.pitch);
        const dz = Math.cos(localPose.yaw) * cp;
        const mapApi = typeof window !== 'undefined' ? window.FigureMeOutMaps : null;
        const speed = 14.0;
        const grav = -18.0;
        const fuseSec = isSmoke ? 1.15 : 1.25;
        const stepDt = fuseSec / ARC_STEPS;

        let px = localPose.x + dx * 0.55;
        let py = eyeY - 0.1;
        let pz = localPose.z + dz * 0.55;
        let vx = dx * speed;
        let vy = Math.max(2.2, dy * speed + 3.2);
        let vz = dz * speed;

        const posArr = aimArcLine.geometry.attributes.position.array;
        posArr[0] = px; posArr[1] = py; posArr[2] = pz;

        for (let i = 1; i <= ARC_STEPS; i += 1) {
          vy += grav * stepDt;
          const nx = px + vx * stepDt;
          const nz = pz + vz * stepDt;
          const ny = py + vy * stepDt;
          if (mapApi) {
            const mr = mapApi.resolveMovement(currentMap, px, Math.max(0, py), pz, nx - px, nz - pz, 0.14, 0.25);
            if (mr.blocked) { vx *= -0.35; vz *= -0.35; }
            px = mr.x; pz = mr.z;
            const gY = mapApi.getGroundHeightAt(currentMap, px, pz, Math.max(0, py));
            if (ny <= gY + 0.1) {
              py = gY + 0.1;
              vy = Math.abs(vy) > 1.2 ? Math.abs(vy) * 0.35 : 0;
              vx *= 0.72; vz *= 0.72;
            } else {
              py = ny;
            }
          } else {
            px = nx; py = Math.max(0.1, ny); pz = nz;
          }
          posArr[i * 3] = px; posArr[i * 3 + 1] = py; posArr[i * 3 + 2] = pz;
          aimArcBeads[i - 1].position.set(px, py, pz);
          aimArcBeads[i - 1].material.color.set(isSmoke ? '#e0f2fe' : '#fef08a');
        }
        aimArcLine.geometry.attributes.position.needsUpdate = true;

        const landY = mapApi ? mapApi.getGroundHeightAt(currentMap, px, pz, Math.max(0, py)) : 0;
        aimLandingGroup.position.set(px, landY + 0.08, pz);
        const pulse = 1 + 0.18 * Math.sin(nowMs * 0.012);
        aimInnerRing.scale.setScalar(pulse);
      }

      // Handheld 1st-person grenade viewmodel (pin-pull tremble & whip-throw sweep!)
      if (!viewmodelGroup) return;
      if (throwAnimTime > 0) {
        viewmodelGroup.visible = true;
        const p = 1 - throwAnimTime / THROW_ANIM_DUR;
        if (p < 0.35) {
          const w = p / 0.35;
          viewmodelGroup.position.set(0.32 + w * 0.08, -0.25 + w * 0.16, -0.56 + w * 0.10);
          viewmodelGroup.rotation.set(0.18 + w * 0.9, -0.25, 0.15);
        } else {
          const w = (p - 0.35) / 0.65;
          viewmodelGroup.position.set(0.40 - w * 0.55, -0.09 + w * 0.05, -0.46 - w * 0.72);
          viewmodelGroup.rotation.set(1.08 - w * 2.4, -0.25, 0.15);
        }
      } else if (showAim) {
        viewmodelGroup.visible = true;
        const jitterX = Math.sin(nowMs * 0.055) * 0.005;
        const jitterY = Math.cos(nowMs * 0.048) * 0.005;
        viewmodelGroup.position.set(0.32 + jitterX, -0.24 + jitterY, -0.56);
        viewmodelGroup.rotation.set(0.18, -0.25, 0.15);
      } else {
        viewmodelGroup.visible = false;
      }
    }

    function spawnBounceSparks(x, y, z, kind) {
      const col = kind === 'smoke' ? '#e2e8f0' : '#fef08a';
      const geo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
      const mat = new THREE.MeshBasicMaterial({ color: col });
      for (let i = 0; i < 6; i += 1) {
        const sp = new THREE.Mesh(geo, mat);
        sp.position.set(x, y, z);
        const ang = Math.random() * Math.PI * 2;
        fxGroup.add(sp);
        particles.push({ mesh: sp, vx: Math.cos(ang) * 2.8, vy: 1.5 + Math.random() * 2.2, vz: Math.sin(ang) * 2.8, life: 0.28, maxLife: 0.28 });
      }
    }

    async function loadGlbTemplate(url) {
      if (glbCache.has(url)) return glbCache.get(url);
      if (!GLTFLoaderCtor) {
        const mod = await import('three/addons/loaders/GLTFLoader.js');
        GLTFLoaderCtor = mod.GLTFLoader;
      }
      const loader = new GLTFLoaderCtor();
      const gltf = await loader.loadAsync(url);
      const root = gltf.scene;
      root.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      const box = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const wrap = new THREE.Group();
      root.position.set(-center.x, -box.min.y, -center.z);
      wrap.add(root);
      const entry = { wrap, size };
      glbCache.set(url, entry);
      return entry;
    }

    async function populateSantoriniGlbProps(gen, glbGroup, placeholderRefs) {
      const base = '/assets/models/santorini/';
      const place = async (file, x, y, z, targetHeight, yaw = 0, targetWidth = 0) => {
        try {
          const tpl = await loadGlbTemplate(base + file);
          if (gen !== mapBuildGen || !glbGroup) return null;
          const clone = tpl.wrap.clone(true);
          let s = 1;
          if (targetWidth > 0 && tpl.size.x > 0.01) s = targetWidth / Math.max(tpl.size.x, tpl.size.z);
          else if (targetHeight > 0 && tpl.size.y > 0.01) s = targetHeight / tpl.size.y;
          clone.scale.setScalar(s);
          clone.position.set(x, y, z);
          clone.rotation.y = yaw;
          glbGroup.add(clone);
          return clone;
        } catch {
          return null;
        }
      };

      // Center two-tier stone fountain
      const ftn = await place('fountain.glb', 0, 0.02, 0, 0, 0, 4.4);
      if (ftn && placeholderRefs.fountain) {
        placeholderRefs.fountain.visible = false;
      }

      // 4 market stalls replacing placeholder cafe awnings (facing center plaza!)
      const stallCoords = [
        [-6.6, -6.6, Math.PI * 0.25],
        [6.6, -6.6, -Math.PI * 0.25],
        [-6.6, 6.6, Math.PI * 0.75],
        [6.6, 6.6, -Math.PI * 0.75],
      ];
      const stallPromises = stallCoords.map(([sx, sz, sy]) => place('market_stall.glb', sx, 0, sz, 0, sy, 3.1));
      const loadedStalls = await Promise.all(stallPromises);
      loadedStalls.forEach((st, i) => {
        if (st && placeholderRefs.stalls[i]) placeholderRefs.stalls[i].visible = false;
      });

      // 8 ornate iron plaza lamps around plaza & terrace
      const lampCoords = [
        [-4.4, 0, -4.4], [4.4, 0, -4.4], [-4.4, 0, 4.4], [4.4, 0, 4.4],
        [-11.2, 0, -8.5], [-11.2, 0, 8.5],
        [10.2, 2.0, -4.4], [10.2, 2.0, 4.4],
      ];
      await Promise.all(lampCoords.map(([lx, ly, lz]) => place('plaza_lamp.glb', lx, ly, lz, 3.4, 0)));

      // 6 plaza benches & 6 carved stone planters along safe perimeter spots
      const benchCoords = [
        [-9.2, 0, -14.8, 0], [9.2, 0, -14.8, 0],
        [-9.2, 0, 14.8, Math.PI], [9.2, 0, 14.8, Math.PI],
        [-20.6, 0, -10.0, Math.PI / 2], [-20.6, 0, 10.0, Math.PI / 2],
      ];
      await Promise.all(benchCoords.map(([bx, by, bz, yaw]) => place('gallery_bench.glb', bx, by, bz, 0.62, yaw)));

      const planterCoords = [
        [-3.4, 0, -14.2], [3.4, 0, -14.2], [-3.4, 0, 14.2], [3.4, 0, 14.2],
        [15.8, 2.0, -4.2], [15.8, 2.0, 4.2],
      ];
      await Promise.all(planterCoords.map(([px, py, pz]) => place('planter.glb', px, py, pz, 1.30, 0)));

      // Mediterranean village skyline OUTSIDE perimeter walls!
      const shopSpots = [
        ['shop_a.glb', -27.5, -14, Math.PI / 2],
        ['shop_b.glb', -27.5, 0, Math.PI / 2],
        ['shop_a.glb', -27.5, 14, Math.PI / 2],
        ['shop_b.glb', 27.5, -14, -Math.PI / 2],
        ['shop_a.glb', 27.5, 14, -Math.PI / 2],
        ['shop_b.glb', -14, -27.5, 0],
        ['shop_a.glb', 0, -27.5, 0],
        ['shop_b.glb', 14, -27.5, 0],
        ['shop_a.glb', -14, 27.5, Math.PI],
        ['shop_b.glb', 14, 27.5, Math.PI],
      ];
      await Promise.all(shopSpots.map(([f, x, z, yaw]) => place(f, x, -0.35, z, 7.6, yaw)));
    }

    function createAwningTexture() {
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      for (let i = 0; i < 8; i += 1) {
        ctx.fillStyle = i % 2 === 0 ? '#0284c7' : '#ffffff';
        ctx.fillRect(i * 16, 0, 16, 128);
      }
      return new THREE.CanvasTexture(canvas);
    }

    function disposeGroup(group) {
      if (!group) return;
      group.traverse((obj) => {
        if (obj.geometry && typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            if (m.map && typeof m.map.dispose === 'function') m.map.dispose();
            if (typeof m.dispose === 'function') m.dispose();
          });
        }
      });
      while (group.children.length > 0) group.remove(group.children[0]);
    }

    function buildMapGeometry(map) {
      mapBuildGen += 1;
      const myGen = mapBuildGen;
      disposeGroup(mapGroup);
      neonHalo = null;
      clouds.length = 0;
      fountainDrops.length = 0;
      petals.length = 0;
      sailboats.length = 0;
      fountainWater = null;
      seaTex = null;
      seaBump = null;

      scene.background = new THREE.Color(map.skyColor);
      scene.fog = new THREE.Fog(map.fogColor, map.id === 'santorini' ? 34 : 24, map.id === 'santorini' ? 140 : 96);

      // Hemisphere bounce light + Warm golden directional sun
      const hemiSky = map.id === 'santorini' ? '#7dd3fc' : map.isNight ? '#334155' : '#e0f2fe';
      const hemiGround = map.id === 'santorini' ? '#d6b895' : map.isNight ? '#0f172a' : '#78716c';
      const hemi = new THREE.HemisphereLight(hemiSky, hemiGround, map.id === 'santorini' ? 0.98 : 0.72);
      const sun = new THREE.DirectionalLight(map.id === 'santorini' ? '#fff4d6' : map.sunHex, map.id === 'santorini' ? 1.48 : map.sunIntensity);
      sun.position.set(18, 30, 16);
      sun.castShadow = true;
      const isCoarse = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      const shadowSize = isCoarse ? 1024 : 2048;
      sun.shadow.mapSize.set(shadowSize, shadowSize);
      sun.shadow.bias = -0.0005;
      sun.shadow.camera.left = -28;
      sun.shadow.camera.right = 28;
      sun.shadow.camera.top = 28;
      sun.shadow.camera.bottom = -28;
      mapGroup.add(hemi, sun);

      if (map.isNight) {
        const cyanLight = new THREE.PointLight('#22d3ee', 2.4, 30);
        cyanLight.position.set(0, 6, 0);
        const pinkLight = new THREE.PointLight('#ec4899', 1.6, 24);
        pinkLight.position.set(-12, 4, -12);
        const blueLight = new THREE.PointLight('#6366f1', 1.6, 24);
        blueLight.position.set(12, 4, 12);
        mapGroup.add(cyanLight, pinkLight, blueLight);
      }

      // Floor with procedural Bump Map!
      const floorTex = createFloorTexture(THREE, map);
      floorTex.colorSpace = THREE.SRGBColorSpace;
      const floorBump = createBumpTexture(THREE, map.id === 'santorini' ? 'floor_santorini' : 'stone');
      floorBump.repeat.set(11, 11);
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(map.width, map.depth),
        new THREE.MeshStandardMaterial({
          map: floorTex,
          bumpMap: floorBump,
          bumpScale: map.id === 'santorini' ? 0.045 : 0.025,
          roughness: map.id === 'santorini' ? 0.78 : 0.88,
        }),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.receiveShadow = true;
      mapGroup.add(floor);

      // Perimeter walls (low coastal balustrade on Santorini so Aegean Sea shines around!)
      const hw = map.width / 2;
      const hd = map.depth / 2;
      const wallH = map.id === 'santorini' ? 1.55 : 3.8;
      const wallMat = new THREE.MeshStandardMaterial({ color: map.id === 'santorini' ? '#f8fafc' : map.wallColor, roughness: 0.8 });
      const walls = [
        [0, wallH / 2, -hd - 0.3, map.width + 1.2, wallH, 0.6],
        [0, wallH / 2, hd + 0.3, map.width + 1.2, wallH, 0.6],
        [-hw - 0.3, wallH / 2, 0, 0.6, wallH, map.depth + 1.2],
        [hw + 0.3, wallH / 2, 0, 0.6, wallH, map.depth + 1.2],
      ];
      walls.forEach(([x, y, z, w, h, d]) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
        m.position.set(x, y, z);
        m.receiveShadow = true;
        mapGroup.add(m);
      });

      const placeholderRefs = { fountain: null, stalls: [] };
      let glbGroup = null;

      if (map.id === 'santorini') {
        glbGroup = new THREE.Group();
        mapGroup.add(glbGroup);

        // Gradient Sky Dome + Glowing Sun Orb
        const skyDome = new THREE.Mesh(
          new THREE.SphereGeometry(165, 24, 16),
          new THREE.MeshBasicMaterial({ map: createSkyDomeTexture(THREE), side: THREE.BackSide, fog: false }),
        );
        mapGroup.add(skyDome);

        const sunOrb = new THREE.Mesh(
          new THREE.SphereGeometry(6.5, 14, 12),
          new THREE.MeshBasicMaterial({ color: '#fef9c3', fog: false }),
        );
        sunOrb.position.set(62, 78, 52);
        mapGroup.add(sunOrb);

        // Coastal balustrade pillars + blue coping trim
        const trimMat = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.42 });
        const postGeo = new THREE.BoxGeometry(0.95, wallH + 0.55, 0.95);
        for (let i = -hw; i <= hw; i += 7.6) {
          [[i, -hd - 0.3], [i, hd + 0.3], [-hw - 0.3, i], [hw + 0.3, i]].forEach(([px, pz]) => {
            const p = new THREE.Mesh(postGeo, wallMat);
            p.position.set(px, (wallH + 0.55) / 2, pz);
            p.castShadow = true;
            mapGroup.add(p);
          });
        }
        [[0, wallH + 0.08, -hd - 0.3, map.width + 1.4, 0.16, 0.72], [0, wallH + 0.08, hd + 0.3, map.width + 1.4, 0.16, 0.72], [-hw - 0.3, wallH + 0.08, 0, 0.72, 0.16, map.depth + 1.4], [hw + 0.3, wallH + 0.08, 0, 0.72, 0.16, map.depth + 1.4]].forEach(([x, y, z, w, h, d]) => {
          const t = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), trimMat);
          t.position.set(x, y, z);
          mapGroup.add(t);
        });

        // Animated sparkling Aegean Sea with scrolling ripples & bump map!
        seaTex = createSeaColorTexture(THREE);
        seaBump = createBumpTexture(THREE, 'sea');
        seaBump.repeat.set(14, 14);
        const sea = new THREE.Mesh(
          new THREE.PlaneGeometry(260, 260),
          new THREE.MeshStandardMaterial({
            map: seaTex,
            bumpMap: seaBump,
            bumpScale: 0.12,
            roughness: 0.16,
            metalness: 0.32,
          }),
        );
        sea.rotation.x = -Math.PI / 2;
        sea.position.y = -0.35;
        mapGroup.add(sea);

        // Coastal stone quay aprons underneath the village shops
        const quayMat = new THREE.MeshStandardMaterial({ color: '#e7e0d2', roughness: 0.85 });
        [[0, -0.18, -28.5, 62, 0.36, 12], [0, -0.18, 28.5, 62, 0.36, 12], [-28.5, -0.18, 0, 12, 0.36, 62], [28.5, -0.18, 0, 12, 0.36, 62]].forEach(([x, y, z, w, h, d]) => {
          const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), quayMat);
          q.position.set(x, y, z);
          q.receiveShadow = true;
          mapGroup.add(q);
        });

        // 3 bobbing sailboats gliding gently on the distant Aegean sea
        const hullMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 });
        const sailMat = new THREE.MeshStandardMaterial({ color: '#ffffff', side: THREE.DoubleSide, roughness: 0.6 });
        const stripeMat = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.5 });
        [[-44, -18, 0.4], [46, 22, -1.1], [24, -46, 2.2]].forEach(([sx, sz, sy], idx) => {
          const boat = new THREE.Group();
          const hull = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.7, 5.2), hullMat);
          hull.position.y = 0.2;
          const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.22, 5.26), stripeMat);
          stripe.position.y = 0.36;
          const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4.6, 6), new THREE.MeshStandardMaterial({ color: '#92400e' }));
          mast.position.y = 2.6;
          const sail = new THREE.Mesh(new THREE.ConeGeometry(1.7, 3.8, 3), sailMat);
          sail.position.set(0, 2.9, 0.6);
          sail.scale.set(0.14, 1, 1);
          boat.add(hull, stripe, mast, sail);
          boat.position.set(sx, -0.1, sz);
          boat.rotation.y = sy;
          boat.userData = { baseY: -0.1, phase: idx * 2.1, baseRotZ: 0 };
          mapGroup.add(boat);
          sailboats.push(boat);
        });

        // Distant sunlit coastal hills / islands
        const hillMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.9 });
        const domeMat = new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.35 });
        [[-58, -46, 20, 14], [64, -42, 22, 16], [56, 58, 18, 13], [-54, 54, 17, 12]].forEach(([hx, hz, r, h]) => {
          const hill = new THREE.Mesh(new THREE.ConeGeometry(r, h, 8), hillMat);
          hill.position.set(hx, h / 2 - 1, hz);
          mapGroup.add(hill);
          const d = new THREE.Mesh(new THREE.SphereGeometry(2.8, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
          d.position.set(hx, h - 1.2, hz);
          mapGroup.add(d);
        });

        // Drifting fluffy white clouds
        const cloudMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.92, fog: false });
        for (let i = 0; i < 8; i += 1) {
          const cg = new THREE.Group();
          for (let j = 0; j < 3; j += 1) {
            const puff = new THREE.Mesh(new THREE.SphereGeometry(2.4 + (j === 1 ? 1.0 : 0), 8, 7), cloudMat);
            puff.position.set((j - 1) * 2.4, (j === 1 ? 0.55 : 0), 0);
            puff.scale.set(1.35, 0.55, 0.9);
            cg.add(puff);
          }
          cg.position.set(-48 + i * 14, 21 + (i % 3) * 4.5, -42 + (i % 4) * 24);
          cg.userData = { speed: 0.52 + (i % 3) * 0.25 };
          mapGroup.add(cg);
          clouds.push(cg);
        }

        // Animated turquoise fountain water plane + 24 sparkling water spray drops!
        fountainWater = new THREE.Mesh(
          new THREE.PlaneGeometry(5.6, 5.6),
          new THREE.MeshStandardMaterial({ color: '#22d3ee', emissive: '#0891b2', emissiveIntensity: 0.28, roughness: 0.1, metalness: 0.25 }),
        );
        fountainWater.rotation.x = -Math.PI / 2;
        fountainWater.position.set(0, 0.72, 0);
        mapGroup.add(fountainWater);

        const dropGeo = new THREE.SphereGeometry(0.085, 6, 6);
        const dropMat = new THREE.MeshBasicMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.85 });
        for (let i = 0; i < 24; i += 1) {
          const d = new THREE.Mesh(dropGeo, dropMat);
          const ang = (i / 24) * Math.PI * 2;
          mapGroup.add(d);
          fountainDrops.push({ mesh: d, ang, t: Math.random(), spd: 0.75 + Math.random() * 0.35, radius: 1.15 + Math.random() * 0.7 });
        }

        // 26 drifting pink bougainvillea petals floating lazily in the sunlit breeze!
        const petalGeo = new THREE.PlaneGeometry(0.16, 0.11);
        const petalMat = new THREE.MeshBasicMaterial({ color: '#f472b6', side: THREE.DoubleSide, transparent: true, opacity: 0.88 });
        for (let i = 0; i < 26; i += 1) {
          const p = new THREE.Mesh(petalGeo, petalMat);
          p.position.set((Math.random() - 0.5) * 40, 1.5 + Math.random() * 5.0, (Math.random() - 0.5) * 40);
          p.userData = { speedX: 0.7 + Math.random() * 0.7, speedY: 0.3 + Math.random() * 0.35, phase: Math.random() * 6.28 };
          mapGroup.add(p);
          petals.push(p);
        }

        // Wooden pergola beams over West Antiquities Gallery
        const beamMat = new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.82 });
        for (let z = -6.5; z <= 6.5; z += 2.6) {
          const beam = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.22, 0.26), beamMat);
          beam.position.set(-15.15, 3.92, z);
          beam.castShadow = true;
          mapGroup.add(beam);
        }
        [-12.5, -17.8].forEach((x) => {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.3, 14.2), beamMat);
          rail.position.set(x, 4.1, 0);
          rail.castShadow = true;
          mapGroup.add(rail);
        });
      }

      // Map colliders
      const texCache = new Map();
      for (const c of map.colliders || []) {
        if (c.noMesh) continue;
        const key = `${c.kind}:${c.color}`;
        let tex = texCache.get(key);
        if (!tex) {
          tex = createBoxTexture(THREE, c.kind, c.color);
          texCache.set(key, tex);
        }
        const isNeon = map.isNight && (c.kind === 'neon_pillar' || c.kind === 'neon_spire');
        const mat = new THREE.MeshStandardMaterial({
          map: tex,
          bumpMap: createBumpTexture(THREE, c.kind),
          bumpScale: 0.035,
          roughness: isNeon ? 0.3 : 0.70,
          emissive: isNeon ? new THREE.Color(c.color) : new THREE.Color(0x000000),
          emissiveIntensity: isNeon ? 0.55 : 0,
        });

        if (c.ramp) {
          // Sloped wedge ramp mesh + stone step ridges & side curbs
          const slopeLen = (c.ramp === 'north' || c.ramp === 'south') ? c.d : c.w;
          const angle = Math.atan2(c.h, slopeLen);
          const diagLen = Math.hypot(slopeLen, c.h);
          const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(
              (c.ramp === 'east' || c.ramp === 'west') ? diagLen : c.w,
              0.24,
              (c.ramp === 'north' || c.ramp === 'south') ? diagLen : c.d,
            ),
            mat,
          );
          mesh.position.set(c.x, c.y + c.h / 2 - 0.1, c.z);
          if (c.ramp === 'north') mesh.rotation.x = -angle;
          else if (c.ramp === 'south') mesh.rotation.x = angle;
          else if (c.ramp === 'west') mesh.rotation.z = angle;
          else if (c.ramp === 'east') mesh.rotation.z = -angle;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mapGroup.add(mesh);

          if (map.id === 'santorini') {
            const stepMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.72 });
            for (let s = 1; s < 6; s += 1) {
              const t = s / 6;
              const sz = c.ramp === 'north' ? (c.z - c.d / 2 + t * c.d) : (c.z + c.d / 2 - t * c.d);
              const step = new THREE.Mesh(new THREE.BoxGeometry(c.w + 0.08, 0.12, 0.24), stepMat);
              step.position.set(c.x, c.y + t * c.h, sz);
              mapGroup.add(step);
            }
          }
        } else if (map.id === 'santorini' && c.kind === 'marble_pillar') {
          // True fluted cylindrical marble column with plinth base & capital!
          const colGroup = new THREE.Group();
          const colMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', bumpMap: createBumpTexture(THREE, 'marble_pillar'), bumpScale: 0.04, roughness: 0.42 });
          const base = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.36, 1.12), colMat);
          base.position.y = 0.18;
          const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, c.h - 0.72, 16), colMat);
          shaft.position.y = c.h / 2;
          const cap = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.36, 1.16), colMat);
          cap.position.y = c.h - 0.18;
          [base, shaft, cap].forEach((part) => { part.castShadow = true; part.receiveShadow = true; colGroup.add(part); });
          colGroup.position.set(c.x, c.y, c.z);
          mapGroup.add(colGroup);
        } else {
          const mesh = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.h, c.d), mat);
          mesh.position.set(c.x, c.y + c.h / 2, c.z);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mapGroup.add(mesh);

          if (map.id === 'santorini' && c.kind === 'fountain_spire') {
            placeholderRefs.fountain = mesh;
          }

          // Multi-layer architectural details for Santorini
          if (map.id === 'santorini') {
            if (c.kind === 'bell_tower') {
              // Dark recessed arched bell openings on all 4 sides + golden bell inside + blue dome + molding!
              const archMat = new THREE.MeshStandardMaterial({ color: '#0f2942', roughness: 0.9 });
              [[0, 0, c.d / 2 + 0.02, 1.5, 2.2, 0.08], [0, 0, -c.d / 2 - 0.02, 1.5, 2.2, 0.08], [c.w / 2 + 0.02, 0, 0, 0.08, 2.2, 1.5], [-c.w / 2 - 0.02, 0, 0, 0.08, 2.2, 1.5]].forEach(([ox, _oy, oz, aw, ah, ad]) => {
                const opening = new THREE.Mesh(new THREE.BoxGeometry(aw, ah, ad), archMat);
                opening.position.set(c.x + ox, c.h - 1.6, c.z + oz);
                mapGroup.add(opening);
              });
              const cornice = new THREE.Mesh(new THREE.BoxGeometry(c.w + 0.45, 0.35, c.d + 0.45), new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.5 }));
              cornice.position.set(c.x, c.h - 0.05, c.z);
              mapGroup.add(cornice);
              const dome = new THREE.Mesh(
                new THREE.SphereGeometry(2.05, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
                new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.22, metalness: 0.14 }),
              );
              dome.position.set(c.x, c.h + 0.05, c.z);
              dome.castShadow = true;
              mapGroup.add(dome);
              const finial = new THREE.Mesh(
                new THREE.CylinderGeometry(0.08, 0.12, 1.15, 8),
                new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.78, roughness: 0.22 }),
              );
              finial.position.set(c.x, c.h + 2.55, c.z);
              mapGroup.add(finial);
            } else if (c.kind === 'cafe_stall') {
              const stallWrap = new THREE.Group();
              const awningTex = createAwningTexture();
              const awning = new THREE.Mesh(
                new THREE.BoxGeometry(c.w + 0.7, 0.14, c.d + 1.1),
                new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.65 }),
              );
              awning.position.set(c.x, 2.75, c.z);
              awning.rotation.x = 0.18;
              stallWrap.add(awning);
              [-c.w / 2 + 0.1, c.w / 2 - 0.1].forEach((ox) => {
                const post = new THREE.Mesh(
                  new THREE.CylinderGeometry(0.05, 0.05, 1.55, 6),
                  new THREE.MeshStandardMaterial({ color: '#0284c7' }),
                );
                post.position.set(c.x + ox, 2.0, c.z);
                stallWrap.add(post);
              });
              mapGroup.add(stallWrap);
              placeholderRefs.stalls.push(stallWrap);
            } else if (c.kind === 'planter_med') {
              const leafMat = new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.85 });
              const flowerMat = new THREE.MeshStandardMaterial({ color: '#ec4899', roughness: 0.65 });
              const count = Math.max(2, Math.floor(Math.max(c.w, c.d) / 1.2));
              for (let k = 0; k < count; k += 1) {
                const t = count === 1 ? 0 : (k / (count - 1) - 0.5) * (Math.max(c.w, c.d) - 0.9);
                const bx = c.w >= c.d ? c.x + t : c.x;
                const bz = c.d > c.w ? c.z + t : c.z;
                const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 0), leafMat);
                bush.position.set(bx, c.h + 0.25, bz);
                mapGroup.add(bush);
                const bloom = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), flowerMat);
                bloom.position.set(bx + (k % 2 ? 0.14 : -0.14), c.h + 0.52, bz);
                mapGroup.add(bloom);
              }
            } else if (c.kind === 'pedestal') {
              const bust = new THREE.Mesh(
                new THREE.DodecahedronGeometry(0.32, 0),
                new THREE.MeshStandardMaterial({ color: '#fbbf24', metalness: 0.55, roughness: 0.3 }),
              );
              bust.position.set(c.x, c.h + 0.42, c.z);
              mapGroup.add(bust);
            }
          }
        }
      }

      if (map.id === 'santorini' && glbGroup) {
        populateSantoriniGlbProps(myGen, glbGroup, placeholderRefs);
      }

      if (map.id === 'plaza') {
        neonHalo = new THREE.Mesh(
          new THREE.TorusGeometry(2.6, 0.12, 8, 32),
          new THREE.MeshBasicMaterial({ color: '#38bdf8' }),
        );
        neonHalo.rotation.x = Math.PI / 2;
        neonHalo.position.set(0, 4.7, 0);
        mapGroup.add(neonHalo);
      }
    }

    function spawnVoxelBurst(x, y, z, colorHex) {
      const geo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
      const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.4 });
      for (let i = 0; i < 16; i += 1) {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        const ang = Math.random() * Math.PI * 2;
        const spd = 2.5 + Math.random() * 4.5;
        fxGroup.add(m);
        particles.push({
          mesh: m,
          vx: Math.cos(ang) * spd,
          vy: 2.5 + Math.random() * 4.5,
          vz: Math.sin(ang) * spd,
          life: 0.9 + Math.random() * 0.4,
          maxLife: 1.3,
        });
      }
    }

    function spawnCameraFlash(x, y, z) {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(0.45, 10, 8),
        new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95 }),
      );
      m.position.set(x, y, z);
      fxGroup.add(m);
      particles.push({ mesh: m, vx: 0, vy: 0, vz: 0, life: 0.18, maxLife: 0.18, isFlash: true });
    }

    function spawnSmokeBurst(x, y, z) {
      const mat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 1.0, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
      const geo = new THREE.DodecahedronGeometry(0.65, 0);
      for (let i = 0; i < 12; i += 1) {
        const m = new THREE.Mesh(geo, mat.clone());
        m.position.set(x, y + 0.4, z);
        const ang = (i / 12) * Math.PI * 2;
        fxGroup.add(m);
        particles.push({
          mesh: m,
          vx: Math.cos(ang) * (2.5 + Math.random() * 2.5),
          vy: 1.8 + Math.random() * 2.4,
          vz: Math.sin(ang) * (2.5 + Math.random() * 2.5),
          life: 0.85 + Math.random() * 0.4,
          maxLife: 1.25,
          isSmokePuff: true,
        });
      }
    }

    function spawnFlashExplosion(x, y, z) {
      const core = new THREE.Mesh(
        new THREE.SphereGeometry(1.1, 14, 12),
        new THREE.MeshBasicMaterial({ color: '#fffbeb', transparent: true, opacity: 1.0 }),
      );
      core.position.set(x, y, z);
      fxGroup.add(core);
      particles.push({ mesh: core, vx: 0, vy: 0, vz: 0, life: 0.36, maxLife: 0.36, isFlash: true });

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.4, 0.85, 32),
        new THREE.MeshBasicMaterial({ color: '#fde047', side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, Math.max(0.08, y - 0.15), z);
      fxGroup.add(ring);
      shockwaves.push({ mesh: ring, life: 0.55, maxLife: 0.55, maxScale: 10.5 });

      const sparkGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
      const sparkMat = new THREE.MeshBasicMaterial({ color: '#fef08a' });
      for (let i = 0; i < 18; i += 1) {
        const sp = new THREE.Mesh(sparkGeo, sparkMat);
        sp.position.set(x, y, z);
        const ang = Math.random() * Math.PI * 2;
        const spd = 4.5 + Math.random() * 6.5;
        fxGroup.add(sp);
        particles.push({ mesh: sp, vx: Math.cos(ang) * spd, vy: 2.0 + Math.random() * 5.0, vz: Math.sin(ang) * spd, life: 0.48 + Math.random() * 0.25, maxLife: 0.72 });
      }

      const pl = new THREE.PointLight('#fffbeb', 9, 24);
      pl.position.set(x, y + 0.6, z);
      fxGroup.add(pl);
      flashLights.push({ light: pl, life: 0.42, maxLife: 0.42, maxIntensity: 9 });
    }

    function spawnForceSpinRing(x, y, z) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.15, 0.09, 8, 28),
        new THREE.MeshBasicMaterial({ color: '#f97316', transparent: true, opacity: 0.95 }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(x, y, z);
      fxGroup.add(ring);
      shockwaves.push({ mesh: ring, life: 0.9, maxLife: 0.9, maxScale: 2.8 });
    }

    function handleResize() {
      if (!renderer || !camera || !containerEl) return;
      const w = containerEl.clientWidth || window.innerWidth;
      const h = containerEl.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    }

    function animate(nowMs) {
      if (!mounted) return;
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - (lastTime || nowMs)) / 1000));
      lastTime = nowMs;

      if (onFrameTick) onFrameTick(dt);

      // Update camera (1st-person alive OR spectator follow)
      const me = latestFrame && latestFrame.me;
      const targetFov = localPose.zoom ? 22 : 68;
      if (Math.abs(camera.fov - targetFov) > 0.2) {
        camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 14);
        camera.updateProjectionMatrix();
      }

      if (me && !me.alive && spectateMode === 'follow' && spectateTargetId && rigs.has(spectateTargetId)) {
        const rig = rigs.get(spectateTargetId);
        const sy = rig.tyaw;
        const backX = rig.tx - Math.sin(sy) * 4.4;
        const backZ = rig.tz - Math.cos(sy) * 4.4;
        camera.position.set(backX, rig.ty + 2.8, backZ);
        camera.lookAt(rig.tx, rig.ty + 1.3, rig.tz);
      } else if (me && !me.alive && localPose.freeCam) {
        camera.position.set(localPose.x, localPose.y, localPose.z);
        const cp = Math.cos(localPose.pitch);
        camera.lookAt(
          localPose.x + Math.sin(localPose.yaw) * cp * 10,
          localPose.y + Math.sin(localPose.pitch) * 10,
          localPose.z + Math.cos(localPose.yaw) * cp * 10,
        );
      } else {
        const targetEyeY = localPose.prone ? PRONE_EYE_Y : localPose.crouch ? CROUCH_EYE_Y : STAND_EYE_Y;
        curEyeY += (targetEyeY - curEyeY) * Math.min(1, dt * 14);
        camera.position.set(localPose.x, localPose.y + curEyeY, localPose.z);
        const cp = Math.cos(localPose.pitch);
        camera.lookAt(
          localPose.x + Math.sin(localPose.yaw) * cp * 10,
          localPose.y + curEyeY + Math.sin(localPose.pitch) * 10,
          localPose.z + Math.cos(localPose.yaw) * cp * 10,
        );
      }

      // Animate animal rigs
      rigs.forEach((rig) => {
        if (!rig.root.visible) return;
        const dx = rig.tx - rig.root.position.x;
        const dz = rig.tz - rig.root.position.z;
        const speed = Math.hypot(dx, dz) / dt;
        rig.root.position.x += dx * Math.min(1, dt * 16);
        rig.root.position.y += (rig.ty - rig.root.position.y) * Math.min(1, dt * 16);
        rig.root.position.z += dz * Math.min(1, dt * 16);

        let dyaw = rig.tyaw - rig.root.rotation.y;
        while (dyaw > Math.PI) dyaw -= Math.PI * 2;
        while (dyaw < -Math.PI) dyaw += Math.PI * 2;
        rig.root.rotation.y += dyaw * Math.min(1, dt * 16);

        // Smooth crouch & prone transitions (matching server forehead heights!)
        const targetC = rig.wantCrouch ? 1 : 0;
        const targetP = rig.wantProne ? 1 : 0;
        rig.curCrouch += (targetC - rig.curCrouch) * Math.min(1, dt * 14);
        rig.curProne += (targetP - rig.curProne) * Math.min(1, dt * 12);

        const cp = rig.curProne;
        const cc = rig.curCrouch * (1 - cp);
        rig.bodyPivot.scale.y = 1 - cc * 0.28;
        rig.bodyPivot.position.y = cc * -0.18 + cp * 0.28;
        rig.bodyPivot.rotation.x = cp * (Math.PI / 2 - 0.12);
        rig.head.rotation.x = cp * -0.95;

        // Walk / crawl swing animation
        if (speed > 0.35) {
          rig.walkPhase += dt * Math.min(16, 4 + speed * 1.4);
          const sw = Math.sin(rig.walkPhase) * (cp > 0.5 ? 0.32 : 0.52);
          rig.legL.rotation.x = sw;
          rig.legR.rotation.x = -sw;
          rig.armL.rotation.x = cp > 0.5 ? -1.1 + sw : -sw * 0.7;
          rig.armR.rotation.x = cp > 0.5 ? -1.1 - sw : sw * 0.7;
        } else {
          rig.legL.rotation.x *= 0.85;
          rig.legR.rotation.x *= 0.85;
          rig.armL.rotation.x = cp > 0.5 ? -1.1 : rig.armL.rotation.x * 0.85;
          rig.armR.rotation.x = cp > 0.5 ? -1.1 : rig.armR.rotation.x * 0.85;
        }

        // Exposed red sonar ring pulse
        if (rig.isExposed) {
          const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.015);
          rig.expoRing.material.opacity = 0.35 + pulse * 0.45;
          const sc = 1 + pulse * 0.7;
          rig.expoRing.scale.set(sc, sc, 1);
        } else {
          rig.expoRing.material.opacity = 0;
        }
      });

      // Animate spinning ground pickups (smoke/flash/visor/reroll)
      crateMeshes.forEach((group) => {
        const spinner = group.userData.spinner;
        if (spinner) spinner.rotation.y += dt * 2.1;
        group.position.y = group.userData.baseY + Math.sin(nowMs * 0.004 + group.userData.phase) * 0.10;
      });

      // Animate Santorini drifting clouds, sparkling sea, sailboats, fountain drops & petals
      for (const cg of clouds) {
        cg.position.x += cg.userData.speed * dt;
        if (cg.position.x > 64) cg.position.x = -64;
      }
      if (seaTex) {
        seaTex.offset.x += dt * 0.025;
        seaTex.offset.y += dt * 0.012;
      }
      if (seaBump) {
        seaBump.offset.x -= dt * 0.018;
        seaBump.offset.y += dt * 0.02;
      }
      for (const b of sailboats) {
        b.position.y = b.userData.baseY + Math.sin(nowMs * 0.0018 + b.userData.phase) * 0.16;
        b.rotation.z = Math.sin(nowMs * 0.0014 + b.userData.phase) * 0.055;
      }
      for (const fd of fountainDrops) {
        fd.t = (fd.t + dt * fd.spd) % 1;
        const t = fd.t;
        const r = fd.radius * t;
        const y = 2.0 + 1.15 * t - 2.4 * t * t;
        fd.mesh.position.set(Math.cos(fd.ang) * r, Math.max(0.75, y), Math.sin(fd.ang) * r);
      }
      for (const p of petals) {
        p.position.x += p.userData.speedX * dt;
        p.position.y -= p.userData.speedY * dt;
        p.position.z += Math.sin(nowMs * 0.002 + p.userData.phase) * 0.4 * dt;
        p.rotation.x += dt * 1.4;
        p.rotation.z += dt * 1.1;
        if (p.position.y < 0.15 || p.position.x > 21) {
          p.position.set(-20 + Math.random() * 14, 5.5 + Math.random() * 2.5, (Math.random() - 0.5) * 38);
        }
      }
      if (fountainWater) {
        fountainWater.material.emissiveIntensity = 0.24 + 0.12 * Math.sin(nowMs * 0.004);
      }

      // Animate billowing smoke clouds (smooth expand + gentle swirl)
      smokeMeshes.forEach((g) => {
        g.rotation.y += dt * 0.24;
        if (g.userData.age < 0.45) {
          g.userData.age += dt;
          const t = Math.min(1, g.userData.age / 0.45);
          const ease = 1 - (1 - t) * (1 - t);
          g.scale.setScalar(0.2 + ease * 0.8);
        }
      });

      // Animate flashbang shockwave rings
      for (let i = shockwaves.length - 1; i >= 0; i -= 1) {
        const sw = shockwaves[i];
        sw.life -= dt;
        if (sw.life <= 0) {
          fxGroup.remove(sw.mesh);
          sw.mesh.geometry?.dispose?.();
          sw.mesh.material?.dispose?.();
          shockwaves.splice(i, 1);
          continue;
        }
        const prog = 1 - sw.life / sw.maxLife;
        sw.mesh.scale.setScalar(1 + prog * sw.maxScale);
        sw.mesh.material.opacity = (1 - prog) * 0.9;
      }

      // Fade flashbang dynamic lights
      for (let i = flashLights.length - 1; i >= 0; i -= 1) {
        const fl = flashLights[i];
        fl.life -= dt;
        if (fl.life <= 0) {
          fxGroup.remove(fl.light);
          flashLights.splice(i, 1);
          continue;
        }
        fl.light.intensity = fl.maxIntensity * (fl.life / fl.maxLife);
      }

      // Animate plaza neon halo
      if (neonHalo) {
        neonHalo.rotation.z += dt * 0.5;
        neonHalo.position.y = 4.7 + Math.sin(nowMs * 0.002) * 0.15;
      }

      // Animate burst particles
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          fxGroup.remove(p.mesh);
          particles.splice(i, 1);
          continue;
        }
        if (p.isFlash) {
          p.mesh.material.opacity = p.life / p.maxLife;
          p.mesh.scale.setScalar(1 + (1 - p.life / p.maxLife) * 3.8);
        } else if (p.isSmokePuff) {
          p.vx *= 0.94;
          p.vz *= 0.94;
          p.vy *= 0.95;
          p.mesh.position.x += p.vx * dt;
          p.mesh.position.y += p.vy * dt;
          p.mesh.position.z += p.vz * dt;
          const prog = 1 - p.life / p.maxLife;
          p.mesh.scale.setScalar(1 + prog * 1.4);
          p.mesh.material.opacity = (1 - prog) * 0.72;
        } else {
          p.vy -= 14 * dt;
          p.mesh.position.x += p.vx * dt;
          p.mesh.position.y += p.vy * dt;
          p.mesh.position.z += p.vz * dt;
          p.mesh.rotation.x += 5 * dt;
          p.mesh.rotation.y += 4 * dt;
          if (p.mesh.position.y < 0.09) {
            p.mesh.position.y = 0.09;
            p.vy = Math.abs(p.vy) * 0.35;
          }
          p.mesh.scale.setScalar(Math.max(0.05, p.life / p.maxLife));
        }
      }

      // Update Free Fire grenade parabolic arc & 1st-person handheld viewmodel
      if (throwAnimTime > 0) throwAnimTime = Math.max(0, throwAnimTime - dt);
      updateGrenadeAimPreview(nowMs);

      renderer.render(scene, camera);

      // Capture clean one-shot Polaroid immediately after render (no preserveDrawingBuffer overhead!)
      if (snapshotCb) {
        const cb = snapshotCb;
        snapshotCb = null;
        try {
          const url = renderer.domElement.toDataURL('image/jpeg', 0.90);
          cb(url);
        } catch {
          cb(null);
        }
      }
    }

    async function mount(mapId, opts = {}) {
      onFrameTick = opts.onFrameTick || null;
      if (!THREE) {
        THREE = await import('three');
      }
      if (!containerEl) return;

      if (!renderer) {
        renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.12;
        if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.domElement.className = 'fmo-canvas';
        containerEl.innerHTML = '';
        containerEl.appendChild(renderer.domElement);

        scene = new THREE.Scene();
        camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.08, 220);
        mapGroup = new THREE.Group();
        actorsGroup = new THREE.Group();
        fxGroup = new THREE.Group();
        scene.add(mapGroup, actorsGroup, fxGroup);

        // Translucent shrinking Safe Zone cylinder
        zoneMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(1, 1, 18, 48, 1, true),
          new THREE.MeshBasicMaterial({
            color: '#ef4444',
            transparent: true,
            opacity: 0.24,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        );
        zoneMesh.visible = false;
        scene.add(zoneMesh);

        initGrenadeVisuals();

        window.addEventListener('resize', handleResize);
      }

      const mapApi = window.FigureMeOutMaps;
      const map = mapApi ? mapApi.getMap(mapId) : null;
      if (map && currentMapId !== map.id) {
        currentMapId = map.id;
        currentMap = map;
        buildMapGeometry(map);
      }

      handleResize();
      if (!mounted) {
        mounted = true;
        lastTime = performance.now();
        rafId = requestAnimationFrame(animate);
      }
    }

    function applyRealtimeFrame(frame) {
      if (!THREE || !actorsGroup || !frame) return;
      latestFrame = frame;
      const myId = frame.me ? frame.me.id : null;
      const alivePlayers = frame.players || [];
      const activeIds = new Set();

      for (const tuple of alivePlayers) {
        const [id, _name, x, y, z, yaw, _pitch, flags, teamCode, avatarId, displayCode] = tuple;
        activeIds.add(id);
        const isAlive = Boolean(flags & FMO_FLAGS.ALIVE);
        const isSelf = id === myId;

        let rig = rigs.get(id);
        if (!rig || rig.avatarId !== avatarId || rig.teamCode !== teamCode) {
          if (rig) {
            actorsGroup.remove(rig.root);
            disposeGroup(rig.root);
          }
          rig = createAnimalRig(THREE, avatarId, teamCode);
          actorsGroup.add(rig.root);
          rigs.set(id, rig);
        }

        rig.root.visible = isAlive && !(isSelf && frame.me && frame.me.alive);
        rig.tx = x;
        rig.ty = y;
        rig.tz = z;
        rig.tyaw = yaw;
        rig.wantProne = Boolean(flags & FMO_FLAGS.PRONE);
        rig.wantCrouch = Boolean(flags & FMO_FLAGS.CROUCH) && !rig.wantProne;
        rig.isExposed = Boolean(flags & FMO_FLAGS.EXPOSED);

        if (!rig.initialized) {
          rig.root.position.set(x, y, z);
          rig.root.rotation.y = yaw;
          rig.initialized = true;
        }

        // Update LED Forehead texture only when changed
        const isVisor = Boolean(flags & FMO_FLAGS.VISOR);
        const isTeammate = !isSelf && frame.mode === 'team' && frame.me && frame.me.team !== 0 && teamCode === frame.me.team;
        let ledMode = 'code';
        let ledText = displayCode;
        if (isVisor) {
          ledMode = 'visor';
          ledText = '####';
        } else if (isTeammate) {
          ledMode = teamCode === 1 ? 'team_red' : 'team_blue';
          ledText = 'TEAM';
        } else if (rig.isExposed) {
          ledMode = 'exposed';
        }
        const ledKey = `${ledMode}:${ledText}`;
        if (rig.lastLedKey !== ledKey) {
          rig.lastLedKey = ledKey;
          drawLedTexture(rig.ledCanvas, ledText, ledMode);
          rig.ledTex.needsUpdate = true;
        }
      }

      // Clean removed entities
      for (const [id, rig] of rigs.entries()) {
        if (!activeIds.has(id)) {
          actorsGroup.remove(rig.root);
          disposeGroup(rig.root);
          rigs.delete(id);
        }
      }

      // Sync volumetric billowing smoke clouds (DoubleSide so inside view stays opaque!)
      const activeSmokeIds = new Set();
      for (const s of frame.smokes || []) {
        const [sid, sx, sy, sz, sr, remMs] = s;
        activeSmokeIds.add(sid);
        let group = smokeMeshes.get(sid);
        if (!group) {
          group = new THREE.Group();
          const mat = new THREE.MeshStandardMaterial({
            color: '#e2e8f0',
            roughness: 1.0,
            transparent: true,
            opacity: 0.92,
            side: THREE.DoubleSide,
          });
          const offsets = [
            [0, 1.5, 0, 0.78],
            [-1.9, 1.2, 1.2, 0.62],
            [2.0, 1.25, -1.1, 0.64],
            [0.8, 2.5, 1.2, 0.58],
            [-1.3, 2.2, -1.5, 0.58],
            [0, 1.4, -2.1, 0.56],
            [1.6, 1.4, 1.7, 0.54],
            [-1.7, 1.1, -0.4, 0.52],
          ];
          offsets.forEach(([ox, oy, oz, scale]) => {
            const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(sr * scale, 1), mat);
            puff.position.set(ox, oy, oz);
            group.add(puff);
          });
          group.position.set(sx, sy, sz);
          group.scale.setScalar(0.2);
          group.userData = { age: 0 };
          fxGroup.add(group);
          smokeMeshes.set(sid, group);
        }
        const fade = Math.min(1, remMs / 1500);
        group.children.forEach((p) => { p.material.opacity = 0.90 * fade; });
      }
      for (const [sid, g] of smokeMeshes.entries()) {
        if (!activeSmokeIds.has(sid)) {
          fxGroup.remove(g);
          disposeGroup(g);
          smokeMeshes.delete(sid);
        }
      }

      // Sync flying grenades with blinking fuse + glowing Free Fire flight ribbon trail!
      const activeGrenIds = new Set();
      for (const g of frame.grenades || []) {
        const [gid, kind, gx, gy, gz] = g;
        activeGrenIds.add(gid);
        let mesh = grenadeMeshes.get(gid);
        if (!mesh) {
          mesh = new THREE.Mesh(
            new THREE.CylinderGeometry(0.11, 0.11, 0.34, 8),
            new THREE.MeshStandardMaterial({
              color: kind === 0 ? '#64748b' : '#facc15',
              emissive: kind === 0 ? '#ef4444' : '#fef08a',
              emissiveIntensity: 0.9,
            }),
          );
          fxGroup.add(mesh);
          grenadeMeshes.set(gid, mesh);

          // Glowing flight ribbon trail
          const rGeo = new THREE.BufferGeometry();
          rGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(14 * 3), 3));
          const rLine = new THREE.Line(
            rGeo,
            new THREE.LineBasicMaterial({ color: kind === 0 ? '#e2e8f0' : '#fde047', transparent: true, opacity: 0.88 }),
          );
          fxGroup.add(rLine);
          grenadeRibbons.set(gid, { line: rLine, pts: [] });
        }
        mesh.position.set(gx, gy, gz);
        mesh.rotation.x += 0.28;
        mesh.rotation.z += 0.2;
        mesh.material.emissiveIntensity = 0.45 + 0.75 * (0.5 + 0.5 * Math.sin(performance.now() * 0.032));

        const rib = grenadeRibbons.get(gid);
        if (rib) {
          rib.pts.push([gx, gy, gz]);
          if (rib.pts.length > 14) rib.pts.shift();
          const arr = rib.line.geometry.attributes.position.array;
          for (let i = 0; i < 14; i += 1) {
            const pt = rib.pts[Math.min(i, rib.pts.length - 1)] || [gx, gy, gz];
            arr[i * 3] = pt[0]; arr[i * 3 + 1] = pt[1]; arr[i * 3 + 2] = pt[2];
          }
          rib.line.geometry.attributes.position.needsUpdate = true;
        }
        if (particles.length < 140) {
          const tp = new THREE.Mesh(
            new THREE.SphereGeometry(kind === 0 ? 0.13 : 0.075, 6, 6),
            new THREE.MeshBasicMaterial({ color: kind === 0 ? '#cbd5e1' : '#fef08a', transparent: true, opacity: 0.78 }),
          );
          tp.position.set(gx, gy, gz);
          fxGroup.add(tp);
          particles.push({ mesh: tp, vx: 0, vy: 0.45, vz: 0, life: 0.32, maxLife: 0.32, isSmokePuff: kind === 0, isFlash: kind === 1 });
        }
      }
      for (const [gid, m] of grenadeMeshes.entries()) {
        if (!activeGrenIds.has(gid)) {
          fxGroup.remove(m);
          disposeGroup(m);
          grenadeMeshes.delete(gid);
          const rib = grenadeRibbons.get(gid);
          if (rib) {
            fxGroup.remove(rib.line);
            rib.line.geometry?.dispose?.();
            rib.line.material?.dispose?.();
            grenadeRibbons.delete(gid);
          }
        }
      }

      // Sync distinct 3D ground pickups with floating labels (Smoke / Flash / Visor / Reroll)
      const pickupMeta = {
        smoke: { label: '💨 KHÓI', bg: 'rgba(51,65,85,0.92)', border: '#94a3b8', color: '#475569', accent: '#ef4444' },
        flash: { label: '⚡ FLASH', bg: 'rgba(133,77,14,0.92)', border: '#facc15', color: '#facc15', accent: '#ffffff' },
        visor: { label: '🛡️ MẶT NẠ', bg: 'rgba(8,51,68,0.92)', border: '#22d3ee', color: '#06b6d4', accent: '#67e8f9' },
        reroll: { label: '🔀 ĐỔI SỐ', bg: 'rgba(88,28,135,0.92)', border: '#c084fc', color: '#a855f7', accent: '#fde047' },
      };
      const activeCrateIds = new Set();
      for (const c of frame.crates || []) {
        const [cid, loot, cx, cy, cz] = c;
        activeCrateIds.add(cid);
        let group = crateMeshes.get(cid);
        if (!group) {
          const meta = pickupMeta[loot] || pickupMeta.smoke;
          group = new THREE.Group();
          const spinner = new THREE.Group();
          spinner.position.y = 0.58;

          if (loot === 'smoke' || loot === 'flash') {
            const body = new THREE.Mesh(
              new THREE.CylinderGeometry(0.18, 0.18, 0.48, 12),
              new THREE.MeshStandardMaterial({ color: meta.color, emissive: meta.color, emissiveIntensity: 0.35, roughness: 0.35 }),
            );
            const band = new THREE.Mesh(
              new THREE.CylinderGeometry(0.195, 0.195, 0.11, 12),
              new THREE.MeshBasicMaterial({ color: meta.accent }),
            );
            band.position.y = 0.08;
            spinner.add(body, band);
          } else if (loot === 'visor') {
            const plate = new THREE.Mesh(
              new THREE.BoxGeometry(0.56, 0.24, 0.12),
              new THREE.MeshStandardMaterial({ color: meta.color, emissive: meta.color, emissiveIntensity: 0.55, roughness: 0.2 }),
            );
            spinner.add(plate);
          } else {
            const die = new THREE.Mesh(
              new THREE.OctahedronGeometry(0.32, 0),
              new THREE.MeshStandardMaterial({ color: meta.color, emissive: meta.color, emissiveIntensity: 0.55, roughness: 0.2 }),
            );
            spinner.add(die);
          }

          const halo = new THREE.Mesh(
            new THREE.RingGeometry(0.45, 0.62, 24),
            new THREE.MeshBasicMaterial({ color: meta.border, side: THREE.DoubleSide, transparent: true, opacity: 0.72, depthWrite: false }),
          );
          halo.rotation.x = -Math.PI / 2;
          halo.position.y = 0.06;

          group.add(halo, spinner);
          group.position.set(cx, cy, cz);
          group.userData = { baseY: cy, phase: Math.random() * 6.28, spinner };
          fxGroup.add(group);
          crateMeshes.set(cid, group);
        }
      }
      for (const [cid, m] of crateMeshes.entries()) {
        if (!activeCrateIds.has(cid)) {
          fxGroup.remove(m);
          disposeGroup(m);
          crateMeshes.delete(cid);
        }
      }

      // Sync shrinking Safe Zone cylinder
      if (frame.zone && frame.zone.active) {
        zoneMesh.visible = true;
        zoneMesh.position.set(frame.zone.x, 9, frame.zone.z);
        zoneMesh.scale.set(Math.max(0.5, frame.zone.radius), 1, Math.max(0.5, frame.zone.radius));
      } else {
        zoneMesh.visible = false;
      }

      // Trigger one-shot 3D FX events
      for (const fx of frame.fxEvents || []) {
        if (seenFxIds.has(fx.id)) continue;
        seenFxIds.add(fx.id);
        if (fx.type === 'elim') {
          const pal = getAnimalPalette(fx.avatarId);
          spawnVoxelBurst(fx.x, fx.y, fx.z, pal.primary);
        } else if (fx.type === 'camera_flash') {
          spawnCameraFlash(fx.x, fx.y, fx.z);
        } else if (fx.type === 'smoke_pop') {
          spawnSmokeBurst(fx.x, fx.y, fx.z);
        } else if (fx.type === 'flash_boom') {
          spawnFlashExplosion(fx.x, fx.y, fx.z);
        } else if (fx.type === 'force_spin') {
          spawnForceSpinRing(fx.x, fx.y, fx.z);
        } else if (fx.type === 'grenade_bounce') {
          spawnBounceSparks(fx.x, fx.y, fx.z, fx.kind);
        }
      }
      if (seenFxIds.size > 160) {
        const arr = Array.from(seenFxIds);
        arr.slice(0, 80).forEach((id) => seenFxIds.delete(id));
      }
    }

    function setLocalPose(pose) {
      if (!pose) return;
      localPose = { ...localPose, ...pose };
    }

    function setSpectateTarget(id) {
      spectateTargetId = id || null;
    }

    function setSpectateMode(mode) {
      spectateMode = mode === 'follow' ? 'follow' : 'freecam';
    }

    function requestSnapshot(cb) {
      snapshotCb = cb;
    }

    function setGrenadeAim(kind) {
      aimGrenadeKind = (kind === 'smoke' || kind === 'flash') ? kind : null;
      if (aimGrenadeKind && vmBodyMat && vmBandMat) {
        vmBodyMat.color.set(aimGrenadeKind === 'smoke' ? '#475569' : '#facc15');
        vmBandMat.color.set(aimGrenadeKind === 'smoke' ? '#ef4444' : '#ffffff');
      }
      if (!aimGrenadeKind && aimPreviewGroup) {
        aimPreviewGroup.visible = false;
      }
    }

    function triggerThrowAnim(kind) {
      if (vmBodyMat && vmBandMat) {
        vmBodyMat.color.set(kind === 'smoke' ? '#475569' : '#facc15');
        vmBandMat.color.set(kind === 'smoke' ? '#ef4444' : '#ffffff');
      }
      throwAnimTime = THROW_ANIM_DUR;
    }

    function unmount() {
      mounted = false;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      window.removeEventListener('resize', handleResize);
      if (mapGroup) disposeGroup(mapGroup);
      if (actorsGroup) disposeGroup(actorsGroup);
      if (fxGroup) disposeGroup(fxGroup);
      rigs.clear();
      smokeMeshes.clear();
      grenadeMeshes.clear();
      grenadeRibbons.clear();
      aimGrenadeKind = null;
      throwAnimTime = 0;
      if (aimPreviewGroup) aimPreviewGroup.visible = false;
      if (viewmodelGroup) viewmodelGroup.visible = false;
      crateMeshes.clear();
      particles.length = 0;
      shockwaves.length = 0;
      flashLights.length = 0;
      clouds.length = 0;
      fountainDrops.length = 0;
      petals.length = 0;
      sailboats.length = 0;
      fountainWater = null;
      seaTex = null;
      seaBump = null;
      mapBuildGen += 1;
      seenFxIds.clear();
      currentMapId = null;
      latestFrame = null;
      snapshotCb = null;
      spectateMode = 'freecam';
      spectateTargetId = null;
    }

    return {
      mount,
      applyRealtimeFrame,
      setLocalPose,
      setSpectateTarget,
      setSpectateMode,
      requestSnapshot,
      setGrenadeAim,
      triggerThrowAnim,
      unmount,
    };
  }

  window.createFigureMeOut3D = createFigureMeOut3D;
})();
