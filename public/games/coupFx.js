(() => {
  'use strict';

  /**
   * CoupFX — Hệ thống hiệu ứng cho bàn tròn Coup theo 4 lớp tách biệt:
   *   1) Anchor Resolver  : tự tìm tọa độ DOM theo [data-fx-anchor="..."]
   *   2) Primitives       : 4 hàm nguyên tử (flyToken/flyBatch, drawBeam, pulseSeat, showToast)
   *   3) EFFECT_HANDLERS  : bảng đăng ký khai báo hiệu ứng theo từng loại sự kiện
   *   4) FxQueue          : hàng đợi tuần tự phát mượt nhiều hiệu ứng liên tiếp
   */

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const FALLBACK_ROLE_LABELS = {
    DUKE: 'Công tước',
    ASSASSIN: 'Sát thủ',
    CAPTAIN: 'Đại úy',
    AMBASSADOR: 'Đại sứ',
    CONTESSA: 'Bá tước',
    INQUISITOR: 'Thanh tra',
    NO_DUKE: 'Không Công tước',
  };

  function isReducedMotion() {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function quadBezierPoint(p0, ctrl, p1, t) {
    const inv = 1 - t;
    return {
      x: inv * inv * p0.x + 2 * inv * t * ctrl.x + t * t * p1.x,
      y: inv * inv * p0.y + 2 * inv * t * ctrl.y + t * t * p1.y,
    };
  }

  function computeCurveControl(from, to, arc = -42) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy) || 1;
    // Perpendicular offset so curved paths bow cleanly regardless of direction
    const nx = -dy / len;
    const ny = dx / len;
    return {
      x: (from.x + to.x) / 2 + nx * arc,
      y: (from.y + to.y) / 2 + ny * arc,
    };
  }

  // =========================================================================
  // 1. ANCHOR RESOLVER
  // =========================================================================
  function createAnchorResolver(arenaEl, layerEl) {
    function getSeatElement(playerId) {
      if (!arenaEl || !playerId) return null;
      const safeId = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(String(playerId)) : String(playerId);
      return arenaEl.querySelector(`[data-fx-anchor="${safeId}"]`);
    }

    function getAnchor(anchorId) {
      if (!layerEl) return { x: 0, y: 0, el: null };
      const layerRect = layerEl.getBoundingClientRect();
      const targetEl = anchorId ? getSeatElement(anchorId) : null;
      if (!targetEl) {
        return {
          x: layerRect.width / 2,
          y: layerRect.height / 2,
          el: null,
        };
      }
      const r = targetEl.getBoundingClientRect();
      return {
        x: r.left - layerRect.left + r.width / 2,
        y: r.top - layerRect.top + r.height / 2,
        el: targetEl,
      };
    }

    return { getAnchor, getSeatElement };
  }

  // =========================================================================
  // 2. PRIMITIVES (4 hàm hiệu ứng nguyên tử)
  // =========================================================================
  function createPrimitives(layerEl, resolver, helpers) {
    const activeTimers = new Set();

    function trackTimeout(fn, ms) {
      const id = setTimeout(() => {
        activeTimers.delete(id);
        fn();
      }, ms);
      activeTimers.add(id);
      return id;
    }

    function clearAll() {
      for (const id of activeTimers) {
        clearTimeout(id);
      }
      activeTimers.clear();
      if (layerEl) {
        layerEl.innerHTML = '';
      }
    }

    function flyToken({
      from,
      to,
      html = '',
      className = 'coup-fx-icon-token',
      duration = 480,
      arc = -38,
      delay = 0,
      rotate = 0,
    }) {
      if (!layerEl || isReducedMotion()) return;
      const p0 = resolver.getAnchor(from);
      const p1 = resolver.getAnchor(to);
      const ctrl = computeCurveControl(p0, p1, arc);

      const el = document.createElement('div');
      el.className = `coup-fx-token ${className}`;
      el.innerHTML = html;
      el.style.left = '0px';
      el.style.top = '0px';
      el.style.opacity = '0';
      layerEl.appendChild(el);

      const steps = 10;
      const keyframes = [];
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const pt = quadBezierPoint(p0, ctrl, p1, t);
        const scale = i === 0 ? 0.72 : i === steps ? 0.85 : 1 + Math.sin(t * Math.PI) * 0.14;
        const opacity = i === 0 ? 0.2 : i === steps ? 0 : 1;
        const deg = rotate * t;
        keyframes.push({
          transform: `translate(${pt.x}px, ${pt.y}px) translate(-50%, -50%) scale(${scale.toFixed(3)}) rotate(${deg.toFixed(1)}deg)`,
          opacity,
          offset: t,
        });
      }

      if (typeof el.animate === 'function') {
        const anim = el.animate(keyframes, {
          duration,
          delay,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'forwards',
        });
        anim.onfinish = () => el.remove();
        anim.oncancel = () => el.remove();
      }
      trackTimeout(() => el.remove(), delay + duration + 140);
    }

    function flyBatch({ from, to, count = 1, kind = 'card', stagger = 110, duration = 460, arc = -40 }) {
      const total = Math.max(1, Math.min(8, Number(count) || 1));
      const isCard = kind === 'card';
      const className = isCard ? 'coup-fx-card' : 'coup-fx-coin';
      const html = isCard ? '<span>🂠</span>' : '<span>🪙</span>';
      for (let i = 0; i < total; i += 1) {
        const spreadArc = arc + (i % 2 === 0 ? -10 : 12);
        flyToken({
          from,
          to,
          html,
          className,
          duration,
          arc: spreadArc,
          delay: i * stagger,
          rotate: isCard ? (i % 2 === 0 ? 18 : -18) : 0,
        });
      }
    }

    function drawBeam({
      from,
      to,
      color = '#ef4444',
      icon = '',
      style = 'solid',
      duration = 720,
      arc = -32,
    }) {
      if (!layerEl || isReducedMotion()) return;
      const p0 = resolver.getAnchor(from);
      const p1 = resolver.getAnchor(to);
      const ctrl = computeCurveControl(p0, p1, arc);

      const w = Math.max(1, layerEl.clientWidth);
      const h = Math.max(1, layerEl.clientHeight);
      const markerId = `coup-arrow-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('class', 'coup-fx-beam-svg');
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      svg.setAttribute('width', String(w));
      svg.setAttribute('height', String(h));

      const defs = document.createElementNS(SVG_NS, 'defs');
      const marker = document.createElementNS(SVG_NS, 'marker');
      marker.setAttribute('id', markerId);
      marker.setAttribute('markerWidth', '10');
      marker.setAttribute('markerHeight', '10');
      marker.setAttribute('refX', '7');
      marker.setAttribute('refY', '3.5');
      marker.setAttribute('orient', 'auto');
      const arrow = document.createElementNS(SVG_NS, 'polygon');
      arrow.setAttribute('points', '0 0, 8 3.5, 0 7');
      arrow.setAttribute('fill', color);
      marker.appendChild(arrow);
      defs.appendChild(marker);
      svg.appendChild(defs);

      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', `M ${p0.x} ${p0.y} Q ${ctrl.x} ${ctrl.y} ${p1.x} ${p1.y}`);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', color);
      path.setAttribute('stroke-width', '3.2');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('marker-end', `url(#${markerId})`);
      if (style === 'dashed') {
        path.setAttribute('stroke-dasharray', '7 6');
      }
      svg.appendChild(path);
      layerEl.appendChild(svg);

      if (style !== 'dashed' && typeof path.getTotalLength === 'function' && typeof path.animate === 'function') {
        const len = Math.max(10, path.getTotalLength());
        path.style.strokeDasharray = `${len}`;
        path.style.strokeDashoffset = `${len}`;
        path.animate(
          [
            { strokeDashoffset: len, opacity: 0.25 },
            { strokeDashoffset: 0, opacity: 1, offset: 0.35 },
            { strokeDashoffset: 0, opacity: 1, offset: 0.78 },
            { strokeDashoffset: 0, opacity: 0, offset: 1 },
          ],
          { duration, easing: 'ease-out', fill: 'forwards' },
        );
      } else if (typeof svg.animate === 'function') {
        svg.animate(
          [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }],
          { duration, fill: 'forwards' },
        );
      }

      if (icon) {
        const mid = quadBezierPoint(p0, ctrl, p1, 0.5);
        const badge = document.createElement('div');
        badge.className = 'coup-fx-beam-badge';
        badge.style.left = `${mid.x}px`;
        badge.style.top = `${mid.y}px`;
        badge.style.borderColor = color;
        badge.textContent = icon;
        layerEl.appendChild(badge);
        if (typeof badge.animate === 'function') {
          badge.animate(
            [
              { transform: 'translate(-50%, -50%) scale(0.5)', opacity: 0 },
              { transform: 'translate(-50%, -50%) scale(1.12)', opacity: 1, offset: 0.25 },
              { transform: 'translate(-50%, -50%) scale(1)', opacity: 1, offset: 0.8 },
              { transform: 'translate(-50%, -50%) scale(0.85)', opacity: 0 },
            ],
            { duration, fill: 'forwards' },
          );
        }
        trackTimeout(() => badge.remove(), duration + 80);
      }

      trackTimeout(() => svg.remove(), duration + 80);
    }

    function pulseSeat(playerId, cssClass, duration = 700) {
      const seat = resolver.getSeatElement(playerId);
      if (!seat || isReducedMotion()) return;
      seat.classList.remove(cssClass);
      // Force reflow so rapid consecutive pulses replay cleanly
      void seat.offsetWidth;
      seat.classList.add(cssClass);
      trackTimeout(() => {
        seat.classList.remove(cssClass);
      }, duration);
    }

    function showToast({ icon = '', text = '', tone = 'info', duration = 1250 }) {
      if (!layerEl || !text) return;
      const existing = layerEl.querySelectorAll('.coup-fx-toast');
      existing.forEach((n) => n.remove());

      const toast = document.createElement('div');
      toast.className = `coup-fx-toast tone-${tone}`;
      toast.textContent = icon ? `${icon} ${text}` : text;
      layerEl.appendChild(toast);

      if (typeof toast.animate === 'function') {
        toast.animate(
          [
            { transform: 'translate(-50%, -20%) scale(0.9)', opacity: 0 },
            { transform: 'translate(-50%, 0%) scale(1)', opacity: 1, offset: 0.18 },
            { transform: 'translate(-50%, 0%) scale(1)', opacity: 1, offset: 0.82 },
            { transform: 'translate(-50%, -18%) scale(0.95)', opacity: 0 },
          ],
          { duration, easing: 'ease-out', fill: 'forwards' },
        );
      }
      trackTimeout(() => toast.remove(), duration + 80);
    }

    return {
      flyToken,
      flyBatch,
      drawBeam,
      pulseSeat,
      showToast,
      clearAll,
      nameOf: helpers.getPlayerName,
      roleName: helpers.roleLabel,
    };
  }

  // =========================================================================
  // 3. EFFECT_HANDLERS REGISTRY (Mỗi sự kiện = 1 mục khai báo ngắn gọn)
  // =========================================================================
  const EFFECT_HANDLERS = {
    DEAL_CARDS: (ev, fx) => {
      const ids = Array.isArray(ev.playerIds) ? ev.playerIds : [];
      ids.forEach((pid, idx) => {
        for (let c = 0; c < (ev.count || 2); c += 1) {
          fx.flyToken({
            from: 'deck',
            to: pid,
            html: '<span>🂠</span>',
            className: 'coup-fx-card',
            duration: 420,
            delay: (idx * 2 + c) * 70,
            arc: idx % 2 === 0 ? -34 : 34,
            rotate: c === 0 ? -12 : 12,
          });
        }
      });
      fx.showToast({ icon: '🃏', text: 'Chia bài khởi đầu!', tone: 'info', duration: 1100 });
      return Math.min(750, 260 + ids.length * 70);
    },

    DRAW_CARD: (ev, fx) => {
      fx.flyBatch({ from: 'deck', to: ev.toId, count: ev.count || 1, kind: 'card', arc: -36 });
      fx.pulseSeat(ev.toId, 'fx-gain', 550);
      return 380;
    },

    RETURN_CARD: (ev, fx) => {
      fx.flyBatch({ from: ev.fromId, to: 'deck', count: ev.count || 1, kind: 'card', arc: 36 });
      return 360;
    },

    COIN_GAIN: (ev, fx) => {
      const fromAnchor = ev.source === 'treasury' ? 'treasury' : 'center';
      fx.flyBatch({
        from: fromAnchor,
        to: ev.toId,
        count: Math.min(4, Math.max(1, Number(ev.amount) || 1)),
        kind: 'coin',
        stagger: 90,
        arc: -32,
      });
      fx.pulseSeat(ev.toId, 'fx-gain', 550);
      return 340;
    },

    DECLARE_ACTION: (ev, fx) => {
      if (ev.toId) {
        const isHostile = ev.actionId === 'ASSASSINATE' || ev.actionId === 'STEAL' || ev.actionId === 'EXAMINE';
        fx.drawBeam({
          from: ev.fromId,
          to: ev.toId,
          color: isHostile ? '#fb923c' : '#818cf8',
          icon: ev.actionId === 'ASSASSINATE' ? '🗡️' : ev.actionId === 'STEAL' ? '🏴‍☠️' : '🔍',
          style: 'dashed',
          duration: 650,
        });
      }
      fx.pulseSeat(ev.fromId, 'fx-gain', 450);
      return 260;
    },

    COUP: (ev, fx) => {
      fx.drawBeam({ from: ev.fromId, to: ev.toId, color: '#ef4444', icon: '💥', duration: 760 });
      fx.flyToken({
        from: ev.fromId,
        to: ev.toId,
        html: '💥',
        className: 'coup-fx-icon-token',
        duration: 460,
        arc: -24,
      });
      fx.pulseSeat(ev.toId, 'fx-hit-heavy', 750);
      fx.showToast({
        icon: '💥',
        text: `${fx.nameOf(ev.fromId)} Đảo chính ${fx.nameOf(ev.toId)}!`,
        tone: 'danger',
        duration: 1300,
      });
      return 480;
    },

    ASSASSINATE: (ev, fx) => {
      fx.drawBeam({ from: ev.fromId, to: ev.toId, color: '#ef4444', icon: '🗡️', duration: 740 });
      fx.flyToken({
        from: ev.fromId,
        to: ev.toId,
        html: '🗡️',
        className: 'coup-fx-icon-token',
        duration: 460,
        arc: -26,
        rotate: 25,
      });
      fx.pulseSeat(ev.toId, 'fx-hit', 700);
      fx.showToast({
        icon: '🗡️',
        text: `${fx.nameOf(ev.fromId)} ám sát ${fx.nameOf(ev.toId)}!`,
        tone: 'danger',
        duration: 1250,
      });
      return 480;
    },

    STEAL: (ev, fx) => {
      fx.drawBeam({ from: ev.fromId, to: ev.toId, color: '#38bdf8', icon: '🏴‍☠️', duration: 680 });
      fx.flyBatch({
        from: ev.fromId,
        to: ev.toId,
        count: Math.max(1, Number(ev.amount) || 1),
        kind: 'coin',
        stagger: 120,
        arc: -36,
      });
      fx.pulseSeat(ev.toId, 'fx-gain', 550);
      return 420;
    },

    EXAMINE_START: (ev, fx) => {
      fx.drawBeam({
        from: ev.fromId,
        to: ev.toId,
        color: '#06b6d4',
        icon: '🔍',
        style: 'dashed',
        duration: 740,
      });
      fx.pulseSeat(ev.toId, 'fx-scan', 750);
      fx.showToast({
        icon: '🔍',
        text: `${fx.nameOf(ev.fromId)} kiểm tra bài ${fx.nameOf(ev.toId)}`,
        tone: 'info',
        duration: 1150,
      });
      return 380;
    },

    EXAMINE_KEEP: (ev, fx) => {
      fx.drawBeam({
        from: ev.fromId,
        to: ev.toId,
        color: '#10b981',
        icon: '👌',
        style: 'dashed',
        duration: 600,
      });
      fx.pulseSeat(ev.toId, 'fx-gain', 500);
      return 300;
    },

    EXAMINE_SWAP: (ev, fx) => {
      fx.flyToken({
        from: ev.fromId,
        to: ev.toId,
        html: '<span>🂠</span>',
        className: 'coup-fx-card',
        duration: 500,
        arc: -44,
        rotate: 16,
      });
      fx.flyToken({
        from: ev.toId,
        to: ev.fromId,
        html: '<span>🂠</span>',
        className: 'coup-fx-card',
        duration: 500,
        arc: -44,
        rotate: -16,
      });
      fx.pulseSeat(ev.fromId, 'fx-scan', 600);
      fx.pulseSeat(ev.toId, 'fx-scan', 600);
      fx.showToast({
        icon: '🤝',
        text: `${fx.nameOf(ev.fromId)} tráo bài với ${fx.nameOf(ev.toId)}!`,
        tone: 'info',
        duration: 1200,
      });
      return 460;
    },

    CONVERT: (ev, fx) => {
      fx.flyBatch({
        from: ev.fromId,
        to: 'treasury',
        count: Math.max(1, Number(ev.cost) || 1),
        kind: 'coin',
        stagger: 90,
      });
      fx.pulseSeat(ev.toId, 'fx-scan', 650);
      return 340;
    },

    CHALLENGE: (ev, fx) => {
      fx.drawBeam({
        from: ev.fromId,
        to: ev.toId,
        color: '#f59e0b',
        icon: '⚔️',
        style: 'dashed',
        duration: 780,
      });
      fx.pulseSeat(ev.toId, 'fx-shake', 650);
      fx.showToast({
        icon: '⚔️',
        text: `${fx.nameOf(ev.fromId)} thách thức ${fx.nameOf(ev.toId)}!`,
        tone: 'warn',
        duration: 1300,
      });
      return 460;
    },

    CHALLENGE_RESULT: (ev, fx) => {
      const proven = ev.outcome === 'PROVEN';
      fx.pulseSeat(ev.winnerId, 'fx-shield', 700);
      fx.pulseSeat(ev.loserId, 'fx-hit', 700);
      fx.showToast({
        icon: proven ? '✅' : '❌',
        text: proven
          ? `${fx.nameOf(ev.winnerId)} chứng minh bài thật!`
          : `${fx.nameOf(ev.loserId)} bị bắt bài nói dối!`,
        tone: proven ? 'success' : 'danger',
        duration: 1250,
      });
      return 440;
    },

    BLOCK: (ev, fx) => {
      if (ev.toId) {
        fx.drawBeam({ from: ev.fromId, to: ev.toId, color: '#f59e0b', icon: '🛡️', duration: 700 });
      }
      fx.pulseSeat(ev.fromId, 'fx-shield', 700);
      fx.showToast({
        icon: '🛡️',
        text: `${fx.nameOf(ev.fromId)} chặn bằng ${fx.roleName(ev.blockRole)}!`,
        tone: 'warn',
        duration: 1200,
      });
      return 380;
    },

    LOSE_CARD: (ev, fx) => {
      fx.pulseSeat(ev.playerId, ev.eliminated ? 'fx-hit-heavy' : 'fx-hit', 720);
      fx.showToast({
        icon: '💀',
        text: `${fx.nameOf(ev.playerId)} mất ${fx.roleName(ev.role)}`,
        tone: 'danger',
        duration: 1200,
      });
      return 380;
    },
  };

  // =========================================================================
  // 4. FX QUEUE & CONTROLLER
  // =========================================================================
  function createFxController({ arenaEl, layerEl, getPlayerName, roleLabel }) {
    const resolver = createAnchorResolver(arenaEl, layerEl);
    const primitives = createPrimitives(layerEl, resolver, {
      getPlayerName: typeof getPlayerName === 'function' ? getPlayerName : () => 'Người chơi',
      roleLabel: typeof roleLabel === 'function' ? roleLabel : (r) => FALLBACK_ROLE_LABELS[r] || r,
    });

    let enabled = true;
    let lastPlayedSeq = null;
    let queue = [];
    let isPlaying = false;
    let stepTimer = null;

    function processNext() {
      if (!enabled || queue.length === 0) {
        isPlaying = false;
        return;
      }
      isPlaying = true;
      const ev = queue.shift();
      const handler = EFFECT_HANDLERS[ev.type];
      let delayMs = 260;
      if (handler) {
        const res = handler(ev, primitives);
        if (typeof res === 'number' && res >= 0) {
          delayMs = res;
        }
      }
      stepTimer = setTimeout(() => {
        stepTimer = null;
        processNext();
      }, delayMs);
    }

    function enqueue(fxEvents, { replayAll = false } = {}) {
      if (!Array.isArray(fxEvents) || fxEvents.length === 0) return;
      const maxSeq = fxEvents[fxEvents.length - 1].seq;

      if (lastPlayedSeq === null && !replayAll) {
        // Reconnecting mid-game: do not replay old historical animations
        lastPlayedSeq = maxSeq;
        return;
      }

      const startSeq = lastPlayedSeq === null ? 0 : lastPlayedSeq;
      const fresh = fxEvents.filter((ev) => ev && typeof ev.seq === 'number' && ev.seq > startSeq);
      if (fresh.length === 0) {
        if (lastPlayedSeq === null) lastPlayedSeq = maxSeq;
        return;
      }

      lastPlayedSeq = fresh[fresh.length - 1].seq;
      if (!enabled) return;

      queue.push(...fresh);
      if (!isPlaying) {
        processNext();
      }
    }

    function clearQueue() {
      if (stepTimer) {
        clearTimeout(stepTimer);
        stepTimer = null;
      }
      queue = [];
      isPlaying = false;
      primitives.clearAll();
    }

    function reset() {
      clearQueue();
      lastPlayedSeq = null;
    }

    function setEnabled(next) {
      enabled = Boolean(next);
      if (!enabled) {
        clearQueue();
      }
    }

    function isEnabled() {
      return enabled;
    }

    return {
      enqueue,
      reset,
      setEnabled,
      isEnabled,
    };
  }

  window.CoupFX = {
    createFxController,
    EFFECT_HANDLERS,
  };
})();
