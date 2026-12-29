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
        makeBox('fountain-rim-n', 'fountain_rim', 0, -3.46, 7.6, 0.68, 0.85, 0, true, { kind: 'fountain_rim_part' }),
        makeBox('fountain-rim-s', 'fountain_rim', 0, 3.46, 7.6, 0.68, 0.85, 0, true, { kind: 'fountain_rim_part' }),
        makeBox('fountain-rim-w', 'fountain_rim', -3.46, 0, 0.68, 6.24, 0.85, 0, true, { kind: 'fountain_rim_part' }),
        makeBox('fountain-rim-e', 'fountain_rim', 3.46, 0, 0.68, 6.24, 0.85, 0, true, { kind: 'fountain_rim_part' }),
        makeBox('fountain-water', 'fountain_water', 0, 0, 6.24, 6.24, 0.75, 0, true, { kind: 'fountain_water' }),
        makeBox('fountain-mid', 'fountain_pedestal', 0, 0, 2.4, 2.4, 2.4, 0, true, { kind: 'fountain_pedestal' }),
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
        makeBox('bridge-w', 'bridge', -7.0, -5.5, 2.0, 2.6, 0.2, 1.15, true, { kind: 'wood_bridge' }),
        makeBox('bridge-e', 'bridge', 7.0, -5.5, 2.0, 2.6, 0.2, 1.15, true, { kind: 'wood_bridge' }),
        makeBox('bridge-mid', 'bridge', 0, 6.5, 16.0, 2.8, 0.2, 1.15, true, { kind: 'wood_bridge' }),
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
        makeBox('train-2', 'train', 3, 0, 12.5, 3.6, 2.9, 0, true, { kind: 'train', color: 0x2b5f8f }),
        makeBox('train-3', 'train', 16.5, 0, 10.5, 3.6, 2.9, 0, true, { kind: 'train', color: 0xc2493b }),
        makeBox('overpass', 'bridge', -3.5, 0, 4.4, 24, 0.55, 3.8, true, { kind: 'overpass' }),
        makeBox('overpass-rail-w', 'railing', -5.62, 0, 0.16, 24, 0.94, 4.35, false, { kind: 'none' }),
        makeBox('overpass-rail-e', 'railing', -1.38, 0, 0.16, 24, 0.94, 4.35, false, { kind: 'none' }),
        makeBox('stair-n-1', 'step', -3.5, -11.16, 3.6, 0.68, 0.30, 0.9, true, { kind: 'step_block' }),
        makeBox('stair-n-2', 'step', -3.5, -10.48, 3.6, 0.68, 0.60, 0.9, true, { kind: 'step_block' }),
        makeBox('stair-n-3', 'step', -3.5, -9.80, 3.6, 0.68, 0.90, 0.9, true, { kind: 'step_block' }),
        makeBox('stair-n-4', 'step', -3.5, -9.12, 3.6, 0.68, 1.20, 0.9, true, { kind: 'step_block' }),
        makeBox('stair-n-5', 'step', -3.5, -8.44, 3.6, 0.68, 1.50, 0.9, true, { kind: 'step_block' }),
        makeBox('stair-s-1', 'step', -3.5, 11.16, 3.6, 0.68, 0.30, 0.9, true, { kind: 'step_block' }),
        makeBox('stair-s-2', 'step', -3.5, 10.48, 3.6, 0.68, 0.60, 0.9, true, { kind: 'step_block' }),
        makeBox('stair-s-3', 'step', -3.5, 9.80, 3.6, 0.68, 0.90, 0.9, true, { kind: 'step_block' }),
        makeBox('stair-s-4', 'step', -3.5, 9.12, 3.6, 0.68, 1.20, 0.9, true, { kind: 'step_block' }),
        makeBox('stair-s-5', 'step', -3.5, 8.44, 3.6, 0.68, 1.50, 0.9, true, { kind: 'step_block' }),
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

  function makeWoodTexture(THREE, base = '#8c5e36', repeatX = 1, repeatY = 1) {
    return makeCanvasTexture(
      THREE,
      (ctx, s) => {
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, s, s);
        const planks = 6;
        const ph = s / planks;
        for (let i = 0; i < planks; i += 1) {
          const y = i * ph;
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255,235,205,0.08)' : 'rgba(25,15,5,0.1)';
          ctx.fillRect(0, y, s, ph);
          for (let g = 0; g < 14; g += 1) {
            ctx.fillStyle = g % 2 === 0 ? 'rgba(55,30,12,0.12)' : 'rgba(255,220,175,0.06)';
            ctx.fillRect(0, y + ((g * 19 + i * 7) % ph), s, 2);
          }
          ctx.fillStyle = 'rgba(25,15,5,0.38)';
          ctx.fillRect(0, y, s, 2);
        }
      },
      256,
      repeatX,
      repeatY,
    );
  }

  function makeMetalTexture(THREE, base = '#9aa4ae', repeatX = 1, repeatY = 1) {
    return makeCanvasTexture(
      THREE,
      (ctx, s) => {
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 420; i += 1) {
          const px = (i * 83) % s;
          const py = (i * 149) % s;
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)';
          ctx.fillRect(px, py, 26, 2);
        }
        ctx.strokeStyle = 'rgba(30,38,46,0.28)';
        ctx.lineWidth = 3;
        for (let y = 0; y < s; y += s / 4) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(s, y);
          ctx.stroke();
        }
        // Subtle louvers/rivets
        ctx.fillStyle = 'rgba(20,26,32,0.26)';
        for (let y = 18; y < s; y += s / 4) {
          ctx.fillRect(14, y, 5, 5);
          ctx.fillRect(s - 19, y, 5, 5);
        }
      },
      256,
      repeatX,
      repeatY,
    );
  }

  function createTextures(THREE, mapId) {
    if (mapId === 'park') {
      const ground = makeCanvasTexture(
        THREE,
        (ctx, s) => {
          // Warm mortar bed
          ctx.fillStyle = '#9b917e';
          ctx.fillRect(0, 0, s, s);
          const rows = 8;
          const cols = 6;
          const rh = s / rows;
          const cw = s / cols;
          for (let r = 0; r < rows; r += 1) {
            const offset = (r % 2) * (cw * 0.5);
            for (let c = -1; c <= cols; c += 1) {
              const x = c * cw + offset;
              const y = r * rh;
              const seed = ((r * 31 + (c + 10) * 17) % 28);
              const cr = 188 + seed;
              const cg = 179 + Math.floor(seed * 0.85);
              const cb = 160 + Math.floor(seed * 0.65);
              ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
              ctx.fillRect(x + 3, y + 3, cw - 6, rh - 6);
              // Warm sunlit top bevel
              ctx.fillStyle = 'rgba(255,248,232,0.18)';
              ctx.fillRect(x + 3, y + 3, cw - 6, 5);
              // Subtle shadow bottom edge
              ctx.fillStyle = 'rgba(70,62,48,0.16)';
              ctx.fillRect(x + 3, y + rh - 7, cw - 6, 4);
              // Fine stone speckles
              ctx.fillStyle = 'rgba(90,82,66,0.12)';
              ctx.fillRect(x + 12 + (seed % 20), y + 14, 4, 3);
              ctx.fillRect(x + 36 + (seed % 18), y + 34, 5, 3);
            }
          }
        },
        512,
        10,
        10,
      );
      const grass = makeCanvasTexture(
        THREE,
        (ctx, s) => {
          ctx.fillStyle = '#4f823d';
          ctx.fillRect(0, 0, s, s);
          for (let i = 0; i < 900; i += 1) {
            const px = (i * 97) % s;
            const py = (i * 173) % s;
            const shade = i % 3;
            ctx.fillStyle =
              shade === 0 ? 'rgba(116,168,72,0.5)' : shade === 1 ? 'rgba(54,96,38,0.45)' : 'rgba(148,188,88,0.28)';
            ctx.fillRect(px, py, 4, 10 + (i % 5));
          }
          // Subtle clover/wildflower flecks
          for (let i = 0; i < 24; i += 1) {
            const px = (i * 113 + 17) % s;
            const py = (i * 197 + 29) % s;
            ctx.fillStyle = i % 3 === 0 ? 'rgba(255,244,184,0.68)' : 'rgba(255,255,255,0.55)';
            ctx.beginPath();
            ctx.arc(px, py, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        },
        256,
        5,
        2,
      );
      const hedge = makeCanvasTexture(
        THREE,
        (ctx, s) => {
          ctx.fillStyle = '#2f592c';
          ctx.fillRect(0, 0, s, s);
          for (let i = 0; i < 520; i += 1) {
            const px = (i * 67) % s;
            const py = (i * 131) % s;
            const rad = 7 + (i % 9);
            ctx.fillStyle =
              i % 3 === 0 ? '#497d3b' : i % 3 === 1 ? '#366630' : '#5e9148';
            ctx.beginPath();
            ctx.arc(px, py, rad, 0, Math.PI * 2);
            ctx.fill();
          }
        },
        256,
        6,
        1,
      );
      const brick = makeCanvasTexture(
        THREE,
        (ctx, s) => {
          ctx.fillStyle = '#8d7f72';
          ctx.fillRect(0, 0, s, s);
          const rows = 8;
          const cols = 4;
          const rh = s / rows;
          const cw = s / cols;
          for (let r = 0; r < rows; r += 1) {
            const off = (r % 2) * (cw / 2);
            for (let c = -1; c <= cols; c += 1) {
              const v = ((r * 19 + c * 23) & 15);
              ctx.fillStyle = `rgb(${156 + v}, ${92 + Math.floor(v * 0.6)}, ${68 + Math.floor(v * 0.4)})`;
              ctx.fillRect(c * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
            }
          }
        },
        256,
        2,
        1,
      );
      const stone = makeCanvasTexture(
        THREE,
        (ctx, s) => {
          ctx.fillStyle = '#d1cbc0';
          ctx.fillRect(0, 0, s, s);
          for (let i = 0; i < 700; i += 1) {
            const px = (i * 59) % s;
            const py = (i * 107) % s;
            const shade = 185 + (i % 45);
            ctx.fillStyle = `rgba(${shade},${shade - 4},${shade - 10},0.35)`;
            ctx.fillRect(px, py, 6, 6);
          }
          ctx.strokeStyle = 'rgba(110,104,94,0.2)';
          ctx.lineWidth = 3;
          ctx.strokeRect(4, 4, s - 8, s / 2 - 6);
          ctx.strokeRect(4, s / 2 + 2, s - 8, s / 2 - 6);
        },
        256,
        2,
        1,
      );
      const wood = makeWoodTexture(THREE, '#8b5c34', 1, 1);
      return { ground, grass, hedge, brick, stone, wood };
    }

    if (mapId === 'rooftop') {
      const ground = makeCanvasTexture(
        THREE,
        (ctx, s) => {
          ctx.fillStyle = '#4c5057';
          ctx.fillRect(0, 0, s, s);
          for (let i = 0; i < 1400; i += 1) {
            const px = (i * 73) % s;
            const py = (i * 139) % s;
            const c = 64 + (i % 40);
            ctx.fillStyle = `rgb(${c},${c + 1},${c + 4})`;
            ctx.fillRect(px, py, 4, 4);
          }
          // Subtle expansion tar seams
          ctx.strokeStyle = 'rgba(30,33,38,0.45)';
          ctx.lineWidth = 3;
          for (let i = 0; i < 4; i += 1) {
            const p = i * (s / 4);
            ctx.beginPath();
            ctx.moveTo(p, 0);
            ctx.lineTo(p, s);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(0, p);
            ctx.lineTo(s, p);
            ctx.stroke();
          }
        },
        512,
        8,
        8,
      );
      const concrete = makeCanvasTexture(
        THREE,
        (ctx, s) => {
          ctx.fillStyle = '#8b8e92';
          ctx.fillRect(0, 0, s, s);
          for (let i = 0; i < 950; i += 1) {
            const px = (i * 61) % s;
            const py = (i * 113) % s;
            const v = 122 + (i % 34);
            ctx.fillStyle = `rgba(${v},${v},${v - 2},0.34)`;
            ctx.fillRect(px, py, 8, 8);
          }
          ctx.strokeStyle = 'rgba(65,68,72,0.32)';
          ctx.lineWidth = 3;
          const step = s / 4;
          for (let i = 0; i <= 4; i += 1) {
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
        3,
        6,
      );
      const parapet = makeCanvasTexture(
        THREE,
        (ctx, s) => {
          ctx.fillStyle = '#6c6864';
          ctx.fillRect(0, 0, s, s);
          for (let i = 0; i < 420; i += 1) {
            const px = (i * 53) % s;
            const py = (i * 97) % s;
            ctx.fillStyle = i % 2 === 0 ? 'rgba(255,245,230,0.06)' : 'rgba(25,22,20,0.12)';
            ctx.fillRect(px, py, 12, 6);
          }
          ctx.strokeStyle = 'rgba(40,38,36,0.35)';
          ctx.lineWidth = 3;
          ctx.strokeRect(2, 2, s - 4, s / 2 - 2);
        },
        256,
        8,
        1,
      );
      const skyline = makeCanvasTexture(
        THREE,
        (ctx, s) => {
          ctx.fillStyle = '#384354';
          ctx.fillRect(0, 0, s, s);
          const cols = 6;
          const rows = 12;
          const cw = s / cols;
          const rh = s / rows;
          for (let r = 0; r < rows; r += 1) {
            for (let c = 0; c < cols; c += 1) {
              const lit = ((r * 7 + c * 13) % 5) === 0;
              ctx.fillStyle = lit ? 'rgba(255,214,138,0.72)' : 'rgba(25,32,44,0.65)';
              ctx.fillRect(c * cw + 6, r * rh + 4, cw - 12, rh - 8);
            }
          }
        },
        256,
        1,
        1,
      );
      const metal = makeMetalTexture(THREE, '#9ba5ae', 1, 1);
      const wood = makeWoodTexture(THREE, '#8f633c', 2, 1);
      return { ground, concrete, parapet, skyline, metal, wood };
    }

    // station
    const ground = makeCanvasTexture(
      THREE,
      (ctx, s) => {
        ctx.fillStyle = '#47423d';
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 1600; i += 1) {
          const px = (i * 61) % s;
          const py = (i * 127) % s;
          const c = 56 + (i % 52);
          ctx.fillStyle = `rgb(${c},${c - 4},${c - 9})`;
          ctx.fillRect(px, py, 5, 4);
        }
      },
      256,
      12,
      8,
    );
    const platform = makeCanvasTexture(
      THREE,
      (ctx, s) => {
        ctx.fillStyle = '#cfd4d8';
        ctx.fillRect(0, 0, s, s);
        const step = s / 6;
        for (let y = 0; y < 6; y += 1) {
          for (let x = 0; x < 6; x += 1) {
            const v = 198 + ((x * 11 + y * 19) % 16);
            ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
            ctx.fillRect(x * step + 2, y * step + 2, step - 4, step - 4);
          }
        }
        ctx.strokeStyle = 'rgba(70,76,84,0.28)';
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
    const stationWall = makeCanvasTexture(
      THREE,
      (ctx, s) => {
        ctx.fillStyle = '#dde2e6';
        ctx.fillRect(0, 0, s, s);
        // Subway ceramic tile grid
        ctx.strokeStyle = 'rgba(90,104,118,0.25)';
        ctx.lineWidth = 2;
        for (let y = 0; y < s; y += 32) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(s, y);
          ctx.stroke();
        }
        for (let x = 0; x < s; x += 64) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, s);
          ctx.stroke();
        }
        // Dark concrete lower dado + metro blue stripe
        ctx.fillStyle = '#475569';
        ctx.fillRect(0, s * 0.68, s, s * 0.32);
        ctx.fillStyle = '#2563eb';
        ctx.fillRect(0, s * 0.42, s, s * 0.12);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(0, s * 0.54, s, s * 0.03);
      },
      256,
      8,
      1,
    );
    const metal = makeMetalTexture(THREE, '#6b7680', 2, 1);
    const wood = makeWoodTexture(THREE, '#845834', 1, 1);
    return { ground, platform, stationWall, metal, wood };
  }

  const BIRD_RADIUS = 0.36;
  const BIRD_HEIGHT = 0.56;
  const FLY_ASCEND_VEL = 5.2;
  const GRAVITY = 15.5;
  const MAX_FALL_VEL = -12.0;
  const STEP_UP_HEIGHT = 0.42;
  const AIR_LEDGE_TOLERANCE = 0.06;
  const GROUND_SUPPORT_PAD = 0.14;

  function getGroundHeightClient(map, x, z, currentY = 0, radius = BIRD_RADIUS, prevY = currentY, wasGrounded = false) {
    let maxSupport = 0;
    const pad = Math.min(GROUND_SUPPORT_PAD, radius * 0.4);
    const refY = Math.max(currentY, prevY);
    const stepTol = wasGrounded ? STEP_UP_HEIGHT : AIR_LEDGE_TOLERANCE;
    for (const c of map.colliders) {
      if (!c.perchable) continue;
      const minX = c.x - c.w / 2 - pad;
      const maxX = c.x + c.w / 2 + pad;
      const minZ = c.z - c.d / 2 - pad;
      const maxZ = c.z + c.d / 2 + pad;
      if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
        const topY = c.baseY + c.h;
        if (refY + stepTol >= topY && topY > maxSupport) {
          maxSupport = topY;
        }
      }
    }
    return maxSupport;
  }

  function resolveHorizontalClient(map, entity, nextX, nextZ, radius = BIRD_RADIUS) {
    let x = nextX;
    let z = nextZ;
    const hw = map.width / 2 - 1.2;
    const hd = map.depth / 2 - 1.2;
    x = Math.max(-hw, Math.min(hw, x));
    z = Math.max(-hd, Math.min(hd, z));

    const stepAllow = entity.grounded ? STEP_UP_HEIGHT : AIR_LEDGE_TOLERANCE;
    for (let pass = 0; pass < 3; pass += 1) {
      let pushed = false;
      for (const c of map.colliders) {
        const topY = c.baseY + c.h;
        const botY = c.baseY;
        if (c.perchable && entity.y + stepAllow >= topY) continue;
        if (entity.y + BIRD_HEIGHT <= botY + 0.02) continue;
        if (entity.y >= topY - 0.01) continue;

        const minX = c.x - c.w / 2 - radius;
        const maxX = c.x + c.w / 2 + radius;
        const minZ = c.z - c.d / 2 - radius;
        const maxZ = c.z + c.d / 2 + radius;

        if (x > minX && x < maxX && z > minZ && z < maxZ) {
          const dLeft = x - minX;
          const dRight = maxX - x;
          const dBack = z - minZ;
          const dFront = maxZ - z;
          const minPen = Math.min(dLeft, dRight, dBack, dFront);
          if (minPen === dLeft) x = minX;
          else if (minPen === dRight) x = maxX;
          else if (minPen === dBack) z = minZ;
          else z = maxZ;
          pushed = true;
        }
      }
      if (!pushed) break;
    }
    x = Math.max(-hw, Math.min(hw, x));
    z = Math.max(-hd, Math.min(hd, z));
    return { x, z };
  }

  function resolveCeilingClient(map, x, z, prevY, nextY, radius = BIRD_RADIUS) {
    const pad = radius * 0.85;
    let clampedY = nextY;
    let hitCeiling = false;
    for (const c of map.colliders) {
      if (c.baseY <= 0.05) continue;
      const minX = c.x - c.w / 2 - pad;
      const maxX = c.x + c.w / 2 + pad;
      const minZ = c.z - c.d / 2 - pad;
      const maxZ = c.z + c.d / 2 + pad;
      if (x > minX && x < maxX && z > minZ && z < maxZ) {
        if (prevY + BIRD_HEIGHT <= c.baseY + 0.06 && clampedY + BIRD_HEIGHT > c.baseY) {
          clampedY = Math.max(0, c.baseY - BIRD_HEIGHT);
          hitCeiling = true;
        }
      }
    }
    return { y: clampedY, hitCeiling };
  }

  function resolveMovementClient(map, entity, vx, vz, dt, isFlying = false) {
    const prevY = entity.y || 0;
    const wasGrounded = Boolean(entity.grounded);
    const res = resolveHorizontalClient(map, entity, entity.x + vx * dt, entity.z + vz * dt);
    entity.x = res.x;
    entity.z = res.z;

    if (isFlying) {
      entity.vy = Math.min(FLY_ASCEND_VEL, (entity.vy || 0) + 18 * dt);
    } else {
      entity.vy = Math.max(MAX_FALL_VEL, (entity.vy || 0) - GRAVITY * dt);
    }

    let nextY = prevY + entity.vy * dt;
    if (nextY > prevY) {
      const ceil = resolveCeilingClient(map, entity.x, entity.z, prevY, nextY);
      if (ceil.hitCeiling) {
        nextY = ceil.y;
        entity.vy = 0;
      }
    }

    const groundY = getGroundHeightClient(map, entity.x, entity.z, nextY, BIRD_RADIUS, prevY, wasGrounded);
    if (nextY <= groundY) {
      entity.y = groundY;
      entity.vy = 0;
      entity.grounded = true;
    } else {
      entity.y = nextY;
      entity.grounded = false;
      if (entity.y < prevY) {
        const safe = resolveHorizontalClient(map, entity, entity.x, entity.z);
        entity.x = safe.x;
        entity.z = safe.z;
      }
    }

    if (entity.y > map.maxHeight) {
      entity.y = map.maxHeight;
      if (entity.vy > 0) entity.vy = 0;
    }
  }

  window.PigeonAgentsMaps = {
    MAPS,
    getMap: (id) => MAPS[id] || MAPS.park,
    createTextures,
    getGroundHeightClient,
    resolveHorizontalClient,
    resolveCeilingClient,
    resolveMovementClient,
  };
})();
