(() => {
  'use strict';

  const KOT_FX_HANDLERS = {
    DICE_ROLL: (ev, fx) => {
      if (ev.playerId) {
        fx.pulseSeat(ev.playerId, 'fx-gain', 420);
      }
      return 180;
    },

    CLAW_ATTACK: (ev, fx) => {
      if (ev.fromId && ev.toId && ev.fromId !== ev.toId) {
        fx.drawBeam({
          from: ev.fromId,
          to: ev.toId,
          color: '#ef4444',
          icon: ev.isReflect ? '🦂' : '🐾',
          style: 'solid',
          duration: 560,
        });
      }
      if (ev.toId) {
        fx.pulseSeat(ev.toId, 'fx-hit', 740);
      }
      if (!ev.isReflect && !ev.isSelf && ev.toId) {
        fx.showToast({
          icon: '🐾',
          text: `${fx.nameOf(ev.toId)} chịu ${ev.damage || 1} sát thương!`,
          tone: 'danger',
          duration: 1050,
        });
      }
      return 280;
    },

    HEAL: (ev, fx) => {
      if (ev.playerId) {
        fx.pulseSeat(ev.playerId, 'fx-gain', 620);
        fx.showToast({
          icon: '❤️',
          text: `${fx.nameOf(ev.playerId)} hồi +${ev.amount || 1} Máu`,
          tone: 'success',
          duration: 950,
        });
      }
      return 220;
    },

    ENERGY_GAIN: (ev, fx) => {
      if (ev.playerId) {
        fx.pulseSeat(ev.playerId, 'fx-gain', 540);
      }
      return 180;
    },

    VP_GAIN: (ev, fx) => {
      if (ev.playerId) {
        fx.pulseSeat(ev.playerId, 'fx-gain', 620);
        if ((ev.amount || 0) >= 2) {
          fx.showToast({
            icon: '⭐',
            text: `${fx.nameOf(ev.playerId)} nhận +${ev.amount}⭐`,
            tone: 'success',
            duration: 950,
          });
        }
      }
      return 200;
    },

    TOKYO_ENTER: (ev, fx) => {
      if (ev.playerId) {
        const zoneAnchor = ev.zone === 'BAY' ? 'tokyo-bay' : 'tokyo-city';
        fx.flyToken({
          from: ev.playerId,
          to: zoneAnchor,
          html: '<span class="fx-kot-badge">🦖</span>',
          className: 'fx-icon-token',
          duration: 460,
          arc: -28,
        });
        fx.pulseSeat(ev.playerId, 'fx-gain', 700);
        fx.showToast({
          icon: ev.zone === 'BAY' ? '🌊' : '🏙️',
          text: `${fx.nameOf(ev.playerId)} chiếm ${ev.zone === 'BAY' ? 'Tokyo Bay' : 'Tokyo City'}!`,
          tone: 'info',
          duration: 1150,
        });
      }
      return 320;
    },

    TOKYO_YIELD: (ev, fx) => {
      if (ev.playerId) {
        const zoneAnchor = ev.zone === 'BAY' ? 'tokyo-bay' : 'tokyo-city';
        fx.flyToken({
          from: zoneAnchor,
          to: ev.playerId,
          html: '<span class="fx-kot-badge">🏃</span>',
          className: 'fx-icon-token',
          duration: 420,
          arc: -24,
        });
      }
      return 240;
    },

    CARD_BUY: (ev, fx) => {
      if (ev.playerId) {
        fx.flyToken({
          from: 'kot-shop',
          to: ev.playerId,
          html: '<span class="fx-kot-badge">🃏</span>',
          className: 'fx-icon-token',
          duration: 420,
          arc: -24,
        });
        fx.pulseSeat(ev.playerId, 'fx-gain', 580);
      }
      return 220;
    },

    KNOCKOUT: (ev, fx) => {
      if (ev.playerId) {
        fx.pulseSeat(ev.playerId, 'fx-hit', 900);
        fx.showToast({
          icon: '💀',
          text: `${fx.nameOf(ev.playerId)} đã bị hạ gục!`,
          tone: 'danger',
          duration: 1350,
        });
      }
      return 360;
    },

    RESPAWN: (ev, fx) => {
      if (ev.playerId) {
        fx.pulseSeat(ev.playerId, 'fx-shield', 800);
        fx.showToast({
          icon: '♻️',
          text: `${fx.nameOf(ev.playerId)} hồi sinh với ${ev.newHp || 6}❤️ (-${ev.lostStars || 0}⭐)`,
          tone: 'warn',
          duration: 1300,
        });
      }
      return 320;
    },

    BOUNTY: (ev, fx) => {
      if (ev.playerId) {
        fx.pulseSeat(ev.playerId, 'fx-gain', 800);
        fx.showToast({
          icon: '🎯',
          text: `${fx.nameOf(ev.playerId)} ăn thưởng hạ gục +2⭐ +2⚡!`,
          tone: 'success',
          duration: 1300,
        });
      }
      return 280;
    },

    SEAT_REACTION: (ev, fx) => {
      const cfg = {
        CHEER: { icon: '🦖', label: 'Gầm vang!', color: '#22c55e', tone: 'trust' },
        TARGET: { icon: '🎯', label: 'Nhắm mục tiêu!', color: '#f97316', tone: 'suspect' },
        FEAR: { icon: '😱', label: 'Quá ghê!', color: '#ef4444', tone: 'lynch' },
      }[ev.reaction] || { icon: '🦖', label: 'Gầm!', color: '#22c55e', tone: 'trust' };
      fx.showSeatReaction(ev.fromId, ev.toId, {
        ...cfg,
        duration: 3000,
      });
      return 100;
    },
  };

  class KingOfTokyoFX extends window.TableFX.BaseTableFX {
    getHandlers() {
      return {
        ...super.getHandlers(),
        ...KOT_FX_HANDLERS,
      };
    }
  }

  window.KingOfTokyoFX = KingOfTokyoFX;
})();
