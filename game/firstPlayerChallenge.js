'use strict';

const FIRST_PLAYER_TIMERS_MS = Object.freeze({
  PICK: 15000,
  RESULT: 4500,
});

const EPS = 1e-9;

const FIRST_PLAYER_QUESTIONS = Object.freeze([
  Object.freeze({
    id: 'MAX_UNIQUE',
    icon: '🔝',
    title: 'Lớn nhất không trùng (0–9)',
    shortRule: 'Số lớn nhất và duy nhất (không trùng ai) thắng.',
    detailRule: 'Chọn 1 số từ 0–9. Ai chọn số LỚN NHẤT và KHÔNG TRÙNG với ai khác sẽ thắng!',
    minPlayers: 2,
  }),
  Object.freeze({
    id: 'MIN_UNIQUE',
    icon: '🔻',
    title: 'Nhỏ nhất không trùng (0–9)',
    shortRule: 'Số nhỏ nhất và duy nhất (không trùng ai) thắng.',
    detailRule: 'Chọn 1 số từ 0–9. Ai chọn số NHỎ NHẤT và KHÔNG TRÙNG với ai khác sẽ thắng!',
    minPlayers: 2,
  }),
  Object.freeze({
    id: 'SECOND_HIGHEST_UNIQUE',
    icon: '🥈',
    title: 'Người về nhì (0–9)',
    shortRule: 'Loại số trùng & số lớn nhất; số lớn thứ hai không trùng thắng.',
    detailRule:
      'Chọn 1 số từ 0–9. Loại hết các số bị trùng, loại luôn số lớn nhất — người giữ số lớn THỨ HAI (không trùng) sẽ thắng!',
    minPlayers: 2,
  }),
  Object.freeze({
    id: 'TWO_THIRDS_AVG',
    icon: '🎯',
    title: 'Sát 2/3 trung bình nhất (0–9)',
    shortRule: 'Số gần (Trung bình cả bàn × 2/3) nhất thắng.',
    detailRule:
      'Chọn 1 số từ 0–9. Hết giờ máy tính (Trung bình cộng cả bàn) × 2/3 — ai chọn số gần mốc đó nhất thắng!',
    minPlayers: 2,
  }),
  Object.freeze({
    id: 'NEAREST_AVG',
    icon: '⚖️',
    title: 'Gần trung bình cả bàn nhất (0–9)',
    shortRule: 'Số gần trung bình cộng cả bàn nhất thắng.',
    detailRule:
      'Chọn 1 số từ 0–9. Ai chọn số gần Trung bình cộng của cả bàn nhất sẽ thắng!',
    minPlayers: 3,
  }),
  Object.freeze({
    id: 'FARTHEST_AVG_UNIQUE',
    icon: '💥',
    title: 'Xa trung bình nhất & không trùng (0–9)',
    shortRule: 'Số lệch xa trung bình nhất và không trùng ai thắng.',
    detailRule:
      'Chọn 1 số từ 0–9. Ai chọn số lệch XA trung bình cả bàn nhất và KHÔNG TRÙNG ai sẽ thắng!',
    minPlayers: 3,
  }),
  Object.freeze({
    id: 'EVEN_MAX_ODD_MIN',
    icon: '🔄',
    title: 'Chẵn Lớn – Lẻ Nhỏ (0–9)',
    shortRule: 'Tổng chẵn → lớn nhất không trùng; tổng lẻ → nhỏ nhất không trùng.',
    detailRule:
      'Cộng tất cả số cả bàn chọn: Tổng CHẴN → số LỚN NHẤT không trùng thắng; Tổng LẺ → số NHỎ NHẤT không trùng thắng!',
    minPlayers: 2,
  }),
  Object.freeze({
    id: 'SECRET_LAST_DIGIT',
    icon: '🎲',
    title: 'Đuôi tổng bí mật (0–9)',
    shortRule: 'Lấy chữ số hàng đơn vị của tổng cả bàn; gần nhất thắng.',
    detailRule:
      'Cộng tất cả số cả bàn chọn rồi lấy chữ số hàng đơn vị (VD tổng 27 → 7). Ai chọn đúng hoặc gần số đó nhất thắng!',
    minPlayers: 2,
  }),
]);

function getEligibleQuestions(playerCount) {
  const n = Math.max(2, Number(playerCount) || 2);
  return FIRST_PLAYER_QUESTIONS.filter((q) => n >= q.minPlayers);
}

