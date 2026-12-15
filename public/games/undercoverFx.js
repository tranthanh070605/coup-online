(() => {
  'use strict';

  const UC_EFFECT_HANDLERS = {
    SEAT_REACTION: (ev, fx) => {
      let icon = '👍';
      let label = 'Tin Dân';
      let color = '#10b981';
      let tone = 'trust';
      if (ev.reaction === 'SUSPECT') {
        icon = '🕵️';
        label = 'Nghi Gián điệp';
        color = '#f97316';
        tone = 'suspect';
      } else if (ev.reaction === 'BLANK') {
        icon = '⬜';
        label = 'Nghi Thám tử';
        color = '#e2e8f0';
        tone = 'info';
      }
      fx.showSeatReaction(ev.fromId, ev.toId, {
        icon,
        label,
        color,
        tone,
        duration: 3000,
      });
      return 120;
    },

    UC_GAME_START: (ev, fx) => {
      fx.showToast({
        icon: ev.topicIcon || '🕵️',
        text: `Ván mới! Chủ đề: ${ev.topicName || 'Tổng hợp'}`,
        tone: 'info',
        duration: 1400,
      });
      return 300;
    },

    UC_CLUE_SUBMIT: (ev, fx) => {
      if (ev.playerId) {
        fx.pulseSeat(ev.playerId, ev.autoSkipped ? 'fx-hit' : 'fx-gain', 540);
      }
      return 160;
    },

    UC_CLUES_REVEALED: (_ev, fx) => {
      fx.showToast({
        icon: '💬',
        text: 'Mở toàn bộ gợi ý vòng này! Bắt đầu bỏ phiếu.',
        tone: 'info',
        duration: 1300,
      });
      return 320;
    },

    UC_PK_START: (ev, fx) => {
      const ids = Array.isArray(ev.candidateIds) ? ev.candidateIds : [];
      ids.forEach((pid) => {
        fx.pulseSeat(pid, 'fx-hit', 900);
      });
      fx.showToast({
        icon: '⚔️',
        text: `Hòa phiếu! Vòng PK #${ev.pkRound || 1} — ghi thêm từ khóa để đấu loại!`,
        tone: 'warn',
        duration: 1700,
      });
      return 480;
    },

    UC_ELIMINATE: (ev, fx) => {
      if (ev.victimId) {
        fx.pulseSeat(ev.victimId, 'fx-hit-heavy', 860);
        fx.flyToken({
          from: 'center',
          to: ev.victimId,
          html: '🔨',
          className: 'fx-icon-token',
          duration: 420,
          arc: -20,
        });
        fx.showToast({
          icon: '🔨',
          text: `${fx.nameOf(ev.victimId)} đã bị loại!`,
          tone: 'danger',
          duration: 1500,
        });
      }
      return 480;
    },

    UC_DETECTIVE_GUESS: (ev, fx) => {
      if (ev.detectiveId) {
        fx.pulseSeat(ev.detectiveId, 'fx-shield', 950);
      }
      fx.showToast({
        icon: '⬜',
        text: `${fx.nameOf(ev.detectiveId)} là Thám tử — đang đoán từ khóa để lật kèo!`,
        tone: 'warn',
        duration: 1700,
      });
      return 420;
    },

    UC_GAME_OVER: (ev, fx) => {
      const ids = Array.isArray(ev.winningPlayerIds) ? ev.winningPlayerIds : [];
      ids.forEach((pid) => {
        fx.pulseSeat(pid, 'fx-gain', 1100);
      });
      const teamLabel =
        ev.winnerTeam === 'SPY'
          ? 'Gián điệp'
          : ev.winnerTeam === 'DETECTIVE'
            ? 'Thám tử'
            : 'Dân thường';
      fx.showToast({
        icon: '🏆',
        text: `Phe ${teamLabel} chiến thắng!`,
        tone: 'success',
        duration: 2000,
      });
      return 500;
    },
  };

  const { BaseTableFX } = window.TableFX;

  class UndercoverFX extends BaseTableFX {
    constructor(opts = {}) {
      super({
        ...opts,
        storageKey: opts.storageKey || 'uc_fx_enabled',
      });
    }

    getHandlers() {
      return {
        ...super.getHandlers(),
        ...UC_EFFECT_HANDLERS,
      };
    }
  }

  window.UndercoverFX = {
    UndercoverFX,
    createFxController: (opts) => new UndercoverFX(opts),
    EFFECT_HANDLERS: UC_EFFECT_HANDLERS,
  };
})();
