(() => {
  'use strict';

  const { escapeHtml } = window.GameRegistry;
  const { formatCountdown } = window.RoundTable;

  const CN_PHASE_DURATIONS_MS = {
    CN_CLUE: 90000,
    CN_GUESS: 90000,
  };

  const CN_BOARD_PRESETS = {
    5: { size: 5, totalCards: 25, firstTeam: 9, secondTeam: 8, neutral: 7, assassin: 1 },
    6: { size: 6, totalCards: 36, firstTeam: 12, secondTeam: 11, neutral: 11, assassin: 2 },
    7: { size: 7, totalCards: 49, firstTeam: 15, secondTeam: 14, neutral: 18, assassin: 2 },
  };
  const CN_ALLOWED_CLUE_CHAR_LIMITS = [10, 20, 30, 40];
  const VI_CLASSIFIER_STOPWORDS = new Set([
    'con',
    'cai',
    'qua',
    'chiec',
    'ngon',
    'cay',
    'nguoi',
    'mau',
    'su',
    'dieu',
    'mon',
    'khu',
  ]);
  const VI_SHORT_STOPWORDS_EXACT = new Set([
    'và',
    'của',
    'là',
    'có',
    'đi',
    'ra',
    'về',
    'từ',
    'bị',
    'vì',
    'ở',
    'đồ',
    'củ',
    'tờ',
    'bộ',
  ]);
  const LEET_CHAR_MAP = {
    '0': 'o',
    '3': 'e',
    '4': 'a',
    '@': 'a',
    '5': 's',
    '$': 's',
    '7': 't',
    '8': 'b',
    '!': 'i',
  };

  function getBoardPreset(boardSize) {
    return CN_BOARD_PRESETS[Number(boardSize)] || CN_BOARD_PRESETS[5];
  }

  function normalizeText(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/đ/g, 'd')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function cleanClueText(rawWord) {
    return String(rawWord || '').normalize('NFC').trim().replace(/\s+/g, ' ');
  }

  function decodeLeetVariants(rawStr) {
    const base = String(rawStr || '').toLowerCase();
    const baseNorm = normalizeText(base);
    const mapped = base.replace(/[034@5$78!]/g, (ch) => LEET_CHAR_MAP[ch] || ch);
    const variants = new Set();
    if (baseNorm) variants.add(baseNorm);
    if (mapped.includes('1')) {
      const vL = normalizeText(mapped.replace(/1/g, 'l'));
      const vI = normalizeText(mapped.replace(/1/g, 'i'));
      if (vL) variants.add(vL);
      if (vI) variants.add(vI);
    } else {
      const vM = normalizeText(mapped);
      if (vM) variants.add(vM);
    }
    return Array.from(variants);
  }

  function collapseRepeats(str) {
    return String(str || '').replace(/(.)\1+/g, '$1');
  }

  function reverseStr(str) {
    return String(str || '').split('').reverse().join('');
  }

  function isAdjacentSwap(a, b) {
    if (!a || !b || a.length !== b.length || a.length < 5 || a === b) return false;
    const diffs = [];
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) {
        diffs.push(i);
        if (diffs.length > 2) return false;
      }
    }
    return (
      diffs.length === 2 &&
      diffs[1] === diffs[0] + 1 &&
      a[diffs[0]] === b[diffs[1]] &&
      a[diffs[1]] === b[diffs[0]]
    );
  }

  function isSingleInsertOrDelete(a, b) {
    const lenA = a.length;
    const lenB = b.length;
    if (Math.abs(lenA - lenB) !== 1) return false;
    const shorter = lenA < lenB ? a : b;
    const longer = lenA < lenB ? b : a;
    let i = 0;
    let j = 0;
    let skipped = 0;
    while (i < shorter.length && j < longer.length) {
      if (shorter[i] === longer[j]) {
        i += 1;
        j += 1;
      } else {
        skipped += 1;
        if (skipped > 1) return false;
        j += 1;
      }
    }
    return true;
  }

  function isSingleEditDistance(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    if (a.length === b.length) {
      let diffs = 0;
      for (let i = 0; i < a.length; i += 1) {
        if (a[i] !== b[i]) {
          diffs += 1;
          if (diffs > 1) return false;
        }
      }
      return diffs <= 1;
    }
    return isSingleInsertOrDelete(a, b);
  }

  function isSingleEditBypass(ct, target) {
    if (!ct || !target || ct === target) return false;
    const minLen = Math.min(ct.length, target.length);
    const maxLen = Math.max(ct.length, target.length);
    if (minLen >= 6 && isSingleEditDistance(ct, target)) {
      return true;
    }
    if (maxLen >= 5 && minLen >= 4 && isSingleInsertOrDelete(ct, target)) {
      return true;
    }
    return false;
  }

  function collectContiguousSlices(tokens, maxSpan = 6) {
    const slices = [];
    for (let i = 0; i < tokens.length; i += 1) {
      let acc = tokens[i];
      let allSingle = tokens[i].length === 1;
      for (let j = i + 1; j < tokens.length && j - i < maxSpan; j += 1) {
        acc += tokens[j];
        if (tokens[j].length !== 1) allSingle = false;
        slices.push({ text: acc, allSingle });
      }
    }
    return slices;
  }

  function checkMetaPositionClue(clean, clueNorm) {
    const metaPatterns = [
      /\b[a-g]\s*[1-7]\b/,
      /\b[1-7]\s*[a-g]\b/,
      /\b(?:hang|cot|dong|o|the)\s*(?:so\s*)?(?:[1-9]|mot|hai|ba|bon|nam|sau|bay|tam|chin|dau|cuoi|giua|tren|duoi|trai|phai|ngang|doc|cheo)\b/,
      /\b(?:dau|cuoi|giua|tren|duoi|trai|phai|ngang|doc|cheo)\s+(?:hang|cot|dong|o|bang|ban|goc)\b/,
      /\b(?:[1-9]|mot|hai|ba|bon|nam|sau|bay)\s+(?:cai|o|the|tu)\s+(?:dau|cuoi|tren|duoi|trai|phai|goc|hang|cot|ngang|doc)\b/,
      /\b(?:cai|o|the|tu)\s+(?:cuoi|dau)\b/,
      /\b(?:o\s+goc|tai\s+goc|goc\s+(?:trai|phai|tren|duoi|bang|ban|cuoi|dau|man\s*hinh|vuong)|(?:2|3|4|hai|ba|bon)\s+goc|\bgoc\s*$)/,
      /\b(?:tren\s+cung|duoi\s+cung|trai\s+cung|phai\s+cung|ben\s+trai|ben\s+phai|phia\s+trai|phia\s+phai|phia\s+tren|phia\s+duoi|mep\s+(?:trai|phai|tren|duoi)|sat\s+mep|duong\s+cheo|o\s+giua|chinh\s+giua|giua\s+(?:bang|ban)|tren\s+(?:trai|phai)|duoi\s+(?:trai|phai)|(?:trai|phai)\s+(?:tren|duoi))\b/,
      /\b(?:row|col|column|corner|diagonal|top\s+left|top\s+right|bottom\s+left|bottom\s+right|left\s+side|right\s+side|last\s+row|first\s+row|middle\s+row|first\s+column|last\s+column|center\s+card)\b/,
      /\bchu\s+[a-z]\b/,
      /\b(?:chu\s+cai|chu\s+dau|chu\s+cuoi|am\s+dau|van\s+dau|bat\s+dau\s+bang|ket\s+thuc\s+bang|hinh\s+chu\s+[a-z]|chu\s+nguoc|hinh\s+nguoc|letter\s+[a-z]|starts?\s+with|ends?\s+with)\b/,
    ];

    for (const re of metaPatterns) {
      if (re.test(clueNorm)) {
        return {
          ok: false,
          code: 'FORBIDDEN_META',
          error: `Từ gợi ý "${clean}" bị chặn: không được gợi ý bằng vị trí ô/hàng/cột/góc bàn hoặc hình dạng/chữ cái!`,
        };
      }
    }
    return null;
  }

  function extractForbiddenTerms(card) {
    if (!card) {
      return { en: '', enNorm: '', vi: '', viNorm: '', viKeywords: [], displayTerms: [] };
    }
    const en = String(card.en || '').normalize('NFC').trim();
    const vi = String(card.vi || '').normalize('NFC').trim();
    const enNorm = normalizeText(en);
    const viNorm = normalizeText(vi);
    const viRawTokens = vi
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    const viKeywords = [];
    if (viRawTokens.length === 1) {
      const nt = normalizeText(viRawTokens[0]);
      if (nt.length >= 2) {
        viKeywords.push(viRawTokens[0]);
      }
    } else {
      for (const rawTok of viRawTokens) {
        const nt = normalizeText(rawTok);
        const lowTok = rawTok.toLowerCase();
        if (
          nt.length >= 2 &&
          !VI_CLASSIFIER_STOPWORDS.has(nt) &&
          !VI_SHORT_STOPWORDS_EXACT.has(lowTok)
        ) {
          viKeywords.push(rawTok);
        }
      }
    }

    const displayTerms = [];
    const seen = new Set();
    const pushTerm = (term) => {
      const clean = String(term || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      displayTerms.push(clean);
    };

    pushTerm(en);
    pushTerm(vi);
    for (const kw of viKeywords) {
      pushTerm(kw);
    }

    return {
      en,
      enNorm,
      vi,
      viNorm,
      viKeywords,
      displayTerms,
    };
  }

  function validateClueWordClient(rawWord, board = [], options = {}) {
    const clean = cleanClueText(rawWord);
    if (!clean) {
      return { ok: false, code: 'EMPTY', error: 'Vui lòng nhập từ gợi ý.' };
    }
    const optLimit = Number(options && options.maxChars);
    const maxChars = CN_ALLOWED_CLUE_CHAR_LIMITS.includes(optLimit) ? optLimit : 30;
    if (clean.length > maxChars) {
      return {
        ok: false,
        code: 'TOO_LONG',
        error: `Từ gợi ý tối đa ${maxChars} ký tự (hiện có ${clean.length}).`,
      };
    }

    const clueNorm = normalizeText(clean);
    if (!clueNorm) {
      return { ok: false, code: 'INVALID', error: 'Từ gợi ý không hợp lệ.' };
    }

    const metaErr = checkMetaPositionClue(clean, clueNorm);
    if (metaErr) return metaErr;

    const clueVariants = decodeLeetVariants(clean);
    const clueTokensSet = new Set();
    const clueCompacts = [];
    const joinedNormSlices = [];

    for (const vNorm of clueVariants) {
      const toks = vNorm.split(' ').filter(Boolean);
      for (const t of toks) clueTokensSet.add(t);
      clueCompacts.push(vNorm.replace(/\s+/g, ''));
      for (const sl of collectContiguousSlices(toks, 6)) {
        joinedNormSlices.push(sl.text);
      }
    }
    const clueTokens = Array.from(clueTokensSet);

    const clueLowerTokens = clean
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter(Boolean);
    const lowerSingleSlices = collectContiguousSlices(clueLowerTokens, 6)
      .filter((sl) => sl.allSingle)
      .map((sl) => sl.text);

    const failCard = (card, matchedTerm, error) => ({
      ok: false,
      code: 'FORBIDDEN_CARD',
      error,
      matchedCard: {
        index: card.index,
        en: card.en,
        vi: card.vi || '',
        color: card.color || null,
      },
      matchedTerm,
    });

    for (const card of board) {
      if (!card || card.revealed) continue;
      const enNorm = normalizeText(card.en);
      const viNorm = normalizeText(card.vi);
      const enCompact = enNorm.replace(/\s+/g, '');
      const viCompact = viNorm.replace(/\s+/g, '');
      const enCollapsed = collapseRepeats(enCompact);
      const enReversed = reverseStr(enCompact);

      for (let viIdx = 0; viIdx < clueVariants.length; viIdx += 1) {
        const vNorm = clueVariants[viIdx];
        const vCompact = clueCompacts[viIdx];
        if (enNorm && (vNorm === enNorm || vCompact === enCompact)) {
          return failCard(card, card.en, `Từ gợi ý "${clean}" trùng với thẻ [${card.en}] chưa lật trên bàn!`);
        }
        if (viNorm && (vNorm === viNorm || vCompact === viCompact)) {
          return failCard(card, card.vi || card.en, `Từ gợi ý "${clean}" trùng với thẻ [${card.vi}] chưa lật trên bàn!`);
        }
        if (viCompact.length >= 4 && vCompact.includes(viCompact)) {
          return failCard(card, card.vi || card.en, `Từ gợi ý "${clean}" chứa nghĩa tiếng Việt [${card.vi}] của thẻ chưa lật!`);
        }
      }

      if (enCompact) {
        for (const ct of clueTokens) {
          if (ct === enCompact || ct === enNorm) {
            return failCard(card, card.en, `Từ gợi ý "${clean}" trùng với từ tiếng Anh [${card.en}] đang úp trên bàn!`);
          }
          if (enCompact.length >= 3 && ct.includes(enCompact)) {
            return failCard(
              card,
              card.en,
              `Từ gợi ý "${clean}" chứa gốc từ tiếng Anh [${card.en}] đang úp trên bàn!`,
            );
          }
          if (ct.length >= 4 && enCompact.startsWith(ct) && enCompact.length - ct.length <= 3) {
            return failCard(
              card,
              card.en,
              `Từ gợi ý "${clean}" quá giống gốc từ tiếng Anh [${card.en}] đang úp trên bàn!`,
            );
          }
          if (ct.length >= 4 && enCompact.length >= 5 && enCompact.includes(ct) && enCompact.length - ct.length <= 2) {
            return failCard(
              card,
              card.en,
              `Từ gợi ý "${clean}" cắt ngắn từ tiếng Anh [${card.en}] đang úp trên bàn!`,
            );
          }
          if (enCompact.length >= 4 && ct.length >= enCompact.length && collapseRepeats(ct) === enCollapsed) {
            return failCard(
              card,
              card.en,
              `Từ gợi ý "${clean}" lặp ký tự để lách thẻ [${card.en}] đang úp trên bàn!`,
            );
          }
          if (enCompact.length >= 5 && ct === enReversed) {
            return failCard(
              card,
              card.en,
              `Từ gợi ý "${clean}" viết ngược thẻ [${card.en}] đang úp trên bàn!`,
            );
          }
          if (isAdjacentSwap(ct, enCompact)) {
            return failCard(
              card,
              card.en,
              `Từ gợi ý "${clean}" đảo chữ thẻ [${card.en}] đang úp trên bàn!`,
            );
          }
          if (isSingleEditBypass(ct, enCompact)) {
            return failCard(
              card,
              card.en,
              `Từ gợi ý "${clean}" quá gần giống thẻ [${card.en}] đang úp trên bàn!`,
            );
          }
        }

        for (const sl of joinedNormSlices) {
          if (enCompact.length >= 3 && sl === enCompact) {
            return failCard(
              card,
              card.en,
              `Từ gợi ý "${clean}" tách chữ để lách thẻ [${card.en}] đang úp trên bàn!`,
            );
          }
          if (enCompact.length >= 4 && sl.length >= enCompact.length && collapseRepeats(sl) === enCollapsed) {
            return failCard(
              card,
              card.en,
              `Từ gợi ý "${clean}" tách/lặp chữ để lách thẻ [${card.en}] đang úp trên bàn!`,
            );
          }
        }
      }

      if (viNorm.length >= 3 && clueVariants.some((v) => v.includes(viNorm))) {
        return failCard(
          card,
          card.vi || card.en,
          `Từ gợi ý "${clean}" trùng nghĩa tiếng Việt [${card.vi}] của thẻ chưa lật!`,
        );
      }
      if (viCompact.length >= 3 && joinedNormSlices.includes(viCompact)) {
        return failCard(
          card,
          card.vi || card.en,
          `Từ gợi ý "${clean}" tách/ghép chữ trùng nghĩa [${card.vi}] của thẻ chưa lật!`,
        );
      }

      const viRawTokens = String(card.vi || '')
        .normalize('NFC')
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      const viTokens = viRawTokens.map((t) => normalizeText(t)).filter(Boolean);

      if (viTokens.length === 1) {
        const singleNorm = viTokens[0];
        const singleLower = viRawTokens[0].toLowerCase();
        const singleCollapsed = collapseRepeats(singleNorm);
        if (singleNorm.length >= 3) {
          if (
            clueTokens.includes(singleNorm) ||
            joinedNormSlices.includes(singleNorm) ||
            clueTokens.some((ct) => ct.length >= singleNorm.length && collapseRepeats(ct) === singleCollapsed)
          ) {
            return failCard(
              card,
              card.vi || card.en,
              `Từ gợi ý "${clean}" trùng từ khóa tiếng Việt [${card.vi}] trên thẻ chưa lật!`,
            );
          }
        }
        if (
          singleNorm.length === 2 &&
          (clueLowerTokens.includes(singleLower) || lowerSingleSlices.includes(singleLower))
        ) {
          return failCard(
            card,
            card.vi || card.en,
            `Từ gợi ý "${clean}" trùng từ khóa tiếng Việt [${card.vi}] trên thẻ chưa lật!`,
          );
        }
      } else if (viTokens.length > 1) {
        for (let i = 0; i < viTokens.length; i += 1) {
          const vt = viTokens[i];
          const rawVt = viRawTokens[i] || vt;
          const rawVtLower = rawVt.toLowerCase();
          if (vt.length < 2 || VI_CLASSIFIER_STOPWORDS.has(vt) || VI_SHORT_STOPWORDS_EXACT.has(rawVtLower)) {
            continue;
          }
          if (vt.length === 2) {
            if (clueLowerTokens.includes(rawVtLower) || lowerSingleSlices.includes(rawVtLower)) {
              return failCard(
                card,
                rawVt,
                `Từ gợi ý "${clean}" trùng từ khóa tiếng Việt "${rawVt}" của thẻ [${card.en} • ${card.vi}] chưa lật!`,
              );
            }
            continue;
          }
          const vtCollapsed = collapseRepeats(vt);
          if (
            joinedNormSlices.includes(vt) ||
            clueTokens.some(
              (ct) =>
                ct.length >= 3 &&
                !VI_CLASSIFIER_STOPWORDS.has(ct) &&
                (ct === vt || (ct.length >= vt.length && collapseRepeats(ct) === vtCollapsed)),
            )
          ) {
            return failCard(
              card,
              rawVt,
              `Từ gợi ý "${clean}" trùng từ khóa tiếng Việt "${rawVt}" của thẻ [${card.en} • ${card.vi}] chưa lật!`,
            );
          }
        }
      }
    }

    return { ok: true, cleanWord: clean, charCount: clean.length, maxChars };
  }

  const CARD_ART_MAP = {
    RED: '/assets/codenames/red-agent-1.webp',
    BLUE: '/assets/codenames/blue-agent-1.webp',
    NEUTRAL: '/assets/codenames/bystander-1.webp',
    ASSASSIN: '/assets/codenames/assassin.webp',
  };

  const COLOR_LABEL_MAP = {
    RED: 'ĐỎ',
    BLUE: 'XANH',
    NEUTRAL: 'DÂN',
    ASSASSIN: 'SÁT THỦ',
  };

  let ctx = null;
  let fxController = null;
  let localShowMeaning = true;
  let spymasterOperativeView = false;
  let peekedCardIndices = new Set();
  let aimedCardIndex = null;
  let vocabFilter = 'all'; // 'all' | 'revealed' | 'RED' | 'BLUE'
  let activeChatChannel = 'all';
  let chatOpen = false;
  let logsOpen = false;
  let vocabOpen = false;
  let forbiddenOpen = false;
  let forbiddenFilter = 'all'; // 'all' | 'RED' | 'BLUE' | 'NEUTRAL' | 'ASSASSIN'
  let draftClueText = '';
  let draftClueCount = '2';
  let lastClueTurnKey = '';
  let lastSeenChatSeq = 0;
  let lastSeenLogSeq = 0;
  let lastDockSignature = '';
  let lastBoardGameSignature = '';
  let justStartedFromLobby = false;

  // 3D mode state (default '3d', remembered in localStorage, auto-fallback to 2D on WebGL failure)
  let viewMode = '3d';
  try {
    const savedMode = typeof localStorage !== 'undefined' ? localStorage.getItem('cn_view_mode') : null;
    if (savedMode === '2d' || savedMode === '3d') viewMode = savedMode;
  } catch {
    // ignore
  }
  let webglFailed = false;
  let cn3dActivated = false;
  let audioEnabled = true;
  let inspectedCardIndex = null;

  const el = {
    // Lobby
    cfgBoardSizeGroup: document.getElementById('cn-cfg-boardsize-group'),
    cfgClueLimitGroup: document.getElementById('cn-cfg-cluelimit-group'),
    cfgLangModeGroup: document.getElementById('cn-cfg-langmode-group'),
    cfgAssistGroup: document.getElementById('cn-cfg-assist-group'),
    cfgLevelGroup: document.getElementById('cn-cfg-level-group'),
    cfgTopicsSummary: document.getElementById('cn-cfg-topics-summary'),
    cfgTopicsHint: document.getElementById('cn-cfg-topics-hint'),
    btnTopicsAll: document.getElementById('cn-btn-topics-all'),
    cfgTopicsGrid: document.getElementById('cn-cfg-topics-grid'),
    cfgClueTimerGroup: document.getElementById('cn-cfg-cluetimer-group'),
    cfgGuessTimerGroup: document.getElementById('cn-cfg-guesstimer-group'),
    btnRandomizeTeams: document.getElementById('cn-btn-randomize-teams'),
    cfgBalanceNote: document.getElementById('cn-cfg-balance-note'),
    lobbyTeams: document.getElementById('cn-lobby-teams'),

    // Stage
    viewRoot: document.getElementById('view-codenames'),
    stageShell: document.getElementById('cn-stage-shell'),
    roomCode: document.getElementById('cn-room-code'),
    modePill: document.getElementById('cn-mode-pill'),
    timerPill: document.getElementById('cn-timer-pill'),
    timerBar: document.getElementById('cn-timer-bar'),
    btnToggleForbidden: document.getElementById('btn-cn-toggle-forbidden'),
    forbiddenBadge: document.getElementById('cn-forbidden-badge'),
    btnToggleVocab: document.getElementById('btn-cn-toggle-vocab'),
    btnToggleChat: document.getElementById('btn-cn-toggle-chat'),
    chatBadge: document.getElementById('cn-chat-badge'),
    btnToggleLogs: document.getElementById('btn-cn-toggle-logs'),
    logBadge: document.getElementById('cn-log-badge'),
    btnToggleFx: document.getElementById('btn-cn-toggle-fx'),

    scoreRedCard: document.getElementById('cn-score-red-card'),
    redRemaining: document.getElementById('cn-red-remaining'),
    redMeta: document.getElementById('cn-red-meta'),
    scoreBlueCard: document.getElementById('cn-score-blue-card'),
    blueRemaining: document.getElementById('cn-blue-remaining'),
    blueMeta: document.getElementById('cn-blue-meta'),
    turnBadge: document.getElementById('cn-turn-badge'),
    turnSub: document.getElementById('cn-turn-sub'),

    clueBannerContent: document.getElementById('cn-clue-banner-content'),
    btnToggleMeaning: document.getElementById('cn-btn-toggle-meaning'),
    btnSpymasterPeek: document.getElementById('cn-btn-spymaster-peek'),

    rosterRed: document.getElementById('cn-roster-red'),
    rosterBlue: document.getElementById('cn-roster-blue'),
    boardScrollHint: document.getElementById('cn-board-scroll-hint'),
    boardGrid: document.getElementById('cn-board-grid'),
    actionDock: document.getElementById('cn-action-dock'),
    gameoverPanel: document.getElementById('cn-gameover-panel'),
    fxLayer: document.getElementById('cn-fx-layer'),

    // 3D Controls & Inspector
    cn3dStage: document.getElementById('cn3d-stage'),
    cn3dCanvasWrap: document.getElementById('cn3d-canvas-wrap'),
    cn3dSeatOverlay: document.getElementById('cn3d-seat-overlay'),
    cn3dToastLayer: document.getElementById('cn3d-toast-layer'),
    cn3dFocusBar: document.getElementById('cn3d-focus-bar'),
    cn3dFocusName: document.getElementById('cn3d-focus-name'),
    btnCn3dClearFocus: document.getElementById('btn-cn3d-clear-focus'),
    cn3dCardInspector: document.getElementById('cn3d-card-inspector'),
    btnCamMode: document.getElementById('btn-cn-cam-mode'),
    btnZoomOut: document.getElementById('btn-cn-zoom-out'),
    btnZoomIn: document.getElementById('btn-cn-zoom-in'),
    btnToggleAudio: document.getElementById('btn-cn-toggle-audio'),
    btnToggle3d: document.getElementById('btn-cn-toggle-3d'),

    // Drawers
    chatDrawer: document.getElementById('cn-chat-drawer'),
    btnCloseChat: document.getElementById('btn-cn-close-chat'),
    chatTabs: document.getElementById('cn-chat-tabs'),
    chatMessages: document.getElementById('cn-chat-messages'),
    chatLockNote: document.getElementById('cn-chat-lock-note'),
    chatForm: document.getElementById('cn-chat-form'),
    chatInput: document.getElementById('cn-chat-input'),
    chatSendBtn: document.getElementById('cn-chat-send-btn'),

    logDrawer: document.getElementById('cn-log-drawer'),
    btnCloseLogs: document.getElementById('btn-cn-close-logs'),
    logList: document.getElementById('cn-log-list'),

    vocabDrawer: document.getElementById('cn-vocab-drawer'),
    btnCloseVocab: document.getElementById('btn-cn-close-vocab'),
    vocabDrawerSummary: document.getElementById('cn-vocab-drawer-summary'),
    vocabDrawerList: document.getElementById('cn-vocab-drawer-list'),

    forbiddenDrawer: document.getElementById('cn-forbidden-drawer'),
    btnCloseForbidden: document.getElementById('btn-cn-close-forbidden'),
    forbiddenDrawerSummary: document.getElementById('cn-forbidden-drawer-summary'),
    forbiddenTestInput: document.getElementById('cn-forbidden-test-input'),
    forbiddenTestCounter: document.getElementById('cn-forbidden-test-counter'),
    forbiddenTestResult: document.getElementById('cn-forbidden-test-result'),
    forbiddenFilterGroup: document.getElementById('cn-forbidden-filter-group'),
    forbiddenDrawerList: document.getElementById('cn-forbidden-drawer-list'),
  };

  function speakEnglish(word) {
    if (!word) return;
    if (typeof window === 'undefined' || !window.speechSynthesis || typeof window.SpeechSynthesisUtterance === 'undefined') {
      if (ctx) ctx.showToast('Trình duyệt hiện không hỗ trợ đọc giọng nói.', true);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new window.SpeechSynthesisUtterance(String(word));
      utter.lang = 'en-US';
      utter.rate = 0.92;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore synthesis errors in restricted environments
    }
  }

  function syncFxButton() {
    if (!el.btnToggleFx) return;
    const on = fxController ? fxController.isEnabled() : true;
    el.btnToggleFx.textContent = on ? '✨ Hiệu ứng: Bật' : '✨ Hiệu ứng: Tắt';
  }

  function ensureFx(state) {
    if (!fxController && el.stageShell && el.fxLayer && window.CodenamesFX) {
      fxController = window.CodenamesFX.createFxController({
        arenaEl: el.stageShell,
        rootEl: el.stageShell,
        layerEl: el.fxLayer,
        getPlayerName: (id) => {
          const st = ctx ? ctx.getState() : null;
          const p = st?.players?.find((x) => x.id === id);
          return p ? p.name : 'Người chơi';
        },
      });
      fxController.setEnabled(fxController.loadPreference());
    }
    if (state) syncFxButton();
    return fxController;
  }

  function teamLabel(team) {
    return team === 'RED' ? 'Đội Đỏ' : 'Đội Xanh';
  }

  function langModeLabel(mode) {
    if (mode === 'mixed') return '🔀 Trộn 50/50 Anh–Việt';
    if (mode === 'vi') return '🇻🇳 Toàn Việt → Anh';
    return '🇬🇧 Song ngữ Anh–Việt';
  }

  function renderLobby(state, isHost) {
    const cfg = state.lobbyConfigs?.codenames || {};
    const assignments = cfg.assignments || {};
    const preset = getBoardPreset(cfg.boardSize);

    if (el.cfgBoardSizeGroup) {
      el.cfgBoardSizeGroup.querySelectorAll('button[data-cnboardsize]').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.cnboardsize) === preset.size);
        btn.disabled = !isHost;
      });
    }
    if (el.cfgClueLimitGroup) {
      const activeLimit = Number(cfg.clueCharLimit || 30);
      el.cfgClueLimitGroup.querySelectorAll('button[data-cncluelimit]').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.cncluelimit) === activeLimit);
        btn.disabled = !isHost;
      });
    }
    if (el.cfgTopicsHint) {
      el.cfgTopicsHint.textContent = `Hệ thống tự random ${preset.totalCards} từ (${preset.size}×${preset.size}) không trùng ván trước.`;
    }
    if (el.cfgLangModeGroup) {
      el.cfgLangModeGroup.querySelectorAll('button[data-cnlang]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.cnlang === (cfg.languageMode || 'bilingual'));
        btn.disabled = !isHost;
      });
    }
    if (el.cfgAssistGroup) {
      el.cfgAssistGroup.querySelectorAll('button[data-cnassist]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.cnassist === (cfg.meaningAssist || 'show'));
        btn.disabled = !isHost;
      });
    }
    if (el.cfgLevelGroup) {
      el.cfgLevelGroup.querySelectorAll('button[data-cnlevel]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.cnlevel === (cfg.level || 'all'));
        btn.disabled = !isHost;
      });
    }
    if (el.cfgClueTimerGroup) {
      el.cfgClueTimerGroup.querySelectorAll('button[data-cncluetimer]').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.cncluetimer) === Number(cfg.clueTimerSec ?? 90));
        btn.disabled = !isHost;
      });
    }
    if (el.cfgGuessTimerGroup) {
      el.cfgGuessTimerGroup.querySelectorAll('button[data-cnguesstimer]').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.cnguesstimer) === Number(cfg.guessTimerSec ?? 90));
        btn.disabled = !isHost;
      });
    }
    if (el.btnTopicsAll) {
      const isAll = !Array.isArray(cfg.topics) || cfg.topics.includes('all');
      el.btnTopicsAll.classList.toggle('btn-primary', isAll);
      el.btnTopicsAll.classList.toggle('btn-secondary', !isAll);
      el.btnTopicsAll.disabled = !isHost;
    }
    if (el.btnRandomizeTeams) {
      el.btnRandomizeTeams.disabled = !isHost;
    }

    // Topic chips
    const topicsList = Array.isArray(cfg.topicsList) ? cfg.topicsList : [];
    const selectedTopics = Array.isArray(cfg.topics) ? cfg.topics : ['all'];
    const isAllTopics = selectedTopics.includes('all');
    if (el.cfgTopicsSummary) {
      if (isAllTopics) {
        el.cfgTopicsSummary.textContent = `Tổng hợp (${cfg.totalWords || 2000} từ)`;
      } else {
        const totalInSel = topicsList
          .filter((t) => selectedTopics.includes(t.id))
          .reduce((s, t) => s + (t.count || 0), 0);
        el.cfgTopicsSummary.textContent = `${selectedTopics.length} chủ đề (${totalInSel} từ)`;
      }
    }
    if (el.cfgTopicsGrid) {
      el.cfgTopicsGrid.innerHTML = topicsList
        .map((t) => {
          const active = !isAllTopics && selectedTopics.includes(t.id);
          return `
            <button type="button" class="cn-topic-chip${active ? ' active' : ''}" data-cntopic="${escapeHtml(t.id)}" ${isHost ? '' : 'disabled'} title="${escapeHtml(t.description || '')}">
              <span class="cn-topic-chip-top">
                <span>${escapeHtml(t.icon || '🏷️')} ${escapeHtml(t.name)}</span>
                <span class="cn-topic-chip-count">${t.count || 0}</span>
              </span>
            </button>
          `;
        })
        .join('');
    }

    // Balance note & Team split board
    const validation = cfg.validation || { ok: false, error: '' };
    if (el.cfgBalanceNote) {
      el.cfgBalanceNote.textContent = validation.ok
        ? validation.balanceNote
        : validation.error || 'Mỗi đội cần ít nhất 1 Đội trưởng + 1 Điệp viên.';
      el.cfgBalanceNote.style.color = validation.ok ? '#86efac' : '#fca5a5';
    }

    if (el.lobbyTeams) {
      const renderTeamBox = (team, title, avatarUrl) => {
        const members = (state.players || []).filter((p) => assignments[p.id]?.team === team);
        const rowsHtml =
          members.length === 0
            ? '<p class="hint">Chưa có thành viên.</p>'
            : members
                .map((p) => {
                  const role = assignments[p.id]?.role || 'OPERATIVE';
                  const isSpy = role === 'SPYMASTER';
                  const canEdit = isHost || p.isSelf;
                  const otherTeam = team === 'RED' ? 'BLUE' : 'RED';
                  return `
                    <div class="cn-lobby-member-row">
                      <div class="cn-lobby-member-name">
                        <strong>${escapeHtml(p.name)}</strong>
                        ${p.isSelf ? '<span class="badge badge-self">Bạn</span>' : ''}
                        <span class="cn-role-pill ${isSpy ? 'spymaster' : 'operative'}">${isSpy ? '🧭 Đội trưởng' : '🕵️ Điệp viên'}</span>
                      </div>
                      ${
                        canEdit
                          ? `<div class="cn-lobby-member-actions">
                              ${
                                !isSpy
                                  ? `<button type="button" class="btn btn-xs btn-secondary" data-cnseat-player="${escapeHtml(p.id)}" data-cnseat-team="${team}" data-cnseat-role="SPYMASTER" title="Nhận vai Đội trưởng">🧭</button>`
                                  : ''
                              }
                              <button type="button" class="btn btn-xs btn-ghost" data-cnseat-player="${escapeHtml(p.id)}" data-cnseat-team="${otherTeam}" data-cnseat-role="OPERATIVE" title="Chuyển sang đội kia">⇄</button>
                            </div>`
                          : ''
                      }
                    </div>
                  `;
                })
                .join('');

        return `
          <div class="cn-lobby-team-card ${team.toLowerCase()}">
            <div class="cn-lobby-team-head">
              <img class="cn-team-avatar" src="${avatarUrl}" alt="${escapeHtml(title)}" />
              <div class="cn-lobby-team-title">
                <strong>${escapeHtml(title)} (${members.length})</strong>
                <span>1 Đội trưởng • ${Math.max(0, members.length - 1)} Điệp viên</span>
              </div>
            </div>
            <div class="cn-lobby-member-list">${rowsHtml}</div>
          </div>
        `;
      };

      el.lobbyTeams.innerHTML =
        renderTeamBox('RED', '🔴 Đội Đỏ', '/assets/codenames/red-agent-3.webp') +
        renderTeamBox('BLUE', '🔵 Đội Xanh', '/assets/codenames/blue-agent-3.webp');
    }
  }

  function getStartStatus(state, isHost) {
    const cfg = state.lobbyConfigs?.codenames || {};
    const validation = cfg.validation || { ok: false, error: 'Chưa đủ điều kiện.' };
    if (!validation.ok) {
      return { canStart: false, label: validation.error };
    }
    return {
      canStart: isHost,
      label: isHost ? 'Bắt đầu ván Codenames' : 'Chờ chủ phòng bắt đầu...',
    };
  }

  function renderRosters(state) {
    const canSendReaction =
      state.phase === 'GAME_OVER' || state.myRole !== 'SPYMASTER';

    const renderCol = (team, targetEl) => {
      if (!targetEl) return;
      const members = (state.players || []).filter((p) => p.team === team);
      const isTurn = state.currentTeam === team && state.phase !== 'GAME_OVER';
      const title = team === 'RED' ? '🔴 Đội Đỏ' : '🔵 Đội Xanh';
      const avatar = team === 'RED' ? '/assets/codenames/red-agent-3.webp' : '/assets/codenames/blue-agent-3.webp';
      const cardsHtml = members
        .map((p) => {
          const isSpy = p.role === 'SPYMASTER';
          return `
            <div class="cn-seat-card${p.isSelf ? ' self' : ''}" data-fx-anchor="${escapeHtml(p.id)}">
              <div class="cn-seat-top">
                <strong>${escapeHtml(p.name)}${p.isSelf ? ' (Bạn)' : ''}</strong>
                <span class="cn-role-pill ${isSpy ? 'spymaster' : 'operative'}">${isSpy ? '🧭 ĐT' : '🕵️ ĐV'}</span>
              </div>
              ${!p.connected ? '<span class="badge badge-offline">Mất kết nối</span>' : ''}
              ${
                !p.isSelf && canSendReaction
                  ? `<div class="cn-seat-actions">
                      <button type="button" class="cn-react-mini" data-cnreact-to="${escapeHtml(p.id)}" data-cnreact="NICE" title="Khen hay">👍</button>
                      <button type="button" class="cn-react-mini" data-cnreact-to="${escapeHtml(p.id)}" data-cnreact="THINK" title="Đang suy nghĩ">🤔</button>
                      <button type="button" class="cn-react-mini" data-cnreact-to="${escapeHtml(p.id)}" data-cnreact="SCARED" title="Hồi hộp quá">😰</button>
                    </div>`
                  : ''
              }
            </div>
          `;
        })
        .join('');

      const teamClues = (state.clueHistory || []).filter((h) => h.team === team);
      const cluesHtml =
        teamClues.length === 0
          ? '<div class="hint">Chưa có gợi ý nào.</div>'
          : teamClues
              .map((h) => {
                const countStr = h.count === 'INFINITY' ? '∞' : h.count;
                const dots = (h.guesses || [])
                  .map(
                    (g) =>
                      `<span class="cn-clue-guess-dot ${escapeHtml(g.color || '')}" title="${escapeHtml(g.en)} (${escapeHtml(g.vi || '')})">${escapeHtml(g.en)}</span>`,
                  )
                  .join('');
                return `
                  <div class="cn-team-clue-item">
                    <div class="cn-team-clue-head">
                      <strong>${escapeHtml(h.word)}</strong>
                      <span class="cn-team-clue-num">${escapeHtml(countStr)}</span>
                    </div>
                    ${dots ? `<div class="cn-team-clue-dots">${dots}</div>` : ''}
                  </div>
                `;
              })
              .join('');

      targetEl.innerHTML = `
        <div class="cn-roster-header">
          <img class="cn-team-avatar" src="${avatar}" alt="${escapeHtml(title)}" />
          <div>
            <strong>${escapeHtml(title)}</strong>
            <div class="hint">${isTurn ? '⚡ Đang đi lượt' : 'Chờ lượt'}</div>
          </div>
        </div>
        ${cardsHtml}
        <div class="cn-team-clue-history">
          <div class="cn-team-clue-title">📌 Gợi ý đã gửi</div>
          ${cluesHtml}
        </div>
      `;
    };

    renderCol('RED', el.rosterRed);
    renderCol('BLUE', el.rosterBlue);
  }

  function renderBoard(state) {
    if (!el.boardGrid) return;
    const isSpymaster = state.myRole === 'SPYMASTER';
    const isGameOver = state.phase === 'GAME_OVER';
    const showKey = (isSpymaster && !spymasterOperativeView) || isGameOver;
    const assistMode = state.config?.meaningAssist || 'show';
    const canOperate =
      state.phase === 'CN_GUESS' &&
      state.myTeam === state.currentTeam &&
      state.myRole === 'OPERATIVE';

    const playerNameById = new Map((state.players || []).map((p) => [p.id, p.name]));

    el.boardGrid.innerHTML = (state.board || [])
      .map((card) => {
        const isViPrimary = card.displayLang === 'vi';
        const mainWord = isViPrimary ? card.vi || card.en : card.en;
        const canSeeMeaning =
          card.revealed ||
          isGameOver ||
          (isSpymaster && !spymasterOperativeView) ||
          (assistMode === 'show' && localShowMeaning) ||
          (assistMode === 'peek' && peekedCardIndices.has(card.index));

        const subWord = isViPrimary
          ? card.revealed || isGameOver || (isSpymaster && !spymasterOperativeView)
            ? card.en
            : ''
          : canSeeMeaning
            ? card.vi || ''
            : '';

        const showIpa = !isViPrimary && canSeeMeaning && card.ipa;

        if (card.revealed) {
          const artSrc = card.artUrl || CARD_ART_MAP[card.color] || CARD_ART_MAP.NEUTRAL;
          return `
            <div class="cn-card revealed color-${escapeHtml(card.color)}" data-fx-anchor="card-${card.index}" data-card-index="${card.index}">
              <img class="cn-card-art" src="${escapeHtml(artSrc)}" alt="${escapeHtml(COLOR_LABEL_MAP[card.color] || '')}" />
              <div class="cn-card-art-scrim">
                <div class="cn-card-top">
                  <span class="cn-key-pill ${escapeHtml(card.color)}">${escapeHtml(COLOR_LABEL_MAP[card.color] || '')}</span>
                  <div class="cn-card-tools">
                    <button type="button" class="cn-mini-tool-btn" data-cnspeak="${escapeHtml(card.en)}" title="Phát âm ${escapeHtml(card.en)}">🔊</button>
                  </div>
                </div>
                <div class="cn-card-body">
                  <div class="cn-word-main">${escapeHtml(card.en)}</div>
                  <div class="cn-word-sub">${escapeHtml(card.vi || '')}</div>
                </div>
              </div>
            </div>
          `;
        }

        const keyCls = showKey && card.color ? ` key-${card.color}` : '';
        const aimedCls = canOperate && aimedCardIndex === card.index ? ' aimed' : '';
        const spymasterThumb =
          showKey && card.artUrl
            ? `<img class="cn-spymaster-thumb" src="${escapeHtml(card.artUrl)}" alt="" />`
            : '';
        const keyBadge =
          showKey && card.color
            ? `<span class="cn-key-pill ${escapeHtml(card.color)}">${spymasterThumb}${escapeHtml(COLOR_LABEL_MAP[card.color] || '')}</span>`
            : `<span class="cn-lvl-tag">${escapeHtml(card.level || 'A1')}</span>`;

        const showPeekBtn =
          !isViPrimary && assistMode === 'peek' && !(isSpymaster && !spymasterOperativeView);
        const showSpeakBtn = !isViPrimary;

        const marksHtml = (card.marks || [])
          .map((pid) => `<span class="cn-mark-pill">${escapeHtml(playerNameById.get(pid) || '?')}</span>`)
          .join('');

        const flipBtnHtml =
          canOperate && aimedCardIndex === card.index
            ? `<button type="button" class="cn-card-flip-btn" data-cnflip="${card.index}">🔓 Lật</button>`
            : '';

        return `
          <div class="cn-card${keyCls}${aimedCls}" data-fx-anchor="card-${card.index}" data-card-index="${card.index}" title="${escapeHtml(card.topicName || '')}">
            <div class="cn-card-top">
              <div class="cn-card-badges">${keyBadge}</div>
              <div class="cn-card-tools">
                ${
                  showPeekBtn
                    ? `<button type="button" class="cn-mini-tool-btn" data-cnpeek="${card.index}" title="Xem nghĩa tiếng Việt">👁️</button>`
                    : ''
                }
                ${
                  showSpeakBtn
                    ? `<button type="button" class="cn-mini-tool-btn" data-cnspeak="${escapeHtml(card.en)}" title="Phát âm ${escapeHtml(card.en)}">🔊</button>`
                    : ''
                }
              </div>
            </div>
            <div class="cn-card-body">
              <div class="cn-word-main">${escapeHtml(mainWord)}</div>
              ${showIpa ? `<div class="cn-word-ipa">${escapeHtml(card.ipa)}</div>` : ''}
              ${subWord ? `<div class="cn-word-sub">${escapeHtml(subWord)}</div>` : ''}
            </div>
            <div class="cn-card-bottom">
              <div class="cn-marks-row">${marksHtml}</div>
              ${flipBtnHtml}
            </div>
          </div>
        `;
      })
      .join('');
  }

  function updateClueLiveFeedback(state) {
    const wordInput = document.getElementById('cn-clue-word-input');
    const counterEl = document.getElementById('cn-clue-char-counter');
    const feedbackEl = document.getElementById('cn-clue-live-feedback');
    const submitBtn = document.getElementById('cn-clue-submit-btn');
    if (!wordInput) return;

    const maxChars = Number(state?.config?.clueCharLimit || 30);
    const clean = cleanClueText(wordInput.value);
    const len = clean.length;

    if (counterEl) {
      const warnMargin = maxChars <= 10 ? 2 : 4;
      counterEl.textContent = `${len}/${maxChars}`;
      counterEl.classList.toggle('near', len >= maxChars - warnMargin && len <= maxChars);
      counterEl.classList.toggle('over', len > maxChars);
    }

    if (!clean) {
      if (feedbackEl) {
        feedbackEl.className = 'cn-clue-live-status';
        feedbackEl.innerHTML = `<span class="hint">Tối đa ${maxChars} ký tự (tính cả dấu &amp; khoảng trắng). Tự động kiểm tra từ bị cấm khi gõ.</span>`;
      }
      if (submitBtn) submitBtn.disabled = false;
      return;
    }

    const check = validateClueWordClient(wordInput.value, state?.board || [], { maxChars });
    if (check.ok) {
      if (feedbackEl) {
        feedbackEl.className = 'cn-clue-live-status ok';
        feedbackEl.innerHTML = `✅ Hợp lệ (${check.charCount}/${maxChars} ký tự) — sẵn sàng gửi gợi ý!`;
      }
      if (submitBtn) submitBtn.disabled = false;
    } else {
      const cardInfo = check.matchedCard
        ? ` — trùng thẻ <strong>${escapeHtml(check.matchedCard.en)}</strong> (${escapeHtml(check.matchedCard.vi)})`
        : '';
      if (feedbackEl) {
        feedbackEl.className = 'cn-clue-live-status error';
        feedbackEl.innerHTML = `
          <span>⚠️ ${escapeHtml(check.error)}${cardInfo}</span>
          <button type="button" class="btn btn-xs btn-secondary" data-cnopenforbidden>🚫 Xem từ bị cấm</button>
        `;
      }
      if (submitBtn) submitBtn.disabled = true;
    }
  }

  function updateForbiddenTestFeedback(state) {
    if (!el.forbiddenTestInput || !el.forbiddenTestResult) return;
    const maxChars = Number(state?.config?.clueCharLimit || 30);
    el.forbiddenTestInput.maxLength = maxChars;
    const clean = cleanClueText(el.forbiddenTestInput.value);
    const len = clean.length;

    if (el.forbiddenTestCounter) {
      const warnMargin = maxChars <= 10 ? 2 : 4;
      el.forbiddenTestCounter.textContent = `${len}/${maxChars}`;
      el.forbiddenTestCounter.classList.toggle('near', len >= maxChars - warnMargin && len <= maxChars);
      el.forbiddenTestCounter.classList.toggle('over', len > maxChars);
    }

    if (!clean) {
      el.forbiddenTestResult.className = 'cn-clue-live-status';
      el.forbiddenTestResult.innerHTML = `<span class="hint">Nhập thử gợi ý (≤ ${maxChars} ký tự) để kiểm tra trước khi đến lượt.</span>`;
      return;
    }

    const check = validateClueWordClient(el.forbiddenTestInput.value, state?.board || [], { maxChars });
    if (check.ok) {
      el.forbiddenTestResult.className = 'cn-clue-live-status ok';
      el.forbiddenTestResult.textContent = `✅ "${check.cleanWord}" hợp lệ (${check.charCount}/${maxChars} ký tự)!`;
    } else {
      el.forbiddenTestResult.className = 'cn-clue-live-status error';
      el.forbiddenTestResult.textContent = `⚠️ ${check.error}`;
    }
  }

  function renderActionDock(state) {
    if (!el.actionDock) return;
    if (state.phase === 'GAME_OVER') {
      el.actionDock.classList.add('hidden');
      return;
    }
    el.actionDock.classList.remove('hidden');

    const isMyTeam = state.myTeam === state.currentTeam;
    const isSpymaster = state.myRole === 'SPYMASTER';
    const isOperative = state.myRole === 'OPERATIVE';
    const preset = getBoardPreset(state.config?.boardSize || Math.round(Math.sqrt((state.board || []).length || 25)));
    const maxCount = preset.firstTeam;
    const clueLimit = Number(state.config?.clueCharLimit || 30);

    if (state.phase === 'CN_CLUE') {
      const turnKey = `${state.code || ''}:${state.turnNumber || 1}:${state.currentTeam || ''}`;
      if (turnKey !== lastClueTurnKey) {
        lastClueTurnKey = turnKey;
        draftClueText = '';
        draftClueCount = '2';
      }

      const dockSig = `CLUE:${state.turnNumber}:${state.currentTeam}:${state.myPlayerId}:${isMyTeam}:${isSpymaster}:${maxCount}:${clueLimit}`;
      if (dockSig === lastDockSignature && el.actionDock.querySelector('#cn-clue-form')) {
        updateClueLiveFeedback(state);
        return;
      }
      lastDockSignature = dockSig;

      if (isMyTeam && isSpymaster) {
        const countOptions = [];
        for (let i = 1; i <= maxCount; i += 1) {
          countOptions.push(
            `<option value="${i}"${String(draftClueCount) === String(i) ? ' selected' : ''}>${i} từ</option>`,
          );
        }
        countOptions.push(`<option value="0"${String(draftClueCount) === '0' ? ' selected' : ''}>0 (Mở tự do)</option>`);
        countOptions.push(`<option value="INFINITY"${String(draftClueCount) === 'INFINITY' ? ' selected' : ''}>∞ (Không giới hạn)</option>`);

        el.actionDock.innerHTML = `
          <div class="hint" style="width:100%;">🎙️ Chơi gọi voice? Đội trưởng giữ im lặng &amp; chỉ gửi <strong>[Words + Số]</strong> bên dưới (tối đa ${clueLimit} ký tự).</div>
          <form id="cn-clue-form" class="cn-clue-form">
            <div class="cn-clue-input-wrap">
              <input id="cn-clue-word-input" class="cn-clue-input" type="text" maxlength="${clueLimit}" value="${escapeHtml(draftClueText)}" placeholder="Nhập từ/cụm gợi ý (≤ ${clueLimit} ký tự)..." autocomplete="off" />
              <span id="cn-clue-char-counter" class="cn-clue-char-counter">0/${clueLimit}</span>
            </div>
            <select id="cn-clue-count-select" class="cn-clue-select" aria-label="Số từ liên quan">
              ${countOptions.join('')}
            </select>
            <button type="submit" id="cn-clue-submit-btn" class="btn btn-primary">🧭 Gửi gợi ý</button>
          </form>
          <div id="cn-clue-live-feedback" class="cn-clue-live-status"></div>
        `;
        updateClueLiveFeedback(state);
      } else {
        el.actionDock.innerHTML = `
          <div class="cn-guess-bar">
            <span>⏳ Đang chờ <strong>Đội trưởng ${escapeHtml(teamLabel(state.currentTeam))}</strong> nghĩ gợi ý...</span>
            <span class="hint">${isSpymaster ? 'Có thể mở 🚫 Từ bị cấm ở góc trên để thử gợi ý trước!' : 'Chờ gợi ý rồi thảo luận cùng đồng đội nhé.'}</span>
          </div>
        `;
      }
      return;
    }

    // CN_GUESS
    lastDockSignature = '';
    const clue = state.currentClue || {};
    const guessesLeft =
      clue.guessesAllowed === null || clue.guessesAllowed === undefined
        ? 'Không giới hạn'
        : `Còn ${Math.max(0, clue.guessesAllowed - (clue.guessesUsed || 0))} lượt mở`;

    if (isMyTeam && isOperative) {
      const aimedCard =
        aimedCardIndex !== null
          ? (state.board || []).find((c) => c.index === aimedCardIndex && !c.revealed)
          : null;
      const aimedWord = aimedCard
        ? aimedCard.displayLang === 'vi'
          ? aimedCard.vi
          : aimedCard.en
        : '';

      el.actionDock.innerHTML = `
        <div class="cn-guess-bar">
          <div>
            <strong>🕵️ Đến lượt đội bạn mở thẻ!</strong>
            <span class="hint"> (${escapeHtml(guessesLeft)}) • Bấm thẻ để nhắm trước khi lật.</span>
          </div>
          <div class="cn-learn-toolbar">
            ${
              aimedCard
                ? `<button type="button" id="cn-btn-confirm-flip" class="btn btn-sm btn-primary" data-cnflip="${aimedCard.index}">🔓 Xác nhận lật: ${escapeHtml(aimedWord)}</button>`
                : ''
            }
            <button type="button" id="cn-btn-end-turn" class="btn btn-sm btn-secondary" ${(clue.guessesUsed || 0) < 1 ? 'disabled title="Phải mở ít nhất 1 ô mới được dừng lượt"' : ''}>⏭️ Kết thúc lượt</button>
          </div>
        </div>
      `;
    } else {
      el.actionDock.innerHTML = `
        <div class="cn-guess-bar">
          <span>🔍 Các Điệp viên <strong>${escapeHtml(teamLabel(state.currentTeam))}</strong> đang bàn bạc mở thẻ (${escapeHtml(guessesLeft)})...</span>
          ${isSpymaster && isMyTeam ? '<span class="hint">🤫 Bạn là Đội trưởng — giữ im lặng biểu cảm nhé!</span>' : ''}
        </div>
      `;
    }
  }

  function renderVocabItems(board, filter) {
    const filtered = (board || []).filter((c) => {
      if (filter === 'revealed') return c.revealed;
      if (filter === 'RED') return c.color === 'RED';
      if (filter === 'BLUE') return c.color === 'BLUE';
      return true;
    });
    return filtered
      .map(
        (c) => `
        <div class="cn-vocab-item ${escapeHtml(c.color || '')}">
          <div class="cn-vocab-head">
            <div>
              <strong>${escapeHtml(c.en)}</strong>
              <span class="hint">${escapeHtml(c.ipa || '')} (${escapeHtml(c.pos || 'n')})</span>
            </div>
            <button type="button" class="cn-mini-tool-btn" data-cnspeak="${escapeHtml(c.en)}" title="Phát âm">🔊</button>
          </div>
          <div>${escapeHtml(c.vi || '')} <span class="cn-lvl-tag">${escapeHtml(c.level || 'A1')}</span></div>
          ${c.example ? `<div class="cn-vocab-example">"${escapeHtml(c.example)}"</div>` : ''}
        </div>
      `,
      )
      .join('');
  }

  function renderGameOver(state) {
    if (!el.gameoverPanel) return;
    if (state.phase !== 'GAME_OVER') {
      el.gameoverPanel.classList.add('hidden');
      return;
    }
    el.gameoverPanel.classList.remove('hidden');

    const isHost = state.hostId === state.myPlayerId;
    const winTeam = state.winnerTeam;
    const heroArt =
      state.winReason === 'ASSASSIN'
        ? '/assets/codenames/assassin.webp'
        : winTeam === 'RED'
          ? '/assets/codenames/red-agent-2.webp'
          : '/assets/codenames/blue-agent-2.webp';

    const reasonText =
      state.winReason === 'ASSASSIN'
        ? 'Đối thủ đã lật trúng lá Sát Thủ 💀!'
        : state.winReason === 'OPPONENT_COMPLETED'
          ? 'Đối thủ lật nhầm thẻ cuối cùng giúp đội thắng!'
          : 'Đã tìm ra toàn bộ điệp viên của mình!';

    const totalCards = (state.board || []).length || 25;

    el.gameoverPanel.innerHTML = `
      <div class="cn-gameover-hero">
        <div class="cn-gameover-hero-left">
          <img class="cn-gameover-art" src="${heroArt}" alt="Kết quả" />
          <div>
            <h3>🏆 ${escapeHtml(teamLabel(winTeam))} chiến thắng!</h3>
            <p class="hint">${escapeHtml(reasonText)}</p>
          </div>
        </div>
        ${
          isHost
            ? '<button type="button" id="cn-btn-restart-lobby" class="btn btn-primary">🔄 Quay về Sảnh</button>'
            : '<span class="hint">Chờ chủ phòng đưa cả nhóm về Sảnh...</span>'
        }
      </div>
      <div>
        <div class="cn-topic-toolbar">
          <strong>📚 Ôn tập ${totalCards} từ vựng ván này</strong>
          <div class="seg-group" id="cn-vocab-filter-group">
            <button type="button" class="btn btn-xs ${vocabFilter === 'all' ? 'btn-primary' : 'btn-secondary'}" data-cnvfilter="all">Tất cả (${totalCards})</button>
            <button type="button" class="btn btn-xs ${vocabFilter === 'revealed' ? 'btn-primary' : 'btn-secondary'}" data-cnvfilter="revealed">Đã mở</button>
            <button type="button" class="btn btn-xs ${vocabFilter === 'RED' ? 'btn-primary' : 'btn-secondary'}" data-cnvfilter="RED">🔴 Đỏ</button>
            <button type="button" class="btn btn-xs ${vocabFilter === 'BLUE' ? 'btn-primary' : 'btn-secondary'}" data-cnvfilter="BLUE">🔵 Xanh</button>
          </div>
        </div>
        <div class="cn-vocab-grid">${renderVocabItems(state.board, vocabFilter)}</div>
      </div>
    `;
  }

  function renderDrawers(state) {
    // Chat
    const chatData = state.chat || { all: [], team: [] };
    const allMsgs = chatData.all || [];
    const teamMsgs = chatData.team || [];
    const maxChatSeq = Math.max(
      0,
      ...allMsgs.map((m) => m.seq || 0),
      ...teamMsgs.map((m) => m.seq || 0),
    );
    if (chatOpen) {
      lastSeenChatSeq = Math.max(lastSeenChatSeq, maxChatSeq);
    }
    const unreadChat = Math.max(0, maxChatSeq - lastSeenChatSeq);
    if (el.chatBadge) {
      el.chatBadge.textContent = String(unreadChat);
      el.chatBadge.classList.toggle('hidden', unreadChat === 0);
    }

    if (el.chatTabs) {
      el.chatTabs.querySelectorAll('button[data-cnchannel]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.cnchannel === activeChatChannel);
      });
    }

    const activeMsgs = activeChatChannel === 'team' ? teamMsgs : allMsgs;
    if (el.chatMessages) {
      el.chatMessages.innerHTML =
        activeMsgs.length === 0
          ? '<p class="hint">Chưa có tin nhắn nào.</p>'
          : activeMsgs
              .map(
                (m) => `
              <div class="chat-msg${m.senderId === state.myPlayerId ? ' self' : ''}${m.isClue ? ` cn-chat-clue-msg ${(m.team || '').toLowerCase()}` : ''}">
                <div class="chat-msg-meta">
                  <strong>${escapeHtml(m.senderName)}</strong>
                  <span>${m.team === 'RED' ? '🔴' : '🔵'} ${m.role === 'SPYMASTER' ? 'ĐT' : 'ĐV'}</span>
                </div>
                <div>${escapeHtml(m.text)}</div>
              </div>
            `,
              )
              .join('');
      el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
    }

    const lockChat =
      state.myRole === 'SPYMASTER' &&
      (state.phase === 'CN_CLUE' || state.phase === 'CN_GUESS');
    if (el.chatLockNote) {
      el.chatLockNote.textContent =
        '🎙️ Đội trưởng chỉ được gửi [Từ khóa + Số] ở khung Gợi ý trên bàn — chat tự do mở lại khi hết ván.';
      el.chatLockNote.classList.toggle('hidden', !lockChat);
    }
    if (el.chatInput) el.chatInput.disabled = lockChat;
    if (el.chatSendBtn) el.chatSendBtn.disabled = lockChat;

    // Logs
    const logs = state.logs || [];
    const maxLogSeq = logs.length > 0 ? logs[0].seq || 0 : 0;
    if (logsOpen) {
      lastSeenLogSeq = Math.max(lastSeenLogSeq, maxLogSeq);
    }
    const unreadLog = Math.max(0, maxLogSeq - lastSeenLogSeq);
    if (el.logBadge) {
      el.logBadge.textContent = String(unreadLog);
      el.logBadge.classList.toggle('hidden', unreadLog === 0);
    }
    if (el.logList) {
      el.logList.innerHTML = logs
        .map((l) => `<li class="log-item">${escapeHtml(l.text)}</li>`)
        .join('');
    }

    // Vocab drawer
    const totalCards = (state.board || []).length || 25;
    if (el.vocabDrawerList) {
      const revealedCount = (state.board || []).filter((c) => c.revealed).length;
      if (el.vocabDrawerSummary) {
        el.vocabDrawerSummary.textContent = `Đã mở ${revealedCount}/${totalCards} từ • Bấm 🔊 để nghe phát âm tiếng Anh.`;
      }
      const list =
        state.phase === 'GAME_OVER' || state.myRole === 'SPYMASTER'
          ? state.board || []
          : (state.board || []).filter((c) => c.revealed || c.displayLang === 'en');
      el.vocabDrawerList.innerHTML = list
        .map((c) => {
          const canShowVi =
            c.revealed ||
            state.phase === 'GAME_OVER' ||
            state.myRole === 'SPYMASTER' ||
            state.config?.meaningAssist !== 'off';
          return `
            <div class="cn-vocab-item ${escapeHtml(c.color || '')}">
              <div class="cn-vocab-head">
                <div>
                  <strong>${escapeHtml(c.en)}</strong>
                  <span class="hint">${escapeHtml(c.ipa || '')}</span>
                </div>
                <button type="button" class="cn-mini-tool-btn" data-cnspeak="${escapeHtml(c.en)}">🔊</button>
              </div>
              <div>${canShowVi && c.vi ? escapeHtml(c.vi) : '<em>(Lật thẻ để xem nghĩa)</em>'}</div>
            </div>
          `;
        })
        .join('');
    }

    // Forbidden words drawer (only for Spymasters during active match)
    const isSpymasterInMatch = state.myRole === 'SPYMASTER' && state.phase !== 'GAME_OVER';
    const unrevealedCards = (state.board || []).filter((c) => !c.revealed);
    if (el.btnToggleForbidden) {
      el.btnToggleForbidden.classList.toggle('hidden', !isSpymasterInMatch);
    }
    if (el.forbiddenBadge) {
      el.forbiddenBadge.textContent = String(unrevealedCards.length);
      el.forbiddenBadge.classList.toggle('hidden', !isSpymasterInMatch || unrevealedCards.length === 0);
    }

    if (!isSpymasterInMatch) {
      forbiddenOpen = false;
      if (el.forbiddenDrawer) el.forbiddenDrawer.classList.add('hidden');
      if (el.forbiddenDrawerList) el.forbiddenDrawerList.innerHTML = '';
    } else {
      if (el.forbiddenDrawerSummary) {
        el.forbiddenDrawerSummary.textContent = `Đang cấm ${unrevealedCards.length}/${totalCards} thẻ chưa lật • Thẻ đã mở sẽ tự gỡ cấm.`;
      }
      if (el.forbiddenFilterGroup) {
        el.forbiddenFilterGroup.querySelectorAll('button[data-cnffilter]').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.cnffilter === forbiddenFilter);
        });
      }
      updateForbiddenTestFeedback(state);
      if (el.forbiddenDrawerList) {
        const filtered = unrevealedCards.filter(
          (c) => forbiddenFilter === 'all' || c.color === forbiddenFilter,
        );
        el.forbiddenDrawerList.innerHTML =
          filtered.length === 0
            ? '<p class="hint">Không có thẻ nào chưa lật trong mục này.</p>'
            : filtered
                .map((c) => {
                  const terms = extractForbiddenTerms(c);
                  const colorCls = escapeHtml(c.color || 'NEUTRAL');
                  const colorLabel = COLOR_LABEL_MAP[c.color] || '';
                  const pillsHtml = terms.displayTerms
                    .map((t) => `<span class="cn-forbidden-term-pill">${escapeHtml(t)}</span>`)
                    .join('');
                  return `
                    <div class="cn-forbidden-item ${colorCls}">
                      <div class="cn-forbidden-item-head">
                        <div>
                          <strong>${escapeHtml(c.en)}</strong>
                          <span class="hint">• ${escapeHtml(c.vi || '')}</span>
                        </div>
                        ${colorLabel ? `<span class="cn-key-pill ${colorCls}">${escapeHtml(colorLabel)}</span>` : ''}
                      </div>
                      <div class="cn-forbidden-terms">${pillsHtml}</div>
                    </div>
                  `;
                })
                .join('');
      }
    }
  }

  function renderGame(state) {
    const gameSig = `${state.code}:${state.startingTeam}:${state.board?.[0]?.en || ''}`;
    if (gameSig !== lastBoardGameSignature) {
      lastBoardGameSignature = gameSig;
      peekedCardIndices = new Set();
      aimedCardIndex = null;
      spymasterOperativeView = false;
      vocabFilter = 'all';
    }
    if (state.phase !== 'CN_GUESS') {
      aimedCardIndex = null;
    }

    const totalCards = (state.board || []).length || 25;
    const boardSize =
      Number(state.config?.boardSize) ||
      Math.round(Math.sqrt(totalCards)) ||
      5;
    const clueLimit = Number(state.config?.clueCharLimit || 30);

    if (el.boardGrid) {
      el.boardGrid.classList.remove('size-5', 'size-6', 'size-7');
      el.boardGrid.classList.add(`size-${boardSize}`);
    }
    if (el.stageShell) {
      el.stageShell.classList.remove('cn-size-5', 'cn-size-6', 'cn-size-7');
      el.stageShell.classList.add(`cn-size-${boardSize}`);
    }
    if (el.viewRoot) {
      el.viewRoot.classList.remove('cn-size-5', 'cn-size-6', 'cn-size-7');
      el.viewRoot.classList.add(`cn-size-${boardSize}`);
    }
    if (el.boardScrollHint) {
      el.boardScrollHint.classList.add('hidden');
    }

    if (el.roomCode) el.roomCode.textContent = state.code || '-----';
    if (el.modePill) {
      el.modePill.textContent = `${langModeLabel(state.config?.languageMode)} • ${boardSize}×${boardSize} • ≤${clueLimit}kt`;
    }
    if (!state.timerEndsAt && el.timerPill) {
      el.timerPill.textContent = '∞';
      if (el.timerBar) el.timerBar.style.width = '100%';
    }

    // Score banner
    const redRem = state.remaining?.RED ?? 0;
    const blueRem = state.remaining?.BLUE ?? 0;
    if (el.redRemaining) el.redRemaining.textContent = String(redRem);
    if (el.blueRemaining) el.blueRemaining.textContent = String(blueRem);
    if (el.redMeta) el.redMeta.textContent = `Còn ${redRem}/${state.totalTargets?.RED || 9} thẻ`;
    if (el.blueMeta) el.blueMeta.textContent = `Còn ${blueRem}/${state.totalTargets?.BLUE || 8} thẻ`;

    if (el.scoreRedCard) {
      el.scoreRedCard.classList.toggle(
        'active-turn',
        state.phase !== 'GAME_OVER' && state.currentTeam === 'RED',
      );
    }
    if (el.scoreBlueCard) {
      el.scoreBlueCard.classList.toggle(
        'active-turn',
        state.phase !== 'GAME_OVER' && state.currentTeam === 'BLUE',
      );
    }

    if (el.turnBadge) {
      if (state.phase === 'GAME_OVER') {
        el.turnBadge.textContent = `🏆 ${teamLabel(state.winnerTeam)} thắng!`;
        el.turnBadge.className = `cn-turn-badge ${state.winnerTeam === 'RED' ? 'red' : 'blue'}`;
      } else {
        el.turnBadge.textContent = `Lượt ${state.turnNumber || 1} • ${teamLabel(state.currentTeam)}`;
        el.turnBadge.className = `cn-turn-badge ${state.currentTeam === 'RED' ? 'red' : 'blue'}`;
      }
    }
    if (el.turnSub) {
      if (state.phase === 'GAME_OVER') {
        el.turnSub.textContent = `Xem bảng ôn tập ${(state.board || []).length || 25} từ bên dưới`;
      } else if (state.phase === 'CN_CLUE') {
        el.turnSub.textContent = 'Pha 1: Đội trưởng ra gợi ý';
      } else {
        el.turnSub.textContent = 'Pha 2: Điệp viên thảo luận & lật thẻ';
      }
    }

    // Clue banner
    if (el.clueBannerContent) {
      if (state.phase === 'CN_GUESS' && state.currentClue) {
        const countLabel = state.currentClue.count === 'INFINITY' ? '∞' : state.currentClue.count;
        const cls = state.currentTeam === 'RED' ? 'red' : 'blue';
        el.clueBannerContent.innerHTML = `
          <span>Gợi ý hiện tại:</span>
          <span class="cn-clue-chip ${cls}">
            ${escapeHtml(state.currentClue.word)}
            <span class="cn-clue-count-badge">${escapeHtml(countLabel)}</span>
          </span>
          <span class="hint">Đã mở ${state.currentClue.guessesUsed || 0}${state.currentClue.guessesAllowed ? `/${state.currentClue.guessesAllowed}` : ''}</span>
        `;
      } else if (state.phase === 'CN_CLUE') {
        el.clueBannerContent.innerHTML = `<span class="hint">🧭 Đang chờ Đội trưởng <strong>${escapeHtml(teamLabel(state.currentTeam))}</strong> gửi gợi ý...</span>`;
      } else {
        el.clueBannerContent.innerHTML = `<span class="hint">🏁 Ván đấu đã kết thúc! Bấm 🔊 trên thẻ để ôn lại phát âm.</span>`;
      }
    }

    // Learning toolbar controls
    const assistMode = state.config?.meaningAssist || 'show';
    if (el.btnToggleMeaning) {
      if (assistMode === 'off' && state.phase !== 'GAME_OVER' && state.myRole !== 'SPYMASTER') {
        el.btnToggleMeaning.textContent = '🔥 Nghĩa: Khóa (Lật mới hiện)';
        el.btnToggleMeaning.disabled = true;
      } else {
        el.btnToggleMeaning.disabled = false;
        el.btnToggleMeaning.textContent = localShowMeaning ? '👁️ Nghĩa Việt: Hiện' : '🙈 Nghĩa Việt: Ẩn';
      }
    }
    if (el.btnSpymasterPeek) {
      const showSpyBtn = state.myRole === 'SPYMASTER' && state.phase !== 'GAME_OVER';
      el.btnSpymasterPeek.classList.toggle('hidden', !showSpyBtn);
      el.btnSpymasterPeek.textContent = spymasterOperativeView
        ? '🗺️ Hiện bản đồ Đội trưởng'
        : '🕶️ Xem góc nhìn Điệp viên';
    }

    renderRosters(state);
    renderBoard(state);
    renderActionDock(state);
    renderGameOver(state);
    renderDrawers(state);

    const active3d = is3DActive();
    if (el.viewRoot) el.viewRoot.classList.toggle('cn-mode-3d', active3d);
    if (el.btnToggle3d) el.btnToggle3d.textContent = active3d ? '📋 2D' : '🧊 3D';
    if (el.btnToggleAudio) el.btnToggleAudio.textContent = audioEnabled ? '🔊 Âm' : '🔇 Tắt âm';

    if (active3d) {
      if (!cn3dActivated) {
        ensureCodenames3DActivated(state);
      } else {
        window.Codenames3D.syncState(state, {
          localShowMeaning,
          spymasterOperativeView,
          inspectedCardIndex,
          fxEnabled: Boolean(ensureFx(state)?.isEnabled?.() ?? true),
          audioEnabled,
        });
        window.Codenames3D.enqueueFx(state.fxEvents || [], {
          replayAll: justStartedFromLobby,
          enabled: Boolean(ensureFx(state)?.isEnabled?.() ?? true),
          audioEnabled,
        });
      }
      if (state.phase === 'CN_CLUE') {
        inspectedCardIndex = null;
      }
      renderCardInspector(state);
    } else {
      if (cn3dActivated && window.Codenames3D && typeof window.Codenames3D.deactivate === 'function') {
        window.Codenames3D.deactivate();
        cn3dActivated = false;
      }
      inspectedCardIndex = null;
      if (el.cn3dCardInspector) el.cn3dCardInspector.classList.add('hidden');
      const fx = ensureFx(state);
      if (fx) {
        fx.enqueue(state.fxEvents || [], { replayAll: justStartedFromLobby });
      }
    }
    justStartedFromLobby = false;
  }

  function is3DActive() {
    return viewMode === '3d' && !webglFailed && Boolean(window.Codenames3D) && Boolean(el.cn3dCanvasWrap);
  }

  function isMobileViewport() {
    return (
      typeof window !== 'undefined' &&
      (window.innerWidth <= 820 || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches))
    );
  }

  function updateCamModeButton(mode) {
    if (el.viewRoot) el.viewRoot.classList.toggle('cn-cam-topdown', mode === 'topdown');
    if (!el.btnCamMode) return;
    if (mode === 'pov') el.btnCamMode.textContent = '👁️ Ngồi bàn';
    else if (mode === 'overview') el.btnCamMode.textContent = '🔭 Toàn cảnh';
    else el.btnCamMode.textContent = '🗺️ Bàn thẻ';
  }

  function ensureCodenames3DActivated(state) {
    if (cn3dActivated || !window.Codenames3D || !el.cn3dCanvasWrap) return;
    cn3dActivated = true;
    const defaultCameraMode = isMobileViewport() ? 'topdown' : 'topdown';
    Promise.resolve(window.Codenames3D.activate({ defaultCameraMode }))
      .then((ok) => {
        if (!ok) {
          cn3dActivated = false;
          return;
        }
        updateCamModeButton(window.Codenames3D.getCameraMode ? window.Codenames3D.getCameraMode() : defaultCameraMode);
        const cur = ctx ? ctx.getState() : state;
        if (cur && cur.phase !== 'LOBBY' && is3DActive()) {
          window.Codenames3D.syncState(cur, {
            localShowMeaning,
            spymasterOperativeView,
            inspectedCardIndex,
            fxEnabled: Boolean(ensureFx(cur)?.isEnabled?.() ?? true),
            audioEnabled,
          });
          window.Codenames3D.enqueueFx(cur.fxEvents || [], {
            replayAll: justStartedFromLobby,
            enabled: Boolean(ensureFx(cur)?.isEnabled?.() ?? true),
            audioEnabled,
          });
        }
      })
      .catch(() => {
        cn3dActivated = false;
        webglFailed = true;
        if (el.viewRoot) el.viewRoot.classList.remove('cn-mode-3d');
        if (ctx) ctx.showToast('Không thể khởi tạo 3D — đã chuyển về chế độ 2D.', true);
      });
  }

  function renderCardInspector(state) {
    if (!el.cn3dCardInspector) return;
    if (!is3DActive() || inspectedCardIndex === null || !state || !Array.isArray(state.board)) {
      el.cn3dCardInspector.classList.add('hidden');
      el.cn3dCardInspector.innerHTML = '';
      return;
    }
    const card = state.board.find((c) => c.index === inspectedCardIndex);
    if (!card) {
      el.cn3dCardInspector.classList.add('hidden');
      el.cn3dCardInspector.innerHTML = '';
      return;
    }
    const isSpymasterView = state.myRole === 'SPYMASTER' && !spymasterOperativeView;
    const assistMode = state.config?.meaningAssist || 'show';
    const allowMeaning =
      card.revealed ||
      state.phase === 'GAME_OVER' ||
      isSpymasterView ||
      (assistMode !== 'off' && localShowMeaning);
    const canOperate =
      state.phase === 'CN_GUESS' &&
      !card.revealed &&
      state.myRole === 'OPERATIVE' &&
      state.myTeam === state.currentTeam;
    const isMarkedByMe = Array.isArray(card.markedBy) && card.markedBy.includes(state.myPlayerId);
    const markerNames = (card.markedBy || [])
      .map((pid) => (state.players || []).find((p) => p.id === pid)?.name || '')
      .filter(Boolean);

    el.cn3dCardInspector.classList.remove('hidden');
    el.cn3dCardInspector.innerHTML = `
      <div class="cn3d-insp-head">
        <div class="cn3d-insp-words">
          <div class="cn3d-insp-en">${escapeHtml((card.en || card.vi || '').toUpperCase())}${card.ipa ? ` <span class="cn3d-insp-meta">${escapeHtml(card.ipa)}</span>` : ''}</div>
          ${allowMeaning && card.vi ? `<div class="cn3d-insp-vi">${escapeHtml(card.vi)}</div>` : ''}
          ${card.revealed && card.color ? `<div class="cn3d-insp-meta">Đã lật: <strong>${escapeHtml(COLOR_LABEL_MAP[card.color] || card.color)}</strong></div>` : ''}
          ${!card.revealed && isSpymasterView && card.color ? `<div class="cn3d-insp-meta">Màu bí mật: <strong>${escapeHtml(COLOR_LABEL_MAP[card.color] || card.color)}</strong></div>` : ''}
          ${markerNames.length > 0 ? `<div class="cn3d-insp-meta">📌 Đánh dấu: ${escapeHtml(markerNames.join(', '))}</div>` : ''}
        </div>
        <button type="button" class="btn btn-xs btn-ghost" data-inspector-close aria-label="Đóng thẻ">✕</button>
      </div>
      <div class="cn3d-insp-actions">
        ${card.en ? `<button type="button" class="btn btn-xs btn-secondary" data-inspector-speak="${escapeHtml(card.en)}">🔊 Phát âm</button>` : ''}
        ${canOperate ? `<button type="button" class="btn btn-xs btn-secondary" data-inspector-mark="${card.index}">${isMarkedByMe ? '📍 Bỏ đánh dấu' : '📌 Đánh dấu nháp'}</button>` : ''}
        ${canOperate ? `<button type="button" class="btn btn-xs btn-primary" data-inspector-reveal="${card.index}">✅ Xác nhận lật thẻ</button>` : ''}
      </div>
    `;
  }

  function updateTimers(state, serverOffsetMs, timerTotalMs) {
    if (!state || !state.timerEndsAt) {
      if (el.timerPill) el.timerPill.textContent = '∞';
      if (el.timerBar) el.timerBar.style.width = '100%';
      return;
    }
    const remainingMs = Math.max(0, state.timerEndsAt - (Date.now() + serverOffsetMs));
    if (el.timerPill) {
      el.timerPill.textContent = `${formatCountdown(remainingMs)}s`;
    }
    if (el.timerBar) {
      const cfgSec =
        state.phase === 'CN_CLUE'
          ? Number(state.config?.clueTimerSec || 0)
          : state.phase === 'CN_GUESS'
            ? Number(state.config?.guessTimerSec || 0)
            : 0;
      const total = Math.max(1000, cfgSec > 0 ? cfgSec * 1000 : timerTotalMs || 90000);
      const pct = Math.max(0, Math.min(100, (remainingMs / total) * 100));
      el.timerBar.style.width = `${pct}%`;
    }
  }

  function init(pluginCtx) {
    ctx = pluginCtx;

    if (window.Codenames3D && el.cn3dCanvasWrap) {
      window.Codenames3D.init({
        canvasWrap: el.cn3dCanvasWrap,
        overlayEl: el.cn3dSeatOverlay,
        toastLayerEl: el.cn3dToastLayer,
        focusBarEl: el.cn3dFocusBar,
        focusNameEl: el.cn3dFocusName,
        onCardSelect: (cardIdx) => {
          const st = ctx.getState();
          if (!st || st.phase === 'LOBBY') return;
          inspectedCardIndex = inspectedCardIndex === cardIdx ? null : cardIdx;
          renderCardInspector(st);
          if (window.Codenames3D && is3DActive()) {
            window.Codenames3D.syncState(st, {
              localShowMeaning,
              spymasterOperativeView,
              inspectedCardIndex,
              audioEnabled,
            });
          }
        },
        onCameraModeChange: (mode) => updateCamModeButton(mode),
        onFallback: () => {
          webglFailed = true;
          cn3dActivated = false;
          if (el.viewRoot) el.viewRoot.classList.remove('cn-mode-3d');
          if (el.btnToggle3d) el.btnToggle3d.textContent = '🧊 3D';
          if (ctx) ctx.showToast('Thiết bị không hỗ trợ WebGL — đã tự chuyển sang 2D.', true);
        },
      });
    }

    if (el.btnToggle3d) {
      el.btnToggle3d.addEventListener('click', () => {
        if (webglFailed) {
          ctx.showToast('Thiết bị không hỗ trợ WebGL để bật 3D.', true);
          return;
        }
        viewMode = viewMode === '3d' ? '2d' : '3d';
        try {
          if (typeof localStorage !== 'undefined') localStorage.setItem('cn_view_mode', viewMode);
        } catch {
          // ignore
        }
        if (viewMode === '2d' && window.Codenames3D && cn3dActivated) {
          window.Codenames3D.deactivate();
          cn3dActivated = false;
        }
        const st = ctx.getState();
        if (st && st.phase !== 'LOBBY') renderGame(st);
      });
    }
    if (el.btnCamMode) {
      el.btnCamMode.addEventListener('click', () => {
        if (window.Codenames3D && is3DActive()) {
          const next = window.Codenames3D.cycleCameraMode();
          updateCamModeButton(next);
        }
      });
    }
    if (el.btnZoomIn) {
      el.btnZoomIn.addEventListener('click', () => {
        if (window.Codenames3D && is3DActive()) window.Codenames3D.adjustZoom(1);
      });
    }
    if (el.btnZoomOut) {
      el.btnZoomOut.addEventListener('click', () => {
        if (window.Codenames3D && is3DActive()) window.Codenames3D.adjustZoom(-1);
      });
    }
    if (el.btnToggleAudio) {
      el.btnToggleAudio.addEventListener('click', () => {
        audioEnabled = !audioEnabled;
        el.btnToggleAudio.textContent = audioEnabled ? '🔊 Âm' : '🔇 Tắt âm';
      });
    }
    if (el.btnCn3dClearFocus) {
      el.btnCn3dClearFocus.addEventListener('click', () => {
        if (window.Codenames3D && is3DActive()) window.Codenames3D.clearFocus();
      });
    }
    if (el.cn3dCardInspector) {
      el.cn3dCardInspector.addEventListener('click', (e) => {
        const closeBtn = e.target.closest('button[data-inspector-close]');
        if (closeBtn) {
          inspectedCardIndex = null;
          const st = ctx.getState();
          renderCardInspector(st);
          if (st && window.Codenames3D && is3DActive()) {
            window.Codenames3D.syncState(st, { inspectedCardIndex: null });
          }
          return;
        }
        const speakBtn = e.target.closest('button[data-inspector-speak]');
        if (speakBtn) {
          speakEnglish(speakBtn.dataset.inspectorSpeak);
          return;
        }
        const markBtn = e.target.closest('button[data-inspector-mark]');
        if (markBtn) {
          ctx.emitGameEvent('cn:markCard', { cardIndex: Number(markBtn.dataset.inspectorMark) });
          return;
        }
        const revBtn = e.target.closest('button[data-inspector-reveal]');
        if (revBtn) {
          const idx = Number(revBtn.dataset.inspectorReveal);
          inspectedCardIndex = null;
          if (el.cn3dCardInspector) el.cn3dCardInspector.classList.add('hidden');
          ctx.emitGameEvent('cn:revealCard', { cardIndex: idx });
        }
      });
    }

    // Lobby config handlers
    if (el.cfgBoardSizeGroup) {
      el.cfgBoardSizeGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-cnboardsize]');
        if (!btn) return;
        ctx.emitAck('lobby:updateConfig', { boardSize: Number(btn.dataset.cnboardsize) });
      });
    }
    if (el.cfgClueLimitGroup) {
      el.cfgClueLimitGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-cncluelimit]');
        if (!btn) return;
        ctx.emitAck('lobby:updateConfig', { clueCharLimit: Number(btn.dataset.cncluelimit) });
      });
    }
    if (el.cfgLangModeGroup) {
      el.cfgLangModeGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-cnlang]');
        if (!btn) return;
        ctx.emitAck('lobby:updateConfig', { languageMode: btn.dataset.cnlang });
      });
    }
    if (el.cfgAssistGroup) {
      el.cfgAssistGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-cnassist]');
        if (!btn) return;
        ctx.emitAck('lobby:updateConfig', { meaningAssist: btn.dataset.cnassist });
      });
    }
    if (el.cfgLevelGroup) {
      el.cfgLevelGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-cnlevel]');
        if (!btn) return;
        ctx.emitAck('lobby:updateConfig', { level: btn.dataset.cnlevel });
      });
    }
    if (el.cfgClueTimerGroup) {
      el.cfgClueTimerGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-cncluetimer]');
        if (!btn) return;
        ctx.emitAck('lobby:updateConfig', { clueTimerSec: Number(btn.dataset.cncluetimer) });
      });
    }
    if (el.cfgGuessTimerGroup) {
      el.cfgGuessTimerGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-cnguesstimer]');
        if (!btn) return;
        ctx.emitAck('lobby:updateConfig', { guessTimerSec: Number(btn.dataset.cnguesstimer) });
      });
    }
    if (el.btnTopicsAll) {
      el.btnTopicsAll.addEventListener('click', () => {
        ctx.emitAck('lobby:updateConfig', { topics: ['all'] });
      });
    }
    if (el.cfgTopicsGrid) {
      el.cfgTopicsGrid.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-cntopic]');
        if (!btn) return;
        const st = ctx.getState();
        const cfg = st?.lobbyConfigs?.codenames || {};
        const topicId = btn.dataset.cntopic;
        const current = Array.isArray(cfg.topics) ? cfg.topics : ['all'];
        let next;
        if (current.includes('all')) {
          next = [topicId];
        } else if (current.includes(topicId)) {
          next = current.filter((t) => t !== topicId);
          if (next.length === 0) next = ['all'];
        } else {
          next = [...current, topicId];
        }
        ctx.emitAck('lobby:updateConfig', { topics: next });
      });
    }
    if (el.btnRandomizeTeams) {
      el.btnRandomizeTeams.addEventListener('click', () => {
        ctx.emitGameEvent('cn:randomizeTeams', {});
      });
    }
    if (el.lobbyTeams) {
      el.lobbyTeams.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-cnseat-player]');
        if (!btn) return;
        ctx.emitGameEvent('cn:pickSeat', {
          targetPlayerId: btn.dataset.cnseatPlayer,
          team: btn.dataset.cnseatTeam,
          role: btn.dataset.cnseatRole,
        });
      });
    }

    // Learning toolbar buttons
    if (el.btnToggleMeaning) {
      el.btnToggleMeaning.addEventListener('click', () => {
        localShowMeaning = !localShowMeaning;
        const st = ctx.getState();
        if (st && st.phase !== 'LOBBY') renderGame(st);
      });
    }
    if (el.btnSpymasterPeek) {
      el.btnSpymasterPeek.addEventListener('click', () => {
        spymasterOperativeView = !spymasterOperativeView;
        const st = ctx.getState();
        if (st && st.phase !== 'LOBBY') renderGame(st);
      });
    }
    if (el.btnToggleFx) {
      el.btnToggleFx.addEventListener('click', () => {
        const fx = ensureFx(ctx.getState());
        if (fx) {
          fx.setEnabled(!fx.isEnabled());
          syncFxButton();
        }
      });
    }

    // Board interactions (speak, peek, mark/aim, confirm flip)
    if (el.stageShell) {
      el.stageShell.addEventListener('click', (e) => {
        const speakBtn = e.target.closest('[data-cnspeak]');
        if (speakBtn) {
          e.stopPropagation();
          speakEnglish(speakBtn.dataset.cnspeak);
          return;
        }

        const peekBtn = e.target.closest('[data-cnpeek]');
        if (peekBtn) {
          e.stopPropagation();
          const idx = Number(peekBtn.dataset.cnpeek);
          if (peekedCardIndices.has(idx)) peekedCardIndices.delete(idx);
          else peekedCardIndices.add(idx);
          const st = ctx.getState();
          if (st) renderBoard(st);
          return;
        }

        const flipBtn = e.target.closest('[data-cnflip]');
        if (flipBtn) {
          e.stopPropagation();
          const idx = Number(flipBtn.dataset.cnflip);
          aimedCardIndex = null;
          ctx.emitGameEvent('cn:revealCard', { cardIndex: idx });
          return;
        }

        const endTurnBtn = e.target.closest('#cn-btn-end-turn');
        if (endTurnBtn) {
          ctx.emitGameEvent('cn:endTurn', {});
          return;
        }

        const restartBtn = e.target.closest('#cn-btn-restart-lobby');
        if (restartBtn) {
          ctx.emitAck('game:restart', {});
          return;
        }

        const filterBtn = e.target.closest('[data-cnvfilter]');
        if (filterBtn) {
          vocabFilter = filterBtn.dataset.cnvfilter;
          const st = ctx.getState();
          if (st) renderGameOver(st);
          return;
        }

        const reactBtn = e.target.closest('[data-cnreact]');
        if (reactBtn) {
          ctx.emitGameEvent('cn:react', {
            targetId: reactBtn.dataset.cnreactTo,
            reaction: reactBtn.dataset.cnreact,
          });
          return;
        }

        const openForbiddenBtn = e.target.closest('[data-cnopenforbidden]');
        if (openForbiddenBtn) {
          const st = ctx.getState();
          if (st && st.myRole === 'SPYMASTER' && st.phase !== 'GAME_OVER') {
            chatOpen = false;
            logsOpen = false;
            vocabOpen = false;
            forbiddenOpen = true;
            if (el.chatDrawer) el.chatDrawer.classList.add('hidden');
            if (el.logDrawer) el.logDrawer.classList.add('hidden');
            if (el.vocabDrawer) el.vocabDrawer.classList.add('hidden');
            if (el.forbiddenDrawer) el.forbiddenDrawer.classList.remove('hidden');
            renderDrawers(st);
          }
          return;
        }

        const cardEl = e.target.closest('.cn-card[data-card-index]');
        if (cardEl && !cardEl.classList.contains('revealed')) {
          const st = ctx.getState();
          if (
            !st ||
            st.phase !== 'CN_GUESS' ||
            st.myTeam !== st.currentTeam ||
            st.myRole !== 'OPERATIVE'
          ) {
            return;
          }
          const idx = Number(cardEl.dataset.cardIndex);
          aimedCardIndex = aimedCardIndex === idx ? null : idx;
          ctx.emitGameEvent('cn:markCard', { cardIndex: idx });
        }
      });

      el.stageShell.addEventListener('input', (e) => {
        if (e.target && e.target.id === 'cn-clue-word-input') {
          draftClueText = e.target.value;
          updateClueLiveFeedback(ctx.getState());
        }
      });

      el.stageShell.addEventListener('change', (e) => {
        if (e.target && e.target.id === 'cn-clue-count-select') {
          draftClueCount = e.target.value;
        }
      });

      el.stageShell.addEventListener('submit', async (e) => {
        if (e.target && e.target.id === 'cn-clue-form') {
          e.preventDefault();
          const st = ctx.getState();
          const wordInput = document.getElementById('cn-clue-word-input');
          const countSelect = document.getElementById('cn-clue-count-select');
          const rawWord = wordInput ? wordInput.value : '';
          const count = countSelect ? countSelect.value : '1';
          const check = validateClueWordClient(rawWord, st?.board || [], {
            maxChars: st?.config?.clueCharLimit || 30,
          });
          if (!check.ok) {
            ctx.showToast(check.error, true);
            updateClueLiveFeedback(st);
            return;
          }
          const res = await ctx.emitGameEvent('cn:giveClue', { word: check.cleanWord, count });
          if (res && res.ok) {
            draftClueText = '';
          }
        }
      });
    }

    // Drawers
    const closeAllDrawers = () => {
      chatOpen = false;
      logsOpen = false;
      vocabOpen = false;
      forbiddenOpen = false;
      if (el.chatDrawer) el.chatDrawer.classList.add('hidden');
      if (el.logDrawer) el.logDrawer.classList.add('hidden');
      if (el.vocabDrawer) el.vocabDrawer.classList.add('hidden');
      if (el.forbiddenDrawer) el.forbiddenDrawer.classList.add('hidden');
    };

    if (el.btnToggleChat) {
      el.btnToggleChat.addEventListener('click', () => {
        const next = !chatOpen;
        closeAllDrawers();
        chatOpen = next;
        if (el.chatDrawer) el.chatDrawer.classList.toggle('hidden', !chatOpen);
        const st = ctx.getState();
        if (st) renderDrawers(st);
      });
    }
    if (el.btnCloseChat) el.btnCloseChat.addEventListener('click', closeAllDrawers);

    if (el.btnToggleLogs) {
      el.btnToggleLogs.addEventListener('click', () => {
        const next = !logsOpen;
        closeAllDrawers();
        logsOpen = next;
        if (el.logDrawer) el.logDrawer.classList.toggle('hidden', !logsOpen);
        const st = ctx.getState();
        if (st) renderDrawers(st);
      });
    }
    if (el.btnCloseLogs) el.btnCloseLogs.addEventListener('click', closeAllDrawers);

    if (el.btnToggleVocab) {
      el.btnToggleVocab.addEventListener('click', () => {
        const next = !vocabOpen;
        closeAllDrawers();
        vocabOpen = next;
        if (el.vocabDrawer) el.vocabDrawer.classList.toggle('hidden', !vocabOpen);
        const st = ctx.getState();
        if (st) renderDrawers(st);
      });
    }
    if (el.btnCloseVocab) el.btnCloseVocab.addEventListener('click', closeAllDrawers);

    if (el.btnToggleForbidden) {
      el.btnToggleForbidden.addEventListener('click', () => {
        const st = ctx.getState();
        if (!st || st.myRole !== 'SPYMASTER' || st.phase === 'GAME_OVER') return;
        const next = !forbiddenOpen;
        closeAllDrawers();
        forbiddenOpen = next;
        if (el.forbiddenDrawer) el.forbiddenDrawer.classList.toggle('hidden', !forbiddenOpen);
        renderDrawers(st);
      });
    }
    if (el.btnCloseForbidden) el.btnCloseForbidden.addEventListener('click', closeAllDrawers);

    if (el.forbiddenFilterGroup) {
      el.forbiddenFilterGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-cnffilter]');
        if (!btn) return;
        forbiddenFilter = btn.dataset.cnffilter;
        const st = ctx.getState();
        if (st) renderDrawers(st);
      });
    }

    if (el.forbiddenTestInput) {
      el.forbiddenTestInput.addEventListener('input', () => {
        updateForbiddenTestFeedback(ctx.getState());
      });
    }

    if (el.vocabDrawerList) {
      el.vocabDrawerList.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-cnspeak]');
        if (btn) speakEnglish(btn.dataset.cnspeak);
      });
    }

    if (el.chatTabs) {
      el.chatTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-cnchannel]');
        if (!btn) return;
        activeChatChannel = btn.dataset.cnchannel;
        const st = ctx.getState();
        if (st) renderDrawers(st);
      });
    }

    if (el.chatForm) {
      el.chatForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const text = el.chatInput ? el.chatInput.value.trim() : '';
        if (!text) return;
        const res = await ctx.emitGameEvent('cn:chat', {
          channel: activeChatChannel,
          text,
        });
        if (res && res.ok && el.chatInput) {
          el.chatInput.value = '';
        }
      });
    }
  }

  window.GameRegistry.register({
    id: 'codenames',
    name: 'Codenames Anh–Việt',
    icon: '🔤',
    minPlayers: 4,
    maxPlayers: 8,
    viewId: 'view-codenames',
    lobbyContainerId: 'lobby-config-codenames',
    rulesContentId: 'rules-content-codenames',
    rulesTabLabel: '🔤 Codenames Anh–Việt (4–8)',
    phaseDurationsMs: CN_PHASE_DURATIONS_MS,
    init,
    renderLobby,
    getStartStatus,
    renderGame,
    updateTimers,
    onStateChange: (nextState, prevPhase) => {
      if (prevPhase === 'LOBBY' && nextState.phase !== 'LOBBY') {
        justStartedFromLobby = true;
        lastSeenChatSeq = 0;
        lastSeenLogSeq = 0;
        lastDockSignature = '';
        forbiddenOpen = false;
        forbiddenFilter = 'all';
        draftClueText = '';
        draftClueCount = '2';
        lastClueTurnKey = '';
        if (el.forbiddenTestInput) el.forbiddenTestInput.value = '';
        if (el.forbiddenDrawer) el.forbiddenDrawer.classList.add('hidden');
        if (fxController) fxController.reset();
      }
      if (nextState.phase === 'LOBBY') {
        lastBoardGameSignature = '';
        lastDockSignature = '';
        forbiddenOpen = false;
        draftClueText = '';
        lastClueTurnKey = '';
        inspectedCardIndex = null;
        if (el.viewRoot) el.viewRoot.classList.remove('cn-mode-3d');
        if (el.cn3dCardInspector) el.cn3dCardInspector.classList.add('hidden');
        if (window.Codenames3D && cn3dActivated) {
          window.Codenames3D.deactivate();
          cn3dActivated = false;
        }
        if (window.Codenames3D && typeof window.Codenames3D.resetFx === 'function') {
          window.Codenames3D.resetFx();
        }
        if (el.forbiddenDrawer) el.forbiddenDrawer.classList.add('hidden');
        if (fxController) fxController.reset();
      }
    },
    getNoteRoles: () => [
      { id: 'RED_KEY', label: '🔴 Đỏ?' },
      { id: 'BLUE_KEY', label: '🔵 Xanh?' },
      { id: 'DANGER', label: '💀 Sát thủ!' },
    ],
  });
})();
