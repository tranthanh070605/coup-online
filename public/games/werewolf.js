(() => {
  'use strict';

  const { escapeHtml } = window.GameRegistry;

  const WW_ROLES = {
    WEREWOLF: {
      id: 'WEREWOLF',
      name: 'Ma Sói',
      icon: '🐺',
      team: 'WOLF',
      color: '#ef4444',
      shortDesc: 'Cùng bầy chọn 1 người để cắn mỗi đêm.',
    },
    WOLF_SEER: {
      id: 'WOLF_SEER',
      name: 'Sói Tiên Tri',
      icon: '👁️',
      team: 'WOLF',
      color: '#f97316',
      shortDesc: 'Cắn cùng bầy & soi chính xác chức năng 1 người mỗi đêm.',
    },
    CURSED_WOLF: {
      id: 'CURSED_WOLF',
      name: 'Sói Nguyền',
      icon: '🩸',
      team: 'WOLF',
      color: '#dc2626',
      shortDesc: '1 lần/trận nguyền nạn nhân bị cắn thành Ma Sói thay vì giết.',
    },
    STEALTH_WOLF: {
      id: 'STEALTH_WOLF',
      name: 'Sói Ẩn Mình',
      icon: '🌫️',
      team: 'WOLF',
      color: '#fb7185',
      shortDesc: 'Cắn cùng bầy; bị Tiên tri soi sẽ ra kết quả Phe Dân.',
    },
    VILLAGER: {
      id: 'VILLAGER',
      name: 'Dân làng',
      icon: '🧑‍🌾',
      team: 'VILLAGE',
      color: '#22c55e',
      shortDesc: 'Không có kỹ năng đêm; suy luận và bỏ phiếu ban ngày.',
    },
    GUARD: {
      id: 'GUARD',
      name: 'Bảo vệ',
      icon: '🛡️',
      team: 'VILLAGE',
      color: '#38bdf8',
      shortDesc: 'Bảo vệ 1 người khỏi Sói cắn (không 2 đêm liên tiếp).',
    },
    SEER: {
      id: 'SEER',
      name: 'Tiên tri',
      icon: '🔮',
      team: 'VILLAGE',
      color: '#a855f7',
      shortDesc: 'Soi 1 người mỗi đêm, chỉ biết Phe Dân hay Phe Sói.',
    },
    WITCH: {
      id: 'WITCH',
      name: 'Phù thủy',
      icon: '🧪',
      team: 'VILLAGE',
      color: '#10b981',
      shortDesc: '1 bình Cứu & 1 bình Độc (được dùng cả 2 trong cùng 1 đêm).',
    },
    HUNTER: {
      id: 'HUNTER',
      name: 'Thợ săn',
      icon: '🎯',
      team: 'VILLAGE',
      color: '#f59e0b',
      shortDesc: 'Khi chết được nổ súng kéo theo 1 người.',
    },
    MUTE_WITCH: {
      id: 'MUTE_WITCH',
      name: 'Phù thủy câm',
      icon: '🤐',
      team: 'VILLAGE',
      color: '#06b6d4',
      shortDesc: 'Khóa miệng 1 người suốt ngày hôm sau (không 2 đêm liên tiếp).',
    },
    FOOL: {
      id: 'FOOL',
      name: 'Thằng Ngố',
      icon: '🤡',
      team: 'FOOL',
      color: '#eab308',
      shortDesc: 'Phe thứ 3: thắng ngay nếu bị treo cổ ban ngày.',
    },
  };

  const WW_ROLE_LIST = [
    'WEREWOLF',
    'WOLF_SEER',
    'CURSED_WOLF',
    'STEALTH_WOLF',
    'VILLAGER',
    'GUARD',
    'SEER',
    'WITCH',
    'HUNTER',
    'MUTE_WITCH',
    'FOOL',
  ];

  const WW_PHASE_DURATIONS_MS = {
    WW_ROLE_REVEAL: 10000,
    WW_NIGHT_GUARD: 45000,
    WW_NIGHT_WOLVES: 45000,
    WW_NIGHT_WOLVES_TIEBREAK: 30000,
    WW_NIGHT_CURSED_WOLF: 45000,
    WW_NIGHT_WOLF_SEER: 45000,
    WW_NIGHT_SEER: 45000,
    WW_NIGHT_WITCH: 45000,
    WW_NIGHT_MUTE_WITCH: 45000,
    WW_HUNTER_SHOT: 30000,
    WW_DAY_DISCUSSION: 300000,
    WW_DAY_VOTE: 45000,
  };

  let ctx = null;
  let roleCardHidden = false;
  let chatOpen = false;
  let activeChatChannel = 'village';
  let witchSaveSelected = false;
  let witchPoisonSelected = '';
  let lastWitchPhaseKey = '';
  let seenChatCounts = { village: 0, wolves: 0, dead: 0 };
  let lastRoomCode = '';

  function getPlayerById(state, id) {
    return state && state.players ? state.players.find((p) => p.id === id) || null : null;
  }

  function teamLabel(team) {
    if (team === 'WOLF') return 'Phe Sói';
    if (team === 'FOOL') return 'Phe thứ 3';
    return 'Phe Dân';
  }

  function init(hostCtx) {
    ctx = hostCtx;

    document.getElementById('ww-mode-group').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-wwmode]');
      const st = ctx.getState();
      if (!btn || !st || st.hostId !== st.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { mode: btn.dataset.wwmode });
    });

    document.getElementById('btn-ww-use-recommended').addEventListener('click', () => {
      const st = ctx.getState();
      if (!st || st.hostId !== st.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { useRecommended: true });
    });

    document.getElementById('ww-reveal-group').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-reveal]');
      const st = ctx.getState();
      if (!btn || !st || st.hostId !== st.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { revealRoleOnDeath: btn.dataset.reveal === 'true' });
    });

    document.getElementById('ww-guard-self-group').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-guardself]');
      const st = ctx.getState();
      if (!btn || !st || st.hostId !== st.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { guardSelfProtect: btn.dataset.guardself === 'true' });
    });

    document.getElementById('btn-ww-toggle-secret').addEventListener('click', () => {
      roleCardHidden = !roleCardHidden;
      const st = ctx.getState();
      if (st && st.gameType === 'werewolf') {
        renderSelfPanel(st);
      }
    });

    document.getElementById('btn-ww-toggle-chat').addEventListener('click', () => {
      chatOpen = !chatOpen;
      document.getElementById('chat-drawer').classList.toggle('hidden', !chatOpen);
      const st = ctx.getState();
      if (chatOpen && st) renderChatDrawer(st);
    });

    document.getElementById('btn-close-chat').addEventListener('click', () => {
      chatOpen = false;
      document.getElementById('chat-drawer').classList.add('hidden');
    });

    document.getElementById('chat-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-channel]');
      if (!btn) return;
      activeChatChannel = btn.dataset.channel;
      const st = ctx.getState();
      if (st) renderChatDrawer(st);
    });

    document.getElementById('chat-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const inputEl = document.getElementById('chat-input');
      const text = inputEl.value.trim();
      if (!text) return;
      const res = await ctx.emitAck('ww:chat', { channel: activeChatChannel, text });
      if (res && res.ok) {
        inputEl.value = '';
      }
    });
  }

  function renderLobby(state, isHost) {
    const cfg = state.wwConfig || (state.lobbyConfigs && state.lobbyConfigs.werewolf);
    if (!cfg) return;

    const modeGroup = document.getElementById('ww-mode-group');
    const btnRec = document.getElementById('btn-ww-use-recommended');
    const summaryEl = document.getElementById('ww-config-summary');
    const balanceEl = document.getElementById('ww-balance-badge');
    const validEl = document.getElementById('ww-validation-msg');
    const listEl = document.getElementById('ww-role-config-list');
    const revealGroup = document.getElementById('ww-reveal-group');
    const guardSelfGroup = document.getElementById('ww-guard-self-group');

    modeGroup.querySelectorAll('button[data-wwmode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.wwmode === cfg.mode);
      btn.disabled = !isHost;
    });

    btnRec.classList.toggle('hidden', !isHost || cfg.mode === 'recommended');

    summaryEl.textContent = `Tổng vai: ${cfg.validation.totalRoles} / ${state.players.length} người (${cfg.validation.wolfCount} Sói)`;
    balanceEl.className = `ww-balance-badge level-${cfg.balance.level}`;
    balanceEl.textContent = cfg.balance.label;

    if (!cfg.validation.ok) {
      validEl.textContent = cfg.validation.error;
      validEl.classList.remove('hidden');
    } else {
      validEl.textContent = '';
      validEl.classList.add('hidden');
    }

    const groups = [
      { title: '🐺 Phe Sói', roles: ['WEREWOLF', 'WOLF_SEER', 'CURSED_WOLF', 'STEALTH_WOLF'] },
      { title: '🛡️ Phe Dân', roles: ['VILLAGER', 'GUARD', 'SEER', 'WITCH', 'HUNTER', 'MUTE_WITCH'] },
      { title: '🃏 Phe thứ 3', roles: ['FOOL'] },
    ];

    listEl.innerHTML = '';
    groups.forEach((group) => {
      const header = document.createElement('div');
      header.className = 'ww-role-group-title';
      header.textContent = group.title;
      listEl.appendChild(header);

      group.roles.forEach((roleId) => {
        const r = WW_ROLES[roleId];
        const count = cfg.roleCounts[roleId] || 0;
        const row = document.createElement('div');
        row.className = `ww-role-row${count > 0 ? ' has-count' : ''}`;
        row.innerHTML = `
          <div class="ww-role-info">
            <div class="ww-role-name">${r.icon} <strong>${escapeHtml(r.name)}</strong></div>
            <div class="ww-role-short">${escapeHtml(r.shortDesc)}</div>
          </div>
          <div class="ww-role-stepper">
            <button type="button" class="btn btn-xs btn-ghost ww-step-btn" data-role="${roleId}" data-delta="-1" ${!isHost || count <= 0 ? 'disabled' : ''}>-</button>
            <span class="ww-role-count">${count}</span>
            <button type="button" class="btn btn-xs btn-ghost ww-step-btn" data-role="${roleId}" data-delta="1" ${!isHost ? 'disabled' : ''}>+</button>
          </div>
        `;
        listEl.appendChild(row);
      });
    });

    listEl.querySelectorAll('.ww-step-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!isHost) return;
        ctx.emitAck('lobby:updateConfig', {
          roleId: btn.dataset.role,
          delta: Number(btn.dataset.delta),
        });
      });
    });

    revealGroup.querySelectorAll('button[data-reveal]').forEach((btn) => {
      btn.classList.toggle('active', (btn.dataset.reveal === 'true') === Boolean(cfg.revealRoleOnDeath));
      btn.disabled = !isHost;
    });

    guardSelfGroup.querySelectorAll('button[data-guardself]').forEach((btn) => {
      btn.classList.toggle('active', (btn.dataset.guardself === 'true') === Boolean(cfg.guardSelfProtect));
      btn.disabled = !isHost;
    });
  }

  function getStartStatus(state, isHost) {
    const cfg = state.wwConfig || (state.lobbyConfigs && state.lobbyConfigs.werewolf);
    const wwValid = cfg && cfg.validation && cfg.validation.ok;
    if (!isHost) {
      return { canStart: false, label: 'Chờ chủ phòng bắt đầu Ma Sói...' };
    }
    if (!wwValid) {
      return {
        canStart: false,
        label: (cfg && cfg.validation && cfg.validation.error) || 'Cấu hình Ma Sói chưa hợp lệ',
      };
    }
    return { canStart: true, label: `Bắt đầu Ma Sói (${state.players.length} người)` };
  }

  function renderModeratorBanner(state) {
    const banner = document.getElementById('ww-moderator-banner');
    const titleEl = document.getElementById('ww-mod-title');
    const descEl = document.getElementById('ww-mod-desc');
    const controlsEl = document.getElementById('ww-mod-controls');
    const timerTrack = document.getElementById('ww-timer-track');
    const timerText = document.getElementById('ww-timer-text');

    const phase = state.phase;
    const isNight = phase.startsWith('WW_NIGHT_');
    banner.className = `ww-moderator-banner${isNight ? ' night' : phase === 'GAME_OVER' ? ' game-over' : ' day'}`;

    const showTimer = Boolean(state.timerEndsAt);
    timerTrack.classList.toggle('hidden', !showTimer);
    timerText.classList.toggle('hidden', !showTimer);

    controlsEl.innerHTML = '';
    const me = getPlayerById(state, state.myPlayerId);
    const myState = state.myState || {};
    const nv = state.nightView || {};
    const dv = state.dayView || {};
    const alivePlayers = state.players.filter((p) => p.alive);
    const isHost = state.hostId === state.myPlayerId;

    const witchKey = `${state.nightNumber}:${phase}`;
    if (witchKey !== lastWitchPhaseKey) {
      lastWitchPhaseKey = witchKey;
      witchSaveSelected = false;
      witchPoisonSelected = '';
    }

    if (phase === 'WW_ROLE_REVEAL') {
      const myRole = WW_ROLES[myState.role] || { name: myState.role, icon: '🎭', shortDesc: '' };
      titleEl.textContent = '🎭 Quản trò đã chia vai bí mật!';
      descEl.textContent = `Bạn là ${myRole.icon} ${myRole.name} — ${myRole.shortDesc}`;
      const alreadyReady = (state.revealReadyIds || []).includes(state.myPlayerId);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary btn-sm';
      btn.textContent = isHost
        ? 'Bắt đầu Đêm 1 ngay'
        : alreadyReady
          ? `Đã sẵn sàng (${state.revealReadyIds.length}/${state.players.length})`
          : 'Đã xem xong vai';
      btn.disabled = !isHost && alreadyReady;
      btn.addEventListener('click', () => ctx.emitAck('ww:skipReveal', {}));
      controlsEl.appendChild(btn);
      return;
    }

    if (phase === 'WW_NIGHT_GUARD') {
      titleEl.textContent = `🌙 Đêm ${state.nightNumber} — 🛡️ Gọi Bảo vệ`;
      if (nv.guardSection && !nv.guardSection.done) {
        descEl.textContent = 'Chọn 1 người để bảo vệ khỏi nanh Sói đêm nay (không chọn cùng 1 người 2 đêm liên tiếp).';
        const grid = document.createElement('div');
        grid.className = 'ww-action-targets';
        alivePlayers.forEach((p) => {
          const isLast = nv.guardSection.lastProtectedId === p.id;
          const noSelf = !nv.guardSection.guardSelfProtect && p.isSelf;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn btn-sm btn-secondary';
          btn.disabled = isLast || noSelf;
          btn.textContent = `${p.name}${p.isSelf ? ' (Bạn)' : ''}${isLast ? ' — Đêm trước' : ''}${noSelf ? ' — Cấm tự bảo vệ' : ''}`;
          btn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { targetId: p.id }));
          grid.appendChild(btn);
        });
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'btn btn-sm btn-ghost';
        skipBtn.textContent = 'Bỏ qua đêm nay';
        skipBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { skip: true }));
        grid.appendChild(skipBtn);
        controlsEl.appendChild(grid);
      } else {
        descEl.textContent = nv.guardSection
          ? 'Bạn đã chọn xong. Đang chờ hết lượt Bảo vệ...'
          : 'Cả làng đang ngủ... Quản trò đang gọi Bảo vệ (tối đa 45s).';
      }
      return;
    }

    if (phase === 'WW_NIGHT_WOLVES' || phase === 'WW_NIGHT_WOLVES_TIEBREAK') {
      titleEl.textContent =
        phase === 'WW_NIGHT_WOLVES_TIEBREAK' && nv.wolfSection
          ? `🌙 Đêm ${state.nightNumber} — ⚠️ Bầy Sói HÒA PHIẾU (+30s)`
          : `🌙 Đêm ${state.nightNumber} — 🐺 Gọi Bầy Sói`;

      if (nv.wolfSection) {
        const ws = nv.wolfSection;
        const matesText = ws.teammates
          .map((m) => `${m.roleIcon} ${m.name} (${m.roleName})${m.alive ? '' : ' [Chết]'}`)
          .join(' • ');

        const infoDiv = document.createElement('div');
        infoDiv.className = 'ww-wolf-info';
        infoDiv.innerHTML = `
          <div><strong>Bầy Sói của bạn:</strong> ${escapeHtml(matesText)}</div>
          ${
            ws.tieBreak
              ? '<div class="ww-tie-alert">⚠️ Các Sói đang hòa phiếu! Có thêm 30 giây để thống nhất 1 mục tiêu — nếu vẫn hòa, đêm nay Sói sẽ KHÔNG cắn ai!</div>'
              : ''
          }
        `;
        controlsEl.appendChild(infoDiv);

        descEl.textContent = ws.tieBreak
          ? 'Hãy thống nhất 1 mục tiêu trong 30 giây phụ (có thể dùng Chat Sói).'
          : 'Chọn 1 nạn nhân (không phải Sói). Bấm "Chốt mục tiêu" khi cả bầy đồng thuận để qua lượt nhanh.';

        const grid = document.createElement('div');
        grid.className = 'ww-action-targets';
        alivePlayers.forEach((p) => {
          const pRoleIsWolf = ws.teammates.some((m) => m.id === p.id);
          if (pRoleIsWolf) return;
          const voters = ws.votesByTarget[p.id] || [];
          const isMine = ws.myVote === p.id;
          const isTiedTarget = ws.tieBreak && ws.tieTargets.includes(p.id);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `btn btn-sm ${isMine ? 'btn-danger' : 'btn-secondary'}${isTiedTarget ? ' ww-tied-target' : ''}`;
          btn.innerHTML = `${escapeHtml(p.name)}${voters.length ? ` <span class="ww-vote-pill">${voters.map(escapeHtml).join(', ')}</span>` : ''}`;
          btn.addEventListener('click', () => ctx.emitAck('ww:wolfVote', { targetId: p.id, lock: false }));
          grid.appendChild(btn);
        });
        controlsEl.appendChild(grid);

        const lockRow = document.createElement('div');
        lockRow.className = 'ww-lock-row';
        const lockBtn = document.createElement('button');
        lockBtn.type = 'button';
        lockBtn.className = 'btn btn-sm btn-primary';
        lockBtn.disabled = !ws.myVote || ws.myLocked;
        lockBtn.textContent = ws.myLocked ? '✅ Bạn đã chốt mục tiêu' : '🔒 Chốt mục tiêu đã chọn';
        lockBtn.addEventListener('click', () =>
          ctx.emitAck('ww:wolfVote', { targetId: ws.myVote, lock: true }),
        );
        lockRow.appendChild(lockBtn);
        controlsEl.appendChild(lockRow);
      } else {
        titleEl.textContent = `🌙 Đêm ${state.nightNumber} — 🐺 Gọi Bầy Sói`;
        descEl.textContent = 'Cả làng đang ngủ... Quản trò đang gọi Bầy Sói (tối đa 45s).';
      }
      return;
    }

    if (phase === 'WW_NIGHT_CURSED_WOLF') {
      titleEl.textContent = `🌙 Đêm ${state.nightNumber} — 🩸 Gọi Sói Nguyền`;
      if (nv.cursedSection && !nv.cursedSection.done) {
        const cs = nv.cursedSection;
        const victim = cs.victimId ? getPlayerById(state, cs.victimId) : null;
        if (nv.wolfSection && nv.wolfSection.wolfOutcomeNotice) {
          const warn = document.createElement('div');
          warn.className = 'ww-tie-alert';
          warn.textContent = nv.wolfSection.wolfOutcomeNotice;
          controlsEl.appendChild(warn);
        }
        if (cs.cursedUsed) {
          descEl.textContent = 'Bạn đã sử dụng quyền Sói Nguyền trong trận này rồi.';
        } else if (!victim) {
          descEl.textContent = 'Đêm nay không có nạn nhân hợp lệ để nguyền (Sói chưa cắn ai hoặc đã được Bảo vệ).';
        } else {
          descEl.textContent = `Nạn nhân bị cắn đêm nay là ${victim.name}. Dùng quyền nguyền (1 lần/trận) để biến họ thành Ma Sói?`;
        }

        const row = document.createElement('div');
        row.className = 'ww-action-targets';
        if (!cs.cursedUsed && victim) {
          const curseBtn = document.createElement('button');
          curseBtn.type = 'button';
          curseBtn.className = 'btn btn-sm btn-danger';
          curseBtn.textContent = `🩸 Nguyền ${victim.name} thành Ma Sói`;
          curseBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { decision: 'CURSE' }));
          row.appendChild(curseBtn);
        }
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'btn btn-sm btn-ghost';
        skipBtn.textContent = 'Bỏ qua';
        skipBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { decision: 'SKIP' }));
        row.appendChild(skipBtn);
        controlsEl.appendChild(row);
      } else {
        descEl.textContent = 'Cả làng đang ngủ... Quản trò đang gọi Sói Nguyền.';
      }
      return;
    }

    if (phase === 'WW_NIGHT_WOLF_SEER') {
      titleEl.textContent = `🌙 Đêm ${state.nightNumber} — 👁️ Gọi Sói Tiên Tri`;
      const ws = nv.wolfSeerSection;
      if (ws && !ws.done) {
        if (ws.result) {
          descEl.textContent = 'Kết quả soi chính xác chức năng đêm nay:';
          const box = document.createElement('div');
          box.className = 'ww-inspect-result';
          box.innerHTML = `<strong>${escapeHtml(ws.result.targetName)}</strong> là <strong>${ws.result.roleIcon} ${escapeHtml(ws.result.roleName)}</strong>`;
          controlsEl.appendChild(box);
          const doneBtn = document.createElement('button');
          doneBtn.type = 'button';
          doneBtn.className = 'btn btn-sm btn-primary';
          doneBtn.textContent = 'Xong lượt';
          doneBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { done: true }));
          controlsEl.appendChild(doneBtn);
        } else {
          descEl.textContent = 'Chọn 1 người (không thuộc phe Sói) để soi chính xác vai trò của họ:';
          const wolfIds = new Set((myState.wolfTeammates || []).map((m) => m.id));
          const grid = document.createElement('div');
          grid.className = 'ww-action-targets';
          alivePlayers.forEach((p) => {
            if (wolfIds.has(p.id)) return;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn btn-sm btn-secondary';
            btn.textContent = p.name;
            btn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { targetId: p.id }));
            grid.appendChild(btn);
          });
          const skipBtn = document.createElement('button');
          skipBtn.type = 'button';
          skipBtn.className = 'btn btn-sm btn-ghost';
          skipBtn.textContent = 'Bỏ qua';
          skipBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { skip: true }));
          grid.appendChild(skipBtn);
          controlsEl.appendChild(grid);
        }
      } else {
        descEl.textContent = 'Cả làng đang ngủ... Quản trò đang gọi Sói Tiên Tri.';
      }
      return;
    }

    if (phase === 'WW_NIGHT_SEER') {
      titleEl.textContent = `🌙 Đêm ${state.nightNumber} — 🔮 Gọi Tiên tri`;
      const ss = nv.seerSection;
      if (ss && !ss.done) {
        if (ss.result) {
          descEl.textContent = 'Kết quả soi phe đêm nay:';
          const box = document.createElement('div');
          box.className = `ww-inspect-result ${ss.result.teamResult === 'WOLF' ? 'is-wolf' : 'is-village'}`;
          box.innerHTML = `<strong>${escapeHtml(ss.result.targetName)}</strong> thuộc <strong>${escapeHtml(ss.result.teamLabel)}</strong>`;
          controlsEl.appendChild(box);
          const doneBtn = document.createElement('button');
          doneBtn.type = 'button';
          doneBtn.className = 'btn btn-sm btn-primary';
          doneBtn.textContent = 'Xong lượt';
          doneBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { done: true }));
          controlsEl.appendChild(doneBtn);
        } else {
          descEl.textContent = 'Chọn 1 người để soi (chỉ biết Phe Dân hay Phe Sói):';
          const grid = document.createElement('div');
          grid.className = 'ww-action-targets';
          alivePlayers.forEach((p) => {
            if (p.isSelf) return;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn btn-sm btn-secondary';
            btn.textContent = p.name;
            btn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { targetId: p.id }));
            grid.appendChild(btn);
          });
          const skipBtn = document.createElement('button');
          skipBtn.type = 'button';
          skipBtn.className = 'btn btn-sm btn-ghost';
          skipBtn.textContent = 'Bỏ qua';
          skipBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { skip: true }));
          grid.appendChild(skipBtn);
          controlsEl.appendChild(grid);
        }
      } else {
        descEl.textContent = 'Cả làng đang ngủ... Quản trò đang gọi Tiên tri.';
      }
      return;
    }

    if (phase === 'WW_NIGHT_WITCH') {
      titleEl.textContent = `🌙 Đêm ${state.nightNumber} — 🧪 Gọi Phù thủy`;
      const ws = nv.witchSection;
      if (ws && !ws.done) {
        const victim = ws.victimId ? getPlayerById(state, ws.victimId) : null;
        descEl.textContent = 'Bạn được phép dùng cả bình Cứu và bình Độc trong cùng 1 đêm.';

        const box = document.createElement('div');
        box.className = 'ww-witch-box';

        const saveBlock = document.createElement('div');
        saveBlock.className = 'ww-witch-row';
        if (ws.savePotionLeft) {
          if (victim) {
            const saveBtn = document.createElement('button');
            saveBtn.type = 'button';
            saveBtn.className = `btn btn-sm ${witchSaveSelected ? 'btn-success' : 'btn-secondary'}`;
            saveBtn.textContent = witchSaveSelected
              ? `💚 Đang chọn CỨU ${victim.name} (Bấm để hủy)`
              : `💚 Dùng bình Cứu cho ${victim.name}${victim.isSelf ? ' (Chính bạn!)' : ''}`;
            saveBtn.addEventListener('click', () => {
              witchSaveSelected = !witchSaveSelected;
              renderModeratorBanner(state);
            });
            saveBlock.appendChild(saveBtn);
          } else {
            saveBlock.innerHTML = '<span class="hint">💚 Bình Cứu (còn 1): Đêm nay không có ai bị Sói cắn.</span>';
          }
        } else {
          saveBlock.innerHTML = '<span class="hint">💚 Bình Cứu: Đã sử dụng hết.</span>';
        }
        box.appendChild(saveBlock);

        const poisonBlock = document.createElement('div');
        poisonBlock.className = 'ww-witch-row';
        if (ws.poisonPotionLeft) {
          const label = document.createElement('div');
          label.className = 'ww-witch-label';
          label.textContent = '☠️ Bình Độc (còn 1) — Chọn người muốn giết (hoặc không dùng):';
          poisonBlock.appendChild(label);

          const pGrid = document.createElement('div');
          pGrid.className = 'ww-action-targets';
          const noneBtn = document.createElement('button');
          noneBtn.type = 'button';
          noneBtn.className = `btn btn-xs ${!witchPoisonSelected ? 'btn-primary' : 'btn-ghost'}`;
          noneBtn.textContent = 'Không dùng bình Độc';
          noneBtn.addEventListener('click', () => {
            witchPoisonSelected = '';
            renderModeratorBanner(state);
          });
          pGrid.appendChild(noneBtn);

          alivePlayers.forEach((p) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `btn btn-xs ${witchPoisonSelected === p.id ? 'btn-danger' : 'btn-secondary'}`;
            btn.textContent = `☠️ ${p.name}${p.isSelf ? ' (Bạn)' : ''}`;
            btn.addEventListener('click', () => {
              witchPoisonSelected = witchPoisonSelected === p.id ? '' : p.id;
              renderModeratorBanner(state);
            });
            pGrid.appendChild(btn);
          });
          poisonBlock.appendChild(pGrid);
        } else {
          poisonBlock.innerHTML = '<span class="hint">☠️ Bình Độc: Đã sử dụng hết.</span>';
        }
        box.appendChild(poisonBlock);

        const confirmBtn = document.createElement('button');
        confirmBtn.type = 'button';
        confirmBtn.className = 'btn btn-sm btn-primary';
        confirmBtn.textContent = 'Xác nhận lượt Phù thủy';
        confirmBtn.addEventListener('click', () => {
          ctx.emitAck('ww:nightAction', {
            save: Boolean(witchSaveSelected && victim && ws.savePotionLeft),
            poisonTargetId: witchPoisonSelected || null,
          });
        });
        box.appendChild(confirmBtn);
        controlsEl.appendChild(box);
      } else {
        descEl.textContent = 'Cả làng đang ngủ... Quản trò đang gọi Phù thủy.';
      }
      return;
    }

    if (phase === 'WW_NIGHT_MUTE_WITCH') {
      titleEl.textContent = `🌙 Đêm ${state.nightNumber} — 🤐 Gọi Phù thủy câm`;
      const ms = nv.muteSection;
      if (ms && !ms.done) {
        descEl.textContent = 'Chọn 1 người sẽ bị khóa miệng suốt ngày hôm sau (không chọn cùng 1 người 2 đêm liên tiếp).';
        const grid = document.createElement('div');
        grid.className = 'ww-action-targets';
        alivePlayers.forEach((p) => {
          const isLast = ms.lastMutedId === p.id;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn btn-sm btn-secondary';
          btn.disabled = isLast;
          btn.textContent = `${p.name}${isLast ? ' — Đêm trước' : ''}`;
          btn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { targetId: p.id }));
          grid.appendChild(btn);
        });
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'btn btn-sm btn-ghost';
        skipBtn.textContent = 'Bỏ qua';
        skipBtn.addEventListener('click', () => ctx.emitAck('ww:nightAction', { skip: true }));
        grid.appendChild(skipBtn);
        controlsEl.appendChild(grid);
      } else {
        descEl.textContent = 'Cả làng đang ngủ... Quản trò đang gọi Phù thủy câm.';
      }
      return;
    }

    if (phase === 'WW_HUNTER_SHOT') {
      const hunter = getPlayerById(state, state.activeHunterId);
      titleEl.textContent = '🎯 Thợ săn nổ súng!';
      if (state.activeHunterId === state.myPlayerId) {
        descEl.textContent = 'Bạn đã ngã xuống! Chọn 1 người còn sống để kéo theo cùng mình (30s):';
        const grid = document.createElement('div');
        grid.className = 'ww-action-targets';
        alivePlayers.forEach((p) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn btn-sm btn-danger';
          btn.textContent = `🎯 Bắn ${p.name}`;
          btn.addEventListener('click', () => ctx.emitAck('ww:hunterShoot', { targetId: p.id }));
          grid.appendChild(btn);
        });
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'btn btn-sm btn-ghost';
        skipBtn.textContent = 'Không bắn ai';
        skipBtn.addEventListener('click', () => ctx.emitAck('ww:hunterShoot', { targetId: 'SKIP' }));
        grid.appendChild(skipBtn);
        controlsEl.appendChild(grid);
      } else {
        descEl.textContent = `Thợ săn ${hunter ? hunter.name : ''} đang ngắm bắn mục tiêu cuối cùng...`;
      }
      return;
    }

    if (phase === 'WW_DAY_DISCUSSION') {
      titleEl.textContent = `☀️ Ngày ${state.dayNumber} — Thảo luận (5 phút)`;
      const muteNote = myState.isMuted
        ? '🤐 BẠN ĐANG BỊ KHÓA MIỆNG HÔM NAY (không thể chat Làng, vẫn được bỏ phiếu).'
        : 'Trao đổi để tìm Ma Sói! Khi trên 50% người sống bấm "Dừng thảo luận", làng sẽ bỏ phiếu ngay.';
      descEl.textContent = muteNote;

      const wrap = document.createElement('div');
      wrap.className = 'ww-discussion-box';
      const pct = state.aliveCount > 0 ? Math.min(100, (dv.stopVotes.length / dv.stopNeeded) * 100) : 0;
      wrap.innerHTML = `
        <div class="ww-stop-meta">
          <span>Đồng ý dừng thảo luận: <strong>${dv.stopVotes.length} / ${state.aliveCount}</strong></span>
          <span class="hint">Cần <strong>${dv.stopNeeded}</strong> người (&gt; 50%)</span>
        </div>
        <div class="timer-track"><div class="timer-bar ww-stop-bar" style="width:${pct}%"></div></div>
      `;

      if (me && me.alive) {
        const stopBtn = document.createElement('button');
        stopBtn.type = 'button';
        stopBtn.className = `btn btn-sm ${dv.iVotedStop ? 'btn-success' : 'btn-warning'}`;
        stopBtn.textContent = dv.iVotedStop
          ? '✅ Đã đồng ý dừng thảo luận (Bấm để hủy)'
          : '⏹️ Dừng thảo luận — Chuyển sang bỏ phiếu';
        stopBtn.addEventListener('click', () => ctx.emitAck('ww:toggleStopDiscussion', {}));
        wrap.appendChild(stopBtn);
      }
      controlsEl.appendChild(wrap);
      return;
    }

    if (phase === 'WW_DAY_VOTE') {
      titleEl.textContent = `☀️ Ngày ${state.dayNumber} — 🗳️ Bỏ phiếu treo cổ`;
      if (me && me.alive) {
        const lockedIds = dv.dayVoteLockedIds || [];
        const iLocked = Boolean(dv.iLockedDayVote);
        const majorityNeeded = dv.dayVoteMajorityNeeded || Math.floor(state.aliveCount / 2) + 1;

        descEl.textContent =
          'Chọn 1 người (hoặc Bỏ qua) rồi bấm nút "Đồng ý bỏ phiếu" để chốt. Khi có >50% người sống chốt cùng 1 lựa chọn hoặc tất cả đã chốt sẽ qua lượt ngay.';

        const grid = document.createElement('div');
        grid.className = 'ww-action-targets';
        alivePlayers.forEach((p) => {
          if (p.isSelf) return;
          const count = dv.voteCounts[p.id] || 0;
          const isMine = dv.myDayVote === p.id;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.disabled = iLocked;
          btn.className = `btn btn-sm ${isMine ? 'btn-danger' : 'btn-secondary'}`;
          btn.textContent = `${p.name}${count ? ` (${count} phiếu)` : ''}`;
          btn.addEventListener('click', () =>
            ctx.emitAck('ww:dayVote', { targetId: p.id, lock: false }),
          );
          grid.appendChild(btn);
        });

        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.disabled = iLocked;
        skipBtn.className = `btn btn-sm ${dv.myDayVote === 'SKIP' ? 'btn-primary' : 'btn-ghost'}`;
        skipBtn.textContent = `⏭️ Bỏ qua${dv.skipVotesCount ? ` (${dv.skipVotesCount})` : ''}`;
        skipBtn.addEventListener('click', () =>
          ctx.emitAck('ww:dayVote', { targetId: 'SKIP', lock: false }),
        );
        grid.appendChild(skipBtn);
        controlsEl.appendChild(grid);

        // Confirm / Lock vote row
        const confirmRow = document.createElement('div');
        confirmRow.className = 'ww-vote-confirm-row';

        const confirmBtn = document.createElement('button');
        confirmBtn.type = 'button';
        const selectedTarget = dv.myDayVote ? getPlayerById(state, dv.myDayVote) : null;
        const selectedLabel =
          dv.myDayVote === 'SKIP' ? 'Bỏ qua' : selectedTarget ? selectedTarget.name : '';

        if (iLocked) {
          confirmBtn.className = 'btn btn-sm btn-success';
          confirmBtn.disabled = true;
          confirmBtn.textContent = `🔒 Đã chốt phiếu: ${selectedLabel}`;
        } else if (dv.myDayVote === 'SKIP') {
          confirmBtn.className = 'btn btn-sm btn-primary';
          confirmBtn.textContent = '✅ Xác nhận Bỏ qua';
          confirmBtn.addEventListener('click', () =>
            ctx.emitAck('ww:dayVote', { targetId: 'SKIP', lock: true }),
          );
        } else if (dv.myDayVote && selectedTarget) {
          confirmBtn.className = 'btn btn-sm btn-success';
          confirmBtn.textContent = `✅ Đồng ý bỏ phiếu ${selectedTarget.name}`;
          confirmBtn.addEventListener('click', () =>
            ctx.emitAck('ww:dayVote', { targetId: dv.myDayVote, lock: true }),
          );
        } else {
          confirmBtn.className = 'btn btn-sm btn-ghost';
          confirmBtn.disabled = true;
          confirmBtn.textContent = 'Chọn 1 người hoặc Bỏ qua để chốt phiếu';
        }
        confirmRow.appendChild(confirmBtn);

        const progressHint = document.createElement('span');
        progressHint.className = 'hint';
        progressHint.textContent = `Đã chốt: ${lockedIds.length}/${state.aliveCount} người sống (Đủ ${majorityNeeded} phiếu chốt cùng lựa chọn >50% sẽ qua lượt ngay)`;
        confirmRow.appendChild(progressHint);

        controlsEl.appendChild(confirmRow);
      } else {
        descEl.textContent = 'Bạn đã chết — đang chờ những người còn sống bỏ phiếu treo cổ.';
      }
      return;
    }

    if (phase === 'GAME_OVER') {
      titleEl.textContent = '🏆 Ván đấu kết thúc!';
      descEl.textContent = state.winReason || 'Trò chơi đã kết thúc.';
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

  function renderSelfPanel(state) {
    const me = getPlayerById(state, state.myPlayerId);
    const ms = state.myState;
    if (!me || !ms) return;

    const rDef = WW_ROLES[ms.role] || {
      name: ms.role,
      icon: '🎭',
      team: 'VILLAGE',
      color: '#64748b',
      shortDesc: '',
    };
    document.getElementById('ww-self-name').textContent = `${me.name}${ms.alive ? '' : ' (Đã chết)'}`;

    const statusBadge = document.getElementById('ww-self-status-badge');
    if (!ms.alive) {
      statusBadge.className = 'badge badge-offline';
      statusBadge.textContent = '💀 Đã chết';
    } else if (ms.isMuted) {
      statusBadge.className = 'badge badge-muted';
      statusBadge.textContent = '🤐 Đang bị câm';
    } else {
      statusBadge.className = 'badge badge-alive';
      statusBadge.textContent = 'Còn sống';
    }

    const cardEl = document.getElementById('ww-self-role-card');
    cardEl.style.borderColor = roleCardHidden ? '#475569' : rDef.color;
    if (roleCardHidden) {
      cardEl.innerHTML =
        '<div class="ww-secret-hidden">🙈 Thẻ vai trò đang được ẩn (Bấm nút trên để hiện lại)</div>';
    } else {
      const extras = [];
      if (ms.wasConverted) extras.push('🩸 Bạn đã bị Sói Nguyền biến thành Ma Sói!');
      if (ms.role === 'WITCH') {
        extras.push(`💚 Bình Cứu: ${ms.savePotionLeft ? 'Còn 1' : 'Đã dùng'}`);
        extras.push(`☠️ Bình Độc: ${ms.poisonPotionLeft ? 'Còn 1' : 'Đã dùng'}`);
      }
      if (ms.role === 'CURSED_WOLF') {
        extras.push(`🩸 Quyền Nguyền: ${ms.cursedUsed ? 'Đã dùng' : 'Còn 1 lần'}`);
      }
      cardEl.innerHTML = `
        <div class="ww-role-card-head">
          <span class="ww-role-card-title" style="color:${rDef.color}">${rDef.icon} ${escapeHtml(rDef.name)}</span>
          <span class="ww-team-pill team-${rDef.team}">${teamLabel(rDef.team)}</span>
        </div>
        <div class="role-card-desc">${escapeHtml(rDef.shortDesc)}</div>
        ${extras.length ? `<div class="ww-self-extras">${extras.map((t) => `<span>${escapeHtml(t)}</span>`).join('')}</div>` : ''}
      `;
    }

    const matesBox = document.getElementById('ww-wolf-mates-box');
    if (ms.wolfTeammates && ms.wolfTeammates.length > 0 && !roleCardHidden) {
      matesBox.classList.remove('hidden');
      matesBox.innerHTML = `
        <strong>🐺 Đồng đội Phe Sói:</strong>
        <div class="ww-mates-list">
          ${ms.wolfTeammates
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

    const noticeBox = document.getElementById('ww-wolf-notice-box');
    const noticeText = state.nightView && state.nightView.wolfSection && state.nightView.wolfSection.wolfOutcomeNotice;
    if (noticeText) {
      noticeBox.textContent = noticeText;
      noticeBox.classList.remove('hidden');
    } else {
      noticeBox.classList.add('hidden');
    }

    const histBox = document.getElementById('ww-inspect-history');
    if (ms.inspectHistory && ms.inspectHistory.length > 0 && !roleCardHidden) {
      histBox.classList.remove('hidden');
      histBox.innerHTML = `
        <strong>🔍 Nhật ký soi của bạn:</strong>
        <ul>
          ${ms.inspectHistory
            .map((h) =>
              h.roleName
                ? `<li>Đêm ${h.night}: <strong>${escapeHtml(h.targetName)}</strong> → ${h.roleIcon} ${escapeHtml(h.roleName)}</li>`
                : `<li>Đêm ${h.night}: <strong>${escapeHtml(h.targetName)}</strong> → ${escapeHtml(h.teamLabel)}</li>`,
            )
            .join('')}
        </ul>
      `;
    } else {
      histBox.classList.add('hidden');
    }
  }

  function renderPlayersGrid(state) {
    const grid = document.getElementById('ww-players-grid');
    grid.innerHTML = '';

    const lockedSet = new Set((state.dayView && state.dayView.dayVoteLockedIds) || []);

    state.players.forEach((p) => {
      const card = document.createElement('div');
      card.className = `opp-card ww-player-card${p.alive ? '' : ' dead'}${p.isSelf ? ' is-self' : ''}${p.id === state.activeHunterId ? ' active-turn' : ''}`;

      const roleInfo = p.role ? WW_ROLES[p.role] : null;
      const roleBadge = roleInfo
        ? `<span class="ww-player-role-badge team-${roleInfo.team}">${roleInfo.icon} ${escapeHtml(roleInfo.name)}</span>`
        : `<span class="ww-player-role-badge hidden-role">❓ Ẩn vai</span>`;

      const voteTarget = p.dayVoteTargetId
        ? p.dayVoteTargetId === 'SKIP'
          ? 'Bỏ qua'
          : (getPlayerById(state, p.dayVoteTargetId) || {}).name || ''
        : '';

      card.innerHTML = `
        <div class="opp-top">
          <span class="opp-name">${escapeHtml(p.name)}${p.isSelf ? ' (Bạn)' : ''}${!p.connected ? ' (Mất mạng)' : ''}</span>
          ${p.isMuted ? '<span class="badge badge-muted">🤐 Câm</span>' : ''}
        </div>
        <div class="opp-meta">
          <span>${p.alive ? '🟢 Còn sống' : '💀 Đã chết'}</span>
          ${p.dayVotesReceived > 0 ? `<span class="ww-vote-count">🗳️ ${p.dayVotesReceived} phiếu</span>` : ''}
        </div>
        <div class="ww-player-card-foot">
          ${roleBadge}
          ${voteTarget && state.phase === 'WW_DAY_VOTE' ? `<span class="hint">${lockedSet.has(p.id) ? '🔒' : '⏳'} ${escapeHtml(voteTarget)}</span>` : ''}
        </div>
      `;
      grid.appendChild(card);
    });
  }

  function getAvailableChatMessages(state, channel) {
    if (!state || !state.chat) return [];
    return state.chat[channel] || [];
  }

  function updateChatUnreadBadge(state) {
    if (!state || !state.chat) return;
    if (state.code !== lastRoomCode) {
      lastRoomCode = state.code;
      seenChatCounts = { village: 0, wolves: 0, dead: 0 };
    }
    const curCounts = {
      village: (state.chat.village || []).length,
      wolves: (state.chat.wolves || []).length,
      dead: (state.chat.dead || []).length,
    };
    if (chatOpen) {
      seenChatCounts[activeChatChannel] = curCounts[activeChatChannel];
    }
    const unread =
      Math.max(0, curCounts.village - seenChatCounts.village) +
      Math.max(0, curCounts.wolves - seenChatCounts.wolves) +
      Math.max(0, curCounts.dead - seenChatCounts.dead);

    const badge = document.getElementById('ww-chat-badge');
    if (badge) {
      badge.textContent = unread > 9 ? '9+' : String(unread);
      badge.classList.toggle('hidden', unread === 0);
    }
  }

  function renderChatDrawer(state) {
    const drawer = document.getElementById('chat-drawer');
    if (!state || state.gameType !== 'werewolf' || state.phase === 'LOBBY') {
      chatOpen = false;
      drawer.classList.add('hidden');
      return;
    }

    updateChatUnreadBadge(state);
    if (!chatOpen) return;

    const hasWolves = Array.isArray(state.chat.wolves);
    const hasDead = Array.isArray(state.chat.dead);
    if (activeChatChannel === 'wolves' && !hasWolves) activeChatChannel = 'village';
    if (activeChatChannel === 'dead' && !hasDead) activeChatChannel = 'village';

    seenChatCounts[activeChatChannel] = getAvailableChatMessages(state, activeChatChannel).length;
    updateChatUnreadBadge(state);

    const tabsEl = document.getElementById('chat-tabs');
    tabsEl.querySelectorAll('button[data-channel]').forEach((btn) => {
      const ch = btn.dataset.channel;
      const visible = ch === 'village' || (ch === 'wolves' && hasWolves) || (ch === 'dead' && hasDead);
      btn.classList.toggle('hidden', !visible);
      btn.classList.toggle('active', ch === activeChatChannel);
    });

    const msgList = document.getElementById('chat-messages');
    const msgs = getAvailableChatMessages(state, activeChatChannel);
    msgList.innerHTML = '';
    if (msgs.length === 0) {
      msgList.innerHTML = '<div class="hint chat-empty">Chưa có tin nhắn nào ở kênh này.</div>';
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
    const lockEl = document.getElementById('chat-lock-note');
    const inputEl = document.getElementById('chat-input');
    const sendBtn = document.getElementById('chat-send-btn');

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
    document.getElementById('ww-room-code').textContent = state.code;
    const phasePill = document.getElementById('ww-phase-pill');
    if (state.phase === 'GAME_OVER') {
      phasePill.textContent = '🏆 Kết thúc';
    } else if (state.phase.startsWith('WW_NIGHT_')) {
      phasePill.textContent = `🌙 Đêm ${state.nightNumber}`;
    } else if (state.phase === 'WW_ROLE_REVEAL') {
      phasePill.textContent = '🎭 Nhận vai';
    } else {
      phasePill.textContent = `☀️ Ngày ${state.dayNumber}`;
    }
    document.getElementById('ww-alive-pill').textContent = `👥 Sống: ${state.aliveCount}/${state.players.length}`;

    renderModeratorBanner(state);
    renderSelfPanel(state);
    renderPlayersGrid(state);

    const logList = document.getElementById('ww-log-list');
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
    const timerText = document.getElementById('ww-timer-text');
    const timerBar = document.getElementById('ww-timer-bar');
    if (timerText && !timerText.classList.contains('hidden')) {
      timerText.textContent = `${secs}s`;
    }
    if (timerBar) {
      const pct = Math.max(0, Math.min(100, (remainingMs / Math.max(1000, timerTotalMs)) * 100));
      timerBar.style.width = `${pct}%`;
    }
  }

  function getNoteRoles() {
    return WW_ROLE_LIST.map((id) => ({
      id,
      label: `${WW_ROLES[id].icon} ${WW_ROLES[id].name}`,
    }));
  }

  window.GameRegistry.register({
    id: 'werewolf',
    name: 'Ma Sói',
    icon: '🐺',
    minPlayers: 5,
    maxPlayers: 10,
    viewId: 'view-werewolf',
    lobbyContainerId: 'lobby-config-werewolf',
    rulesContentId: 'rules-content-werewolf',
    rulesTabLabel: '🐺 Ma Sói (11 Nhân vật)',
    phaseDurationsMs: WW_PHASE_DURATIONS_MS,
    init,
    renderLobby,
    getStartStatus,
    renderGame,
    updateTimers,
    getNoteRoles,
  });
})();
