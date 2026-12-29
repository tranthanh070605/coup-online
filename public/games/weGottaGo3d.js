(() => {
  'use strict';

  function createGradientMap(THREE) {
    const data = new Uint8Array([
      85, 85, 85, 255,
      170, 170, 170, 255,
      255, 255, 255, 255,
    ]);
    const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    return tex;
  }

  function addOutline(THREE, mesh, thickness = 1.055, color = 0x111118) {
    const outlineMat = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
    const outline = new THREE.Mesh(mesh.geometry, outlineMat);
    outline.scale.setScalar(thickness);
    mesh.add(outline);
    return outline;
  }

  function makeCanvasTex(THREE, sizeW, sizeH, drawFn, repeatX = 1, repeatY = 1) {
    const canvas = document.createElement('canvas');
    canvas.width = sizeW;
    canvas.height = sizeH;
    const ctx = canvas.getContext('2d');
    drawFn(ctx, sizeW, sizeH);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    if (repeatX > 1 || repeatY > 1) tex.repeat.set(repeatX, repeatY);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function createFloorZoneTex(THREE, style, w, d) {
    const rx = Math.max(1, Math.round(w / 4));
    const ry = Math.max(1, Math.round(d / 4));

    if (style === 'carpet_red') {
      return makeCanvasTex(THREE, 256, 256, (ctx) => {
        ctx.fillStyle = '#7f1d2d';
        ctx.fillRect(0, 0, 256, 256);
        ctx.fillStyle = '#991b33';
        ctx.fillRect(22, 0, 212, 256);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(16, 0, 8, 256);
        ctx.fillRect(232, 0, 8, 256);
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
        ctx.lineWidth = 4;
        for (let y = 32; y < 256; y += 64) {
          ctx.beginPath();
          ctx.moveTo(128, y - 16);
          ctx.lineTo(156, y);
          ctx.lineTo(128, y + 16);
          ctx.lineTo(100, y);
          ctx.closePath();
          ctx.stroke();
        }
      }, 1, Math.max(1, Math.round(d / 6)));
    }

    if (style === 'checker_tile') {
      return makeCanvasTex(THREE, 256, 256, (ctx) => {
        ctx.fillStyle = '#e5dcc8';
        ctx.fillRect(0, 0, 256, 256);
        ctx.fillStyle = '#252130';
        ctx.fillRect(0, 0, 128, 128);
        ctx.fillRect(128, 128, 128, 128);
        ctx.strokeStyle = '#14111c';
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, 252, 252);
      }, rx, ry);
    }

    if (style === 'crypt_stone') {
      return makeCanvasTex(THREE, 256, 256, (ctx) => {
        ctx.fillStyle = '#33414a';
        ctx.fillRect(0, 0, 256, 256);
        const bricks = [
          [4, 4, 120, 76], [132, 4, 120, 76],
          [4, 88, 76, 76], [88, 88, 164, 76],
          [4, 172, 148, 80], [160, 172, 92, 80],
        ];
        bricks.forEach(([x, y, bw, bh], i) => {
          ctx.fillStyle = i % 2 === 0 ? '#465864' : '#3d4d58';
          ctx.fillRect(x, y, bw, bh);
          ctx.strokeStyle = '#1c252b';
          ctx.lineWidth = 4;
          ctx.strokeRect(x, y, bw, bh);
        });
        ctx.fillStyle = 'rgba(74, 222, 128, 0.25)';
        ctx.fillRect(80, 164, 38, 10);
        ctx.fillRect(190, 78, 28, 12);
      }, rx, ry);
    }

    if (style === 'bathroom_tile') {
      return makeCanvasTex(THREE, 256, 256, (ctx) => {
        ctx.fillStyle = '#e0f2fe';
        ctx.fillRect(0, 0, 256, 256);
        ctx.fillStyle = '#7dd3fc';
        for (let y = 0; y < 256; y += 64) {
          for (let x = 0; x < 256; x += 64) {
            if (((x + y) / 64) % 2 === 0) ctx.fillRect(x, y, 64, 64);
          }
        }
        ctx.strokeStyle = '#0369a1';
        ctx.lineWidth = 2;
        for (let i = 0; i <= 256; i += 64) {
          ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
        }
      }, rx, ry);
    }

    if (style === 'poothulu_slime') {
      return makeCanvasTex(THREE, 256, 256, (ctx) => {
        ctx.fillStyle = '#1f291d';
        ctx.fillRect(0, 0, 256, 256);
        ctx.fillStyle = '#2d3a27';
        ctx.fillRect(8, 8, 112, 112);
        ctx.fillRect(136, 136, 112, 112);
        ctx.fillStyle = 'rgba(132, 204, 22, 0.35)';
        ctx.beginPath(); ctx.arc(64, 64, 26, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(192, 182, 30, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(168, 85, 247, 0.25)';
        ctx.beginPath(); ctx.arc(185, 68, 22, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#0f170d';
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, 252, 252);
      }, rx, ry);
    }

    // Default: warm dark oak wood planks
    return makeCanvasTex(THREE, 256, 256, (ctx) => {
      ctx.fillStyle = '#5c3c28';
      ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 32) {
        ctx.fillStyle = (y / 32) % 2 === 0 ? '#69442d' : '#533522';
        ctx.fillRect(0, y, 256, 30);
        ctx.fillStyle = '#331f13';
        ctx.fillRect(0, y + 30, 256, 2);
      }
      ctx.fillStyle = '#331f13';
      ctx.fillRect(88, 0, 2, 128);
      ctx.fillRect(178, 128, 2, 128);
    }, rx, ry);
  }

  function createWallTex(THREE, theme) {
    return makeCanvasTex(THREE, 256, 256, (ctx) => {
      if (theme === 'restroom') {
        ctx.fillStyle = '#25638f';
        ctx.fillRect(0, 0, 256, 256);
        ctx.fillStyle = '#1d4f73';
        ctx.fillRect(0, 178, 256, 78);
        ctx.fillStyle = '#7dd3fc';
        ctx.fillRect(0, 172, 256, 6);
        ctx.strokeStyle = 'rgba(255,255,255,0.2)';
        ctx.lineWidth = 3;
        for (let i = 0; i <= 256; i += 64) {
          ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
        }
      } else if (theme === 'crypt') {
        ctx.fillStyle = '#374151';
        ctx.fillRect(0, 0, 256, 256);
        for (let r = 0; r < 6; r += 1) {
          const y = r * 43;
          const off = (r % 2) * 32;
          for (let c = -1; c < 5; c += 1) {
            ctx.fillStyle = (r + c) % 2 === 0 ? '#4b5563' : '#3f4a59';
            ctx.fillRect(c * 64 + off + 2, y + 2, 60, 39);
          }
        }
        ctx.fillStyle = 'rgba(52, 211, 153, 0.25)';
        ctx.fillRect(10, 200, 90, 24);
        ctx.fillRect(170, 215, 70, 28);
      } else if (theme === 'shelf') {
        ctx.fillStyle = '#6b4226';
        ctx.fillRect(0, 0, 256, 256);
        const bookColors = ['#ef4444', '#38bdf8', '#facc15', '#4ade80', '#c084fc', '#fb923c'];
        for (let row = 0; row < 4; row += 1) {
          const y = row * 64;
          ctx.fillStyle = '#3d2514';
          ctx.fillRect(12, y + 8, 232, 46);
          for (let x = 16; x < 236; x += 22) {
            ctx.fillStyle = bookColors[(row * 3 + x) % bookColors.length];
            ctx.fillRect(x, y + 14 + (x % 6), 18, 40 - (x % 6));
            ctx.strokeStyle = '#141016';
            ctx.lineWidth = 2;
            ctx.strokeRect(x, y + 14 + (x % 6), 18, 40 - (x % 6));
          }
          ctx.fillStyle = '#8b5a34';
          ctx.fillRect(0, y + 54, 256, 10);
        }
      } else if (theme === 'poothulu') {
        ctx.fillStyle = '#232e22';
        ctx.fillRect(0, 0, 256, 256);
        for (let r = 0; r < 6; r += 1) {
          const y = r * 43;
          const off = (r % 2) * 32;
          for (let c = -1; c < 5; c += 1) {
            ctx.fillStyle = (r + c) % 2 === 0 ? '#2f3e2d' : '#263325';
            ctx.fillRect(c * 64 + off + 2, y + 2, 60, 39);
          }
        }
        // Eerie cult eyes & green moss
        ctx.fillStyle = 'rgba(132, 204, 22, 0.3)';
        ctx.fillRect(18, 195, 110, 36);
        ctx.fillStyle = '#a3e635';
        ctx.beginPath(); ctx.ellipse(128, 108, 26, 14, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#4c1d95';
        ctx.beginPath(); ctx.ellipse(128, 108, 9, 12, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.ellipse(128, 108, 26, 14, 0, 0, Math.PI * 2); ctx.stroke();
      } else {
        // Mansion damask wallpaper + warm dark oak wainscoting + gold trim
        ctx.fillStyle = '#3c4a6b';
        ctx.fillRect(0, 0, 256, 170);
        ctx.fillStyle = '#4c5c82';
        for (let x = 0; x < 256; x += 32) {
          ctx.fillRect(x, 0, 14, 170);
        }
        ctx.fillStyle = '#facc15';
        ctx.fillRect(0, 164, 256, 8);
        ctx.fillStyle = '#5c3c28';
        ctx.fillRect(0, 172, 256, 84);
        ctx.strokeStyle = '#3b2416';
        ctx.lineWidth = 5;
        ctx.strokeRect(10, 184, 108, 60);
        ctx.strokeRect(138, 184, 108, 60);
      }
    });
  }

  function createExitDoorTexture(THREE) {
    return makeCanvasTex(THREE, 256, 256, (ctx) => {
      ctx.fillStyle = '#312e81';
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 12;
      ctx.strokeRect(10, 10, 236, 236);
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 14;
      ctx.setLineDash([20, 10]);
      ctx.beginPath(); ctx.moveTo(16, 40); ctx.lineTo(240, 220); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(240, 40); ctx.lineTo(16, 220); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 58px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('WC', 128, 92);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.fillText('NGAI SỨ', 128, 165);
    });
  }

  function createPortraitTex(THREE, variant = 0) {
    return makeCanvasTex(THREE, 128, 160, (ctx) => {
      ctx.fillStyle = variant === 0 ? '#1e293b' : variant === 1 ? '#3b0764' : '#1f3a3d';
      ctx.fillRect(0, 0, 128, 160);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 12;
      ctx.strokeRect(6, 6, 116, 148);
      if (variant === 0) {
        // Spooky cartoon face
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath(); ctx.arc(64, 72, 34, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath(); ctx.arc(52, 64, 6, 0, Math.PI * 2); ctx.arc(76, 64, 6, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#111'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(64, 92, 14, Math.PI, 0); ctx.stroke();
      } else if (variant === 1) {
        // Ghost butler
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath(); ctx.arc(64, 66, 26, Math.PI, 0); ctx.lineTo(90, 118); ctx.lineTo(38, 118); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#111'; ctx.fillRect(50, 56, 8, 8); ctx.fillRect(70, 56, 8, 8);
      } else {
        // Golden Toilet Portrait!
        ctx.fillStyle = '#fde047';
        ctx.fillRect(40, 42, 48, 36);
        ctx.beginPath(); ctx.arc(64, 96, 26, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath(); ctx.arc(64, 96, 16, 0, Math.PI * 2); ctx.fill();
      }
    });
  }

  function createWindowTex(THREE) {
    return makeCanvasTex(THREE, 128, 192, (ctx) => {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 128, 192);
      const grad = ctx.createLinearGradient(0, 0, 0, 192);
      grad.addColorStop(0, '#1e3a8a');
      grad.addColorStop(1, '#312e81');
      ctx.fillStyle = grad;
      ctx.fillRect(10, 10, 108, 172);
      // Glowing full moon
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(82, 56, 26, 0, Math.PI * 2);
      ctx.fill();
      // Window crossbars
      ctx.strokeStyle = '#1e1b2e';
      ctx.lineWidth = 10;
      ctx.strokeRect(10, 10, 108, 172);
      ctx.beginPath(); ctx.moveTo(64, 10); ctx.lineTo(64, 182); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(10, 96); ctx.lineTo(118, 96); ctx.stroke();
    });
  }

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

  function getAnimalPalette(avatarId) {
    if (window.Room3DCatalog && typeof window.Room3DCatalog.getAvatar === 'function') {
      const a = window.Room3DCatalog.getAvatar(avatarId);
      if (a) return a;
    }
    return FALLBACK_ANIMALS[avatarId] || FALLBACK_ANIMALS.bear;
  }

  function createFaceTexture(THREE, mood, baseHex = '#ffd8b0', avatarId = 'bear') {
    return makeCanvasTex(THREE, 128, 128, (ctx) => {
      ctx.fillStyle = mood === 'panic' ? '#f3e8ff' : baseHex;
      ctx.fillRect(0, 0, 128, 128);
      if (avatarId === 'panda') {
        ctx.fillStyle = '#1f2937';
        ctx.beginPath(); ctx.ellipse(38, 50, 18, 22, -0.15, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(90, 50, 18, 22, 0.15, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#111118';
      if (mood === 'panic') {
        ctx.beginPath();
        ctx.arc(40, 48, 14, 0, Math.PI * 2);
        ctx.arc(88, 48, 14, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.strokeStyle = '#111118';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.fillStyle = '#111118';
        ctx.beginPath();
        ctx.arc(40, 48, 5, 0, Math.PI * 2);
        ctx.arc(88, 48, 5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(40, 50, 8, 0, Math.PI * 2);
        ctx.arc(88, 50, 8, 0, Math.PI * 2);
        ctx.fillStyle = avatarId === 'panda' ? '#ffffff' : '#111118';
        ctx.fill();
      }
      ctx.strokeStyle = '#111118';
      ctx.lineWidth = 6;
      ctx.beginPath();
      if (mood === 'panic') {
        ctx.fillStyle = '#2b0d24';
        ctx.ellipse(64, 88, 22, 16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (mood === 'sweat') {
        ctx.moveTo(42, 86);
        ctx.quadraticCurveTo(64, 72, 86, 86);
        ctx.stroke();
        ctx.fillStyle = '#4fc3f7';
        ctx.beginPath();
        ctx.moveTo(106, 26);
        ctx.quadraticCurveTo(118, 48, 106, 54);
        ctx.quadraticCurveTo(94, 48, 106, 26);
        ctx.fill();
      } else {
        ctx.arc(64, 76, 18, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
      }
    });
  }

  function createSignSprite(THREE, text, borderColor = '#ffe082', bg = 'rgba(17,17,24,0.85)', w = 256, h = 64, sx = 2.2, sy = 0.55) {
    const tex = makeCanvasTex(THREE, w, h, (ctx) => {
      ctx.fillStyle = bg;
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(8, 8, w - 16, h - 16, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(text || ''), w / 2, h / 2 + 1);
    });
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(sx, sy, 1);
    sprite.renderOrder = 10;
    return sprite;
  }

  function buildChandelier(THREE, grad, colorHex) {
    const g = new THREE.Group();
    const brass = new THREE.MeshToonMaterial({ color: 0xd97706, gradientMap: grad });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 6), brass);
    rod.position.y = -0.65;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.07, 6, 16), brass);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -1.25;
    g.add(rod, ring);

    const bulbMat = new THREE.MeshBasicMaterial({ color: colorHex || 0xfde68a });
    for (let i = 0; i < 6; i += 1) {
      const ang = (i / 6) * Math.PI * 2;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 6), bulbMat);
      bulb.position.set(Math.cos(ang) * 0.85, -1.08, Math.sin(ang) * 0.85);
      g.add(bulb);
    }
    return g;
  }

  function buildTpPyramid(THREE, grad) {
    const g = new THREE.Group();
    const tpMat = new THREE.MeshToonMaterial({ color: 0xf8fafc, gradientMap: grad });
    const coreMat = new THREE.MeshBasicMaterial({ color: 0x78350f });
    const addRoll = (x, y, z) => {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.42, 10), tpMat);
      r.position.set(x, y, z);
      addOutline(THREE, r, 1.07);
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.44, 8), coreMat);
      r.add(core);
      g.add(r);
    };
    addRoll(-0.32, 0.21, 0);
    addRoll(0.32, 0.21, 0);
    addRoll(0, 0.21, 0.56);
    addRoll(-0.16, 0.63, 0.22);
    addRoll(0.16, 0.63, 0.22);
    addRoll(0, 1.05, 0.22);
    return g;
  }

  function buildSinkMirror(THREE, grad) {
    const g = new THREE.Group();
    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(8.5, 0.9, 1.0),
      new THREE.MeshToonMaterial({ color: 0xe2e8f0, gradientMap: grad }),
    );
    counter.position.y = 0.45;
    addOutline(THREE, counter, 1.04);
    const mirror = new THREE.Mesh(
      new THREE.BoxGeometry(7.8, 1.8, 0.12),
      new THREE.MeshBasicMaterial({ color: 0xbae6fd }),
    );
    mirror.position.set(0, 1.95, 0.45);
    addOutline(THREE, mirror, 1.05);
    g.add(counter, mirror);
    return g;
  }

  function buildCryptTorch(THREE) {
    const g = new THREE.Group();
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.55, 0.16), new THREE.MeshBasicMaterial({ color: 0x1f2937 }));
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.52, 6), new THREE.MeshBasicMaterial({ color: 0x4ade80 }));
    flame.position.y = 0.45;
    g.add(bracket, flame);
    return g;
  }

  function buildDiningCandles(THREE) {
    const g = new THREE.Group();
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
    const waxMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    [-4.2, 0, 4.2].forEach((z) => {
      const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.5, 6), waxMat);
      wax.position.set(0, 1.65, z);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.25, 6), flameMat);
      flame.position.set(0, 2.02, z);
      g.add(wax, flame);
    });
    return g;
  }

  function buildItemMesh(THREE, grad, itemId) {
    const g = new THREE.Group();
    const toon = (color, extra = {}) =>
      new THREE.MeshToonMaterial({ color, gradientMap: grad, ...extra });

    if (itemId === 'key') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.05, 8, 16), toon(0xfde047, { emissive: 0xca8a04, emissiveIntensity: 0.75 }));
      addOutline(THREE, ring, 1.15);
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.08), toon(0xfef08a, { emissive: 0xca8a04, emissiveIntensity: 0.65 }));
      shaft.position.x = 0.3;
      addOutline(THREE, shaft, 1.15);
      const teeth = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 0.08), toon(0xfde047));
      teeth.position.set(0.44, -0.1, 0);
      addOutline(THREE, teeth, 1.15);
      g.add(ring, shaft, teeth);
    } else if (itemId === 'jar') {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.36, 12), toon(0x5eead4, { emissive: 0x0d9488, emissiveIntensity: 0.25, transparent: true, opacity: 0.9 }));
      addOutline(THREE, body, 1.09);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 12), toon(0x92400e));
      lid.position.y = 0.21;
      addOutline(THREE, lid, 1.1);
      g.add(body, lid);
    } else if (itemId === 'jar_full') {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.38, 12), toon(0x4ade80, { emissive: 0x16a34a, emissiveIntensity: 0.9, transparent: true, opacity: 0.92 }));
      addOutline(THREE, body, 1.09);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 12), toon(0x92400e));
      lid.position.y = 0.22;
      addOutline(THREE, lid, 1.1);
      g.add(body, lid);
    } else if (itemId === 'clean_pants') {
      const waist = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.14), toon(0x60a5fa, { emissive: 0x1d4ed8, emissiveIntensity: 0.25 }));
      addOutline(THREE, waist, 1.1);
      const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.14), toon(0x3b82f6));
      legL.position.set(-0.09, -0.15, 0);
      addOutline(THREE, legL, 1.1);
      const legR = legL.clone();
      legR.position.x = 0.09;
      g.add(waist, legL, legR);
    } else if (itemId === 'poop_knife') {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.08), toon(0x78350f));
      handle.position.y = -0.14;
      addOutline(THREE, handle, 1.12);
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.09), toon(0xfacc15));
      guard.position.y = -0.02;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 0.03), toon(0xe2e8f0, { emissive: 0x64748b, emissiveIntensity: 0.2 }));
      blade.position.y = 0.21;
      addOutline(THREE, blade, 1.12);
      g.add(handle, guard, blade);
    } else if (itemId === 'toilet_paper') {
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.28, 14), toon(0xf8fafc, { emissive: 0xe2e8f0, emissiveIntensity: 0.2 }));
      addOutline(THREE, roll, 1.09);
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 10), toon(0x92400e));
      g.add(roll, core);
    } else if (itemId === 'gas_meds') {
      const capL = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.14, 6, 8), toon(0x4ade80, { emissive: 0x16a34a, emissiveIntensity: 0.35 }));
      capL.rotation.z = 0.6;
      addOutline(THREE, capL, 1.12);
      g.add(capL);
    } else if (itemId === 'binder') {
      const banana = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.075, 8, 14, Math.PI * 0.9), toon(0xfacc15, { emissive: 0xa16207, emissiveIntensity: 0.25 }));
      banana.rotation.z = -Math.PI * 0.15;
      addOutline(THREE, banana, 1.1);
      g.add(banana);
    } else if (itemId === 'burrito') {
      const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.42, 12), toon(0xfde68a));
      wrap.rotation.z = Math.PI / 2.2;
      addOutline(THREE, wrap, 1.1);
      const foil = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.16, 12), toon(0x94a3b8));
      foil.rotation.z = Math.PI / 2.2;
      foil.position.x = 0.12;
      g.add(wrap, foil);
    } else if (itemId === 'supp_jump' || itemId === 'supp_sprint') {
      const col = itemId === 'supp_jump' ? 0xf97316 : 0x38bdf8;
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.38, 10), toon(col, { emissive: col, emissiveIntensity: 0.6 }));
      addOutline(THREE, body, 1.14);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.12, 10), toon(0xf8fafc));
      base.position.y = -0.22;
      g.add(body, base);
    } else if (itemId === 'bumtek_blaster') {
      const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.44), toon(0x38bdf8, { emissive: 0x0284c7, emissiveIntensity: 0.4 }));
      addOutline(THREE, barrel, 1.1);
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, 0.12), toon(0x1e293b));
      grip.position.set(0, -0.15, 0.12);
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.06, 0.12, 10), toon(0xfacc15));
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.z = -0.26;
      g.add(barrel, grip, nozzle);
    } else if (itemId === 'coin') {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 16), toon(0xfde047, { emissive: 0xca8a04, emissiveIntensity: 0.85 }));
      disc.rotation.x = Math.PI / 2;
      addOutline(THREE, disc, 1.12);
      g.add(disc);
    } else if (itemId === 'flashlight') {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.38, 10), toon(0xfacc15, { emissive: 0xa16207, emissiveIntensity: 0.25 }));
      tube.rotation.x = Math.PI / 2;
      addOutline(THREE, tube, 1.12);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.07, 0.1, 10), toon(0xfef9c3, { emissive: 0xfef08a, emissiveIntensity: 1.1 }));
      lens.rotation.x = Math.PI / 2;
      lens.position.z = -0.2;
      addOutline(THREE, lens, 1.12);
      g.add(tube, lens);
    } else if (itemId === 'plunger') {
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.56, 8), toon(0xd97706));
      stick.position.y = 0.18;
      addOutline(THREE, stick, 1.16);
      const cup = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.22, 12), toon(0xef4444));
      cup.position.y = -0.12;
      addOutline(THREE, cup, 1.1);
      g.add(stick, cup);
    } else {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), toon(0xe2e8f0));
      addOutline(THREE, box, 1.1);
      g.add(box);
    }
    return g;
  }

  function buildToiletMesh(THREE, grad, isExit = false) {
    const g = new THREE.Group();
    const porcelain = new THREE.MeshToonMaterial({
      color: isExit ? 0xe0f2fe : 0xf8fafc,
      emissive: isExit ? 0x0ea5e9 : 0x0284c7,
      emissiveIntensity: isExit ? 0.35 : 0.12,
      gradientMap: grad,
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.42, 0.78), porcelain);
    base.position.y = 0.21;
    addOutline(THREE, base, 1.07);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.22, 12), porcelain);
    bowl.position.set(0, 0.46, 0.1);
    addOutline(THREE, bowl, 1.07);
    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.62, 0.26), porcelain);
    tank.position.set(0, 0.72, -0.32);
    addOutline(THREE, tank, 1.07);
    const water = new THREE.Mesh(
      new THREE.CircleGeometry(0.22, 12),
      new THREE.MeshBasicMaterial({ color: isExit ? 0x38bdf8 : 0x7dd3fc }),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, 0.575, 0.1);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 0.88, 24),
      new THREE.MeshBasicMaterial({ color: isExit ? 0x4ade80 : 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.75 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;

    g.add(base, bowl, tank, water, ring);
    if (!isExit) {
      const sign = createSignSprite(THREE, '🚽 BỒN ĐƠN', '#38bdf8', 'rgba(12,34,56,0.88)', 220, 56, 1.6, 0.4);
      sign.position.y = 1.75;
      g.add(sign);
    }
    return g;
  }

  function buildPoopGhost(THREE, grad) {
    const g = new THREE.Group();
    const poopMat = new THREE.MeshToonMaterial({ color: 0x78350f, gradientMap: grad });
    const eyeWhite = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const eyePupil = new THREE.MeshBasicMaterial({ color: 0x111118 });

    // 3-tier cartoon swirl poop
    const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 0.34, 12), poopMat);
    tier1.position.y = 0.22;
    addOutline(THREE, tier1, 1.07);
    const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 0.32, 12), poopMat);
    tier2.position.y = 0.5;
    addOutline(THREE, tier2, 1.07);
    const tier3 = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.42, 10), poopMat);
    tier3.position.set(0.03, 0.84, 0);
    tier3.rotation.z = -0.18;
    addOutline(THREE, tier3, 1.08);

    // Big goofy googly eyes
    const eL = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), eyeWhite);
    eL.position.set(-0.16, 0.54, 0.34);
    const pL = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), eyePupil);
    pL.position.set(0, 0, 0.1);
    eL.add(pL);
    const eR = eL.clone();
    eR.position.x = 0.16;

    // Stubby waving arms
    const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.26, 4, 8), poopMat);
    armL.position.set(-0.48, 0.46, 0.05);
    armL.rotation.z = 0.7;
    addOutline(THREE, armL, 1.12);
    const armR = armL.clone();
    armR.position.x = 0.48;
    armR.rotation.z = -0.7;

    g.add(tier1, tier2, tier3, eL, eR, armL, armR);
    g.userData = { armL, armR };
    return g;
  }

  function buildDizzyStars(THREE) {
    const halo = new THREE.Group();
    const starMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
    for (let i = 0; i < 4; i += 1) {
      const ang = (i / 4) * Math.PI * 2;
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.11), starMat);
      star.position.set(Math.cos(ang) * 0.58, 0, Math.sin(ang) * 0.58);
      halo.add(star);
    }
    halo.position.y = 2.05;
    halo.visible = false;
    return halo;
  }

  function addAnimalFeatures(THREE, grad, head, body, avatarId, pal) {
    const toon = (hex) => new THREE.MeshToonMaterial({ color: hex, gradientMap: grad });
    const priMat = toon(pal.primary);
    const secMat = toon(pal.secondary);
    const accMat = toon(pal.accent);
    const bellyMat = toon(pal.belly);

    // Belly patch for every animal
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), bellyMat);
    belly.position.set(0, -0.02, 0.24);
    belly.scale.set(0.95, 1.05, 0.45);
    body.add(belly);

    if (avatarId === 'bunny') {
      [-0.16, 0.16].forEach((x) => {
        const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.46, 4, 8), priMat);
        ear.position.set(x, 0.54, -0.02);
        ear.rotation.z = x < 0 ? 0.12 : -0.12;
        addOutline(THREE, ear, 1.1);
        const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.34, 4, 6), accMat);
        inner.position.set(0, 0, 0.05);
        ear.add(inner);
        head.add(ear);
      });
      const tail = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), bellyMat);
      tail.position.set(0, -0.22, -0.34);
      addOutline(THREE, tail, 1.1);
      body.add(tail);
    } else if (avatarId === 'frog') {
      [-0.18, 0.18].forEach((x) => {
        const bump = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), priMat);
        bump.position.set(x, 0.29, 0.08);
        addOutline(THREE, bump, 1.1);
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        eye.position.set(0, 0.02, 0.11);
        const pup = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 6), new THREE.MeshBasicMaterial({ color: 0x111118 }));
        pup.position.z = 0.06;
        eye.add(pup);
        bump.add(eye);
        head.add(bump);
      });
    } else if (avatarId === 'duck' || avatarId === 'penguin') {
      const beak = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 0.22), toon(avatarId === 'duck' ? '#ff9d2e' : '#f6a623'));
      beak.position.set(0, -0.05, 0.34);
      addOutline(THREE, beak, 1.1);
      head.add(beak);
    } else if (avatarId === 'capybara') {
      const snout = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.26), secMat);
      snout.position.set(0, -0.06, 0.32);
      addOutline(THREE, snout, 1.09);
      head.add(snout);
      [-0.27, 0.27].forEach((x) => {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), secMat);
        ear.position.set(x, 0.26, -0.08);
        addOutline(THREE, ear, 1.1);
        head.add(ear);
      });
    } else if (avatarId === 'cat' || avatarId === 'fox' || avatarId === 'shiba') {
      [-0.19, 0.19].forEach((x) => {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.28, 4), avatarId === 'fox' ? priMat : priMat);
        ear.position.set(x, 0.38, 0);
        ear.rotation.z = x < 0 ? 0.22 : -0.22;
        addOutline(THREE, ear, 1.12);
        head.add(ear);
      });
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.42, 4, 8), avatarId === 'fox' ? priMat : secMat);
      tail.position.set(0, -0.18, -0.4);
      tail.rotation.x = avatarId === 'shiba' ? 0.55 : 0.95;
      addOutline(THREE, tail, 1.1);
      body.add(tail);
    } else if (avatarId === 'pig') {
      const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.12, 10), secMat);
      snout.rotation.x = Math.PI / 2;
      snout.position.set(0, -0.06, 0.32);
      addOutline(THREE, snout, 1.1);
      head.add(snout);
      [-0.24, 0.24].forEach((x) => {
        const ear = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.08), secMat);
        ear.position.set(x, 0.26, 0.05);
        ear.rotation.z = x < 0 ? 0.5 : -0.5;
        addOutline(THREE, ear, 1.1);
        head.add(ear);
      });
    } else if (avatarId === 'sheep') {
      [[-0.16, 0.3, 0], [0.16, 0.3, 0], [0, 0.34, -0.04], [-0.22, 0.22, -0.08], [0.22, 0.22, -0.08]].forEach(([x, y, z]) => {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8), bellyMat);
        puff.position.set(x, y, z);
        addOutline(THREE, puff, 1.09);
        head.add(puff);
      });
    } else {
      // bear & panda round ears
      [-0.24, 0.24].forEach((x) => {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), avatarId === 'panda' ? accMat : priMat);
        ear.position.set(x, 0.3, -0.02);
        addOutline(THREE, ear, 1.1);
        head.add(ear);
      });
    }
  }

  function buildGoofyHat(THREE, grad, hatId) {
    const g = new THREE.Group();
    const toon = (hex) => new THREE.MeshToonMaterial({ color: hex, gradientMap: grad });

    if (hatId === 'plunger_hat') {
      const cup = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.24, 12), toon(0xef4444));
      cup.position.y = 0.12;
      addOutline(THREE, cup, 1.09);
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.55, 8), toon(0xd97706));
      stick.position.y = 0.42;
      addOutline(THREE, stick, 1.14);
      g.add(cup, stick);
    } else if (hatId === 'sunglasses') {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.13, 0.08), new THREE.MeshBasicMaterial({ color: 0x111118 }));
      bar.position.set(0, -0.22, 0.3);
      const glint = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.09), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
      glint.position.set(-0.14, -0.21, 0.31);
      g.add(bar, glint);
    } else if (hatId === 'rubber_duck') {
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), toon(0xfacc15));
      body.scale.set(1, 0.85, 1.25);
      body.position.y = 0.14;
      addOutline(THREE, body, 1.09);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), toon(0xfde047));
      head.position.set(0, 0.28, 0.12);
      addOutline(THREE, head, 1.1);
      const beak = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.05, 0.1), toon(0xf97316));
      beak.position.set(0, 0.27, 0.24);
      g.add(body, head, beak);
    } else if (hatId === 'propeller') {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), toon(0x38bdf8));
      addOutline(THREE, cap, 1.07);
      const bladeWrap = new THREE.Group();
      bladeWrap.position.y = 0.32;
      bladeWrap.userData = { isPropeller: true };
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.04, 0.09), toon(0xef4444));
      addOutline(THREE, blade, 1.1);
      bladeWrap.add(blade);
      g.add(cap, bladeWrap);
    } else if (hatId === 'gold_crown') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.22, 0.18, 8), toon(0xfacc15));
      base.position.y = 0.09;
      addOutline(THREE, base, 1.09);
      for (let i = 0; i < 4; i += 1) {
        const ang = (i / 4) * Math.PI * 2;
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 4), toon(0xfde047));
        tip.position.set(Math.cos(ang) * 0.19, 0.24, Math.sin(ang) * 0.19);
        addOutline(THREE, tip, 1.1);
        g.add(tip);
      }
      g.add(base);
    } else if (hatId === 'party_cone') {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.48, 10), toon(0xe879f9));
      cone.position.y = 0.24;
      addOutline(THREE, cone, 1.08);
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), toon(0xfde047));
      pom.position.y = 0.5;
      g.add(cone, pom);
    } else if (hatId === 'chef_hat') {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.16, 10), toon(0xf8fafc));
      band.position.y = 0.08;
      addOutline(THREE, band, 1.08);
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), toon(0xffffff));
      puff.position.y = 0.28;
      addOutline(THREE, puff, 1.07);
      g.add(band, puff);
    } else {
      // tp_crown: giant toilet-paper roll hat!
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.28, 12), toon(0xf8fafc));
      roll.position.y = 0.14;
      roll.rotation.z = 0.14;
      addOutline(THREE, roll, 1.08);
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.3, 8), new THREE.MeshBasicMaterial({ color: 0x78350f }));
      roll.add(core);
      g.add(roll);
    }
    return g;
  }

  function buildAvatar(THREE, grad, name, avatarId = 'bear', hatId = 'tp_crown') {
    const pal = getAnimalPalette(avatarId);
    const group = new THREE.Group();
    const humanGroup = new THREE.Group();
    const bodyMat = new THREE.MeshToonMaterial({ color: pal.primary, gradientMap: grad });
    const limbHex = avatarId === 'panda' ? pal.accent : pal.secondary;
    const limbMat = new THREE.MeshToonMaterial({ color: limbHex, gradientMap: grad });

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.58, 6, 12), bodyMat);
    body.position.y = 0.85;
    addOutline(THREE, body, 1.07);

    const headGeo = new THREE.BoxGeometry(0.56, 0.54, 0.56);
    const faceTex = {
      calm: createFaceTexture(THREE, 'calm', pal.primary, avatarId),
      sweat: createFaceTexture(THREE, 'sweat', pal.primary, avatarId),
      panic: createFaceTexture(THREE, 'panic', pal.primary, avatarId),
    };
    const headMats = [
      bodyMat,
      bodyMat,
      bodyMat,
      bodyMat,
      new THREE.MeshToonMaterial({ map: faceTex.calm, gradientMap: grad }),
      bodyMat,
    ];
    const head = new THREE.Mesh(headGeo, headMats);
    head.position.y = 1.56;
    addOutline(THREE, head, 1.06);

    // Unique 3D species features (ears, beak, snout, tail, wool!)
    addAnimalFeatures(THREE, grad, head, body, avatarId, pal);

    // Goofy accessory hat perched on top of head
    const hat = buildGoofyHat(THREE, grad, hatId);
    hat.position.set(0, 0.28, 0);
    head.add(hat);

    const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.42, 4, 8), avatarId === 'panda' ? limbMat : bodyMat);
    armL.position.set(-0.46, 0.92, 0);
    addOutline(THREE, armL, 1.09);

    const armR = armL.clone();
    armR.position.x = 0.46;

    const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.36, 4, 8), limbMat);
    legL.position.set(-0.18, 0.32, 0);
    addOutline(THREE, legL, 1.09);

    const legR = legL.clone();
    legR.position.x = 0.18;

    const heldAnchor = new THREE.Group();
    heldAnchor.position.set(0.5, 0.95, 0.32);

    humanGroup.add(body, head, armL, armR, legL, legR, heldAnchor);

    const poopGroup = buildPoopGhost(THREE, grad);
    // Keep wearing a mini version of the player's goofy hat even as a Poop Ghost!
    const ghostHat = buildGoofyHat(THREE, grad, hatId);
    ghostHat.scale.setScalar(0.75);
    ghostHat.position.set(0, 0.95, 0);
    poopGroup.add(ghostHat);
    poopGroup.visible = false;

    const starHalo = buildDizzyStars(THREE);

    const tag = createSignSprite(THREE, String(name || 'Người chơi').slice(0, 16), '#ffe082', 'rgba(17,17,24,0.84)', 256, 64, 1.9, 0.48);
    tag.position.y = 2.45;

    group.add(humanGroup, poopGroup, starHalo, tag);
    return {
      group, humanGroup, poopGroup, starHalo, hat, ghostHat,
      body, head, armL, armR, legL, legR, heldAnchor, tag,
      faceTex, faceMat: headMats[4], mood: 'calm', heldItemId: '', bodyMat,
      avatarId, hatId,
      baseX: 0, baseY: 0, baseZ: 0,
      prevX: 0, prevZ: 0, speed: 0,
      isGhost: false, isClench: false, isSeated: false,
      pressure: 0, emoteCode: 0,
      tumbleTimer: 0, tumbleDur: 0.85,
      fartTimer: 0, sweatCd: 0,
    };
  }

  /**
   * Signature We Gotta Go monster: TP Mummy (Xác Ướp Giấy Vệ Sinh)!
   * Variant 2 = Glowing Ectoplasm Specter (for Hard mode 2nd monster).
   */
  function buildMonster(THREE, grad, isSpecter = false) {
    const group = new THREE.Group();
    if (isSpecter) {
      const mat = new THREE.MeshToonMaterial({ color: 0x10b981, emissive: 0x059669, emissiveIntensity: 0.65, transparent: true, opacity: 0.88, gradientMap: grad });
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.75, 2.35, 10), mat);
      body.position.y = 1.25;
      addOutline(THREE, body, 1.06, 0x022c22);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.52, 12, 10), mat);
      head.position.y = 2.35;
      addOutline(THREE, head, 1.07, 0x022c22);
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
      const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), eyeMat);
      eyeL.position.set(-0.2, 2.4, 0.42);
      const eyeR = eyeL.clone();
      eyeR.position.x = 0.2;
      const halo = new THREE.PointLight(0x34d399, 3.0, 13, 0.45);
      halo.position.set(0, 2.2, 0.4);
      group.add(body, head, eyeL, eyeR, halo);
      return group;
    }

    const wrapMat = new THREE.MeshToonMaterial({ color: 0xf1f5f9, gradientMap: grad });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });

    // Stacked TP bandage torso rings
    for (let i = 0; i < 4; i += 1) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.48 - i * 0.03, 0.52 - i * 0.03, 0.42, 10), wrapMat);
      seg.position.y = 0.45 + i * 0.42;
      seg.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.06;
      addOutline(THREE, seg, 1.07, 0x111118);
      group.add(seg);
    }

    // Head + TP Roll Crown
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 10), wrapMat);
    head.position.y = 2.22;
    addOutline(THREE, head, 1.07, 0x111118);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.36, 10), wrapMat);
    crown.position.set(0, 2.75, -0.04);
    crown.rotation.z = 0.14;
    addOutline(THREE, crown, 1.09, 0x111118);

    // Outstretched zombie/mummy arms
    const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.72, 4, 8), wrapMat);
    armL.position.set(-0.62, 1.62, 0.42);
    armL.rotation.x = Math.PI / 2.2;
    addOutline(THREE, armL, 1.09);
    const armR = armL.clone();
    armR.position.x = 0.62;

    // Glowing mischievous eyes
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), eyeMat);
    eyeL.position.set(-0.18, 2.28, 0.38);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.18;

    // Fluttering toilet paper trailing strip
    const trail = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 1.45),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide }),
    );
    trail.position.set(0, 1.55, -0.68);
    trail.rotation.x = 0.45;
    trail.userData = { isTrail: true };

    const halo = new THREE.PointLight(0x86efac, 2.8, 12, 0.45);
    halo.position.set(0, 2.1, 0.4);

    group.add(head, crown, armL, armR, eyeL, eyeR, trail, halo);
    return group;
  }

  function buildTurdMob(THREE, grad) {
    const group = new THREE.Group();
    const brown = new THREE.MeshToonMaterial({ color: 0x78350f, gradientMap: grad });
    const corn = new THREE.MeshToonMaterial({ color: 0xfde047, emissive: 0xca8a04, emissiveIntensity: 0.25, gradientMap: grad });
    const b1 = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.14, 7, 12), brown);
    b1.rotation.x = Math.PI / 2; b1.position.y = 0.16; addOutline(THREE, b1, 1.1);
    const b2 = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.12, 7, 12), brown);
    b2.rotation.x = Math.PI / 2; b2.position.y = 0.34; addOutline(THREE, b2, 1.1);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.32, 10), brown);
    tip.position.y = 0.54; addOutline(THREE, tip, 1.1);
    // Corn nuggets
    for (let i = 0; i < 4; i += 1) {
      const k = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), corn);
      const a = (i / 4) * Math.PI * 2 + 0.5;
      k.position.set(Math.cos(a) * 0.32, 0.24 + (i % 2) * 0.14, Math.sin(a) * 0.32);
      group.add(k);
    }
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), eyeMat);
    eyeL.position.set(-0.11, 0.42, 0.24);
    const eyeR = eyeL.clone(); eyeR.position.x = 0.11;
    group.add(b1, b2, tip, eyeL, eyeR);
    return group;
  }

  function buildTapeworm(THREE, grad) {
    const group = new THREE.Group();
    const pale = new THREE.MeshToonMaterial({ color: 0xfef3c7, emissive: 0xd97706, emissiveIntensity: 0.12, gradientMap: grad });
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.08, 12), new THREE.MeshBasicMaterial({ color: 0x1a120b }));
    hole.position.y = 0.04;
    group.add(hole);
    const body = new THREE.Group();
    for (let i = 0; i < 6; i += 1) {
      const seg = new THREE.Mesh(new THREE.SphereGeometry(0.32 - i * 0.025, 10, 8), pale);
      seg.position.set(0, 0.28 + i * 0.34, Math.sin(i * 0.8) * 0.12);
      addOutline(THREE, seg, 1.08);
      body.add(seg);
    }
    const maw = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.06, 6, 12), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    maw.position.set(0, 2.05, 0.22);
    body.add(maw);
    group.userData = { body };
    group.add(body);
    return group;
  }

  function buildHpBarSprite(THREE) {
    const canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 16;
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(1.3, 0.22, 1);
    sp.position.y = 2.6;
    sp.renderOrder = 22;
    sp.visible = false;
    sp.userData = { canvas, tex, lastPct: -1 };
    return sp;
  }

  function updateHpBarSprite(sp, hpPct) {
    if (!sp || !sp.userData) return;
    if (hpPct >= 0.99 || hpPct <= 0) {
      sp.visible = false;
      return;
    }
    sp.visible = true;
    const rounded = Math.round(hpPct * 100);
    if (sp.userData.lastPct === rounded) return;
    sp.userData.lastPct = rounded;
    const ctx = sp.userData.canvas.getContext('2d');
    ctx.clearRect(0, 0, 96, 16);
    ctx.fillStyle = '#09060f';
    ctx.fillRect(0, 0, 96, 16);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(3, 3, Math.max(2, Math.round(90 * (rounded / 100))), 10);
    sp.userData.tex.needsUpdate = true;
  }

  window.createWeGottaGo3D = function createWeGottaGo3D(container) {
    let THREE = null;
    let renderer = null;
    let scene = null;
    let camera = null;
    let grad = null;
    let rafId = null;
    let currentMapKey = null;
    let worldGroup = null;
    let mounted = false;
    let onFrameTick = null;
    let lastTime = 0;

    let doorGroup = null;
    let padlockMeshes = [];
    let flickerLights = [];
    let flashlight = null;
    let viewmodelRoot = null;
    let viewmodelArmMat = null;
    let viewmodelAvatarId = null;
    let viewmodelItemId = null;
    let viewmodelItemGroup = null;
    let viewmodelSwing = 0;

    const avatars = new Map();
    const monsterMeshes = new Map();
    const itemMeshes = new Map();
    const toiletMeshes = new Map();
    const projMeshes = new Map();
    const particles = [];
    const comicPops = [];

    const AVATAR_COLORS = [0x38bdf8, 0xfb7185, 0x4ade80, 0xfbbf24, 0xa78bfa, 0x2dd4bf, 0xf97316, 0xe879f9];

    function spawnComicPop(text, x, y, z, bg = 'rgba(250, 204, 21, 0.95)', border = '#111118') {
      if (!scene || !THREE) return;
      const tex = makeCanvasTex(THREE, 300, 88, (ctx) => {
        ctx.fillStyle = bg;
        ctx.strokeStyle = border;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.roundRect(10, 10, 280, 68, 22);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#111118';
        ctx.font = '900 30px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(text || ''), 150, 45);
      });
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
      const sp = new THREE.Sprite(mat);
      sp.position.set(x, y, z);
      sp.scale.set(2.5, 0.74, 1);
      sp.renderOrder = 20;
      scene.add(sp);
      comicPops.push({ sprite: sp, life: 1.35, maxLife: 1.35, baseScaleX: 2.5, baseScaleY: 0.74 });
    }

    function clearDynamicObjects() {
      avatars.forEach((a) => scene && scene.remove(a.group));
      avatars.clear();
      monsterMeshes.forEach((m) => scene && scene.remove(m));
      monsterMeshes.clear();
      itemMeshes.forEach((m) => scene && scene.remove(m));
      itemMeshes.clear();
      toiletMeshes.forEach((m) => scene && scene.remove(m));
      toiletMeshes.clear();
      projMeshes.forEach((m) => scene && scene.remove(m));
      projMeshes.clear();
      particles.forEach((p) => scene && scene.remove(p.mesh));
      particles.length = 0;
      comicPops.forEach((c) => scene && scene.remove(c.sprite));
      comicPops.length = 0;
    }

    function disposeObjectTree(root) {
      if (!root) return;
      root.traverse((obj) => {
        if (obj.geometry && typeof obj.geometry.dispose === 'function') {
          obj.geometry.dispose();
        }
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            if (m && m.map && typeof m.map.dispose === 'function') m.map.dispose();
            if (m && typeof m.dispose === 'function') m.dispose();
          });
        }
      });
    }

    function buildMapGeometry(themeId, mapSeed) {
      if (worldGroup && scene) {
        scene.remove(worldGroup);
        disposeObjectTree(worldGroup);
        worldGroup = null;
      }
      clearDynamicObjects();
      padlockMeshes = [];
      flickerLights = [];
      doorGroup = null;

      const map = window.WeGottaGoMaps ? window.WeGottaGoMaps.getMap(themeId, mapSeed) : null;
      if (!map) return;

      worldGroup = new THREE.Group();
      scene.add(worldGroup);

      const isPoothulu = themeId === 'poothulu';
      const isCrypt = themeId === 'crypt';
      const bgColor = isPoothulu ? 0x101c12 : isCrypt ? 0x1a1512 : 0x19162b;
      scene.background = new THREE.Color(bgColor);
      scene.fog = new THREE.FogExp2(bgColor, 0.0095);

      // Rich cartoon-night lighting (attached to worldGroup so rebuild disposes cleanly)
      worldGroup.add(new THREE.AmbientLight(isPoothulu ? 0xbef264 : 0xc4b5fd, 0.85));
      worldGroup.add(new THREE.HemisphereLight(0xe0e7ff, 0x3b2f4a, 0.95));
      const dirLight = new THREE.DirectionalLight(0xfef3c7, 0.85);
      dirLight.position.set(18, 30, 16);
      worldGroup.add(dirLight);

      // Base Floor (86 x 86)
      const baseFloorTex = createFloorZoneTex(THREE, isPoothulu ? 'poothulu_slime' : isCrypt ? 'crypt_stone' : 'wood_dark', 84, 84);
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(86, 86),
        new THREE.MeshToonMaterial({ map: baseFloorTex, gradientMap: grad }),
      );
      floor.rotation.x = -Math.PI / 2;
      worldGroup.add(floor);

      // Distinct themed floor zones
      (map.floorZones || []).forEach((fz) => {
        const tex = createFloorZoneTex(THREE, fz.style, fz.w, fz.d);
        const zone = new THREE.Mesh(
          new THREE.PlaneGeometry(fz.w, fz.d),
          new THREE.MeshToonMaterial({ map: tex, gradientMap: grad }),
        );
        zone.rotation.x = -Math.PI / 2;
        zone.position.set(fz.x, 0.02, fz.z);
        worldGroup.add(zone);
      });

      // Abyss Pits (dark hole + crimson/purple danger rim, NO point lights!)
      const pitFillMat = new THREE.MeshBasicMaterial({ color: 0x050308 });
      const pitRimMat = new THREE.MeshBasicMaterial({ color: isPoothulu ? 0x7e22ce : 0x991b1b, side: THREE.DoubleSide });
      (map.pits || []).forEach((pit) => {
        const hole = new THREE.Mesh(new THREE.PlaneGeometry(pit.w, pit.d), pitFillMat);
        hole.rotation.x = -Math.PI / 2;
        hole.position.set(pit.x, 0.035, pit.z);
        worldGroup.add(hole);
        const rimOuter = new THREE.Mesh(new THREE.PlaneGeometry(pit.w + 0.35, pit.d + 0.35), pitRimMat);
        rimOuter.rotation.x = -Math.PI / 2;
        rimOuter.position.set(pit.x, 0.028, pit.z);
        worldGroup.add(rimOuter);
      });

      // Ceiling (height 5.8m)
      const ceil = new THREE.Mesh(
        new THREE.PlaneGeometry(86, 86),
        new THREE.MeshBasicMaterial({ color: isPoothulu ? 0x162116 : isCrypt ? 0x221b18 : 0x241936, side: THREE.DoubleSide }),
      );
      ceil.rotation.x = Math.PI / 2;
      ceil.position.y = 5.8;
      worldGroup.add(ceil);

      // Pre-build wall textures
      const wallTex = {
        main: createWallTex(THREE, isPoothulu ? 'poothulu' : isCrypt ? 'crypt' : 'mansion'),
        restroom: createWallTex(THREE, 'restroom'),
        crypt: createWallTex(THREE, 'crypt'),
        shelf: createWallTex(THREE, 'shelf'),
      };

      map.walls.forEach((w) => {
        const tex =
          w.kind === 'restroom'
            ? wallTex.restroom
            : w.kind === 'crypt'
              ? wallTex.crypt
              : w.kind === 'shelf' || w.kind === 'desk' || w.kind === 'bench'
                ? wallTex.shelf
                : wallTex.main;
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(w.w, w.h, w.d),
          new THREE.MeshToonMaterial({ map: tex, gradientMap: grad }),
        );
        mesh.position.set(w.x, w.h / 2, w.z);
        addOutline(THREE, mesh, 1.012, 0x0a0a14);
        worldGroup.add(mesh);
      });

      // Exit Door (grand chained restroom entrance)
      doorGroup = new THREE.Group();
      const d = map.exitDoor;
      const isVertical = d.blocker.w < d.blocker.d;
      const doorTex = createExitDoorTexture(THREE);
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(d.blocker.w, d.blocker.h, d.blocker.d),
        new THREE.MeshToonMaterial({ map: doorTex, emissive: 0x4c1d95, emissiveIntensity: 0.35, gradientMap: grad }),
      );
      panel.position.set(d.x, d.blocker.h / 2, d.z);
      addOutline(THREE, panel, 1.025);
      doorGroup.add(panel);

      const exitSign = createSignSprite(THREE, '🚽 PHÒNG NGAI SỨ (WC)', '#4ade80', 'rgba(15, 45, 32, 0.94)', 330, 66, 4.4, 0.88);
      exitSign.position.set(d.x, 5.2, d.z);
      worldGroup.add(exitSign);

      const exitLight = new THREE.PointLight(0x4ade80, 3.0, 20, 0.4);
      exitLight.position.set(d.x + d.dirX * 2.0, 4.2, d.z + d.dirZ * 2.0);
      worldGroup.add(exitLight);

      for (let i = 0; i < 4; i += 1) {
        const lock = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.36),
          new THREE.MeshToonMaterial({ color: 0xe879f9, emissive: 0xa855f7, emissiveIntensity: 1.0, gradientMap: grad }),
        );
        const offset = (i - 1.5) * 0.95;
        lock.position.set(
          d.x + (isVertical ? d.dirX * 0.82 : offset),
          1.9 + (i % 2) * 0.35,
          d.z + (isVertical ? offset : d.dirZ * 0.82),
        );
        addOutline(THREE, lock, 1.16);
        doorGroup.add(lock);
        padlockMeshes.push(lock);
      }
      worldGroup.add(doorGroup);

      // Exit toilets row inside restroom wing
      map.exitToilets.forEach((et) => {
        const tm = buildToiletMesh(THREE, grad, true);
        tm.position.set(et.x, 0, et.z);
        worldGroup.add(tm);
      });

      // Chandeliers (max 6 lit point lights total -> <=7 including exit light)
      let lightCount = 0;
      (map.chandeliers || []).forEach((ch, idx) => {
        const model = buildChandelier(THREE, grad, ch.color);
        model.position.set(ch.x, 5.75, ch.z);
        worldGroup.add(model);
        if (ch.hasLight && lightCount < 6) {
          lightCount += 1;
          const pl = new THREE.PointLight(ch.color || 0xfde68a, 2.2, 28, 0.35);
          pl.position.set(ch.x, 4.35, ch.z);
          worldGroup.add(pl);
          flickerLights.push({ light: pl, phase: idx * 1.7, base: 2.2 });
        }
      });

      // Decorative storytelling props
      const portraitTexs = [0, 1, 2].map((v) => createPortraitTex(THREE, v));
      const windowTex = createWindowTex(THREE);
      (map.decorProps || []).forEach((pr) => {
        let obj = null;
        if (pr.type === 'tp_pyramid') {
          obj = buildTpPyramid(THREE, grad);
          obj.position.set(pr.x, 0, pr.z);
        } else if (pr.type === 'portrait') {
          obj = new THREE.Mesh(
            new THREE.PlaneGeometry(1.9, 2.4),
            new THREE.MeshBasicMaterial({ map: portraitTexs[(pr.variant || 0) % 3], side: THREE.DoubleSide }),
          );
          obj.position.set(pr.x, 2.8, pr.z);
        } else if (pr.type === 'window') {
          obj = new THREE.Mesh(
            new THREE.PlaneGeometry(3.2, 4.2),
            new THREE.MeshBasicMaterial({ map: windowTex, side: THREE.DoubleSide }),
          );
          obj.position.set(pr.x, 3.0, pr.z);
        } else if (pr.type === 'sink_mirror') {
          obj = buildSinkMirror(THREE, grad);
          obj.position.set(pr.x, 0, pr.z);
        } else if (pr.type === 'torch') {
          obj = buildCryptTorch(THREE);
          obj.position.set(pr.x, 2.8, pr.z);
        } else if (pr.type === 'dining_candles') {
          obj = buildDiningCandles(THREE);
          obj.position.set(pr.x, 0, pr.z);
        }
        if (obj) {
          obj.rotation.y = pr.rotY || 0;
          worldGroup.add(obj);
        }
      });

      if (!camera.parent) scene.add(camera);
    }

    function spawnParticles(type, x, y, z) {
      if (!scene || !THREE) return;
      const isFart = type === 'fart';
      const isUnlock = type === 'unlock' || type === 'pants_saved';
      const color = isFart ? 0x4ade80 : isUnlock ? 0xc084fc : 0x854d0e;
      const count = isFart ? 10 : 12;
      for (let i = 0; i < count; i += 1) {
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(isFart ? 0.24 : 0.14, 6, 6),
          new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }),
        );
        mesh.position.set(x, y, z);
        scene.add(mesh);
        particles.push({
          mesh,
          vx: (Math.random() - 0.5) * (isFart ? 2.8 : 4.5),
          vy: 1.0 + Math.random() * 2.5,
          vz: (Math.random() - 0.5) * (isFart ? 2.8 : 4.5),
          life: isFart ? 0.9 : 0.7,
          maxLife: isFart ? 0.9 : 0.7,
        });
      }
    }

    function setupViewmodel() {
      viewmodelRoot = new THREE.Group();
      viewmodelRoot.position.set(0.42, -0.34, -0.62);

      viewmodelArmMat = new THREE.MeshToonMaterial({ color: 0xffd8b0, gradientMap: grad });
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.36, 4, 8), viewmodelArmMat);
      arm.rotation.x = Math.PI * 0.42;
      arm.rotation.z = 0.25;
      arm.position.set(0.04, -0.1, 0.18);
      addOutline(THREE, arm, 1.09);
      viewmodelRoot.add(arm);

      camera.add(viewmodelRoot);

      flashlight = new THREE.SpotLight(0xfff9db, 0, 38, Math.PI / 4.6, 0.45, 0.65);
      flashlight.position.set(0.18, -0.08, -0.1);
      flashlight.target.position.set(0, -0.05, -10);
      camera.add(flashlight);
      camera.add(flashlight.target);

      const selfGlow = new THREE.PointLight(0xe9d5ff, 0.9, 12, 0.5);
      camera.add(selfGlow);
    }

    function setHeldItemViewmodel(itemId) {
      if (!viewmodelRoot || !THREE || viewmodelItemId === itemId) return;
      viewmodelItemId = itemId;
      if (viewmodelItemGroup) {
        viewmodelRoot.remove(viewmodelItemGroup);
        viewmodelItemGroup = null;
      }
      if (itemId) {
        const g = buildItemMesh(THREE, grad, itemId);
        g.scale.setScalar(0.85);
        g.position.set(-0.04, 0.08, -0.12);
        viewmodelRoot.add(g);
        viewmodelItemGroup = g;
      }
    }

    function handleResize() {
      if (!renderer || !camera || !container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }

    function loop(ts) {
      if (!mounted) return;
      rafId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, lastTime ? (ts - lastTime) / 1000 : 0.016);
      lastTime = ts;

      const sec = ts * 0.001;
      for (let i = 0; i < flickerLights.length; i += 1) {
        const fl = flickerLights[i];
        const wave = Math.sin(sec * 2.0 + fl.phase) * Math.sin(sec * 9.0 + fl.phase);
        fl.light.intensity = wave > 0.92 ? fl.base * 0.55 : fl.base;
      }

      // Animate TP Mummy fluttering trails
      monsterMeshes.forEach((mm) => {
        mm.children.forEach((ch) => {
          if (ch.userData && ch.userData.isTrail) {
            ch.rotation.x = 0.45 + Math.sin(sec * 8) * 0.18;
          }
        });
      });

      // Animate goofy teammate avatars (penguin waddle, critical sweat/stink, fart recoil, ragdoll tumble, toilet strain, poop ghost, emotes!)
      avatars.forEach((av) => {
        if (av.isGhost) {
          av.humanGroup.visible = false;
          av.poopGroup.visible = true;
          av.starHalo.visible = false;
          // Ground playable poo crawl (or held chest-height when carried!)
          const crawlSquish = av.carriedBy ? 0 : Math.sin(sec * 8) * 0.08;
          const posY = av.carriedBy ? av.baseY : 0;
          av.group.position.set(av.baseX, posY, av.baseZ);
          av.poopGroup.scale.set(1 + crawlSquish, 1 - crawlSquish, 1 + crawlSquish);
          av.poopGroup.rotation.z = Math.sin(sec * 6) * 0.1;
          if (av.poopGroup.userData) {
            av.poopGroup.userData.armL.rotation.z = 0.7 + Math.sin(sec * 9) * 0.35;
            av.poopGroup.userData.armR.rotation.z = -0.7 - Math.sin(sec * 9) * 0.35;
          }
          av.tag.position.y = 1.45;
          return;
        }

        av.humanGroup.visible = true;
        av.poopGroup.visible = false;
        av.tag.position.y = 2.25;

        // Decay timers
        if (av.tumbleTimer > 0) av.tumbleTimer = Math.max(0, av.tumbleTimer - dt);
        if (av.fartTimer > 0) av.fartTimer = Math.max(0, av.fartTimer - dt);

        // Reset defaults
        av.humanGroup.position.set(0, 0, 0);
        av.humanGroup.rotation.set(0, 0, 0);
        av.head.position.set(0, 1.56, 0);
        av.body.scale.set(1, 1, 1);
        av.armL.rotation.set(0, 0, 0);
        av.armR.rotation.set(0, 0, 0);
        av.legL.rotation.set(0, 0, 0);
        av.legR.rotation.set(0, 0, 0);
        av.starHalo.visible = false;

        let yOff = 0;
        const moving = av.speed > 0.35;

        if (av.tumbleTimer > 0) {
          // Ragdoll launch + dizzy stars from Kick / Rear Poke!
          const prog = 1 - av.tumbleTimer / Math.max(0.1, av.tumbleDur);
          yOff = Math.sin(prog * Math.PI) * 1.35;
          av.humanGroup.rotation.x = -1.25 * Math.sin(prog * Math.PI);
          av.humanGroup.rotation.z = Math.sin(sec * 20) * 0.25;
          av.armL.rotation.x = -2.4 + Math.sin(sec * 26) * 0.6;
          av.armR.rotation.x = -2.4 - Math.sin(sec * 26) * 0.6;
          av.legL.rotation.x = Math.sin(sec * 24) * 0.7;
          av.legR.rotation.x = -Math.sin(sec * 24) * 0.7;
          av.starHalo.visible = true;
          av.starHalo.rotation.y += dt * 7;
        } else if (av.isSeated) {
          // Intense toilet straining shake!
          av.humanGroup.position.y = -0.35;
          av.humanGroup.rotation.x = 0.28;
          av.legL.rotation.x = -1.3;
          av.legR.rotation.x = -1.3;
          av.armL.rotation.set(-0.9, 0, -0.35);
          av.armR.rotation.set(-0.9, 0, 0.35);
          av.head.position.x = Math.sin(sec * 28) * 0.04;
        } else if (av.emoteCode === 1) {
          // SOS frantic arm-wave + bounce
          yOff = Math.abs(Math.sin(sec * 11)) * 0.38;
          av.armL.rotation.set(-2.8, 0, -0.35 + Math.sin(sec * 18) * 0.4);
          av.armR.rotation.set(-2.8, 0, 0.35 - Math.sin(sec * 18) * 0.4);
          av.head.position.x = Math.sin(sec * 22) * 0.04;
        } else if (av.emoteCode === 2) {
          // Cheeky twerk butt-bounce emote!
          av.humanGroup.rotation.x = 0.55;
          av.humanGroup.position.y = Math.abs(Math.sin(sec * 16)) * 0.22;
          av.humanGroup.rotation.z = Math.sin(sec * 10) * 0.14;
          av.armL.rotation.set(-0.7, 0, -0.4);
          av.armR.rotation.set(-0.7, 0, 0.4);
          av.body.scale.set(1.08, 0.9, 1.12);
        } else if (av.fartTimer > 0) {
          // Fart recoil squat & thrust
          av.humanGroup.rotation.x = 0.42;
          av.humanGroup.position.y = -0.14;
          av.armL.rotation.set(-0.8, 0, -0.5);
          av.armR.rotation.set(-0.8, 0, 0.5);
        } else if (av.isClench || av.pressure >= 75) {
          // Penguin waddle + holding belly/butt!
          const waddle = moving ? Math.sin(sec * 14) : Math.sin(sec * 7) * 0.4;
          av.humanGroup.rotation.z = waddle * 0.16;
          av.humanGroup.rotation.x = 0.18;
          av.body.scale.set(1.06, 0.88, 1.06);
          av.armL.rotation.set(-0.95, 0, -0.55);
          av.armR.rotation.set(-0.95, 0, 0.55);
          av.legL.rotation.set(waddle * 0.35, 0, -0.16);
          av.legR.rotation.set(-waddle * 0.35, 0, 0.16);
        } else if (av.isCarrying) {
          av.armL.rotation.set(-1.35, 0, -0.2);
          av.armR.rotation.set(-1.35, 0, 0.2);
          if (moving) {
            const swing = Math.sin(sec * 10);
            av.legL.rotation.x = -swing * 0.7;
            av.legR.rotation.x = swing * 0.7;
          }
        } else if (moving) {
          const swing = Math.sin(sec * 10);
          av.armL.rotation.x = swing * 0.65;
          av.armR.rotation.x = -swing * 0.65;
          av.legL.rotation.x = -swing * 0.7;
          av.legR.rotation.x = swing * 0.7;
        }

        // CRITICAL (>=85%) frantic tremor + sweat drops + leaking green stink wisps!
        if (av.pressure >= 85 && !av.isSeated) {
          av.head.position.x += (Math.random() - 0.5) * 0.08;
          av.sweatCd -= dt;
          if (av.sweatCd <= 0) {
            av.sweatCd = 0.28;
            // Blue sweat droplet popping from head
            const drop = new THREE.Mesh(
              new THREE.SphereGeometry(0.08, 5, 5),
              new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 }),
            );
            drop.position.set(av.baseX + (Math.random() - 0.5) * 0.4, av.baseY + 1.85, av.baseZ + (Math.random() - 0.5) * 0.4);
            scene.add(drop);
            particles.push({ mesh: drop, vx: (Math.random() - 0.5) * 2.2, vy: 1.8, vz: (Math.random() - 0.5) * 2.2, life: 0.45, maxLife: 0.45 });
            // Green stink wisp leaking from waist
            const stink = new THREE.Mesh(
              new THREE.SphereGeometry(0.16, 5, 5),
              new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.65 }),
            );
            stink.position.set(av.baseX, av.baseY + 0.85, av.baseZ);
            scene.add(stink);
            particles.push({ mesh: stink, vx: (Math.random() - 0.5) * 0.8, vy: 1.1, vz: (Math.random() - 0.5) * 0.8, life: 0.6, maxLife: 0.6 });
          }
        }

        av.group.position.set(av.baseX, av.baseY + yOff, av.baseZ);

        // Spin propeller cap if worn
        if (av.hat) {
          av.hat.children.forEach((ch) => {
            if (ch.userData && ch.userData.isPropeller) ch.rotation.y += dt * 14;
          });
        }
      });

      // Animate floating comic pop-ups
      for (let i = comicPops.length - 1; i >= 0; i -= 1) {
        const c = comicPops[i];
        c.life -= dt;
        if (c.life <= 0) {
          scene.remove(c.sprite);
          comicPops.splice(i, 1);
          continue;
        }
        const prog = 1 - c.life / c.maxLife;
        const bounce = prog < 0.15 ? 0.5 + (prog / 0.15) * 0.7 : 1.2 - prog * 0.2;
        c.sprite.position.y += dt * 1.15;
        c.sprite.scale.set(c.baseScaleX * bounce, c.baseScaleY * bounce, 1);
        c.sprite.material.opacity = Math.min(1, c.life / 0.45);
      }

      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          scene.remove(p.mesh);
          particles.splice(i, 1);
          continue;
        }
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.mesh.material.opacity = p.life / p.maxLife;
        p.mesh.scale.setScalar(1 + (1 - p.life / p.maxLife) * 1.4);
      }

      if (viewmodelSwing > 0) {
        viewmodelSwing = Math.max(0, viewmodelSwing - dt * 5);
      }

      if (typeof onFrameTick === 'function') {
        onFrameTick(dt, sec);
      }

      if (renderer && scene && camera) {
        renderer.render(scene, camera);
      }
    }

    async function initThree() {
      if (THREE) return true;
      try {
        THREE = await import('three');
      } catch {
        return false;
      }
      grad = createGradientMap(THREE);
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.1, 140);
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.18;
      container.innerHTML = '';
      container.appendChild(renderer.domElement);
      setupViewmodel();
      window.addEventListener('resize', handleResize);
      handleResize();
      return true;
    }

    return {
      async mount(themeId, mapSeedOrOpts = 1, maybeOpts = {}) {
        const isObj = typeof mapSeedOrOpts === 'object' && mapSeedOrOpts !== null;
        const mapSeed = isObj ? 1 : (Number(mapSeedOrOpts) >>> 0);
        const opts = isObj ? mapSeedOrOpts : (maybeOpts || {});
        onFrameTick = opts.onFrameTick || null;
        mounted = true;
        const ok = await initThree();
        if (!ok || !mounted) return false;
        const nextKey = `${themeId || 'mansion'}:${mapSeed}`;
        if (currentMapKey !== nextKey) {
          currentMapKey = nextKey;
          buildMapGeometry(themeId || 'mansion', mapSeed);
        }
        handleResize();
        if (!rafId) {
          lastTime = 0;
          rafId = requestAnimationFrame(loop);
        }
        return true;
      },

      unmount() {
        mounted = false;
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        window.removeEventListener('resize', handleResize);
      },

      triggerSwing() {
        viewmodelSwing = 1.0;
      },

      updateCamera(x, y, z, yaw, pitch, opts = {}) {
        if (!camera) return;
        const { clenching = false, critical = false, ghost = false, moving = false, time = 0, flashlightOn = false, selectedItem = null } = opts;
        // Ground playable poo camera (low crawl, NOT flying!)
        const baseEye = ghost ? 0.68 : clenching ? 1.24 : 1.58;
        const bobY = moving ? Math.sin(time * (ghost ? 12 : clenching ? 10 : 8)) * (ghost ? 0.04 : 0.055) : 0;
        const shake = critical && !ghost ? (Math.random() - 0.5) * 0.055 : 0;
        const waddleRoll = clenching && moving ? Math.sin(time * 9) * 0.06 : 0;

        camera.position.set(x + shake, y + baseEye + bobY, z + shake);
        camera.rotation.order = 'YXZ';
        camera.rotation.set(pitch, yaw, waddleRoll);

        if (flashlight) {
          flashlight.intensity = flashlightOn && !ghost ? 18.0 : 0;
        }

        if (viewmodelRoot) {
          viewmodelRoot.visible = !ghost;
          setHeldItemViewmodel(selectedItem);
          const swingRot = Math.sin(viewmodelSwing * Math.PI) * 0.65;
          if (clenching) {
            viewmodelRoot.position.set(0.16, -0.44, -0.5);
            viewmodelRoot.rotation.set(0.35 + swingRot, 0.3, 0.45);
          } else {
            viewmodelRoot.position.set(0.42, -0.34 + bobY * 0.4, -0.62);
            viewmodelRoot.rotation.set(-swingRot, 0, 0);
          }
        }
      },

      applyRealtimeFrame(frame) {
        if (!scene || !THREE || !frame) return;

        if (doorGroup) {
          doorGroup.visible = !frame.doorOpen;
          padlockMeshes.forEach((lk, i) => {
            lk.visible = i < (frame.locksRemaining || 0);
            lk.rotation.y += 0.04;
          });
        }

        const myId = frame.me ? frame.me.id : null;
        if (frame.me && frame.me.avatarId && viewmodelArmMat && viewmodelAvatarId !== frame.me.avatarId) {
          viewmodelAvatarId = frame.me.avatarId;
          const myPal = getAnimalPalette(frame.me.avatarId);
          viewmodelArmMat.color.set(myPal.primary);
        }
        const seenPlayers = new Set();
        (frame.players || []).forEach((pt) => {
          const [id, name, x, y, z, yaw, , pressure, flags, heldItem, emoteCode, avatarId, hatId, carriedBy] = pt;
          if (id === myId) return;
          seenPlayers.add(id);
          let av = avatars.get(id);
          if (!av) {
            av = buildAvatar(THREE, grad, name, avatarId || 'bear', hatId || 'tp_crown');
            av.prevX = x;
            av.prevZ = z;
            avatars.set(id, av);
            scene.add(av.group);
          }
          const isGhost = Boolean(flags & 2);
          const isClench = Boolean(flags & 4);
          const isSeated = Boolean(flags & 32);
          const isCarrying = Boolean(flags & 512);

          av.speed = Math.hypot(x - av.prevX, z - av.prevZ) * 15;
          av.prevX = x;
          av.prevZ = z;
          av.baseX = x;
          av.baseY = y;
          av.baseZ = z;
          av.group.rotation.y = yaw + Math.PI;
          av.isGhost = isGhost;
          av.isClench = isClench;
          av.isSeated = isSeated;
          av.isCarrying = isCarrying;
          av.carriedBy = carriedBy || '';
          av.pressure = pressure || 0;
          av.emoteCode = emoteCode || 0;

          const mood = pressure >= 85 ? 'panic' : pressure >= 55 ? 'sweat' : 'calm';
          if (av.mood !== mood) {
            av.mood = mood;
            av.faceMat.map = av.faceTex[mood];
            av.faceMat.needsUpdate = true;
          }

          if (av.heldItemId !== heldItem) {
            av.heldItemId = heldItem;
            while (av.heldAnchor.children.length > 0) av.heldAnchor.remove(av.heldAnchor.children[0]);
            if (heldItem && !isGhost) {
              const im = buildItemMesh(THREE, grad, heldItem);
              im.scale.setScalar(0.8);
              av.heldAnchor.add(im);
            }
          }
        });
        for (const [id, av] of avatars.entries()) {
          if (!seenPlayers.has(id)) {
            scene.remove(av.group);
            avatars.delete(id);
          }
        }

        const seenMonsters = new Set();
        (frame.monsters || []).forEach((mt) => {
          const [id, x, z, yaw, stateCode, type, hpPct, burrowed] = mt;
          seenMonsters.add(id);
          let mm = monsterMeshes.get(id);
          if (!mm) {
            if (type === 'turd_mob') mm = buildTurdMob(THREE, grad);
            else if (type === 'tapeworm') mm = buildTapeworm(THREE, grad);
            else mm = buildMonster(THREE, grad, false);
            const hpBar = buildHpBarSprite(THREE);
            hpBar.position.y = type === 'turd_mob' ? 1.25 : 2.8;
            mm.add(hpBar);
            mm.userData = { ...(mm.userData || {}), hpBar, mType: type };
            monsterMeshes.set(id, mm);
            scene.add(mm);
          }
          if (stateCode === 4 || burrowed === 1) {
            mm.visible = false;
            return;
          }
          mm.visible = true;
          mm.position.set(x, stateCode === 3 ? -0.15 : 0, z);
          mm.rotation.y = yaw;
          mm.rotation.z = stateCode === 3 ? 0.35 : 0;
          if (mm.userData && mm.userData.mType === 'tapeworm' && mm.userData.body) {
            mm.userData.body.scale.y = stateCode === 5 ? 1.15 : 0.9;
          }
          if (mm.userData && mm.userData.hpBar) {
            updateHpBarSprite(mm.userData.hpBar, hpPct === undefined ? 1 : hpPct);
          }
        });
        for (const [id, mm] of monsterMeshes.entries()) {
          if (!seenMonsters.has(id)) {
            scene.remove(mm);
            monsterMeshes.delete(id);
          }
        }

        const seenItems = new Set();
        (frame.items || []).forEach((it) => {
          const [uid, itemId, x, z] = it;
          seenItems.add(uid);
          let wrap = itemMeshes.get(uid);
          if (!wrap) {
            wrap = new THREE.Group();
            const inner = buildItemMesh(THREE, grad, itemId);
            inner.position.y = 0.72;
            wrap.add(inner);

            const isKey = itemId === 'key';
            const ring = new THREE.Mesh(
              new THREE.RingGeometry(0.35, 0.54, 18),
              new THREE.MeshBasicMaterial({
                color: isKey ? 0xfde047 : 0xc084fc,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: isKey ? 0.9 : 0.5,
              }),
            );
            ring.rotation.x = -Math.PI / 2;
            ring.position.y = 0.05;
            wrap.add(ring);

            if (isKey) {
              const beam = new THREE.Mesh(
                new THREE.CylinderGeometry(0.09, 0.28, 4.4, 8, 1, true),
                new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.24, side: THREE.DoubleSide }),
              );
              beam.position.y = 2.2;
              wrap.add(beam);
            }
            wrap.userData = { inner };
            itemMeshes.set(uid, wrap);
            scene.add(wrap);
          }
          wrap.position.set(x, 0, z);
          if (wrap.userData.inner) {
            wrap.userData.inner.position.y = 0.72 + Math.sin(performance.now() * 0.004 + x) * 0.12;
            wrap.userData.inner.rotation.y = performance.now() * 0.002;
          }
        });
        for (const [uid, mesh] of itemMeshes.entries()) {
          if (!seenItems.has(uid)) {
            scene.remove(mesh);
            itemMeshes.delete(uid);
          }
        }

        (frame.toilets || []).forEach((tl) => {
          const [idx, x, z] = tl;
          let tm = toiletMeshes.get(idx);
          if (!tm) {
            tm = buildToiletMesh(THREE, grad, false);
            tm.position.set(x, 0, z);
            toiletMeshes.set(idx, tm);
            scene.add(tm);
          }
        });

        const seenProj = new Set();
        (frame.projectiles || []).forEach((pr) => {
          const [uid, itemId, x, y, z] = pr;
          seenProj.add(uid);
          let pm = projMeshes.get(uid);
          if (!pm) {
            pm = buildItemMesh(THREE, grad, itemId);
            projMeshes.set(uid, pm);
            scene.add(pm);
          }
          pm.position.set(x, y, z);
          pm.rotation.x += 0.25;
        });
        for (const [uid, pm] of projMeshes.entries()) {
          if (!seenProj.has(uid)) {
            scene.remove(pm);
            projMeshes.delete(uid);
          }
        }

        (frame.fxEvents || []).forEach((fx) => {
          const fxX = fx.x || 0;
          const fxZ = fx.z || 0;
          if (fx.type === 'fart' || fx.type === 'fart_weak') {
            spawnParticles('fart', fxX, 0.85, fxZ);
            spawnComicPop(fx.type === 'fart_weak' ? '💨 xì...' : '💨 BỦM!', fxX, 2.5, fxZ, 'rgba(74, 222, 128, 0.92)');
            const av = avatars.get(fx.playerId);
            if (av) av.fartTimer = 0.45;
          } else if (fx.type === 'fart_perfect') {
            spawnParticles('fart', fxX, 0.95, fxZ);
            spawnComicPop('💨 PERFECT!', fxX, 2.75, fxZ, 'rgba(34, 197, 94, 0.98)');
            const av = avatars.get(fx.playerId);
            if (av) av.fartTimer = 0.6;
          } else if (fx.type === 'shart_spill') {
            spawnParticles('shart', fxX, 0.7, fxZ);
            spawnComicPop('💦 DÍNH QUẦN!', fxX, 2.6, fxZ, 'rgba(217, 119, 6, 0.96)');
          } else if (fx.type === 'shart') {
            spawnParticles('shart', fxX, 0.8, fxZ);
            spawnComicPop('💩 THÀNH PHÂN!', fxX, 2.7, fxZ, 'rgba(180, 83, 9, 0.96)');
          } else if (fx.type === 'fall_abyss') {
            spawnComicPop('🕳️ RƠI VỰC!', fxX, 2.7, fxZ, 'rgba(127, 29, 29, 0.96)');
          } else if (fx.type === 'revive' || fx.type === 'flush_revive') {
            spawnParticles('unlock', fxX, 1.1, fxZ);
            spawnComicPop(fx.type === 'flush_revive' ? '🚽 HỒI SINH SẠCH!' : '🩲 HỒI SINH!', fxX, 2.75, fxZ, 'rgba(96, 165, 250, 0.96)');
          } else if (fx.type === 'finger_pull') {
            spawnParticles('fart', fxX, 0.9, fxZ);
            spawnComicPop('👉 KÉO NGÓN!', fxX, 2.7, fxZ, 'rgba(45, 212, 191, 0.96)');
          } else if (fx.type === 'gas_cloud') {
            const r = fx.radius || 4;
            const sphere = new THREE.Mesh(
              new THREE.SphereGeometry(r, 14, 10),
              new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.42, depthWrite: false }),
            );
            sphere.position.set(fxX, 1.2, fxZ);
            scene.add(sphere);
            particles.push({ mesh: sphere, vx: 0, vy: 0.15, vz: 0, life: 2.5, maxLife: 2.5 });
            spawnComicPop('🟢 MÂY RẮM!', fxX, 2.9, fxZ, 'rgba(74, 222, 128, 0.96)');
          } else if (fx.type === 'mummy_grab') {
            spawnComicPop('🧻 BỊ TÚM!', fxX, 2.7, fxZ, 'rgba(239, 68, 68, 0.96)');
          } else if (fx.type === 'tapeworm_emerge') {
            spawnComicPop('🪱 SÁN TRỒI!', fxX, 2.7, fxZ, 'rgba(250, 204, 21, 0.96)');
          } else if (fx.type === 'monster_die') {
            spawnParticles('unlock', fxX, 1.0, fxZ);
            spawnComicPop('💥 HẠ QUÁI!', fxX, 2.6, fxZ, 'rgba(250, 204, 21, 0.96)');
          } else if (fx.type === 'coin') {
            spawnComicPop(`🪙 +${fx.value || 1}`, fxX, 2.2, fxZ, 'rgba(253, 224, 71, 0.95)');
          } else if (fx.type === 'blaster_shot') {
            spawnComicPop('🔫 BUMTEK!', fxX, 2.4, fxZ, 'rgba(56, 189, 248, 0.95)');
          } else if (fx.type === 'jar_fill') {
            spawnComicPop('🫙 ĐÓNG LỌ!', fxX, 2.4, fxZ, 'rgba(74, 222, 128, 0.95)');
          } else if (fx.type === 'tp_wrap') {
            spawnComicPop('🧻 QUẤN GIẤY!', fxX, 2.5, fxZ, 'rgba(226, 232, 240, 0.95)');
          } else if (fx.type === 'use_meds' || fx.type === 'use_food' || fx.type === 'supp_use') {
            spawnComicPop(fx.type === 'supp_use' ? '🚀 BUFF!' : fx.type === 'use_food' ? '🌯 MĂM!' : '💊 UỐNG!', fxX, 2.5, fxZ, 'rgba(125, 211, 252, 0.95)');
          } else if (fx.type === 'unlock') {
            spawnParticles('unlock', fxX, 1.8, fxZ);
            spawnComicPop('🔓 MỞ KHÓA!', fxX, 3.0, fxZ, 'rgba(192, 132, 252, 0.95)');
          } else if (fx.type === 'poke') {
            spawnComicPop(Math.random() < 0.5 ? '👆 1000 NĂM!' : '😱 Á ĐÙ!', fxX, 2.8, fxZ, 'rgba(232, 121, 249, 0.95)');
            const av = avatars.get(fx.targetId);
            if (av) { av.tumbleTimer = 0.95; av.tumbleDur = 0.95; }
          } else if (fx.type === 'kick') {
            spawnComicPop('🦵 VĂNG!', fxX, 2.6, fxZ, 'rgba(251, 113, 133, 0.95)');
            const av = avatars.get(fx.targetId);
            if (av) { av.tumbleTimer = 0.75; av.tumbleDur = 0.75; }
          } else if (fx.type === 'flush') {
            spawnComicPop('🚽 NHẸ BỤNG!', fxX, 2.6, fxZ, 'rgba(125, 211, 252, 0.95)');
          } else if (fx.type === 'ghost_spook') {
            spawnComicPop('💩 HÙ!!', fxX, 2.6, fxZ, 'rgba(129, 140, 248, 0.95)');
          } else if (fx.type === 'emote') {
            spawnComicPop(
              fx.emote === 'sos' ? '🆘 SẮP RA RỒI!' : '🍑 LẮC MÔNG!',
              fxX,
              2.8,
              fxZ,
              fx.emote === 'sos' ? 'rgba(251, 146, 60, 0.95)' : 'rgba(244, 114, 182, 0.95)',
            );
          }
        });
      },
    };
  };
})();
