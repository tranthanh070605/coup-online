(() => {
  'use strict';

  const { escapeHtml } = window.GameRegistry;

  const ROLES = {
    DUKE: { id: 'DUKE', name: 'Công tước', color: '#a855f7', shortDesc: 'Thu thuế +3 xu; Chặn Viện trợ.' },
    ASSASSIN: { id: 'ASSASSIN', name: 'Sát thủ', color: '#ef4444', shortDesc: 'Trả 3 xu để ám sát 1 lá.' },
    CAPTAIN: { id: 'CAPTAIN', name: 'Đại úy', color: '#3b82f6', shortDesc: 'Cướp tối đa 2 xu; Chặn cướp.' },
    AMBASSADOR: { id: 'AMBASSADOR', name: 'Đại sứ', color: '#10b981', shortDesc: 'Rút 2 lá đổi bài; Chặn cướp.' },
    CONTESSA: { id: 'CONTESSA', name: 'Bá tước', color: '#f59e0b', shortDesc: 'Chặn Ám sát nhắm vào mình.' },
    INQUISITOR: { id: 'INQUISITOR', name: 'Thanh tra', color: '#06b6d4', shortDesc: 'Đổi 1 lá / Kiểm tra bài đối thủ; Chặn cướp.' },
  };

  const FACTIONS = {
    LOYALIST: { id: 'LOYALIST', name: 'Trung thành' },
    REFORMIST: { id: 'REFORMIST', name: 'Cải cách' },
  };

  const ACTION_META = {
    INCOME: { title: 'Thu nhập', sub: '+1 xu (an toàn)' },
    FOREIGN_AID: { title: 'Viện trợ', sub: '+2 xu (Công tước chặn)' },
    COUP: { title: 'Đảo chính', sub: '-7 xu, ép lật 1 lá' },
    TAX: { title: 'Thu thuế', sub: 'Công tước: +3 xu' },
    ASSASSINATE: { title: 'Ám sát', sub: 'Sát thủ: -3 xu, giết 1 lá' },
    STEAL: { title: 'Cướp xu', sub: 'Đại úy: +2 xu' },
    EXCHANGE_AMBASSADOR: { title: 'Đổi bài (Đại sứ)', sub: 'Rút 2 lá từ chồng bài' },
    EXCHANGE_INQUISITOR: { title: 'Đổi bài (Thanh tra)', sub: 'Rút 1 lá từ chồng bài' },
    EXAMINE: { title: 'Kiểm tra (Thanh tra)', sub: 'Soi & giữ / đổi / tráo bài' },
    CONVERT_SELF: { title: 'Tự đổi phe', sub: '-1 xu vào Quỹ dự trữ' },
    CONVERT_OTHER: { title: 'Ép đổi phe', sub: '-2 xu vào Quỹ dự trữ' },
    EMBEZZLE: { title: 'Tham nhũng', sub: 'Lấy hết Quỹ (khai không có Duke)' },
  };

  const PHASE_DURATIONS_MS = {
    FIRST_PLAYER_PICK: 15000,
    FIRST_PLAYER_RESULT: 4500,
    WAITING_ACTION: 30000,
    REACTION_CHALLENGE: 7000,
    REACTION_BLOCK: 7000,
    RESOLVE_LOSE_CARD: 15000,
    RESOLVE_EXCHANGE: 15000,
    RESOLVE_EXAMINE_PICK: 15000,
    RESOLVE_EXAMINE_DECIDE: 15000,
  };

  let selectedExchangeIndices = [];
  let pendingSwapMode = false;
  let ctx = null;

  const el = {
    cfgDeckSummary: document.getElementById('cfg-deck-summary'),
    cfgCopiesGroup: document.getElementById('cfg-copies-group'),
    recTag3: document.getElementById('rec-tag-3'),
    recTag4: document.getElementById('rec-tag-4'),
    cfgCopiesNote: document.getElementById('cfg-copies-note'),
    btnUseRecommended: document.getElementById('btn-use-recommended'),
    cfgRolemodeGroup: document.getElementById('cfg-rolemode-group'),
    cfgReformationGroup: document.getElementById('cfg-reformation-group'),

    gameRoomCode: document.getElementById('game-room-code'),
    gameDeckCount: document.getElementById('game-deck-count'),
    gameTreasuryPill: document.getElementById('game-treasury-pill'),
    gameTreasury: document.getElementById('game-treasury'),

    reactionBanner: document.getElementById('reaction-banner'),
    reactionTitle: document.getElementById('reaction-title'),
    reactionTimerText: document.getElementById('reaction-timer-text'),
    reactionTimerBar: document.getElementById('reaction-timer-bar'),
    reactionDesc: document.getElementById('reaction-desc'),
    reactionControls: document.getElementById('reaction-controls'),

    turnBanner: document.getElementById('turn-banner'),
    factionLockHint: document.getElementById('faction-lock-hint'),
    opponentsGrid: document.getElementById('opponents-grid'),
    selfName: document.getElementById('self-name'),
    selfFactionBadge: document.getElementById('self-faction-badge'),
    selfCoins: document.getElementById('self-coins'),
    selfCards: document.getElementById('self-cards'),
    mandatoryCoupAlert: document.getElementById('mandatory-coup-alert'),
    actionsGrid: document.getElementById('actions-grid'),
    actionLogList: document.getElementById('action-log-list'),

    modalTarget: document.getElementById('modal-target'),
    targetModalTitle: document.getElementById('target-modal-title'),
    targetModalSubtitle: document.getElementById('target-modal-subtitle'),
    targetList: document.getElementById('target-list'),
    btnCancelTarget: document.getElementById('btn-cancel-target'),
  };

  function getPlayerById(state, id) {
    return state ? state.players.find((p) => p.id === id) : null;
  }

  function roleLabel(roleId) {
    if (roleId === 'NO_DUKE') return 'KHÔNG có Công tước';
    return ROLES[roleId] ? ROLES[roleId].name : roleId;
  }

  function formatFactionBadge(factionId) {
    if (!factionId || !FACTIONS[factionId]) return '';
    return `<span class="faction-badge faction-${factionId}">${FACTIONS[factionId].name}</span>`;
  }

  function openTargetModal(state, actionId, validTargetIds) {
    const meta = ACTION_META[actionId];
    el.targetModalTitle.textContent = `Chọn mục tiêu: ${meta ? meta.title : actionId}`;
    el.targetModalSubtitle.textContent =
      actionId === 'CONVERT_OTHER'
        ? 'Trả 2 xu vào Quỹ dự trữ để ép đổi phe người chơi này.'
        : 'Chỉ hiển thị các mục tiêu hợp lệ theo luật hiện hành.';

    el.targetList.innerHTML = '';
    validTargetIds.forEach((tid) => {
      const target = getPlayerById(state, tid);
      if (!target) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'target-btn';
      btn.innerHTML = `
        <span>${escapeHtml(target.name)} ${formatFactionBadge(target.faction)}</span>
        <span>🪙 ${target.coins} xu</span>
      `;
      btn.addEventListener('click', () => {
        el.modalTarget.classList.add('hidden');
        ctx.emitAck('game:action', { actionId, targetId: tid });
      });
      el.targetList.appendChild(btn);
    });
    el.modalTarget.classList.remove('hidden');
  }

  function init(hostCtx) {
    ctx = hostCtx;

    el.cfgCopiesGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-copies]');
      const st = ctx.getState();
      if (!btn || !st || st.hostId !== st.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { copiesPerRole: Number(btn.dataset.copies) });
    });

    el.btnUseRecommended.addEventListener('click', () => {
      const st = ctx.getState();
      if (!st || st.hostId !== st.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { useRecommended: true });
    });

    el.cfgRolemodeGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-rolemode]');
      const st = ctx.getState();
      if (!btn || !st || st.hostId !== st.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { roleMode: Number(btn.dataset.rolemode) });
    });

    el.cfgReformationGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-reformation]');
      const st = ctx.getState();
      if (!btn || !st || st.hostId !== st.myPlayerId) return;
      ctx.emitAck('lobby:updateConfig', { reformation: btn.dataset.reformation === 'true' });
    });

    el.btnCancelTarget.addEventListener('click', () => {
      el.modalTarget.classList.add('hidden');
    });
  }

  function renderLobby(state, isHost) {
    const cfg = state.config || (state.lobbyConfigs && state.lobbyConfigs.coup);
    if (!cfg) return;

    el.cfgDeckSummary.textContent = `${cfg.totalDeckSize} lá (${cfg.copiesPerRole} lá/nhân vật)`;
    el.recTag3.classList.toggle('visible', cfg.recommendedCopies === 3);
    el.recTag4.classList.toggle('visible', cfg.recommendedCopies === 4);
    el.btnUseRecommended.classList.toggle('hidden', !isHost || !cfg.manualCopies);

    el.cfgCopiesNote.textContent = cfg.manualCopies
      ? `Đang chỉnh tay (${cfg.copiesPerRole} lá/nhân vật). Đề xuất hiện tại cho ${state.players.length} người là ${cfg.recommendedCopies} lá/nhân vật.`
      : `Tự động theo số người (${state.players.length} người → Đề xuất ${cfg.recommendedCopies} lá/nhân vật).`;

    el.cfgCopiesGroup.querySelectorAll('button').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.copies) === cfg.copiesPerRole);
      btn.disabled = !isHost;
    });

    el.cfgRolemodeGroup.querySelectorAll('button').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.rolemode) === cfg.roleMode);
      btn.disabled = !isHost;
    });

    el.cfgReformationGroup.querySelectorAll('button').forEach((btn) => {
      btn.classList.toggle('active', (btn.dataset.reformation === 'true') === cfg.reformation);
      btn.disabled = !isHost;
    });
  }

  function getStartStatus(state, isHost) {
    const count = state.players.length;
    if (!isHost) {
      return { canStart: false, label: 'Chờ chủ phòng bắt đầu game...' };
    }
    if (count < 2) {
      return { canStart: false, label: `Bắt đầu Coup (Cần đủ 2 người — hiện ${count}/2)` };
    }
    if (count > 8) {
      return {
        canStart: false,
        label: `Coup tối đa 8 người (hiện ${count} người — hãy chọn game khác)`,
      };
    }
    return { canStart: true, label: `Bắt đầu Coup (${count} người)` };
  }

  function renderReactionBanner(state) {
    const phase = state.phase;
    const p = state.pending;
    const isFpPhase = phase === 'FIRST_PLAYER_PICK' || phase === 'FIRST_PLAYER_RESULT';
    el.reactionBanner.classList.toggle('fp-banner', isFpPhase);

    if (isFpPhase && state.firstPlayerChallenge && window.FirstPlayerUI) {
      el.reactionBanner.classList.remove('hidden');
      window.FirstPlayerUI.renderChallengeControls({
        titleEl: el.reactionTitle,
        descEl: el.reactionDesc,
        controlsEl: el.reactionControls,
        challenge: state.firstPlayerChallenge,
        players: state.players,
        myPlayerId: state.myPlayerId,
        isHost: state.hostId === state.myPlayerId,
        roleLabel: 'người đi đầu tiên',
        onPick: (number) => ctx.emitAck('game:firstPlayerPick', { number }),
        onSkipResult: () => ctx.emitAck('game:firstPlayerSkipResult', {}),
      });
      return;
    }

    if (phase === 'LOBBY' || phase === 'WAITING_ACTION' || phase === 'GAME_OVER' || !p) {
      el.reactionBanner.classList.add('hidden');
      return;
    }

    el.reactionBanner.classList.remove('hidden');
    el.reactionControls.innerHTML = '';

    const actor = getPlayerById(state, p.actorId);
    const target = p.targetId ? getPlayerById(state, p.targetId) : null;
    const blocker = p.blockerId ? getPlayerById(state, p.blockerId) : null;

    if (phase === 'REACTION_CHALLENGE') {
      const isEligible = p.eligibleIds.includes(state.myPlayerId);
      const hasPassed = p.passedIds.includes(state.myPlayerId);

      if (p.type === 'ACTION') {
        el.reactionTitle.textContent = '⚔️ Cơ hội Thách thức!';
        let desc = `${actor ? actor.name : ''} tuyên bố ${p.actionName}${target ? ` nhắm vào ${target.name}` : ''} (khai: ${roleLabel(p.claimedRole)}).`;
        if (p.targetId === state.myPlayerId && isEligible && !hasPassed) {
          if (p.actionId === 'ASSASSINATE') {
            desc += ' (Muốn chặn bằng Bá tước hãy bấm Cho qua; nếu Thách thức thua sẽ mất ngay 2 lá và không được chặn.)';
          } else if (p.actionId === 'STEAL') {
            desc += ' (Muốn chặn Cướp hãy bấm Cho qua; nếu Thách thức thua sẽ không được chặn.)';
          }
        }
        el.reactionDesc.textContent = desc;
      } else {
        el.reactionTitle.textContent = '⚔️ Cơ hội Thách thức pha Chặn!';
        el.reactionDesc.textContent = `${blocker ? blocker.name : ''} tuyên bố dùng ${roleLabel(p.blockRole)} để CHẶN ${p.actionName}.`;
      }

      if (!isEligible) {
        el.reactionControls.innerHTML = '<span class="hint">Đang chờ những người chơi khác phản ứng...</span>';
      } else if (hasPassed) {
        el.reactionControls.innerHTML = `<span class="hint">Bạn đã Cho qua (${p.passedIds.length}/${p.eligibleIds.length}). Đang chờ người khác...</span>`;
      } else {
        const chalBtn = document.createElement('button');
        chalBtn.className = 'btn btn-danger';
        chalBtn.textContent = '⚔️ Thách thức (Bắt bài)';
        chalBtn.addEventListener('click', () => ctx.emitAck('game:challenge', {}));

        const passBtn = document.createElement('button');
        passBtn.className = 'btn btn-secondary';
        passBtn.textContent = `Cho qua (${p.passedIds.length}/${p.eligibleIds.length})`;
        passBtn.addEventListener('click', () => ctx.emitAck('game:pass', {}));

        el.reactionControls.appendChild(chalBtn);
        el.reactionControls.appendChild(passBtn);
      }
      return;
    }

    if (phase === 'REACTION_BLOCK') {
      const isEligible = p.eligibleIds.includes(state.myPlayerId);
      const hasPassed = p.passedIds.includes(state.myPlayerId);
      el.reactionTitle.textContent = '🛡️ Cơ hội Chặn hành động!';
      el.reactionDesc.textContent = `${actor ? actor.name : ''} thực hiện ${p.actionName}${target ? ` nhắm vào ${target.name}` : ''}.`;

      if (!isEligible) {
        el.reactionControls.innerHTML = '<span class="hint">Đang chờ người đủ điều kiện Chặn...</span>';
      } else if (hasPassed) {
        el.reactionControls.innerHTML = '<span class="hint">Bạn đã Cho qua.</span>';
      } else {
        const roles = p.validBlockRolesForMe || [];
        roles.forEach((rId) => {
          const btn = document.createElement('button');
          btn.className = 'btn btn-warning';
          btn.textContent = `🛡️ Chặn bằng ${roleLabel(rId)}`;
          btn.addEventListener('click', () => ctx.emitAck('game:block', { blockRole: rId }));
          el.reactionControls.appendChild(btn);
        });

        const passBtn = document.createElement('button');
        passBtn.className = 'btn btn-secondary';
        passBtn.textContent = 'Cho qua';
        passBtn.addEventListener('click', () => ctx.emitAck('game:pass', {}));
        el.reactionControls.appendChild(passBtn);
      }
      return;
    }

    if (phase === 'RESOLVE_LOSE_CARD' && p.loseCard) {
      const victim = getPlayerById(state, p.loseCard.playerId);
      el.reactionTitle.textContent = '💀 Chọn lá bài phải lật';
      el.reactionDesc.textContent = `${victim ? victim.name : ''} phải mất 1 lá (${p.loseCard.reason}).`;

      if (p.loseCard.playerId === state.myPlayerId) {
        const me = getPlayerById(state, state.myPlayerId);
        me.cards.forEach((c, idx) => {
          if (c.revealed) return;
          const btn = document.createElement('button');
          btn.className = 'btn btn-danger';
          btn.textContent = `Lật bỏ: ${roleLabel(c.role)}`;
          btn.addEventListener('click', () => ctx.emitAck('game:loseCard', { cardIndex: idx }));
          el.reactionControls.appendChild(btn);
        });
      } else {
        el.reactionControls.innerHTML = `<span class="hint">Đang chờ ${victim ? victim.name : 'người chơi'} chọn lá bài mất...</span>`;
      }
      return;
    }

    if (phase === 'RESOLVE_EXCHANGE' && p.exchange) {
      const owner = getPlayerById(state, p.exchange.playerId);
      el.reactionTitle.textContent = '🃏 Đổi bài với chồng bài';
      el.reactionDesc.textContent = `${owner ? owner.name : ''} đang chọn ${p.exchange.keepCount} lá để giữ lại.`;

      if (p.exchange.playerId === state.myPlayerId && Array.isArray(p.exchange.pool)) {
        const pool = p.exchange.pool;
        const keepCount = p.exchange.keepCount;

        const grid = document.createElement('div');
        grid.className = 'picker-grid';
        pool.forEach((rId, idx) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `pick-card-btn${selectedExchangeIndices.includes(idx) ? ' selected' : ''}`;
          btn.textContent = `${idx + 1}. ${roleLabel(rId)}`;
          btn.addEventListener('click', () => {
            if (selectedExchangeIndices.includes(idx)) {
              selectedExchangeIndices = selectedExchangeIndices.filter((i) => i !== idx);
            } else if (selectedExchangeIndices.length < keepCount) {
              selectedExchangeIndices.push(idx);
            } else {
              selectedExchangeIndices = [...selectedExchangeIndices.slice(1), idx];
            }
            renderReactionBanner(state);
          });
          grid.appendChild(btn);
        });
        el.reactionControls.appendChild(grid);

        const confirmBtn = document.createElement('button');
        confirmBtn.className = 'btn btn-success';
        confirmBtn.disabled = selectedExchangeIndices.length !== keepCount;
        confirmBtn.textContent = `Xác nhận giữ ${selectedExchangeIndices.length}/${keepCount} lá`;
        confirmBtn.addEventListener('click', () => {
          ctx.emitAck('game:exchange', { keptIndices: selectedExchangeIndices });
        });
        el.reactionControls.appendChild(confirmBtn);
      } else {
        el.reactionControls.innerHTML = `<span class="hint">Đang chờ ${owner ? owner.name : ''} chọn bài...</span>`;
      }
      return;
    }

    if (phase === 'RESOLVE_EXAMINE_PICK' && p.examine) {
      const exActor = getPlayerById(state, p.examine.actorId);
      const exTarget = getPlayerById(state, p.examine.targetId);
      el.reactionTitle.textContent = '🔍 Thanh tra kiểm tra bài';
      el.reactionDesc.textContent = `${exTarget ? exTarget.name : ''} chọn 1 lá bài úp đưa cho ${exActor ? exActor.name : ''} xem.`;

      if (p.examine.targetId === state.myPlayerId) {
        const me = getPlayerById(state, state.myPlayerId);
        me.cards.forEach((c, idx) => {
          if (c.revealed) return;
          const btn = document.createElement('button');
          btn.className = 'btn btn-primary';
          btn.textContent = `Đưa lá ${idx + 1}: ${roleLabel(c.role)}`;
          btn.addEventListener('click', () => ctx.emitAck('game:examinePick', { cardIndex: idx }));
          el.reactionControls.appendChild(btn);
        });
      } else {
        el.reactionControls.innerHTML = `<span class="hint">Đang chờ ${exTarget ? exTarget.name : ''} chọn lá bài đưa ra...</span>`;
      }
      return;
    }

    if (phase === 'RESOLVE_EXAMINE_DECIDE' && p.examine) {
      const exActor = getPlayerById(state, p.examine.actorId);
      const exTarget = getPlayerById(state, p.examine.targetId);
      el.reactionTitle.textContent = '👁️ Thanh tra ra quyết định';

      if (p.examine.actorId === state.myPlayerId) {
        const seenRole = p.examine.examinedRole;
        el.reactionDesc.innerHTML = `Lá bài của <strong>${escapeHtml(exTarget ? exTarget.name : '')}</strong> là: <strong style="color:${ROLES[seenRole]?.color || '#fff'}">${roleLabel(seenRole)}</strong>`;

        const me = getPlayerById(state, state.myPlayerId);
        const myDownIndices = me.cards
          .map((c, i) => (!c.revealed ? i : -1))
          .filter((i) => i !== -1);

        if (!pendingSwapMode) {
          const btnKeep = document.createElement('button');
          btnKeep.className = 'btn btn-secondary';
          btnKeep.textContent = '(a) Cho giữ nguyên';
          btnKeep.addEventListener('click', () => ctx.emitAck('game:examineDecide', { decision: 'KEEP' }));

          const btnForce = document.createElement('button');
          btnForce.className = 'btn btn-warning';
          btnForce.textContent = '(b) Ép bỏ & rút lá mới';
          btnForce.addEventListener('click', () =>
            ctx.emitAck('game:examineDecide', { decision: 'FORCE_EXCHANGE' }),
          );

          const btnSwap = document.createElement('button');
          btnSwap.className = 'btn btn-primary';
          btnSwap.textContent = '(c) Tráo với bài trên tay bạn';
          btnSwap.addEventListener('click', () => {
            if (myDownIndices.length <= 1) {
              ctx.emitAck('game:examineDecide', {
                decision: 'SWAP_HAND',
                actorCardIndex: myDownIndices[0] ?? 0,
              });
            } else {
              pendingSwapMode = true;
              renderReactionBanner(state);
            }
          });

          el.reactionControls.appendChild(btnKeep);
          el.reactionControls.appendChild(btnForce);
          el.reactionControls.appendChild(btnSwap);
        } else {
          el.reactionDesc.innerHTML += ' — Chọn 1 lá úp trên tay bạn để đổi sang cho đối thủ:';
          myDownIndices.forEach((idx) => {
            const btn = document.createElement('button');
            btn.className = 'btn btn-primary';
            btn.textContent = `Đưa lá ${idx + 1}: ${roleLabel(me.cards[idx].role)}`;
            btn.addEventListener('click', () => {
              pendingSwapMode = false;
              ctx.emitAck('game:examineDecide', { decision: 'SWAP_HAND', actorCardIndex: idx });
            });
            el.reactionControls.appendChild(btn);
          });
          const cancelBtn = document.createElement('button');
          cancelBtn.className = 'btn btn-ghost';
          cancelBtn.textContent = 'Quay lại';
          cancelBtn.addEventListener('click', () => {
            pendingSwapMode = false;
            renderReactionBanner(state);
          });
          el.reactionControls.appendChild(cancelBtn);
        }
      } else {
        el.reactionDesc.textContent = `${exActor ? exActor.name : ''} đang xem bài của ${exTarget ? exTarget.name : ''} và chọn phương án...`;
        el.reactionControls.innerHTML = '<span class="hint">Thông tin lá bài được giữ bí mật.</span>';
      }
    }
  }

  function renderGame(state) {
    el.gameRoomCode.textContent = state.code;
    el.gameDeckCount.textContent = state.deckCount;
    el.gameTreasuryPill.classList.toggle('hidden', !state.config.reformation);
    el.gameTreasury.textContent = state.treasury;

    const currentActor = getPlayerById(state, state.currentTurnPlayerId);
    const isMyTurn = state.phase === 'WAITING_ACTION' && state.currentTurnPlayerId === state.myPlayerId;
    const isHost = state.hostId === state.myPlayerId;

    el.turnBanner.className = 'turn-banner';
    if (state.phase === 'FIRST_PLAYER_PICK') {
      el.turnBanner.innerHTML = `<span>🎲 Đang đấu trí chọn người đi đầu tiên...</span><span class="hint">Chọn 1 số 0–9 ở khung trên</span>`;
    } else if (state.phase === 'FIRST_PLAYER_RESULT') {
      const firstWinner =
        state.firstPlayerChallenge && state.firstPlayerChallenge.result
          ? state.firstPlayerChallenge.result.winnerName
          : currentActor
            ? currentActor.name
            : '...';
      el.turnBanner.classList.add('my-turn');
      el.turnBanner.innerHTML = `<span>🏆 Người đi đầu tiên: <strong>${escapeHtml(firstWinner)}</strong> — chuẩn bị vào Lượt 1!</span>`;
    } else if (state.phase === 'GAME_OVER') {
      el.turnBanner.classList.add('game-over');
      const winner = getPlayerById(state, state.winnerId);
      el.turnBanner.innerHTML = `
        <span>🏆 Chiến thắng: <strong>${escapeHtml(winner ? winner.name : 'Không rõ')}</strong>!</span>
        ${isHost ? '<button id="btn-restart-lobby" class="btn btn-primary btn-sm">Chơi ván mới (Về Sảnh)</button>' : '<span class="hint">Chờ chủ phòng mở ván mới...</span>'}
      `;
      const restartBtn = document.getElementById('btn-restart-lobby');
      if (restartBtn) {
        restartBtn.addEventListener('click', () => ctx.emitAck('game:restart', {}));
      }
    } else if (isMyTurn) {
      el.turnBanner.classList.add('my-turn');
      el.turnBanner.innerHTML = `<span>🟢 TỚI LƯỢT CỦA BẠN — Hãy chọn hành động!</span><span id="turn-countdown" class="hint"></span>`;
    } else {
      el.turnBanner.innerHTML = `<span>⏳ Lượt của: <strong>${escapeHtml(currentActor ? currentActor.name : '...')}</strong></span><span id="turn-countdown" class="hint"></span>`;
    }

    if (state.config.reformation) {
      const aliveFactions = new Set(
        state.players.filter((p) => p.alive && p.faction).map((p) => p.faction),
      );
      el.factionLockHint.textContent =
        aliveFactions.size <= 1
          ? 'Chỉ còn 1 phe sống sót: Được phép tấn công tự do!'
          : 'Không được đánh hoặc chặn viện trợ đồng minh cùng phe.';
    } else {
      el.factionLockHint.textContent = 'Chế độ Phe phái đang tắt';
    }

    const opponents = state.players.filter((p) => !p.isSelf);
    el.opponentsGrid.innerHTML = '';
    opponents.forEach((p) => {
      const card = document.createElement('div');
      card.className = `opp-card${p.id === state.currentTurnPlayerId && state.phase !== 'GAME_OVER' ? ' active-turn' : ''}${p.alive ? '' : ' dead'}`;
      const cardsHtml = p.cards
        .map((c) => {
          if (c.revealed && c.role) {
            const r = ROLES[c.role];
            return `<div class="mini-card revealed" style="background:${r ? r.color : '#475569'}22; border-color:${r ? r.color : '#64748b'}">${roleLabel(c.role)}</div>`;
          }
          return `<div class="mini-card">Lá úp</div>`;
        })
        .join('');

      card.innerHTML = `
        <div class="opp-top">
          <span class="opp-name">${escapeHtml(p.name)}${!p.connected ? ' (Mất mạng)' : ''}</span>
          ${formatFactionBadge(p.faction)}
        </div>
        <div class="opp-meta">
          <span>🪙 ${p.coins} xu</span>
          <span>${p.alive ? 'Còn sống' : '💀 Bị loại'}</span>
        </div>
        <div class="mini-cards">${cardsHtml}</div>
      `;
      el.opponentsGrid.appendChild(card);
    });

    const me = getPlayerById(state, state.myPlayerId);
    if (me) {
      el.selfName.textContent = `${me.name}${me.alive ? '' : ' (Đã bị loại)'}`;
      el.selfFactionBadge.className = me.faction ? `faction-badge faction-${me.faction}` : 'hidden';
      el.selfFactionBadge.textContent = me.faction && FACTIONS[me.faction] ? FACTIONS[me.faction].name : '';
      el.selfCoins.textContent = me.coins;

      el.selfCards.innerHTML = '';
      me.cards.forEach((c) => {
        const r = ROLES[c.role] || { name: c.role, color: '#64748b', shortDesc: '' };
        const div = document.createElement('div');
        div.className = `role-card${c.revealed ? ' revealed' : ''}`;
        div.style.borderColor = c.revealed ? '#475569' : r.color;
        div.innerHTML = `
          <div class="role-card-title" style="color:${r.color}">${escapeHtml(r.name)} ${c.revealed ? '(Đã lật)' : ''}</div>
          <div class="role-card-desc">${escapeHtml(r.shortDesc)}</div>
        `;
        el.selfCards.appendChild(div);
      });

      el.mandatoryCoupAlert.classList.toggle('hidden', !(isMyTurn && me.coins >= 10));
    }

    el.actionsGrid.innerHTML = '';
    const actionsList = state.availableActions || [];
    actionsList.forEach((item) => {
      const meta = ACTION_META[item.actionId] || { title: item.actionId, sub: '' };
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'action-btn';
      btn.disabled = !item.enabled;
      btn.title = item.reason || '';
      btn.innerHTML = `
        <span class="action-btn-title">${escapeHtml(meta.title)}</span>
        <span class="action-btn-sub">${escapeHtml(item.enabled ? meta.sub : item.reason || meta.sub)}</span>
      `;
      btn.addEventListener('click', () => {
        if (item.validTargetIds && item.validTargetIds.length > 0) {
          openTargetModal(state, item.actionId, item.validTargetIds);
        } else {
          ctx.emitAck('game:action', { actionId: item.actionId, targetId: null });
        }
      });
      el.actionsGrid.appendChild(btn);
    });

    el.actionLogList.innerHTML = '';
    (state.logs || []).forEach((log) => {
      const li = document.createElement('li');
      li.className = `log-item ${log.type || 'info'}`;
      li.textContent = log.text;
      el.actionLogList.appendChild(li);
    });

    renderReactionBanner(state);
  }

  function onStateChange(nextState, prevPhase, timerChanged) {
    if (timerChanged) {
      selectedExchangeIndices = [];
      pendingSwapMode = false;
    }
    if (prevPhase !== 'WAITING_ACTION' || nextState.phase !== 'WAITING_ACTION') {
      el.modalTarget.classList.add('hidden');
    }
  }

  function updateTimers(state, serverOffsetMs, timerTotalMs) {
    if (!state || !state.timerEndsAt) return;
    const remainingMs = Math.max(0, state.timerEndsAt - (Date.now() + serverOffsetMs));
    const secs = (remainingMs / 1000).toFixed(1);

    const turnCd = document.getElementById('turn-countdown');
    if (turnCd && state.phase === 'WAITING_ACTION') {
      turnCd.textContent = `⏱️ ${secs}s`;
    }

    if (!el.reactionBanner.classList.contains('hidden')) {
      el.reactionTimerText.textContent = `${secs}s`;
      const pct = Math.max(0, Math.min(100, (remainingMs / timerTotalMs) * 100));
      el.reactionTimerBar.style.width = `${pct}%`;
    }
  }

  function getNoteRoles(state) {
    const cfg = state.config || (state.lobbyConfigs && state.lobbyConfigs.coup);
    const ids =
      !cfg || cfg.roleMode === 6
        ? ['DUKE', 'ASSASSIN', 'CAPTAIN', 'AMBASSADOR', 'CONTESSA', 'INQUISITOR']
        : ['DUKE', 'ASSASSIN', 'CAPTAIN', 'AMBASSADOR', 'CONTESSA'];
    return ids.map((id) => ({ id, label: ROLES[id].name }));
  }

  window.GameRegistry.register({
    id: 'coup',
    name: 'Coup',
    icon: '🃏',
    minPlayers: 2,
    maxPlayers: 8,
    viewId: 'view-game',
    lobbyContainerId: 'lobby-config-coup',
    rulesContentId: 'rules-content-coup',
    rulesTabLabel: '🃏 Coup (Mở rộng + Thanh tra)',
    phaseDurationsMs: PHASE_DURATIONS_MS,
    init,
    renderLobby,
    getStartStatus,
    renderGame,
    onStateChange,
    updateTimers,
    getNoteRoles,
  });
})();
