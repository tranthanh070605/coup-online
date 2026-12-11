(() => {
  'use strict';

  const { escapeHtml } = window.GameRegistry;

  const SH_ROLES = {
    LIBERAL: {
      id: 'LIBERAL',
      name: 'Phe Tự do',
      icon: '🕊️',
      party: 'LIBERAL',
      color: '#38bdf8',
      shortDesc: 'Ban hành 5 Chính sách Tự do hoặc hành hình Hitler để thắng.',
    },
    FASCIST: {
      id: 'FASCIST',
      name: 'Phe Phát xít',
      icon: '🦅',
      party: 'FASCIST',
      color: '#ef4444',
      shortDesc: 'Ban hành 6 Chính sách Phát xít hoặc đưa Hitler làm Thủ tướng (khi ≥ 3 CS Phát xít).',
    },
    HITLER: {
      id: 'HITLER',
      name: 'Secret Hitler',
      icon: '🕶️',
      party: 'FASCIST',
      color: '#f97316',
      shortDesc: 'Lãnh tụ bí mật. Thẻ Phe là Phát xít; cố lên làm Thủ tướng khi ≥ 3 CS Phát xít.',
    },
  };

  const SH_PHASE_DURATIONS_MS = {
    SH_ROLE_REVEAL: 12000,
    SH_FIRST_PRESIDENT_PICK: 15000,
    SH_FIRST_PRESIDENT_RESULT: 4500,
    SH_NOMINATE: 60000,
    SH_VOTE: 60000,
    SH_VOTE_RESULT: 4500,
    SH_LEG_PRESIDENT: 45000,
    SH_LEG_CHANCELLOR: 45000,
    SH_LEG_VETO_CONFIRM: 30000,
    SH_EXEC_PEEK: 15000,
    SH_EXEC_INVESTIGATE: 45000,
    SH_EXEC_INVESTIGATE_RESULT: 15000,
    SH_EXEC_SPECIAL_ELECTION: 45000,
    SH_EXEC_KILL: 45000,
  };

  let ctx = null;
  let roleCardHidden = false;
  let chatOpen = false;
  let activeChatChannel = 'table';
  let seenChatCounts = { table: 0, dead: 0 };
  let lastRoomCode = '';

  function getPlayerById(state, id) {
    return state && state.players ? state.players.find((p) => p.id === id) || null : null;
  }

  function partyLabel(party) {
    return party === 'FASCIST' ? '🦅 Phe Phát xít' : '🕊️ Phe Tự do';
  }

  function init(hostCtx) {
    ctx = hostCtx;

    document.getElementById('sh-timer-group').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-shtimer]');
      const st = ctx.getState();
      if (!btn || !st || st.hostId !== st.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { electionTimerSec: Number(btn.dataset.shtimer) });
    });

    document.getElementById('btn-sh-toggle-secret').addEventListener('click', () => {
      roleCardHidden = !roleCardHidden;
      const st = ctx.getState();
      if (st && st.gameType === 'secret-hitler') {
        renderSelfPanel(st);
      }
    });

    document.getElementById('btn-sh-toggle-chat').addEventListener('click', () => {
      chatOpen = !chatOpen;
      document.getElementById('sh-chat-drawer').classList.toggle('hidden', !chatOpen);
      const st = ctx.getState();
      if (chatOpen && st) renderChatDrawer(st);
    });

    document.getElementById('btn-sh-close-chat').addEventListener('click', () => {
      chatOpen = false;
      document.getElementById('sh-chat-drawer').classList.add('hidden');
    });

    document.getElementById('sh-chat-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-channel]');
      if (!btn) return;
      activeChatChannel = btn.dataset.channel;
      const st = ctx.getState();
      if (st) renderChatDrawer(st);
    });

    document.getElementById('sh-chat-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const inputEl = document.getElementById('sh-chat-input');
      const text = inputEl.value.trim();
      if (!text) return;
      const res = await ctx.emitAck('sh:chat', { channel: activeChatChannel, text });
      if (res && res.ok) {
        inputEl.value = '';
      }
    });
  }

  function renderLobby(state, isHost) {
    const cfg = state.shConfig || (state.lobbyConfigs && state.lobbyConfigs['secret-hitler']);
    if (!cfg) return;

    const boardBadge = document.getElementById('sh-lobby-board-badge');
    const summaryEl = document.getElementById('sh-lobby-summary');
    const validEl = document.getElementById('sh-lobby-validation-msg');
    const previewEl = document.getElementById('sh-lobby-board-preview');
    const timerGroup = document.getElementById('sh-timer-group');

    boardBadge.textContent = `Bảng ${cfg.boardKey} người`;
    const d = cfg.distribution;
    const knowledgeText = cfg.hitlerKnowsFascists
      ? 'Hitler và Phát xít biết mặt nhau.'
      : 'Chỉ Phát xít biết Hitler (Hitler không biết đồng đội).';
    summaryEl.textContent = `Cơ cấu ${state.players.length} người: ${d.liberal} Tự do • ${d.fascist} Phát xít + 1 Hitler. ${knowledgeText}`;

    if (cfg.validation && !cfg.validation.ok) {
      validEl.textContent = cfg.validation.error;
      validEl.classList.remove('hidden');
    } else {
      validEl.textContent = '';
      validEl.classList.add('hidden');
    }

    previewEl.innerHTML = (cfg.fascistTrack || [])
      .map(
        (s) => `
        <div class="sh-preview-slot${s.hitlerZone ? ' hitler-zone' : ''}">
          <span class="sh-preview-num">Ô ${s.slot}</span>
          <span class="sh-preview-icon">${s.icon || '—'}</span>
          <span class="sh-preview-lbl">${escapeHtml(s.label)}</span>
        </div>
      `,
      )
      .join('');

    timerGroup.querySelectorAll('button[data-shtimer]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.shtimer) === Number(cfg.electionTimerSec));
      btn.disabled = !isHost;
    });
  }

  function getStartStatus(state, isHost) {
    const cfg = state.shConfig || (state.lobbyConfigs && state.lobbyConfigs['secret-hitler']);
    const valid = cfg && cfg.validation && cfg.validation.ok;
    if (!isHost) {
      return { canStart: false, label: 'Chờ chủ phòng bắt đầu Secret Hitler...' };
    }
    if (!valid) {
      return {
        canStart: false,
        label: (cfg && cfg.validation && cfg.validation.error) || 'Cần 5–10 người để chơi Secret Hitler',
      };
    }
    return { canStart: true, label: `Bắt đầu Secret Hitler (${state.players.length} người)` };
  }

  function renderBoards(state) {
    const libEl = document.getElementById('sh-board-liberal');
    const fasEl = document.getElementById('sh-board-fascist');

    // Liberal Board (5 slots + Election Tracker 0..3)
    const libSlots = [];
    for (let i = 1; i <= 5; i += 1) {
      const filled = i <= state.liberalPolicies;
      const isWin = i === 5;
      libSlots.push(`
        <div class="sh-slot sh-slot-liberal${filled ? ' filled' : ''}${isWin ? ' win-slot' : ''}">
          ${
            filled
              ? '<div class="sh-enacted-card liberal"><span>🕊️</span><small>TỰ DO</small></div>'
              : `<div class="sh-slot-empty"><span>${isWin ? '🏆' : '🕊️'}</span><small>${isWin ? 'Tự do thắng' : `Ô ${i}`}</small></div>`
          }
        </div>
      `);
    }

    const trackerDots = [0, 1, 2, 3].map((step) => {
      const active = state.electionTracker === step;
      const passed = state.electionTracker > step;
      const label = step === 3 ? '🔥 Hỗn loạn' : String(step);
      return `<div class="sh-tracker-step${active ? ' active' : ''}${passed ? ' passed' : ''}${step === 3 ? ' chaos' : ''}"><span>${label}</span></div>`;
    });

    libEl.innerHTML = `
      <div class="sh-board-head">
        <div class="sh-board-title">🕊️ BẢNG TỰ DO</div>
        <div class="sh-board-score">${state.liberalPolicies} / 5</div>
      </div>
      <div class="sh-slots-grid sh-slots-5">${libSlots.join('')}</div>
      <div class="sh-tracker-wrap">
        <div class="sh-tracker-label">
          <span>🗳️ Theo dõi bầu cử</span>
          <span class="hint">${state.electionTracker}/3 (3 lần thất bại → lật lá trên cùng)</span>
        </div>
        <div class="sh-tracker-track">${trackerDots.join('')}</div>
      </div>
    `;

    // Fascist Board (6 slots adapted to player count)
    const fasSlots = (state.fascistTrack || []).map((slotDef) => {
      const filled = slotDef.slot <= state.fascistPolicies;
      return `
        <div class="sh-slot sh-slot-fascist${filled ? ' filled' : ''}${slotDef.hitlerZone ? ' hitler-zone' : ''}${slotDef.slot === 6 ? ' win-slot' : ''}">
          ${
            filled
              ? '<div class="sh-enacted-card fascist"><span>🦅</span><small>PHÁT XÍT</small></div>'
              : `<div class="sh-slot-empty">
                  <span class="sh-power-icon">${slotDef.icon || '—'}</span>
                  <small>${escapeHtml(slotDef.label)}</small>
                  ${slotDef.vetoUnlock ? '<span class="sh-veto-tag">Mở Veto</span>' : ''}
                </div>`
          }
        </div>
      `;
    });

    const badges = [];
    if (state.hitlerDangerZone) {
      badges.push('<span class="sh-board-alert danger">⚠️ Hitler làm Thủ tướng = PHÁT XÍT THẮNG</span>');
    } else {
      badges.push('<span class="sh-board-alert">Mốc ≥ 3 CS: Hitler làm Thủ tướng sẽ thắng</span>');
    }
    if (state.vetoUnlocked) {
      badges.push('<span class="sh-board-alert veto">⛔ Quyền Phủ quyết ĐÃ MỞ</span>');
    }

    fasEl.innerHTML = `
      <div class="sh-board-head">
        <div class="sh-board-title">🦅 BẢNG PHÁT XÍT (${escapeHtml(state.boardKey)} người)</div>
        <div class="sh-board-score">${state.fascistPolicies} / 6</div>
      </div>
      <div class="sh-slots-grid sh-slots-6">${fasSlots.join('')}</div>
      <div class="sh-fascist-foot">${badges.join('')}</div>
    `;
  }

  function createPolicyCardButton(policy, idx, actionLabel, onClick) {
    const isLib = policy === 'LIBERAL';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `sh-policy-btn ${isLib ? 'liberal' : 'fascist'}`;
    btn.innerHTML = `
      <span class="sh-policy-icon">${isLib ? '🕊️' : '🦅'}</span>
      <strong class="sh-policy-name">${isLib ? 'Chính sách Tự do' : 'Chính sách Phát xít'}</strong>
      <span class="sh-policy-cta">${escapeHtml(actionLabel)}</span>
    `;
    btn.addEventListener('click', () => onClick(idx));
    return btn;
  }

  function renderBanner(state) {
    const banner = document.getElementById('sh-action-banner');
    const titleEl = document.getElementById('sh-banner-title');
    const descEl = document.getElementById('sh-banner-desc');
    const controlsEl = document.getElementById('sh-banner-controls');
    const timerTrack = document.getElementById('sh-timer-track');
    const timerText = document.getElementById('sh-timer-text');

    const phase = state.phase;
    const isHost = state.hostId === state.myPlayerId;
    const me = getPlayerById(state, state.myPlayerId);
    const pres = getPlayerById(state, state.presidentId);
    const chan = getPlayerById(state, state.chancellorId);
    const isPres = state.presidentId === state.myPlayerId;
    const isChan = state.chancellorId === state.myPlayerId;

    const isFpPhase =
      phase === 'SH_FIRST_PRESIDENT_PICK' || phase === 'SH_FIRST_PRESIDENT_RESULT';
    banner.className = `sh-action-banner${phase === 'GAME_OVER' ? ' game-over' : phase.startsWith('SH_EXEC_') ? ' exec' : ''}${isFpPhase ? ' fp-banner' : ''}`;
    const showTimer = Boolean(state.timerEndsAt);
    timerTrack.classList.toggle('hidden', !showTimer);
    timerText.classList.toggle('hidden', !showTimer);
    controlsEl.innerHTML = '';

    if (isFpPhase && state.firstPlayerChallenge && window.FirstPlayerUI) {
      window.FirstPlayerUI.renderChallengeControls({
        titleEl,
        descEl,
        controlsEl,
        challenge: state.firstPlayerChallenge,
        players: state.players,
        myPlayerId: state.myPlayerId,
        isHost,
        roleLabel: 'Tổng thống đầu tiên',
        onPick: (number) => ctx.emitAck('sh:firstPresidentPick', { number }),
        onSkipResult: () => ctx.emitAck('sh:skipFirstPresidentResult', {}),
      });
      return;
    }

    if (phase === 'SH_ROLE_REVEAL') {
      const myRole = SH_ROLES[(state.myState && state.myState.role) || 'LIBERAL'];
      titleEl.textContent = '🎭 Nhận vai trò bí mật';
      descEl.textContent = `Bạn là ${myRole.icon} ${myRole.name} — ${myRole.shortDesc}`;
      const alreadyReady = (state.revealReadyIds || []).includes(state.myPlayerId);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary btn-sm';
      btn.textContent = isHost
        ? 'Đấu trí chọn Tổng thống ngay'
        : alreadyReady
          ? `Đã sẵn sàng (${state.revealReadyIds.length}/${state.players.length})`
          : 'Đã xem xong vai';
      btn.disabled = !isHost && alreadyReady;
      btn.addEventListener('click', () => ctx.emitAck('sh:skipReveal', {}));
      controlsEl.appendChild(btn);
      return;
    }

    if (phase === 'SH_NOMINATE') {
      titleEl.textContent = `👑 Vòng ${state.round}${state.isSpecialElection ? ' (Bầu cử đặc biệt)' : ''} — Đề cử Thủ tướng`;
      if (isPres) {
        descEl.textContent = 'Bạn là Tổng thống! Hãy chọn 1 người đủ điều kiện làm Ứng cử viên Thủ tướng:';
        const eligibleSet = new Set(state.eligibleChancellorIds || []);
        const grid = document.createElement('div');
        grid.className = 'ww-action-targets';
        state.players.forEach((p) => {
          if (!p.alive || p.isSelf) return;
          const ok = eligibleSet.has(p.id);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `btn btn-sm ${ok ? 'btn-primary' : 'btn-ghost'}`;
          btn.disabled = !ok;
          btn.textContent = ok ? `📜 Đề cử ${p.name}` : `🚫 ${p.name} (Hết nhiệm kỳ)`;
          btn.addEventListener('click', () => ctx.emitAck('sh:nominate', { targetId: p.id }));
          grid.appendChild(btn);
        });
        controlsEl.appendChild(grid);
      } else {
        descEl.textContent = `Đang chờ Tổng thống ${pres ? pres.name : ''} đề cử Ứng cử viên Thủ tướng...`;
      }
      return;
    }

    if (phase === 'SH_VOTE') {
      titleEl.textContent = `🗳️ Bầu cử Chính phủ: ${pres ? pres.name : ''} (TT) & ${chan ? chan.name : ''} (Thủ tướng)`;
      if (me && me.alive) {
        const myVote = me.vote;
        const dangerNote = state.hitlerDangerZone
          ? ' ⚠️ CẢNH BÁO: Đã có ≥ 3 Chính sách Phát xít — nếu Thủ tướng là Hitler, Phe Phát xít thắng ngay!'
          : '';
        descEl.textContent = `Bỏ phiếu kín (cần > 50% JA để thông qua). Đã bỏ phiếu: ${state.votedCount}/${state.aliveCount}.${dangerNote}`;

        const row = document.createElement('div');
        row.className = 'sh-ballot-row';

        const jaBtn = document.createElement('button');
        jaBtn.type = 'button';
        jaBtn.className = `sh-ballot-btn ja${myVote === 'JA' ? ' selected' : ''}`;
        jaBtn.innerHTML = '<strong>👍 JA!</strong><span>Đồng ý</span>';
        jaBtn.addEventListener('click', () => ctx.emitAck('sh:vote', { choice: 'JA' }));

        const neinBtn = document.createElement('button');
        neinBtn.type = 'button';
        neinBtn.className = `sh-ballot-btn nein${myVote === 'NEIN' ? ' selected' : ''}`;
        neinBtn.innerHTML = '<strong>👎 NEIN!</strong><span>Phản đối</span>';
        neinBtn.addEventListener('click', () => ctx.emitAck('sh:vote', { choice: 'NEIN' }));

        row.appendChild(jaBtn);
        row.appendChild(neinBtn);
        controlsEl.appendChild(row);
      } else {
        descEl.textContent = `Bạn đã bị hành hình — đang chờ người sống bỏ phiếu (${state.votedCount}/${state.aliveCount}).`;
      }
      return;
    }

    if (phase === 'SH_VOTE_RESULT') {
      const vr = state.lastVoteResult || { jaCount: 0, neinCount: 0, passed: false };
      titleEl.textContent = vr.passed
        ? `✅ Chính phủ ĐẮC CỬ! (${vr.jaCount} JA — ${vr.neinCount} NEIN)`
        : `❌ Bầu cử THẤT BẠI! (${vr.jaCount} JA — ${vr.neinCount} NEIN)`;
      descEl.textContent = vr.passed
        ? `${pres ? pres.name : ''} & ${chan ? chan.name : ''} chuẩn bị vào phiên Lập pháp.`
        : 'Đề cử bị bác bỏ (hòa phiếu cũng tính thất bại). Tổng thống sẽ chuyển sang người tiếp theo.';
      if (isHost) {
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'btn btn-xs btn-ghost';
        skipBtn.textContent = 'Tiếp tục ngay';
        skipBtn.addEventListener('click', () => ctx.emitAck('sh:skipVoteResult', {}));
        controlsEl.appendChild(skipBtn);
      }
      return;
    }

    if (phase === 'SH_LEG_PRESIDENT') {
      titleEl.textContent = '📜 Lập pháp — Lượt Tổng thống (Cấm trao đổi!)';
      const cards = state.legislativeView && state.legislativeView.presidentCards;
      if (isPres && Array.isArray(cards)) {
        descEl.textContent = 'Bạn rút được 3 lá Chính sách. Hãy chọn 1 lá để LOẠI BỎ (2 lá còn lại sẽ đưa cho Thủ tướng):';
        const row = document.createElement('div');
        row.className = 'sh-policy-row';
        cards.forEach((policy, idx) => {
          row.appendChild(
            createPolicyCardButton(policy, idx, 'Bỏ lá này', (i) =>
              ctx.emitAck('sh:presidentDiscard', { cardIndex: i }),
            ),
          );
        });
        controlsEl.appendChild(row);
      } else {
        descEl.textContent = `Tổng thống ${pres ? pres.name : ''} đang bí mật kiểm tra 3 lá Chính sách và bỏ đi 1 lá...`;
      }
      return;
    }

    if (phase === 'SH_LEG_CHANCELLOR') {
      titleEl.textContent = '📜 Lập pháp — Lượt Thủ tướng (Cấm trao đổi!)';
      const lv = state.legislativeView || {};
      if (isChan && Array.isArray(lv.chancellorCards)) {
        descEl.textContent = lv.vetoRejected
          ? 'Tổng thống đã TỪ CHỐI Phủ quyết! Bạn BẮT BUỘC phải chọn 1 lá để BAN HÀNH:'
          : 'Tổng thống đã chuyển cho bạn 2 lá. Hãy chọn 1 lá để BAN HÀNH (lá kia sẽ bị bỏ):';
        const row = document.createElement('div');
        row.className = 'sh-policy-row';
        lv.chancellorCards.forEach((policy, idx) => {
          row.appendChild(
            createPolicyCardButton(policy, idx, 'Ban hành lá này', (i) =>
              ctx.emitAck('sh:chancellorEnact', { cardIndex: i }),
            ),
          );
        });
        controlsEl.appendChild(row);

        if (lv.canVeto) {
          const vetoBtn = document.createElement('button');
          vetoBtn.type = 'button';
          vetoBtn.className = 'btn btn-sm btn-warning';
          vetoBtn.textContent = '⛔ Đề xuất Phủ quyết (Veto) chương trình nghị sự';
          vetoBtn.addEventListener('click', () => ctx.emitAck('sh:chancellorVeto', {}));
          controlsEl.appendChild(vetoBtn);
        }
      } else {
        descEl.textContent = `Thủ tướng ${chan ? chan.name : ''} đang bí mật chọn 1 trong 2 lá Chính sách để ban hành...`;
      }
      return;
    }

    if (phase === 'SH_LEG_VETO_CONFIRM') {
      titleEl.textContent = '⛔ Đề xuất Phủ quyết (Veto)';
      if (isPres) {
        descEl.textContent = `Thủ tướng ${chan ? chan.name : ''} đề xuất Phủ quyết! Nếu đồng ý, cả 2 lá bị bỏ và Theo dõi bầu cử +1.`;
        const row = document.createElement('div');
        row.className = 'ww-action-targets';
        const yesBtn = document.createElement('button');
        yesBtn.type = 'button';
        yesBtn.className = 'btn btn-sm btn-warning';
        yesBtn.textContent = '✅ Đồng ý Phủ quyết (Bỏ cả 2 lá)';
        yesBtn.addEventListener('click', () => ctx.emitAck('sh:presidentVetoDecision', { approve: true }));

        const noBtn = document.createElement('button');
        noBtn.type = 'button';
        noBtn.className = 'btn btn-sm btn-danger';
        noBtn.textContent = '❌ Từ chối (Ép Thủ tướng ban hành)';
        noBtn.addEventListener('click', () => ctx.emitAck('sh:presidentVetoDecision', { approve: false }));

        row.appendChild(yesBtn);
        row.appendChild(noBtn);
        controlsEl.appendChild(row);
      } else {
        descEl.textContent = `Thủ tướng ${chan ? chan.name : ''} xin Phủ quyết! Đang chờ Tổng thống ${pres ? pres.name : ''} quyết định...`;
      }
      return;
    }

    if (phase === 'SH_EXEC_PEEK') {
      titleEl.textContent = '👁️ Quyền Tổng thống — Xem trước 3 Chính sách';
      const peekCards = state.execView && state.execView.peekCards;
      if (isPres && Array.isArray(peekCards)) {
        descEl.textContent = 'Đây là 3 lá trên cùng của chồng bài rút (từ trên xuống dưới, không thay đổi thứ tự):';
        const row = document.createElement('div');
        row.className = 'sh-policy-row';
        peekCards.forEach((policy, idx) => {
          const isLib = policy === 'LIBERAL';
          const card = document.createElement('div');
          card.className = `sh-policy-card ${isLib ? 'liberal' : 'fascist'}`;
          card.innerHTML = `
            <span class="sh-policy-order">#${idx + 1}${idx === 0 ? ' (Trên cùng)' : ''}</span>
            <span class="sh-policy-icon">${isLib ? '🕊️' : '🦅'}</span>
            <strong>${isLib ? 'Tự do' : 'Phát xít'}</strong>
          `;
          row.appendChild(card);
        });
        controlsEl.appendChild(row);

        const doneBtn = document.createElement('button');
        doneBtn.type = 'button';
        doneBtn.className = 'btn btn-sm btn-primary';
        doneBtn.textContent = 'Đã xem xong';
        doneBtn.addEventListener('click', () => ctx.emitAck('sh:execDone', {}));
        controlsEl.appendChild(doneBtn);
      } else {
        descEl.textContent = `Tổng thống ${pres ? pres.name : ''} đang bí mật xem trước 3 lá đầu của chồng bài Chính sách...`;
      }
      return;
    }

    if (phase === 'SH_EXEC_INVESTIGATE') {
      titleEl.textContent = '🔍 Quyền Tổng thống — Điều tra lòng trung thành';
      if (isPres) {
        descEl.textContent = 'Chọn 1 người chưa từng bị điều tra để xem Thẻ Phe của họ (không phân biệt Hitler hay Phát xít thường):';
        const grid = document.createElement('div');
        grid.className = 'ww-action-targets';
        state.players.forEach((p) => {
          if (!p.alive || p.isSelf) return;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn btn-sm btn-secondary';
          btn.disabled = p.isInvestigated;
          btn.textContent = p.isInvestigated ? `${p.name} (Đã điều tra)` : `🔍 Điều tra ${p.name}`;
          btn.addEventListener('click', () => ctx.emitAck('sh:execAction', { targetId: p.id }));
          grid.appendChild(btn);
        });
        controlsEl.appendChild(grid);
      } else {
        descEl.textContent = `Tổng thống ${pres ? pres.name : ''} đang chọn 1 người để điều tra Thẻ Phe...`;
      }
      return;
    }

    if (phase === 'SH_EXEC_INVESTIGATE_RESULT') {
      titleEl.textContent = '🔍 Kết quả Điều tra Thẻ Phe';
      const res = state.execView && state.execView.investigateResult;
      if (isPres && res) {
        descEl.textContent = 'Thông tin bí mật chỉ mình bạn thấy (bạn có thể chia sẻ hoặc nói dối cả bàn):';
        const box = document.createElement('div');
        box.className = `ww-inspect-result ${res.party === 'FASCIST' ? 'is-wolf' : 'is-village'}`;
        box.innerHTML = `Thẻ Phe của <strong>${escapeHtml(res.targetName)}</strong> là: <strong>${partyLabel(res.party)}</strong>`;
        controlsEl.appendChild(box);

        const doneBtn = document.createElement('button');
        doneBtn.type = 'button';
        doneBtn.className = 'btn btn-sm btn-primary';
        doneBtn.textContent = 'Đã xem xong';
        doneBtn.addEventListener('click', () => ctx.emitAck('sh:execDone', {}));
        controlsEl.appendChild(doneBtn);
      } else {
        descEl.textContent = `Tổng thống ${pres ? pres.name : ''} đang xem kết quả Điều tra lòng trung thành...`;
      }
      return;
    }

    if (phase === 'SH_EXEC_SPECIAL_ELECTION') {
      titleEl.textContent = '🎖️ Quyền Tổng thống — Bầu cử đặc biệt';
      if (isPres) {
        descEl.textContent = 'Chọn bất kỳ người chơi còn sống nào làm Ứng cử viên Tổng thống cho vòng kế tiếp (sau đó thứ tự quay về bình thường):';
        const grid = document.createElement('div');
        grid.className = 'ww-action-targets';
        state.players.forEach((p) => {
          if (!p.alive || p.isSelf) return;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn btn-sm btn-primary';
          btn.textContent = `🎖️ Chọn ${p.name}`;
          btn.addEventListener('click', () => ctx.emitAck('sh:execAction', { targetId: p.id }));
          grid.appendChild(btn);
        });
        controlsEl.appendChild(grid);
      } else {
        descEl.textContent = `Tổng thống ${pres ? pres.name : ''} đang chọn người tiếp theo giữ thẻ Tổng thống đặc biệt...`;
      }
      return;
    }

    if (phase === 'SH_EXEC_KILL') {
      titleEl.textContent = '🔫 Quyền Tổng thống — HÀNH HÌNH';
      if (isPres) {
        descEl.textContent = 'Chọn 1 người để hành hình ngay lập tức! Nếu đó là Hitler, Phe Tự do thắng ngay.';
        const grid = document.createElement('div');
        grid.className = 'ww-action-targets';
        state.players.forEach((p) => {
          if (!p.alive || p.isSelf) return;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn btn-sm btn-danger';
          btn.textContent = `🔫 Hành hình ${p.name}`;
          btn.addEventListener('click', () => ctx.emitAck('sh:execAction', { targetId: p.id }));
          grid.appendChild(btn);
        });
        controlsEl.appendChild(grid);
      } else {
        descEl.textContent = `Tổng thống ${pres ? pres.name : ''} đang ngắm súng để hành hình 1 người...`;
      }
      return;
    }

    if (phase === 'GAME_OVER') {
      titleEl.textContent =
        state.winner === 'LIBERAL' ? '🏆 PHE TỰ DO CHIẾN THẮNG!' : '🏆 PHE PHÁT XÍT CHIẾN THẮNG!';
      descEl.textContent = state.winReason || 'Ván đấu đã kết thúc.';
      if (isHost) {
        const restartBtn = document.createElement('button');
        restartBtn.type = 'button';
        restartBtn.className = 'btn btn-primary btn-sm';
        restartBtn.textContent = 'Về sảnh chọn ván mới';
        restartBtn.addEventListener('click', () => ctx.emitAck('game:restart', {}));
        controlsEl.appendChild(restartBtn);
      } else {
        const hint = document.createElement('span');
        hint.className = 'hint';
        hint.textContent = 'Chờ chủ phòng mở ván mới...';
        controlsEl.appendChild(hint);
      }
    }
  }

  function renderPlayersGrid(state) {
    const grid = document.getElementById('sh-players-grid');
    grid.innerHTML = '';

    const pres = getPlayerById(state, state.presidentId);
    const chan = getPlayerById(state, state.chancellorId);
    document.getElementById('sh-alive-count').textContent = `${state.aliveCount}/${state.players.length}`;
    document.getElementById('sh-gov-hint').textContent = chan
      ? `TT: ${pres ? pres.name : '—'} • Thủ tướng: ${chan.name}`
      : pres
        ? `Tổng thống: ${pres.name}`
        : 'Tổng thống: Chưa xác định';

    state.players.forEach((p, idx) => {
      const card = document.createElement('div');
      card.className = `opp-card sh-player-card${p.alive ? '' : ' dead'}${p.isSelf ? ' is-self' : ''}${p.isPresident ? ' active-turn' : ''}`;

      const badges = [];
      if (p.isPresident) badges.push('<span class="sh-seat-badge pres">👑 Tổng thống</span>');
      if (p.isChancellor) badges.push('<span class="sh-seat-badge chan">📜 Thủ tướng</span>');
      if (p.isTermLimited && !p.isPresident && !p.isChancellor && p.alive) {
        badges.push('<span class="sh-seat-badge term">🚫 Hết nhiệm kỳ</span>');
      }
      if (p.isInvestigated) badges.push('<span class="sh-seat-badge inv">🔍 Đã soi</span>');

      const roleDef = p.role ? SH_ROLES[p.role] : null;
      const roleTag = roleDef
        ? `<span class="sh-role-pill party-${roleDef.party}">${roleDef.icon} ${escapeHtml(roleDef.name)}</span>`
        : '<span class="ww-player-role-badge hidden-role">❓ Ẩn danh tính</span>';

      let voteTag = '';
      if (state.phase === 'SH_VOTE' && p.alive) {
        voteTag = p.hasVoted
          ? '<span class="sh-ballot-pill voted">🗳️ Đã bỏ phiếu</span>'
          : '<span class="hint">⏳ Đang suy nghĩ...</span>';
      } else if (state.phase === 'SH_VOTE_RESULT' && p.vote) {
        voteTag =
          p.vote === 'JA'
            ? '<span class="sh-ballot-pill ja">👍 JA!</span>'
            : '<span class="sh-ballot-pill nein">👎 NEIN!</span>';
      }

      card.innerHTML = `
        <div class="opp-top">
          <span class="opp-name">${idx + 1}. ${escapeHtml(p.name)}${p.isSelf ? ' (Bạn)' : ''}${!p.connected ? ' (Mất mạng)' : ''}</span>
          <span>${p.alive ? '🟢' : '💀 Đã loại'}</span>
        </div>
        ${badges.length ? `<div class="sh-seat-badges">${badges.join('')}</div>` : ''}
        <div class="ww-player-card-foot">
          ${roleTag}
          ${voteTag}
        </div>
      `;
      grid.appendChild(card);
    });
  }

  function renderSelfPanel(state) {
    const me = getPlayerById(state, state.myPlayerId);
    const ms = state.myState;
    if (!me || !ms) return;

    document.getElementById('sh-self-name').textContent = `${me.name}${ms.alive ? '' : ' (Đã bị hành hình)'}`;
    const statusBadge = document.getElementById('sh-self-status-badge');
    if (!ms.alive) {
      statusBadge.className = 'badge badge-offline';
      statusBadge.textContent = '💀 Đã hành hình';
    } else {
      statusBadge.className = 'badge badge-alive';
      statusBadge.textContent = 'Còn sống';
    }

    const rDef = SH_ROLES[ms.role] || SH_ROLES.LIBERAL;
    const cardEl = document.getElementById('sh-self-role-card');
    cardEl.style.borderColor = roleCardHidden ? '#475569' : rDef.color;

    if (roleCardHidden) {
      cardEl.innerHTML =
        '<div class="ww-secret-hidden">🙈 Thẻ bí mật đang được ẩn (Bấm nút trên để hiện lại)</div>';
    } else {
      cardEl.innerHTML = `
        <div class="ww-role-card-head">
          <span class="ww-role-card-title" style="color:${rDef.color}">${rDef.icon} ${escapeHtml(rDef.name)}</span>
          <span class="sh-role-pill party-${rDef.party}">${partyLabel(rDef.party)}</span>
        </div>
        <div class="role-card-desc">${escapeHtml(rDef.shortDesc)}</div>
      `;
    }

    const matesBox = document.getElementById('sh-mates-box');
    if (!roleCardHidden && ms.role === 'HITLER' && !ms.hitlerKnowsFascists) {
      matesBox.classList.remove('hidden');
      matesBox.innerHTML =
        '<strong>🕶️ Bàn 7–10 người:</strong> Phe Phát xít biết bạn là Hitler, nhưng bạn <em>không</em> biết họ là ai — hãy quan sát cách bỏ phiếu!';
    } else if (!roleCardHidden && ms.teammates && ms.teammates.length > 0) {
      matesBox.classList.remove('hidden');
      matesBox.innerHTML = `
        <strong>🦅 Đồng đội Phe Phát xít:</strong>
        <div class="ww-mates-list">
          ${ms.teammates
            .map(
              (m) =>
                `<span class="ww-mate-chip${m.alive ? '' : ' dead'}">${m.roleIcon} ${escapeHtml(m.name)} — <em>${escapeHtml(m.roleName)}</em></span>`,
            )
            .join('')}
        </div>
      `;
    } else {
      matesBox.classList.add('hidden');
    }

    const histBox = document.getElementById('sh-investigate-history');
    if (!roleCardHidden && ms.investigations && ms.investigations.length > 0) {
      histBox.classList.remove('hidden');
      histBox.innerHTML = `
        <strong>🔍 Hồ sơ điều tra của bạn:</strong>
        <ul>
          ${ms.investigations
            .map(
              (h) =>
                `<li>Vòng ${h.round}: <strong>${escapeHtml(h.targetName)}</strong> → ${partyLabel(h.party)}</li>`,
            )
            .join('')}
        </ul>
      `;
    } else {
      histBox.classList.add('hidden');
    }
  }

  function updateChatUnreadBadge(state) {
    if (!state || !state.chat) return;
    if (state.code !== lastRoomCode) {
      lastRoomCode = state.code;
      seenChatCounts = { table: 0, dead: 0 };
    }
    const curCounts = {
      table: (state.chat.table || []).length,
      dead: (state.chat.dead || []).length,
    };
    if (chatOpen) {
      seenChatCounts[activeChatChannel] = curCounts[activeChatChannel];
    }
    const unread =
      Math.max(0, curCounts.table - seenChatCounts.table) +
      Math.max(0, curCounts.dead - seenChatCounts.dead);
    const badge = document.getElementById('sh-chat-badge');
    if (badge) {
      badge.textContent = unread > 9 ? '9+' : String(unread);
      badge.classList.toggle('hidden', unread === 0);
    }
  }

  function renderChatDrawer(state) {
    const drawer = document.getElementById('sh-chat-drawer');
    if (!state || state.gameType !== 'secret-hitler' || state.phase === 'LOBBY') {
      chatOpen = false;
      drawer.classList.add('hidden');
      return;
    }

    updateChatUnreadBadge(state);
    if (!chatOpen) return;

    const hasDead = Array.isArray(state.chat.dead);
    if (activeChatChannel === 'dead' && !hasDead) {
      activeChatChannel = 'table';
    }

    const msgs = state.chat[activeChatChannel] || [];
    seenChatCounts[activeChatChannel] = msgs.length;
    updateChatUnreadBadge(state);

    const tabsEl = document.getElementById('sh-chat-tabs');
    tabsEl.querySelectorAll('button[data-channel]').forEach((btn) => {
      const ch = btn.dataset.channel;
      const visible = ch === 'table' || (ch === 'dead' && hasDead);
      btn.classList.toggle('hidden', !visible);
      btn.classList.toggle('active', ch === activeChatChannel);
    });

    const msgList = document.getElementById('sh-chat-messages');
    msgList.innerHTML = '';
    if (msgs.length === 0) {
      msgList.innerHTML = '<div class="hint chat-empty">Chưa có tin nhắn nào.</div>';
    } else {
      msgs.forEach((m) => {
        const div = document.createElement('div');
        div.className = `chat-msg${m.system ? ' system' : m.senderId === state.myPlayerId ? ' mine' : ''}`;
        if (m.system) {
          div.textContent = m.text;
        } else {
          div.innerHTML = `<span class="chat-sender">${escapeHtml(m.senderName)}:</span> <span class="chat-text">${escapeHtml(m.text)}</span>`;
        }
        msgList.appendChild(div);
      });
      msgList.scrollTop = msgList.scrollHeight;
    }

    const perm =
      (state.chat.permissions && state.chat.permissions[activeChatChannel]) || { ok: false, error: '' };
    const lockEl = document.getElementById('sh-chat-lock-note');
    const inputEl = document.getElementById('sh-chat-input');
    const sendBtn = document.getElementById('sh-chat-send-btn');

    if (perm.ok) {
      lockEl.classList.add('hidden');
      inputEl.disabled = false;
      sendBtn.disabled = false;
    } else {
      lockEl.textContent = perm.error || 'Kênh chat tạm khóa.';
      lockEl.classList.remove('hidden');
      inputEl.disabled = true;
      sendBtn.disabled = true;
    }
  }

  function renderGame(state) {
    document.getElementById('sh-room-code').textContent = state.code;
    const phasePill = document.getElementById('sh-phase-pill');
    if (state.phase === 'GAME_OVER') {
      phasePill.textContent = state.winner === 'LIBERAL' ? '🕊️ Tự do thắng' : '🦅 Phát xít thắng';
    } else if (state.phase === 'SH_ROLE_REVEAL') {
      phasePill.textContent = '🎭 Nhận vai';
    } else if (state.phase === 'SH_FIRST_PRESIDENT_PICK') {
      phasePill.textContent = '🎲 Chọn Tổng thống';
    } else if (state.phase === 'SH_FIRST_PRESIDENT_RESULT') {
      phasePill.textContent = '👑 Kết quả Tổng thống';
    } else {
      phasePill.textContent = `🦅 Vòng ${state.round}`;
    }
    document.getElementById('sh-deck-pill').textContent = `🃏 Rút: ${state.drawPileCount} • Bỏ: ${state.discardPileCount}`;

    renderBanner(state);
    renderBoards(state);
    renderPlayersGrid(state);
    renderSelfPanel(state);

    const logList = document.getElementById('sh-log-list');
    logList.innerHTML = '';
    (state.logs || []).forEach((log) => {
      const li = document.createElement('li');
      li.className = `log-item ${log.type || 'info'}`;
      li.textContent = log.text;
      logList.appendChild(li);
    });

    renderChatDrawer(state);
  }

  function updateTimers(state, serverOffsetMs, timerTotalMs) {
    if (!state || !state.timerEndsAt) return;
    const remainingMs = Math.max(0, state.timerEndsAt - (Date.now() + serverOffsetMs));
    const secs = (remainingMs / 1000).toFixed(1);
    const timerText = document.getElementById('sh-timer-text');
    const timerBar = document.getElementById('sh-timer-bar');
    if (timerText && !timerText.classList.contains('hidden')) {
      timerText.textContent = `${secs}s`;
    }
    if (timerBar) {
      let total = timerTotalMs;
      if (state.phase === 'SH_NOMINATE' || state.phase === 'SH_VOTE') {
        total = Math.max(1000, (state.electionTimerSec || 60) * 1000);
      }
      const pct = Math.max(0, Math.min(100, (remainingMs / Math.max(1000, total)) * 100));
      timerBar.style.width = `${pct}%`;
    }
  }

  function getNoteRoles() {
    return [
      { id: 'LIBERAL', label: '🕊️ Tự do' },
      { id: 'FASCIST', label: '🦅 Phát xít' },
      { id: 'HITLER', label: '🕶️ Hitler' },
    ];
  }

  window.GameRegistry.register({
    id: 'secret-hitler',
    name: 'Secret Hitler',
    icon: '🦅',
    minPlayers: 5,
    maxPlayers: 10,
    viewId: 'view-secret-hitler',
    lobbyContainerId: 'lobby-config-secret-hitler',
    rulesContentId: 'rules-content-secret-hitler',
    rulesTabLabel: '🦅 Secret Hitler (5–10)',
    phaseDurationsMs: SH_PHASE_DURATIONS_MS,
    init,
    renderLobby,
    getStartStatus,
    renderGame,
    updateTimers,
    getNoteRoles,
  });
})();
