(() => {
  'use strict';

  const { escapeHtml } = window.GameRegistry;
  const { formatCountdown } = window.RoundTable;

  const DC_PHASE_DURATIONS_MS = {
    DC_ROLE_REVEAL: 10000,
    DC_MURDER_PICK: 60000,
    DC_CLEVER_PICK: 45000,
    DC_ALLIES_ACTION: 45000,
    DC_FORENSIC_SETUP: 90000,
    DC_FORENSIC_ADD_CLUE: 60000,
    DC_EVENT_RESOLVE: 45000,
    DC_WITNESS_HUNT: 90000,
  };

  const ROLE_META = {
    FORENSIC: { label: 'Pháp y', icon: '🧑‍🔬', team: 'POLICE' },
    MURDERER: { label: 'Sát thủ', icon: '🔪', team: 'MURDERER' },
    INVESTIGATOR: { label: 'Cảnh sát', icon: '👮', team: 'POLICE' },
    ACCOMPLICE: { label: 'Đồng phạm', icon: '🤝', team: 'MURDERER' },
    CLEVER_ACCOMPLICE: { label: 'Đồng phạm tinh ranh', icon: '🦊', team: 'MURDERER' },
    WITNESS: { label: 'Nhân chứng', icon: '👁️', team: 'POLICE' },
    LAB_TECH: { label: 'Kỹ thuật viên', icon: '🧪', team: 'POLICE' },
    INSIDE_MAN: { label: 'Nội gián', icon: '🕵️', team: 'MURDERER' },
  };

  const VI_STOPWORDS = new Set([
    'cua','va','bi','da','co','khong','tren','duoi','bang','cai','con','chiec','soi','manh','vet','dau',
    'tam','cuon','to','doi','hop','tui','chai','lo','vien','qua','cay','nguoi','mau','nho','lon','cu','moi',
    'mot','hai','cho','trong','ngoai','hinh','dang','chua','dinh','gay','nut','vo','rach','ban','sach','uon',
    'hep','nhe','nang','day','mong','dai','ngan','den','trang','do','xanh','vang','xam','nau','bac','dong',
    'nhua','giay','vai','sat','thep','kim','loai','nha',
  ]);
  const VI_SHORT_STOPWORDS = new Set([
    'và','của','là','có','đi','ra','về','từ','bị','vì','ở','đồ','cũ','đỏ','tờ','bộ','vỏ','lọ','đã','bề','dư','bơ','nó','nữ','tú','in',
  ]);
  const LEET_MAP = { '0': 'o', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't', '8': 'b', '!': 'i' };

  function normText(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/đ/g, 'd')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function decodeLeet(raw) {
    const base = String(raw || '').toLowerCase();
    const mapped = base.replace(/[034@5$78!]/g, (c) => LEET_MAP[c] || c);
    const out = new Set();
    const b = normText(base);
    if (b) out.add(b);
    if (mapped.includes('1')) {
      const vl = normText(mapped.replace(/1/g, 'l'));
      const vi = normText(mapped.replace(/1/g, 'i'));
      if (vl) out.add(vl);
      if (vi) out.add(vi);
    } else {
      const vm = normText(mapped);
      if (vm) out.add(vm);
    }
    return Array.from(out);
  }

  function collapseRep(s) {
    return String(s || '').replace(/(.)\1+/g, '$1');
  }

  function revStr(s) {
    return String(s || '').split('').reverse().join('');
  }

  function isAdjSwap(a, b) {
    if (!a || !b || a.length !== b.length || a.length < 5 || a === b) return false;
    const d = [];
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) {
        d.push(i);
        if (d.length > 2) return false;
      }
    }
    return d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]];
  }

  function isOneInsDel(a, b) {
    if (Math.abs(a.length - b.length) !== 1) return false;
    const sh = a.length < b.length ? a : b;
    const lg = a.length < b.length ? b : a;
    let i = 0;
    let j = 0;
    let skip = 0;
    while (i < sh.length && j < lg.length) {
      if (sh[i] === lg[j]) { i += 1; j += 1; } else {
        skip += 1;
        if (skip > 1) return false;
        j += 1;
      }
    }
    return true;
  }

  function isSingleEditBypass(ct, target) {
    if (!ct || !target || ct === target) return false;
    const minL = Math.min(ct.length, target.length);
    const maxL = Math.max(ct.length, target.length);
    if (minL >= 6) {
      if (ct.length === target.length) {
        let diff = 0;
        for (let i = 0; i < ct.length; i += 1) {
          if (ct[i] !== target[i]) { diff += 1; if (diff > 1) return false; }
        }
        return diff <= 1;
      }
      return isOneInsDel(ct, target);
    }
    if (maxL >= 5 && minL >= 4 && isOneInsDel(ct, target)) return true;
    return false;
  }

  function collectSlices(tokens, maxSpan = 6) {
    const out = [];
    for (let i = 0; i < tokens.length; i += 1) {
      let acc = tokens[i];
      let allSingle = tokens[i].length === 1;
      for (let j = i + 1; j < tokens.length && j - i < maxSpan; j += 1) {
        acc += tokens[j];
        if (tokens[j].length !== 1) allSingle = false;
        out.push({ text: acc, allSingle });
      }
    }
    return out;
  }

  function previewValidateForensicNote(raw, st) {
    const clean = String(raw || '').normalize('NFC').trim().replace(/\s+/g, ' ');
    const maxChars = (st && st.forensicNoteMeta && st.forensicNoteMeta.maxChars) || 30;
    if (!clean) return { ok: true, empty: true, clean: '' };
    if (clean.length > maxChars) {
      return { ok: false, error: `Quá dài: tối đa ${maxChars} ký tự (hiện có ${clean.length}).` };
    }
    const nNorm = normText(clean);
    if (!nNorm) return { ok: false, error: 'Ghi chú không hợp lệ.' };

    const metaRes = [
      /\b[a-g]\s*[1-7]\b/,
      /\b[1-7]\s*[a-g]\b/,
      /\b(?:hang|cot|dong|o|the)\s*(?:so\s*)?(?:[1-9]|1[0-2]|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi|dau|cuoi|giua|tren|duoi|trai|phai|ngang|doc|cheo)\b/,
      /\b(?:nguoi|ghe|nghi\s*pham|ho\s*so|ban|ong|ba)\s*(?:so|thu)?\s*(?:[1-9]|1[0-2]|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi|dau|cuoi|giua)\b/,
      /\bso\s*(?:[1-9]|1[0-2])\b/,
      /\b(?:la|the|cot|hang|o)\s*(?:do|xanh|hung\s*khi|tang\s*vat)\b/,
      /\b(?:hung\s*khi|tang\s*vat)\s*(?:so|thu|dau|cuoi)\b/,
      /\b(?:sat\s*thu\s+la|hung\s*thu\s+la|dong\s*pham|nhan\s*chung|noi\s*gian|ky\s*thuat\s*vien)\b/,
      /\bchu\s+[a-z]\b/,
      /\b(?:chu\s+cai|chu\s+dau|chu\s+cuoi|bat\s+dau\s+bang|ket\s+thuc\s+bang|row|col|column|corner|diagonal)\b/,
    ];
    for (const re of metaRes) {
      if (re.test(nNorm)) {
        return { ok: false, error: 'Không được gợi ý vị trí, số ghế, màu/thứ tự lá, chữ cái hoặc vai trò!' };
      }
    }

    const variants = decodeLeet(clean);
    const tokensSet = new Set();
    const compacts = [];
    const slices = [];
    variants.forEach((v) => {
      const toks = v.split(' ').filter(Boolean);
      toks.forEach((t) => tokensSet.add(t));
      compacts.push(v.replace(/\s+/g, ''));
      collectSlices(toks, 6).forEach((sl) => slices.push(sl.text));
    });
    const tokens = Array.from(tokensSet);
    const lowerToks = clean.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
    const lowerSingle = collectSlices(lowerToks, 6).filter((s) => s.allSingle).map((s) => s.text);

    const suspects = (st.players || []).filter((p) => !p.isForensic);
    for (const sup of suspects) {
      const sNorm = normText(sup.name);
      const sComp = sNorm.replace(/\s+/g, '');
      if (!sComp) continue;
      if (
        (sNorm.length >= 2 && variants.some((v) => v === sNorm || (sNorm.length >= 3 && ` ${v} `.includes(` ${sNorm} `)))) ||
        (sComp.length >= 3 && (compacts.some((c) => c.includes(sComp)) || slices.includes(sComp)))
      ) {
        return { ok: false, error: `Bị chặn: chứa tên nghi phạm [${sup.name}]!` };
      }
      const sRaw = String(sup.name).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
      for (let i = 0; i < sRaw.length; i += 1) {
        const stTok = normText(sRaw[i]);
        const lo = sRaw[i].toLowerCase();
        if (stTok.length < 2) continue;
        if (stTok.length === 2) {
          if (lowerToks.includes(lo) || lowerSingle.includes(lo)) {
            return { ok: false, error: `Bị chặn: trùng tên nghi phạm [${sup.name}]!` };
          }
          continue;
        }
        if (
          slices.includes(stTok) ||
          tokens.some(
            (nt) =>
              nt === stTok ||
              (nt.length >= stTok.length && collapseRep(nt) === collapseRep(stTok)) ||
              (stTok.length >= 5 && nt === revStr(stTok)) ||
              isAdjSwap(nt, stTok) ||
              (stTok.length >= 4 && isSingleEditBypass(nt, stTok)),
          )
        ) {
          return { ok: false, error: `Bị chặn: gần giống tên nghi phạm [${sup.name}]!` };
        }
      }
    }

    for (const sup of suspects) {
      const allCards = [...(sup.meansCards || []), ...(sup.clueCards || [])];
      for (const card of allCards) {
        const cNorm = normText(card.name);
        const cComp = cNorm.replace(/\s+/g, '');
        if (!cComp) continue;
        if (
          variants.some((v, i) => (cNorm.length >= 3 && v.includes(cNorm)) || (cComp.length >= 4 && compacts[i].includes(cComp))) ||
          (cComp.length >= 4 && (slices.includes(cComp) || slices.some((sl) => sl.length >= cComp.length && collapseRep(sl) === collapseRep(cComp))))
        ) {
          return { ok: false, error: `Bị chặn: trùng/chứa thẻ [${card.name}] trên bàn!` };
        }
        const rawToks = String(card.name).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
        const cToks = rawToks.map(normText).filter(Boolean);
        for (let i = 0; i < cToks.length - 1; i += 1) {
          const pc = cToks[i] + cToks[i + 1];
          if (pc.length < 4) continue;
          if (
            compacts.some((nc) => nc.includes(pc)) ||
            slices.includes(pc) ||
            tokens.some(
              (nt) =>
                nt === pc ||
                (nt.length >= pc.length && collapseRep(nt) === collapseRep(pc)) ||
                (pc.length >= 5 && nt === revStr(pc)) ||
                isAdjSwap(nt, pc) ||
                isSingleEditBypass(nt, pc),
            )
          ) {
            return { ok: false, error: `Bị chặn: chứa cụm từ của thẻ [${card.name}]!` };
          }
        }
        for (let i = 0; i < cToks.length; i += 1) {
          const vt = cToks[i];
          const lo = (rawToks[i] || vt).toLowerCase();
          if (vt.length < 2 || VI_STOPWORDS.has(vt) || VI_SHORT_STOPWORDS.has(lo)) continue;
          if (vt.length === 2) {
            if (lowerToks.includes(lo) || lowerSingle.includes(lo)) {
              return { ok: false, error: `Bị chặn: trùng từ khóa "${rawToks[i]}" của [${card.name}]!` };
            }
            continue;
          }
          if (
            slices.includes(vt) ||
            tokens.some(
              (nt) =>
                nt.length >= 3 &&
                !VI_STOPWORDS.has(nt) &&
                (nt === vt ||
                  (nt.length >= vt.length && collapseRep(nt) === collapseRep(vt)) ||
                  (vt.length >= 5 && nt === revStr(vt)) ||
                  isAdjSwap(nt, vt) ||
                  (vt.length >= 5 && isSingleEditBypass(nt, vt))),
            )
          ) {
            return { ok: false, error: `Bị chặn: trùng/gần giống "${rawToks[i]}" của [${card.name}]!` };
          }
        }
      }
    }
    return { ok: true, clean };
  }

  let ctx = null;
  let fxController = null;
  let hideMyRole = false;
  let cardMode = 'accuse'; // 'accuse' | 'mark' | 'ping'
  let sceneCollapsedMobile = false;
  let draftSelection = { targetPlayerId: null, meansId: null, clueId: null };
  let draftBullets = {}; // tileId -> optionIndex
  let draftRebullet = {}; // tileId -> optionIndex (for PLOT_TWIST)
  let draftFreshMove = null; // { tileId, optionIndex }
  let draftForensicNote = '';
  let lastSeenChatLen = 0;
  let lastSeenLogLen = 0;
  let lastPhaseKey = '';
  let lastGameSignature = '';
  let justStarted = false;

  const el = {
    // Lobby
    forensicModeGroup: document.getElementById('dc-cfg-forensic-mode'),
    forensicSelect: document.getElementById('dc-cfg-forensic-player'),
    cardsPerTypeGroup: document.getElementById('dc-cfg-cards-group'),
    roundDurGroup: document.getElementById('dc-cfg-timer-group'),
    noteToggleGroup: document.getElementById('dc-cfg-note-toggle'),
    noteLimitWrap: document.getElementById('dc-cfg-note-limit-wrap'),
    noteLimitGroup: document.getElementById('dc-cfg-note-limit'),
    rolePresetGroup: document.getElementById('dc-cfg-preset-group'),
    roleToggles: document.getElementById('dc-cfg-role-toggles'),
    lobbySummary: document.getElementById('dc-lobby-summary'),
    lobbyValidation: document.getElementById('dc-lobby-validation'),

    // Game Stage
    roomCode: document.getElementById('dc-room-code'),
    waveBadge: document.getElementById('dc-wave-badge'),
    timerPill: document.getElementById('dc-timer-pill'),
    btnChat: document.getElementById('btn-dc-open-chat'),
    chatBadge: document.getElementById('dc-chat-badge'),
    btnLogs: document.getElementById('btn-dc-open-logs'),
    logBadge: document.getElementById('dc-log-badge'),
    btnHistory: document.getElementById('btn-dc-open-history'),
    btnLeave: document.getElementById('btn-dc-leave'),
    btnToggleFx: document.getElementById('btn-dc-toggle-fx'),

    stageWrap: document.getElementById('dc-stage-wrap'),
    fxLayer: document.getElementById('dc-fx-layer'),
    roleStrip: document.getElementById('dc-role-strip'),
    scenePanel: document.getElementById('dc-scene-panel'),
    btnToggleScene: document.getElementById('btn-dc-toggle-scene'),
    sceneBody: document.getElementById('dc-scene-body'),
    phaseBanner: document.getElementById('dc-phase-banner'),
    suspectsGrid: document.getElementById('dc-suspects-grid'),
    bottomBar: document.getElementById('dc-bottom-bar'),

    // Drawers
    chatDrawer: document.getElementById('dc-chat-drawer'),
    btnCloseChat: document.getElementById('btn-dc-close-chat'),
    chatMessages: document.getElementById('dc-chat-messages'),
    chatForm: document.getElementById('dc-chat-form'),
    chatInput: document.getElementById('dc-chat-input'),
    chatSendBtn: document.getElementById('dc-chat-send-btn'),
    chatLockHint: document.getElementById('dc-chat-lock-hint'),

    logDrawer: document.getElementById('dc-log-drawer'),
    btnCloseLogs: document.getElementById('btn-dc-close-logs'),
    logList: document.getElementById('dc-log-list'),

    historyDrawer: document.getElementById('dc-history-drawer'),
    btnCloseHistory: document.getElementById('btn-dc-close-history'),
    historyBody: document.getElementById('dc-history-body'),
  };

  function ensureFx() {
    if (!fxController && window.DeceptionFX && el.stageWrap && el.fxLayer) {
      fxController = window.DeceptionFX.createFxController({
        arenaEl: el.stageWrap,
        rootEl: el.stageWrap,
        layerEl: el.fxLayer,
        getPlayerName: (id) => {
          const st = ctx ? ctx.getState() : null;
          const p = st && st.players ? st.players.find((pl) => pl.id === id) : null;
          return p ? p.name : 'Người chơi';
        },
      });
    }
    return fxController;
  }

  function getMarkStorageKey(roomCode) {
    return `dc_marks_${roomCode || 'ROOM'}`;
  }

  function loadMarks(roomCode) {
    try {
      const raw = localStorage.getItem(getMarkStorageKey(roomCode));
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function saveMarks(roomCode, marks) {
    try {
      localStorage.setItem(getMarkStorageKey(roomCode), JSON.stringify(marks));
    } catch {
      // ignore storage errors
    }
  }

  function toggleCardMark(roomCode, ownerId, cardType, cardId) {
    const key = `${ownerId}:${cardType}:${cardId}`;
    const marks = loadMarks(roomCode);
    const cur = marks[key] || '';
    const next = cur === '' ? 'star' : cur === 'star' ? 'cross' : '';
    if (!next) delete marks[key];
    else marks[key] = next;
    saveMarks(roomCode, marks);
  }

  function resetDraftSelection() {
    draftSelection = { targetPlayerId: null, meansId: null, clueId: null };
  }

  function clearFxIfNeeded(st) {
    const fx = ensureFx();
    if (!fx || !st) return;
    if (st.phase === 'LOBBY') {
      justStarted = true;
      fx.reset();
      return;
    }
    const sig = `${st.code}:${st.forensicId || ''}`;
    if (sig !== lastGameSignature) {
      lastGameSignature = sig;
      fx.enqueue(st.fxEvents || [], { replayAll: justStarted });
      justStarted = false;
    } else {
      fx.enqueue(st.fxEvents || []);
    }
  }

  function bindLobbyEvents() {
    if (el.forensicModeGroup) {
      el.forensicModeGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-dcfmode]');
        if (!btn || !ctx) return;
        const st = ctx.getState();
        if (!st || st.hostId !== st.myPlayerId) return;
        ctx.emitAck('lobby:updateConfig', { forensicMode: btn.dataset.dcfmode });
      });
    }
    if (el.forensicSelect) {
      el.forensicSelect.addEventListener('change', () => {
        if (!ctx) return;
        const st = ctx.getState();
        if (!st || st.hostId !== st.myPlayerId) return;
        ctx.emitAck('lobby:updateConfig', {
          forensicMode: 'host_pick',
          forensicPlayerId: el.forensicSelect.value || null,
        });
      });
    }
    if (el.cardsPerTypeGroup) {
      el.cardsPerTypeGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-dccards]');
        if (!btn || !ctx) return;
        ctx.emitAck('lobby:updateConfig', { cardsPerType: Number(btn.dataset.dccards) });
      });
    }
    if (el.roundDurGroup) {
      el.roundDurGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-dctimer]');
        if (!btn || !ctx) return;
        ctx.emitAck('lobby:updateConfig', { roundDurationSec: Number(btn.dataset.dctimer) });
      });
    }
    if (el.noteToggleGroup) {
      el.noteToggleGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-dcnote]');
        if (!btn || !ctx) return;
        ctx.emitAck('lobby:updateConfig', { enableForensicNote: btn.dataset.dcnote === 'true' });
      });
    }
    if (el.noteLimitGroup) {
      el.noteLimitGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-dcnotelimit]');
        if (!btn || !ctx) return;
        ctx.emitAck('lobby:updateConfig', { forensicNoteCharLimit: Number(btn.dataset.dcnotelimit) });
      });
    }
    if (el.rolePresetGroup) {
      el.rolePresetGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-dcpreset]');
        if (!btn || !ctx) return;
        ctx.emitAck('lobby:updateConfig', { rolePreset: btn.dataset.dcpreset });
      });
    }
    if (el.roleToggles) {
      el.roleToggles.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-dcflag]');
        if (!btn || !ctx) return;
        const st = ctx.getState();
        if (!st || st.hostId !== st.myPlayerId) return;
        const cfg = (st.lobbyConfigs && st.lobbyConfigs.deception) || st.gameConfig || {};
        const flag = btn.dataset.dcflag;
        ctx.emitAck('lobby:updateConfig', { [flag]: !cfg[flag], rolePreset: 'custom' });
      });
    }
  }

  function bindGameEvents() {
    if (el.btnLeave) {
      el.btnLeave.addEventListener('click', () => {
        if (!ctx) return;
        if (!window.confirm('Rời khỏi phòng Deception này?')) return;
        ctx.emitAck('room:leave', {});
      });
    }
    if (el.btnToggleFx) {
      el.btnToggleFx.addEventListener('click', () => {
        const fx = ensureFx();
        if (!fx) return;
        const next = !fx.isEnabled();
        fx.setEnabled(next);
        el.btnToggleFx.textContent = next ? '✨ FX' : '🔇 FX';
      });
    }
    if (el.btnToggleScene) {
      el.btnToggleScene.addEventListener('click', () => {
        sceneCollapsedMobile = !sceneCollapsedMobile;
        if (el.scenePanel) el.scenePanel.classList.toggle('collapsed', sceneCollapsedMobile);
        el.btnToggleScene.textContent = sceneCollapsedMobile ? 'Mở bảng' : 'Thu gọn';
      });
    }
    if (el.btnChat && el.chatDrawer) {
      el.btnChat.addEventListener('click', () => {
        const open = el.chatDrawer.classList.toggle('hidden') === false;
        if (open) {
          if (el.logDrawer) el.logDrawer.classList.add('hidden');
          if (el.historyDrawer) el.historyDrawer.classList.add('hidden');
          const st = ctx && ctx.getState();
          if (st && st.chat) lastSeenChatLen = st.chat.length;
          if (el.chatBadge) el.chatBadge.classList.add('hidden');
        }
      });
    }
    if (el.btnCloseChat && el.chatDrawer) {
      el.btnCloseChat.addEventListener('click', () => el.chatDrawer.classList.add('hidden'));
    }
    if (el.btnLogs && el.logDrawer) {
      el.btnLogs.addEventListener('click', () => {
        const open = el.logDrawer.classList.toggle('hidden') === false;
        if (open) {
          if (el.chatDrawer) el.chatDrawer.classList.add('hidden');
          if (el.historyDrawer) el.historyDrawer.classList.add('hidden');
          const st = ctx && ctx.getState();
          if (st && st.logs) lastSeenLogLen = st.logs.length;
          if (el.logBadge) el.logBadge.classList.add('hidden');
        }
      });
    }
    if (el.btnCloseLogs && el.logDrawer) {
      el.btnCloseLogs.addEventListener('click', () => el.logDrawer.classList.add('hidden'));
    }
    if (el.btnHistory && el.historyDrawer) {
      el.btnHistory.addEventListener('click', () => {
        const open = el.historyDrawer.classList.toggle('hidden') === false;
        if (open) {
          if (el.chatDrawer) el.chatDrawer.classList.add('hidden');
          if (el.logDrawer) el.logDrawer.classList.add('hidden');
        }
      });
    }
    if (el.btnCloseHistory && el.historyDrawer) {
      el.btnCloseHistory.addEventListener('click', () => el.historyDrawer.classList.add('hidden'));
    }
    if (el.chatForm) {
      el.chatForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!ctx || !el.chatInput) return;
        const text = el.chatInput.value.trim();
        if (!text) return;
        ctx.emitGameEvent('dc:chat', { text }).then((res) => {
          if (res && res.ok) el.chatInput.value = '';
        });
      });
    }
  }

  function renderLobby(st, isHost) {
    const cfg = (st.lobbyConfigs && st.lobbyConfigs.deception) || st.gameConfig || {};
    justStarted = true;

    if (el.forensicModeGroup) {
      el.forensicModeGroup.querySelectorAll('button[data-dcfmode]').forEach((b) => {
        b.classList.toggle('active', b.dataset.dcfmode === (cfg.forensicMode || 'random'));
        b.disabled = !isHost;
      });
    }
    if (el.forensicSelect) {
      el.forensicSelect.classList.toggle('hidden', cfg.forensicMode !== 'host_pick');
      el.forensicSelect.disabled = !isHost;
      const curVal = cfg.forensicPlayerId || '';
      el.forensicSelect.innerHTML =
        `<option value="">-- Chọn người làm Pháp y (để trống = ngẫu nhiên) --</option>` +
        (st.players || [])
          .map(
            (p) =>
              `<option value="${escapeHtml(p.id)}"${p.id === curVal ? ' selected' : ''}>${escapeHtml(p.name)}</option>`,
          )
          .join('');
    }
    if (el.cardsPerTypeGroup) {
      el.cardsPerTypeGroup.querySelectorAll('button[data-dccards]').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.dccards) === Number(cfg.cardsPerType || 4));
        b.disabled = !isHost;
      });
    }
    if (el.roundDurGroup) {
      el.roundDurGroup.querySelectorAll('button[data-dctimer]').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.dctimer) === Number(cfg.roundDurationSec || 0));
        b.disabled = !isHost;
      });
    }
    if (el.noteToggleGroup) {
      const enabled = Boolean(cfg.enableForensicNote);
      el.noteToggleGroup.querySelectorAll('button[data-dcnote]').forEach((b) => {
        b.classList.toggle('active', (b.dataset.dcnote === 'true') === enabled);
        b.disabled = !isHost;
      });
      if (el.noteLimitWrap) el.noteLimitWrap.classList.toggle('hidden', !enabled);
    }
    if (el.noteLimitGroup) {
      el.noteLimitGroup.querySelectorAll('button[data-dcnotelimit]').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.dcnotelimit) === Number(cfg.forensicNoteCharLimit || 30));
        b.disabled = !isHost;
      });
    }
    if (el.rolePresetGroup) {
      el.rolePresetGroup.querySelectorAll('button[data-dcpreset]').forEach((b) => {
        b.classList.toggle('active', b.dataset.dcpreset === (cfg.rolePreset || 'recommended'));
        b.disabled = !isHost;
      });
    }
    if (el.roleToggles) {
      const toggleDefs = [
        { flag: 'enableAccomplice', label: '🤝 Đồng phạm (6+)' },
        { flag: 'enableCleverAccomplice', label: '🦊 Đồng phạm tinh ranh (thay ĐP)' },
        { flag: 'enableWitness', label: '👁️ Nhân chứng (6+)' },
        { flag: 'enableLabTech', label: '🧪 Kỹ thuật viên (7+)' },
        { flag: 'enableInsideMan', label: '🕵️ Nội gián (8+)' },
        { flag: 'enableEvents', label: '⚡ 7 Thẻ Sự kiện (có Vụ Án Hoàn Hảo)' },
      ];
      el.roleToggles.innerHTML = toggleDefs
        .map(
          (d) =>
            `<button type="button" class="dc-toggle-chip${cfg[d.flag] ? ' active' : ''}" data-dcflag="${d.flag}"${
              !isHost ? ' disabled' : ''
            }>${cfg[d.flag] ? '✅' : '⬜'} ${escapeHtml(d.label)}</button>`,
        )
        .join('');
    }
    if (el.lobbySummary && cfg.counts) {
      const c = cfg.counts;
      el.lobbySummary.textContent = `Cơ cấu: 1 Pháp y • Phe Sát thủ: ${c.evilSuspects} • Phe Cảnh sát: ${c.policeSuspects} (${c.investigators} CS thường) • ${cfg.cardsPerType || 4}+${cfg.cardsPerType || 4} thẻ/người`;
    }
    if (el.lobbyValidation) {
      const err = cfg.validation && !cfg.validation.ok ? cfg.validation.error : '';
      el.lobbyValidation.textContent = err;
      el.lobbyValidation.classList.toggle('hidden', !err);
    }
  }

  function getStartStatus(st, isHost) {
    const cfg = (st.lobbyConfigs && st.lobbyConfigs.deception) || st.gameConfig || {};
    if (!isHost) return { canStart: false, label: 'Chờ chủ phòng bắt đầu...' };
    if (cfg.validation && !cfg.validation.ok) {
      return { canStart: false, label: cfg.validation.error || 'Chưa đủ điều kiện bắt đầu' };
    }
    return { canStart: true, label: `🔍 Bắt đầu Deception (${st.players.length} người)` };
  }

  function renderRoleStrip(st) {
    if (!el.roleStrip) return;
    const isGameOver = st.phase === 'GAME_OVER';
    const meta = ROLE_META[st.myRole] || { label: 'Nghi phạm', icon: '❓', team: 'POLICE' };
    const effectiveTeam = st.myTeam || meta.team;
    const teamCls = effectiveTeam === 'MURDERER' ? 'team-murderer' : 'team-police';
    const teamName = effectiveTeam === 'MURDERER' ? 'Phe Sát thủ' : 'Phe Cảnh sát';

    let secretHtml = '';
    if (hideMyRole && !isGameOver) {
      secretHtml = `<span class="dc-secret-detail">🔒 Đang ẩn vai trò &amp; thông tin mật.</span>`;
    } else {
      const parts = [];
      if (st.myRole === 'FORENSIC' && st.forensicTurnedEvil) {
        parts.push(`<span class="dc-evil-warn">⚠️ VỤ ÁN HOÀN HẢO: Bạn đã ĐỔI SANG PHE SÁT THỦ! (Vẫn im lặng, được đặt đạn đánh lạc hướng)</span>`);
      }
      if (st.solution) {
        parts.push(
          `Đáp án thật: <strong>${escapeHtml(st.solution.murdererName)}</strong> — <strong style="color:#fca5a5">${escapeHtml(st.solution.meansName)}</strong> + <strong style="color:#93c5fd">${escapeHtml(st.solution.clueName)}</strong>`,
        );
      }
      if (st.falseSolution) {
        parts.push(
          `Bẫy giả: <strong>${escapeHtml(st.falseSolution.targetName)}</strong> (${escapeHtml(st.falseSolution.meansName)} + ${escapeHtml(st.falseSolution.clueName)})`,
        );
      }
      if (st.myRole === 'WITNESS' && Array.isArray(st.witnessSuspectIds) && st.witnessSuspectIds.length > 0) {
        const names = st.witnessSuspectIds
          .map((id) => {
            const pl = st.players.find((x) => x.id === id);
            return pl ? pl.name : '';
          })
          .filter(Boolean);
        parts.push(`Nhân chứng thấy <strong>${escapeHtml(names.join(' & '))}</strong> thuộc nhóm Sát thủ/Đồng phạm (không rõ ai giữ vai nào).`);
      }
      if (st.myRole === 'LAB_TECH' && st.labInspect) {
        parts.push(
          `Kết quả soi: [${escapeHtml(st.labInspect.cardName)}] của ${escapeHtml(st.labInspect.targetName)} → <strong>${
            st.labInspect.isSolution ? '✅ ĐÚNG LÀ ĐÁP ÁN!' : '❌ KHÔNG PHẢI đáp án'
          }</strong>`,
        );
      }
      if (st.myRole === 'INSIDE_MAN' && st.insideManStrip) {
        parts.push(`Đã chọn tước Huy hiệu của <strong>${escapeHtml(st.insideManStrip.targetName)}</strong>.`);
      }
      if (st.myRole === 'FORENSIC') {
        parts.push(`<em>Bạn phải giữ im lặng (khóa chat &amp; ping).</em>`);
      }
      if (parts.length === 0) {
        parts.push(`Còn 1 Huy hiệu? ${st.myHasBadge ? '✅ Có' : '❌ Đã dùng'}`);
      }
      secretHtml = `<span class="dc-secret-detail">${parts.join(' • ')}</span>`;
    }

    el.roleStrip.innerHTML = `
      <div class="dc-role-info">
        ${
          hideMyRole && !isGameOver
            ? `<span class="dc-role-badge team-police">🙈 Vai đã ẩn</span>`
            : `<span class="dc-role-badge ${teamCls}">${meta.icon} ${escapeHtml(meta.label)} (${teamName})</span>`
        }
        ${secretHtml}
      </div>
      ${
        isGameOver
          ? ''
          : `<button type="button" class="btn btn-xs btn-ghost" id="btn-dc-toggle-role">${
              hideMyRole ? '👁️ Hiện vai' : '🙈 Ẩn vai'
            }</button>`
      }
    `;
    const btn = document.getElementById('btn-dc-toggle-role');
    if (btn) {
      btn.addEventListener('click', () => {
        hideMyRole = !hideMyRole;
        renderRoleStrip(st);
      });
    }
  }

  function renderScenePanel(st) {
    if (!el.sceneBody) return;
    const isForensic = st.myPlayerId === st.forensicId;
    const evStep = st.pendingEvent && st.pendingEvent.step;
    const isSetup = st.phase === 'DC_FORENSIC_SETUP' && isForensic;
    const isRemoveMode = st.phase === 'DC_EVENT_RESOLVE' && evStep === 'FORENSIC_REMOVE_TILE' && isForensic;
    const isMoveOneMode = st.phase === 'DC_EVENT_RESOLVE' && evStep === 'FORENSIC_MOVE_ONE_BULLET' && isForensic;
    const isRebulletMode = st.phase === 'DC_EVENT_RESOLVE' && evStep === 'FORENSIC_REBULLET' && isForensic;

    let html = '';

    // Forensic Pinned Note Box
    const noteMeta = st.forensicNoteMeta || {};
    const notes = st.forensicNotes || [];
    if (noteMeta.enabled || notes.length > 0) {
      const chips = notes
        .map(
          (n) =>
            `<div class="dc-note-chip"><span>Đợt #${n.wave}:</span>${escapeHtml(n.text)}</div>`,
        )
        .join('');
      let formHtml = '';
      if (isForensic && noteMeta.enabled && st.phase === 'DC_INVESTIGATE') {
        if (noteMeta.usedThisWave) {
          formHtml = `<p class="dc-note-used-msg">✅ Đã ghim ghi chú Đợt #${st.clueWave} (1/1) — mở lại ở đợt sau (sau 2 lần đoán sai).</p>`;
        } else {
          const check = previewValidateForensicNote(draftForensicNote, st);
          const len = String(draftForensicNote || '').normalize('NFC').length;
          formHtml = `
            <form class="dc-note-form" id="dc-forensic-note-form">
              <input type="text" id="dc-forensic-note-input" maxlength="${noteMeta.maxChars || 30}" placeholder="Gợi ý ngắn không lộ thẻ/tên..." value="${escapeHtml(draftForensicNote)}" autocomplete="off" />
              <span class="dc-note-counter${len > (noteMeta.maxChars || 30) ? ' over' : ''}" id="dc-forensic-note-counter">${len}/${noteMeta.maxChars || 30}</span>
              <button type="submit" class="btn btn-xs btn-primary" id="dc-forensic-note-btn">Ghim</button>
            </form>
            <p class="dc-note-err${check.ok || check.empty ? ' hidden' : ''}" id="dc-forensic-note-err">${check.ok ? '' : escapeHtml(check.error)}</p>
          `;
        }
      }
      html += `
        <div class="dc-forensic-note-box">
          <h4><span>📝 Ghi chú của Pháp y</span><span>${noteMeta.enabled ? `Tối đa ${noteMeta.maxChars || 30} ký tự` : 'Đã ghim'}</span></h4>
          <div class="dc-note-chip-list">${chips || '<span class="hint">Chưa có ghi chú nào.</span>'}</div>
          ${formHtml}
        </div>
      `;
    }

    // Active Scene Tiles
    html += `<div class="dc-tiles-grid">`;
    (st.activeTiles || []).forEach((tile) => {
      const selectedIdx = isSetup
        ? draftBullets[tile.id]
        : isRebulletMode && draftRebullet[tile.id] !== undefined
          ? draftRebullet[tile.id]
          : isMoveOneMode && draftFreshMove && draftFreshMove.tileId === tile.id
            ? draftFreshMove.optionIndex
            : tile.bulletIndex;

      const removable = isRemoveMode && tile.kind === 'scene';
      html += `<div class="dc-tile kind-${escapeHtml(tile.kind)}${removable ? ' dc-tile-removable' : ''}" data-dc-tile-id="${escapeHtml(tile.id)}">`;
      html += `<div class="dc-tile-title"><span>${escapeHtml(tile.title)}</span>${
        tile.addedAtWave > 1 ? `<span class="dc-tile-wave">Đợt ${tile.addedAtWave}</span>` : ''
      }</div>`;
      html += `<ul class="dc-tile-options">`;
      (tile.options || []).forEach((opt, idx) => {
        const isSel = selectedIdx === idx;
        const canClick = isSetup || isMoveOneMode || isRebulletMode;
        html += `<li class="dc-tile-opt${isSel ? ' selected' : ''}${canClick ? ' interactive' : ''}" data-dc-opt-tile="${escapeHtml(tile.id)}" data-dc-opt-idx="${idx}">`;
        html += `<span>${escapeHtml(opt)}</span>`;
        if (isSel) {
          html += `<span class="dc-bullet">${tile.bulletNumber || '•'}</span>`;
        }
        html += `</li>`;
      });
      html += `</ul></div>`;
    });
    html += `</div>`;

    if (st.perfectCrimeTriggered) {
      html += `<div class="dc-note-chip" style="background:rgba(127,29,29,0.4);border-color:rgba(248,113,113,0.6);">🃏 <strong>Vụ Án Hoàn Hảo đã kích hoạt!</strong> ${
        st.perfectCrimePeekTile
          ? `Lá úp bí mật là: <strong>${escapeHtml(st.perfectCrimePeekTile.title)}</strong> (${
              st.perfectCrimePeekTile.kind === 'event' ? 'SỰ KIỆN — Pháp y đổi phe!' : 'Bảng thường — Pháp y phe tốt'
            })`
          : 'Lá úp bí mật sẽ được lật khi kết thúc ván!'
      }</div>`;
    }

    el.sceneBody.innerHTML = html;

    // Bind Forensic note live validation & submit
    const noteForm = document.getElementById('dc-forensic-note-form');
    const noteInput = document.getElementById('dc-forensic-note-input');
    const noteCounter = document.getElementById('dc-forensic-note-counter');
    const noteErr = document.getElementById('dc-forensic-note-err');
    if (noteInput) {
      noteInput.addEventListener('input', () => {
        draftForensicNote = noteInput.value;
        const len = String(draftForensicNote).normalize('NFC').length;
        const maxC = noteMeta.maxChars || 30;
        if (noteCounter) {
          noteCounter.textContent = `${len}/${maxC}`;
          noteCounter.classList.toggle('over', len > maxC);
        }
        if (noteErr) {
          const chk = previewValidateForensicNote(draftForensicNote, st);
          noteErr.textContent = chk.ok || chk.empty ? '' : chk.error;
          noteErr.classList.toggle('hidden', chk.ok || chk.empty);
        }
      });
    }
    if (noteForm) {
      noteForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!ctx) return;
        const chk = previewValidateForensicNote(draftForensicNote, st);
        if (!chk.ok) {
          if (noteErr) {
            noteErr.textContent = chk.error;
            noteErr.classList.remove('hidden');
          }
          return;
        }
        ctx.emitGameEvent('dc:forensicNote', { text: draftForensicNote }).then((res) => {
          if (res && res.ok) {
            draftForensicNote = '';
          }
        });
      });
    }

    // Bind tile clicks for Forensic Setup / Event actions
    if (isRemoveMode) {
      el.sceneBody.querySelectorAll('.dc-tile-removable').forEach((node) => {
        node.addEventListener('click', () => {
          ctx.emitGameEvent('dc:eventAction', { tileId: node.dataset.dcTileId });
        });
      });
    }
    if (isSetup || isMoveOneMode || isRebulletMode) {
      el.sceneBody.querySelectorAll('.dc-tile-opt.interactive').forEach((li) => {
        li.addEventListener('click', () => {
          const tid = li.dataset.dcOptTile;
          const idx = Number(li.dataset.dcOptIdx);
          if (isSetup) {
            draftBullets[tid] = idx;
          } else if (isMoveOneMode) {
            draftFreshMove = { tileId: tid, optionIndex: idx };
          } else if (isRebulletMode) {
            const origTile = (st.activeTiles || []).find((t) => t.id === tid);
            if (origTile && origTile.bulletIndex === idx) {
              delete draftRebullet[tid];
            } else {
              const keys = Object.keys(draftRebullet);
              if (draftRebullet[tid] === undefined && keys.length >= 2) {
                if (ctx.showToast) ctx.showToast('Chỉ được dời tối đa 2 viên đạn!', true);
                return;
              }
              draftRebullet[tid] = idx;
            }
          }
          renderScenePanel(st);
          renderPhaseBanner(st);
        });
      });
    }
  }

  function renderEvilChatHtml(st) {
    const msgs = (st.evilChat || [])
      .map((m) => {
        const rm = ROLE_META[m.role] || { icon: '🔪' };
        return `<div><strong>${rm.icon} ${escapeHtml(m.name)}:</strong> ${escapeHtml(m.text)}</div>`;
      })
      .join('');
    return `
      <div class="dc-evil-chat-box">
        <div class="dc-evil-chat-header">🔒 Kênh mật phe Sát thủ (Hội ý)</div>
        <div class="dc-evil-chat-msgs" id="dc-evil-chat-msgs">${msgs || '<span class="hint">Chưa có tin nhắn mật...</span>'}</div>
        <form class="dc-evil-chat-form" id="dc-evil-chat-form">
          <input type="text" id="dc-evil-chat-input" maxlength="220" placeholder="Nhắn riêng cho đồng bọn..." autocomplete="off" />
          <button type="submit" class="btn btn-xs btn-primary">Gửi</button>
        </form>
      </div>
    `;
  }

  function bindEvilChatForm() {
    const form = document.getElementById('dc-evil-chat-form');
    const inp = document.getElementById('dc-evil-chat-input');
    const box = document.getElementById('dc-evil-chat-msgs');
    if (box) box.scrollTop = box.scrollHeight;
    if (form && inp) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = inp.value.trim();
        if (!text || !ctx) return;
        ctx.emitGameEvent('dc:evilChat', { text }).then((res) => {
          if (res && res.ok) inp.value = '';
        });
      });
    }
  }

  function renderPhaseBanner(st) {
    if (!el.phaseBanner) return;
    const isForensic = st.myPlayerId === st.forensicId;
    const isHost = st.myPlayerId === st.hostId;
    const p = st.phase;
    el.phaseBanner.className = 'dc-phase-banner';

    if (p === 'DC_ROLE_REVEAL') {
      el.phaseBanner.classList.add('highlight');
      el.phaseBanner.innerHTML = `
        <h3 class="dc-banner-title">🎭 Đang xem vai bí mật...</h3>
        <p class="dc-banner-sub">Kiểm tra vai trò của bạn ở thanh trên. Khi mọi người sẵn sàng sẽ vào Đêm 0.</p>
        <div class="dc-banner-actions">
          <button type="button" class="btn btn-sm btn-primary" id="btn-dc-ready"${st.myReady ? ' disabled' : ''}>${
            st.myReady ? '✅ Đã sẵn sàng' : 'Tôi đã xem vai'
          }</button>
          ${isHost ? `<button type="button" class="btn btn-sm btn-ghost" id="btn-dc-skip-reveal">Bỏ qua ngay</button>` : ''}
        </div>
      `;
      const bR = document.getElementById('btn-dc-ready');
      if (bR) bR.addEventListener('click', () => ctx.emitGameEvent('dc:ready', {}));
      const bS = document.getElementById('btn-dc-skip-reveal');
      if (bS) bS.addEventListener('click', () => ctx.emitGameEvent('dc:skipReveal', {}));
      return;
    }

    if (p === 'DC_MURDER_PICK') {
      if (st.myRole === 'MURDERER') {
        el.phaseBanner.classList.add('danger');
        const ok =
          draftSelection.targetPlayerId === st.myPlayerId &&
          draftSelection.meansId &&
          draftSelection.clueId;
        el.phaseBanner.innerHTML = `
          <h3 class="dc-banner-title">🔪 Sát thủ chọn Đáp án vụ án</h3>
          <p class="dc-banner-sub">Bấm chọn <strong>1 Hung khí (đỏ)</strong> và <strong>1 Tang vật (xanh)</strong> trên chính hồ sơ của bạn rồi bấm Chốt.</p>
          <div class="dc-banner-actions">
            <button type="button" class="btn btn-sm btn-primary" id="btn-dc-murder-confirm"${ok ? '' : ' disabled'}>Chốt Đáp án</button>
          </div>
        `;
        const btn = document.getElementById('btn-dc-murder-confirm');
        if (btn) {
          btn.addEventListener('click', () => {
            ctx.emitGameEvent('dc:murderPick', {
              meansId: draftSelection.meansId,
              clueId: draftSelection.clueId,
            });
            resetDraftSelection();
          });
        }
      } else {
        el.phaseBanner.innerHTML = `<h3 class="dc-banner-title">🌙 Đêm xuống...</h3><p class="dc-banner-sub">Sát thủ đang bí mật chọn 1 Hung khí + 1 Tang vật.</p>`;
      }
      return;
    }

    if (p === 'DC_CLEVER_PICK') {
      if (st.myRole === 'CLEVER_ACCOMPLICE') {
        el.phaseBanner.classList.add('danger');
        const ok = draftSelection.targetPlayerId && draftSelection.meansId && draftSelection.clueId;
        el.phaseBanner.innerHTML = `
          <h3 class="dc-banner-title">🦊 Đồng phạm tinh ranh cài Đáp án giả</h3>
          <p class="dc-banner-sub">Chọn 1 Hung khí + 1 Tang vật cùng thuộc 1 nghi phạm (khác Đáp án thật). Nếu Cảnh sát đoán trúng cặp này, phe bạn THẮNG NGAY!</p>
          <div class="dc-banner-actions">
            <button type="button" class="btn btn-sm btn-primary" id="btn-dc-clever-confirm"${ok ? '' : ' disabled'}>Cài Bẫy Đáp án giả</button>
          </div>
        `;
        const btn = document.getElementById('btn-dc-clever-confirm');
        if (btn) {
          btn.addEventListener('click', () => {
            ctx.emitGameEvent('dc:cleverPick', { ...draftSelection });
            resetDraftSelection();
          });
        }
      } else {
        el.phaseBanner.innerHTML = `<h3 class="dc-banner-title">🦊 Đồng phạm tinh ranh đang cài bẫy...</h3><p class="dc-banner-sub">Chờ giây lát trước khi mở bàn điều tra.</p>`;
      }
      return;
    }

    if (p === 'DC_ALLIES_ACTION') {
      if (st.myRole === 'LAB_TECH' && !st.labInspect) {
        el.phaseBanner.classList.add('highlight');
        el.phaseBanner.innerHTML = `
          <h3 class="dc-banner-title">🧪 Kỹ thuật viên: Soi 1 thẻ bất kỳ</h3>
          <p class="dc-banner-sub">Bấm vào bất kỳ lá Hung khí hoặc Tang vật nào trên bàn để biết lá đó có thuộc Đáp án thật hay không (bí mật chỉ mình bạn thấy).</p>
        `;
      } else if (st.myRole === 'INSIDE_MAN' && !st.insideManStrip) {
        el.phaseBanner.classList.add('danger');
        el.phaseBanner.innerHTML = `
          <h3 class="dc-banner-title">🕵️ Nội gián: Tước Huy hiệu</h3>
          <p class="dc-banner-sub">Bấm nút <strong>"Tước Huy hiệu"</strong> ở thẻ nghi phạm bạn muốn khóa quyền phá án (có thể tự chọn mình để ngụy trang).</p>
        `;
      } else {
        el.phaseBanner.innerHTML = `<h3 class="dc-banner-title">🧪 Đang hoàn tất kỹ năng vai mở rộng...</h3><p class="dc-banner-sub">Chờ Kỹ thuật viên / Nội gián hoàn thành hành động.</p>`;
      }
      return;
    }

    if (p === 'DC_FORENSIC_SETUP') {
      if (isForensic) {
        const doneCount = (st.activeTiles || []).filter((t) => draftBullets[t.id] !== undefined).length;
        const total = (st.activeTiles || []).length;
        el.phaseBanner.classList.add('highlight');
        el.phaseBanner.innerHTML = `
          <h3 class="dc-banner-title">🧑‍🔬 Pháp y đặt 6 viên đạn (${doneCount}/${total})</h3>
          <p class="dc-banner-sub">Bấm trực tiếp 1 mục trên từng Bảng Hiện trường bên trái (hoặc phía trên) để ghim viên đạn manh mối.</p>
          <div class="dc-banner-actions">
            <button type="button" class="btn btn-sm btn-primary" id="btn-dc-setup-confirm"${doneCount === total ? '' : ' disabled'}>📌 Chốt 6 manh mối</button>
          </div>
        `;
        const btn = document.getElementById('btn-dc-setup-confirm');
        if (btn) {
          btn.addEventListener('click', () => {
            const bullets = (st.activeTiles || []).map((t) => ({
              tileId: t.id,
              optionIndex: draftBullets[t.id],
            }));
            ctx.emitGameEvent('dc:forensicSetup', { bullets });
            draftBullets = {};
          });
        }
      } else {
        el.phaseBanner.innerHTML = `<h3 class="dc-banner-title">🧑‍🔬 Pháp y đang ghim 6 manh mối...</h3><p class="dc-banner-sub">Chuẩn bị quan sát bảng Hiện trường &amp; thảo luận qua Voice!</p>`;
      }
      return;
    }

    if (p === 'DC_FORENSIC_ADD_CLUE') {
      const tile = st.pendingAddTile;
      if (isForensic && tile) {
        el.phaseBanner.classList.add('highlight');
        const opts = (tile.options || [])
          .map(
            (opt, idx) =>
              `<li class="dc-tile-opt interactive" data-dc-add-idx="${idx}"><span>${escapeHtml(opt)}</span></li>`,
          )
          .join('');
        el.phaseBanner.innerHTML = `
          <h3 class="dc-banner-title">🧩 Thêm Bảng Hiện trường mới (Đợt #${st.clueWave})</h3>
          <p class="dc-banner-sub">2 người đã đoán sai! Chọn 1 mục trên bảng dưới để thêm manh mối mới (các bảng cũ vẫn giữ nguyên).${
            st.pendingBonusAdds > 0 ? ` <strong>(Còn +${st.pendingBonusAdds} bảng thưởng sau bảng này!)</strong>` : ''
          }</p>
          <div class="dc-pending-tile-wrap">
            <div class="dc-tile kind-scene">
              <div class="dc-tile-title"><span>${escapeHtml(tile.title)}</span><span class="dc-tile-wave">Mới</span></div>
              <ul class="dc-tile-options">${opts}</ul>
            </div>
          </div>
        `;
        el.phaseBanner.querySelectorAll('li[data-dc-add-idx]').forEach((li) => {
          li.addEventListener('click', () => {
            ctx.emitGameEvent('dc:forensicAddClue', { optionIndex: Number(li.dataset.dcAddIdx) });
          });
        });
      } else {
        el.phaseBanner.innerHTML = `<h3 class="dc-banner-title">🧩 Đợt gợi ý #${st.clueWave}</h3><p class="dc-banner-sub">Pháp y đang thêm bảng Hiện trường mới [${tile ? escapeHtml(tile.title) : '...'}].</p>`;
      }
      return;
    }

    if (p === 'DC_EVENT_RESOLVE' && st.pendingEvent) {
      const { tile, step } = st.pendingEvent;
      el.phaseBanner.classList.add('danger');
      let actionHtml = `<p class="dc-banner-sub">${escapeHtml(tile.description || '')}</p>`;
      if (step === 'FORENSIC_RESTORE_BADGE' && isForensic) {
        actionHtml += `<p class="dc-banner-sub"><strong>Pháp y:</strong> Bấm nút "Khôi phục Huy hiệu" ở 1 nghi phạm đã mất Huy hiệu.</p>`;
      } else if (step === 'FORENSIC_CLEAR_CARD' && isForensic) {
        actionHtml += `<p class="dc-banner-sub"><strong>Pháp y:</strong> Bấm 1 thẻ vô tội bất kỳ trên bàn để gạch bỏ công khai.</p>`;
      } else if (step === 'FORENSIC_REMOVE_TILE' && isForensic) {
        actionHtml += `<p class="dc-banner-sub"><strong>Pháp y:</strong> Bấm vào 1 bảng Hiện trường thường (màu cam) để gỡ bỏ.</p>`;
      } else if (step === 'FORENSIC_MOVE_ONE_BULLET' && isForensic) {
        actionHtml += `
          <p class="dc-banner-sub"><strong>Pháp y:</strong> Bấm chọn 1 mục mới trên bảng bất kỳ để dời viên đạn, hoặc giữ nguyên.</p>
          <div class="dc-banner-actions">
            <button type="button" class="btn btn-sm btn-primary" id="btn-dc-fresh-apply"${draftFreshMove ? '' : ' disabled'}>Dời viên đạn</button>
            <button type="button" class="btn btn-sm btn-ghost" id="btn-dc-fresh-skip">Giữ nguyên</button>
          </div>
        `;
      } else if (step === 'MURDERER_SWAP' && st.myRole === 'MURDERER') {
        actionHtml += `
          <p class="dc-banner-sub"><strong>Sát thủ:</strong> Bấm 1 Hung khí hoặc Tang vật khác trên hồ sơ của bạn để đổi đáp án, hoặc giữ nguyên.</p>
          <div class="dc-banner-actions">
            <button type="button" class="btn btn-sm btn-ghost" id="btn-dc-twist-keep">Giữ nguyên đáp án</button>
          </div>
        `;
      } else if (step === 'FORENSIC_REBULLET' && isForensic) {
        const cnt = Object.keys(draftRebullet).length;
        actionHtml += `
          <p class="dc-banner-sub"><strong>Pháp y:</strong> Bạn được dời tối đa 2 viên đạn trên các bảng đang mở (đã chọn ${cnt}/2).</p>
          <div class="dc-banner-actions">
            <button type="button" class="btn btn-sm btn-primary" id="btn-dc-rebullet-done">Xác nhận (${cnt} thay đổi)</button>
          </div>
        `;
      } else {
        actionHtml += `<p class="dc-banner-sub"><em>Đang chờ xử lý Sự kiện...</em></p>`;
      }

      el.phaseBanner.innerHTML = `<h3 class="dc-banner-title">⚡ Sự kiện: ${escapeHtml(tile.title)}</h3>${actionHtml}`;

      const bFA = document.getElementById('btn-dc-fresh-apply');
      if (bFA && draftFreshMove) {
        bFA.addEventListener('click', () => {
          ctx.emitGameEvent('dc:eventAction', { ...draftFreshMove });
          draftFreshMove = null;
        });
      }
      const bFS = document.getElementById('btn-dc-fresh-skip');
      if (bFS) {
        bFS.addEventListener('click', () => {
          draftFreshMove = null;
          ctx.emitGameEvent('dc:eventAction', { skip: true });
        });
      }
      const bTK = document.getElementById('btn-dc-twist-keep');
      if (bTK) bTK.addEventListener('click', () => ctx.emitGameEvent('dc:eventAction', { keep: true }));
      const bRD = document.getElementById('btn-dc-rebullet-done');
      if (bRD) {
        bRD.addEventListener('click', () => {
          const moves = Object.entries(draftRebullet).map(([tileId, optionIndex]) => ({ tileId, optionIndex }));
          draftRebullet = {};
          ctx.emitGameEvent('dc:eventAction', { moves });
        });
      }
      return;
    }

    if (p === 'DC_WITNESS_HUNT') {
      el.phaseBanner.classList.add('danger');
      const isEvil = st.myRole === 'MURDERER' || st.myRole === 'ACCOMPLICE' || st.myRole === 'CLEVER_ACCOMPLICE' || st.myRole === 'INSIDE_MAN';
      if (isEvil) {
        el.phaseBanner.innerHTML = `
          <div class="dc-evil-consult">
            <div>
              <h3 class="dc-banner-title">🎯 Hội ý săn Nhân chứng!</h3>
              <p class="dc-banner-sub">${
                st.myRole === 'MURDERER'
                  ? 'Trao đổi với đồng phạm rồi bấm <strong>"🎯 Bắn Nhân chứng"</strong> trên hồ sơ nghi phạm bạn nghi nhất.'
                  : 'Hãy bấm <strong>"💡 Đề xuất"</strong> trên hồ sơ nghi phạm và nhắn kênh mật để Sát thủ chốt bắn!'
              }</p>
            </div>
            ${renderEvilChatHtml(st)}
          </div>
        `;
        bindEvilChatForm();
      } else {
        el.phaseBanner.innerHTML = `
          <h3 class="dc-banner-title">⚠️ Đã phá án đúng! Chờ Sát thủ săn Nhân chứng...</h3>
          <p class="dc-banner-sub">Sát thủ và Đồng phạm đang hội ý mật để chọn 1 người. Bắn trúng Nhân chứng → Phe Sát thủ lật kèo thắng!</p>
        `;
      }
      return;
    }

    if (p === 'GAME_OVER') {
      el.phaseBanner.classList.add(st.winnerTeam === 'POLICE' ? 'success' : 'danger');
      const items = (st.players || [])
        .map((pl) => {
          const rm = ROLE_META[pl.role] || { icon: '❓', label: '?' };
          return `<div class="dc-gameover-item"><strong>${escapeHtml(pl.name)}</strong><br/>${rm.icon} ${escapeHtml(rm.label)}${
            pl.isForensic && st.forensicTurnedEvil ? ' <span style="color:#fca5a5">(Đổi phe!)</span>' : ''
          }</div>`;
        })
        .join('');
      el.phaseBanner.innerHTML = `
        <h3 class="dc-banner-title">🏆 ${st.winnerTeam === 'POLICE' ? 'PHE CẢNH SÁT CHIẾN THẮNG!' : 'PHE SÁT THỦ CHIẾN THẮNG!'}</h3>
        <p class="dc-banner-sub">${escapeHtml(st.winReason || '')}</p>
        <div class="dc-gameover-grid">${items}</div>
        <div class="dc-banner-actions" style="margin-top:8px;">
          ${isHost ? `<button type="button" class="btn btn-sm btn-primary" id="btn-dc-restart">Về sảnh chờ chơi tiếp</button>` : '<span class="hint">Chờ chủ phòng đưa về sảnh chờ...</span>'}
        </div>
      `;
      const bRestart = document.getElementById('btn-dc-restart');
      if (bRestart) bRestart.addEventListener('click', () => ctx.emitAck('game:restart', {}));
      return;
    }

    // Default: DC_INVESTIGATE
    el.phaseBanner.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">
        <div>
          <h3 class="dc-banner-title">🕵️ Đang điều tra — Đợt gợi ý #${st.clueWave} (${(st.activeTiles || []).length} bảng Hiện trường)</h3>
          <p class="dc-banner-sub">Sai thêm <strong>${Math.max(0, 2 - (st.wrongSinceLastClue || 0))}</strong> lần nữa Pháp y sẽ thêm 1 bảng Hiện trường mới. ${
            isForensic ? 'Bạn là Pháp y (im lặng).' : st.myHasBadge ? 'Chọn 1 Đỏ + 1 Xanh cùng 1 nghi phạm để Phá án!' : 'Bạn đã hết Huy hiệu — hãy tiếp tục suy luận giúp đồng đội.'
          }</p>
        </div>
        ${
          isHost
            ? `<button type="button" class="btn btn-xs btn-danger-outline" id="btn-dc-host-end">Dừng &amp; Lật hồ sơ</button>`
            : ''
        }
      </div>
    `;
    const bEnd = document.getElementById('btn-dc-host-end');
    if (bEnd) {
      bEnd.addEventListener('click', () => {
        if (window.confirm('Dừng điều tra và công nhận phe Sát thủ thắng?')) {
          ctx.emitGameEvent('dc:hostEndGame', {});
        }
      });
    }
  }

  function renderSuspectsGrid(st) {
    if (!el.suspectsGrid) return;
    const isForensic = st.myPlayerId === st.forensicId;
    const marks = loadMarks(st.code);
    const now = Date.now();
    const pingsByKey = new Map();
    (st.activePings || []).forEach((pg) => {
      if (pg.expiresAt > now) {
        pingsByKey.set(`${pg.targetPlayerId}:${pg.cardType}:${pg.cardId}`, pg);
      }
    });

    const suggestionsByTarget = {};
    if (st.phase === 'DC_WITNESS_HUNT' && st.witnessHunt && st.witnessHunt.suggestions) {
      Object.entries(st.witnessHunt.suggestions).forEach(([fromId, toId]) => {
        const fromPl = st.players.find((x) => x.id === fromId);
        if (!suggestionsByTarget[toId]) suggestionsByTarget[toId] = [];
        suggestionsByTarget[toId].push(fromPl ? fromPl.name : 'Đồng bọn');
      });
    }

    const evStep = st.pendingEvent && st.pendingEvent.step;
    const suspects = (st.players || []).filter((p) => !p.isForensic);
    let html = '';

    suspects.forEach((p) => {
      const selHere = draftSelection.targetPlayerId === p.id;
      const cardCls = [
        'dc-suspect-card',
        p.isSelf ? 'is-self' : '',
        p.isWitnessSuspect ? 'is-witness-suspect' : '',
        p.role === 'MURDERER' ? 'is-murderer-known' : '',
        selHere ? 'has-selection' : '',
      ]
        .filter(Boolean)
        .join(' ');

      const roleTag = p.role && ROLE_META[p.role]
        ? `<span class="dc-mini-tag ${ROLE_META[p.role].team === 'MURDERER' ? 'evil' : 'police'}">${ROLE_META[p.role].icon} ${escapeHtml(ROLE_META[p.role].label)}</span>`
        : '';
      const witnessTag = p.isWitnessSuspect ? `<span class="dc-mini-tag suggest">👁️ Nghi phạm</span>` : '';
      const suggestTags = (suggestionsByTarget[p.id] || [])
        .map((n) => `<span class="dc-mini-tag suggest">💡 ${escapeHtml(n)}</span>`)
        .join('');

      const renderCardList = (cards, type) =>
        (cards || [])
          .map((c) => {
            const isCleared = (p.eliminatedCards && p.eliminatedCards[type] || []).includes(c.id);
            const isSel = selHere && (type === 'means' ? draftSelection.meansId === c.id : draftSelection.clueId === c.id);
            const isRealSol =
              st.solution &&
              st.solution.murdererId === p.id &&
              (type === 'means' ? st.solution.meansId === c.id : st.solution.clueId === c.id);
            const isTrapSol =
              st.falseSolution &&
              st.falseSolution.targetPlayerId === p.id &&
              (type === 'means' ? st.falseSolution.meansId === c.id : st.falseSolution.clueId === c.id);
            const mark = marks[`${p.id}:${type}:${c.id}`] || '';
            const ping = pingsByKey.get(`${p.id}:${type}:${c.id}`);

            const cls = [
              'dc-card-btn',
              type,
              isCleared ? 'cleared' : '',
              isSel ? 'selected' : '',
              isRealSol ? 'solution-real' : '',
              isTrapSol ? 'solution-trap' : '',
              mark === 'star' ? 'local-star' : '',
              mark === 'cross' ? 'local-cross' : '',
              ping ? 'pinged' : '',
            ]
              .filter(Boolean)
              .join(' ');

            return `<button type="button" class="${cls}" data-dc-owner="${escapeHtml(p.id)}" data-dc-type="${type}" data-dc-card="${escapeHtml(c.id)}">
              ${escapeHtml(c.name)}${mark === 'star' ? '<span class="dc-card-mark">⭐</span>' : mark === 'cross' ? '<span class="dc-card-mark">✕</span>' : ''}
              ${ping ? `<span class="dc-ping-tag">📍 ${escapeHtml(ping.fromName)}</span>` : ''}
            </button>`;
          })
          .join('');

      let footerHtml = '';
      if (st.phase === 'DC_ALLIES_ACTION' && st.myRole === 'INSIDE_MAN' && !st.insideManStrip) {
        footerHtml = `<div class="dc-suspect-footer"><button type="button" class="btn btn-xs btn-danger-outline" data-dc-strip="${escapeHtml(p.id)}">🕵️ Tước Huy hiệu</button></div>`;
      } else if (st.phase === 'DC_EVENT_RESOLVE' && evStep === 'FORENSIC_RESTORE_BADGE' && isForensic && !p.hasBadge) {
        footerHtml = `<div class="dc-suspect-footer"><button type="button" class="btn btn-xs btn-primary" data-dc-restore="${escapeHtml(p.id)}">🏅 Khôi phục Huy hiệu</button></div>`;
      } else if (st.phase === 'DC_WITNESS_HUNT' && p.role !== 'MURDERER' && p.team !== 'MURDERER') {
        if (st.myRole === 'MURDERER') {
          footerHtml = `<div class="dc-suspect-footer"><button type="button" class="btn btn-xs btn-danger-outline" data-dc-shoot-witness="${escapeHtml(p.id)}">🎯 Bắn Nhân chứng</button></div>`;
        } else if (st.myRole === 'ACCOMPLICE' || st.myRole === 'CLEVER_ACCOMPLICE' || st.myRole === 'INSIDE_MAN') {
          footerHtml = `<div class="dc-suspect-footer"><button type="button" class="btn btn-xs btn-secondary" data-dc-suggest-witness="${escapeHtml(p.id)}">💡 Đề xuất</button></div>`;
        }
      }

      html += `
        <article class="${cardCls}">
          <div class="dc-suspect-head">
            <div class="dc-suspect-name">
              <span>${escapeHtml(p.name)}</span>
              ${p.isSelf ? '<span class="dc-mini-tag">Bạn</span>' : ''}
              ${roleTag}
              ${witnessTag}
              ${suggestTags}
            </div>
            <span class="dc-badge-pill ${p.hasBadge ? 'active' : 'lost'}">${p.hasBadge ? '🏅 Huy hiệu' : 'Mất HH'}</span>
          </div>
          <div class="dc-cards-group">
            <div class="dc-cards-label means">Hung khí</div>
            <div class="dc-cards-row">${renderCardList(p.meansCards, 'means')}</div>
          </div>
          <div class="dc-cards-group">
            <div class="dc-cards-label clue">Tang vật</div>
            <div class="dc-cards-row">${renderCardList(p.clueCards, 'clue')}</div>
          </div>
          ${footerHtml}
        </article>
      `;
    });

    el.suspectsGrid.innerHTML = html;

    // Bind card clicks
    el.suspectsGrid.querySelectorAll('.dc-card-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ownerId = btn.dataset.dcOwner;
        const cardType = btn.dataset.dcType;
        const cardId = btn.dataset.dcCard;

        if (st.phase === 'DC_MURDER_PICK' && st.myRole === 'MURDERER') {
          if (ownerId !== st.myPlayerId) return;
          draftSelection.targetPlayerId = ownerId;
          if (cardType === 'means') draftSelection.meansId = cardId;
          else draftSelection.clueId = cardId;
          renderSuspectsGrid(st);
          renderPhaseBanner(st);
          return;
        }

        if (st.phase === 'DC_CLEVER_PICK' && st.myRole === 'CLEVER_ACCOMPLICE') {
          if (draftSelection.targetPlayerId !== ownerId) {
            draftSelection = { targetPlayerId: ownerId, meansId: null, clueId: null };
          }
          if (cardType === 'means') draftSelection.meansId = cardId;
          else draftSelection.clueId = cardId;
          renderSuspectsGrid(st);
          renderPhaseBanner(st);
          return;
        }

        if (st.phase === 'DC_ALLIES_ACTION' && st.myRole === 'LAB_TECH' && !st.labInspect) {
          ctx.emitGameEvent('dc:labInspect', { targetPlayerId: ownerId, cardType, cardId });
          return;
        }

        if (st.phase === 'DC_EVENT_RESOLVE' && evStep === 'FORENSIC_CLEAR_CARD' && isForensic) {
          ctx.emitGameEvent('dc:eventAction', { targetPlayerId: ownerId, cardType, cardId });
          return;
        }

        if (st.phase === 'DC_EVENT_RESOLVE' && evStep === 'MURDERER_SWAP' && st.myRole === 'MURDERER') {
          if (ownerId !== st.myPlayerId) return;
          ctx.emitGameEvent('dc:eventAction', { cardType, cardId });
          return;
        }

        if (st.phase === 'DC_INVESTIGATE') {
          if (cardMode === 'mark') {
            toggleCardMark(st.code, ownerId, cardType, cardId);
            renderSuspectsGrid(st);
            return;
          }
          if (cardMode === 'ping') {
            if (isForensic) return;
            ctx.emitGameEvent('dc:pingCard', { targetPlayerId: ownerId, cardType, cardId });
            return;
          }
          // Default: accuse mode
          if (isForensic || !st.myHasBadge) {
            toggleCardMark(st.code, ownerId, cardType, cardId);
            renderSuspectsGrid(st);
            return;
          }
          const owner = st.players.find((x) => x.id === ownerId);
          if (owner && owner.eliminatedCards && (owner.eliminatedCards[cardType] || []).includes(cardId)) return;
          if (draftSelection.targetPlayerId !== ownerId) {
            draftSelection = { targetPlayerId: ownerId, meansId: null, clueId: null };
          }
          if (cardType === 'means') draftSelection.meansId = draftSelection.meansId === cardId ? null : cardId;
          else draftSelection.clueId = draftSelection.clueId === cardId ? null : cardId;
          renderSuspectsGrid(st);
          renderBottomBar(st);
        }
      });
    });

    // Bind footer buttons
    el.suspectsGrid.querySelectorAll('[data-dc-strip]').forEach((b) => {
      b.addEventListener('click', () => ctx.emitGameEvent('dc:insideManStrip', { targetPlayerId: b.dataset.dcStrip }));
    });
    el.suspectsGrid.querySelectorAll('[data-dc-restore]').forEach((b) => {
      b.addEventListener('click', () => ctx.emitGameEvent('dc:eventAction', { targetPlayerId: b.dataset.dcRestore }));
    });
    el.suspectsGrid.querySelectorAll('[data-dc-suggest-witness]').forEach((b) => {
      b.addEventListener('click', () => ctx.emitGameEvent('dc:witnessSuggest', { targetPlayerId: b.dataset.dcSuggestWitness }));
    });
    el.suspectsGrid.querySelectorAll('[data-dc-shoot-witness]').forEach((b) => {
      b.addEventListener('click', () => {
        const tName = (st.players.find((x) => x.id === b.dataset.dcShootWitness) || {}).name || '';
        if (window.confirm(`Chốt bắn ${tName} là Nhân chứng?`)) {
          ctx.emitGameEvent('dc:witnessHunt', { targetPlayerId: b.dataset.dcShootWitness });
        }
      });
    });
  }

  function renderBottomBar(st) {
    if (!el.bottomBar) return;
    if (st.phase !== 'DC_INVESTIGATE') {
      el.bottomBar.classList.add('hidden');
      return;
    }
    el.bottomBar.classList.remove('hidden');
    const isForensic = st.myPlayerId === st.forensicId;
    const canAccuse = !isForensic && st.myHasBadge;

    const targetPl = st.players.find((x) => x.id === draftSelection.targetPlayerId);
    const meansCard = targetPl && targetPl.meansCards.find((c) => c.id === draftSelection.meansId);
    const clueCard = targetPl && targetPl.clueCards.find((c) => c.id === draftSelection.clueId);
    const readyToAccuse = Boolean(canAccuse && targetPl && meansCard && clueCard);

    el.bottomBar.innerHTML = `
      <div class="dc-mode-group">
        <button type="button" class="dc-mode-btn${cardMode === 'accuse' ? ' active' : ''}" data-dc-mode="accuse"${!canAccuse ? ' disabled' : ''}>🔍 Phá án</button>
        <button type="button" class="dc-mode-btn${cardMode === 'mark' ? ' active' : ''}" data-dc-mode="mark">✏️ Đánh dấu (⭐/✕)</button>
        <button type="button" class="dc-mode-btn${cardMode === 'ping' ? ' active' : ''}" data-dc-mode="ping"${isForensic ? ' disabled' : ''}>📍 Chỉ điểm (Ping)</button>
      </div>
      <div class="dc-accuse-bar">
        ${
          readyToAccuse
            ? `<span>🏅 <strong>${escapeHtml(targetPl.name)}</strong>: <span style="color:#fca5a5">${escapeHtml(meansCard.name)}</span> + <span style="color:#93c5fd">${escapeHtml(clueCard.name)}</span></span>
               <button type="button" class="btn btn-sm btn-primary" id="btn-dc-accuse-confirm">Xác nhận Phá án!</button>
               <button type="button" class="btn btn-xs btn-ghost" id="btn-dc-accuse-clear">Hủy</button>`
            : `<span class="hint">${
                isForensic
                  ? 'Pháp y: dùng Đánh dấu để theo dõi (im lặng)'
                  : !st.myHasBadge
                    ? 'Bạn đã hết Huy hiệu — có thể Đánh dấu & Ping giúp đội'
                    : cardMode === 'accuse'
                      ? 'Chọn 1 Đỏ + 1 Xanh cùng 1 nghi phạm để Phá án'
                      : cardMode === 'mark'
                        ? 'Bấm thẻ để xoay vòng: Trống → ⭐ → ✕ mờ (chỉ máy bạn thấy)'
                        : 'Bấm thẻ để làm sáng 5s trên màn hình cả bàn'
              }</span>`
        }
      </div>
    `;

    el.bottomBar.querySelectorAll('button[data-dc-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        cardMode = b.dataset.dcMode;
        renderBottomBar(st);
      });
    });
    const bConfirm = document.getElementById('btn-dc-accuse-confirm');
    if (bConfirm && readyToAccuse) {
      bConfirm.addEventListener('click', () => {
        if (
          !window.confirm(
            `Dùng Huy hiệu duy nhất để phá án:\n${targetPl.name} — ${meansCard.name} + ${clueCard.name}?`,
          )
        ) {
          return;
        }
        ctx.emitGameEvent('dc:accuse', { ...draftSelection });
        resetDraftSelection();
      });
    }
    const bClear = document.getElementById('btn-dc-accuse-clear');
    if (bClear) {
      bClear.addEventListener('click', () => {
        resetDraftSelection();
        renderSuspectsGrid(st);
        renderBottomBar(st);
      });
    }
  }

  function renderDrawers(st) {
    const isForensic = st.myPlayerId === st.forensicId && st.phase !== 'GAME_OVER';
    if (el.chatMessages) {
      el.chatMessages.innerHTML = (st.chat || [])
        .map(
          (m) =>
            `<div class="chat-msg${m.playerId === st.myPlayerId ? ' self' : ''}"><strong>${escapeHtml(m.name)}:</strong> ${escapeHtml(m.text)}</div>`,
        )
        .join('') || '<p class="hint">Chưa có tin nhắn nào.</p>';
      el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
    }
    if (el.chatInput) el.chatInput.disabled = isForensic;
    if (el.chatSendBtn) el.chatSendBtn.disabled = isForensic;
    if (el.chatLockHint) {
      el.chatLockHint.textContent = isForensic
        ? '🔒 Pháp y không được nhắn tin để giữ luật im lặng.'
        : 'Thảo luận cùng nhóm điều tra (Pháp y bị khóa chat).';
    }
    if (el.chatDrawer && el.chatDrawer.classList.contains('hidden') && el.chatBadge) {
      const diff = (st.chat || []).length - lastSeenChatLen;
      el.chatBadge.textContent = String(Math.max(0, diff));
      el.chatBadge.classList.toggle('hidden', diff <= 0);
    }

    if (el.logList) {
      el.logList.innerHTML = (st.logs || [])
        .slice()
        .reverse()
        .map((l) => `<li class="log-item ${escapeHtml(l.type || 'info')}">${escapeHtml(l.text)}</li>`)
        .join('');
    }
    if (el.logDrawer && el.logDrawer.classList.contains('hidden') && el.logBadge) {
      const diff = (st.logs || []).length - lastSeenLogLen;
      el.logBadge.textContent = String(Math.max(0, diff));
      el.logBadge.classList.toggle('hidden', diff <= 0);
    }

    if (el.historyBody) {
      const accHtml = (st.accusations || [])
        .map((a) => {
          const badge = a.outcome === 'CORRECT' ? '✅ ĐÚNG' : a.outcome === 'TRAP' ? '🦊 BẪY GIẢ' : '❌ SAI';
          return `<div class="dc-gameover-item"><strong>${badge}</strong> — ${escapeHtml(a.accuserName)} đoán <strong>${escapeHtml(a.targetName)}</strong>: ${escapeHtml(a.meansName)} + ${escapeHtml(a.clueName)}</div>`;
        })
        .join('');
      const remHtml = (st.removedTiles || [])
        .map((t) => `<div class="dc-gameover-item">🗑️ <strong>${escapeHtml(t.title)}</strong> (đã gỡ)</div>`)
        .join('');
      el.historyBody.innerHTML = `
        <h4 style="margin:0 0 6px;">Lịch sử phá án (${(st.accusations || []).length})</h4>
        <div style="display:flex;flex-direction:column;gap:5px;margin-bottom:12px;">${accHtml || '<span class="hint">Chưa có ai phá án.</span>'}</div>
        <h4 style="margin:0 0 6px;">Bảng Hiện trường đã gỡ (${(st.removedTiles || []).length})</h4>
        <div style="display:flex;flex-direction:column;gap:5px;">${remHtml || '<span class="hint">Chưa có bảng nào bị gỡ.</span>'}</div>
      `;
    }
  }

  function renderGame(st) {
    if (!st) return;
    if (st.phase !== lastPhaseKey) {
      lastPhaseKey = st.phase;
      if (st.phase === 'DC_INVESTIGATE' && (st.myPlayerId === st.forensicId || !st.myHasBadge) && cardMode === 'accuse') {
        cardMode = 'mark';
      }
      if (st.phase === 'DC_MURDER_PICK' || st.phase === 'DC_CLEVER_PICK') {
        resetDraftSelection();
      }
    }

    if (el.roomCode) el.roomCode.textContent = st.code;
    if (el.waveBadge) {
      el.waveBadge.textContent = `Đợt #${st.clueWave || 1} • ${(st.activeTiles || []).length} bảng • ${st.wrongSinceLastClue || 0}/2 sai`;
    }
    if (el.timerPill && !st.timerEndsAt) {
      el.timerPill.textContent = st.phase === 'DC_INVESTIGATE' ? '∞ Tự do' : '--:--';
      el.timerPill.classList.remove('urgent');
    }

    renderRoleStrip(st);
    renderScenePanel(st);
    renderPhaseBanner(st);
    renderSuspectsGrid(st);
    renderBottomBar(st);
    renderDrawers(st);
    clearFxIfNeeded(st);
  }

  function updateTimers(st, serverOffsetMs) {
    if (!el.timerPill || !st || !st.timerEndsAt) return;
    const rem = st.timerEndsAt - (Date.now() + serverOffsetMs);
    el.timerPill.textContent = formatCountdown(rem);
    el.timerPill.classList.toggle('urgent', rem <= 15000);
  }

  function getNoteRoles() {
    return [
      { id: 'MURDERER', label: 'Sát thủ', cls: 'role-wolf' },
      { id: 'ACCOMPLICE', label: 'Đồng phạm', cls: 'role-wolf' },
      { id: 'INSIDE_MAN', label: 'Nội gián', cls: 'role-wolf' },
      { id: 'WITNESS', label: 'Nhân chứng', cls: 'role-good' },
      { id: 'LAB_TECH', label: 'Kỹ thuật viên', cls: 'role-good' },
      { id: 'INVESTIGATOR', label: 'Cảnh sát', cls: 'role-good' },
    ];
  }

  window.GameRegistry.register({
    id: 'deception',
    name: 'Deception: Kỳ Án',
    icon: '🔍',
    minPlayers: 4,
    maxPlayers: 12,
    viewId: 'view-deception',
    lobbyContainerId: 'lobby-config-deception',
    rulesContentId: 'rules-content-deception',
    rulesTabLabel: '🔍 Deception (4–12)',
    init: (pluginCtx) => {
      ctx = pluginCtx;
      bindLobbyEvents();
      bindGameEvents();
    },
    renderLobby,
    getStartStatus,
    renderGame,
    updateTimers,
    getNoteRoles,
  });
})();
