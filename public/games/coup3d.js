(() => {
  'use strict';

  const ROLE_LABELS = {
    DUKE: 'Công tước',
    ASSASSIN: 'Sát thủ',
    CAPTAIN: 'Đại úy',
    AMBASSADOR: 'Đại sứ',
    CONTESSA: 'Bá tước',
    INQUISITOR: 'Thanh tra',
    NO_DUKE: 'Không Công tước',
  };

  const ROLE_COLORS = {
    DUKE: '#a855f7',
    ASSASSIN: '#ef4444',
    CAPTAIN: '#3b82f6',
    AMBASSADOR: '#10b981',
    CONTESSA: '#f59e0b',
    INQUISITOR: '#06b6d4',
  };

  const FACTION_LABELS = {
    LOYALIST: 'Trung thành',
    REFORMIST: 'Cải cách',
  };

  const CARD_BACK_SRC = '/assets/coup/card-back.webp';

  function roleImgSrc(roleId) {
    return roleId && ROLE_LABELS[roleId] && roleId !== 'NO_DUKE'
      ? `/assets/coup/${String(roleId).toLowerCase()}.webp`
      : CARD_BACK_SRC;
  }

  function escapeText(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let cfg = {
    canvasWrap: null,
    overlayEl: null,
    toastLayerEl: null,
    focusBarEl: null,
    focusNameEl: null,
    onTargetSelect: null,
    onCameraModeChange: null,
    onFallback: null,
  };

  let scene = null;
  let active = false;
  let resourcesReady = false;
  let cachedTHREE = null;

  // Shared 3D materials & geometries (never disposed per-character)
  let shared = null;
  let propsRoot = null;
  let centerGroup = null;
  let deckGroup = null;
  let bankGroup = null;
  let treasuryGroup = null;
  let seatPropsGroup = null;
  let fxGroup = null;

  let activeFxAnims = [];
  let lastFxId = null;
  let lastState = null;
  let lastTargetIds = new Set();
  let lastGodMode = false;
  let deckBounce = 0;

  function ensureSharedResources(THREE) {
    if (resourcesReady && cachedTHREE === THREE && shared) return shared;
    cachedTHREE = THREE;

    const loader = new THREE.TextureLoader();
    const loadTex = (url) => {
      const tex = loader.load(url);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      return tex;
    };

    const cardBackTex = loadTex(CARD_BACK_SRC);
    const cardBackMaterial = new THREE.MeshStandardMaterial({
      map: cardBackTex,
      roughness: 0.42,
      metalness: 0.08,
    });

    const roleFaceMaterials = {};
    for (const roleId of Object.keys(ROLE_COLORS)) {
      roleFaceMaterials[roleId] = new THREE.MeshStandardMaterial({
        map: loadTex(roleImgSrc(roleId)),
        roughness: 0.36,
        metalness: 0.06,
      });
    }

    const cardEdgeMat = new THREE.MeshStandardMaterial({
      color: '#f2e2c2',
      roughness: 0.55,
      metalness: 0.05,
    });

    const revealedBorderMat = new THREE.MeshStandardMaterial({
      color: '#b91c1c',
      roughness: 0.5,
      metalness: 0.15,
    });

    const coinMaterial = new THREE.MeshStandardMaterial({
      color: '#f4c542',
      roughness: 0.25,
      metalness: 0.78,
      emissive: '#4f3200',
      emissiveIntensity: 0.18,
    });

    const bowlMaterial = new THREE.MeshStandardMaterial({
      color: '#7c5321',
      roughness: 0.35,
      metalness: 0.65,
    });

    const coinGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.018, 18);
    const tableCardGeo = new THREE.BoxGeometry(0.22, 0.008, 0.31);
    const flyingCardGeo = new THREE.BoxGeometry(0.18, 0.008, 0.26);
    const deckCardGeo = new THREE.BoxGeometry(0.28, 0.14, 0.39);
    const cardFrameGeo = new THREE.BoxGeometry(0.244, 0.005, 0.334);
    const bowlOuterGeo = new THREE.CylinderGeometry(0.22, 0.14, 0.09, 24, 1, false);
    const bowlRimGeo = new THREE.TorusGeometry(0.215, 0.018, 10, 24);
    const shockRingGeo = new THREE.RingGeometry(0.08, 0.16, 32);

    shared = {
      cardBackTex,
      cardBackMaterial,
      roleFaceMaterials,
      cardEdgeMat,
      revealedBorderMat,
      coinMaterial,
      bowlMaterial,
      coinGeo,
      tableCardGeo,
      flyingCardGeo,
      deckCardGeo,
      cardFrameGeo,
      bowlOuterGeo,
      bowlRimGeo,
      shockRingGeo,
    };
    resourcesReady = true;
    return shared;
  }

  function ensureGroups() {
    if (!scene) return false;
    const THREE = scene.getTHREE ? scene.getTHREE() : null;
    const gamePropsRoot = scene.getGamePropsGroup ? scene.getGamePropsGroup() : null;
    if (!THREE || !gamePropsRoot) return false;

    ensureSharedResources(THREE);

    if (!propsRoot || propsRoot.parent !== gamePropsRoot) {
      while (gamePropsRoot.children.length > 0) {
        gamePropsRoot.remove(gamePropsRoot.children[0]);
      }
      propsRoot = new THREE.Group();
      propsRoot.name = 'coup3d-root';
      gamePropsRoot.add(propsRoot);

      centerGroup = new THREE.Group();
      deckGroup = new THREE.Group();
      bankGroup = new THREE.Group();
      treasuryGroup = new THREE.Group();
      centerGroup.add(deckGroup);
      centerGroup.add(bankGroup);
      centerGroup.add(treasuryGroup);
      propsRoot.add(centerGroup);

      seatPropsGroup = new THREE.Group();
      propsRoot.add(seatPropsGroup);

      fxGroup = new THREE.Group();
      propsRoot.add(fxGroup);
    }
    return true;
  }

  function getRoleFaceMat(roleId) {
    if (!shared) return null;
    return (roleId && shared.roleFaceMaterials[roleId]) || shared.cardBackMaterial;
  }

  function clearGroupChildren(grp) {
    if (!grp) return;
    while (grp.children.length > 0) {
      grp.remove(grp.children[0]);
    }
  }

  function buildCoinStack(THREE, targetGroup, count, originX, originY, originZ, cols = 2) {
    const visualCount = Math.min(18, Math.max(0, Number(count) || 0));
    const perCol = 6;
    for (let i = 0; i < visualCount; i += 1) {
      const colIdx = Math.floor(i / perCol);
      const rowIdx = i % perCol;
      const offsetX = cols === 1 ? 0 : (colIdx - Math.min(cols - 1, Math.floor((visualCount - 1) / perCol)) * 0.5) * 0.115;
      const offsetZ = colIdx >= 2 ? 0.11 : 0;
      const coin = new THREE.Mesh(shared.coinGeo, shared.coinMaterial);
      coin.position.set(
        originX + offsetX,
        originY + 0.009 + rowIdx * 0.019,
        originZ + offsetZ,
      );
      coin.castShadow = true;
      coin.receiveShadow = true;
      targetGroup.add(coin);
    }
  }

  function rebuildCenterProps(state) {
    if (!ensureGroups()) return;
    const THREE = cachedTHREE;
    const tableY = (scene.tableTopY || 0.78) + 0.022;

    clearGroupChildren(deckGroup);
    clearGroupChildren(bankGroup);
    clearGroupChildren(treasuryGroup);

    // Deck stack (left of center)
    const deckCount = Math.max(0, Number(state.deckCount) || 0);
    if (deckCount > 0) {
      const heightScale = Math.max(0.18, Math.min(1.5, deckCount / 18));
      const deckMesh = new THREE.Mesh(shared.deckCardGeo, [
        shared.cardEdgeMat,
        shared.cardEdgeMat,
        shared.cardBackMaterial,
        shared.cardEdgeMat,
        shared.cardEdgeMat,
        shared.cardEdgeMat,
      ]);
      deckMesh.scale.set(1, heightScale, 1);
      deckMesh.position.set(-0.28, tableY + (0.14 * heightScale) / 2, 0.04);
      deckMesh.rotation.y = 0.08;
      deckMesh.castShadow = true;
      deckMesh.receiveShadow = true;
      deckGroup.add(deckMesh);
    }

    // Bank gold coin pile (right of center)
    buildCoinStack(THREE, bankGroup, 10, 0.28, tableY, 0.08, 2);

    // Reformation Treasury Bowl (back-center)
    if (state.config && state.config.reformation) {
      const bowl = new THREE.Mesh(shared.bowlOuterGeo, shared.bowlMaterial);
      bowl.position.set(0, tableY + 0.045, -0.34);
      bowl.castShadow = true;
      bowl.receiveShadow = true;
      treasuryGroup.add(bowl);

      const rim = new THREE.Mesh(shared.bowlRimGeo, shared.coinMaterial);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(0, tableY + 0.088, -0.34);
      treasuryGroup.add(rim);

      const tCount = Math.min(24, Math.max(0, Number(state.treasury) || 0));
      for (let i = 0; i < tCount; i += 1) {
        const ring = i < 6 ? 0 : 1;
        const angle = i * 1.15;
        const rad = ring === 0 ? 0.035 + (i % 2) * 0.04 : 0.095;
        const layer = Math.floor(i / 8);
        const coin = new THREE.Mesh(shared.coinGeo, shared.coinMaterial);
        coin.position.set(
          Math.cos(angle) * rad,
          tableY + 0.055 + layer * 0.02,
          -0.34 + Math.sin(angle) * rad,
        );
        coin.rotation.x = (i % 3) * 0.14;
        coin.castShadow = true;
        treasuryGroup.add(coin);
      }
    }
  }

  function rebuildSeatProps(state) {
    if (!ensureGroups()) return;
    const THREE = cachedTHREE;
    clearGroupChildren(seatPropsGroup);

    const pending = state.pending;
    const players = Array.isArray(state.players) ? state.players : [];

    for (const p of players) {
      const tf = scene.getSeatTransform ? scene.getSeatTransform(p.id) : null;
      if (!tf) continue;

      const isTargetable = lastTargetIds.has(p.id);
      const isTurn = p.id === state.currentTurnPlayerId && state.phase !== 'GAME_OVER';
      const isWinner = state.phase === 'GAME_OVER' && p.id === state.winnerId;
      const isBlocker = pending && pending.blockerId === p.id && state.phase === 'REACTION_CHALLENGE';

      const cards = Array.isArray(p.cards) ? p.cards : [];
      const hiddenCards = cards.filter((c) => !c.revealed);
      const revealedCards = cards.filter((c) => c.revealed);

      // Character held cards + mood + highlight ring
      if (tf.charObj) {
        if (p.alive) {
          const faceMats = state.isGodMode
            ? hiddenCards.map((c) => getRoleFaceMat(c.role))
            : null;
          tf.charObj.setHoldingCards(hiddenCards.length, {
            cardBackMaterial: shared.cardBackMaterial,
            cardFaceMaterials: faceMats,
          });
        } else {
          tf.charObj.setHoldingCards(0);
        }

        if (isTargetable) {
          tf.charObj.setTurnHighlight(true, '#ff5a36', 7.2);
          tf.charObj.setExpression('neutral');
        } else if (isWinner) {
          tf.charObj.setTurnHighlight(true, '#ffd166', 6.5);
          tf.charObj.setExpression('happy');
        } else if (isBlocker) {
          tf.charObj.setTurnHighlight(true, '#38bdf8', 5.5);
          tf.charObj.setExpression('thinking');
        } else if (isTurn) {
          tf.charObj.setTurnHighlight(true, '#ffd166', 4.5);
          tf.charObj.setExpression('thinking');
        } else if (!p.alive) {
          tf.charObj.setTurnHighlight(false);
          tf.charObj.setExpression('eliminated');
        } else {
          tf.charObj.setTurnHighlight(false);
          tf.charObj.setExpression('neutral');
        }
      }

      // Compute tangent basis along table rim for placing coins & revealed cards cleanly
      const angle = tf.seatAngle;
      const dirX = Math.sin(angle);
      const dirZ = Math.cos(angle);
      const rightX = Math.cos(angle);
      const rightZ = -Math.sin(angle);
      const tableY = tf.tableTopY + 0.024;
      const baseDist = tf.tableRadius * 0.65;

      // Revealed (lost) cards laid face-up on velvet mat
      revealedCards.forEach((c, idx) => {
        const shift = revealedCards.length === 1 ? 0 : (idx - 0.5) * 0.27;
        const cx = dirX * baseDist + rightX * (shift - 0.08);
        const cz = dirZ * baseDist + rightZ * (shift - 0.08);

        const group = new THREE.Group();
        group.position.set(cx, tableY + 0.005, cz);
        group.rotation.y = angle + Math.PI + (idx === 0 ? -0.06 : 0.08);

        const frame = new THREE.Mesh(shared.cardFrameGeo, shared.revealedBorderMat);
        frame.position.y = -0.002;
        frame.receiveShadow = true;
        group.add(frame);

        const faceMat = getRoleFaceMat(c.role);
        const mesh = new THREE.Mesh(shared.tableCardGeo, [
          shared.cardEdgeMat,
          shared.cardEdgeMat,
          faceMat,
          shared.cardBackMaterial,
          shared.cardEdgeMat,
          shared.cardEdgeMat,
        ]);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
        seatPropsGroup.add(group);
      });

      // Player gold coin stack beside cards
      if (p.coins > 0) {
        const coinBaseX = dirX * (baseDist + 0.04) + rightX * 0.28;
        const coinBaseZ = dirZ * (baseDist + 0.04) + rightZ * 0.28;
        buildCoinStack(THREE, seatPropsGroup, p.coins, coinBaseX, tableY, coinBaseZ, p.coins > 6 ? 2 : 1);
      }

      // Update rich overhead nameplate (with optional God Mode X-ray badges)
      if (scene.updateSeatOverlay) {
        scene.updateSeatOverlay(p.id, (entry) => {
          if (!entry.pillEl) return;
          const isPassed =
            pending &&
            Array.isArray(pending.passedIds) &&
            pending.passedIds.includes(p.id) &&
            (state.phase === 'REACTION_CHALLENGE' || state.phase === 'REACTION_BLOCK');

          let statusText = '';
          let statusCls = '';
          if (!p.alive) {
            statusText = '💀 Bị loại';
            statusCls = 'dead';
          } else if (isTargetable) {
            statusText = '🎯 Chọn';
            statusCls = 'targetable';
          } else if (isTurn) {
            statusText = 'Đang lượt';
            statusCls = 'turn';
          } else if (isPassed) {
            statusText = '✓ Qua';
            statusCls = 'passed';
          } else if (isWinner) {
            statusText = '👑 Thắng';
            statusCls = 'winner';
          }

          entry.pillEl.className = [
            'l3d-nameplate',
            'c3d-nameplate',
            p.isSelf ? 'is-self' : '',
            !p.connected ? 'is-offline' : '',
            !p.alive ? 'is-dead' : '',
            isTurn ? 'is-turn' : '',
            isTargetable ? 'is-targetable' : '',
            isWinner ? 'is-winner' : '',
          ]
            .filter(Boolean)
            .join(' ');

          const factionBadge =
            p.faction && FACTION_LABELS[p.faction]
              ? `<span class="c3d-faction c3d-faction-${p.faction}">${escapeText(FACTION_LABELS[p.faction])}</span>`
              : '';
          const statusHtml = statusText ? `<span class="c3d-status ${statusCls}">${escapeText(statusText)}</span>` : '';

          entry.pillEl.innerHTML = `
            <span class="c3d-np-top">
              <span class="l3d-dot"></span>
              <span class="l3d-name-text">${escapeText(p.name)}</span>
              ${factionBadge}
            </span>
            <span class="c3d-np-meta">
              <span class="c3d-coins">🪙 ${Number(p.coins) || 0}</span>
              <span class="c3d-cards-left">🃏 ${hiddenCards.length}</span>
              ${statusHtml}
            </span>
          `;
          entry.pillEl.title = isTargetable
            ? `Bấm để chọn ${p.name} làm mục tiêu`
            : `Bấm để phóng to nhìn ${p.name}`;

          // God Mode X-ray secret cards strip underneath nameplate
          if (entry.extraOverlayEl && entry.extraOverlayEl.parentNode) {
            entry.extraOverlayEl.parentNode.removeChild(entry.extraOverlayEl);
            entry.extraOverlayEl = null;
          }
          if (state.isGodMode && p.alive && hiddenCards.length > 0 && entry.pillWrap) {
            const strip = document.createElement('div');
            strip.className = 'c3d-god-cards';
            strip.innerHTML = hiddenCards
              .filter((c) => c.role)
              .map(
                (c) => `
                  <span class="c3d-god-card" style="--role-color:${ROLE_COLORS[c.role] || '#eab308'}" title="👁️ ${escapeText(ROLE_LABELS[c.role] || c.role)}">
                    <img src="${roleImgSrc(c.role)}" alt="" />
                    <span>${escapeText(ROLE_LABELS[c.role] || c.role)}</span>
                  </span>
                `,
              )
              .join('');
            entry.pillWrap.appendChild(strip);
            entry.extraOverlayEl = strip;
          }
        });
      }
    }
  }

  function getAnchorPos(anchorId) {
    if (!cachedTHREE) return { x: 0, y: 0.95, z: 0 };
    const tableY = (scene && scene.tableTopY ? scene.tableTopY : 0.78) + 0.14;
    if (anchorId === 'deck') return { x: -0.28, y: tableY + 0.08, z: 0.04 };
    if (anchorId === 'treasury') return { x: 0, y: tableY + 0.09, z: -0.34 };
    if (anchorId === 'center') return { x: 0.28, y: tableY + 0.08, z: 0.08 };
    const tf = scene && scene.getSeatTransform ? scene.getSeatTransform(anchorId) : null;
    if (tf) {
      return {
        x: tf.worldX * 0.78,
        y: (scene.chairSeatY || 0.44) + 0.42,
        z: tf.worldZ * 0.78,
      };
    }
    return { x: 0, y: tableY, z: 0 };
  }

  function spawnFlyingToken({ kind, fromId, toId, duration = 0.55, delay = 0, arcHeight = 0.42, roleId = null, flip = false }) {
    if (!fxGroup || !shared || !cachedTHREE) return;
    const THREE = cachedTHREE;
    const from = getAnchorPos(fromId);
    const to = getAnchorPos(toId);

    let mesh;
    if (kind === 'coin') {
      mesh = new THREE.Mesh(shared.coinGeo, shared.coinMaterial);
      mesh.rotation.x = Math.PI / 2;
    } else {
      const topMat = roleId ? getRoleFaceMat(roleId) : shared.cardBackMaterial;
      mesh = new THREE.Mesh(shared.flyingCardGeo, [
        shared.cardEdgeMat,
        shared.cardEdgeMat,
        topMat,
        shared.cardBackMaterial,
        shared.cardEdgeMat,
        shared.cardEdgeMat,
      ]);
    }
    mesh.position.set(from.x, from.y, from.z);
    mesh.visible = delay <= 0;
    mesh.castShadow = true;
    fxGroup.add(mesh);

    activeFxAnims.push({
      mesh,
      kind,
      from,
      to,
      duration,
      delay,
      elapsed: 0,
      arcHeight,
      flip,
      spinY: (Math.random() - 0.5) * 8,
    });
  }

  function spawnShockRing(anchorId, color = '#ef4444', maxScale = 4.6, duration = 0.65) {
    if (!fxGroup || !shared || !cachedTHREE) return;
    const THREE = cachedTHREE;
    const pos = getAnchorPos(anchorId);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(shared.shockRingGeo, mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, (scene && scene.tableTopY ? scene.tableTopY : 0.78) + 0.055, pos.z);
    fxGroup.add(ring);

    activeFxAnims.push({
      mesh: ring,
      mat,
      disposeMat: true,
      kind: 'ring',
      duration,
      delay: 0,
      elapsed: 0,
      maxScale,
    });
  }

  function showToast(icon, text, tone = 'info', durationMs = 1550) {
    if (!cfg.toastLayerEl) return;
    const div = document.createElement('div');
    div.className = `c3d-toast tone-${tone}`;
    div.innerHTML = `<span class="c3d-toast-icon">${escapeText(icon)}</span><span>${escapeText(text)}</span>`;
    cfg.toastLayerEl.appendChild(div);
    setTimeout(() => {
      div.classList.add('fade-out');
      setTimeout(() => {
        if (div.parentNode) div.parentNode.removeChild(div);
      }, 240);
    }, durationMs);
  }

  function nameOf(playerId) {
    if (!lastState || !Array.isArray(lastState.players)) return 'Người chơi';
    const found = lastState.players.find((p) => p.id === playerId);
    return found ? found.name : 'Người chơi';
  }

  function roleName(roleId) {
    return ROLE_LABELS[roleId] || roleId || '';
  }

  function playFxEvent(ev, opts = {}) {
    const visual = opts.enabled !== false;
    const audio = opts.audioEnabled !== false && window.CoupAudio && !window.CoupAudio.isMuted();
    const s = scene;

    switch (ev.type) {
      case 'DEAL_CARDS': {
        if (audio) window.CoupAudio.playCardDeal();
        if (visual) {
          const ids = Array.isArray(ev.playerIds) ? ev.playerIds : [];
          deckBounce = 0.25;
          ids.forEach((pid, idx) => {
            for (let c = 0; c < (ev.count || 2); c += 1) {
              spawnFlyingToken({ kind: 'card', fromId: 'deck', toId: pid, delay: (idx * 2 + c) * 0.055, duration: 0.48, arcHeight: 0.46 });
            }
          });
          showToast('🃏', 'Chia bài khởi đầu!', 'info', 1300);
        }
        break;
      }
      case 'DRAW_CARD': {
        if (audio) window.CoupAudio.playCardDeal();
        if (visual) {
          deckBounce = 0.2;
          for (let i = 0; i < (ev.count || 1); i += 1) {
            spawnFlyingToken({ kind: 'card', fromId: 'deck', toId: ev.toId, delay: i * 0.07, duration: 0.46 });
          }
        }
        break;
      }
      case 'RETURN_CARD': {
        if (audio) window.CoupAudio.playCardDeal();
        if (visual) {
          for (let i = 0; i < (ev.count || 1); i += 1) {
            spawnFlyingToken({ kind: 'card', fromId: ev.fromId, toId: 'deck', delay: i * 0.07, duration: 0.44 });
          }
        }
        break;
      }
      case 'COIN_GAIN': {
        const amt = Math.min(4, Math.max(1, Number(ev.amount) || 1));
        if (audio) window.CoupAudio.playCoinClink(amt);
        if (visual) {
          const src = ev.source === 'treasury' ? 'treasury' : 'center';
          for (let i = 0; i < amt; i += 1) {
            spawnFlyingToken({ kind: 'coin', fromId: src, toId: ev.toId, delay: i * 0.07, duration: 0.48, arcHeight: 0.42 });
          }
          if (s) s.setAutoGlanceTarget(ev.toId, 1800);
        }
        break;
      }
      case 'STEAL': {
        const amt = Math.min(3, Math.max(1, Number(ev.amount) || 1));
        if (audio) window.CoupAudio.playCoinClink(amt);
        if (visual) {
          for (let i = 0; i < amt; i += 1) {
            spawnFlyingToken({ kind: 'coin', fromId: ev.fromId, toId: ev.toId, delay: i * 0.09, duration: 0.52, arcHeight: 0.5 });
          }
          if (s) {
            s.triggerReaction(ev.toId, 'attack', 1.2);
            s.triggerReaction(ev.fromId, 'hit', 1.1);
            s.setAutoGlanceTarget(ev.toId, 2000);
          }
          showToast('🏴‍☠️', `${nameOf(ev.toId)} cướp xu của ${nameOf(ev.fromId)}`, 'info', 1400);
        }
        break;
      }
      case 'CONVERT': {
        const cost = Math.min(3, Math.max(1, Number(ev.cost) || 1));
        if (audio) window.CoupAudio.playCoinClink(cost);
        if (visual) {
          for (let i = 0; i < cost; i += 1) {
            spawnFlyingToken({ kind: 'coin', fromId: ev.fromId, toId: 'treasury', delay: i * 0.08, duration: 0.45 });
          }
          spawnShockRing(ev.toId, '#38bdf8', 3.4, 0.55);
        }
        break;
      }
      case 'DECLARE_ACTION': {
        if (audio) window.CoupAudio.playActionDeclare();
        if (visual && s) {
          s.setAutoGlanceTarget(ev.fromId, 2000);
          if (ev.actionId === 'ASSASSINATE' || ev.actionId === 'STEAL' || ev.actionId === 'EXAMINE') {
            s.triggerReaction(ev.fromId, 'attack', 1.1);
          }
        }
        break;
      }
      case 'COUP': {
        if (audio) window.CoupAudio.playCoupImpact();
        if (visual) {
          spawnShockRing(ev.toId, '#ef4444', 5.2, 0.7);
          if (s) {
            s.triggerReaction(ev.fromId, 'attack', 1.5);
            s.triggerReaction(ev.toId, 'hit', 1.5);
            s.setAutoGlanceTarget(ev.toId, 2600);
          }
          showToast('💥', `${nameOf(ev.fromId)} Đảo chính ${nameOf(ev.toId)}!`, 'danger', 1700);
        }
        break;
      }
      case 'ASSASSINATE': {
        if (audio) window.CoupAudio.playAssassinate();
        if (visual) {
          spawnShockRing(ev.toId, '#ef4444', 4.4, 0.6);
          if (s) {
            s.triggerReaction(ev.fromId, 'attack', 1.4);
            s.triggerReaction(ev.toId, 'hit', 1.4);
            s.setAutoGlanceTarget(ev.toId, 2500);
          }
          showToast('🗡️', `${nameOf(ev.fromId)} ám sát ${nameOf(ev.toId)}!`, 'danger', 1650);
        }
        break;
      }
      case 'CHALLENGE': {
        if (audio) window.CoupAudio.playChallenge();
        if (visual) {
          spawnShockRing(ev.toId, '#f59e0b', 4.2, 0.65);
          if (s) {
            s.triggerReaction(ev.fromId, 'challenge', 1.6);
            s.setAutoGlanceTarget(ev.fromId, 2400);
          }
          showToast('⚔️', `${nameOf(ev.fromId)} thách thức ${nameOf(ev.toId)}!`, 'warn', 1700);
        }
        break;
      }
      case 'CHALLENGE_RESULT': {
        const proven = ev.outcome === 'PROVEN';
        if (audio) {
          if (proven) window.CoupAudio.playChallengeWin();
          else window.CoupAudio.playChallengeFail();
        }
        if (visual) {
          spawnShockRing(ev.winnerId, '#10b981', 3.8, 0.55);
          spawnShockRing(ev.loserId, '#ef4444', 3.8, 0.55);
          if (s) {
            s.triggerReaction(ev.winnerId, 'celebrate', 1.3);
            s.triggerReaction(ev.loserId, 'hit', 1.4);
          }
          showToast(
            proven ? '✅' : '❌',
            proven
              ? `${nameOf(ev.winnerId)} chứng minh bài thật!`
              : `${nameOf(ev.loserId)} bị bắt bài nói dối!`,
            proven ? 'success' : 'danger',
            1650,
          );
        }
        break;
      }
      case 'BLOCK': {
        if (audio) window.CoupAudio.playBlock();
        if (visual) {
          spawnShockRing(ev.fromId, '#38bdf8', 4.0, 0.6);
          if (s) {
            s.triggerReaction(ev.fromId, 'block', 1.5);
            s.setAutoGlanceTarget(ev.fromId, 2200);
          }
          showToast('🛡️', `${nameOf(ev.fromId)} chặn bằng ${roleName(ev.blockRole)}!`, 'warn', 1550);
        }
        break;
      }
      case 'EXAMINE_START': {
        if (audio) window.CoupAudio.playActionDeclare();
        if (visual) {
          spawnShockRing(ev.toId, '#06b6d4', 3.6, 0.55);
          showToast('🔍', `${nameOf(ev.fromId)} kiểm tra bài ${nameOf(ev.toId)}`, 'info', 1450);
        }
        break;
      }
      case 'EXAMINE_SWAP': {
        if (audio) window.CoupAudio.playCardFlip();
        if (visual) {
          spawnFlyingToken({ kind: 'card', fromId: ev.fromId, toId: ev.toId, duration: 0.54, arcHeight: 0.5 });
          spawnFlyingToken({ kind: 'card', fromId: ev.toId, toId: ev.fromId, duration: 0.54, arcHeight: 0.36 });
          showToast('🤝', `${nameOf(ev.fromId)} tráo bài với ${nameOf(ev.toId)}!`, 'info', 1500);
        }
        break;
      }
      case 'LOSE_CARD': {
        if (audio) window.CoupAudio.playCardFlip();
        if (visual) {
          spawnFlyingToken({
            kind: 'card',
            fromId: ev.playerId,
            toId: ev.playerId,
            duration: 0.55,
            arcHeight: 0.38,
            roleId: ev.role,
            flip: true,
          });
          if (s) s.triggerReaction(ev.playerId, 'hit', 1.45);
          showToast('💀', `${nameOf(ev.playerId)} mất ${roleName(ev.role)}`, 'danger', 1600);
        }
        break;
      }
      default:
        break;
    }
  }

  function updateLoop(dt) {
    if (deckBounce > 0 && deckGroup) {
      deckBounce = Math.max(0, deckBounce - dt * 1.4);
      deckGroup.position.y = Math.sin(deckBounce * Math.PI * 2) * 0.035;
    } else if (deckGroup) {
      deckGroup.position.y = 0;
    }

    for (let i = activeFxAnims.length - 1; i >= 0; i -= 1) {
      const anim = activeFxAnims[i];
      if (anim.delay > 0) {
        anim.delay -= dt;
        if (anim.delay <= 0) anim.mesh.visible = true;
        continue;
      }
      anim.elapsed += dt;
      const p = Math.min(1, anim.elapsed / anim.duration);

      if (anim.kind === 'ring') {
        const s = 1 + p * (anim.maxScale - 1);
        anim.mesh.scale.set(s, s, 1);
        if (anim.mat) anim.mat.opacity = (1 - p) * 0.9;
      } else {
        const ease = 1 - Math.pow(1 - p, 2);
        const x = anim.from.x + (anim.to.x - anim.from.x) * ease;
        const z = anim.from.z + (anim.to.z - anim.from.z) * ease;
        const arc = Math.sin(p * Math.PI) * anim.arcHeight;
        const y = anim.from.y + (anim.to.y - anim.from.y) * ease + arc;
        anim.mesh.position.set(x, y, z);

        if (anim.kind === 'coin') {
          anim.mesh.rotation.y += dt * 11;
          anim.mesh.rotation.z += dt * 7;
        } else if (anim.flip) {
          anim.mesh.rotation.x = p * Math.PI;
          anim.mesh.rotation.y += dt * 3;
        } else {
          anim.mesh.rotation.y += dt * anim.spinY;
        }
      }

      if (p >= 1) {
        if (fxGroup) fxGroup.remove(anim.mesh);
        if (anim.disposeMat && anim.mat) anim.mat.dispose();
        activeFxAnims.splice(i, 1);
      }
    }
  }

  function clearFxAnims() {
    if (fxGroup) {
      while (fxGroup.children.length > 0) {
        fxGroup.remove(fxGroup.children[0]);
      }
    }
    for (const anim of activeFxAnims) {
      if (anim.disposeMat && anim.mat) anim.mat.dispose();
    }
    activeFxAnims = [];
  }

  function handleFocusChange(player) {
    if (!cfg.focusBarEl || !cfg.focusNameEl) return;
    if (player) {
      cfg.focusNameEl.textContent = `Đang nhìn: ${player.name}`;
      cfg.focusBarEl.classList.remove('hidden');
    } else {
      cfg.focusBarEl.classList.add('hidden');
    }
  }

  function init(opts = {}) {
    cfg = { ...cfg, ...opts };
  }

  async function activate() {
    if (!cfg.canvasWrap) return false;
    const lobby3d = typeof window !== 'undefined' ? window.Lobby3D : null;
    scene = lobby3d && typeof lobby3d.getOrInitScene === 'function' ? lobby3d.getOrInitScene() : null;
    if (!scene) {
      if (typeof cfg.onFallback === 'function') cfg.onFallback(new Error('Lobby3D scene unavailable'));
      return false;
    }

    active = true;
    scene.attachHost({
      canvasWrap: cfg.canvasWrap,
      overlayEl: cfg.overlayEl,
      mode: 'coup',
      onPlayerClick: (playerId) => {
        if (lastTargetIds.has(playerId) && typeof cfg.onTargetSelect === 'function') {
          cfg.onTargetSelect(playerId);
          return true;
        }
        return false;
      },
      onPlayerFocusChange: handleFocusChange,
      onCameraModeChange: (mode) => {
        if (typeof cfg.onCameraModeChange === 'function') cfg.onCameraModeChange(mode);
      },
      onFallback: (err) => {
        active = false;
        if (typeof cfg.onFallback === 'function') cfg.onFallback(err);
      },
    });

    const ok = await scene.init();
    if (!ok || !active) {
      if (!ok && typeof cfg.onFallback === 'function') {
        cfg.onFallback(new Error('WebGL initialization failed'));
      }
      return false;
    }

    scene.registerUpdateHook('coup3d', updateLoop);
    scene.setActive(true);
    ensureGroups();
    if (lastState) {
      rebuildCenterProps(lastState);
      rebuildSeatProps(lastState);
    }
    return true;
  }

  function deactivate() {
    active = false;
    clearFxAnims();
    lastTargetIds = new Set();
    lastGodMode = false;
    lastFxId = null;
    if (cfg.focusBarEl) cfg.focusBarEl.classList.add('hidden');
    if (scene) {
      if (typeof scene.unregisterUpdateHook === 'function') {
        scene.unregisterUpdateHook('coup3d');
      }
      if (typeof scene.setGodMode === 'function') {
        scene.setGodMode(false);
      }
      const g = scene.getGamePropsGroup ? scene.getGamePropsGroup() : null;
      if (g) {
        while (g.children.length > 0) g.remove(g.children[0]);
      }
      propsRoot = null;
    }
  }

  function syncState(state, opts = {}) {
    lastState = state;
    lastTargetIds = new Set(
      opts.pendingTargetAction && Array.isArray(opts.pendingTargetAction.validTargetIds)
        ? opts.pendingTargetAction.validTargetIds
        : [],
    );

    if (!active || !scene || !scene.ready) return;

    const nextGod = Boolean(state && state.isGodMode);
    if (nextGod !== lastGodMode) {
      lastGodMode = nextGod;
      if (typeof scene.setGodMode === 'function') {
        scene.setGodMode(nextGod);
      }
    }

    scene.syncPlayers(state.players || [], 'coup');
    rebuildCenterProps(state);
    rebuildSeatProps(state);
  }

  function enqueueFx(fxEvents, opts = {}) {
    if (!active || !Array.isArray(fxEvents) || fxEvents.length === 0) return;
    const replayAll = Boolean(opts.replayAll);
    const startIdx = replayAll || lastFxId === null
      ? (replayAll ? 0 : Math.max(0, fxEvents.length - 1))
      : fxEvents.findIndex((e) => e.id === lastFxId) + 1;

    if (lastFxId === null && !replayAll) {
      lastFxId = fxEvents[fxEvents.length - 1].id;
      return;
    }

    const slice = startIdx <= 0 ? (replayAll ? fxEvents : []) : fxEvents.slice(startIdx);
    const effective = replayAll ? fxEvents : slice;
    for (const ev of effective) {
      if (!ev || !ev.id) continue;
      lastFxId = ev.id;
      playFxEvent(ev, opts);
    }
  }

  function resetFx() {
    clearFxAnims();
    lastFxId = null;
  }

  window.Coup3D = {
    init,
    activate,
    deactivate,
    syncState,
    enqueueFx,
    resetFx,
    isActive: () => active,
    getCameraMode: () => (scene && scene.getCameraMode ? scene.getCameraMode() : 'pov'),
    toggleCameraMode: () => {
      if (scene && scene.toggleCameraMode) scene.toggleCameraMode();
    },
    setCameraMode: (mode) => {
      if (scene && scene.setCameraMode) scene.setCameraMode(mode);
    },
    adjustZoom: (delta) => {
      if (scene && scene.adjustZoom) scene.adjustZoom(delta);
    },
    focusPlayer: (playerId) => {
      if (scene && scene.focusPlayer) scene.focusPlayer(playerId);
    },
    clearFocus: () => {
      if (scene && scene.clearFocus) scene.clearFocus();
    },
  };
})();
