(() => {
  'use strict';

  /**
   * CoupFX — Lớp con kế thừa BaseTableFX, chỉ khai báo các hiệu ứng đặc thù của Coup.
   */

  const FALLBACK_ROLE_LABELS = {
    DUKE: 'Công tước',
    ASSASSIN: 'Sát thủ',
    CAPTAIN: 'Đại úy',
    AMBASSADOR: 'Đại sứ',
    CONTESSA: 'Bá tước',
    INQUISITOR: 'Thanh tra',
    NO_DUKE: 'Không Công tước',
  };

  const CARD_BACK_HTML = '<img class="fx-coup-card-img" src="/assets/coup/card-back.webp" alt="" />';

  const COUP_EFFECT_HANDLERS = {
    DEAL_CARDS: (ev, fx) => {
      const ids = Array.isArray(ev.playerIds) ? ev.playerIds : [];
      ids.forEach((pid, idx) => {
        for (let c = 0; c < (ev.count || 2); c += 1) {
          fx.flyToken({
            from: 'deck',
            to: pid,
            html: CARD_BACK_HTML,
            className: 'fx-card fx-coup-card',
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
      fx.flyBatch({
        from: 'deck',
        to: ev.toId,
        count: ev.count || 1,
        kind: 'card',
        cardClass: 'fx-card fx-coup-card',
        html: CARD_BACK_HTML,
        arc: -36,
      });
      fx.pulseSeat(ev.toId, 'fx-gain', 550);
      return 380;
    },

    RETURN_CARD: (ev, fx) => {
      fx.flyBatch({
        from: ev.fromId,
        to: 'deck',
        count: ev.count || 1,
        kind: 'card',
        cardClass: 'fx-card fx-coup-card',
        html: CARD_BACK_HTML,
        arc: 36,
      });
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
        const isHostile =
          ev.actionId === 'ASSASSINATE' || ev.actionId === 'STEAL' || ev.actionId === 'EXAMINE';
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
        className: 'fx-icon-token',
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
        className: 'fx-icon-token',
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
        html: CARD_BACK_HTML,
        className: 'fx-card fx-coup-card',
        duration: 500,
        arc: -44,
        rotate: 16,
      });
      fx.flyToken({
        from: ev.toId,
        to: ev.fromId,
        html: CARD_BACK_HTML,
        className: 'fx-card fx-coup-card',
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

  const { BaseTableFX } = window.TableFX;

  class CoupFX extends BaseTableFX {
    constructor(opts = {}) {
      super({
        ...opts,
        roleLabel: opts.roleLabel || ((r) => FALLBACK_ROLE_LABELS[r] || r),
        storageKey: opts.storageKey || 'coup_fx_enabled',
      });
    }

    getHandlers() {
      return {
        ...super.getHandlers(),
        ...COUP_EFFECT_HANDLERS,
      };
    }
  }

  window.CoupFX = {
    CoupFX,
    createFxController: (opts) => new CoupFX(opts),
    EFFECT_HANDLERS: COUP_EFFECT_HANDLERS,
  };
})();
