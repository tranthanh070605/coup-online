(() => {
  'use strict';

  const CN_EFFECT_HANDLERS = {
    SEAT_REACTION: (ev, fx) => {
      let icon = '👍';
      let label = 'Tuyệt vời';
      let color = '#10b981';
      let tone = 'trust';
      if (ev.reaction === 'THINK') {
        icon = '🤔';
        label = 'Đang suy nghĩ';
        color = '#f59e0b';
        tone = 'info';
      } else if (ev.reaction === 'SCARED') {
        icon = '😰';
        label = 'Hồi hộp quá';
        color = '#ef4444';
        tone = 'suspect';
      }
      fx.showSeatReaction(ev.fromId, ev.toId, {
        icon,
        label,
        color,
        tone,
        duration: 3000,
      });
      return 100;
    },

    CN_GAME_START: (ev, fx) => {
      const teamLabel = ev.startingTeam === 'RED' ? 'Đội Đỏ' : 'Đội Xanh';
      const sizeLabel = ev.boardSize ? `${ev.boardSize}×${ev.boardSize}` : '5×5';
      const firstTarget = ev.firstTarget || 9;
      fx.showToast({
        icon: '🔤',
        text: `Ván ${sizeLabel} bắt đầu! ${teamLabel} đi trước (${firstTarget} từ).`,
        tone: 'info',
        duration: 1600,
      });
      return 300;
    },

    CN_CLUE_GIVEN: (ev, fx) => {
      const teamLabel = ev.team === 'RED' ? 'Đội Đỏ' : 'Đội Xanh';
      const countText = ev.count === 'INFINITY' ? '∞' : String(ev.count);
      fx.showToast({
        icon: '🧭',
        text: `${teamLabel} gợi ý: "${ev.word}" — ${countText}`,
        tone: ev.team === 'RED' ? 'danger' : 'info',
        duration: 2000,
      });
      return 280;
    },

    CN_CARD_REVEAL: (ev, fx) => {
      const anchorId = `card-${ev.cardIndex}`;
      const wordText = ev.en ? `${ev.en}${ev.vi ? ` (${ev.vi})` : ''}` : '';
      if (ev.color === 'ASSASSIN') {
        fx.pulseSeat(anchorId, 'fx-hit-heavy', 1100);
        fx.showToast({
          icon: '💀',
          text: `SÁT THỦ! Đã lật trúng ${wordText}!`,
          tone: 'danger',
          duration: 2200,
        });
        return 520;
      }
      if (ev.color === ev.team) {
        fx.pulseSeat(anchorId, 'fx-gain', 700);
        fx.showToast({
          icon: '✅',
          text: `Chính xác: ${wordText}`,
          tone: 'success',
          duration: 1300,
        });
        return 240;
      }
      if (ev.color === 'NEUTRAL') {
        fx.pulseSeat(anchorId, 'fx-hit', 650);
        fx.showToast({
          icon: '⚪',
          text: `Dân thường: ${wordText} — Mất lượt!`,
          tone: 'warn',
          duration: 1500,
        });
        return 320;
      }
      fx.pulseSeat(anchorId, 'fx-hit-heavy', 800);
      fx.showToast({
        icon: '💥',
        text: `Mở nhầm thẻ đối thủ: ${wordText}!`,
        tone: 'danger',
        duration: 1700,
      });
      return 380;
    },

    CN_TURN_END: (ev, fx) => {
      const nextLabel = ev.toTeam === 'RED' ? 'Đội Đỏ' : 'Đội Xanh';
      fx.showToast({
        icon: '🔄',
        text: `Chuyển lượt sang ${nextLabel}`,
        tone: 'info',
        duration: 1200,
      });
      return 220;
    },

    CN_GAME_OVER: (ev, fx) => {
      const winLabel = ev.winnerTeam === 'RED' ? 'Đội Đỏ' : 'Đội Xanh';
      const ids = Array.isArray(ev.winningPlayerIds) ? ev.winningPlayerIds : [];
      ids.forEach((pid) => fx.pulseSeat(pid, 'fx-gain', 1100));
      fx.showToast({
        icon: '🏆',
        text: `${winLabel} giành chiến thắng!`,
        tone: 'success',
        duration: 2400,
      });
      return 480;
    },
  };

  const { BaseTableFX } = window.TableFX;

  class CodenamesFX extends BaseTableFX {
    constructor(opts = {}) {
      super({
        ...opts,
        storageKey: opts.storageKey || 'cn_fx_enabled',
      });
    }

    getHandlers() {
      return {
        ...super.getHandlers(),
        ...CN_EFFECT_HANDLERS,
      };
    }
  }

  window.CodenamesFX = {
    CodenamesFX,
    createFxController: (opts) => new CodenamesFX(opts),
    EFFECT_HANDLERS: CN_EFFECT_HANDLERS,
  };
})();
