(() => {
  'use strict';

  /**
   * BangFX — Lớp con kế thừa BaseTableFX cho bàn tròn Miền Tây Hoang Dã (BANG!).
   */

  function miniCardHtml(cardId = null) {
    if (!cardId) {
      return '<img class="fx-bg-img" src="/assets/bang/card-back.svg" alt="" />';
    }
    const slug = String(cardId).toLowerCase();
    return `<img class="fx-bg-img" src="/assets/bang/${slug}.svg" alt="" />`;
  }

  function suitSymbol(suit) {
    if (suit === 'H') return '♥';
    if (suit === 'D') return '♦';
    if (suit === 'S') return '♠';
    if (suit === 'C') return '♣';
    return '';
  }

  const BANG_EFFECT_HANDLERS = {
    BANG_DEAL: (ev, fx) => {
      const ids = Array.isArray(ev.playerIds) ? ev.playerIds : [];
      ids.forEach((pid, idx) => {
        fx.flyToken({
          from: 'deck',
          to: pid,
          html: miniCardHtml(null),
          className: 'fx-bg-card back',
          duration: 420,
          delay: idx * 70,
          arc: idx % 2 === 0 ? -32 : 32,
          rotate: idx % 2 === 0 ? -10 : 10,
        });
      });
      fx.showToast({ icon: '🤠', text: 'Chia bài khởi đầu ván đấu BANG!!', tone: 'info', duration: 1100 });
      return Math.min(720, 220 + ids.length * 65);
    },

    BANG_DRAW: (ev, fx) => {
      if (ev.toId) {
        fx.flyBatch({
          from: 'deck',
          to: ev.toId,
          count: Math.min(4, ev.count || 1),
          kind: 'card',
          cardClass: 'fx-bg-card back',
          html: miniCardHtml(null),
          duration: 380,
          stagger: 90,
        });
        fx.pulseSeat(ev.toId, 'fx-gain', 520);
      }
      return 340;
    },

    BANG_SHOT: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        if (ev.toId === 'ALL') {
          fx.pulseSeat(ev.fromId, 'fx-hit', 750);
          fx.showToast({
            icon: ev.cardId === 'INDIANS' ? '🏹' : '🔥',
            text: `${fx.nameOf(ev.fromId)} tấn công toàn bộ bàn!`,
            tone: 'warn',
            duration: 1200,
          });
        } else {
          fx.drawBeam({
            from: ev.fromId,
            to: ev.toId,
            color: '#ef4444',
            icon: ev.cardId === 'DUEL' ? '⚔️' : '💥',
            style: 'solid',
            duration: 620,
          });
          fx.flyToken({
            from: ev.fromId,
            to: ev.toId,
            html: miniCardHtml(ev.cardId || 'BANG'),
            className: 'fx-bg-card face',
            duration: 440,
            arc: -24,
          });
        }
      }
      return 360;
    },

    BANG_MISSED: (ev, fx) => {
      if (ev.playerId) {
        fx.pulseSeat(ev.playerId, 'fx-shield', 640);
      }
      return 260;
    },

    BANG_DAMAGE: (ev, fx) => {
      if (ev.playerId) {
        fx.pulseSeat(ev.playerId, 'fx-hit', 820);
        fx.showToast({
          icon: '🩸',
          text: `${fx.nameOf(ev.playerId)} trúng đạn (-${ev.amount || 1} Máu)!`,
          tone: 'danger',
          duration: 1150,
        });
      }
      return 360;
    },

    BANG_HEAL: (ev, fx) => {
      if (ev.playerId) {
        fx.pulseSeat(ev.playerId, 'fx-gain', 720);
      }
      return 280;
    },

    BANG_EQUIP: (ev, fx) => {
      if (ev.toId) {
        if (ev.fromId && ev.fromId !== ev.toId) {
          fx.flyToken({
            from: ev.fromId,
            to: ev.toId,
            html: miniCardHtml(ev.cardId),
            className: 'fx-bg-card face',
            duration: 460,
            arc: -34,
          });
        }
        fx.pulseSeat(ev.toId, 'fx-shield', 620);
      }
      return 320;
    },

    BANG_STEAL: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        fx.flyBatch({
          from: ev.fromId,
          to: ev.toId,
          count: Math.min(4, ev.count || 1),
          kind: 'card',
          cardClass: 'fx-bg-card back',
          html: miniCardHtml(null),
          duration: 440,
        });
        fx.pulseSeat(ev.toId, 'fx-gain', 600);
      }
      return 340;
    },

    BANG_DISCARD: (ev, fx) => {
      if (ev.playerId) {
        fx.flyToken({
          from: ev.playerId,
          to: 'center',
          html: miniCardHtml(ev.cardId),
          className: 'fx-bg-card face',
          duration: 420,
          arc: -26,
        });
      }
      return 300;
    },

    BANG_DRAW_VERDICT: (ev, fx) => {
      if (ev.card) {
        const sym = suitSymbol(ev.card.suit);
        fx.showToast({
          icon: '🃏',
          text: `Phán xét (${fx.nameOf(ev.playerId)}): ${ev.card.rank}${sym}`,
          tone: ev.card.suit === 'H' || ev.card.suit === 'D' ? 'success' : 'warn',
          duration: 1300,
        });
      }
      return 300;
    },

    BANG_DYNAMITE_BOOM: (ev, fx) => {
      if (ev.playerId) {
        fx.pulseSeat(ev.playerId, 'fx-hit', 1200);
        fx.showToast({
          icon: '🧨',
          text: `BÙM!! Thuốc nổ phát nổ tại ${fx.nameOf(ev.playerId)} (-3 Máu)!`,
          tone: 'danger',
          duration: 1600,
        });
      }
      return 520;
    },

    BANG_JAIL_SKIP: (ev, fx) => {
      if (ev.playerId) {
        fx.pulseSeat(ev.playerId, 'fx-hit', 800);
        fx.showToast({
          icon: '⛓️',
          text: `${fx.nameOf(ev.playerId)} kẹt trong Nhà Tù — mất lượt!`,
          tone: 'warn',
          duration: 1300,
        });
      }
      return 360;
    },

    BANG_ELIMINATED: (ev, fx) => {
      if (ev.playerId) {
        fx.pulseSeat(ev.playerId, 'fx-hit', 1100);
        fx.showToast({
          icon: '💀',
          text: `${fx.nameOf(ev.playerId)} đã gục ngã!`,
          tone: 'danger',
          duration: 1600,
        });
      }
      return 480;
    },

    BANG_CHAT_BUBBLE: (ev, fx) => {
      if (ev.playerId && ev.text) {
        fx.showSeatBubble(ev.playerId, {
          text: ev.text,
          duration: 4200,
          tone: 'saloon',
        });
      }
      return 80;
    },

    SEAT_REACTION: (ev, fx) => {
      const cfgMap = {
        TRUST: { icon: '👍', label: 'Phe ta!', color: '#10b981', tone: 'trust' },
        SUSPECT: { icon: '🤨', label: 'Khả nghi', color: '#f59e0b', tone: 'suspect' },
        SHOOT: { icon: '🎯', label: 'Nhắm bắn!', color: '#ef4444', tone: 'suspect' },
      };
      const meta = cfgMap[ev.reaction] || cfgMap.TRUST;
      fx.showSeatReaction(ev.fromId, ev.toId, {
        ...meta,
        duration: 3400,
      });
      return 120;
    },
  };

  const { BaseTableFX } = window.TableFX;

  class BangFX extends BaseTableFX {
    constructor(opts = {}) {
      super({
        ...opts,
        storageKey: opts.storageKey || 'bang_fx_enabled',
      });
    }

    getHandlers() {
      return {
        ...super.getHandlers(),
        ...BANG_EFFECT_HANDLERS,
      };
    }
  }

  window.BangFX = {
    BangFX,
    createFxController: (opts) => new BangFX(opts),
    EFFECT_HANDLERS: BANG_EFFECT_HANDLERS,
  };
})();
