(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./scribbleWolfShared.js'));
  } else {
    root.ScribbleWolfDrawPad = factory(root.ScribbleWolfShared);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Shared) {
  'use strict';

  const FALLBACK_PALETTE = [
    '#1b1b1f', '#ffffff', '#6b7280', '#9ca3af',
    '#dc2626', '#ef4444', '#f97316', '#f59e0b',
    '#facc15', '#84cc16', '#22c55e', '#14b8a6',
    '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6',
    '#ec4899', '#f43f5e', '#92400e', '#fde68a',
  ];

  function parseHexRgba(hex) {
    if (Array.isArray(hex)) {
      return [hex[0] | 0, hex[1] | 0, hex[2] | 0, hex.length > 3 ? hex[3] | 0 : 255];
    }
    const clean = String(hex || '#000000').replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16) || 0;
    const g = parseInt(clean.slice(2, 4), 16) || 0;
    const b = parseInt(clean.slice(4, 6), 16) || 0;
    return [r, g, b, 255];
  }

  /**
   * Non-recursive scanline flood-fill operating directly on Uint32Array view.
   * Mutates `imageData.data` in place and returns filled pixel count.
   */
  function floodFill(imageData, startX, startY, rgba, tolerance = 32) {
    const w = imageData.width | 0;
    const h = imageData.height | 0;
    const x0 = startX | 0;
    const y0 = startY | 0;
    if (w <= 0 || h <= 0 || x0 < 0 || y0 < 0 || x0 >= w || y0 >= h) return 0;

    const data = imageData.data;
    const buf32 = new Uint32Array(data.buffer, data.byteOffset, w * h);
    const fill = Array.isArray(rgba) ? rgba : parseHexRgba(rgba);
    const fr = fill[0] & 255;
    const fg = fill[1] & 255;
    const fb = fill[2] & 255;
    const fa = fill.length > 3 ? fill[3] & 255 : 255;
    const fillPacked = ((fa << 24) | (fb << 16) | (fg << 8) | fr) >>> 0;

    const startIdx = y0 * w + x0;
    const targetPacked = buf32[startIdx] >>> 0;
    if (targetPacked === fillPacked) return 0;

    const tr = targetPacked & 255;
    const tg = (targetPacked >>> 8) & 255;
    const tb = (targetPacked >>> 16) & 255;
    const ta = (targetPacked >>> 24) & 255;
    const tol = Math.max(0, tolerance | 0);

    function matches(packed) {
      const p = packed >>> 0;
      if (p === targetPacked) return true;
      if (tol === 0) return false;
      const pr = p & 255;
      const pg = (p >>> 8) & 255;
      const pb = (p >>> 16) & 255;
      const pa = (p >>> 24) & 255;
      return (
        Math.abs(pr - tr) <= tol &&
        Math.abs(pg - tg) <= tol &&
        Math.abs(pb - tb) <= tol &&
        Math.abs(pa - ta) <= tol
      );
    }

    const visited = new Uint8Array(w * h);
    const stack = [x0, y0];
    let filled = 0;

    while (stack.length > 0) {
      const y = stack.pop();
      let x = stack.pop();
      let rowOffset = y * w;
      while (x >= 0 && !visited[rowOffset + x] && matches(buf32[rowOffset + x])) {
        x -= 1;
      }
      x += 1;
      let spanUp = false;
      let spanDown = false;
      while (x < w && !visited[rowOffset + x] && matches(buf32[rowOffset + x])) {
        const idx = rowOffset + x;
        visited[idx] = 1;
        buf32[idx] = fillPacked;
        filled += 1;

        if (y > 0) {
          const upIdx = idx - w;
          const upMatch = !visited[upIdx] && matches(buf32[upIdx]);
          if (upMatch && !spanUp) {
            stack.push(x, y - 1);
            spanUp = true;
          } else if (!upMatch && spanUp) {
            spanUp = false;
          }
        }
        if (y < h - 1) {
          const downIdx = idx + w;
          const downMatch = !visited[downIdx] && matches(buf32[downIdx]);
          if (downMatch && !spanDown) {
            stack.push(x, y + 1);
            spanDown = true;
          } else if (!downMatch && spanDown) {
            spanDown = false;
          }
        }
        x += 1;
      }
    }
    return filled;
  }

  function countOpaquePixels(imageData) {
    const d = imageData.data;
    let count = 0;
    for (let i = 3; i < d.length; i += 4) {
      if (d[i] > 20) count += 1;
    }
    return count;
  }

  function canvasToPngBlob(canvas, targetW, targetH, maxBytes) {
    return new Promise((resolve) => {
      canvas.toBlob((blob) => {
        if (blob && blob.size <= maxBytes) {
          resolve(blob);
          return;
        }
        // Fallback downscale (256x256 -> 128x128 or 256x96 -> 128x48)
        const off = document.createElement('canvas');
        off.width = targetW;
        off.height = targetH;
        const octx = off.getContext('2d');
        octx.imageSmoothingEnabled = true;
        octx.drawImage(canvas, 0, 0, targetW, targetH);
        off.toBlob((small) => resolve(small || blob), 'image/png');
      }, 'image/png');
    });
  }

  function create(container, options = {}) {
    const mode = options.mode || 'avatar'; // 'avatar' | 'skin' | 'decal' | 'chat'
    const isChat = mode === 'chat';
    const isDecal = mode === 'decal';
    const isSkin = mode === 'skin';

    const limits = (Shared && Shared.SW_LIMITS) || {
      CANVAS_SIZE: 256,
      CANVAS_FALLBACK_SIZE: 128,
      CHAT_CANVAS_W: 256,
      CHAT_CANVAS_H: 96,
      CHAT_FALLBACK_W: 128,
      CHAT_FALLBACK_H: 48,
      IMAGE_MAX_BYTES: 48 * 1024,
      CHAT_IMAGE_MAX_BYTES: 16 * 1024,
      MIN_DRAW_ALPHA_PIXELS: 50,
    };

    const width = Number(options.width) || (isChat ? limits.CHAT_CANVAS_W : (Number(options.size) || limits.CANVAS_SIZE));
    const height = Number(options.height) || (isChat ? limits.CHAT_CANVAS_H : (Number(options.size) || limits.CANVAS_SIZE));
    const fallbackW = isChat ? limits.CHAT_FALLBACK_W : limits.CANVAS_FALLBACK_SIZE;
    const fallbackH = isChat ? limits.CHAT_FALLBACK_H : limits.CANVAS_FALLBACK_SIZE;
    const maxBytes = isChat ? limits.CHAT_IMAGE_MAX_BYTES : limits.IMAGE_MAX_BYTES;
    const minPixels = isChat ? 20 : limits.MIN_DRAW_ALPHA_PIXELS;

    const palette = isDecal
      ? (Shared ? Shared.DECAL_PALETTE : ['#7a0010', '#b3001b', '#e0102f'])
      : isChat
        ? (Shared ? Shared.CHAT_PALETTE : ['#1b1b1f', '#c81e1e', '#1d4ed8'])
        : (Shared ? Shared.PALETTE_20 : FALLBACK_PALETTE);

    const brushSizes = isChat
      ? (Shared ? Shared.CHAT_BRUSH_SIZES : [3, 6])
      : (Shared ? Shared.BRUSH_SIZES : [3, 6, 12, 24]);

    let tool = 'pen'; // 'pen' | 'eraser' | 'fill'
    let color = isDecal ? palette[1] : palette[0];
    let brushSize = isChat ? 3 : 6;
    let undoStack = [];
    let redoStack = [];
    let destroyed = false;
    let isDrawing = false;
    let activePointerId = null;
    let lastPt = null;
    let prevMid = null;
    let exporting = false;

    container.innerHTML = '';
    const rootEl = document.createElement('div');
    rootEl.className = `sw-drawpad sw-drawpad--${mode}`;

    const stageRow = document.createElement('div');
    stageRow.className = 'sw-drawpad-stage-row';

    if (isSkin && options.referenceUrl) {
      const refWrap = document.createElement('div');
      refWrap.className = 'sw-drawpad-ref';
      const refLabel = document.createElement('div');
      refLabel.className = 'sw-drawpad-ref-label';
      refLabel.textContent = options.referenceLabel || 'Mẫu tham khảo (không tô đè)';
      const refImg = document.createElement('img');
      refImg.src = options.referenceUrl;
      refImg.alt = 'Mẫu nhân vật';
      refImg.draggable = false;
      refWrap.appendChild(refLabel);
      refWrap.appendChild(refImg);
      stageRow.appendChild(refWrap);
    }

    const canvasWrap = document.createElement('div');
    canvasWrap.className = 'sw-drawpad-canvas-wrap';
    canvasWrap.style.aspectRatio = `${width} / ${height}`;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.className = 'sw-drawpad-canvas';
    canvas.style.touchAction = 'none';
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    canvasWrap.appendChild(canvas);
    stageRow.appendChild(canvasWrap);
    rootEl.appendChild(stageRow);

    const statusEl = document.createElement('div');
    statusEl.className = 'sw-drawpad-status';

    const toolbar = document.createElement('div');
    toolbar.className = 'sw-drawpad-toolbar';

    const toolBtns = {};
    const makeToolBtn = (id, label, title) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sw-dp-btn';
      btn.textContent = label;
      btn.title = title || label;
      btn.addEventListener('click', () => {
        tool = id;
        refreshActiveButtons();
      });
      toolBtns[id] = btn;
      return btn;
    };

    toolbar.appendChild(makeToolBtn('pen', '✏️ Bút', 'Bút vẽ'));
    toolbar.appendChild(makeToolBtn('eraser', '🧽 Tẩy', 'Tẩy trong suốt'));
    if (!isChat) {
      toolbar.appendChild(makeToolBtn('fill', '🪣 Đổ', 'Đổ màu vùng kín'));
    }

    const undoBtn = document.createElement('button');
    undoBtn.type = 'button';
    undoBtn.className = 'sw-dp-btn';
    undoBtn.textContent = '↩️';
    undoBtn.title = 'Hoàn tác';
    undoBtn.addEventListener('click', () => undo());
    toolbar.appendChild(undoBtn);

    const redoBtn = document.createElement('button');
    redoBtn.type = 'button';
    redoBtn.className = 'sw-dp-btn';
    redoBtn.textContent = '↪️';
    redoBtn.title = 'Làm lại';
    redoBtn.addEventListener('click', () => redo());
    toolbar.appendChild(redoBtn);

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'sw-dp-btn sw-dp-danger';
    clearBtn.textContent = '🗑️';
    clearBtn.title = 'Xóa hết';
    clearBtn.addEventListener('click', () => {
      pushUndo();
      ctx.clearRect(0, 0, width, height);
    });
    toolbar.appendChild(clearBtn);

    const sizeWrap = document.createElement('div');
    sizeWrap.className = 'sw-drawpad-sizes';
    const sizeBtns = [];
    brushSizes.forEach((sz) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sw-dp-size';
      b.title = `Cỡ nét ${sz}px`;
      const dot = document.createElement('span');
      const visual = Math.max(4, Math.min(20, sz));
      dot.style.width = `${visual}px`;
      dot.style.height = `${visual}px`;
      b.appendChild(dot);
      b.addEventListener('click', () => {
        brushSize = sz;
        refreshActiveButtons();
      });
      sizeBtns.push({ sz, b });
      sizeWrap.appendChild(b);
    });
    toolbar.appendChild(sizeWrap);
    rootEl.appendChild(toolbar);

    const paletteEl = document.createElement('div');
    paletteEl.className = 'sw-drawpad-palette';
    const colorBtns = [];
    palette.forEach((hex) => {
      const cb = document.createElement('button');
      cb.type = 'button';
      cb.className = 'sw-dp-color';
      cb.style.backgroundColor = hex;
      cb.title = hex;
      cb.addEventListener('click', () => {
        color = hex;
        if (tool === 'eraser') tool = 'pen';
        refreshActiveButtons();
      });
      colorBtns.push({ hex, cb });
      paletteEl.appendChild(cb);
    });
    rootEl.appendChild(paletteEl);

    const actionsRow = document.createElement('div');
    actionsRow.className = 'sw-drawpad-actions';

    if (typeof options.onCancel === 'function') {
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-ghost sw-dp-cancel';
      cancelBtn.textContent = options.cancelLabel || 'Hủy';
      cancelBtn.addEventListener('click', () => options.onCancel());
      actionsRow.appendChild(cancelBtn);
    }

    if (typeof options.onKeepOld === 'function') {
      const keepBtn = document.createElement('button');
      keepBtn.type = 'button';
      keepBtn.className = 'btn btn-ghost sw-dp-keep';
      keepBtn.textContent = options.keepOldLabel || 'Giữ hình cũ';
      keepBtn.addEventListener('click', () => options.onKeepOld());
      actionsRow.appendChild(keepBtn);
    }

    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'btn btn-primary sw-dp-done';
    doneBtn.textContent = options.doneLabel || (isChat ? 'Gửi ✉️' : 'DONE! ✓');
    doneBtn.addEventListener('click', () => submitDrawing());
    actionsRow.appendChild(doneBtn);

    rootEl.appendChild(actionsRow);
    rootEl.appendChild(statusEl);
    container.appendChild(rootEl);

    function refreshActiveButtons() {
      Object.entries(toolBtns).forEach(([id, btn]) => {
        btn.classList.toggle('active', id === tool);
      });
      sizeBtns.forEach(({ sz, b }) => {
        b.classList.toggle('active', sz === brushSize);
      });
      colorBtns.forEach(({ hex, cb }) => {
        cb.classList.toggle('active', hex === color && tool !== 'eraser');
      });
      undoBtn.disabled = undoStack.length === 0;
      redoBtn.disabled = redoStack.length === 0;
    }

    function pushUndo() {
      try {
        undoStack.push(ctx.getImageData(0, 0, width, height));
        if (undoStack.length > 20) undoStack.shift();
        redoStack = [];
        refreshActiveButtons();
      } catch {
        // Ignore if canvas context unavailable
      }
    }

    function undo() {
      if (undoStack.length === 0) return;
      redoStack.push(ctx.getImageData(0, 0, width, height));
      const snap = undoStack.pop();
      ctx.putImageData(snap, 0, 0);
      refreshActiveButtons();
    }

    function redo() {
      if (redoStack.length === 0) return;
      undoStack.push(ctx.getImageData(0, 0, width, height));
      const snap = redoStack.pop();
      ctx.putImageData(snap, 0, 0);
      refreshActiveButtons();
    }

    function toCanvasCoords(ev) {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return { x: 0, y: 0 };
      return {
        x: ((ev.clientX - rect.left) / rect.width) * width,
        y: ((ev.clientY - rect.top) / rect.height) * height,
      };
    }

    function applyStrokeStyle() {
      ctx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
      ctx.strokeStyle = tool === 'eraser' ? 'rgba(0,0,0,1)' : color;
      ctx.fillStyle = tool === 'eraser' ? 'rgba(0,0,0,1)' : color;
      ctx.lineWidth = brushSize;
    }

    function drawDot(pt) {
      applyStrokeStyle();
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, brushSize * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawSegment(pt) {
      applyStrokeStyle();
      const mid = {
        x: (lastPt.x + pt.x) * 0.5,
        y: (lastPt.y + pt.y) * 0.5,
      };
      ctx.beginPath();
      ctx.moveTo(prevMid.x, prevMid.y);
      ctx.quadraticCurveTo(lastPt.x, lastPt.y, mid.x, mid.y);
      ctx.stroke();
      lastPt = pt;
      prevMid = mid;
    }

    function onPointerDown(ev) {
      if (destroyed) return;
      ev.preventDefault();
      if (activePointerId !== null && activePointerId !== ev.pointerId) return;
      activePointerId = ev.pointerId;
      if (canvas.setPointerCapture) {
        try { canvas.setPointerCapture(ev.pointerId); } catch {}
      }

      const pt = toCanvasCoords(ev);
      if (tool === 'fill') {
        pushUndo();
        const img = ctx.getImageData(0, 0, width, height);
        floodFill(img, Math.floor(pt.x), Math.floor(pt.y), parseHexRgba(color), 32);
        ctx.putImageData(img, 0, 0);
        activePointerId = null;
        return;
      }

      pushUndo();
      isDrawing = true;
      lastPt = pt;
      prevMid = pt;
      drawDot(pt);
    }

    function onPointerMove(ev) {
      if (!isDrawing || destroyed || ev.pointerId !== activePointerId) return;
      ev.preventDefault();
      const events = typeof ev.getCoalescedEvents === 'function' ? ev.getCoalescedEvents() : null;
      const list = events && events.length > 0 ? events : [ev];
      for (let i = 0; i < list.length; i += 1) {
        drawSegment(toCanvasCoords(list[i]));
      }
    }

    function onPointerUp(ev) {
      if (ev.pointerId !== activePointerId) return;
      isDrawing = false;
      activePointerId = null;
      lastPt = null;
      prevMid = null;
      ctx.globalCompositeOperation = 'source-over';
    }

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);

    function setStatus(msg, isError) {
      statusEl.textContent = msg || '';
      statusEl.classList.toggle('is-error', Boolean(isError));
    }

    async function exportBlob(allowEmpty = false) {
      const img = ctx.getImageData(0, 0, width, height);
      const count = countOpaquePixels(img);
      if (!allowEmpty && count < minPixels) {
        setStatus('Bạn chưa vẽ đủ nét! Hãy vẽ thêm nhé.', true);
        return null;
      }
      const blob = await canvasToPngBlob(canvas, fallbackW, fallbackH, maxBytes);
      return blob;
    }

    async function submitDrawing() {
      if (exporting || destroyed) return;
      const blob = await exportBlob(false);
      if (!blob) return;
      exporting = true;
      doneBtn.disabled = true;
      setStatus('Đang gửi nét vẽ…', false);
      try {
        if (typeof options.onDone === 'function') {
          await options.onDone(blob, canvas);
        }
        if (isChat && !destroyed) {
          ctx.clearRect(0, 0, width, height);
          undoStack = [];
          redoStack = [];
          refreshActiveButtons();
          setStatus('', false);
        }
      } catch (err) {
        setStatus((err && err.message) || 'Gửi hình thất bại.', true);
      } finally {
        exporting = false;
        if (!destroyed) doneBtn.disabled = false;
      }
    }

    if (options.initialImage) {
      try {
        ctx.drawImage(options.initialImage, 0, 0, width, height);
      } catch {
        // ignore invalid initial image
      }
    }

    refreshActiveButtons();

    return {
      canvas,
      rootEl,
      exportBlob,
      clear() {
        ctx.clearRect(0, 0, width, height);
        undoStack = [];
        redoStack = [];
        refreshActiveButtons();
      },
      setStatus,
      destroy() {
        destroyed = true;
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerup', onPointerUp);
        canvas.removeEventListener('pointercancel', onPointerUp);
        if (rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
      },
    };
  }

  return {
    create,
    floodFill,
    countOpaquePixels,
    parseHexRgba,
  };
});
