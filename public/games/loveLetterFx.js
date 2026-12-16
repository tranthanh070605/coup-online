(() => {
  'use strict';

  /**
   * LoveLetterFX — Lớp con kế thừa BaseTableFX cho bàn tròn Cung Điện Thư Tình.
   */

  function miniCardHtml(cardId = null, value = null) {
    if (!cardId) {
      return '<img class="fx-ll-img" src="/assets/love-letter/card-back.webp" alt="" />';
    }
    const valBadge = value !== null && value !== undefined ? `<span class="fx-ll-val">${value}</span>` : '';
    return `<img class="fx-ll-img" src="/assets/love-letter/${String(cardId).toLowerCase()}.webp" alt="" />${valBadge}`;
  }

  const LL_EFFECT_HANDLERS = {
    LL_DEAL: (ev, fx) => {
      const ids = Array.isArray(ev.playerIds) ? ev.playerIds : [];
      ids.forEach((pid, idx) => {
        fx.flyToken({
          from: 'deck',
          to: pid,
          html: miniCardHtml(null),
          className: 'fx-ll-card back',
          duration: 420,
          delay: idx * 70,
          arc: idx % 2 === 0 ? -32 : 32,
          rotate: idx % 2 === 0 ? -10 : 10,
        });
      });
      fx.showToast({ icon: '💌', text: 'Đã chia thư khởi đầu vòng mới!', tone: 'info', duration: 1100 });
      return Math.min(720, 220 + ids.length * 65);
    },

    LL_DRAW: (ev, fx) => {
      if (ev.toId) {
        fx.flyToken({
          from: 'deck',
          to: ev.toId,
          html: miniCardHtml(null),
          className: 'fx-ll-card back',
          duration: 380,
          arc: -34,
        });
        fx.pulseSeat(ev.toId, 'fx-gain', 520);
      }
      return 340;
    },

    LL_PLAY_CARD: (ev, fx) => {
      if (ev.fromId) {
        fx.flyToken({
          from: ev.fromId,
          to: 'center',
          html: miniCardHtml(ev.cardId, ev.cardValue),
          className: 'fx-ll-card face',
          duration: 440,
          arc: -28,
        });
      }
      const targets = Array.isArray(ev.targetIds) ? ev.targetIds : [];
      targets.forEach((tId, idx) => {
        fx.drawBeam({
          from: ev.fromId,
          to: tId,
          color: '#f59e0b',
          icon: '💌',
          style: 'dashed',
          duration: 640,
          delay: idx * 70,
        });
      });
      const guessTxt = ev.guessValue !== null && ev.guessValue !== undefined ? ` (đoán ${ev.guessValue})` : '';
      fx.showToast({
        icon: '🃏',
        text: `${fx.nameOf(ev.fromId)} đánh [${ev.cardValue}] ${ev.cardName || ''}${guessTxt}`,
        tone: 'warn',
        duration: 1200,
      });
      return 380;
    },

    LL_SHIELD: (ev, fx) => {
      if (ev.playerId) {
        fx.pulseSeat(ev.playerId, 'fx-shield', 820);
        fx.showToast({
          icon: '🛡️',
          text: `${fx.nameOf(ev.playerId)} được Hầu Gái che chắn đến lượt sau`,
          tone: 'info',
          duration: 1200,
        });
      }
      return 340;
    },

    LL_PEEK: (ev, fx) => {
      const targets = Array.isArray(ev.targetIds) ? ev.targetIds : [];
      targets.forEach((tId, idx) => {
        fx.drawBeam({
          from: ev.fromId,
          to: tId,
          color: '#38bdf8',
          icon: '👁️',
          style: 'dashed',
          duration: 720,
          delay: idx * 80,
        });
        fx.pulseSeat(tId, 'fx-gain', 550);
      });
      return 420;
    },

    LL_COMPARE: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        fx.drawBeam({
          from: ev.fromId,
          to: ev.toId,
          color: '#fbbf24',
          icon: '⚔️',
          duration: 760,
        });
        fx.pulseSeat(ev.fromId, 'fx-gain', 620);
        fx.pulseSeat(ev.toId, 'fx-gain', 620);
      }
      fx.showToast({
        icon: '⚔️',
        text: `${fx.nameOf(ev.fromId)} so bài bí mật với ${fx.nameOf(ev.toId)}`,
        tone: 'warn',
        duration: 1200,
      });
      return 440;
    },

    LL_SWAP: (ev, fx) => {
      if (ev.playerA && ev.playerB) {
        fx.flyToken({
          from: ev.playerA,
          to: ev.playerB,
          html: miniCardHtml(null),
          className: 'fx-ll-card back',
          duration: 460,
          arc: -38,
        });
        fx.flyToken({
          from: ev.playerB,
          to: ev.playerA,
          html: miniCardHtml(null),
          className: 'fx-ll-card back',
          duration: 460,
          arc: 38,
        });
        fx.pulseSeat(ev.playerA, 'fx-shield', 680);
        fx.pulseSeat(ev.playerB, 'fx-shield', 680);
      }
      fx.showToast({
        icon: '🔄',
        text: `${fx.nameOf(ev.playerA)} và ${fx.nameOf(ev.playerB)} tráo đổi lá bài!`,
        tone: 'info',
        duration: 1200,
      });
      return 480;
    },

    LL_ELIMINATE: (ev, fx) => {
      if (ev.targetId) {
        fx.pulseSeat(ev.targetId, 'fx-hit-heavy', 860);
        fx.flyToken({
          from: 'center',
          to: ev.targetId,
          html: '💀',
          className: 'fx-icon-token',
          duration: 420,
          arc: -20,
        });
        fx.showToast({
          icon: '💀',
          text: `${fx.nameOf(ev.targetId)} đã bị loại khỏi vòng!`,
          tone: 'danger',
          duration: 1350,
        });
      }
      return 460;
    },

    LL_ASSASSIN_COUNTER: (ev, fx) => {
      if (ev.assassinId && ev.guardId) {
        fx.drawBeam({
          from: ev.assassinId,
          to: ev.guardId,
          color: '#ef4444',
          icon: '🗡️',
          duration: 820,
        });
        fx.flyToken({
          from: ev.assassinId,
          to: ev.guardId,
          html: '🗡️',
          className: 'fx-icon-token',
          duration: 440,
          arc: -24,
        });
        fx.pulseSeat(ev.guardId, 'fx-hit-heavy', 900);
        fx.pulseSeat(ev.assassinId, 'fx-shield', 720);
      }
      fx.showToast({
        icon: '🗡️',
        text: `Sát Thủ ${fx.nameOf(ev.assassinId)} phản đòn hạ gục ${fx.nameOf(ev.guardId)}!`,
        tone: 'danger',
        duration: 1500,
      });
      return 540;
    },

    LL_HEART_GAIN: (ev, fx) => {
      if (ev.toId) {
        fx.flyToken({
          from: 'center',
          to: ev.toId,
          html: '❤️',
          className: 'fx-icon-token',
          duration: 480,
          arc: -34,
        });
        fx.pulseSeat(ev.toId, 'fx-gain', 760);
        fx.showToast({
          icon: '❤️',
          text: `${fx.nameOf(ev.toId)} nhận +${ev.amount || 1} Trái Tim!`,
          tone: 'success',
          duration: 1350,
        });
      }
      return 440;
    },

    LL_JESTER_MARK: (ev, fx) => {
      if (ev.fromId && ev.targetId) {
        fx.flyToken({
          from: ev.fromId,
          to: ev.targetId,
          html: '🎭',
          className: 'fx-icon-token',
          duration: 460,
          arc: -30,
        });
        fx.pulseSeat(ev.targetId, 'fx-gain', 620);
        fx.showToast({
          icon: '🎭',
          text: `${fx.nameOf(ev.fromId)} gắn Dấu Chú Hề lên ${fx.nameOf(ev.targetId)}`,
          tone: 'info',
          duration: 1150,
        });
      }
      return 380;
    },

    LL_SYCOPHANT_MARK: (ev, fx) => {
      if (ev.fromId && ev.targetId) {
        fx.flyToken({
          from: ev.fromId,
          to: ev.targetId,
          html: '🎯',
          className: 'fx-icon-token',
          duration: 440,
          arc: -26,
        });
        fx.pulseSeat(ev.targetId, 'fx-hit', 640);
        fx.showToast({
          icon: '🎯',
          text: `${fx.nameOf(ev.targetId)} bị Kẻ Nịnh Bợ chỉ định cho lá kế tiếp!`,
          tone: 'warn',
          duration: 1200,
        });
      }
      return 360;
    },

    LL_SYCOPHANT_CLEAR: () => 60,
  };

  const { BaseTableFX } = window.TableFX;

  class LoveLetterFX extends BaseTableFX {
    constructor(opts = {}) {
      super({
        ...opts,
        storageKey: opts.storageKey || 'll_fx_enabled',
      });
    }

    getHandlers() {
      return {
        ...super.getHandlers(),
        ...LL_EFFECT_HANDLERS,
      };
    }
  }

  window.LoveLetterFX = {
    LoveLetterFX,
    createFxController: (opts) => new LoveLetterFX(opts),
    EFFECT_HANDLERS: LL_EFFECT_HANDLERS,
  };
})();
