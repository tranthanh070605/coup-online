(() => {
  'use strict';

  /**
   * WerewolfFX — Lớp con kế thừa BaseTableFX cho bàn tròn Ma Sói (Rừng Đêm & Bình Minh Lửa Trại).
   */

  const WW_REACTION_META = {
    TRUST: { icon: '👍', label: 'Tin Dân', color: '#10b981', tone: 'trust' },
    SUSPECT: { icon: '🐺', label: 'Nghi Sói', color: '#f97316', tone: 'suspect' },
    LYNCH: { icon: '🎯', label: 'Kêu gọi treo', color: '#ef4444', tone: 'lynch' },
  };

  const WW_EFFECT_HANDLERS = {
    SEAT_REACTION: (ev, fx) => {
      const meta = WW_REACTION_META[ev.reaction] || WW_REACTION_META.TRUST;
      fx.showSeatReaction(ev.fromId, ev.toId, {
        icon: meta.icon,
        label: meta.label,
        color: meta.color,
        tone: meta.tone,
        duration: 3400,
      });
      return 120;
    },

    WW_DEAL_ROLES: (ev, fx) => {
      const ids = Array.isArray(ev.playerIds) ? ev.playerIds : [];
      ids.forEach((pid, idx) => {
        fx.flyToken({
          from: 'center',
          to: pid,
          html: '<span>🎭</span>',
          className: 'fx-card',
          duration: 420,
          delay: idx * 60,
          arc: idx % 2 === 0 ? -30 : 30,
          rotate: idx % 2 === 0 ? -12 : 12,
        });
      });
      fx.showToast({ icon: '🎭', text: 'Quản trò đã chia vai bí mật!', tone: 'info', duration: 1150 });
      return Math.min(700, 220 + ids.length * 55);
    },

    WW_PHASE_NIGHT: (ev, fx) => {
      fx.showToast({
        icon: '🌙',
        text: `Đêm thứ ${ev.nightNumber || 1} buông xuống — cả làng đi ngủ...`,
        tone: 'info',
        duration: 1300,
      });
      return 340;
    },

    WW_WOLF_VOTE: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        fx.drawBeam({
          from: ev.fromId,
          to: ev.toId,
          color: '#ef4444',
          icon: ev.locked ? '🔒' : '🐺',
          style: ev.locked ? 'solid' : 'dashed',
          duration: 700,
          arc: -32,
        });
        fx.pulseSeat(ev.toId, 'fx-hit', 620);
      }
      return 200;
    },

    WW_GUARD_PROTECT: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        if (ev.fromId !== ev.toId) {
          fx.drawBeam({
            from: ev.fromId,
            to: ev.toId,
            color: '#38bdf8',
            icon: '🛡️',
            duration: 740,
          });
        }
        fx.pulseSeat(ev.toId, 'fx-shield', 820);
      }
      fx.showToast({
        icon: '🛡️',
        text: `Bạn đã bảo vệ ${fx.nameOf(ev.toId)} đêm nay`,
        tone: 'info',
        duration: 1200,
      });
      return 300;
    },

    WW_CURSE: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        fx.drawBeam({
          from: ev.fromId,
          to: ev.toId,
          color: '#dc2626',
          icon: '🩸',
          duration: 800,
        });
        fx.pulseSeat(ev.toId, 'fx-hit-heavy', 850);
      }
      fx.showToast({
        icon: '🩸',
        text: `Sói Nguyền đã nguyền ${fx.nameOf(ev.toId)} thành Ma Sói!`,
        tone: 'danger',
        duration: 1350,
      });
      return 380;
    },

    WW_WOLF_SEER_SCAN: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        fx.drawBeam({
          from: ev.fromId,
          to: ev.toId,
          color: '#f97316',
          icon: '👁️',
          style: 'dashed',
          duration: 780,
        });
        fx.pulseSeat(ev.toId, 'fx-scan', 780);
      }
      fx.showToast({
        icon: ev.roleIcon || '👁️',
        text: `${fx.nameOf(ev.toId)} là ${ev.roleName || ''}`,
        tone: 'warn',
        duration: 1450,
      });
      return 340;
    },

    WW_SEER_SCAN: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        fx.drawBeam({
          from: ev.fromId,
          to: ev.toId,
          color: '#a855f7',
          icon: '🔮',
          style: 'dashed',
          duration: 780,
        });
        fx.pulseSeat(ev.toId, ev.isWolf ? 'fx-hit' : 'fx-gain', 780);
      }
      fx.showToast({
        icon: '🔮',
        text: `${fx.nameOf(ev.toId)} thuộc ${ev.isWolf ? 'Phe Sói 🐺' : 'Phe Dân 🛡️'}`,
        tone: ev.isWolf ? 'danger' : 'success',
        duration: 1450,
      });
      return 340;
    },

    WW_WITCH_SAVE: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        fx.flyToken({
          from: ev.fromId,
          to: ev.toId,
          html: '💚',
          className: 'fx-icon-token',
          duration: 500,
          arc: -36,
        });
        fx.pulseSeat(ev.toId, 'fx-gain', 780);
      }
      fx.showToast({
        icon: '💚',
        text: `Đã dùng bình Cứu cho ${fx.nameOf(ev.toId)}`,
        tone: 'success',
        duration: 1200,
      });
      return 300;
    },

    WW_WITCH_POISON: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        fx.flyToken({
          from: ev.fromId,
          to: ev.toId,
          html: '☠️',
          className: 'fx-icon-token',
          duration: 500,
          arc: -36,
        });
        fx.pulseSeat(ev.toId, 'fx-hit-heavy', 820);
      }
      fx.showToast({
        icon: '☠️',
        text: `Đã dùng bình Độc lên ${fx.nameOf(ev.toId)}`,
        tone: 'danger',
        duration: 1250,
      });
      return 320;
    },

    WW_MUTE_CAST: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        if (ev.fromId !== ev.toId) {
          fx.drawBeam({
            from: ev.fromId,
            to: ev.toId,
            color: '#06b6d4',
            icon: '🤐',
            style: 'dashed',
            duration: 740,
          });
        }
        fx.pulseSeat(ev.toId, 'fx-shake', 720);
      }
      fx.showToast({
        icon: '🤐',
        text: `${fx.nameOf(ev.toId)} sẽ bị khóa miệng vào sáng mai`,
        tone: 'warn',
        duration: 1200,
      });
      return 300;
    },

    WW_CUPID_LINK: (ev, fx) => {
      if (ev.id1 && ev.id2) {
        fx.drawBeam({
          from: ev.id1,
          to: ev.id2,
          color: '#ec4899',
          icon: '💘',
          duration: 950,
          arc: -24,
        });
        fx.pulseSeat(ev.id1, 'fx-shield', 850);
        fx.pulseSeat(ev.id2, 'fx-shield', 850);
      }
      fx.showToast({
        icon: '💘',
        text: ev.crossFaction
          ? `Cặp Đôi khác phe: ${fx.nameOf(ev.id1)} ❤️ ${fx.nameOf(ev.id2)}!`
          : `Cặp Đôi đã kết duyên: ${fx.nameOf(ev.id1)} ❤️ ${fx.nameOf(ev.id2)}`,
        tone: 'warn',
        duration: 1650,
      });
      return 420;
    },

    WW_LOVER_HEARTBREAK: (ev, fx) => {
      if (ev.deadId) {
        if (ev.ofId) {
          fx.drawBeam({
            from: ev.ofId,
            to: ev.deadId,
            color: '#f43f5e',
            icon: '💔',
            style: 'dashed',
            duration: 850,
          });
        }
        fx.pulseSeat(ev.deadId, 'fx-hit-heavy', 920);
      }
      fx.showToast({
        icon: '💔',
        text: `${fx.nameOf(ev.deadId)} đã chết theo người yêu!`,
        tone: 'danger',
        duration: 1550,
      });
      return 450;
    },

    WW_DOPPEL_MARK: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        fx.drawBeam({
          from: ev.fromId,
          to: ev.toId,
          color: '#93c5fd',
          icon: '🪞',
          style: 'dashed',
          duration: 760,
        });
        fx.pulseSeat(ev.toId, 'fx-scan', 720);
      }
      fx.showToast({
        icon: '🪞',
        text: `Bạn đã chọn sao chép ${fx.nameOf(ev.toId)} nếu họ ngã xuống`,
        tone: 'info',
        duration: 1350,
      });
      return 320;
    },

    WW_DOPPEL_TRANSFORM: (ev, fx) => {
      if (ev.playerId) {
        fx.pulseSeat(ev.playerId, 'fx-shield', 950);
      }
      fx.showToast({
        icon: ev.roleIcon || '🪞',
        text: `Nhân Bản kích hoạt! Bạn đã biến thành ${ev.roleName || ''}`,
        tone: 'warn',
        duration: 1650,
      });
      return 420;
    },

    WW_SHAMAN_HEX: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        fx.drawBeam({
          from: ev.fromId,
          to: ev.toId,
          color: '#a855f7',
          icon: '🎭',
          style: 'dashed',
          duration: 760,
        });
        fx.pulseSeat(ev.toId, 'fx-scan', 720);
      }
      fx.showToast({
        icon: '🎭',
        text: `${fx.nameOf(ev.toId)} đã bị ếm bùa Sói đêm nay`,
        tone: 'warn',
        duration: 1300,
      });
      return 300;
    },

    WW_DETECTIVE_SCAN: (ev, fx) => {
      if (ev.id1 && ev.id2) {
        fx.drawBeam({
          from: ev.id1,
          to: ev.id2,
          color: ev.sameTeam ? '#10b981' : '#f59e0b',
          icon: '🕵️',
          style: 'dashed',
          duration: 850,
        });
        fx.pulseSeat(ev.id1, 'fx-scan', 750);
        fx.pulseSeat(ev.id2, 'fx-scan', 750);
      }
      fx.showToast({
        icon: '🕵️',
        text: `${fx.nameOf(ev.id1)} & ${fx.nameOf(ev.id2)}: ${ev.sameTeam ? 'Cùng phe ✅' : 'Khác phe ⚡'}`,
        tone: ev.sameTeam ? 'success' : 'warn',
        duration: 1550,
      });
      return 380;
    },

    WW_MEDIUM_SCAN: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        fx.drawBeam({
          from: ev.fromId,
          to: ev.toId,
          color: '#c084fc',
          icon: '🧙‍♀️',
          style: 'dashed',
          duration: 800,
        });
        fx.pulseSeat(ev.toId, 'fx-scan', 780);
      }
      fx.showToast({
        icon: ev.roleIcon || '🧙‍♀️',
        text: `Hồn ${fx.nameOf(ev.toId)} là ${ev.roleName || ''}`,
        tone: 'info',
        duration: 1550,
      });
      return 360;
    },

    WW_MAYOR_REVEAL: (ev, fx) => {
      if (ev.playerId) {
        fx.pulseSeat(ev.playerId, 'fx-shield', 950);
      }
      fx.showToast({
        icon: '👑',
        text: `${fx.nameOf(ev.playerId)} đã công khai là Trưởng Làng (phiếu x2)!`,
        tone: 'warn',
        duration: 1600,
      });
      return 420;
    },

    WW_SK_STAB: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        fx.drawBeam({
          from: ev.fromId,
          to: ev.toId,
          color: '#f43f5e',
          icon: '🔪',
          duration: 740,
        });
        fx.pulseSeat(ev.toId, 'fx-hit-heavy', 780);
      }
      fx.showToast({
        icon: '🔪',
        text: `Đã nhắm hạ sát ${fx.nameOf(ev.toId)} đêm nay`,
        tone: 'danger',
        duration: 1250,
      });
      return 300;
    },

    WW_ARSON_DOUSE: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        fx.flyToken({
          from: ev.fromId,
          to: ev.toId,
          html: '⛽',
          className: 'fx-icon-token',
          duration: 500,
          arc: -32,
        });
        fx.pulseSeat(ev.toId, 'fx-shake', 720);
      }
      fx.showToast({
        icon: '⛽',
        text: `Đã tưới xăng lên ${fx.nameOf(ev.toId)}`,
        tone: 'warn',
        duration: 1250,
      });
      return 300;
    },

    WW_ARSON_IGNITE: (ev, fx) => {
      const targets = Array.isArray(ev.targetIds) ? ev.targetIds : [];
      targets.forEach((tid, idx) => {
        fx.flyToken({
          from: ev.fromId || 'center',
          to: tid,
          html: '🔥',
          className: 'fx-icon-token',
          duration: 520,
          delay: idx * 70,
          arc: -36,
        });
        fx.pulseSeat(tid, 'fx-hit-heavy', 920);
      });
      fx.showToast({
        icon: '🔥',
        text: `Đã châm lửa thiêu rụi ${targets.length} mục tiêu dính xăng!`,
        tone: 'danger',
        duration: 1500,
      });
      return 420;
    },

    WW_DAWN_SUMMARY: (ev, fx) => {
      const deadIds = Array.isArray(ev.deadIds) ? ev.deadIds : [];
      deadIds.forEach((did, idx) => {
        fx.flyToken({
          from: 'center',
          to: did,
          html: '💀',
          className: 'fx-icon-token',
          duration: 520,
          delay: idx * 90,
          arc: -34,
        });
        fx.pulseSeat(did, 'fx-hit-heavy', 920);
      });
      if (ev.mutedId) {
        fx.drawBeam({
          from: 'center',
          to: ev.mutedId,
          color: '#06b6d4',
          icon: '🤐',
          style: 'dashed',
          duration: 780,
        });
        fx.pulseSeat(ev.mutedId, 'fx-shake', 740);
      }
      if (deadIds.length === 0) {
        fx.showToast({
          icon: '☀️',
          text: `Ngày ${ev.dayNumber || 1}: Đêm qua bình yên, không có ai chết!`,
          tone: 'success',
          duration: 1450,
        });
      } else {
        const names = deadIds.map((id) => fx.nameOf(id)).join(', ');
        fx.showToast({
          icon: '💀',
          text: `Ngày ${ev.dayNumber || 1}: ${names} đã tử nạn đêm qua!`,
          tone: 'danger',
          duration: 1550,
        });
      }
      return 480;
    },

    WW_HUNTER_SHOOT: (ev, fx) => {
      if (ev.fromId && ev.toId) {
        fx.drawBeam({
          from: ev.fromId,
          to: ev.toId,
          color: '#ef4444',
          icon: '🎯',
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
        fx.pulseSeat(ev.toId, 'fx-hit-heavy', 900);
      }
      fx.showToast({
        icon: '🎯',
        text: `Thợ săn ${fx.nameOf(ev.fromId)} nổ súng kéo theo ${fx.nameOf(ev.toId)}!`,
        tone: 'danger',
        duration: 1500,
      });
      return 500;
    },

    WW_DAY_VOTE: (ev, fx) => {
      if (ev.toId && ev.toId !== 'SKIP' && ev.fromId) {
        fx.drawBeam({
          from: ev.fromId,
          to: ev.toId,
          color: ev.locked ? '#ef4444' : '#f59e0b',
          icon: ev.locked ? '🔒' : '🗳️',
          style: ev.locked ? 'solid' : 'dashed',
          duration: 580,
          arc: -28,
        });
        fx.pulseSeat(ev.toId, 'fx-shake', 460);
      } else if (ev.toId === 'SKIP' && ev.locked && ev.fromId) {
        fx.pulseSeat(ev.fromId, 'fx-gain', 420);
      }
      return 140;
    },

    WW_LYNCH: (ev, fx) => {
      if (ev.victimId) {
        if (ev.isFool) {
          fx.pulseSeat(ev.victimId, 'fx-shield', 1000);
          fx.showToast({
            icon: '🤡',
            text: `Thằng Ngố (${fx.nameOf(ev.victimId)}) bị treo cổ và THẮNG NGAY!`,
            tone: 'warn',
            duration: 1650,
          });
        } else {
          fx.flyToken({
            from: 'center',
            to: ev.victimId,
            html: '🪢',
            className: 'fx-icon-token',
            duration: 540,
            arc: -36,
          });
          fx.pulseSeat(ev.victimId, 'fx-hit-heavy', 950);
          fx.showToast({
            icon: '🪢',
            text: `Dân làng đã treo cổ ${fx.nameOf(ev.victimId)}!`,
            tone: 'danger',
            duration: 1500,
          });
        }
      }
      return 520;
    },
  };

  const { BaseTableFX } = window.TableFX;

  class WerewolfFX extends BaseTableFX {
    constructor(opts = {}) {
      super({
        ...opts,
        storageKey: opts.storageKey || 'ww_fx_enabled',
      });
    }

    getHandlers() {
      return {
        ...super.getHandlers(),
        ...WW_EFFECT_HANDLERS,
      };
    }
  }

  window.WerewolfFX = {
    WerewolfFX,
    createFxController: (opts) => new WerewolfFX(opts),
    EFFECT_HANDLERS: WW_EFFECT_HANDLERS,
    WW_REACTION_META,
  };
})();
