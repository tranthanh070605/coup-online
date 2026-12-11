(() => {
  'use strict';

  const { escapeHtml } = window.GameRegistry;

  function renderChallengeControls({
    titleEl,
    descEl,
    controlsEl,
    challenge,
    players,
    myPlayerId,
    isHost,
    roleLabel,
    onPick,
    onSkipResult,
  }) {
    if (!challenge) return;
    const q = challenge.question || {};
    controlsEl.innerHTML = '';

    if (challenge.stage === 'PICK') {
      titleEl.textContent = `🎲 Chọn ${roleLabel}: ${q.icon || ''} ${q.title || ''}`;
      descEl.textContent = `${q.detailRule || ''} ⚡ Hòa sẽ ưu tiên người bấm nhanh hơn!`;

      const pickedSet = new Set(challenge.pickedIds || []);

      const progressRow = document.createElement('div');
      progressRow.className = 'fp-progress-row';
      progressRow.innerHTML = `
        <span class="fp-progress-count">Đã chọn: <strong>${challenge.pickedCount}/${challenge.totalCount}</strong></span>
        <span class="hint">Xong sớm sẽ hiện kết quả ngay</span>
      `;
      controlsEl.appendChild(progressRow);

      const chipsRow = document.createElement('div');
      chipsRow.className = 'fp-player-chips';
      (players || []).forEach((p) => {
        const picked = pickedSet.has(p.id);
        const chip = document.createElement('span');
        chip.className = `fp-chip${picked ? ' picked' : ''}`;
        chip.textContent = `${picked ? '✅' : '⏳'} ${p.name}${p.id === myPlayerId ? ' (Bạn)' : ''}`;
        chipsRow.appendChild(chip);
      });
      controlsEl.appendChild(chipsRow);

      const myPick = challenge.myPick;
      if (myPick) {
        const note = document.createElement('div');
        note.className = 'fp-picked-note';
        note.innerHTML = `✅ Bạn đã chốt số <strong>${myPick.number}</strong> (${(myPick.elapsedMs / 1000).toFixed(2)}s) — Đang chờ mọi người hoàn tất...`;
        controlsEl.appendChild(note);
      }

      const grid = document.createElement('div');
      grid.className = 'fp-num-grid';
      for (let num = 0; num <= 9; num += 1) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `fp-num-btn${myPick && myPick.number === num ? ' selected' : ''}`;
        btn.textContent = String(num);
        btn.disabled = Boolean(myPick);
        if (!myPick) {
          btn.addEventListener('click', async () => {
            grid.querySelectorAll('button').forEach((b) => {
              b.disabled = true;
            });
            const res = await onPick(num);
            if (!res || !res.ok) {
              grid.querySelectorAll('button').forEach((b) => {
                b.disabled = false;
              });
            }
          });
        }
        grid.appendChild(btn);
      }
      controlsEl.appendChild(grid);
      return;
    }

    if (challenge.stage === 'RESULT' && challenge.result) {
      const result = challenge.result;
      titleEl.textContent = `🏆 Kết quả chọn ${roleLabel}: ${q.icon || ''} ${q.title || ''}`;
      descEl.textContent = result.summaryText || '';

      if (result.formulaText) {
        const formulaEl = document.createElement('div');
        formulaEl.className = 'fp-formula-pill';
        formulaEl.textContent = `📊 ${result.formulaText}`;
        controlsEl.appendChild(formulaEl);
      }

      const listEl = document.createElement('div');
      listEl.className = 'fp-result-list';
      (result.entries || []).forEach((entry) => {
        const row = document.createElement('div');
        const isEliminated = !entry.isWinner && Boolean(entry.eliminatedReason);
        row.className = `fp-row${entry.isWinner ? ' is-winner' : ''}${isEliminated ? ' is-eliminated' : ''}`;

        const numDisplay = entry.number !== null && entry.number !== undefined ? String(entry.number) : '—';
        const timeDisplay =
          entry.elapsedMs !== null && entry.elapsedMs !== undefined
            ? `${(entry.elapsedMs / 1000).toFixed(2)}s`
            : 'Quá giờ';
        const selfTag = entry.playerId === myPlayerId ? ' <span class="hint">(Bạn)</span>' : '';

        row.innerHTML = `
          <div class="fp-row-left">
            <span class="fp-num-pill">${escapeHtml(numDisplay)}</span>
            <span class="fp-player-name">${escapeHtml(entry.playerName)}${selfTag}</span>
          </div>
          <div class="fp-row-right">
            <span class="fp-time">⏱️ ${escapeHtml(timeDisplay)}</span>
            <span class="fp-status-tag">${escapeHtml(entry.statusTag || '')}</span>
          </div>
        `;
        listEl.appendChild(row);
      });
      controlsEl.appendChild(listEl);

      const foot = document.createElement('div');
      foot.className = 'fp-result-foot';
      const hint = document.createElement('span');
      hint.className = 'hint';
      hint.textContent = 'Tự động vào lượt 1 sau vài giây...';
      foot.appendChild(hint);

      if (isHost && typeof onSkipResult === 'function') {
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'btn btn-xs btn-primary';
        skipBtn.textContent = 'Vào lượt 1 ngay';
        skipBtn.addEventListener('click', () => onSkipResult());
        foot.appendChild(skipBtn);
      }
      controlsEl.appendChild(foot);
    }
  }

  window.FirstPlayerUI = {
    renderChallengeControls,
  };
})();
