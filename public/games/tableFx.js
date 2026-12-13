(() => {
  'use strict';

  /**
   * TableFX — Base class cho hệ thống hiệu ứng & tương tác bàn tròn dùng chung.
   * Các game con (CoupFX, SecretHitlerFX, ...) chỉ cần:
   *   class MyGameFX extends window.TableFX.BaseTableFX {
   *     getHandlers() { return { ...super.getHandlers(), ... }; }
   *   }
   */

  const SVG_NS = 'http://www.w3.org/2000/svg';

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
    const nx = -dy / len;
    const ny = dx / len;
    return {
      x: (from.x + to.x) / 2 + nx * arc,
      y: (from.y + to.y) / 2 + ny * arc,
    };
  }

  function clampAnchorPosition(x, y, layerWidth, minMargin = 92) {
    const safeX = Math.max(minMargin, Math.min(Math.max(minMargin, layerWidth - minMargin), x));
    const placeBelow = y < 58;
    return { x: safeX, y, placeBelow };
  }

  class BaseTableFX {
    constructor({
      arenaEl,
      rootEl = null,
      layerEl,
      getPlayerName = null,
      roleLabel = null,
      storageKey = null,
    } = {}) {
      this.arenaEl = arenaEl;
      this.rootEl = rootEl || arenaEl;
      this.layerEl = layerEl;
      this.storageKey = storageKey;
      this._getPlayerName = typeof getPlayerName === 'function' ? getPlayerName : () => 'Người chơi';
      this._roleLabel = typeof roleLabel === 'function' ? roleLabel : (r) => r;

      this._activeTimers = new Set();
      this._bubbleTimers = new Map();
      this._reactionTimers = new Map();
      this._enabled = true;
      this._lastPlayedSeq = null;
      this._queue = [];
      this._isPlaying = false;
      this._stepTimer = null;

      this.primitives = this._createPrimitives();
      this._handlers = this.getHandlers();
    }

    /**
     * Subclasses override and merge with super.getHandlers() to register custom FX types.
     */
    getHandlers() {
      return {
        SEAT_REACTION: (ev, fx) => {
          const isTrust = ev.reaction === 'TRUST';
          fx.showSeatReaction(ev.fromId, ev.toId, {
            icon: isTrust ? '👍' : '🤨',
            label: isTrust ? 'Tin tưởng' : 'Nghi ngờ',
            color: isTrust ? '#10b981' : '#f97316',
            tone: isTrust ? 'trust' : 'suspect',
            duration: 3400,
          });
          return 120;
        },
      };
    }

    getSeatElement(anchorId) {
      if (!this.rootEl || !anchorId) return null;
      const safeId =
        typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(String(anchorId)) : String(anchorId);
      return this.rootEl.querySelector(`[data-fx-anchor="${safeId}"]`);
    }

    getAnchor(anchorId) {
      if (!this.layerEl) return { x: 0, y: 0, el: null, rect: null };
      const layerRect = this.layerEl.getBoundingClientRect();
      const targetEl = anchorId ? this.getSeatElement(anchorId) : null;
      if (!targetEl) {
        return {
          x: layerRect.width / 2,
          y: layerRect.height / 2,
          el: null,
          rect: null,
        };
      }
      const r = targetEl.getBoundingClientRect();
      return {
        x: r.left - layerRect.left + r.width / 2,
        y: r.top - layerRect.top + r.height / 2,
        top: r.top - layerRect.top,
        bottom: r.bottom - layerRect.top,
        width: r.width,
        height: r.height,
        el: targetEl,
        layerWidth: layerRect.width,
      };
    }

    _trackTimeout(fn, ms) {
      const id = setTimeout(() => {
        this._activeTimers.delete(id);
        fn();
      }, ms);
      this._activeTimers.add(id);
      return id;
    }

    _createPrimitives() {
      const self = this;
      return {
        flyToken: (opts) => self.flyToken(opts),
        flyBatch: (opts) => self.flyBatch(opts),
        drawBeam: (opts) => self.drawBeam(opts),
        pulseSeat: (playerId, cssClass, duration) => self.pulseSeat(playerId, cssClass, duration),
        showToast: (opts) => self.showToast(opts),
        showSeatBubble: (playerId, opts) => self.showSeatBubble(playerId, opts),
        showSeatReaction: (fromId, toId, opts) => self.showSeatReaction(fromId, toId, opts),
        clearAll: () => self.clearAllVisuals(),
        nameOf: (id) => self._getPlayerName(id),
        roleName: (r) => self._roleLabel(r),
      };
    }

    clearAllVisuals() {
      for (const id of this._activeTimers) {
        clearTimeout(id);
      }
      this._activeTimers.clear();
      for (const id of this._bubbleTimers.values()) {
        clearTimeout(id);
      }
      this._bubbleTimers.clear();
      for (const id of this._reactionTimers.values()) {
        clearTimeout(id);
      }
      this._reactionTimers.clear();
      if (this.layerEl) {
        this.layerEl.innerHTML = '';
      }
    }

    flyToken({
      from,
      to,
      html = '',
      className = 'fx-icon-token',
      duration = 480,
      arc = -38,
      delay = 0,
      rotate = 0,
    }) {
      if (!this.layerEl || isReducedMotion()) return;
      const p0 = this.getAnchor(from);
      const p1 = this.getAnchor(to);
      const ctrl = computeCurveControl(p0, p1, arc);

      const el = document.createElement('div');
      el.className = `fx-token ${className}`;
      el.innerHTML = html;
      el.style.left = '0px';
      el.style.top = '0px';
      el.style.opacity = '0';
      this.layerEl.appendChild(el);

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
      this._trackTimeout(() => el.remove(), delay + duration + 140);
    }

    flyBatch({
      from,
      to,
      count = 1,
      kind = 'card',
      cardClass = 'fx-card',
      html = null,
      stagger = 110,
      duration = 460,
      arc = -40,
    }) {
      const total = Math.max(1, Math.min(8, Number(count) || 1));
      const isCoin = kind === 'coin';
      const className = isCoin ? 'fx-coin' : cardClass;
      const tokenHtml = html || (isCoin ? '<span>🪙</span>' : '<span>🂠</span>');
      for (let i = 0; i < total; i += 1) {
        const spreadArc = arc + (i % 2 === 0 ? -10 : 12);
        this.flyToken({
          from,
          to,
          html: tokenHtml,
          className,
          duration,
          arc: spreadArc,
          delay: i * stagger,
          rotate: isCoin ? 0 : i % 2 === 0 ? 18 : -18,
        });
      }
    }

    drawBeam({
      from,
      to,
      color = '#ef4444',
      icon = '',
      style = 'solid',
      duration = 720,
      arc = -32,
    }) {
      if (!this.layerEl || isReducedMotion()) return;
      const p0 = this.getAnchor(from);
      const p1 = this.getAnchor(to);
      const ctrl = computeCurveControl(p0, p1, arc);

      const w = Math.max(1, this.layerEl.clientWidth);
      const h = Math.max(1, this.layerEl.clientHeight);
      const markerId = `fx-arrow-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('class', 'fx-beam-svg');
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
      this.layerEl.appendChild(svg);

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
        badge.className = 'fx-beam-badge';
        badge.style.left = `${mid.x}px`;
        badge.style.top = `${mid.y}px`;
        badge.style.borderColor = color;
        badge.textContent = icon;
        this.layerEl.appendChild(badge);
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
        this._trackTimeout(() => badge.remove(), duration + 80);
      }

      this._trackTimeout(() => svg.remove(), duration + 80);
    }

    pulseSeat(playerId, cssClass, duration = 700) {
      const seat = this.getSeatElement(playerId);
      if (!seat || isReducedMotion()) return;
      seat.classList.remove(cssClass);
      void seat.offsetWidth;
      seat.classList.add(cssClass);
      this._trackTimeout(() => {
        seat.classList.remove(cssClass);
      }, duration);
    }

    showToast({ icon = '', text = '', tone = 'info', duration = 1250 }) {
      if (!this.layerEl || !text) return;
      const existing = this.layerEl.querySelectorAll('.fx-toast');
      existing.forEach((n) => n.remove());

      const toast = document.createElement('div');
      toast.className = `fx-toast tone-${tone}`;
      toast.textContent = icon ? `${icon} ${text}` : text;
      this.layerEl.appendChild(toast);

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
      this._trackTimeout(() => toast.remove(), duration + 80);
    }

    /**
     * Floating chat bubble anchored directly above (or below if near top edge) the speaker's seat.
     * Always renders even when FX animation toggle is turned off so live table chat stays visible.
     */
    showSeatBubble(playerId, { text = '', senderName = '', tone = 'table', duration = 5500 } = {}) {
      if (!this.layerEl || !playerId || !text) return;
      const anchor = this.getAnchor(playerId);
      if (!anchor.el) return;

      const prevTimer = this._bubbleTimers.get(playerId);
      if (prevTimer) {
        clearTimeout(prevTimer);
        this._bubbleTimers.delete(playerId);
      }
      const safeId =
        typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(String(playerId)) : String(playerId);
      this.layerEl
        .querySelectorAll(`.fx-seat-bubble[data-bubble-owner="${safeId}"]`)
        .forEach((n) => n.remove());

      const { x, placeBelow } = clampAnchorPosition(
        anchor.x,
        anchor.top,
        anchor.layerWidth || this.layerEl.clientWidth || 600,
        106,
      );
      const y = placeBelow ? anchor.bottom + 8 : anchor.top - 8;

      const trimmed = text.length > 90 ? `${text.slice(0, 87)}…` : text;
      const bubble = document.createElement('div');
      bubble.className = `fx-seat-bubble tone-${tone}${placeBelow ? ' place-below' : ''}`;
      bubble.dataset.bubbleOwner = String(playerId);
      bubble.style.left = `${x}px`;
      bubble.style.top = `${y}px`;

      if (senderName) {
        const senderEl = document.createElement('span');
        senderEl.className = 'fx-seat-bubble-sender';
        senderEl.textContent =
          tone === 'dead' ? `👻 ${senderName}` : tone === 'wolves' ? `🐺 ${senderName}` : senderName;
        bubble.appendChild(senderEl);
      }
      const msgEl = document.createElement('span');
      msgEl.textContent = trimmed;
      bubble.appendChild(msgEl);

      this.layerEl.appendChild(bubble);

      const timerId = setTimeout(() => {
        this._bubbleTimers.delete(playerId);
        bubble.remove();
      }, duration);
      this._bubbleTimers.set(playerId, timerId);
    }

    /**
     * Player-to-player quick reaction beam + floating reaction pill on the target seat.
     */
    showSeatReaction(
      fromId,
      toId,
      { icon = '👍', label = 'Tin tưởng', color = '#10b981', tone = 'trust', duration = 3400 } = {},
    ) {
      if (!this.layerEl || !toId) return;

      if (fromId && this._enabled) {
        this.drawBeam({
          from: fromId,
          to: toId,
          color,
          icon,
          style: 'dashed',
          duration: 950,
          arc: -34,
        });
      }
      this.pulseSeat(toId, tone === 'trust' ? 'fx-gain' : 'fx-shake', 700);

      const anchor = this.getAnchor(toId);
      if (!anchor.el) return;

      const prevTimer = this._reactionTimers.get(toId);
      if (prevTimer) {
        clearTimeout(prevTimer);
        this._reactionTimers.delete(toId);
      }
      const safeId =
        typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(String(toId)) : String(toId);
      this.layerEl
        .querySelectorAll(`.fx-seat-reaction-pill[data-react-target="${safeId}"]`)
        .forEach((n) => n.remove());

      const { x, placeBelow } = clampAnchorPosition(
        anchor.x,
        anchor.top,
        anchor.layerWidth || this.layerEl.clientWidth || 600,
        88,
      );
      const y = placeBelow ? anchor.bottom + 8 : anchor.top - 8;

      const pill = document.createElement('div');
      pill.className = `fx-seat-reaction-pill tone-${tone}${placeBelow ? ' place-below' : ''}`;
      pill.dataset.reactTarget = String(toId);
      pill.style.left = `${x}px`;
      pill.style.top = `${y}px`;
      const senderName = fromId ? this._getPlayerName(fromId) : '';
      pill.textContent = senderName ? `${icon} ${senderName}: ${label}` : `${icon} ${label}`;
      this.layerEl.appendChild(pill);

      const timerId = setTimeout(() => {
        this._reactionTimers.delete(toId);
        pill.remove();
      }, duration);
      this._reactionTimers.set(toId, timerId);
    }

    _processNext() {
      if (!this._enabled || this._queue.length === 0) {
        this._isPlaying = false;
        return;
      }
      this._isPlaying = true;
      const ev = this._queue.shift();
      const handler = this._handlers[ev.type];
      let delayMs = 240;
      if (typeof handler === 'function') {
        const res = handler(ev, this.primitives);
        if (typeof res === 'number' && res >= 0) {
          delayMs = res;
        }
      }
      this._stepTimer = setTimeout(() => {
        this._stepTimer = null;
        this._processNext();
      }, delayMs);
    }

    enqueue(fxEvents, { replayAll = false } = {}) {
      if (!Array.isArray(fxEvents) || fxEvents.length === 0) return;
      const maxSeq = fxEvents[fxEvents.length - 1].seq;

      if (this._lastPlayedSeq === null && !replayAll) {
        this._lastPlayedSeq = maxSeq;
        return;
      }

      const startSeq = this._lastPlayedSeq === null ? 0 : this._lastPlayedSeq;
      const fresh = fxEvents.filter((ev) => ev && typeof ev.seq === 'number' && ev.seq > startSeq);
      if (fresh.length === 0) {
        if (this._lastPlayedSeq === null) this._lastPlayedSeq = maxSeq;
        return;
      }

      this._lastPlayedSeq = fresh[fresh.length - 1].seq;
      if (!this._enabled) return;

      this._queue.push(...fresh);
      if (!this._isPlaying) {
        this._processNext();
      }
    }

    clearQueue() {
      if (this._stepTimer) {
        clearTimeout(this._stepTimer);
        this._stepTimer = null;
      }
      this._queue = [];
      this._isPlaying = false;
      this.clearAllVisuals();
    }

    reset() {
      this.clearQueue();
      this._lastPlayedSeq = null;
    }

    setEnabled(next) {
      this._enabled = Boolean(next);
      if (!this._enabled) {
        if (this._stepTimer) {
          clearTimeout(this._stepTimer);
          this._stepTimer = null;
        }
        this._queue = [];
        this._isPlaying = false;
      }
      if (this.storageKey) {
        try {
          localStorage.setItem(this.storageKey, this._enabled ? '1' : '0');
        } catch {
          // Ignore private mode storage errors
        }
      }
    }

    loadPreference() {
      if (!this.storageKey) return true;
      try {
        return localStorage.getItem(this.storageKey) !== '0';
      } catch {
        return true;
      }
    }

    isEnabled() {
      return this._enabled;
    }
  }

  window.TableFX = {
    BaseTableFX,
    isReducedMotion,
    quadBezierPoint,
    computeCurveControl,
    clampAnchorPosition,
  };
})();
