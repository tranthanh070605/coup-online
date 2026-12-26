(() => {
  'use strict';

  const VIEW_MODE_KEY = 'ag_view_mode';
  const QUESTION_MAX_LEN = 80;

  let viewMode = typeof localStorage !== 'undefined' && localStorage.getItem(VIEW_MODE_KEY) === '2d' ? '2d' : '3d';
  let webglFailed = false;
  let ag3dActivated = false;
  let showBoardOverlay = false;
  let showHistoryModal = false;
  let showScoreModal = false;
  let lastState = null;
  let lastCtx = null;
  let clockOffsetMs = 0;

  const els = {};

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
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
    if (is3DActive() && window.AnimalGuess3D) {
      window.AnimalGuess3D.syncState(state, { struckIds: set });
    }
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
    els.toggleViewBtn = document.getElementById('ag-toggle-view');
    els.toggleBoardBtn = document.getElementById('ag-toggle-board');
    els.camBtn = document.getElementById('ag-cam-btn');
    els.historyBtn = document.getElementById('ag-history-btn');
    els.scoreBtn = document.getElementById('ag-score-btn');
    els.players2d = document.getElementById('ag-2d-players');
    els.boardWrap = document.getElementById('ag-board-wrap');
    els.boardGrid = document.getElementById('ag-board-grid');
    els.dock = document.getElementById('ag-dock');
    els.modalLayer = document.getElementById('ag-modal-layer');
  }

  function ensureInitialized() {
    if (!els.root) cacheElements();
    if (!els.root || els.root.dataset.agBound === '1') return;
    els.root.dataset.agBound = '1';

    if (window.AnimalGuess3D && els.canvasWrap) {
      window.AnimalGuess3D.init({
        canvasWrap: els.canvasWrap,
        overlayEl: els.overlay,
        onTileClick: (tileId) => {
          if (lastCtx && lastState && lastState.phase === 'GUESS' && lastState.askerId === lastState.myPlayerId) {
            lastCtx.emitGameEvent('ag:guess', { tileId });
          }
        },
        onFallback: () => {
          webglFailed = true;
          viewMode = '2d';
          ag3dActivated = false;
          if (lastState) applyViewMode(lastState);
        },
      });
    }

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

    if (els.toggleBoardBtn) {
      els.toggleBoardBtn.addEventListener('click', () => {
        showBoardOverlay = !showBoardOverlay;
        if (lastState) applyViewMode(lastState);
      });
    }

    if (els.camBtn) {
      els.camBtn.addEventListener('click', () => {
        if (window.AnimalGuess3D && is3DActive()) window.AnimalGuess3D.cycleCameraMode();
      });
    }

    if (els.historyBtn) {
      els.historyBtn.addEventListener('click', () => {
        showHistoryModal = !showHistoryModal;
        showScoreModal = false;
        if (lastState) renderModal(lastState);
      });
    }

    if (els.scoreBtn) {
      els.scoreBtn.addEventListener('click', () => {
        showScoreModal = !showScoreModal;
        showHistoryModal = false;
        if (lastState) renderModal(lastState);
      });
    }
  }

  function applyViewMode(state) {
    if (!els.root) return;
    const use3d = is3DActive();
    els.root.classList.toggle('mode-3d', use3d);
    if (els.stage3d) els.stage3d.classList.toggle('hidden', !use3d);
    if (els.players2d) els.players2d.classList.toggle('hidden', use3d);
    if (els.camBtn) els.camBtn.classList.toggle('hidden', !use3d);
    if (els.toggleBoardBtn) els.toggleBoardBtn.classList.toggle('hidden', !use3d);
    if (els.toggleViewBtn) {
      els.toggleViewBtn.textContent = use3d ? '📋 2D' : '🎲 3D';
      els.toggleViewBtn.disabled = webglFailed;
    }

    if (els.boardWrap) {
      els.boardWrap.classList.toggle('ag-board-collapsible', use3d);
      const shouldShowBoard = !use3d || showBoardOverlay || (state && state.phase === 'GUESS' && state.askerId === state.myPlayerId);
      els.boardWrap.classList.toggle('hidden', !shouldShowBoard);
    }

    if (use3d && window.AnimalGuess3D && !ag3dActivated) {
      ag3dActivated = true;
      const struckIds = loadStruckIds(state);
      Promise.resolve(window.AnimalGuess3D.activate({ defaultCameraMode: 'overview' }))
        .then((ok) => {
          if (!ok) {
            webglFailed = true;
            ag3dActivated = false;
            viewMode = '2d';
            applyViewMode(lastState || state);
            return;
          }
          if (lastState) {
            window.AnimalGuess3D.syncState(lastState, { struckIds: loadStruckIds(lastState) });
            window.AnimalGuess3D.enqueueFx(lastState.fxEvents || [], { replayAll: false });
          }
        })
        .catch(() => {
          webglFailed = true;
          ag3dActivated = false;
          viewMode = '2d';
          applyViewMode(lastState || state);
        });
      window.AnimalGuess3D.syncState(state, { struckIds });
    } else if (use3d && window.AnimalGuess3D && ag3dActivated) {
      window.AnimalGuess3D.syncState(state, { struckIds: loadStruckIds(state) });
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
        const ans = p.answer && ansMap[p.answer] ? `<span class="ag-answer-tag ${ansMap[p.answer][1]}">${ansMap[p.answer][0]}</span>` : '';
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
          <div class="${cls.join(' ')}" data-tile-id="${escapeHtml(a.id)}" title="${escapeHtml(a.name)} (chuột phải/giữ để gạch)">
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
        if (canGuess && lastCtx) {
          lastCtx.emitGameEvent('ag:guess', { tileId });
        } else {
          toggleStruck(state, tileId);
        }
      });
    });

    if (els.toggleBoardBtn) {
      els.toggleBoardBtn.textContent = `⊞ Bảng từ ${board.length}`;
    }
  }

  function renderDock(state, ctx) {
    if (!els.dock) return;
    const isAsker = state.askerId === state.myPlayerId;
    const asker = (state.players || []).find((p) => p.id === state.askerId);
    const askerName = asker ? asker.name : 'Người chơi';

    if (state.phase === 'ASK') {
      if (isAsker) {
        const chips = (state.quickQuestions || [])
          .map((q) => `<button type="button" class="ag-chip" data-q="${escapeHtml(q)}">${escapeHtml(q)}</button>`)
          .join('');
        els.dock.innerHTML = `
          <div class="ag-dock-row">
            <input id="ag-ask-input" class="ag-ask-input" maxlength="${QUESTION_MAX_LEN}" placeholder="Nhập câu hỏi Có/Không (tối đa ${QUESTION_MAX_LEN} ký tự)..." />
            <button id="ag-ask-send" class="ag-btn ag-btn-primary" type="button">Hỏi</button>
          </div>
          <div class="ag-chips">${chips}</div>
        `;
        const input = els.dock.querySelector('#ag-ask-input');
        const sendBtn = els.dock.querySelector('#ag-ask-send');
        const doSend = () => {
          const text = input ? input.value.trim() : '';
          if (!text) return;
          ctx.emitGameEvent('ag:ask', { text });
          if (input) input.value = '';
        };
        if (sendBtn) sendBtn.addEventListener('click', doSend);
        if (input) {
          input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') doSend();
          });
        }
        els.dock.querySelectorAll('.ag-chip').forEach((btn) => {
          btn.addEventListener('click', () => {
            const q = btn.getAttribute('data-q');
            if (q) ctx.emitGameEvent('ag:ask', { text: q });
          });
        });
      } else {
        els.dock.innerHTML = `<div class="ag-hint">⏳ Đang chờ <strong>${escapeHtml(askerName)}</strong> đặt câu hỏi...</div>`;
      }
      return;
    }

    if (state.phase === 'ANSWER') {
      const qText = state.currentQuestion ? state.currentQuestion.text : '';
      const askerAnimal = asker && asker.animal ? ` (${asker.animal.emoji} ${asker.animal.name})` : '';
      if (isAsker) {
        const c = state.answerCounts || { yes: 0, no: 0, unsure: 0 };
        els.dock.innerHTML = `<div class="ag-hint">Câu hỏi của bạn: <strong>"${escapeHtml(qText)}"</strong> · ${c.yes} Có · ${c.no} Không · ${c.unsure} Không chắc</div>`;
      } else {
        const me = (state.players || []).find((p) => p.id === state.myPlayerId);
        const myAns = me ? me.answer : null;
        els.dock.innerHTML = `
          <div class="ag-hint"><strong>${escapeHtml(askerName)}${escapeHtml(askerAnimal)}</strong> hỏi: <strong>"${escapeHtml(qText)}"</strong></div>
          <div class="ag-dock-row">
            <button type="button" class="ag-btn ag-btn-yes" data-ans="yes">${myAns === 'yes' ? '✓ ' : ''}Có</button>
            <button type="button" class="ag-btn ag-btn-no" data-ans="no">${myAns === 'no' ? '✓ ' : ''}Không</button>
            <button type="button" class="ag-btn ag-btn-unsure" data-ans="unsure">${myAns === 'unsure' ? '✓ ' : ''}Không chắc</button>
          </div>
        `;
        els.dock.querySelectorAll('[data-ans]').forEach((btn) => {
          btn.addEventListener('click', () => {
            ctx.emitGameEvent('ag:answer', { value: btn.getAttribute('data-ans') });
          });
        });
      }
      return;
    }

    if (state.phase === 'GUESS') {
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

      if (isAsker) {
        els.dock.innerHTML = `
          <div class="ag-hint">🎯 Bấm 1 ô con vật trên bảng để đoán, hoặc bỏ qua!</div>
          <div class="ag-dock-row">${ansChips}</div>
          <div class="ag-dock-row">
            <button id="ag-skip-btn" type="button" class="ag-btn ag-btn-ghost">Bỏ qua lượt đoán</button>
          </div>
        `;
        const skipBtn = els.dock.querySelector('#ag-skip-btn');
        if (skipBtn) skipBtn.addEventListener('click', () => ctx.emitGameEvent('ag:skip', {}));
      } else {
        els.dock.innerHTML = `
          <div class="ag-hint">⏳ Đang chờ <strong>${escapeHtml(askerName)}</strong> đoán con vật...</div>
          <div class="ag-dock-row">${ansChips}</div>
        `;
      }
      return;
    }

    if (state.phase === 'ROUND_END') {
      els.dock.innerHTML = `<div class="ag-hint">🏁 Kết thúc vòng ${state.round}/${state.totalRounds}! Đang chuẩn bị vòng tiếp theo...</div>`;
      return;
    }

    if (state.phase === 'GAME_OVER') {
      const sorted = (state.players || []).slice().sort((a, b) => (b.totalStars || 0) - (a.totalStars || 0));
      const winner = sorted[0];
      els.dock.innerHTML = `
        <div class="ag-hint">🏆 Chiến thắng: <strong>${winner ? escapeHtml(winner.name) : ''}</strong> (${winner ? winner.totalStars : 0}★)!</div>
        <div class="ag-dock-row">
          <button id="ag-show-final" type="button" class="ag-btn ag-btn-primary">Xem bảng điểm</button>
        </div>
      `;
      const btn = els.dock.querySelector('#ag-show-final');
      if (btn) {
        btn.addEventListener('click', () => {
          showScoreModal = true;
          renderModal(state);
        });
      }
    }
  }

  function renderModal(state) {
    if (!els.modalLayer) return;
    if (!showHistoryModal && !showScoreModal && state.phase !== 'ROUND_END' && state.phase !== 'GAME_OVER') {
      els.modalLayer.innerHTML = '';
      els.modalLayer.classList.add('hidden');
      return;
    }

    if (showHistoryModal) {
      const list = Array.isArray(state.myHistory) ? state.myHistory : [];
      const items = list.length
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
      els.modalLayer.innerHTML = `
        <div class="ag-panel-modal" id="ag-modal-bg">
          <div class="ag-panel-card">
            <h3>📝 Lịch sử câu hỏi của bạn</h3>
            ${items}
            <div class="ag-dock-row" style="margin-top:10px;">
              <button type="button" class="ag-btn ag-btn-primary" id="ag-modal-close">Đóng</button>
            </div>
          </div>
        </div>
      `;
      els.modalLayer.classList.remove('hidden');
    } else if (showScoreModal || state.phase === 'ROUND_END' || state.phase === 'GAME_OVER') {
      const sorted = (state.players || []).slice().sort((a, b) => (b.totalStars || 0) - (a.totalStars || 0));
      const rows = sorted
        .map((p, i) => {
          const animalInfo = p.animal ? ` (${escapeHtml(p.animal.emoji)} ${escapeHtml(p.animal.name)})` : '';
          return `<div class="ag-score-row ${i === 0 ? 'top' : ''}">
            <span>#${i + 1} ${escapeHtml(p.name)}${animalInfo}</span>
            <strong>${p.totalStars || 0}★ ${p.earnedStars ? `(+${p.earnedStars})` : ''}</strong>
          </div>`;
        })
        .join('');
      const title = state.phase === 'GAME_OVER' ? '🏆 Tổng kết cuối ván' : state.phase === 'ROUND_END' ? `🏁 Kết thúc vòng ${state.round}/${state.totalRounds}` : '⭐ Bảng điểm';
      els.modalLayer.innerHTML = `
        <div class="ag-panel-modal" id="ag-modal-bg">
          <div class="ag-panel-card">
            <h3>${title}</h3>
            ${rows}
            <div class="ag-dock-row" style="margin-top:10px;">
              <button type="button" class="ag-btn ag-btn-primary" id="ag-modal-close">Đóng</button>
            </div>
          </div>
        </div>
      `;
      els.modalLayer.classList.remove('hidden');
    }

    const closeBtn = els.modalLayer.querySelector('#ag-modal-close');
    const bg = els.modalLayer.querySelector('#ag-modal-bg');
    const close = () => {
      showHistoryModal = false;
      showScoreModal = false;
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
      els.roundPill.textContent = `Vòng ${state.round || 1}/${state.totalRounds || 3} · ${label}`;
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

  function renderLobby(container, state, ctx) {
    if (!container) return;
    const cfg = (state && state.config) || { topic: 'animals', rounds: 3, boardSize: 24, askSeconds: 60 };
    const topic = cfg.topic === 'fruits' ? 'fruits' : 'animals';
    const isHost = Boolean(state && state.hostId === state.myPlayerId);
    const disabled = isHost ? '' : 'disabled';
    const hintText = topic === 'fruits'
      ? 'Tối đa 2 lượt hỏi/người mỗi vòng · 76 loại trái cây & rau củ (40 ảnh 3D Fluent + 36 trái cây nhiệt đới).'
      : 'Tối đa 2 lượt hỏi/người mỗi vòng · 215 con vật (gồm 50 sinh vật thần thoại).';

    container.innerHTML = `
      <div class="ag-lobby-config">
        <label class="ag-cfg-field">
          <span>Chủ đề</span>
          <select id="ag-cfg-topic" ${disabled}>
            <option value="animals" ${topic === 'animals' ? 'selected' : ''}>🐾 Động vật &amp; Thần thoại (215)</option>
            <option value="fruits" ${topic === 'fruits' ? 'selected' : ''}>🍉 Trái cây &amp; Rau củ (76)</option>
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

    if (isHost && ctx && typeof ctx.emit === 'function') {
      const bind = (id, key, isStr = false) => {
        const el = container.querySelector(id);
        if (el) {
          el.addEventListener('change', () => {
            const payload = {};
            payload[key] = isStr ? String(el.value) : Number(el.value);
            ctx.emit('lobby:updateConfig', payload);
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
    const count = (state && Array.isArray(state.players)) ? state.players.length : 0;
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

  function renderGame(state, ctx) {
    lastState = state;
    lastCtx = ctx;
    if (state && typeof state.serverNow === 'number') {
      clockOffsetMs = state.serverNow - Date.now();
    }
    ensureInitialized();
    renderHeader(state);
    renderPlayers2D(state);
    renderBoard(state);
    renderDock(state, ctx);
    applyViewMode(state);
    if (state.phase === 'ROUND_END' || state.phase === 'GAME_OVER' || showHistoryModal || showScoreModal) {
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
      renderLobby,
      getStartStatus,
      renderGame,
      updateTimers,
      getNoteRoles,
    });
  }
})();
