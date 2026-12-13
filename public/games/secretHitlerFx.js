(() => {
  'use strict';

  /**
   * SecretHitlerFX — Lớp con kế thừa BaseTableFX cho bàn tròn Nghị trường Secret Hitler.
   * Sử dụng rootEl (#sh-stage-shell) để hiệu ứng bay xuyên suốt giữa dải 2 Bảng Chính sách và Bàn tròn.
   */

  const SH_EFFECT_HANDLERS = {
    DEAL_ROLES: (ev, fx) => {
      const ids = Array.isArray(ev.playerIds) ? ev.playerIds : [];
      ids.forEach((pid, idx) => {
        fx.flyToken({
          from: 'center',
          to: pid,
          html: '<span>🎭</span>',
          className: 'fx-policy-card back',
          duration: 420,
          delay: idx * 65,
          arc: idx % 2 === 0 ? -30 : 30,
          rotate: idx % 2 === 0 ? -12 : 12,
        });
      });
      fx.showToast({ icon: '🎭', text: 'Đã chia vai trò bí mật!', tone: 'info', duration: 1100 });
      return Math.min(700, 220 + ids.length * 60);
    },

    PRESIDENT_SELECT: (ev, fx) => {
      if (ev.presidentId) {
        fx.pulseSeat(ev.presidentId, 'fx-shield', 800);
        fx.showToast({
          icon: '👑',
          text: `${fx.nameOf(ev.presidentId)} giữ thẻ Tổng thống đầu tiên!`,
          tone: 'warn',
          duration: 1300,
        });
      }
      return 380;
    },

    NOMINATE: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        fx.drawBeam({
          from: ev.fromId,
          to: ev.toId,
          color: '#eab308',
          icon: '📜',
          style: 'dashed',
          duration: 740,
        });
        fx.flyToken({
          from: ev.fromId,
          to: ev.toId,
          html: '📜',
          className: 'fx-icon-token',
          duration: 460,
          arc: -28,
        });
        fx.pulseSeat(ev.toId, 'fx-gain', 620);
      }
      fx.showToast({
        icon: '📜',
        text: `${fx.nameOf(ev.fromId)} đề cử ${fx.nameOf(ev.toId)} làm Thủ tướng`,
        tone: 'warn',
        duration: 1200,
      });
      return 420;
    },

    VOTE_REVEAL: (ev, fx) => {
      const votes = ev.votes || {};
      Object.entries(votes).forEach(([pid, choice]) => {
        fx.pulseSeat(pid, choice === 'JA' ? 'fx-gain' : 'fx-hit', 680);
      });
      fx.showToast({
        icon: ev.passed ? '✅' : '❌',
        text: ev.passed
          ? `Chính phủ ĐẮC CỬ! (${ev.jaCount} JA — ${ev.neinCount} NEIN)`
          : `Bầu cử THẤT BẠI! (${ev.jaCount} JA — ${ev.neinCount} NEIN)`,
        tone: ev.passed ? 'success' : 'danger',
        duration: 1350,
      });
      return 460;
    },

    LEG_DRAW: (ev, fx) => {
      if (ev.toId) {
        fx.flyBatch({
          from: 'sh-draw',
          to: ev.toId,
          count: ev.count || 3,
          kind: 'card',
          cardClass: 'fx-policy-card back',
          html: '<span>📜</span>',
          stagger: 95,
          duration: 460,
          arc: -36,
        });
        fx.pulseSeat(ev.toId, 'fx-gain', 600);
      }
      return 420;
    },

    LEG_PASS: (ev, fx) => {
      if (ev.fromId) {
        fx.flyBatch({
          from: ev.fromId,
          to: 'sh-discard',
          count: 1,
          kind: 'card',
          cardClass: 'fx-policy-card back',
          html: '<span>📜</span>',
          duration: 420,
          arc: 28,
        });
      }
      if (ev.fromId && ev.toId) {
        fx.flyBatch({
          from: ev.fromId,
          to: ev.toId,
          count: ev.count || 2,
          kind: 'card',
          cardClass: 'fx-policy-card back',
          html: '<span>📜</span>',
          stagger: 100,
          duration: 480,
          arc: -38,
        });
        fx.pulseSeat(ev.toId, 'fx-gain', 620);
      }
      return 440;
    },

    POLICY_ENACT: (ev, fx) => {
      const isLib = ev.policy === 'LIBERAL';
      const targetAnchor = `${isLib ? 'sh-lib' : 'sh-fas'}-${ev.slotIndex || 1}`;
      if (ev.fromId) {
        fx.flyToken({
          from: ev.fromId,
          to: 'sh-discard',
          html: '<span>📜</span>',
          className: 'fx-policy-card back',
          duration: 380,
          arc: 24,
        });
      }
      fx.flyToken({
        from: ev.fromId || 'center',
        to: targetAnchor,
        html: `<span>${isLib ? '🕊️' : '🦅'}</span>`,
        className: `fx-policy-card ${isLib ? 'liberal' : 'fascist'}`,
        duration: 580,
        arc: -44,
        rotate: isLib ? -8 : 8,
      });
      fx.pulseSeat(targetAnchor, isLib ? 'fx-scan' : 'fx-hit', 750);
      fx.showToast({
        icon: isLib ? '🕊️' : '🦅',
        text: isLib
          ? `Ban hành Chính sách TỰ DO (${ev.slotIndex}/5)!`
          : `Ban hành Chính sách PHÁT XÍT (${ev.slotIndex}/6)!`,
        tone: isLib ? 'info' : 'danger',
        duration: 1400,
      });
      return 520;
    },

    CHAOS_POLICY: (ev, fx) => {
      const isLib = ev.policy === 'LIBERAL';
      const targetAnchor = `${isLib ? 'sh-lib' : 'sh-fas'}-${ev.slotIndex || 1}`;
      fx.flyToken({
        from: 'sh-draw',
        to: targetAnchor,
        html: `<span>${isLib ? '🕊️' : '🦅'}</span>`,
        className: `fx-policy-card ${isLib ? 'liberal' : 'fascist'}`,
        duration: 600,
        arc: -46,
      });
      fx.pulseSeat(targetAnchor, 'fx-shake', 800);
      fx.showToast({
        icon: '🔥',
        text: `HỖN LOẠN! Dân chúng tự lật Chính sách ${isLib ? 'TỰ DO' : 'PHÁT XÍT'}!`,
        tone: 'warn',
        duration: 1500,
      });
      return 520;
    },

    VETO_PROPOSE: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        fx.drawBeam({
          from: ev.fromId,
          to: ev.toId,
          color: '#f59e0b',
          icon: '⛔',
          style: 'dashed',
          duration: 720,
        });
        fx.pulseSeat(ev.toId, 'fx-shake', 600);
      }
      fx.showToast({
        icon: '⛔',
        text: `${fx.nameOf(ev.fromId)} đề xuất Phủ quyết (Veto)!`,
        tone: 'warn',
        duration: 1250,
      });
      return 380;
    },

    VETO_DECIDE: (ev, fx) => {
      if (ev.approved) {
        fx.flyBatch({
          from: ev.toId || ev.fromId || 'center',
          to: 'sh-discard',
          count: ev.discardCount || 2,
          kind: 'card',
          cardClass: 'fx-policy-card back',
          html: '<span>📜</span>',
          stagger: 100,
          duration: 460,
        });
        fx.showToast({
          icon: '⛔',
          text: 'Tổng thống ĐỒNG Ý Phủ quyết — bỏ cả 2 lá!',
          tone: 'warn',
          duration: 1300,
        });
      } else {
        if (ev.fromId && ev.toId) {
          fx.drawBeam({
            from: ev.fromId,
            to: ev.toId,
            color: '#ef4444',
            icon: '❌',
            duration: 680,
          });
          fx.pulseSeat(ev.toId, 'fx-hit', 620);
        }
        fx.showToast({
          icon: '❌',
          text: 'Tổng thống TỪ CHỐI Phủ quyết!',
          tone: 'danger',
          duration: 1250,
        });
      }
      return 420;
    },

    EXEC_PEEK: (ev, fx) => {
      if (ev.toId) {
        fx.flyBatch({
          from: 'sh-draw',
          to: ev.toId,
          count: ev.count || 3,
          kind: 'card',
          cardClass: 'fx-policy-card back',
          html: '<span>👁️</span>',
          stagger: 90,
          duration: 460,
        });
        fx.pulseSeat(ev.toId, 'fx-scan', 720);
      }
      fx.showToast({
        icon: '👁️',
        text: `${fx.nameOf(ev.toId)} đang xem trước 3 Chính sách`,
        tone: 'info',
        duration: 1250,
      });
      return 400;
    },

    EXEC_INVESTIGATE: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        fx.drawBeam({
          from: ev.fromId,
          to: ev.toId,
          color: '#06b6d4',
          icon: '🔍',
          style: 'dashed',
          duration: 780,
        });
        fx.pulseSeat(ev.toId, 'fx-scan', 780);
      }
      fx.showToast({
        icon: '🔍',
        text: `${fx.nameOf(ev.fromId)} điều tra Thẻ Phe của ${fx.nameOf(ev.toId)}`,
        tone: 'info',
        duration: 1300,
      });
      return 440;
    },

    EXEC_SPECIAL_ELECTION: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        fx.drawBeam({
          from: ev.fromId,
          to: ev.toId,
          color: '#eab308',
          icon: '🎖️',
          duration: 760,
        });
        fx.flyToken({
          from: ev.fromId,
          to: ev.toId,
          html: '🎖️',
          className: 'fx-icon-token',
          duration: 480,
          arc: -30,
        });
        fx.pulseSeat(ev.toId, 'fx-shield', 800);
      }
      fx.showToast({
        icon: '🎖️',
        text: `${fx.nameOf(ev.toId)} được chỉ định Bầu cử đặc biệt!`,
        tone: 'warn',
        duration: 1350,
      });
      return 450;
    },

    EXEC_KILL: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        fx.drawBeam({
          from: ev.fromId,
          to: ev.toId,
          color: '#ef4444',
          icon: '🔫',
          duration: 820,
        });
        fx.flyToken({
          from: ev.fromId,
          to: ev.toId,
          html: '💥',
          className: 'fx-icon-token',
          duration: 460,
          arc: -20,
        });
        fx.pulseSeat(ev.toId, 'fx-hit-heavy', 860);
      }
      fx.showToast({
        icon: '🔫',
        text: ev.killedHitler
          ? `${fx.nameOf(ev.fromId)} đã bắn hạ Secret Hitler (${fx.nameOf(ev.toId)})!`
          : `${fx.nameOf(ev.fromId)} đã hành hình ${fx.nameOf(ev.toId)}!`,
        tone: ev.killedHitler ? 'success' : 'danger',
        duration: 1500,
      });
      return 520;
    },
  };

  const { BaseTableFX } = window.TableFX;

  class SecretHitlerFX extends BaseTableFX {
    constructor(opts = {}) {
      super({
        ...opts,
        storageKey: opts.storageKey || 'sh_fx_enabled',
      });
    }

    getHandlers() {
      return {
        ...super.getHandlers(),
        ...SH_EFFECT_HANDLERS,
      };
    }
  }

  window.SecretHitlerFX = {
    SecretHitlerFX,
    createFxController: (opts) => new SecretHitlerFX(opts),
    EFFECT_HANDLERS: SH_EFFECT_HANDLERS,
  };
})();
