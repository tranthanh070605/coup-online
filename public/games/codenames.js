(() => {
  'use strict';

  const { escapeHtml } = window.GameRegistry;
  const { formatCountdown } = window.RoundTable;

  const CN_PHASE_DURATIONS_MS = {
    CN_CLUE: 90000,
    CN_GUESS: 90000,
  };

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
  let lastSeenChatSeq = 0;
  let lastSeenLogSeq = 0;
  let lastDockSignature = '';
  let lastBoardGameSignature = '';
  let justStartedFromLobby = false;

  const el = {
    // Lobby
    cfgLangModeGroup: document.getElementById('cn-cfg-langmode-group'),
    cfgAssistGroup: document.getElementById('cn-cfg-assist-group'),
    cfgLevelGroup: document.getElementById('cn-cfg-level-group'),
    cfgTopicsSummary: document.getElementById('cn-cfg-topics-summary'),
    btnTopicsAll: document.getElementById('cn-btn-topics-all'),
    cfgTopicsGrid: document.getElementById('cn-cfg-topics-grid'),
    cfgClueTimerGroup: document.getElementById('cn-cfg-cluetimer-group'),
    cfgGuessTimerGroup: document.getElementById('cn-cfg-guesstimer-group'),
    btnRandomizeTeams: document.getElementById('cn-btn-randomize-teams'),
    cfgBalanceNote: document.getElementById('cn-cfg-balance-note'),
    lobbyTeams: document.getElementById('cn-lobby-teams'),

    // Stage
    stageShell: document.getElementById('cn-stage-shell'),
    roomCode: document.getElementById('cn-room-code'),
    modePill: document.getElementById('cn-mode-pill'),
    timerPill: document.getElementById('cn-timer-pill'),
    timerBar: document.getElementById('cn-timer-bar'),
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
    boardGrid: document.getElementById('cn-board-grid'),
    actionDock: document.getElementById('cn-action-dock'),
    gameoverPanel: document.getElementById('cn-gameover-panel'),
    fxLayer: document.getElementById('cn-fx-layer'),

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
        el.cfgTopicsSummary.textContent = `Tổng hợp (${cfg.totalWords || 546} từ)`;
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

    if (state.phase === 'CN_CLUE') {
      const dockSig = `CLUE:${state.turnNumber}:${state.currentTeam}:${state.myPlayerId}:${isMyTeam}:${isSpymaster}`;
      if (dockSig === lastDockSignature && el.actionDock.querySelector('#cn-clue-form')) {
        return;
      }
      lastDockSignature = dockSig;

      if (isMyTeam && isSpymaster) {
        el.actionDock.innerHTML = `
          <div class="hint" style="width:100%;">🎙️ Chơi gọi voice? Đội trưởng giữ im lặng &amp; chỉ gửi <strong>[Từ khóa + Số]</strong> bên dưới.</div>
          <form id="cn-clue-form" class="cn-clue-form">
            <input id="cn-clue-word-input" class="cn-clue-input" type="text" maxlength="28" placeholder="Nhập 1 từ gợi ý (Anh hoặc Việt)..." autocomplete="off" />
            <select id="cn-clue-count-select" class="cn-clue-select" aria-label="Số từ liên quan">
              <option value="1">1 từ</option>
              <option value="2" selected>2 từ</option>
              <option value="3">3 từ</option>
              <option value="4">4 từ</option>
              <option value="5">5 từ</option>
              <option value="6">6 từ</option>
              <option value="7">7 từ</option>
              <option value="8">8 từ</option>
              <option value="9">9 từ</option>
              <option value="0">0 (Mở tự do)</option>
              <option value="INFINITY">∞ (Không giới hạn)</option>
            </select>
            <button type="submit" class="btn btn-primary">🧭 Gửi gợi ý</button>
          </form>
        `;
      } else {
        el.actionDock.innerHTML = `
          <div class="cn-guess-bar">
            <span>⏳ Đang chờ <strong>Đội trưởng ${escapeHtml(teamLabel(state.currentTeam))}</strong> nghĩ gợi ý...</span>
            <span class="hint">${isSpymaster ? 'Hãy tranh thủ quan sát bản đồ màu của bàn!' : 'Chờ gợi ý rồi thảo luận cùng đồng đội nhé.'}</span>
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
          <strong>📚 Ôn tập 25 từ vựng ván này</strong>
          <div class="seg-group" id="cn-vocab-filter-group">
            <button type="button" class="btn btn-xs ${vocabFilter === 'all' ? 'btn-primary' : 'btn-secondary'}" data-cnvfilter="all">Tất cả (25)</button>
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
    if (el.vocabDrawerList) {
      const revealedCount = (state.board || []).filter((c) => c.revealed).length;
      if (el.vocabDrawerSummary) {
        el.vocabDrawerSummary.textContent = `Đã mở ${revealedCount}/25 từ • Bấm 🔊 để nghe phát âm tiếng Anh.`;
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

    if (el.roomCode) el.roomCode.textContent = state.code || '-----';
    if (el.modePill) el.modePill.textContent = langModeLabel(state.config?.languageMode);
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
        el.turnSub.textContent = 'Xem bảng ôn tập 25 từ bên dưới';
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

    const fx = ensureFx(state);
    if (fx) {
      fx.enqueue(state.fxEvents || [], { replayAll: justStartedFromLobby });
    }
    justStartedFromLobby = false;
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
      const total = Math.max(1000, timerTotalMs || 90000);
      const pct = Math.max(0, Math.min(100, (remainingMs / total) * 100));
      el.timerBar.style.width = `${pct}%`;
    }
  }

  function init(pluginCtx) {
    ctx = pluginCtx;

    // Lobby config handlers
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

      el.stageShell.addEventListener('submit', (e) => {
        if (e.target && e.target.id === 'cn-clue-form') {
          e.preventDefault();
          const wordInput = document.getElementById('cn-clue-word-input');
          const countSelect = document.getElementById('cn-clue-count-select');
          const word = wordInput ? wordInput.value.trim() : '';
          const count = countSelect ? countSelect.value : '1';
          if (!word) {
            ctx.showToast('Vui lòng nhập từ gợi ý.', true);
            return;
          }
          ctx.emitGameEvent('cn:giveClue', { word, count });
        }
      });
    }

    // Drawers
    const closeAllDrawers = () => {
      chatOpen = false;
      logsOpen = false;
      vocabOpen = false;
      if (el.chatDrawer) el.chatDrawer.classList.add('hidden');
      if (el.logDrawer) el.logDrawer.classList.add('hidden');
      if (el.vocabDrawer) el.vocabDrawer.classList.add('hidden');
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
        if (fxController) fxController.reset();
      }
      if (nextState.phase === 'LOBBY') {
        lastBoardGameSignature = '';
        lastDockSignature = '';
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