function pickRandomQuestion(playerCount, forcedQuestionId = null) {
  if (forcedQuestionId) {
    const forced = FIRST_PLAYER_QUESTIONS.find((q) => q.id === forcedQuestionId);
    if (forced) return forced;
  }
  const eligible = getEligibleQuestions(playerCount);
  const idx = Math.floor(Math.random() * eligible.length);
  return eligible[idx] || FIRST_PLAYER_QUESTIONS[0];
}

function createChallengeState(players, { startedAt = Date.now(), forcedQuestionId = null } = {}) {
  const q = pickRandomQuestion(Array.isArray(players) ? players.length : 2, forcedQuestionId);
  return {
    questionId: q.id,
    question: {
      id: q.id,
      icon: q.icon,
      title: q.title,
      shortRule: q.shortRule,
      detailRule: q.detailRule,
    },
    startedAt,
    orderSeq: 0,
    picks: {},
    result: null,
  };
}

function submitPick(challenge, playerId, rawNumber, validPlayerIds, now = Date.now()) {
  if (!challenge) {
    return { ok: false, error: 'Hiện không ở pha chọn số.' };
  }
  if (!Array.isArray(validPlayerIds) || !validPlayerIds.includes(playerId)) {
    return { ok: false, error: 'Bạn không thuộc danh sách người chơi ván này.' };
  }
  if (challenge.picks[playerId]) {
    return { ok: false, error: 'Bạn đã chọn số rồi.' };
  }
  if (
    rawNumber === null ||
    rawNumber === undefined ||
    rawNumber === '' ||
    typeof rawNumber === 'boolean'
  ) {
    return { ok: false, error: 'Số chọn phải là số nguyên từ 0 đến 9.' };
  }

  const number = Number(rawNumber);
  if (!Number.isInteger(number) || number < 0 || number > 9) {
    return { ok: false, error: 'Số chọn phải là số nguyên từ 0 đến 9.' };
  }

  challenge.orderSeq += 1;
  challenge.picks[playerId] = {
    number,
    submittedAt: now,
    elapsedMs: Math.max(0, now - challenge.startedAt),
    order: challenge.orderSeq,
  };

  const allPicked = validPlayerIds.every((id) => Boolean(challenge.picks[id]));
  return { ok: true, allPicked };
}

function compareSpeed(a, b) {
  if (a.submittedAt !== b.submittedAt) return a.submittedAt - b.submittedAt;
  return a.order - b.order;
}

