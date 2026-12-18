'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { CardCatalog, cardCatalog } = require('../public/games/cardCatalog');
const { LL_CARDS } = require('../game/loveLetter/rules');
const { EK_CARDS } = require('../game/explodingKittens/rules');
const { BANG_ROLES, BANG_CHARACTERS, BANG_CARDS } = require('../game/bang/rules');
const { KOT_MONSTERS, KOT_CARDS } = require('../game/kingOfTokyo/rules');

function makeClassList(initial = []) {
  const set = new Set(initial);
  return {
    add: (...cls) => cls.forEach((c) => set.add(c)),
    remove: (...cls) => cls.forEach((c) => set.delete(c)),
    toggle: (c, force) => {
      if (force === undefined) {
        if (set.has(c)) set.delete(c);
        else set.add(c);
      } else if (force) set.add(c);
      else set.delete(c);
    },
    contains: (c) => set.has(c),
  };
}

function makeFakeElement() {
  const listeners = {};
  return {
    classList: makeClassList(),
    dataset: {},
    innerHTML: '',
    textContent: '',
    value: '',
    addEventListener: (ev, fn) => {
      listeners[ev] = fn;
    },
    querySelectorAll: () => [],
    trigger: (ev, eventObj = {}) => {
      if (listeners[ev]) listeners[ev](eventObj);
    },
  };
}

test('1. Default CardCatalog registers the 6 artwork games with complete card rosters', () => {
  assert.equal(cardCatalog.has('coup'), true);
  assert.equal(cardCatalog.has('love-letter'), true);
  assert.equal(cardCatalog.has('exploding-kittens'), true);
  assert.equal(cardCatalog.has('codenames'), true);
  assert.equal(cardCatalog.has('bang'), true);
  assert.equal(cardCatalog.has('king-of-tokyo'), true);

  assert.equal(cardCatalog.has('werewolf'), false);
  assert.equal(cardCatalog.has('secret-hitler'), false);
  assert.equal(cardCatalog.has('undercover'), false);
  assert.equal(cardCatalog.list().length, 6);

  const coup = cardCatalog.get('coup');
  const ll = cardCatalog.get('love-letter');
  const ek = cardCatalog.get('exploding-kittens');
  const cn = cardCatalog.get('codenames');
  const bg = cardCatalog.get('bang');
  const kot = cardCatalog.get('king-of-tokyo');

  assert.equal(coup.cards.length, 6);
  assert.equal(ll.cards.length, 17);
  assert.equal(ek.cards.length, 54);
  assert.equal(cn.cards.length, 4);
  assert.equal(bg.cards.length, 42);
  assert.equal(kot.cards.length, 44);

  const cnVariantCount = cn.cards.reduce((sum, c) => sum + (c.variants ? c.variants.length : 0), 0);
  assert.equal(cnVariantCount, 9);

  // Cross-check IDs match backend rules exactly
  const llCatalogIds = new Set(ll.cards.map((c) => c.id));
  for (const id of Object.keys(LL_CARDS)) {
    assert.ok(llCatalogIds.has(id), `Missing Love Letter card in catalog: ${id}`);
  }
  const ekCatalogIds = new Set(ek.cards.map((c) => c.id));
  for (const id of Object.keys(EK_CARDS)) {
    assert.ok(ekCatalogIds.has(id), `Missing Exploding Kittens card in catalog: ${id}`);
  }
  const bgCatalogIds = new Set(bg.cards.map((c) => c.id));
  for (const id of [
    ...Object.keys(BANG_ROLES),
    ...Object.keys(BANG_CHARACTERS),
    ...Object.keys(BANG_CARDS),
  ]) {
    assert.ok(bgCatalogIds.has(id), `Missing BANG! card in catalog: ${id}`);
  }
  const kotCatalogIds = new Set(kot.cards.map((c) => c.id));
  for (const id of [...Object.keys(KOT_MONSTERS), ...Object.keys(KOT_CARDS)]) {
    assert.ok(kotCatalogIds.has(id), `Missing King of Tokyo card in catalog: ${id}`);
  }
});

