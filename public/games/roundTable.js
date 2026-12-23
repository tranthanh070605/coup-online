(() => {
  'use strict';

  /**
   * Shared Round-Table layout & geometry utilities for 2-10 players (1-9 opponents).
   * Seat 0 is always the local player anchored at 6 o'clock (bottom);
   * opponents are ordered clockwise starting from the next seat.
   */
  const SEAT_ANGLE_PRESETS = {
    1: [270],
    2: [215, 325],
    3: [180, 270, 360],
    4: [162, 234, 306, 378],
    5: [154, 212, 270, 328, 386],
    6: [148, 197, 246, 294, 343, 392],
    7: [142, 185, 227, 270, 313, 355, 398],
    8: [136, 174, 212, 251, 289, 328, 366, 404],
    9: [132, 166, 201, 235, 270, 305, 339, 374, 408],
    10: [128, 160, 191, 223, 254, 286, 317, 349, 380, 412],
    11: [126, 155, 184, 212, 241, 270, 299, 328, 356, 385, 414],
  };

  function computeSeatPositions(opponentCount, opts = {}) {
    const count = Math.max(1, Math.min(11, Number(opponentCount) || 1));
    const angles = SEAT_ANGLE_PRESETS[count] || SEAT_ANGLE_PRESETS[11];
    const cx = opts.cx ?? 50;
    const cy = opts.cy ?? 48;
    const rx = opts.rx ?? 42.5;
    const ry = opts.ry ?? 39;

    return angles.map((deg) => {
      const rad = (deg * Math.PI) / 180;
      return {
        xPct: +(cx + rx * Math.cos(rad)).toFixed(2),
        yPct: +(cy + ry * Math.sin(rad)).toFixed(2),
      };
    });
  }

  function getOrderedOpponents(players, myPlayerId) {
    if (!Array.isArray(players) || players.length === 0) return [];
    const myIdx = players.findIndex((p) => p.id === myPlayerId);
    if (myIdx === -1) return players.filter((p) => !p.isSelf);
    const ordered = [];
    for (let offset = 1; offset < players.length; offset += 1) {
      ordered.push(players[(myIdx + offset) % players.length]);
    }
    return ordered;
  }

  function formatCountdown(remainingMs) {
    const clamped = Math.max(0, remainingMs);
    if (clamped >= 60000) {
      const totalSec = Math.ceil(clamped / 1000);
      const mins = Math.floor(totalSec / 60);
      const secs = String(totalSec % 60).padStart(2, '0');
      return `${mins}:${secs}`;
    }
    return `${(clamped / 1000).toFixed(1)}s`;
  }

  window.RoundTable = {
    SEAT_ANGLE_PRESETS,
    computeSeatPositions,
    getOrderedOpponents,
    formatCountdown,
  };
})();
