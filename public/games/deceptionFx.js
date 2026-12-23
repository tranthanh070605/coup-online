(() => {
  'use strict';

  const DC_EFFECT_HANDLERS = {
    DC_GAME_START: (ev, fx) => {
      fx.showToast({
        icon: '🔍',
        text: `Kỳ án mới bắt đầu! Pháp y: ${ev.forensicName || 'Bí ẩn'}`,
        tone: 'info',
        duration: 1800,
      });
      return 300;
    },

    DC_BULLETS_SET: (ev, fx) => {
      fx.showToast({
        icon: '📌',
        text: `Pháp y đã ghim xong ${ev.count || 6} bảng Hiện trường! Bắt đầu phá án.`,
        tone: 'info',
        duration: 1800,
      });
      return 300;
    },

    DC_TILE_ADDED: (ev, fx) => {
      fx.showToast({
        icon: '🧩',
        text: `Gợi ý mới (Đợt #${ev.wave || 2}): [${ev.title || 'Hiện trường'}] → ${ev.optionLabel || ''}`,
        tone: 'warn',
        duration: 2400,
      });
      return 350;
    },

    DC_EVENT_TRIGGERED: (ev, fx) => {
      fx.showToast({
        icon: '⚡',
        text: `Sự kiện: ${ev.title || 'Biến cố hiện trường'}!`,
        tone: 'danger',
        duration: 2600,
      });
      return 400;
    },

    DC_INSIDE_MAN_STRIP: (ev, fx) => {
      fx.showToast({
        icon: '🕵️',
        text: `Nội gián đã tước Huy hiệu của ${ev.targetName || 'một nghi phạm'}!`,
        tone: 'warn',
        duration: 2400,
      });
      return 350;
    },

    DC_FORENSIC_NOTE: (ev, fx) => {
      fx.showToast({
        icon: '📝',
        text: `Pháp y ghim ghi chú: "${ev.text || ''}"`,
        tone: 'info',
        duration: 2600,
      });
      return 280;
    },

    DC_ACCUSE_WRONG: (ev, fx) => {
      fx.showToast({
        icon: '❌',
        text: `${ev.accuserName || 'Cảnh sát'} phá án sai và mất Huy hiệu! (${ev.wrongSinceLastClue || 0}/2 cho gợi ý mới)`,
        tone: 'danger',
        duration: 2200,
      });
      return 350;
    },

    DC_ACCUSE_TRAP: (ev, fx) => {
      fx.showToast({
        icon: '🦊',
        text: `Bẫy đáp án giả! ${ev.accuserName || 'Cảnh sát'} trúng bẫy Đồng phạm tinh ranh!`,
        tone: 'danger',
        duration: 2600,
      });
      return 450;
    },

    DC_ACCUSE_CORRECT: (ev, fx) => {
      fx.showToast({
        icon: '🎉',
        text: `${ev.accuserName || 'Cảnh sát'} PHÁ ÁN CHÍNH XÁC!`,
        tone: 'success',
        duration: 2400,
      });
      return 450;
    },

    DC_WITNESS_HUNT: (_ev, fx) => {
      fx.showToast({
        icon: '🎯',
        text: 'Sát thủ & Đồng phạm đang hội ý săn Nhân chứng!',
        tone: 'warn',
        duration: 2400,
      });
      return 400;
    },

    DC_CARD_PING: (ev, fx) => {
      fx.showToast({
        icon: '📍',
        text: `${ev.fromName || 'Cảnh sát'} chỉ vào [${ev.cardName || 'thẻ'}] của ${ev.targetName || ''}`,
        tone: 'info',
        duration: 1800,
      });
      return 120;
    },

    DC_GAME_OVER: (ev, fx) => {
      const label = ev.winnerTeam === 'POLICE' ? 'Phe Cảnh sát chiến thắng!' : 'Phe Sát thủ chiến thắng!';
      fx.showToast({
        icon: '🏆',
        text: label,
        tone: ev.winnerTeam === 'POLICE' ? 'success' : 'danger',
        duration: 2600,
      });
      return 450;
    },
  };

  const { BaseTableFX } = window.TableFX;

  class DeceptionFX extends BaseTableFX {
    constructor(opts = {}) {
      super({
        ...opts,
        storageKey: opts.storageKey || 'dc_fx_enabled',
      });
    }

    getHandlers() {
      return {
        ...super.getHandlers(),
        ...DC_EFFECT_HANDLERS,
      };
    }
  }

  window.DeceptionFX = {
    DeceptionFX,
    createFxController: (opts) => new DeceptionFX(opts),
    EFFECT_HANDLERS: DC_EFFECT_HANDLERS,
  };
})();
