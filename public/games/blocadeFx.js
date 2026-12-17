(() => {
  'use strict';

  const STORAGE_KEY = 'blocade_fx_enabled';

  function isReducedMotion() {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function createBlocadeFX({ layerEl, svgEl, getCellCenter }) {
    let enabled = true;
    try {
      if (typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === '0') {
        enabled = false;
      }
    } catch {
      enabled = true;
    }

    let lastSeq = null;

    function isEnabled() {
      return enabled;
    }

    function setEnabled(next) {
      enabled = Boolean(next);
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
        }
      } catch {
        // ignore storage errors
      }
      if (!enabled && layerEl) {
        layerEl.innerHTML = '';
      }
      return enabled;
    }

    function toggle() {
      return setEnabled(!enabled);
    }

    function resetSeq() {
      lastSeq = null;
      if (layerEl) layerEl.innerHTML = '';
    }

    function getScreenPoint(r, c) {
      if (!layerEl || !svgEl || typeof getCellCenter !== 'function') {
        return { x: '50%', y: '50%' };
      }
      if (typeof svgEl.getBoundingClientRect !== 'function' || typeof layerEl.getBoundingClientRect !== 'function') {
        return { x: '50%', y: '50%' };
      }
      const vbAttr = svgEl.getAttribute('viewBox');
      if (!vbAttr) return { x: '50%', y: '50%' };
      const parts = vbAttr.split(/\s+/).map(Number);
      if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
        return { x: '50%', y: '50%' };
      }
      const [vbX, vbY, vbW, vbH] = parts;
      const svgRect = svgEl.getBoundingClientRect();
      const layerRect = layerEl.getBoundingClientRect();
      if (!svgRect.width || !svgRect.height || !vbW || !vbH) {
        return { x: '50%', y: '50%' };
      }
      const pt = getCellCenter(r, c);
      const scale = Math.min(svgRect.width / vbW, svgRect.height / vbH);
      const renderedW = vbW * scale;
      const renderedH = vbH * scale;
      const offsetX = svgRect.left - layerRect.left + (svgRect.width - renderedW) / 2;
      const offsetY = svgRect.top - layerRect.top + (svgRect.height - renderedH) / 2;
      const px = offsetX + (pt.x - vbX) * scale;
      const py = offsetY + (pt.y - vbY) * scale;
      return { x: `${Math.round(px)}px`, y: `${Math.round(py)}px` };
    }

    function spawnPop(r, c, text, borderColor = '#94a3b8') {
      if (!enabled || isReducedMotion() || !layerEl) return;
      const pos = getScreenPoint(r, c);
      const div = document.createElement('div');
      div.className = 'bl-fx-pop';
      div.style.left = pos.x;
      div.style.top = pos.y;
      div.style.borderColor = borderColor;
      div.textContent = text;
      layerEl.appendChild(div);
      if (typeof setTimeout === 'function') {
        setTimeout(() => {
          if (div.parentNode) div.parentNode.removeChild(div);
        }, 1400);
      }
    }

    function handleEvent(ev) {
      if (!ev || !ev.type) return;
      switch (ev.type) {
        case 'WALL_PLACED':
          spawnPop(ev.r, ev.c, '🧱 Đặt tường', ev.color || '#facc15');
          break;
        case 'WALL_BROKEN':
          spawnPop(ev.r, ev.c, '🔨 Vỡ tường!', '#f97316');
          break;
        case 'POWERUP_PICKUP':
          spawnPop(ev.r, ev.c, `${ev.icon || '✨'} ${ev.label || ''}`, '#22c55e');
          break;
        case 'SHIELD_ACTIVATED':
          spawnPop(ev.r, ev.c, `🛡️ Khiên ${ev.turns || 3} lượt!`, '#22d3ee');
          break;
        case 'PLAYER_FROZEN':
          spawnPop(ev.r, ev.c, '❄️ Đóng băng!', '#38bdf8');
          break;
        case 'TURN_SKIPPED_FROZEN':
          spawnPop(ev.r, ev.c, '🧊 Mất lượt!', '#38bdf8');
          break;
        case 'PLAYER_REACT':
          spawnPop(ev.r, ev.c, `${ev.emoji || '👏'} ${ev.name || ''}`, '#cbd5e1');
          break;
        case 'GAME_WON':
          spawnPop(ev.r, ev.c, `👑 ${ev.winnerName || 'Chiến thắng'}!`, '#facc15');
          break;
        default:
          break;
      }
    }

    function processEvents(fxEvents) {
      if (!Array.isArray(fxEvents) || fxEvents.length === 0) return;
      if (lastSeq === null) {
        const latest = fxEvents[fxEvents.length - 1];
        lastSeq = latest ? latest.seq : 0;
        return;
      }
      for (const ev of fxEvents) {
        if (ev && Number.isInteger(ev.seq) && ev.seq > lastSeq) {
          lastSeq = ev.seq;
          handleEvent(ev);
        }
      }
    }

    return {
      isEnabled,
      setEnabled,
      toggle,
      resetSeq,
      processEvents,
    };
  }

  window.BlocadeFX = {
    createBlocadeFX,
  };
})();
