(() => {
  'use strict';

  const VIEW_MODE_KEY = 'ag_view_mode';
  const QUESTION_MAX_LEN = 80;
  const EMOTES = [
    { id: 'wave', icon: '👋', label: 'Vẫy tay' },
    { id: 'laugh', icon: '😆', label: 'Cười' },
    { id: 'love', icon: '💖', label: 'Thả tim' },
    { id: 'think', icon: '🤔', label: 'Suy nghĩ' },
    { id: 'clap', icon: '👏', label: 'Vỗ tay' },
    { id: 'fire', icon: '🔥', label: 'Sẵn sàng' },
  ];

  let pluginCtx = null;
  let viewMode = typeof localStorage !== 'undefined' && localStorage.getItem(VIEW_MODE_KEY) === '2d' ? '2d' : '3d';
  let webglFailed = false;
  let ag3dActivated = false;
  let boardOpen = true;
  let activeModal = null; // null | 'history' | 'score' | 'players'
  let emotePickerOpen = false;
  let lastState = null;
  let lastPhase = null;
  let lastAskerId = null;
  let clockOffsetMs = 0;
  let draftQuestion = '';
  let lastActionSig = '';

  const els = {};

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg, isError = false) {
    if (pluginCtx && typeof pluginCtx.showToast === 'function') {
      pluginCtx.showToast(msg, isError);
    }
  }

  function emitGame(event, payload = {}) {
    if (pluginCtx && typeof pluginCtx.emitGameEvent === 'function') {
      return pluginCtx.emitGameEvent(event, payload);
    }
    console.warn(`[animal-guess] Missing pluginCtx.emitGameEvent for "${event}"`);
    return Promise.resolve({ ok: false, error: 'Chưa kết nối được máy chủ.' });
  }

  function emitAck(event, payload = {}) {
    if (pluginCtx && typeof pluginCtx.emitAck === 'function') {
      return pluginCtx.emitAck(event, payload);
    }
    console.warn(`[animal-guess] Missing pluginCtx.emitAck for "${event}"`);
    return Promise.resolve({ ok: false, error: 'Chưa kết nối được máy chủ.' });
  }

  function getNotesKey(state) {
    if (!state || !state.code) return null;
    return `ag_notes_${state.code}_r${state.round || 1}`;
  }

  function loadStruckIds(state) {
    const key = getNotesKey(state);
    if (!key || typeof sessionStorage === 'undefined') return new Set();
    try {
      const raw = sessionStorage.getItem(key);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  }

  function saveStruckIds(state, set) {
    const key = getNotesKey(state);
    if (!key || typeof sessionStorage === 'undefined') return;
    try {
      sessionStorage.setItem(key, JSON.stringify(Array.from(set)));
    } catch {
      // ignore quota error
    }
  }

  function toggleStruck(state, tileId) {
    const set = loadStruckIds(state);
    if (set.has(tileId)) set.delete(tileId);
    else set.add(tileId);
    saveStruckIds(state, set);
    renderBoard(state);
  }

  function is3DActive() {
    return viewMode === '3d' && !webglFailed && Boolean(window.AnimalGuess3D) && Boolean(els.canvasWrap);
  }

  function cacheElements() {
    els.root = document.getElementById('ag-root');
    els.stage3d = document.getElementById('ag-stage-3d');
    els.canvasWrap = document.getElementById('ag-3d-canvas-wrap');
    els.overlay = document.getElementById('ag-3d-overlay');
    els.turnTitle = document.getElementById('ag-turn-title');
    els.roundPill = document.getElementById('ag-round-pill');
    els.lastQ = document.getElementById('ag-last-q');
    els.timerBadge = document.getElementById('ag-timer-badge');
    els.btnCopy = document.getElementById('ag-btn-copy');
    els.btnPlayers = document.getElementById('ag-btn-players');
    els.btnRank = document.getElementById('ag-btn-rank');
    els.toggleViewBtn = document.getElementById('ag-toggle-view');
    els.btnReturn = document.getElementById('ag-btn-return');
    els.camBtn = document.getElementById('ag-cam-btn');
    els.toggleBoardTopBtn = document.getElementById('ag-toggle-board-top');
    els.btnRules = document.getElementById('ag-btn-rules');
    els.btnCollapse = document.getElementById('ag-btn-collapse');
    els.btnTableFocus = document.getElementById('ag-btn-table-focus');
    els.toggleBoardBtn = document.getElementById('ag-toggle-board');
    els.statusPill = document.getElementById('ag-status-pill');
    els.scoreBtn = document.getElementById('ag-score-btn');
    els.emoteBtn = document.getElementById('ag-emote-btn');
    els.historyBtn = document.getElementById('ag-history-btn');
    els.emotePicker = document.getElementById('ag-emote-picker');
    els.players2d = document.getElementById('ag-2d-players');
    els.boardWrap = document.getElementById('ag-board-wrap');
    els.boardGrid = document.getElementById('ag-board-grid');
    els.actionPanel = document.getElementById('ag-action-panel');
    els.modalLayer = document.getElementById('ag-modal-layer');
  }

  function toggleBoard(nextVal) {
    boardOpen = typeof nextVal === 'boolean' ? nextVal : !boardOpen;
    if (lastState) {
      applyViewMode(lastState);
      renderActionPanel(lastState, true);
    }
  }

  function openRulesModal() {
    const modal = document.getElementById('modal-rules');
    if (!modal) return;
    modal.classList.remove('hidden');
    const tabBtn = document.querySelector('#rules-tabs button[data-rulestab="animal-guess"]');
    if (tabBtn && typeof tabBtn.click === 'function') {
      tabBtn.click();
    }
  }

  function bindStaticHandlers() {
    if (!els.root) cacheElements();
    if (!els.root || els.root.dataset.agBound === '1') return;
    els.root.dataset.agBound = '1';

    if (window.AnimalGuess3D && els.canvasWrap) {
      window.AnimalGuess3D.init({
        canvasWrap: els.canvasWrap,
        overlayEl: els.overlay,
        onFallback: () => {
          webglFailed = true;
          viewMode = '2d';
          ag3dActivated = false;
          if (lastState) applyViewMode(lastState);
        },
      });
    }

    if (els.btnCopy) {
      els.btnCopy.addEventListener('click', () => {
        const code = lastState && lastState.code ? lastState.code : '';
        if (!code) return;
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(code).then(
            () => showToast(`Đã sao chép mã phòng: ${code}`),
            () => showToast(`Mã phòng: ${code}`),
          );
        } else {
          showToast(`Mã phòng: ${code}`);
        }
      });
    }

    const openModalToggle = (mode) => {
      activeModal = activeModal === mode ? null : mode;
      emotePickerOpen = false;
      if (els.emotePicker) els.emotePicker.classList.add('hidden');
      if (lastState) renderModal(lastState);
    };

    if (els.btnPlayers) els.btnPlayers.addEventListener('click', () => openModalToggle('players'));
    if (els.btnRank) els.btnRank.addEventListener('click', () => openModalToggle('score'));
    if (els.scoreBtn) els.scoreBtn.addEventListener('click', () => openModalToggle('score'));
    if (els.historyBtn) els.historyBtn.addEventListener('click', () => openModalToggle('history'));

    if (els.toggleViewBtn) {
      els.toggleViewBtn.addEventListener('click', () => {
        if (webglFailed) return;
        viewMode = viewMode === '3d' ? '2d' : '3d';
        if (typeof localStorage !== 'undefined') localStorage.setItem(VIEW_MODE_KEY, viewMode);
        if (viewMode === '2d' && ag3dActivated && window.AnimalGuess3D) {
          window.AnimalGuess3D.deactivate();
          ag3dActivated = false;
        }
        if (lastState) applyViewMode(lastState);
      });
    }

    if (els.btnReturn) {
      els.btnReturn.addEventListener('click', async () => {
        const res = await emitAck('game:voteReturnLobby', { vote: true });
        if (res && res.ok) {
          showToast(res.returnedToLobby ? 'Cả phòng đã đồng ý — quay lại sảnh chờ!' : 'Đã gửi đề nghị về sảnh chờ.');
        }
      });
    }

    if (els.camBtn) {
      els.camBtn.addEventListener('click', () => {
        if (window.AnimalGuess3D && is3DActive()) {
          const next = window.AnimalGuess3D.cycleCameraMode();
          showToast(next === 'pov' ? 'Góc nhìn: Tại bàn (POV)' : 'Góc nhìn: Toàn cảnh');
        }
      });
    }

    if (els.toggleBoardTopBtn) els.toggleBoardTopBtn.addEventListener('click', () => toggleBoard());
    if (els.btnCollapse) els.btnCollapse.addEventListener('click', () => toggleBoard());
    if (els.toggleBoardBtn) els.toggleBoardBtn.addEventListener('click', () => toggleBoard());
    if (els.btnTableFocus) els.btnTableFocus.addEventListener('click', () => toggleBoard(false));
    if (els.btnRules) els.btnRules.addEventListener('click', openRulesModal);

    if (els.emoteBtn && els.emotePicker) {
      els.emotePicker.innerHTML = EMOTES.map(
        (em) => `<button type="button" class="ag-emote-item" data-emote="${escapeHtml(em.id)}" title="${escapeHtml(em.label)}">${em.icon}</button>`,
      ).join('');
      els.emotePicker.querySelectorAll('.ag-emote-item').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-emote');
          emotePickerOpen = false;
          els.emotePicker.classList.add('hidden');
          emitAck('lobby:emote', { emoteId: id });
          if (lastState && lastState.myPlayerId && window.AnimalGuess3D && is3DActive()) {
            window.AnimalGuess3D.triggerEmote(lastState.myPlayerId, id);
          }
        });
      });
      els.emoteBtn.addEventListener('click', () => {
        emotePickerOpen = !emotePickerOpen;
        els.emotePicker.classList.toggle('hidden', !emotePickerOpen);
      });
    }
  }

  function applyViewMode(state) {
    if (!els.root) return;
    const use3d = is3DActive();
    els.root.classList.toggle('mode-3d', use3d);
    els.root.classList.toggle('mode-2d', !use3d);
    if (els.stage3d) els.stage3d.classList.toggle('hidden', !use3d);
    if (els.players2d) els.players2d.classList.toggle('hidden', use3d);
    if (els.camBtn) els.camBtn.classList.toggle('hidden', !use3d);
    if (els.toggleViewBtn) {
      els.toggleViewBtn.textContent = use3d ? '⚙️' : '🎲';
      els.toggleViewBtn.title = use3d ? 'Chuyển sang giao diện 2D' : 'Chuyển sang giao diện 3D';
      els.toggleViewBtn.disabled = webglFailed;
    }

    const showBoard = !use3d || boardOpen;
    if (els.boardWrap) {
      els.boardWrap.classList.toggle('hidden', !showBoard);
      const isGuessMode = Boolean(state && state.phase === 'GUESS' && state.askerId === state.myPlayerId);
      els.boardWrap.classList.toggle('is-guess-mode', isGuessMode);
    }
    if (els.toggleBoardBtn) {
      const len = state && Array.isArray(state.board) ? state.board.length : 24;
      els.toggleBoardBtn.textContent = `⊞ Bảng từ ${len}`;
      els.toggleBoardBtn.classList.toggle('is-active', showBoard);
    }
    if (els.btnTableFocus) {
      els.btnTableFocus.classList.toggle('is-active', !showBoard);
    }
    if (els.btnCollapse) {
      els.btnCollapse.textContent = showBoard ? '▼' : '▲';
    }
    if (els.toggleBoardTopBtn) {
      els.toggleBoardTopBtn.textContent = showBoard ? '⌄' : '⌃';
    }

    if (use3d && window.AnimalGuess3D && !ag3dActivated) {
      ag3dActivated = true;
      Promise.resolve(window.AnimalGuess3D.activate({ defaultCameraMode: 'pov' }))
        .then((ok) => {
          if (!ok) {
            webglFailed = true;
            ag3dActivated = false;
            viewMode = '2d';
            applyViewMode(lastState || state);
            return;
          }
          if (lastState) {
            window.AnimalGuess3D.syncState(lastState);
            window.AnimalGuess3D.enqueueFx(lastState.fxEvents || [], { replayAll: false });
          }
        })
        .catch(() => {
          webglFailed = true;
          ag3dActivated = false;
          viewMode = '2d';
          applyViewMode(lastState || state);
        });
    } else if (use3d && window.AnimalGuess3D && ag3dActivated) {
      window.AnimalGuess3D.syncState(state);
      window.AnimalGuess3D.enqueueFx(state.fxEvents || [], { replayAll: false });
    }
  }

  function renderPlayers2D(state) {
    if (!els.players2d) return;
    const players = Array.isArray(state.players) ? state.players : [];
    const html = players
      .map((p) => {
        const isAsker = p.id === state.askerId && state.phase !== 'GAME_OVER' && state.phase !== 'ROUND_END';
        const hidden = Boolean(p.isSelf && !p.revealed && state.phase !== 'ROUND_END' && state.phase !== 'GAME_OVER');
        const ansMap = { yes: ['Có ✓', 'yes'], no: ['Không ✕', 'no'], unsure: ['Không chắc', 'unsure'] };
        const ans = p.answer && ansMap[p.answer]
          ? `<span class="ag-answer-tag ${ansMap[p.answer][1]}">${ansMap[p.answer][0]}</span>`
          : '';
        const cardHtml = hidden
          ? `<div class="ag-head-card unknown">?</div>`
          : p.animal
          ? `<div class="ag-head-card">
               <img class="ag-card-art" src="/assets/animal-guess/${escapeHtml(p.animal.id)}.webp" alt="${escapeHtml(p.animal.name)}" onerror="this.style.display='none';this.nextElementSibling.style.display='block';" />
               <span class="ag-card-emoji" style="display:none">${escapeHtml(p.animal.emoji || '🐾')}</span>
               <span class="ag-head-card-name">${escapeHtml(p.animal.name)}</span>
             </div>`
          : `<div class="ag-head-card unknown">?</div>`;

        return `
          <div class="ag-player-card ${isAsker ? 'active' : ''} ${p.correct ? 'done' : ''}">
            ${cardHtml}
            <div class="ag-player-name">${escapeHtml(p.name)}${p.isSelf ? ' (bạn)' : ''}</div>
            <div class="ag-player-meta">${p.totalStars || 0}★ · Lượt ${p.turnsUsed || 0}/${p.maxTurns || 2}</div>
            ${ans}
          </div>
        `;
      })
      .join('');
    els.players2d.innerHTML = html;
  }

  function renderBoard(state) {
    if (!els.boardGrid) return;
    const board = Array.isArray(state.board) ? state.board : [];
    const struckIds = loadStruckIds(state);
    const canGuess = state.phase === 'GUESS' && state.askerId === state.myPlayerId;

    els.boardGrid.innerHTML = board
      .map((a) => {
        const cls = ['ag-tile'];
        if (a.mythical) cls.push('mythical');
        if (struckIds.has(a.id)) cls.push('struck');
        if (canGuess) cls.push('guessable');
        return `
          <div class="${cls.join(' ')}" data-tile-id="${escapeHtml(a.id)}" title="${escapeHtml(a.name)} (${canGuess ? 'bấm để đoán / chuột phải gạch' : 'bấm hoặc giữ để gạch'})">
            <img class="ag-tile-img" src="/assets/animal-guess/${escapeHtml(a.id)}.webp" alt="${escapeHtml(a.name)}" onerror="this.style.display='none';this.nextElementSibling.style.display='block';" />
            <span class="ag-tile-emoji" style="display:none">${escapeHtml(a.emoji || '🐾')}</span>
            <span class="ag-tile-name">${escapeHtml(a.name)}</span>
          </div>
        `;
      })
      .join('');

    els.boardGrid.querySelectorAll('.ag-tile').forEach((tileEl) => {
      const tileId = tileEl.getAttribute('data-tile-id');
      let pressTimer = null;
      let longPressed = false;

      tileEl.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        toggleStruck(state, tileId);
      });

      tileEl.addEventListener('touchstart', () => {
        longPressed = false;
        pressTimer = setTimeout(() => {
          longPressed = true;
          toggleStruck(state, tileId);
        }, 500);
      }, { passive: true });

      tileEl.addEventListener('touchend', () => {
        if (pressTimer) clearTimeout(pressTimer);
      });

      tileEl.addEventListener('click', () => {
        if (longPressed) return;
        if (canGuess) {
          emitGame('ag:guess', { tileId });
        } else {
          toggleStruck(state, tileId);
        }
      });
    });
  }

  function renderActionPanel(state, force = false) {
    if (!els.actionPanel) return;
    const isAsker = state.askerId === state.myPlayerId;
    const asker = (state.players || []).find((p) => p.id === state.askerId);
    const askerName = asker ? asker.name : 'Người chơi';
    const me = (state.players || []).find((p) => p.id === state.myPlayerId);
    const myAns = me ? me.answer : null;
    const c = state.answerCounts || { yes: 0, no: 0, unsure: 0 };

    // Update bottom status pill
    if (els.statusPill) {
      let label = 'Đang chờ lượt';
      if (state.phase === 'ASK') label = isAsker ? 'Đến lượt bạn hỏi!' : `Chờ ${askerName} hỏi`;
      else if (state.phase === 'ANSWER') label = isAsker ? `${c.yes} Có · ${c.no} Không` : (myAns ? 'Đã trả lời' : 'Bấm Có / Không');
      else if (state.phase === 'GUESS') label = isAsker ? 'Chọn 1 ô để đoán!' : `Chờ ${askerName} đoán`;
      else if (state.phase === 'ROUND_END') label = `Hết vòng ${state.round}/${state.totalRounds}`;
      else if (state.phase === 'GAME_OVER') label = 'Kết thúc ván';
      els.statusPill.textContent = label;
    }

    const use3d = is3DActive();
    const shouldFloatAboveBoard = use3d && boardOpen && state.phase === 'GUESS' && isAsker;
    els.actionPanel.classList.toggle('above-board', shouldFloatAboveBoard);

    // Determine whether contextual panel needs to show
    const showAskInput = state.phase === 'ASK' && isAsker;
    const showAnswerButtons = state.phase === 'ANSWER' && !isAsker;
    const showAnswerWait = state.phase === 'ANSWER' && isAsker;
    const showGuessControls = state.phase === 'GUESS' && isAsker;
    const showGameOverBar = state.phase === 'GAME_OVER';

    if (!showAskInput && !showAnswerButtons && !showAnswerWait && !showGuessControls && !showGameOverBar) {
      lastActionSig = '';
      els.actionPanel.innerHTML = '';
      els.actionPanel.classList.add('hidden');
      return;
    }

    els.actionPanel.classList.remove('hidden');

    if (showAskInput) {
      const sig = `ASK:${state.round}:${state.askerId}:${(state.quickQuestions || []).length}`;
      if (!force && sig === lastActionSig && els.actionPanel.querySelector('#ag-ask-input')) {
        return; // Keep typing input & focus untouched!
      }
      lastActionSig = sig;
      const chips = (state.quickQuestions || [])
        .map((q) => `<button type="button" class="ag-chip" data-q="${escapeHtml(q)}">${escapeHtml(q)}</button>`)
        .join('');
      els.actionPanel.innerHTML = `
        <div class="ag-dock-row">
          <input id="ag-ask-input" class="ag-ask-input" maxlength="${QUESTION_MAX_LEN}" value="${escapeHtml(draftQuestion)}" placeholder="Nhập câu hỏi Có/Không (tối đa ${QUESTION_MAX_LEN} ký tự)..." />
          <button id="ag-ask-send" class="ag-btn ag-btn-primary" type="button">Gửi hỏi</button>
        </div>
        <div class="ag-chips">${chips}</div>
      `;
      const input = els.actionPanel.querySelector('#ag-ask-input');
      const sendBtn = els.actionPanel.querySelector('#ag-ask-send');
      const doSend = async () => {
        const text = input ? input.value.trim() : draftQuestion.trim();
        if (!text) {
          showToast('Vui lòng nhập câu hỏi.', true);
          return;
        }
        const res = await emitGame('ag:ask', { text });
        if (res && res.ok) {
          draftQuestion = '';
          if (input) input.value = '';
        }
      };
      if (input) {
        input.addEventListener('input', () => {
          draftQuestion = input.value;
        });
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            doSend();
          }
        });
      }
      if (sendBtn) sendBtn.addEventListener('click', doSend);
      els.actionPanel.querySelectorAll('.ag-chip').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const q = btn.getAttribute('data-q');
          if (!q) return;
          const res = await emitGame('ag:ask', { text: q });
          if (res && res.ok) draftQuestion = '';
        });
      });
      return;
    }

    if (showAnswerButtons) {
      const qText = state.currentQuestion ? state.currentQuestion.text : '';
      const askerAnimal = asker && asker.animal ? ` (${asker.animal.emoji} ${asker.animal.name})` : '';
      lastActionSig = `ANS:${qText}:${myAns || ''}`;
      els.actionPanel.innerHTML = `
        <div class="ag-hint"><strong>${escapeHtml(askerName)}${escapeHtml(askerAnimal)}</strong> hỏi: <strong>"${escapeHtml(qText)}"</strong></div>
        <div class="ag-dock-row">
          <button type="button" class="ag-btn ag-btn-yes" data-ans="yes">${myAns === 'yes' ? '✓ ' : ''}Có</button>
          <button type="button" class="ag-btn ag-btn-no" data-ans="no">${myAns === 'no' ? '✓ ' : ''}Không</button>
          <button type="button" class="ag-btn ag-btn-unsure" data-ans="unsure">${myAns === 'unsure' ? '✓ ' : ''}Không chắc</button>
        </div>
      `;
      els.actionPanel.querySelectorAll('[data-ans]').forEach((btn) => {
        btn.addEventListener('click', () => {
          emitGame('ag:answer', { value: btn.getAttribute('data-ans') });
        });
      });
      return;
    }

    if (showAnswerWait) {
      const qText = state.currentQuestion ? state.currentQuestion.text : '';
      lastActionSig = `ANSWAIT:${qText}:${c.yes}:${c.no}:${c.unsure}`;
      els.actionPanel.innerHTML = `<div class="ag-hint">Câu hỏi của bạn: <strong>"${escapeHtml(qText)}"</strong> · ${c.yes} Có · ${c.no} Không · ${c.unsure} Không chắc</div>`;
      return;
    }

    if (showGuessControls) {
      const lq = state.lastQuestion;
      const ansChips = lq
        ? (lq.answers || [])
            .map((a) => {
              const cls = a.value || 'none';
              const label = a.value === 'yes' ? 'Có' : a.value === 'no' ? 'Không' : a.value === 'unsure' ? 'Không chắc' : '—';
              return `<span class="ag-answer-tag ${cls}">${escapeHtml(a.name)}: ${label}</span>`;
            })
            .join('')
        : '';
      lastActionSig = `GUESS:${state.round}:${state.askerId}`;
      els.actionPanel.innerHTML = `
        <div class="ag-hint">🎯 Bấm 1 ô trên bảng để đoán, hoặc bỏ qua!</div>
        ${ansChips ? `<div class="ag-dock-row">${ansChips}</div>` : ''}
        <div class="ag-dock-row">
          <button id="ag-skip-btn" type="button" class="ag-btn ag-btn-ghost">Bỏ qua lượt đoán</button>
        </div>
      `;
      const skipBtn = els.actionPanel.querySelector('#ag-skip-btn');
      if (skipBtn) skipBtn.addEventListener('click', () => emitGame('ag:skip', {}));
      return;
    }

    if (showGameOverBar) {
      const sorted = (state.players || []).slice().sort((a, b) => (b.totalStars || 0) - (a.totalStars || 0));
      const winner = sorted[0];
      lastActionSig = 'GAME_OVER';
      els.actionPanel.innerHTML = `
        <div class="ag-hint">🏆 Chiến thắng: <strong>${winner ? escapeHtml(winner.name) : ''}</strong> (${winner ? winner.totalStars : 0}★)!</div>
        <div class="ag-dock-row">
          <button id="ag-show-final" type="button" class="ag-btn ag-btn-primary">Xem bảng điểm</button>
        </div>
      `;
      const btn = els.actionPanel.querySelector('#ag-show-final');
      if (btn) {
        btn.addEventListener('click', () => {
          activeModal = 'score';
          renderModal(state);
        });
      }
    }
  }

  function renderModal(state) {
    if (!els.modalLayer) return;
    const mode = activeModal || (state.phase === 'ROUND_END' || state.phase === 'GAME_OVER' ? 'score' : null);
    if (!mode) {
      els.modalLayer.innerHTML = '';
      els.modalLayer.classList.add('hidden');
      return;
    }

    let title = '';
    let bodyHtml = '';

    if (mode === 'history') {
      title = '💬 Lịch sử câu hỏi của bạn';
      const list = Array.isArray(state.myHistory) ? state.myHistory : [];
      bodyHtml = list.length
        ? list
            .map((h) => {
              const c = h.counts || { yes: 0, no: 0, unsure: 0 };
              const res = h.guessCorrect === true
                ? ` · ✅ Đoán đúng "${escapeHtml(h.guessedTileName)}"`
                : h.guessCorrect === false
                ? ` · ❌ Đoán sai "${escapeHtml(h.guessedTileName)}"`
                : h.skipped
                ? ' · Bỏ qua'
                : '';
              return `<div class="ag-hist-item"><strong>Lượt ${h.turnNumber}:</strong> "${escapeHtml(h.text)}"<br/>${c.yes} Có · ${c.no} Không · ${c.unsure} Không chắc${res}</div>`;
            })
            .join('')
        : `<p class="ag-hint">Bạn chưa đặt câu hỏi nào trong vòng này.</p>`;
    } else if (mode === 'players') {
      title = '👥 Người chơi trong phòng';
      bodyHtml = (state.players || [])
        .map((p) => {
          const cardText = p.animal ? `${escapeHtml(p.animal.emoji)} ${escapeHtml(p.animal.name)}` : '❓ Bí mật';
          const status = p.correct ? '✅ Đã đoán đúng' : `Lượt ${p.turnsUsed || 0}/${p.maxTurns || 2}`;
          return `<div class="ag-score-row"><span><strong>${escapeHtml(p.name)}</strong>${p.isSelf ? ' (bạn)' : ''} · ${cardText}</span><span>${status} · <strong>${p.totalStars || 0}★</strong></span></div>`;
        })
        .join('');
    } else {
      title = state.phase === 'GAME_OVER'
        ? '🏆 Tổng kết cuối ván'
        : state.phase === 'ROUND_END'
        ? `🏁 Kết thúc vòng ${state.round}/${state.totalRounds}`
        : '👑 Bảng điểm';
      const sorted = (state.players || []).slice().sort((a, b) => (b.totalStars || 0) - (a.totalStars || 0));
      bodyHtml = sorted
        .map((p, i) => {
          const animalInfo = p.animal ? ` (${escapeHtml(p.animal.emoji)} ${escapeHtml(p.animal.name)})` : '';
          return `<div class="ag-score-row ${i === 0 ? 'top' : ''}">
            <span>#${i + 1} ${escapeHtml(p.name)}${animalInfo}</span>
            <strong>${p.totalStars || 0}★ ${p.earnedStars ? `(+${p.earnedStars})` : ''}</strong>
          </div>`;
        })
        .join('');
    }

    els.modalLayer.innerHTML = `
      <div class="ag-panel-modal" id="ag-modal-bg">
        <div class="ag-panel-card">
          <h3>${title}</h3>
          ${bodyHtml}
          <div class="ag-dock-row" style="margin-top:12px;">
            <button type="button" class="ag-btn ag-btn-primary" id="ag-modal-close">Đóng</button>
          </div>
        </div>
      </div>
    `;
    els.modalLayer.classList.remove('hidden');

    const closeBtn = els.modalLayer.querySelector('#ag-modal-close');
    const bg = els.modalLayer.querySelector('#ag-modal-bg');
    const close = () => {
      activeModal = null;
      els.modalLayer.innerHTML = '';
      els.modalLayer.classList.add('hidden');
    };
    if (closeBtn) closeBtn.addEventListener('click', close);
    if (bg) {
      bg.addEventListener('click', (e) => {
        if (e.target === bg) close();
      });
    }
  }

  function renderHeader(state) {
    const asker = (state.players || []).find((p) => p.id === state.askerId);
    const askerName = asker ? asker.name : '';
    const me = (state.players || []).find((p) => p.id === state.myPlayerId);
    const myStars = me ? me.totalStars || 0 : 0;

    const title = state.phase === 'GAME_OVER'
      ? 'Kết thúc trò chơi'
      : state.phase === 'ROUND_END'
      ? `Hết vòng ${state.round}/${state.totalRounds}`
      : state.phase === 'ANSWER'
      ? `${askerName} đang chờ trả lời`
      : state.phase === 'GUESS'
      ? `${askerName} đang đoán`
      : `${askerName} đang suy nghĩ`;
    if (els.turnTitle) els.turnTitle.textContent = title;
    if (els.roundPill) {
      const label = state.topicLabel || (state.topic === 'fruits' ? 'Trái cây & Rau củ' : 'Động vật & Thần thoại');
      els.roundPill.textContent = `Vòng ${state.round || 1}/${state.totalRounds || 3} · ${label} · ${myStars}★`;
    }
    if (els.lastQ) {
      const lq = state.lastQuestion;
      if (lq) {
        const c = lq.counts || { yes: 0, no: 0, unsure: 0 };
        els.lastQ.textContent = `${lq.askerName} · "${lq.text}" · ${c.yes} Có · ${c.no} Không${c.unsure ? ` · ${c.unsure} ?` : ''}`;
        els.lastQ.classList.remove('hidden');
      } else {
        els.lastQ.classList.add('hidden');
      }
    }
  }

  function init(ctx) {
    pluginCtx = ctx;
    cacheElements();
    bindStaticHandlers();
  }

  // Matches client.js call signature: activePlugin.renderLobby(state, isHost)
  function renderLobby(state, isHost) {
    const container = document.getElementById('lobby-config-animal-guess');
    if (!container) return;
    const cfg = (state && state.config) || { topic: 'animals', rounds: 3, boardSize: 24, askSeconds: 60 };
    const topic = cfg.topic === 'fruits' ? 'fruits' : 'animals';
    const hostFlag = typeof isHost === 'boolean' ? isHost : Boolean(state && state.hostId === state.myPlayerId);
    const disabled = hostFlag ? '' : 'disabled';
    const hintText = topic === 'fruits'
      ? 'Tối đa 2 lượt hỏi/người mỗi vòng · 200 loại (100 trái cây + 100 rau củ/hạt/nấm, rút ngẫu nhiên).'
      : 'Tối đa 2 lượt hỏi/người mỗi vòng · 215 con vật (gồm 50 sinh vật thần thoại).';

    container.innerHTML = `
      <div class="ag-lobby-config">
        <label class="ag-cfg-field">
          <span>Chủ đề</span>
          <select id="ag-cfg-topic" ${disabled}>
            <option value="animals" ${topic === 'animals' ? 'selected' : ''}>🐾 Động vật &amp; Thần thoại (215)</option>
            <option value="fruits" ${topic === 'fruits' ? 'selected' : ''}>🍉 Trái cây &amp; Rau củ (200)</option>
          </select>
        </label>
        <label class="ag-cfg-field">
          <span>Số vòng</span>
          <select id="ag-cfg-rounds" ${disabled}>
            ${[1, 3, 5].map((n) => `<option value="${n}" ${Number(cfg.rounds) === n ? 'selected' : ''}>${n} vòng</option>`).join('')}
          </select>
        </label>
        <label class="ag-cfg-field">
          <span>Cỡ bảng</span>
          <select id="ag-cfg-board" ${disabled}>
            ${[16, 24, 32].map((n) => `<option value="${n}" ${Number(cfg.boardSize) === n ? 'selected' : ''}>${n} ô</option>`).join('')}
          </select>
        </label>
        <label class="ag-cfg-field">
          <span>Thời gian hỏi</span>
          <select id="ag-cfg-ask" ${disabled}>
            ${[45, 60, 90].map((n) => `<option value="${n}" ${Number(cfg.askSeconds) === n ? 'selected' : ''}>${n} giây</option>`).join('')}
          </select>
        </label>
      </div>
      <div class="ag-hint" style="margin-top:6px;">${hintText}</div>
    `;

    if (hostFlag) {
      const bind = (id, key, isStr = false) => {
        const el = container.querySelector(id);
        if (el) {
          el.addEventListener('change', () => {
            const payload = {};
            payload[key] = isStr ? String(el.value) : Number(el.value);
            emitAck('lobby:updateConfig', payload);
          });
        }
      };
      bind('#ag-cfg-topic', 'topic', true);
      bind('#ag-cfg-rounds', 'rounds');
      bind('#ag-cfg-board', 'boardSize');
      bind('#ag-cfg-ask', 'askSeconds');
    }
  }

  function getStartStatus(state, isHost) {
    const count = state && Array.isArray(state.players) ? state.players.length : 0;
    if (!isHost) {
      return { canStart: false, label: 'Chờ chủ phòng bắt đầu' };
    }
    if (count < 2) {
      return { canStart: false, label: 'Cần tối thiểu 2 người chơi' };
    }
    if (count > 12) {
      return { canStart: false, label: 'Tối đa 12 người chơi' };
    }
    return { canStart: true, label: 'Bắt đầu Đoán Con Vật' };
  }

  function onStateChange(nextState, prevPhase) {
    if (prevPhase === 'LOBBY' && nextState && nextState.phase !== 'LOBBY') {
      boardOpen = true;
      activeModal = null;
      emotePickerOpen = false;
      draftQuestion = '';
      lastActionSig = '';
      lastPhase = null;
      lastAskerId = null;
      if (window.AnimalGuess3D && typeof window.AnimalGuess3D.resetFx === 'function') {
        window.AnimalGuess3D.resetFx();
      }
    }
    if (nextState && nextState.phase === 'LOBBY' && ag3dActivated) {
      onLeaveView();
    }
  }

  function onLeaveView() {
    emotePickerOpen = false;
    activeModal = null;
    lastActionSig = '';
    if (els.emotePicker) els.emotePicker.classList.add('hidden');
    if (ag3dActivated && window.AnimalGuess3D && typeof window.AnimalGuess3D.deactivate === 'function') {
      window.AnimalGuess3D.deactivate();
      ag3dActivated = false;
    }
  }

  // Matches client.js call signature: plugin.renderGame(state)
  function renderGame(state) {
    if (!state) return;
    lastState = state;
    if (typeof state.serverNow === 'number') {
      clockOffsetMs = state.serverNow - Date.now();
    }

    // Smart auto-toggle board only when phase or asker transitions
    const transitioned = state.phase !== lastPhase || state.askerId !== lastAskerId;
    if (transitioned) {
      const isAsker = state.askerId === state.myPlayerId;
      if (state.phase === 'GUESS' && isAsker) {
        boardOpen = true;
      } else if ((state.phase === 'ASK' && isAsker) || (state.phase === 'ANSWER' && !isAsker)) {
        boardOpen = false;
      } else if (state.phase === 'ASK' && !isAsker) {
        boardOpen = true;
      }
      lastPhase = state.phase;
      lastAskerId = state.askerId;
    }

    cacheElements();
    bindStaticHandlers();
    renderHeader(state);
    renderPlayers2D(state);
    renderBoard(state);
    renderActionPanel(state, transitioned);
    applyViewMode(state);
    if (state.phase === 'ROUND_END' || state.phase === 'GAME_OVER' || activeModal) {
      renderModal(state);
    }
  }

  function updateTimers(state) {
    if (!els.timerBadge) cacheElements();
    if (!els.timerBadge) return;
    if (!state || !state.timerEndsAt) {
      els.timerBadge.textContent = '⏱ --';
      els.timerBadge.classList.remove('urgent');
      return;
    }
    const now = Date.now() + clockOffsetMs;
    const remSec = Math.max(0, Math.ceil((state.timerEndsAt - now) / 1000));
    els.timerBadge.textContent = `⏱ ${remSec}s`;
    els.timerBadge.classList.toggle('urgent', remSec <= 8 && remSec > 0);
  }

  function getNoteRoles() {
    return [];
  }

  if (typeof window !== 'undefined' && window.GameRegistry) {
    window.GameRegistry.register({
      id: 'animal-guess',
      name: 'Đoán Con Vật',
      icon: '🦄',
      minPlayers: 2,
      maxPlayers: 12,
      viewId: 'view-animal-guess',
      lobbyContainerId: 'lobby-config-animal-guess',
      rulesContentId: 'rules-content-animal-guess',
      rulesTabLabel: '🦄 Đoán Con Vật (2–12)',
      init,
      renderLobby,
      getStartStatus,
      renderGame,
      onStateChange,
      onLeaveView,
      updateTimers,
      getNoteRoles,
    });
  }
})();
