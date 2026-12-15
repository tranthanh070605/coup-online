(() => {
  'use strict';

  const AI_JPG_IDS = new Set([
    'card-back',
    'exploding_kitten',
    'cat_taco',
    'cat_melon',
    'imploding_kitten',
    'reverse',
    'streaking_kitten',
    'super_skip',
    'swap_top_bottom',
    'barking_kitten',
    'zombie_kitten',
    'attack_of_the_dead',
    'armageddon',
    'timebomb_kitten',
  ]);

  function ekCardArtUrl(cardId) {
    if (!cardId || cardId === 'CARD_BACK') return '/assets/exploding-kittens/card-back.jpg';
    const slug = String(cardId).toLowerCase();
    const ext = AI_JPG_IDS.has(slug) ? 'jpg' : 'svg';
    return `/assets/exploding-kittens/${slug}.${ext}`;
  }

  function miniCardHtml(cardId = null) {
    return `<img src="${ekCardArtUrl(cardId)}" alt="" />`;
  }

  const EK_EFFECT_HANDLERS = {
    EK_DEAL: (ev, fx) => {
      const ids = Array.isArray(ev.playerIds) ? ev.playerIds : [];
      ids.forEach((pid, idx) => {
        fx.flyToken({
          from: 'deck',
          to: pid,
          html: miniCardHtml('card-back'),
          className: 'fx-ek-card',
          duration: 420,
          delay: idx * 65,
          arc: idx % 2 === 0 ? -30 : 30,
          rotate: idx % 2 === 0 ? -10 : 10,
        });
      });
      fx.showToast({ icon: '💣', text: 'Đã chia mỗi người 7 lá + 1 Gỡ Bom!', tone: 'info', duration: 1200 });
      return Math.min(720, 220 + ids.length * 60);
    },

    EK_DRAW: (ev, fx) => {
      if (ev.toId) {
        fx.flyToken({
          from: 'deck',
          to: ev.toId,
          html: miniCardHtml('card-back'),
          className: 'fx-ek-card',
          duration: 380,
          arc: ev.fromBottom ? 34 : -34,
        });
        fx.pulseSeat(ev.toId, 'fx-gain', 480);
      }
      return 320;
    },

    EK_PLAY: (ev, fx) => {
      const cards = Array.isArray(ev.cards) ? ev.cards : [];
      const firstId = cards[0]?.id || 'card-back';
      if (ev.fromId) {
        fx.flyToken({
          from: ev.fromId,
          to: 'center',
          html: miniCardHtml(firstId),
          className: 'fx-ek-card',
          duration: 420,
          arc: -28,
        });
      }
      if (ev.targetId) {
        fx.drawBeam({
          from: ev.fromId,
          to: ev.targetId,
          color: '#fb923c',
          icon: '🎯',
          style: 'dashed',
          duration: 640,
        });
      }
      return 340;
    },

    EK_NOPE: (ev, fx) => {
      fx.pulseSeat(ev.playerId, ev.canceled ? 'fx-hit' : 'fx-gain', 700);
      fx.showToast({
        icon: ev.cardId === 'ANTI_SHUFFLE' ? '🔒' : '🚫',
        text: `${fx.nameOf(ev.playerId)} đánh ${ev.cardId === 'ANTI_SHUFFLE' ? 'Cấm Xáo Bài' : 'NOPE!'}`,
        tone: ev.canceled ? 'danger' : 'success',
        duration: 1300,
      });
      return 380;
    },

    EK_EXPLODE: (ev, fx) => {
      if (ev.targetId) {
        fx.pulseSeat(ev.targetId, 'fx-hit-heavy', 1000);
        fx.flyToken({
          from: 'center',
          to: ev.targetId,
          html: ev.zombieMode ? '🧟' : '💥',
          className: 'fx-icon-token',
          duration: 460,
          arc: -24,
        });
        fx.showToast({
          icon: ev.zombieMode ? '🧟' : '💥',
          text: `${fx.nameOf(ev.targetId)} ${ev.zombieMode ? 'biến thành Xác Sống!' : 'đã phát nổ!'}`,
          tone: 'danger',
          duration: 1600,
        });
      }
      return 520;
    },

    EK_DEFUSE: (ev, fx) => {
      if (ev.playerId) {
        fx.pulseSeat(ev.playerId, 'fx-shield', 840);
        fx.showToast({
          icon: '🛠️',
          text: `${fx.nameOf(ev.playerId)} Gỡ Bom thành công!`,
          tone: 'success',
          duration: 1300,
        });
      }
      return 420;
    },

    EK_STEAL: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        fx.flyToken({
          from: ev.fromId,
          to: ev.toId,
          html: miniCardHtml('card-back'),
          className: 'fx-ek-card',
          duration: 440,
          arc: -32,
        });
        fx.pulseSeat(ev.fromId, 'fx-hit', 520);
        fx.pulseSeat(ev.toId, 'fx-gain', 520);
      }
      return 380;
    },

    EK_ATTACK: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        fx.drawBeam({
          from: ev.fromId,
          to: ev.toId,
          color: '#ef4444',
          icon: '⚡',
          duration: 740,
        });
        fx.pulseSeat(ev.toId, 'fx-hit-heavy', 760);
      }
      fx.showToast({
        icon: '⚔️',
        text: `Tấn công ${ev.turns || 2} lượt!`,
        tone: 'warn',
        duration: 1200,
      });
      return 400;
    },

    EK_REVERSE: (ev, fx) => {
      fx.showToast({
        icon: '🔄',
        text: `Đảo chiều vòng chơi (${ev.direction === 1 ? 'Thuận' : 'Ngược'} kim đồng hồ)!`,
        tone: 'info',
        duration: 1200,
      });
      return 340;
    },

    EK_SHUFFLE: (ev, fx) => {
      fx.showToast({
        icon: ev.catomic ? '☢️' : '🔀',
        text: ev.catomic ? 'Bom Nguyên Tử: Toàn bộ Mèo Nổ lên ĐỈNH!' : `${fx.nameOf(ev.playerId)} đã xáo chồng bài!`,
        tone: ev.catomic ? 'danger' : 'info',
        duration: 1300,
      });
      return 360;
    },

    EK_TIMEBOMB_TICK: (ev, fx) => {
      const pid = ev.targetId || ev.playerId;
      if (pid) fx.pulseSeat(pid, 'fx-hit', 640);
      return 300;
    },

    EK_ZOMBIE_REVIVE: (ev, fx) => {
      if (ev.targetId) {
        fx.pulseSeat(ev.targetId, 'fx-gain', 900);
        fx.showToast({
          icon: '🧟✨',
          text: `${fx.nameOf(ev.targetId)} đã được hồi sinh!`,
          tone: 'success',
          duration: 1500,
        });
      }
      return 480;
    },

    EK_ARMAGEDDON: (ev, fx) => {
      if (ev.actorId && ev.targetId) {
        fx.drawBeam({
          from: ev.actorId,
          to: ev.targetId,
          color: '#facc15',
          icon: '⚖️',
          duration: 780,
        });
      }
      return 450;
    },

    EK_CURSE: (ev, fx) => {
      if (ev.targetId) fx.pulseSeat(ev.targetId, 'fx-hit', 740);
      return 320;
    },

    EK_TOWER: (ev, fx) => {
      if (ev.playerId) fx.pulseSeat(ev.playerId, 'fx-shield', 820);
      return 340;
    },
  };

  const { BaseTableFX } = window.TableFX;

  class ExplodingKittensFX extends BaseTableFX {
    constructor(opts = {}) {
      super({
        ...opts,
        storageKey: opts.storageKey || 'ek_fx_enabled',
      });
    }

    getHandlers() {
      return {
        ...super.getHandlers(),
        ...EK_EFFECT_HANDLERS,
      };
    }
  }

  window.ExplodingKittensFX = {
    ExplodingKittensFX,
    createFxController: (opts) => new ExplodingKittensFX(opts),
    ekCardArtUrl,
    EFFECT_HANDLERS: EK_EFFECT_HANDLERS,
  };
})();