test('2. Every card image and variant image in all 6 catalogs exists on disk (>0 bytes)', () => {
  const publicDir = path.join(__dirname, '..', 'public');
  const checkedPaths = new Set();

  for (const catalog of cardCatalog.list()) {
    for (const card of catalog.cards) {
      const imgs = [card.image, ...(card.variants || []).map((v) => v.image)];
      for (const relUrl of imgs) {
        assert.ok(relUrl.startsWith('/assets/'), `Unexpected image path: ${relUrl}`);
        const fullPath = path.join(publicDir, relUrl.replace(/^\//, ''));
        assert.ok(fs.existsSync(fullPath), `Missing card asset on disk: ${relUrl}`);
        const stat = fs.statSync(fullPath);
        assert.ok(stat.size > 0, `Empty card asset on disk: ${relUrl}`);
        checkedPaths.add(relUrl);
      }
    }
  }

  // 6 (coup) + 17 (love-letter) + 54 (ek) + 9 (codenames) + 42 (bang) + 44 (king-of-tokyo) = 172 distinct artwork files
  assert.equal(checkedPaths.size, 172);
});

test('3. getCards filters by room config (Coup, Love Letter, Exploding Kittens) and Vietnamese search', () => {
  // Coup 5 vs 6 role mode
  const coup5 = cardCatalog.getCards('coup', {
    state: { gameType: 'coup', config: { roleMode: 5, copiesPerRole: 3 } },
  });
  assert.equal(coup5.allCardsCount, 6);
  assert.equal(coup5.activeCount, 5);
  assert.equal(coup5.hasInactive, true);
  assert.equal(coup5.cards.find((c) => c.id === 'INQUISITOR').isActive, false);

  const coup6 = cardCatalog.getCards('coup', {
    state: { gameType: 'coup', config: { roleMode: 6, copiesPerRole: 4 } },
  });
  assert.equal(coup6.activeCount, 6);
  assert.equal(coup6.hasInactive, false);
  assert.equal(coup6.cards.find((c) => c.id === 'DUKE').displayCopies, '×4 lá');

  // Love Letter 16 vs 32 cards
  const ll16 = cardCatalog.getCards('love-letter', {
    state: {
      gameType: 'love-letter',
      players: [{ id: '1' }, { id: '2' }],
      lobbyConfigs: { 'love-letter': { deckMode: 'AUTO', effectiveDeckSize: 16 } },
    },
  });
  assert.equal(ll16.activeCount, 8);
  assert.equal(ll16.cards.find((c) => c.id === 'GUARD').displayCopies, '×5 lá');
  assert.equal(ll16.cards.find((c) => c.id === 'BISHOP').isActive, false);

  const ll32 = cardCatalog.getCards('love-letter', {
    state: {
      gameType: 'love-letter',
      players: [{ id: '1' }, { id: '2' }, { id: '3' }, { id: '4' }, { id: '5' }],
      lobbyConfigs: { 'love-letter': { deckMode: 'AUTO', effectiveDeckSize: 32 } },
    },
  });
  assert.equal(ll32.activeCount, 17);
  assert.equal(ll32.cards.find((c) => c.id === 'GUARD').displayCopies, '×8 lá');
  assert.equal(ll32.cards.find((c) => c.id === 'BISHOP').isActive, true);

  // Exploding Kittens core + imploding = 13 + 6 = 19 active cards
  const ekImplodingOnly = cardCatalog.getCards('exploding-kittens', {
    state: {
      gameType: 'exploding-kittens',
      lobbyConfigs: { 'exploding-kittens': { expansions: ['imploding'] } },
    },
    onlyActive: true,
  });
  assert.equal(ekImplodingOnly.activeCount, 19);
  assert.equal(ekImplodingOnly.cards.length, 19);

  // Accent-insensitive Vietnamese search
  const ekSearch = cardCatalog.getCards('exploding-kittens', { query: 'meo no' });
  assert.ok(ekSearch.cards.some((c) => c.id === 'EXPLODING_KITTEN'));
  assert.ok(ekSearch.cards.some((c) => c.id === 'IMPLODING_KITTEN'));

  const llSearch = cardCatalog.getCards('love-letter', { query: 'linh canh' });
  assert.ok(llSearch.cards.some((c) => c.id === 'GUARD'));

  const bishopSearch = cardCatalog.getCards('love-letter', { query: 'giam muc' });
  assert.ok(bishopSearch.cards.some((c) => c.id === 'BISHOP'));

  // BANG! useCharacters: false marks 16 characters inactive (26 active out of 42)
  const bangNoChars = cardCatalog.getCards('bang', {
    state: { gameType: 'bang', lobbyConfigs: { bang: { ruleMode: 'house', useCharacters: false } } },
  });
  assert.equal(bangNoChars.allCardsCount, 42);
  assert.equal(bangNoChars.activeCount, 26);
  assert.equal(bangNoChars.cards.find((c) => c.id === 'BART_CASSIDY').isActive, false);
  assert.ok(bangNoChars.summary.includes('Luật Nhà'));

  const bangSearch = cardCatalog.getCards('bang', { query: 'thung ruou' });
  assert.ok(bangSearch.cards.some((c) => c.id === 'BARREL'));

  const kotSearchMonster = cardCatalog.getCards('king-of-tokyo', { query: 'khung long dien' });
  assert.ok(kotSearchMonster.cards.some((c) => c.id === 'GIGAZAUR'));
  const kotSearchCard = cardCatalog.getCards('king-of-tokyo', { query: 'lat keo' });
  assert.ok(kotSearchCard.cards.some((c) => c.id === 'PLOT_TWIST'));
});

test('4. mount/syncLobby/open/selectCard/close show for 4 artwork games and hide for other 3 games', () => {
  const modalEl = makeFakeElement();
  modalEl.classList.add('hidden');
  const titleEl = makeFakeElement();
  const subtitleEl = makeFakeElement();
  const tabsEl = makeFakeElement();
  const filtersEl = makeFakeElement();
  const searchWrapEl = makeFakeElement();
  const searchInputEl = makeFakeElement();
  const onlyActiveBtnEl = makeFakeElement();
  const countEl = makeFakeElement();
  const bodyEl = makeFakeElement();
  const gridEl = makeFakeElement();
  const detailEl = makeFakeElement();
  const closeBtnEl = makeFakeElement();
  const lobbyBtnEl = makeFakeElement();
  lobbyBtnEl.classList.add('hidden');
  const lobbyStripEl = makeFakeElement();
  lobbyStripEl.classList.add('hidden');

  let currentState = { gameType: 'love-letter', players: [{ id: '1' }, { id: '2' }] };

  const catalog = new CardCatalog(cardCatalog.list());
  catalog.mount({
    modalEl,
    titleEl,
    subtitleEl,
    tabsEl,
    filtersEl,
    searchWrapEl,
    searchInputEl,
    onlyActiveBtnEl,
    countEl,
    bodyEl,
    gridEl,
    detailEl,
    closeBtnEl,
    lobbyBtnEl,
    lobbyStripEl,
    getState: () => currentState,
  });

  // Hide for non-card games
  for (const nonCardGame of ['werewolf', 'secret-hitler', 'undercover']) {
    currentState = { gameType: nonCardGame, players: [] };
    assert.equal(catalog.syncLobby(currentState), false);
    assert.equal(lobbyBtnEl.classList.contains('hidden'), true);
    assert.equal(lobbyStripEl.classList.contains('hidden'), true);
  }

  // Show for Love Letter and render preview thumbnails
  currentState = {
    gameType: 'love-letter',
    players: [{ id: '1' }, { id: '2' }],
    lobbyConfigs: { 'love-letter': { deckMode: 'AUTO', effectiveDeckSize: 16 } },
  };
  assert.equal(catalog.syncLobby(currentState), true);
  assert.equal(lobbyBtnEl.classList.contains('hidden'), false);
  assert.equal(lobbyStripEl.classList.contains('hidden'), false);
  assert.ok(lobbyStripEl.innerHTML.includes('card-preview-thumb'));
  assert.ok(lobbyStripEl.innerHTML.includes('8/17 lá đang dùng'));

  // Open modal for Love Letter
  assert.equal(catalog.open('love-letter'), true);
  assert.equal(modalEl.classList.contains('hidden'), false);
  assert.ok(titleEl.textContent.includes('Love Letter'));
  assert.equal(tabsEl.innerHTML.match(/data-catalog-game="/g).length, 6);
  assert.equal(gridEl.innerHTML.match(/data-catalog-card="/g).length, 17);
  assert.ok(detailEl.innerHTML.includes('Sát Thủ'));

  // Select Princess on mobile opens detail view
  catalog.selectCard('PRINCESS', { openMobileDetail: true });
  assert.equal(bodyEl.classList.contains('mobile-detail-open'), true);
  assert.ok(detailEl.innerHTML.includes('Công Chúa'));
  assert.ok(detailEl.innerHTML.includes('/assets/love-letter/princess.webp'));

  // Close resets modal & mobile detail flag
  catalog.close();
  assert.equal(modalEl.classList.contains('hidden'), true);
  assert.equal(bodyEl.classList.contains('mobile-detail-open'), false);
});

test('5. Every SVG card asset under public/assets is well-formed XML (no unescaped ampersands)', () => {
  const assetsDir = path.join(__dirname, '..', 'public', 'assets');
  const svgFiles = [];

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(fullPath);
      else if (entry.name.endsWith('.svg')) svgFiles.push(fullPath);
    }
  }

  walk(assetsDir);
  assert.ok(svgFiles.length > 0, 'Expected SVG files under public/assets');

  for (const file of svgFiles) {
    const relPath = path.relative(path.join(__dirname, '..'), file);
    const content = fs.readFileSync(file, 'utf8');
    const stripped = content.replace(/<!--[\s\S]*?-->/g, '').trim();
    assert.ok(stripped.startsWith('<svg'), `SVG does not start with <svg: ${relPath}`);
    assert.ok(stripped.endsWith('</svg>'), `SVG does not end with </svg>: ${relPath}`);
    assert.doesNotMatch(
      stripped,
      /&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/,
      `Unescaped ampersand in SVG XML: ${relPath}`
    );
  }
});
