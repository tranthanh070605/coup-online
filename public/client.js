(() => {
  'use strict';

  const SESSION_KEY = 'coup_session';
  const NOTES_PREFIX = 'coup_notes_';
  const { escapeHtml } = window.GameRegistry;

  const socket = io();

  let state = null;
  let serverOffsetMs = 0;
  let timerTotalMs = 7000;
  let lastTimerKey = '';
  let notesOpen = false;
  let lastNotesOpponentKey = '';

  const el = {
    toastContainer: document.getElementById('toast-container'),
    viewHome: document.getElementById('view-home'),
    viewLobby: document.getElementById('view-lobby'),

    inputPlayerName: document.getElementById('input-player-name'),
    inputRoomCode: document.getElementById('input-room-code'),
    btnCreateRoom: document.getElementById('btn-create-room'),
    btnJoinRoom: document.getElementById('btn-join-room'),

    lobbyRoomCode: document.getElementById('lobby-room-code'),
    btnCopyCode: document.getElementById('btn-copy-code'),
    btnLeaveLobby: document.getElementById('btn-leave-lobby'),
    lobbyPlayerCount: document.getElementById('lobby-player-count'),
    lobbyPlayerMax: document.getElementById('lobby-player-max'),
    lobbyMinHint: document.getElementById('lobby-min-hint'),
    lobbyPlayerList: document.getElementById('lobby-player-list'),
    lobbyHostBadge: document.getElementById('lobby-host-badge'),
    cfgGametypeGroup: document.getElementById('cfg-gametype-group'),
    cfgGodmodeGroup: document.getElementById('cfg-godmode-group'),
    cfgGodmodeSummary: document.getElementById('cfg-godmode-summary'),
    btnStartGame: document.getElementById('btn-start-game'),

    modalRules: document.getElementById('modal-rules'),
    btnCloseRules: document.getElementById('btn-close-rules'),
    rulesTabs: document.getElementById('rules-tabs'),

    notesDrawer: document.getElementById('notes-drawer'),
    btnCloseNotes: document.getElementById('btn-close-notes'),
    notesList: document.getElementById('notes-list'),
    btnClearNotes: document.getElementById('btn-clear-notes'),

    btnUniversalReturnLobby: document.getElementById('btn-universal-return-lobby'),
    returnLobbyBanner: document.getElementById('return-lobby-banner'),
  };

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    const isEditableTarget = (target) => {
      if (!target || typeof target.closest !== 'function') return false;
      return Boolean(target.closest('input, textarea, [contenteditable="true"], .allow-select'));
    };
    document.addEventListener('selectstart', (e) => {
      if (!isEditableTarget(e.target)) e.preventDefault();
    });
    document.addEventListener('contextmenu', (e) => {
      if (!isEditableTarget(e.target)) e.preventDefault();
    });
    document.addEventListener('dragstart', (e) => {
      if (!isEditableTarget(e.target)) e.preventDefault();
    });
  }

  function renderReturnLobbyUI(currentState) {
    const btn = el.btnUniversalReturnLobby;
    const banner = el.returnLobbyBanner;
    if (!btn || !banner) return;

    if (!currentState || currentState.phase === 'LOBBY') {
      btn.classList.add('hidden');
      btn.classList.remove('is-voting', 'is-floating');
      banner.classList.add('hidden');
      banner.innerHTML = '';
      if (btn.parentNode !== document.body) {
        document.body.appendChild(btn);
      }
      return;
    }

    const plugin = window.GameRegistry.get(currentState.gameType);
    const activeView = plugin && plugin.viewId ? document.getElementById(plugin.viewId) : null;
    const topbarRight = activeView ? activeView.querySelector('.topbar-right, .bl-topbar-right') : null;
    if (topbarRight) {
      if (btn.parentNode !== topbarRight) {
        topbarRight.appendChild(btn);
      }
      btn.classList.remove('is-floating');
    } else {
      if (btn.parentNode !== document.body) {
        document.body.appendChild(btn);
      }
      btn.classList.add('is-floating');
    }

    const v = currentState.returnLobbyVote;
    btn.classList.remove('hidden');
    if (v && v.active) {
      btn.textContent = `🚪 Về sảnh (${v.yesCount}/${v.totalCount})`;
      btn.classList.add('is-voting');
      banner.classList.remove('hidden');
      banner.innerHTML = `
        <div class="rlb-text">
          🚪 <strong>${escapeHtml(v.proposerName)}</strong> đề nghị thoát về sảnh chờ (${v.yesCount}/${v.totalCount} đồng ý)
          ${v.myVoted ? '<br><span class="hint">⏳ Bạn đã đồng ý — đang chờ các thành viên còn lại...</span>' : ''}
        </div>
        <div class="rlb-actions">
          ${v.myVoted ? '' : '<button type="button" class="btn btn-xs btn-primary" data-rlb-vote="yes">✅ Đồng ý về sảnh</button>'}
          <button type="button" class="btn btn-xs btn-ghost" data-rlb-vote="no">${v.myVoted ? '↩ Hủy đề nghị' : '❌ Từ chối'}</button>
        </div>
      `;
    } else {
      btn.textContent = '🚪 Về sảnh';
      btn.classList.remove('is-voting');
      banner.classList.add('hidden');
      banner.innerHTML = '';
    }
  }

  function showToast(message, isError = false) {
    const div = document.createElement('div');
    div.className = `toast${isError ? ' error' : ''}`;
    div.textContent = message;
    el.toastContainer.appendChild(div);
    setTimeout(() => div.remove(), 3200);
  }

  function loadSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveSession(session) {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }

  function clearSession() {
    localStorage.removeItem(SESSION_KEY);
  }

  function emitAck(event, payload = {}) {
    return new Promise((resolve) => {
      socket.emit(event, payload, (res) => {
        if (res && !res.ok && res.error) {
          showToast(res.error, true);
        }
        resolve(res || { ok: false });
      });
    });
  }

  function emitGameEvent(event, payload = {}) {
    return emitAck('game:event', { event, payload });
  }

  function emitRealtime(event, payload = {}) {
    socket.emit('game:realtime', { event, payload });
  }

  function showView(activeViewId) {
    document.querySelectorAll('main.view').forEach((v) => {
      v.classList.toggle('active', v.id === activeViewId);
    });
    if (activeViewId !== 'view-game') {
      const coupLogDrawer = document.getElementById('coup-log-drawer');
      if (coupLogDrawer) coupLogDrawer.classList.add('hidden');
      const coupPlugin = window.GameRegistry.get('coup');
      if (coupPlugin && typeof coupPlugin.onLeaveView === 'function') {
        coupPlugin.onLeaveView();
      }
    }
    if (activeViewId !== 'view-werewolf') {
      const chatDrawer = document.getElementById('chat-drawer');
      if (chatDrawer) chatDrawer.classList.add('hidden');
      const wwLogDrawer = document.getElementById('ww-log-drawer');
      if (wwLogDrawer) wwLogDrawer.classList.add('hidden');
    }
    if (activeViewId !== 'view-secret-hitler') {
      const shChatDrawer = document.getElementById('sh-chat-drawer');
      if (shChatDrawer) shChatDrawer.classList.add('hidden');
      const shLogDrawer = document.getElementById('sh-log-drawer');
      if (shLogDrawer) shLogDrawer.classList.add('hidden');
    }
    if (activeViewId !== 'view-love-letter') {
      const llChatDrawer = document.getElementById('ll-chat-drawer');
      if (llChatDrawer) llChatDrawer.classList.add('hidden');
      const llLogDrawer = document.getElementById('ll-log-drawer');
      if (llLogDrawer) llLogDrawer.classList.add('hidden');
      const llDeckDrawer = document.getElementById('ll-deck-drawer');
      if (llDeckDrawer) llDeckDrawer.classList.add('hidden');
    }
    if (activeViewId !== 'view-exploding-kittens') {
      const ekChatDrawer = document.getElementById('ek-chat-drawer');
      if (ekChatDrawer) ekChatDrawer.classList.add('hidden');
      const ekLogDrawer = document.getElementById('ek-log-drawer');
      if (ekLogDrawer) ekLogDrawer.classList.add('hidden');
      const ekDeckDrawer = document.getElementById('ek-deck-drawer');
      if (ekDeckDrawer) ekDeckDrawer.classList.add('hidden');
    }
    if (activeViewId !== 'view-undercover') {
      const ucHistoryDrawer = document.getElementById('uc-history-drawer');
      if (ucHistoryDrawer) ucHistoryDrawer.classList.add('hidden');
    }
    if (activeViewId !== 'view-codenames') {
      ['cn-chat-drawer', 'cn-log-drawer', 'cn-vocab-drawer'].forEach((id) => {
        const d = document.getElementById(id);
        if (d) d.classList.add('hidden');
      });
    }
    if (activeViewId !== 'view-bang') {
      ['bang-chat-drawer', 'bang-log-drawer'].forEach((id) => {
        const d = document.getElementById(id);
        if (d) d.classList.add('hidden');
      });
    }
    if (activeViewId !== 'view-blocade') {
      ['bl-chat-drawer', 'bl-log-drawer'].forEach((id) => {
        const d = document.getElementById(id);
        if (d) d.classList.add('hidden');
      });
    }
    if (activeViewId !== 'view-king-of-tokyo') {
      ['kot-chat-drawer', 'kot-log-drawer'].forEach((id) => {
        const d = document.getElementById(id);
        if (d) d.classList.add('hidden');
      });
    }
    if (activeViewId !== 'view-deception') {
      ['dc-chat-drawer', 'dc-log-drawer', 'dc-history-drawer'].forEach((id) => {
        const d = document.getElementById(id);
        if (d) d.classList.add('hidden');
      });
    }
    if (activeViewId !== 'view-pigeon-agents') {
      const paPlugin = window.GameRegistry.get('pigeon-agents');
      if (paPlugin && typeof paPlugin.onLeaveView === 'function') {
        paPlugin.onLeaveView();
      }
    }
    if (activeViewId !== 'view-animal-guess') {
      const agPlugin = window.GameRegistry.get('animal-guess');
      if (agPlugin && typeof agPlugin.onLeaveView === 'function') {
        agPlugin.onLeaveView();
      }
    }
    if (activeViewId === 'view-home') {
      if (window.videoHuongDanChoi) window.videoHuongDanChoi.close();
      if (window.cardCatalog) window.cardCatalog.close();
      renderReturnLobbyUI(null);
    }
    if (window.Lobby3D && typeof window.Lobby3D.setActive === 'function') {
      window.Lobby3D.setActive(activeViewId === 'view-lobby');
    }
  }

  // Initialize every registered game plugin
  const pluginCtx = {
    getState: () => state,
    emitAck,
    emitGameEvent,
    emitRealtime,
    showToast,
  };
  for (const plugin of window.GameRegistry.list()) {
    if (typeof plugin.init === 'function') {
      try {
        plugin.init(pluginCtx);
      } catch (err) {
        console.error(`[GameRegistry] Failed to initialize plugin "${plugin.id}":`, err);
      }
    }
  }

  // Initialize Lobby 3D cozy room
  if (window.Lobby3D && typeof window.Lobby3D.init === 'function') {
    window.Lobby3D.init({ emitAck, showToast });
  }

  // Universal Return-to-Lobby unanimous vote handlers
  if (el.btnUniversalReturnLobby) {
    el.btnUniversalReturnLobby.addEventListener('click', async () => {
      if (!state || state.phase === 'LOBBY') return;
      const res = await emitAck('game:voteReturnLobby', { vote: true });
      if (res && res.ok) {
        if (res.returnedToLobby) {
          showToast('Cả phòng đã đồng ý — quay lại sảnh chờ!');
        } else {
          showToast('Đã gửi đề nghị về sảnh chờ — chờ các thành viên khác đồng ý.');
        }
      }
    });
  }
  if (el.returnLobbyBanner) {
    el.returnLobbyBanner.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-rlb-vote]');
      if (!btn || !state || state.phase === 'LOBBY') return;
      const agree = btn.dataset.rlbVote === 'yes';
      emitAck('game:voteReturnLobby', { vote: agree });
    });
  }

  // ---- Home & Lobby Events ----
  const savedSession = loadSession();
  if (savedSession && savedSession.name) {
    el.inputPlayerName.value = savedSession.name;
  }

  el.btnCreateRoom.addEventListener('click', async () => {
    const name = el.inputPlayerName.value.trim();
    if (!name) {
      showToast('Vui lòng nhập tên của bạn.', true);
      el.inputPlayerName.focus();
      return;
    }
    const res = await emitAck('room:create', { name });
    if (res.ok) {
      saveSession({ roomCode: res.roomCode, playerToken: res.playerToken, name });
    }
  });

  el.btnJoinRoom.addEventListener('click', async () => {
    const name = el.inputPlayerName.value.trim();
    const roomCode = el.inputRoomCode.value.trim().toUpperCase();
    if (!name) {
      showToast('Vui lòng nhập tên của bạn.', true);
      el.inputPlayerName.focus();
      return;
    }
    if (!roomCode) {
      showToast('Vui lòng nhập mã phòng.', true);
      el.inputRoomCode.focus();
      return;
    }
    const res = await emitAck('room:join', { name, roomCode });
    if (res.ok) {
      saveSession({ roomCode: res.roomCode, playerToken: res.playerToken, name });
    }
  });

  el.btnCopyCode.addEventListener('click', async () => {
    if (!state) return;
    try {
      await navigator.clipboard.writeText(state.code);
      showToast(`Đã sao chép mã phòng ${state.code}`);
    } catch {
      showToast(`Mã phòng: ${state.code}`);
    }
  });

  el.btnLeaveLobby.addEventListener('click', async () => {
    const res = await emitAck('room:leave', {});
    if (res.ok) {
      clearSession();
      state = null;
      showView('view-home');
    }
  });

  el.cfgGametypeGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-gametype]');
    if (!btn || !state || state.hostId !== state.myPlayerId) return;
    emitAck('lobby:selectGame', { gameType: btn.dataset.gametype });
  });

  if (el.cfgGodmodeGroup) {
    el.cfgGodmodeGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-godmode]');
      if (!btn || !state || state.hostId !== state.myPlayerId) return;
      emitAck('lobby:setGodMode', { enabled: btn.dataset.godmode === 'true' });
    });
  }

  el.btnStartGame.addEventListener('click', () => {
    emitAck('game:start', {});
  });

  // ---- Rules Modal ----
  function setActiveRulesTab(tabId) {
    if (!el.rulesTabs) return;
    const plugins = window.GameRegistry.list();
    el.rulesTabs.querySelectorAll('button[data-rulestab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.rulestab === tabId);
    });
    plugins.forEach((plugin) => {
      if (!plugin.rulesContentId) return;
      const contentEl = document.getElementById(plugin.rulesContentId);
      if (contentEl) {
        contentEl.classList.toggle('hidden', plugin.id !== tabId);
      }
    });
  }

  function renderRulesTabs() {
    if (!el.rulesTabs) return;
    const plugins = window.GameRegistry.list();
    el.rulesTabs.innerHTML = '';
    plugins.forEach((plugin) => {
      if (!plugin.rulesContentId) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-btn';
      btn.dataset.rulestab = plugin.id;
      btn.textContent = plugin.rulesTabLabel || `${plugin.icon} ${plugin.name}`;
      el.rulesTabs.appendChild(btn);
    });
  }

  renderRulesTabs();
  if (el.rulesTabs) {
    el.rulesTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-rulestab]');
      if (!btn) return;
      setActiveRulesTab(btn.dataset.rulestab);
    });
  }

  document.querySelectorAll('[data-open-rules]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preferred =
        state && state.gameType && window.GameRegistry.get(state.gameType)
          ? state.gameType
          : window.GameRegistry.list()[0]?.id;
      if (preferred) setActiveRulesTab(preferred);
      el.modalRules.classList.remove('hidden');
    });
  });

  el.btnCloseRules.addEventListener('click', () => {
    el.modalRules.classList.add('hidden');
  });
  el.modalRules.addEventListener('click', (e) => {
    if (e.target === el.modalRules) {
      el.modalRules.classList.add('hidden');
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !el.modalRules.classList.contains('hidden')) {
      el.modalRules.classList.add('hidden');
    }
  });

  // ---- Video Huong Dan Choi ----
  if (window.videoHuongDanChoi) {
    window.videoHuongDanChoi.mount({
      modalEl: document.getElementById('modal-video-guide'),
      tabsEl: document.getElementById('video-guide-tabs'),
      noteEl: document.getElementById('video-guide-note'),
      frameWrapEl: document.getElementById('video-guide-frame-wrap'),
      iframeEl: document.getElementById('video-guide-iframe'),
      externalLinkEl: document.getElementById('video-guide-external'),
      closeBtnEl: document.getElementById('btn-close-video-guide'),
      getCurrentGameType: () => (state && state.gameType) || null,
    });
    document.querySelectorAll('[data-open-video-guide]').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.videoHuongDanChoi.open(state && state.gameType);
      });
    });
  }

  // ---- Card Catalog (4 games with card artwork) ----
  if (window.cardCatalog) {
    window.cardCatalog.mount({
      modalEl: document.getElementById('modal-card-catalog'),
      titleEl: document.getElementById('card-catalog-title'),
      subtitleEl: document.getElementById('card-catalog-subtitle'),
      tabsEl: document.getElementById('card-catalog-tabs'),
      filtersEl: document.getElementById('card-catalog-filters'),
      searchWrapEl: document.getElementById('card-catalog-search-wrap'),
      searchInputEl: document.getElementById('card-catalog-search'),
      onlyActiveBtnEl: document.getElementById('card-catalog-only-active'),
      countEl: document.getElementById('card-catalog-count'),
      bodyEl: document.getElementById('card-catalog-body'),
      gridEl: document.getElementById('card-catalog-grid'),
      detailEl: document.getElementById('card-catalog-detail'),
      closeBtnEl: document.getElementById('btn-close-card-catalog'),
      lobbyBtnEl: document.getElementById('btn-open-cards-lobby'),
      lobbyStripEl: document.getElementById('lobby-card-preview-strip'),
      getState: () => state,
    });
    document.querySelectorAll('[data-open-card-catalog]').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.cardCatalog.open(state && state.gameType);
      });
    });
  }

  // ---- Private Notes (Client-only localStorage) ----
  function getNotesStorageKey(roomCode) {
    return `${NOTES_PREFIX}${roomCode}`;
  }

  function loadNotes(roomCode) {
    try {
      const raw = localStorage.getItem(getNotesStorageKey(roomCode));
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function saveNotes(roomCode, notesMap) {
    localStorage.setItem(getNotesStorageKey(roomCode), JSON.stringify(notesMap));
  }

  function renderNotesDrawer(force = false) {
    if (!state || !notesOpen) return;
    const plugin = window.GameRegistry.get(state.gameType);
    const activeRoles = plugin && typeof plugin.getNoteRoles === 'function' ? plugin.getNoteRoles(state) : [];
    const opponents = state.players.filter((p) => !p.isSelf);
    const roleSignature = activeRoles.map((r) => r.id).join(',');
    const key = `${state.code}|${state.gameType}|${roleSignature}|${opponents.map((o) => o.id).join(',')}`;
    if (!force && key === lastNotesOpponentKey) return;
    lastNotesOpponentKey = key;

    const notes = loadNotes(state.code);
    el.notesList.innerHTML = '';

    opponents.forEach((opp) => {
      const oppNote = notes[opp.id] || { roles: [], text: '' };
      const card = document.createElement('div');
      card.className = 'note-opp-card';

      const nameEl = document.createElement('div');
      nameEl.className = 'note-opp-name';
      nameEl.textContent = `${opp.name}${opp.alive ? '' : ' (Đã loại)'}`;
      card.appendChild(nameEl);

      if (activeRoles.length > 0) {
        const chipsEl = document.createElement('div');
        chipsEl.className = 'note-chips';
        activeRoles.forEach((roleItem) => {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = `note-chip${oppNote.roles.includes(roleItem.id) ? ' checked' : ''}`;
          chip.textContent = roleItem.label;
          chip.addEventListener('click', () => {
            const latest = loadNotes(state.code);
            const cur = latest[opp.id] || { roles: [], text: '' };
            if (cur.roles.includes(roleItem.id)) {
              cur.roles = cur.roles.filter((r) => r !== roleItem.id);
              chip.classList.remove('checked');
            } else {
              cur.roles.push(roleItem.id);
              chip.classList.add('checked');
            }
            latest[opp.id] = cur;
            saveNotes(state.code, latest);
          });
          chipsEl.appendChild(chip);
        });
        card.appendChild(chipsEl);
      }

      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'note-input';
      input.placeholder = `Ghi chú về ${opp.name}...`;
      input.value = oppNote.text || '';
      input.addEventListener('input', () => {
        const latest = loadNotes(state.code);
        const cur = latest[opp.id] || { roles: [], text: '' };
        cur.text = input.value;
        latest[opp.id] = cur;
        saveNotes(state.code, latest);
      });
      card.appendChild(input);

      el.notesList.appendChild(card);
    });
  }

  document.querySelectorAll('#btn-toggle-notes, [data-open-notes]').forEach((btn) => {
    btn.addEventListener('click', () => {
      notesOpen = !notesOpen;
      el.notesDrawer.classList.toggle('hidden', !notesOpen);
      if (notesOpen) renderNotesDrawer(true);
    });
  });

  el.btnCloseNotes.addEventListener('click', () => {
    notesOpen = false;
    el.notesDrawer.classList.add('hidden');
  });

  el.btnClearNotes.addEventListener('click', () => {
    if (!state) return;
    if (!window.confirm('Xóa toàn bộ ghi chú cá nhân của phòng này?')) return;
    localStorage.removeItem(getNotesStorageKey(state.code));
    renderNotesDrawer(true);
    showToast('Đã xóa ghi chú cá nhân.');
  });

  // ---- Render Lobby ----
  function renderLobby() {
    showView('view-lobby');
    notesOpen = false;
    el.notesDrawer.classList.add('hidden');

    const isHost = state.hostId === state.myPlayerId;
    const gameType = state.gameType || window.GameRegistry.list()[0]?.id;
    const activePlugin = window.GameRegistry.get(gameType);
    const minNeeded = activePlugin ? activePlugin.minPlayers : 2;
    const maxAllowed = activePlugin ? activePlugin.maxPlayers : state.roomMaxPlayers || 12;

    el.lobbyRoomCode.textContent = state.code;
    el.lobbyPlayerCount.textContent = state.players.length;
    if (el.lobbyPlayerMax) {
      el.lobbyPlayerMax.textContent = state.roomMaxPlayers || 12;
    }
    if (state.players.length < minNeeded) {
      el.lobbyMinHint.textContent = `Cần thêm ${minNeeded - state.players.length} người để chơi ${activePlugin ? activePlugin.name : gameType}`;
    } else if (state.players.length > maxAllowed) {
      el.lobbyMinHint.textContent = `${activePlugin ? activePlugin.name : gameType} chỉ hỗ trợ tối đa ${maxAllowed} người`;
    } else {
      el.lobbyMinHint.textContent = 'Đã đủ người để bắt đầu!';
    }
    el.lobbyHostBadge.textContent = isHost ? 'Bạn là chủ phòng' : 'Chờ chủ phòng bắt đầu';

    const btnLobbyVideo = document.getElementById('btn-open-video-lobby');
    if (btnLobbyVideo && window.videoHuongDanChoi) {
      btnLobbyVideo.classList.toggle('has-video', window.videoHuongDanChoi.has(gameType));
    }

    // Game selector buttons (generated from availableGames / GameRegistry)
    const gamesMeta =
      Array.isArray(state.availableGames) && state.availableGames.length > 0
        ? state.availableGames
        : window.GameRegistry.list().map((p) => ({
            id: p.id,
            name: p.name,
            icon: p.icon,
            minPlayers: p.minPlayers,
            maxPlayers: p.maxPlayers,
          }));

    el.cfgGametypeGroup.innerHTML = '';
    gamesMeta.forEach((g) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `seg-btn${g.id === gameType ? ' active' : ''}`;
      btn.dataset.gametype = g.id;
      btn.disabled = !isHost;
      btn.textContent = `${g.icon} ${g.name} (${g.minPlayers}–${g.maxPlayers} người)`;
      el.cfgGametypeGroup.appendChild(btn);
    });

    // Toggle shared Spectator God Mode switch
    const godEnabled = state.godModeSpectate !== false;
    if (el.cfgGodmodeSummary) {
      el.cfgGodmodeSummary.textContent = godEnabled ? 'Đang bật' : 'Đang tắt';
    }
    if (el.cfgGodmodeGroup) {
      el.cfgGodmodeGroup.querySelectorAll('button').forEach((btn) => {
        btn.classList.toggle('active', (btn.dataset.godmode === 'true') === godEnabled);
        btn.disabled = !isHost;
      });
    }

    // Toggle each plugin's lobby config container
    window.GameRegistry.list().forEach((plugin) => {
      if (!plugin.lobbyContainerId) return;
      const box = document.getElementById(plugin.lobbyContainerId);
      if (box) {
        box.classList.toggle('hidden', plugin.id !== gameType);
      }
    });

    // Render player list
    el.lobbyPlayerList.innerHTML = '';
    state.players.forEach((p, idx) => {
      const li = document.createElement('li');
      li.className = 'player-item';
      const left = document.createElement('div');
      const av = window.Room3DCatalog ? window.Room3DCatalog.getAvatar(p.avatarId) : null;
      left.innerHTML = `
        <strong>${idx + 1}. ${av ? `${av.emoji} ` : ''}${escapeHtml(p.name)}</strong>
        ${p.isHost ? '<span class="badge badge-host">Chủ phòng</span>' : ''}
        ${p.isSelf ? '<span class="badge badge-self">Bạn</span>' : ''}
        ${!p.connected ? '<span class="badge badge-offline">Mất kết nối</span>' : ''}
      `;
      li.appendChild(left);

      const actionsWrap = document.createElement('div');
      actionsWrap.className = 'l3d-player-actions';
      let hasActions = false;

      if (window.Lobby3D && typeof window.Lobby3D.focusPlayer === 'function' && !p.isSelf) {
        const zoomBtn = document.createElement('button');
        zoomBtn.type = 'button';
        zoomBtn.className = 'btn btn-xs btn-ghost';
        zoomBtn.textContent = '🔍 Nhìn';
        zoomBtn.title = `Phóng to nhìn rõ ${p.name}`;
        zoomBtn.addEventListener('click', () => {
          window.Lobby3D.focusPlayer(p.id);
        });
        actionsWrap.appendChild(zoomBtn);
        hasActions = true;
      }

      if (isHost && !p.isSelf) {
        const kickBtn = document.createElement('button');
        kickBtn.type = 'button';
        kickBtn.className = 'btn btn-xs btn-danger-outline';
        kickBtn.textContent = 'Mời ra';
        kickBtn.addEventListener('click', () => {
          emitAck('lobby:kick', { targetPlayerId: p.id });
        });
        actionsWrap.appendChild(kickBtn);
        hasActions = true;
      }
      if (hasActions) {
        li.appendChild(actionsWrap);
      }
      el.lobbyPlayerList.appendChild(li);
    });

    if (activePlugin) {
      if (typeof activePlugin.renderLobby === 'function') {
        activePlugin.renderLobby(state, isHost);
      }
      if (typeof activePlugin.getStartStatus === 'function') {
        const status = activePlugin.getStartStatus(state, isHost);
        el.btnStartGame.disabled = !status.canStart;
        el.btnStartGame.textContent = status.label;
      }
    }

    if (window.cardCatalog) {
      window.cardCatalog.syncLobby(state);
    }

    if (window.Lobby3D && typeof window.Lobby3D.syncState === 'function') {
      window.Lobby3D.syncState(state, { isHost, activePlugin });
    }
  }

  function render() {
    if (!state) return;
    if (state.phase === 'LOBBY') {
      renderReturnLobbyUI(null);
      renderLobby();
      return;
    }
    const plugin = window.GameRegistry.get(state.gameType);
    if (!plugin) return;
    showView(plugin.viewId);
    plugin.renderGame(state);
    renderReturnLobbyUI(state);
    renderNotesDrawer(false);
  }

  // ---- Countdown Loop ----
  setInterval(() => {
    if (!state || !state.timerEndsAt) return;
    const plugin = window.GameRegistry.get(state.gameType);
    if (plugin && typeof plugin.updateTimers === 'function') {
      plugin.updateTimers(state, serverOffsetMs, timerTotalMs);
    }
  }, 100);

  // ---- Socket Lifecycle ----
  socket.on('connect', async () => {
    const sess = loadSession();
    if (sess && sess.roomCode && sess.playerToken) {
      const res = await new Promise((resolve) => {
        socket.emit(
          'room:reconnect',
          { roomCode: sess.roomCode, playerToken: sess.playerToken },
          (r) => resolve(r || { ok: false }),
        );
      });
      if (!res.ok) {
        clearSession();
        state = null;
        showView('view-home');
      }
    }
  });

  socket.on('room:kicked', (payload) => {
    clearSession();
    state = null;
    showView('view-home');
    showToast((payload && payload.message) || 'Bạn đã bị mời khỏi phòng.', true);
  });

  socket.on('game:state', (nextState) => {
    const prevPhase = state ? state.phase : null;
    state = nextState;
    serverOffsetMs = nextState.serverNow - Date.now();

    const plugin = window.GameRegistry.get(nextState.gameType);
    const timerKey = `${nextState.gameType}:${nextState.phase}:${nextState.timerEndsAt}`;
    const timerChanged = timerKey !== lastTimerKey;
    if (timerChanged) {
      lastTimerKey = timerKey;
      const defaultDur = (plugin && plugin.phaseDurationsMs && plugin.phaseDurationsMs[nextState.phase]) || 7000;
      const actualRemaining = nextState.timerEndsAt
        ? Math.max(1000, nextState.timerEndsAt - nextState.serverNow)
        : defaultDur;
      timerTotalMs = Math.max(defaultDur, actualRemaining);
    }

    if (plugin && typeof plugin.onStateChange === 'function') {
      plugin.onStateChange(nextState, prevPhase, timerChanged);
    }

    render();
  });

  socket.on('lobby:emote', (payload) => {
    if (window.Lobby3D && typeof window.Lobby3D.onRemoteEmote === 'function') {
      window.Lobby3D.onRemoteEmote(payload);
    }
  });

  socket.on('game:realtime', (frame) => {
    if (!state || !frame) return;
    const plugin = window.GameRegistry.get(state.gameType);
    if (plugin && typeof plugin.onRealtimeFrame === 'function') {
      plugin.onRealtimeFrame(frame);
    }
  });
})();
