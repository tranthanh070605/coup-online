(() => {
  'use strict';

  function makeBox(id, type, x, z, w, d, h, baseY = 0, perchable = true, visual = {}) {
    return { id, type, x, z, w, d, h, baseY, perchable: Boolean(perchable), visual };
  }

  const MAPS = {
    park: {
      id: 'park',
      name: 'Quảng Trường Công Viên',
      width: 46,
      depth: 46,
      maxHeight: 11,
      skyTop: 0x5aa0e0,
      skyBottom: 0xdcebf7,
      fogColor: 0xcfe2f2,
      fogNear: 36,
      fogFar: 98,
      groundKind: 'park',
      colliders: [
        makeBox('wall-n', 'wall', 0, -22.5, 46, 1, 4.5, 0, false, { kind: 'hedge' }),
        makeBox('wall-s', 'wall', 0, 22.5, 46, 1, 4.5, 0, false, { kind: 'hedge' }),
        makeBox('wall-w', 'wall', -22.5, 0, 1, 46, 4.5, 0, false, { kind: 'hedge' }),
        makeBox('wall-e', 'wall', 22.5, 0, 1, 46, 4.5, 0, false, { kind: 'hedge' }),
        makeBox('fountain-rim', 'fountain_rim', 0, 0, 7.6, 7.6, 0.85, 0, true, { kind: 'fountain_rim' }),
        makeBox('fountain-mid', 'fountain_pedestal', 0, 0, 2.2, 2.2, 2.4, 0, true, { kind: 'fountain_pedestal' }),
        makeBox('bench-n', 'bench', 0, -8.5, 3.4, 1.0, 0.68, 0, true, { kind: 'bench' }),
        makeBox('bench-s', 'bench', 0, 8.5, 3.4, 1.0, 0.68, 0, true, { kind: 'bench' }),
        makeBox('bench-w', 'bench', -8.5, 0, 1.0, 3.4, 0.68, 0, true, { kind: 'bench', rotY: Math.PI / 2 }),
        makeBox('bench-e', 'bench', 8.5, 0, 1.0, 3.4, 0.68, 0, true, { kind: 'bench', rotY: Math.PI / 2 }),
        makeBox('bench-nw', 'bench', -12.5, -11.5, 3.2, 1.0, 0.68, 0, true, { kind: 'bench' }),
        makeBox('bench-ne', 'bench', 12.5, -11.5, 3.2, 1.0, 0.68, 0, true, { kind: 'bench' }),
        makeBox('bench-sw', 'bench', -12.5, 11.5, 3.2, 1.0, 0.68, 0, true, { kind: 'bench' }),
        makeBox('bench-se', 'bench', 12.5, 11.5, 3.2, 1.0, 0.68, 0, true, { kind: 'bench' }),
        makeBox('kiosk-nw', 'kiosk', -15, -6, 4.2, 3.2, 2.9, 0, true, { kind: 'kiosk', color: 0x3b6e5c }),
        makeBox('kiosk-se', 'kiosk', 15, 6, 4.2, 3.2, 2.9, 0, true, { kind: 'kiosk', color: 0x8b4c3d }),
        makeBox('planter-1', 'planter', -6.5, -14.5, 3.8, 2.2, 0.72, 0, true, { kind: 'planter' }),
        makeBox('planter-2', 'planter', 6.5, -14.5, 3.8, 2.2, 0.72, 0, true, { kind: 'planter' }),
        makeBox('planter-3', 'planter', -6.5, 14.5, 3.8, 2.2, 0.72, 0, true, { kind: 'planter' }),
        makeBox('planter-4', 'planter', 6.5, 14.5, 3.8, 2.2, 0.72, 0, true, { kind: 'planter' }),
        makeBox('tree-1', 'trunk', -16, -16, 1.1, 1.1, 5.2, 0, false, { kind: 'tree' }),
        makeBox('tree-2', 'trunk', 16, -16, 1.1, 1.1, 5.2, 0, false, { kind: 'tree' }),
        makeBox('tree-3', 'trunk', -16, 16, 1.1, 1.1, 5.2, 0, false, { kind: 'tree' }),
        makeBox('tree-4', 'trunk', 16, 16, 1.1, 1.1, 5.2, 0, false, { kind: 'tree' }),
        makeBox('tree-5', 'trunk', 0, -18, 1.1, 1.1, 5.2, 0, false, { kind: 'tree' }),
        makeBox('tree-6', 'trunk', 0, 18, 1.1, 1.1, 5.2, 0, false, { kind: 'tree' }),
        makeBox('lamp-1', 'lamp', -5.6, -5.6, 0.45, 0.45, 4.4, 0, false, { kind: 'lamp' }),
        makeBox('lamp-2', 'lamp', 5.6, -5.6, 0.45, 0.45, 4.4, 0, false, { kind: 'lamp' }),
        makeBox('lamp-3', 'lamp', -5.6, 5.6, 0.45, 0.45, 4.4, 0, false, { kind: 'lamp' }),
        makeBox('lamp-4', 'lamp', 5.6, 5.6, 0.45, 0.45, 4.4, 0, false, { kind: 'lamp' }),
      ],
    },
    rooftop: {
      id: 'rooftop',
      name: 'Sân Thượng Đô Thị',
      width: 48,
      depth: 44,
      maxHeight: 13,
      skyTop: 0x3a618f,
      skyBottom: 0xf4c493,
      fogColor: 0xe6be9e,
      fogNear: 40,
      fogFar: 115,
      groundKind: 'rooftop',
      colliders: [
        makeBox('rt-wall-n', 'wall', 0, -21.5, 48, 1, 3.8, 0, false, { kind: 'parapet' }),
        makeBox('rt-wall-s', 'wall', 0, 21.5, 48, 1, 3.8, 0, false, { kind: 'parapet' }),
        makeBox('rt-wall-w', 'wall', -23.5, 0, 1, 44, 3.8, 0, false, { kind: 'parapet' }),
        makeBox('rt-wall-e', 'wall', 23.5, 0, 1, 44, 3.8, 0, false, { kind: 'parapet' }),
        makeBox('deck-w', 'deck', -14.5, 0, 13, 30, 1.35, 0, true, { kind: 'roof_deck', color: 0x6f747a }),
        makeBox('deck-e', 'deck', 14.5, 0, 13, 30, 1.35, 0, true, { kind: 'roof_deck', color: 0x676d74 }),
        makeBox('deck-c', 'deck', 0, -8, 12, 11, 2.0, 0, true, { kind: 'roof_deck', color: 0x7a746e }),
        makeBox('bridge-w', 'bridge', -7.2, -5.5, 3.4, 2.6, 1.35, 0, true, { kind: 'wood_bridge' }),
        makeBox('bridge-e', 'bridge', 7.2, -5.5, 3.4, 2.6, 1.35, 0, true, { kind: 'wood_bridge' }),
        makeBox('bridge-mid', 'bridge', 0, 6.5, 16.5, 2.8, 1.35, 0, true, { kind: 'wood_bridge' }),
        makeBox('ac-w1', 'ac', -16, -7, 3.2, 2.2, 1.45, 1.35, true, { kind: 'ac_unit' }),
        makeBox('ac-w2', 'ac', -14, 7, 3.4, 2.4, 1.45, 1.35, true, { kind: 'ac_unit' }),
        makeBox('ac-e1', 'ac', 16, -6, 3.2, 2.2, 1.45, 1.35, true, { kind: 'ac_unit' }),
        makeBox('ac-e2', 'ac', 14, 8, 3.4, 2.4, 1.45, 1.35, true, { kind: 'ac_unit' }),
        makeBox('wt-base', 'water_tower', 0, -9, 3.8, 3.8, 2.8, 2.0, true, { kind: 'water_tower' }),
        makeBox('crate-1', 'crate', -4, 1.5, 2.6, 2.2, 1.15, 0, true, { kind: 'crate' }),
        makeBox('crate-2', 'crate', 4, 1.5, 2.6, 2.2, 1.15, 0, true, { kind: 'crate' }),
        makeBox('crate-3', 'crate', 0, 14, 3.6, 2.2, 1.0, 0, true, { kind: 'crate' }),
        makeBox('vent-1', 'vent', -11.5, 0, 2.0, 2.0, 1.1, 1.35, true, { kind: 'vent' }),
        makeBox('vent-2', 'vent', 11.5, 0, 2.0, 2.0, 1.1, 1.35, true, { kind: 'vent' }),
        makeBox('skylight', 'skylight', 0, -17.5, 8.0, 3.2, 0.9, 0, true, { kind: 'skylight' }),
      ],
    },
    station: {
      id: 'station',
      name: 'Sân Ga Tàu Điện',
      width: 50,
      depth: 40,
      maxHeight: 11,
      skyTop: 0x5c7f99,
      skyBottom: 0xd0d8de,
      fogColor: 0xc2cbd1,
      fogNear: 38,
      fogFar: 95,
      groundKind: 'station',
      colliders: [
        makeBox('st-wall-n', 'wall', 0, -19.5, 50, 1, 5.5, 0, false, { kind: 'station_wall' }),
        makeBox('st-wall-s', 'wall', 0, 19.5, 50, 1, 5.5, 0, false, { kind: 'station_wall' }),
        makeBox('st-wall-w', 'wall', -24.5, 0, 1, 40, 5.5, 0, false, { kind: 'station_wall' }),
        makeBox('st-wall-e', 'wall', 24.5, 0, 1, 40, 5.5, 0, false, { kind: 'station_wall' }),
        makeBox('plat-n', 'platform', 0, -11.5, 48, 12, 0.9, 0, true, { kind: 'platform' }),
        makeBox('plat-s', 'platform', 0, 11.5, 48, 12, 0.9, 0, true, { kind: 'platform' }),
        makeBox('train-1', 'train', -11, 0, 12.5, 3.6, 2.9, 0, true, { kind: 'train', color: 0x2b5f8f }),
        makeBox('train-2', 'train', 3, 0, 12.5, 12.5, 2.9, 0, true, { kind: 'train', color: 0x2b5f8f }),
        makeBox('train-3', 'train', 16.5, 0, 10.5, 3.6, 2.9, 0, true, { kind: 'train', color: 0xc2493b }),
        makeBox('overpass', 'bridge', -3.5, 0, 4.4, 24, 0.55, 3.8, true, { kind: 'overpass' }),
        makeBox('stair-n', 'step', -3.5, -9.8, 3.6, 3.4, 1.5, 0.9, true, { kind: 'step' }),
        makeBox('stair-s', 'step', -3.5, 9.8, 3.6, 3.4, 1.5, 0.9, true, { kind: 'step' }),
        makeBox('col-1', 'column', -16, -13, 0.9, 0.9, 6.2, 0.9, false, { kind: 'column' }),
        makeBox('col-2', 'column', 8, -13, 0.9, 0.9, 6.2, 0.9, false, { kind: 'column' }),
        makeBox('col-3', 'column', 18, -13, 0.9, 0.9, 6.2, 0.9, false, { kind: 'column' }),
        makeBox('col-4', 'column', -16, 13, 0.9, 0.9, 6.2, 0.9, false, { kind: 'column' }),
        makeBox('col-5', 'column', 8, 13, 0.9, 0.9, 6.2, 0.9, false, { kind: 'column' }),
        makeBox('col-6', 'column', 18, 13, 0.9, 0.9, 6.2, 0.9, false, { kind: 'column' }),
        makeBox('st-bench-1', 'bench', -11, -11, 3.4, 1.0, 0.68, 0.9, true, { kind: 'bench' }),
        makeBox('st-bench-2', 'bench', 12, -11, 3.4, 1.0, 0.68, 0.9, true, { kind: 'bench' }),
        makeBox('st-bench-3', 'bench', -11, 11, 3.4, 1.0, 0.68, 0.9, true, { kind: 'bench' }),
        makeBox('st-bench-4', 'bench', 12, 11, 3.4, 1.0, 0.68, 0.9, true, { kind: 'bench' }),
        makeBox('ticket-w', 'kiosk', -20, -14.5, 4.2, 2.8, 2.5, 0.9, true, { kind: 'kiosk', color: 0x3b5875 }),
        makeBox('ticket-e', 'kiosk', 20, 14.5, 4.2, 2.8, 2.5, 0.9, true, { kind: 'kiosk', color: 0x3b5875 }),
      ],
    },
  };

  // Fix train-2 depth to match backend exactly (w: 12.5, d: 3.6)
  MAPS.station.colliders[7].d = 3.6;

  function makeCanvasTexture(THREE, drawFn, size = 512, repeatX = 1, repeatY = 1) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    drawFn(ctx, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  function createTextures(THREE, mapId) {
    if (mapId === 'park') {
      const ground = makeCanvasTexture(
        THREE,
        (ctx, s) => {
          ctx.fillStyle = '#c8c1b0';
          ctx.fillRect(0, 0, s, s);
          const step = s / 8;
          for (let y = 0; y < 8; y += 1) {
            for (let x = 0; x < 8; x += 1) {
              const v = 186 + ((x * 17 + y * 31) % 24);
              ctx.fillStyle = `rgb(${v}, ${v - 5}, ${v - 18})`;
              ctx.fillRect(x * step + 2, y * step + 2, step - 4, step - 4);
              ctx.fillStyle = 'rgba(255,255,255,0.08)';
              ctx.fillRect(x * step + 2, y * step + 2, step - 4, 4);
            }
          }
          ctx.strokeStyle = 'rgba(90,82,66,0.35)';
          ctx.lineWidth = 3;
          for (let i = 0; i <= 8; i += 1) {
            ctx.beginPath();
            ctx.moveTo(i * step, 0);
            ctx.lineTo(i * step, s);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(0, i * step);
            ctx.lineTo(s, i * step);
            ctx.stroke();
          }
        },
        512,
        10,
        10,
      );
      const grass = makeCanvasTexture(
        THREE,
        (ctx, s) => {
          ctx.fillStyle = '#5f8f47';
          ctx.fillRect(0, 0, s, s);
          for (let i = 0; i < 650; i += 1) {
            const px = (i * 97) % s;
            const py = (i * 173) % s;
            ctx.fillStyle = i % 2 === 0 ? 'rgba(116,162,72,0.45)' : 'rgba(62,102,42,0.4)';
            ctx.fillRect(px, py, 6, 12);
          }
        },
        256,
        6,
        6,
      );
      return { ground, grass };
    }

    if (mapId === 'rooftop') {
      const ground = makeCanvasTexture(
        THREE,
        (ctx, s) => {
          ctx.fillStyle = '#55585e';
          ctx.fillRect(0, 0, s, s);
          for (let i = 0; i < 900; i += 1) {
            const px = (i * 73) % s;
            const py = (i * 139) % s;
            const c = 72 + (i % 34);
            ctx.fillStyle = `rgb(${c},${c + 2},${c + 5})`;
            ctx.fillRect(px, py, 6, 6);
          }
          ctx.strokeStyle = 'rgba(255,255,255,0.06)';
          ctx.lineWidth = 4;
          for (let i = 0; i < 4; i += 1) {
            ctx.strokeRect(i * (s / 4), 0, s / 4, s);
          }
        },
        512,
        8,
        8,
      );
      return { ground };
    }

    // station
    const ground = makeCanvasTexture(
      THREE,
      (ctx, s) => {
        ctx.fillStyle = '#4f4a45';
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 1200; i += 1) {
          const px = (i * 61) % s;
          const py = (i * 127) % s;
          const c = 65 + (i % 45);
          ctx.fillStyle = `rgb(${c},${c - 4},${c - 8})`;
          ctx.fillRect(px, py, 5, 5);
        }
      },
      256,
      12,
      8,
    );
    const platform = makeCanvasTexture(
      THREE,
      (ctx, s) => {
        ctx.fillStyle = '#c8ccd0';
        ctx.fillRect(0, 0, s, s);
        const step = s / 6;
        ctx.strokeStyle = 'rgba(70,76,84,0.22)';
        ctx.lineWidth = 3;
        for (let i = 0; i <= 6; i += 1) {
          ctx.beginPath();
          ctx.moveTo(i * step, 0);
          ctx.lineTo(i * step, s);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, i * step);
          ctx.lineTo(s, i * step);
          ctx.stroke();
        }
      },
      256,
      10,
      3,
    );
    return { ground, platform };
  }

  function getGroundHeightClient(map, x, z, currentY = 0) {
    let maxSupport = 0;
    for (const c of map.colliders) {
      if (!c.perchable) continue;
      const minX = c.x - c.w / 2 - 0.23;
      const maxX = c.x + c.w / 2 + 0.23;
      const minZ = c.z - c.d / 2 - 0.23;
      const maxZ = c.z + c.d / 2 + 0.23;
      if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
        const topY = c.baseY + c.h;
        if (currentY + 0.42 >= topY && topY > maxSupport) {
          maxSupport = topY;
        }
      }
    }
    return maxSupport;
  }

  window.PigeonAgentsMaps = {
    MAPS,
    getMap: (id) => MAPS[id] || MAPS.park,
    createTextures,
    getGroundHeightClient,
  };
})();