function formatNum(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function resolveChallenge(challenge, players) {
  const list = Array.isArray(players) ? players : [];
  if (list.length === 0) {
    return {
      winnerId: null,
      winnerName: '',
      winnerIndex: 0,
      tieBrokenBySpeed: false,
      fallbackReason: 'NO_PICKS',
      formulaText: '',
      summaryText: '',
      metrics: { sum: 0, avg: null, target: null, isEven: null },
      entries: [],
    };
  }

  const submitted = [];
  list.forEach((p, idx) => {
    const pick = challenge && challenge.picks ? challenge.picks[p.id] : null;
    if (pick) {
      submitted.push({
        playerId: p.id,
        playerName: p.name,
        playerIndex: idx,
        number: pick.number,
        submittedAt: pick.submittedAt,
        elapsedMs: pick.elapsedMs,
        order: pick.order,
        isUnique: false,
        diff: null,
        eliminatedReason: null,
      });
    }
  });

  if (submitted.length === 0) {
    const winnerIndex = Math.floor(Math.random() * list.length);
    const winner = list[winnerIndex];
    return {
      winnerId: winner.id,
      winnerName: winner.name,
      winnerIndex,
      tieBrokenBySpeed: false,
      fallbackReason: 'NO_PICKS',
      formulaText: 'Không có người chơi nào chọn số trong 15 giây.',
      summaryText: `⏰ Không ai kịp chọn số! Hệ thống chọn ngẫu nhiên ${winner.name}.`,
      metrics: { sum: 0, avg: null, target: null, isEven: null },
      entries: list.map((p, idx) => ({
        playerId: p.id,
        playerName: p.name,
        number: null,
        elapsedMs: null,
        isWinner: idx === winnerIndex,
        isUnique: false,
        diff: null,
        eliminatedReason: idx === winnerIndex ? null : 'Không chọn',
        statusTag: idx === winnerIndex ? '🎲 Ngẫu nhiên' : '⏰ Không chọn',
      })),
    };
  }

  const freq = {};
  let sum = 0;
  for (const s of submitted) {
    freq[s.number] = (freq[s.number] || 0) + 1;
    sum += s.number;
  }
  for (const s of submitted) {
    s.isUnique = freq[s.number] === 1;
  }

  const uniques = submitted.filter((s) => s.isUnique);
  const avg = sum / submitted.length;
  const isEven = sum % 2 === 0;
  const qId = challenge.questionId;

  let winner = null;
  let ranked = [];
  let tieBrokenBySpeed = false;
  let fallbackReason = null;
  let target = null;
  let formulaText = '';
  let summaryText = '';

  const fallbackFastest = (reasonCode) => {
    fallbackReason = reasonCode;
    ranked = submitted.slice().sort(compareSpeed);
    winner = ranked[0];
    tieBrokenBySpeed = ranked.length > 1;
    for (const s of submitted) {
      if (!s.isUnique && !s.eliminatedReason) {
        s.eliminatedReason = 'Trùng số';
      }
    }
  };

  if (qId === 'MAX_UNIQUE') {
    if (uniques.length > 0) {
      ranked = uniques.slice().sort((a, b) => (b.number !== a.number ? b.number - a.number : compareSpeed(a, b)));
      winner = ranked[0];
      for (const s of submitted) {
        if (!s.isUnique) s.eliminatedReason = 'Trùng số';
      }
      formulaText = `Các số không trùng: ${ranked.map((s) => s.number).join(', ')} → lớn nhất là ${winner.number}.`;
      summaryText = `🔝 ${winner.playerName} thắng với số lớn nhất không trùng: ${winner.number}!`;
    } else {
      fallbackFastest('ALL_DUPLICATE');
      formulaText = 'Tất cả số đều bị trùng nhau! Xét tốc độ bấm nhanh nhất.';
      summaryText = `⚡ Tất cả đều trùng số! ${winner.playerName} bấm nhanh nhất (${(winner.elapsedMs / 1000).toFixed(2)}s) nên thắng!`;
    }
  } else if (qId === 'MIN_UNIQUE') {
    if (uniques.length > 0) {
      ranked = uniques.slice().sort((a, b) => (a.number !== b.number ? a.number - b.number : compareSpeed(a, b)));
      winner = ranked[0];
      for (const s of submitted) {
        if (!s.isUnique) s.eliminatedReason = 'Trùng số';
      }
      formulaText = `Các số không trùng: ${ranked.map((s) => s.number).join(', ')} → nhỏ nhất là ${winner.number}.`;
      summaryText = `🔻 ${winner.playerName} thắng với số nhỏ nhất không trùng: ${winner.number}!`;
    } else {
      fallbackFastest('ALL_DUPLICATE');
      formulaText = 'Tất cả số đều bị trùng nhau! Xét tốc độ bấm nhanh nhất.';
      summaryText = `⚡ Tất cả đều trùng số! ${winner.playerName} bấm nhanh nhất (${(winner.elapsedMs / 1000).toFixed(2)}s) nên thắng!`;
    }
  } else if (qId === 'SECOND_HIGHEST_UNIQUE') {
    if (uniques.length >= 2) {
      const desc = uniques.slice().sort((a, b) => (b.number !== a.number ? b.number - a.number : compareSpeed(a, b)));
      desc[0].eliminatedReason = 'Số lớn nhất (bị loại)';
      winner = desc[1];
      ranked = [winner, ...desc.slice(2), desc[0]];
      for (const s of submitted) {
        if (!s.isUnique) s.eliminatedReason = 'Trùng số';
      }
      formulaText = `Không trùng: ${desc.map((s) => s.number).join(', ')} → loại ${desc[0].number}, về nhì là ${winner.number}.`;
      summaryText = `🥈 ${winner.playerName} về nhì chuẩn bài với số ${winner.number} (loại ${desc[0].playerName} chọn ${desc[0].number})!`;
    } else if (uniques.length === 1) {
      winner = uniques[0];
      ranked = [winner];
      for (const s of submitted) {
        if (!s.isUnique) s.eliminatedReason = 'Trùng số';
      }
      formulaText = `Chỉ có duy nhất 1 số không trùng (${winner.number}), không có số thứ hai để về nhì.`;
      summaryText = `🥈 Chỉ có ${winner.playerName} (${winner.number}) không trùng nên thắng luôn!`;
    } else {
      fallbackFastest('ALL_DUPLICATE');
      formulaText = 'Tất cả số đều bị trùng nhau! Xét tốc độ bấm nhanh nhất.';
      summaryText = `⚡ Tất cả đều trùng số! ${winner.playerName} bấm nhanh nhất (${(winner.elapsedMs / 1000).toFixed(2)}s) nên thắng!`;
    }
  } else if (qId === 'TWO_THIRDS_AVG') {
    target = avg * (2 / 3);
    for (const s of submitted) {
      s.diff = Math.abs(s.number - target);
    }
    ranked = submitted.slice().sort((a, b) => {
      if (Math.abs(a.diff - b.diff) > EPS) return a.diff - b.diff;
      return compareSpeed(a, b);
    });
    winner = ranked[0];
    tieBrokenBySpeed = ranked.length > 1 && Math.abs(ranked[1].diff - winner.diff) <= EPS;
    formulaText = `Trung bình = ${formatNum(avg)} → Mốc 2/3 = ${formatNum(target)}. ${winner.playerName} chọn ${winner.number} (lệch ${formatNum(winner.diff)}).`;
    summaryText = tieBrokenBySpeed
      ? `🎯 Hòa sát mốc ${formatNum(target)}! ${winner.playerName} (${winner.number}) bấm nhanh hơn nên thắng!`
      : `🎯 ${winner.playerName} đoán sát mốc 2/3 (${formatNum(target)}) nhất với số ${winner.number}!`;
  } else if (qId === 'NEAREST_AVG') {
    target = avg;
    for (const s of submitted) {
      s.diff = Math.abs(s.number - target);
    }
    ranked = submitted.slice().sort((a, b) => {
      if (Math.abs(a.diff - b.diff) > EPS) return a.diff - b.diff;
      return compareSpeed(a, b);
    });
    winner = ranked[0];
    tieBrokenBySpeed = ranked.length > 1 && Math.abs(ranked[1].diff - winner.diff) <= EPS;
    formulaText = `Trung bình cả bàn = ${formatNum(avg)}. ${winner.playerName} chọn ${winner.number} (lệch ${formatNum(winner.diff)}).`;
    summaryText = tieBrokenBySpeed
      ? `⚖️ Hòa sát trung bình ${formatNum(avg)}! ${winner.playerName} (${winner.number}) bấm nhanh hơn nên thắng!`
      : `⚖️ ${winner.playerName} bám sát trung bình bàn (${formatNum(avg)}) nhất với số ${winner.number}!`;
  } else if (qId === 'FARTHEST_AVG_UNIQUE') {
    target = avg;
    for (const s of submitted) {
      s.diff = Math.abs(s.number - avg);
    }
    if (uniques.length > 0) {
      ranked = uniques.slice().sort((a, b) => {
        if (Math.abs(a.diff - b.diff) > EPS) return b.diff - a.diff;
        return compareSpeed(a, b);
      });
      winner = ranked[0];
      tieBrokenBySpeed = ranked.length > 1 && Math.abs(ranked[1].diff - winner.diff) <= EPS;
      for (const s of submitted) {
        if (!s.isUnique) s.eliminatedReason = 'Trùng số';
      }
      formulaText = `Trung bình = ${formatNum(avg)}. ${winner.playerName} chọn ${winner.number} (lệch xa nhất: ${formatNum(winner.diff)}, không trùng).`;
      summaryText = tieBrokenBySpeed
        ? `💥 Hòa độ lệch xa (${formatNum(winner.diff)})! ${winner.playerName} (${winner.number}) bấm nhanh hơn nên thắng!`
        : `💥 ${winner.playerName} đi ngược số đông thành công với số ${winner.number} (lệch ${formatNum(winner.diff)})!`;
    } else {
      fallbackFastest('ALL_DUPLICATE');
      formulaText = `Trung bình = ${formatNum(avg)}, nhưng tất cả số đều trùng nhau! Xét tốc độ bấm nhanh nhất.`;
      summaryText = `⚡ Tất cả đều trùng số! ${winner.playerName} bấm nhanh nhất (${(winner.elapsedMs / 1000).toFixed(2)}s) nên thắng!`;
    }
  } else if (qId === 'EVEN_MAX_ODD_MIN') {
    const modeLabel = isEven ? 'CHẴN → LỚN NHẤT' : 'LẺ → NHỎ NHẤT';
    if (uniques.length > 0) {
      ranked = uniques.slice().sort((a, b) => {
        const cmp = isEven ? b.number - a.number : a.number - b.number;
        return cmp !== 0 ? cmp : compareSpeed(a, b);
      });
      winner = ranked[0];
      for (const s of submitted) {
        if (!s.isUnique) s.eliminatedReason = 'Trùng số';
      }
      formulaText = `Tổng cả bàn = ${sum} (${modeLabel} không trùng). ${winner.playerName} chọn ${winner.number}.`;
      summaryText = `🔄 Tổng là ${sum} (${isEven ? 'Chẵn' : 'Lẻ'})! ${winner.playerName} thắng với số ${winner.number}!`;
    } else {
      fallbackFastest('ALL_DUPLICATE');
      formulaText = `Tổng cả bàn = ${sum} (${modeLabel}), nhưng tất cả số đều trùng! Xét tốc độ bấm nhanh nhất.`;
      summaryText = `⚡ Tổng là ${sum} nhưng tất cả đều trùng số! ${winner.playerName} nhanh nhất nên thắng!`;
    }
  } else if (qId === 'SECRET_LAST_DIGIT') {
    target = sum % 10;
    for (const s of submitted) {
      s.diff = Math.abs(s.number - target);
    }
    ranked = submitted.slice().sort((a, b) => {
      if (a.diff !== b.diff) return a.diff - b.diff;
      return compareSpeed(a, b);
    });
    winner = ranked[0];
    tieBrokenBySpeed = ranked.length > 1 && ranked[1].diff === winner.diff;
    formulaText = `Tổng cả bàn = ${sum} → Đuôi bí mật = ${target}. ${winner.playerName} chọn ${winner.number} (lệch ${winner.diff}).`;
    summaryText = tieBrokenBySpeed
      ? `🎲 Đuôi tổng là ${target} — Hòa khoảng cách! ${winner.playerName} (${winner.number}) bấm nhanh hơn nên thắng!`
      : `🎲 Đuôi tổng bí mật là ${target}! ${winner.playerName} thắng với số ${winner.number}!`;
  }

  // Order entries: winner first, remaining ranked contenders, eliminated submitted, then non-pickers
  const placed = new Set();
  const orderedSubmitted = [];
  for (const s of ranked) {
    if (!placed.has(s.playerId)) {
      placed.add(s.playerId);
      orderedSubmitted.push(s);
    }
  }
  for (const s of submitted) {
    if (!placed.has(s.playerId)) {
      placed.add(s.playerId);
      orderedSubmitted.push(s);
    }
  }

  const entries = orderedSubmitted.map((s) => {
    const isWin = s.playerId === winner.playerId;
    let statusTag = '';
    if (isWin) {
      statusTag = tieBrokenBySpeed ? '🏆 Thắng (Nhanh hơn)' : '🏆 Thắng';
    } else if (s.eliminatedReason === 'Trùng số') {
      statusTag = '❌ Trùng số';
    } else if (s.eliminatedReason) {
      statusTag = `🚫 ${s.eliminatedReason}`;
    } else if (s.diff !== null && s.diff !== undefined) {
      statusTag = `Lệch ${formatNum(s.diff)}`;
    } else {
      statusTag = 'Hợp lệ';
    }

    return {
      playerId: s.playerId,
      playerName: s.playerName,
      number: s.number,
      elapsedMs: s.elapsedMs,
      isWinner: isWin,
      isUnique: s.isUnique,
      diff: s.diff,
      eliminatedReason: s.eliminatedReason,
      statusTag,
    };
  });

  list.forEach((p) => {
    if (!placed.has(p.id)) {
      entries.push({
        playerId: p.id,
        playerName: p.name,
        number: null,
        elapsedMs: null,
        isWinner: false,
        isUnique: false,
        diff: null,
        eliminatedReason: 'Không chọn',
        statusTag: '⏰ Không chọn',
      });
    }
  });

  return {
    winnerId: winner.playerId,
    winnerName: winner.playerName,
    winnerIndex: winner.playerIndex,
    tieBrokenBySpeed,
    fallbackReason,
    formulaText,
    summaryText,
    metrics: {
      sum,
      avg,
      target,
      isEven,
    },
    entries,
  };
}

function sanitizeChallengeForPlayer(challenge, isResultStage, viewerPlayerId, totalCount) {
  if (!challenge) return null;
  const pickedIds = Object.keys(challenge.picks || {});
  const viewerPick = challenge.picks && challenge.picks[viewerPlayerId] ? challenge.picks[viewerPlayerId] : null;
  return {
    stage: isResultStage ? 'RESULT' : 'PICK',
    question: challenge.question,
    pickedIds,
    pickedCount: pickedIds.length,
    totalCount,
    myPick: viewerPick
      ? {
          number: viewerPick.number,
          elapsedMs: viewerPick.elapsedMs,
        }
      : null,
    result: isResultStage ? challenge.result : null,
  };
}

module.exports = {
  FIRST_PLAYER_TIMERS_MS,
  FIRST_PLAYER_QUESTIONS,
  getEligibleQuestions,
  pickRandomQuestion,
  createChallengeState,
  submitPick,
  resolveChallenge,
  sanitizeChallengeForPlayer,
};
