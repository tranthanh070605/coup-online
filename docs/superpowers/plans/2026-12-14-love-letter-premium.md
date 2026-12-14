# Love Letter Premium Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement **Love Letter Premium** (2–8 players, 17 unique character classes across 16/32-card decks) as the 4th pluggable board game in `coup-online`, featuring a royal Round-Table UI (`RoundTable` + `BaseTableFX`), 18 cropped AI card artwork assets, and comprehensive unit + smoke tests.

**Architecture:** The backend implements `LoveLetterGame extends BaseGame` (`game/games/loveLetter.js`) delegating pure rules/validation to `game/loveLetter/rules.js` and stateful turn/round progression to `game/loveLetter/engine.js`, registered in `game/registry.js` without altering `server.js` or `game/roomManager.js`. The frontend registers a `love-letter` plugin (`public/games/loveLetter.js`) with `LoveLetterFX extends BaseTableFX` (`public/games/loveLetterFx.js`) and royal burgundy/gold styling (`public/games/loveLetter.css`), rendering 18 AI-generated assets from `public/assets/love-letter/` inside crisp HTML/CSS card frames.

**Tech Stack:** Node.js `>=18.0.0`, `node:test`, `node:assert/strict`, Express `^4.21.2`, Socket.IO `^4.8.1`, Vanilla HTML/CSS/JS, built-in `image-generator` subagent, zero-dependency Node.js PNG slicing.

**Spec:** `docs/superpowers/specs/2026-12-14-love-letter-premium-design.md`

---

## Global Constraints

- Node.js `>=18.0.0`, RAM-only state, zero new runtime dependencies in `package.json`.
- Do NOT modify `server.js` or `game/roomManager.js`.
- Implement all **17 unique characters** (16-card Classic deck default for 2–4p; 32-card Premium deck auto for 5–8p and optional via Lobby `deckMode: 'PREMIUM_32'` for 2–4p) matching Spec §4 exactly.
- Timers: `FIRST_PLAYER_PICK` = `90000ms` (1p30s), `FIRST_PLAYER_RESULT` = `4500ms`, `PLAY_CARD` default = `90000ms` (Lobby `turnTimeoutSec` ∈ `{60, 90, 120}`), `RESOLVE_CARD` = `25000ms`, `ROUND_OVER` = `12000ms`.
- Vietnamese UI copy; zero text/numbers baked into AI portraits; keep `LL_CARDS` and `LL_PHASE_DURATIONS_MS` synchronized between backend (`rules.js`) and frontend (`public/games/loveLetter.js`).
- Strict privacy in `sanitizeStateForPlayer`; eliminated players are muted from `ll:chat` and `ll:react` during `LL_PLAY_CARD` and `LL_RESOLVE_CARD` and unmuted on `LL_ROUND_OVER` and `GAME_OVER`.
- Tiebreak round when 2+ players tie at `>= targetTokens`: all players in the room play normally until a sole leader remains at `>= targetTokens`.

## Review Focus

1. **Guard vs Assassin passive (any guessed number) + empty-deck draw + Guard player's Constable trigger** — when an Assassin holder is targeted by Guard with *any* valid guess, the Guard player is eliminated (and triggers their own Constable if already in discards) while the Assassin holder survives, discards Assassin, and draws a replacement (falling back to `burnedHiddenCard` if `deck` is empty). Pinned in Task 2 test `Assassin counter-kills Guard regardless of guess, draws hidden card on empty deck, and triggers Guard player Constable`.
2. **Showdown Princess (8) vs Bishop (9) + Count bonuses + 3rd player >8 effective score + discard-sum tiebreaker** — Princess always beats Bishop at showdown even though `9 > 8`, while a non-Bishop survivor with `effectiveValue >= 9` (e.g., `7 + 2 Counts = 9`) still beats Princess; ties break by highest sum of discard values. Pinned in Task 1 test `resolveShowdownWinners enforces Princess beats Bishop, Count bonuses, and discard-sum tiebreaker`.
3. **Sycophant forced targeting across Cardinal (2 targets), Prince (self-target), Handmaid bypass, and single-card expiration** — `sycophantTargetId` forces legal inclusion on the very next card played (even if multi-target or self-targetable) and clears immediately after that card is played, even if that card has no targets (`HANDMAID`, `COUNT`, etc.) or bypasses an illegal target. Pinned in Task 1 (`getLegalTargetsForCard enforces Sycophant and no-target fallback`) and Task 2 (`Sycophant enforces legal target on next card only and clears immediately`).
4. **Constable passive (discards only, not in hand) + mid-round immediate win + simultaneous tiebreak round** — Constable grants +1 Heart only if already in discards before elimination, immediately ends the match if `tokens >= targetTokens`, and simultaneous `>= targetTokens` ties (via Jester + round winner) launch a full-table tiebreak round. Pinned in Task 2 tests `Constable rewards only when already in discards and can win mid-round` and `simultaneous Jester and round win tie starts full-table tiebreak round`.
5. **Privacy sanitization & anti-ghosting mute** — `sanitizeStateForPlayer` strips `deck`, `burnedHiddenCard`, opponent hands (outside `LL_ROUND_OVER`/`GAME_OVER`), and foreign `pendingResolve`/`privateNotices`; eliminated players cannot send `ll:chat` or `ll:react` until `LL_ROUND_OVER`. Pinned in Task 2 test `sanitizeStateForPlayer hides secret state and mutes eliminated players mid-round`.

---

### Task 1: Rules, Deck Definitions, Target Validation & Showdown Resolver

**Files:**
- Create: `game/loveLetter/rules.js`
- Create: `test/loveLetter.test.js`

**Interfaces:**
- Consumes: none (pure module).
- Produces (exported from `game/loveLetter/rules.js`):
  - `LL_LIMITS = { MIN: 2, MAX: 8 }`
  - `LL_DECK_MODES = { AUTO: 'AUTO', PREMIUM_32: 'PREMIUM_32' }`
  - `LL_TURN_TIMEOUT_OPTIONS = [60, 90, 120]`
  - `LL_PHASES = { LL_FIRST_PLAYER_PICK, LL_FIRST_PLAYER_RESULT, LL_PLAY_CARD, LL_RESOLVE_CARD, LL_ROUND_OVER }` (plus `'LOBBY'` and `'GAME_OVER'` string constants used by engine)
  - `LL_DEFAULT_TIMERS_MS = { FIRST_PLAYER_PICK: 90000, FIRST_PLAYER_RESULT: 4500, PLAY_CARD: 90000, RESOLVE_CARD: 25000, ROUND_OVER: 12000 }`
  - `LL_REACTIONS = { TRUST: 'TRUST', SUSPECT: 'SUSPECT' }`
  - `LL_REACTION_COOLDOWN_MS = 2000`
  - `LL_CARDS`: map of all 17 unique card IDs (`ASSASSIN`, `JESTER`, `GUARD`, `PRIEST`, `CARDINAL`, `BARON`, `BARONESS`, `HANDMAID`, `SYCOPHANT`, `PRINCE`, `COUNT`, `KING`, `CONSTABLE`, `COUNTESS`, `DOWAGER_QUEEN`, `PRINCESS`, `BISHOP`) with `{ id, value, name, copies16, copies32, targetRule, needsGuess, shortDesc }`
  - `LL_CARD_LIST`: ordered array sorted by `(value, id)`
  - `getTargetTokens(playerCount) -> number`
  - `getEffectiveDeckSize(playerCount, deckMode) -> 16 | 32`
  - `createDeck(deckSize) -> CardInstance[]` (each `{ uid, id, value, name }`, shuffled)
  - `createDefaultLLConfig() -> { deckMode: 'AUTO', turnTimeoutSec: 90 }`
  - `validateLLConfig(patch, playerCount) -> { ok: boolean, config?: object, error?: string }`
  - `mustDiscardCountess(hand) -> boolean`
  - `getValidGuessValues(deckSize) -> number[]`
  - `getLegalTargetsForCard(cardId, actorId, players, sycophantTargetId) -> { mode: 'NONE' | 'OTHER_ONE' | 'ANY_ONE' | 'ONE_OR_TWO_OTHERS' | 'TWO_ANY', eligibleIds: string[], forcedTargetId: string | null, canPlayWithNoTarget: boolean }`
  - `resolveShowdownWinners(survivors) -> { winners: object[], scores: Array<{ playerId, baseValue, countBonus, effectiveValue, discardSum }> }`

- [ ] **Step 1: Write the failing unit tests in `test/loveLetter.test.js` for rules, target validation & showdown**

Create `test/loveLetter.test.js` with `node:test` and `node:assert/strict` asserting:
1. `deckComposition`: `createDeck(16)` returns 16 cards across 8 classic IDs (`GUARD:5, PRIEST:2, BARON:2, HANDMAID:2, PRINCE:2, KING:1, COUNTESS:1, PRINCESS:1`); `createDeck(32)` returns 32 cards across all 17 unique IDs (`ASSASSIN:1, JESTER:1, GUARD:8, PRIEST:2, CARDINAL:2, BARON:2, BARONESS:2, HANDMAID:2, SYCOPHANT:2, PRINCE:2, COUNT:2, KING:1, CONSTABLE:1, COUNTESS:1, DOWAGER_QUEEN:1, PRINCESS:1, BISHOP:1`).
2. `targetTokensAndDeckSize`: `getTargetTokens` returns `2→7, 3→5, 4→4, 5→4, 8→4`; `getEffectiveDeckSize(3, 'AUTO') === 16`, `getEffectiveDeckSize(3, 'PREMIUM_32') === 32`, `getEffectiveDeckSize(5, 'AUTO') === 32`.
3. `mustDiscardCountess`: `true` for `[COUNTESS, KING]` and `[COUNTESS, PRINCE]`; `false` for `[COUNTESS, CONSTABLE]` and `[COUNTESS, COUNT]`.
4. `getLegalTargetsForCard enforces Sycophant and no-target fallback`:
   - Other players all Handmaid-protected → `GUARD` sets `canPlayWithNoTarget: true, eligibleIds: []`; `PRINCE` sets `eligibleIds: [actorId]`; `CARDINAL` (2 alive, 1 protected) sets `canPlayWithNoTarget: true`.
   - `sycophantTargetId` set to alive unprotected player `p2` → `forcedTargetId === 'p2'` for `GUARD`, `CARDINAL`, `PRINCE`; `sycophantTargetId === actorId` → `forcedTargetId === null` for `GUARD` (bypassed) and `forcedTargetId === actorId` for `PRINCE`/`CARDINAL`; `sycophantTargetId` Handmaid-protected → `forcedTargetId === null` (bypassed).
5. `resolveShowdownWinners enforces Princess beats Bishop, Count bonuses, and discard-sum tiebreaker`:
   - `Princess (8)` beats `Bishop (9)`.
   - Non-Bishop with `Dowager Queen (7) + 2 Count in discards = 9` beats `Princess (8)` while `Bishop (9)` loses to `Princess (8)`.
   - Equal effective value (`King 6 + 1 Count = 7` vs `Dowager Queen 7`) breaks tie by higher sum of discarded card values; equal discard sums return both survivors as winners.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/loveLetter.test.js`
Expected: FAIL with `Cannot find module '../game/loveLetter/rules'`

- [ ] **Step 3: Implement `game/loveLetter/rules.js`**

Implement all constants, card definitions, `validateLLConfig`, `mustDiscardCountess`, `getValidGuessValues`, `getLegalTargetsForCard`, and `resolveShowdownWinners` cleanly.
For `resolveShowdownWinners`, first determine if any survivor holds `PRINCESS`; if both a `PRINCESS` holder and a `BISHOP` holder survive, compute `effectiveValue` (`hand.value + countDiscards`) normally for everyone *except* rank `BISHOP` below `PRINCESS` (effective comparison score capped below `PRINCESS`'s score when `hasPrincess` is true) so `7 + 2 Count = 9` still beats `PRINCESS (8)` while `BISHOP (9)` never beats `PRINCESS (8)`, then break ties by `discardSum`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test test/loveLetter.test.js`
Expected: PASS (5/5 tests)

- [ ] **Step 5: Commit Task 1**

```bash
git add game/loveLetter/rules.js test/loveLetter.test.js
git commit -m "feat(love-letter): add rules, 17-card deck definitions, and showdown resolver"
```

---

### Task 2: Love Letter Engine, `BaseGame` Plugin Wrapper & Registry Registration

**Files:**
- Create: `game/loveLetter/engine.js`
- Create: `game/games/loveLetter.js`
- Modify: `game/registry.js`
- Modify: `test/loveLetter.test.js`

**Interfaces:**
- Consumes:
  - `game/loveLetter/rules.js` exports from Task 1
  - `game/firstPlayerChallenge.js` (`createChallengeState`, `submitPick`, `resolveChallenge`, `sanitizeChallengeForPlayer`)
  - `game/fxQueue.js` (`initFxState`, `pushFxEvent`, `clearFxEvents`, `snapshotFxEvents`)
  - `game/baseGame.js` (`BaseGame`)
- Produces:
  - `createLoveLetterEngine(onStateChange, timersOverride)` returning `{ destroyRoom, syncConfigForPlayerCount, updateConfig, startGame, restartToLobby, handleFirstPlayerPick, handleSkipFirstPlayerResult, handlePlayCard, handleResolveAction, handleNextRound, handleChat, handleReaction, buildLobbyConfigView, sanitizeStateForPlayer }`
  - `LoveLetterGame extends BaseGame` with `id: 'love-letter'`, `name: 'Love Letter'`, `icon: '💌'`, `minPlayers: 2`, `maxPlayers: 8`, `events: ['ll:firstPlayerPick', 'll:skipFirstPlayerResult', 'll:playCard', 'll:resolveAction', 'll:nextRound', 'll:chat', 'll:react']`
  - Registered in `game/registry.js` alongside Coup, Werewolf, and Secret Hitler.

- [ ] **Step 1: Add engine & integration tests to `test/loveLetter.test.js`**

Add tests using `createRoomManager` (`mgr.selectGame(room, hostId, 'love-letter')`, `mgr.handleGameEvent(room, playerId, event, payload)`) and deterministic `room.ll` deck/hand rigging helper (matching `test/secretHitler.test.js` style) covering:
1. `Lobby config & 2p vs 3+p setup`: validates `deckMode` (`AUTO`/`PREMIUM_32`, 5–8p forced 32), `turnTimeoutSec` (`60`/`90`/`120`), 2p round creates 1 `burnedHiddenCard` + 3 `burnedFaceUpCards`, 3p creates 1 `burnedHiddenCard` + 0 face-up burned cards.
2. `Round 1 90s first-player challenge & Round 2 winner starts first`: checks `LL_FIRST_PLAYER_PICK` timer `>= 85000ms` by default, completion transitions to `LL_PLAY_CARD` with active player holding 2 cards, and Round 2 starts directly in `LL_PLAY_CARD` with Round 1's winner going first.
3. `Guard hit/miss & Countess forced discard & Princess self-discard`: Guard eliminates on matching guess; misses cleanly; holding `COUNTESS + PRINCE` rejects playing `PRINCE`; playing `PRINCESS` eliminates actor immediately.
4. `Assassin counter-kills Guard regardless of guess, draws hidden card on empty deck, and triggers Guard player Constable`: Guard guessing *any* value (`2` or `8`) on Assassin holder eliminates Guard player, triggers Guard player's `CONSTABLE` (if in discards) for +1 Heart, discards Assassin, and draws `burnedHiddenCard` when `deck` is empty.
5. `Priest, Baroness (1 & 2 targets), Cardinal (swap + PEEK_PICK + self-swap auto-peek), King`: verifies `LL_RESOLVE_CARD` kinds (`PRIEST_PEEK`, `BARONESS_PEEK`, `CARDINAL_PEEK_PICK`, `CARDINAL_PEEK_SHOW`), actual hand swaps, and auto-show when Cardinal swaps self + target.
6. `Baron & Dowager Queen comparison & privateNotices`: Baron eliminates lower value (tie survives); Dowager Queen eliminates higher value (tie survives); Count in discards does NOT add to Baron/Dowager Queen; `privateNotices` delivered only to actor & target.
7. `Handmaid shield, Sycophant enforces legal target on next card only and clears immediately`: Handmaid clears at start of actor's next turn; Sycophant forces target on next card (including Cardinal/Prince) and clears immediately even if next card is `COUNT` or `HANDMAID`.
8. `Prince self/other discard & Princess discard elimination`: Prince forces target to discard hand and draw replacement (using `burnedHiddenCard` on empty deck); discarding `PRINCESS` eliminates target without drawing.
9. `Bishop guess +1 Heart & target keep vs redraw`: Bishop guessing correctly grants +1 Heart immediately without eliminating target, opens `BISHOP_DECIDE`, target choosing `BISHOP_REDRAW` discards & draws (eliminating if discarding `PRINCESS`); does NOT trigger `ASSASSIN` passive.
10. `Constable rewards only when already in discards and can win mid-round`: eliminated while holding `CONSTABLE` in hand gives 0 Hearts; eliminated with `CONSTABLE` already in discards gives +1 Heart and triggers `GAME_OVER` if `tokens >= targetTokens`.
11. `Jester reward & simultaneous Jester and round win tie starts full-table tiebreak round`: Jester grants +1 Heart when marked target wins round (even if Jester owner was eliminated); if Jester owner and round winner both reach `targetTokens` tied, `LL_ROUND_OVER` leads into a full-table tiebreak round (all players alive) until a sole leader wins `GAME_OVER`.
12. `sanitizeStateForPlayer hides secret state and mutes eliminated players mid-round`: verifies `deck`, `burnedHiddenCard`, opponent `hand`, foreign `pendingResolve.revealedCards`, and foreign `privateNotices` are hidden; verifies eliminated player receives `{ ok: false }` on `ll:chat` and `ll:react` during `LL_PLAY_CARD` and `{ ok: true }` once in `LL_ROUND_OVER`.
13. `Timeout auto-play & restartToLobby`: simulates `PLAY_CARD` timeout auto-playing legal card (respecting Countess/Sycophant) and verifies `restartToLobby` resets room cleanly to `LOBBY`.

- [ ] **Step 2: Run test to verify new tests fail**

Run: `node --test test/loveLetter.test.js`
Expected: FAIL with `Cannot find module './games/loveLetter'` or engine missing errors.

- [ ] **Step 3: Implement `game/loveLetter/engine.js`, `game/games/loveLetter.js`, and register in `game/registry.js`**

Structure `game/loveLetter/engine.js` with clean, single-purpose helpers:
- Timer management using `_stepSeq` + `_timerHandle` (`bumpStep`, `schedulePhaseTimer`, `destroyRoom`).
- Round lifecycle (`startRound`, `beginTurn` with auto-draw + Handmaid clear, `advanceTurnOrShowdown`, `eliminatePlayer` checking `CONSTABLE` in `discards` and `checkImmediateMatchWin`, `finishRound` handling `JESTER`, match win vs tiebreak round).
- Card resolver (`handlePlayCard`, `resolvePlayedCard`, `handleResolveAction`) validating `mustDiscardCountess`, `getLegalTargetsForCard`, `sycophantTargetId` enforcement & immediate clearing, `ASSASSIN` counter on `GUARD`, `CARDINAL` swap + pick/show, `BARONESS` 1–2 peeks, `BISHOP` +1 Heart & `BISHOP_DECIDE`, `BARON`/`DOWAGER_QUEEN` `privateNotices`, and `fxQueue` events (`LL_DEAL`, `LL_DRAW`, `LL_PLAY_CARD`, `LL_SHIELD`, `LL_PEEK`, `LL_COMPARE`, `LL_SWAP`, `LL_ELIMINATE`, `LL_ASSASSIN_COUNTER`, `LL_HEART_GAIN`, `LL_JESTER_MARK`, `LL_SYCOPHANT_MARK`, `LL_SYCOPHANT_CLEAR`).
- `handleChat` (single table channel, max 300 chars, muted when `!p.alive` during `LL_PLAY_CARD`/`LL_RESOLVE_CARD`) and `handleReaction` (2s cooldown, muted when `!p.alive` during active play, emits `SEAT_REACTION`).
- `sanitizeStateForPlayer(room, viewerPlayerId)` enforcing all privacy rules in Spec §6.4 plus `revealedCounts` summary for the deck tracker.

Create `game/games/loveLetter.js` (`LoveLetterGame extends BaseGame`) and register it in `game/registry.js`.

- [ ] **Step 4: Run full test suite to verify everything passes**

Run: `node --test`
Expected: PASS (all existing tests + all Love Letter tests pass with 0 failures)

- [ ] **Step 5: Commit Task 2**

```bash
git add game/loveLetter/engine.js game/games/loveLetter.js game/registry.js test/loveLetter.test.js
git commit -m "feat(love-letter): implement engine, BaseGame plugin, and unit tests"
```

---

### Task 3: Generate & Slice 18 Royal Card Artwork Assets

**Files:**
- Create: `public/assets/love-letter/assassin.png`
- Create: `public/assets/love-letter/jester.png`
- Create: `public/assets/love-letter/guard.png`
- Create: `public/assets/love-letter/priest.png`
- Create: `public/assets/love-letter/cardinal.png`
- Create: `public/assets/love-letter/baron.png`
- Create: `public/assets/love-letter/baroness.png`
- Create: `public/assets/love-letter/handmaid.png`
- Create: `public/assets/love-letter/sycophant.png`
- Create: `public/assets/love-letter/prince.png`
- Create: `public/assets/love-letter/count.png`
- Create: `public/assets/love-letter/king.png`
- Create: `public/assets/love-letter/constable.png`
- Create: `public/assets/love-letter/countess.png`
- Create: `public/assets/love-letter/dowager_queen.png`
- Create: `public/assets/love-letter/princess.png`
- Create: `public/assets/love-letter/bishop.png`
- Create: `public/assets/love-letter/card-back.png`

**Interfaces:**
- Produces: 18 static PNG files served under `/assets/love-letter/<id>.png` and `/assets/love-letter/card-back.png`.

- [ ] **Step 1: Generate 4 `2×2` portrait grids + Bishop + Card Back via `image-generator` subagent (5–6 calls total)**

Invoke `image-generator` with strict prompt rules: Renaissance royal court oil-painting style, rich burgundy/crimson & antique gold palette, centered chest-up portrait per quadrant separated cleanly without overlapping, **NO text, NO numbers, NO borders, NO card frames**:
1. Grid 1 (`grid1.png` in artifact scratch): Top-Left `GUARD` (royal halberdier in plumed helmet & plate), Top-Right `PRIEST` (scholarly priest holding sealed parchment), Bottom-Left `BARON` (stern nobleman in fur-trimmed velvet coat holding a red rose), Bottom-Right `HANDMAID` (young royal maid in violet gown looking poised).
2. Grid 2 (`grid2.png`): Top-Left `PRINCE` (charismatic young prince in crimson cape), Top-Right `KING` (bearded monarch with golden crown & ermine robe), Bottom-Left `COUNTESS` (aristocratic blonde lady holding an ornate fan), Bottom-Right `PRINCESS` (radiant Princess Annette in royal sapphire-and-gold ballgown with pearl tiara).
3. Grid 3 (`grid3.png`): Top-Left `ASSASSIN` (hooded rogue in shadows holding a concealed dagger), Top-Right `JESTER` (mischievous court jester in crimson-and-gold motley), Bottom-Left `CARDINAL` (imposing cardinal in scarlet vestments & biretta), Bottom-Right `BARONESS` (sharp-eyed noblewoman in emerald-gold Renaissance dress).
4. Grid 4 (`grid4.png`): Top-Left `SYCOPHANT` (sly courtier offering a golden goblet), Top-Right `COUNT` (decorated veteran nobleman in dark breastplate & sash), Bottom-Left `CONSTABLE` (watch captain with gold badge & baton), Bottom-Right `DOWAGER_QUEEN` (dignified silver-haired queen mother in teal-and-gold cloak).
5. Individual/Pair (`bishop.png` and `card-back.png` in artifact scratch): `BISHOP` (solemn bishop in ornate mitre holding gilded crosier) and `card-back` (symmetrical crimson velvet & antique gold filigree card back featuring a central red wax seal with a golden heart crest, no text).

- [ ] **Step 2: Slice the 4 `2×2` grids & normalize all 18 PNGs into `public/assets/love-letter/`**

Write a temporary Node.js script in `<Artifact Directory>/scratch/slice_cards.js` (using Node built-in `zlib` + CRC32 for PNG, or temporary `sharp` in `/tmp` if any generated file is JPEG/WebP; keeping `package.json` untouched) that crops each `2×2` grid cleanly (trimming ~3% outer/inner seam padding so no bleed shows) and writes all 18 PNGs to `public/assets/love-letter/`.

- [ ] **Step 3: Verify all 18 assets exist and inspect visual quality**

Run: `ls -lh public/assets/love-letter/`
Expected: 18 `.png` files (`> 5KB` each).
Read sample portraits (`princess.png`, `assassin.png`, `bishop.png`, `card-back.png`) with `read_file` to verify clean cropping, no text artifacts, and matching royal style.

- [ ] **Step 4: Commit Task 3**

```bash
git add public/assets/love-letter/
git commit -m "assets(love-letter): add 17 character portraits and royal card-back"
```

---

### Task 4: Love Letter FX Controller & Theme Stylesheet

**Files:**
- Create: `public/games/loveLetterFx.js`
- Create: `public/games/loveLetter.css`

**Interfaces:**
- Consumes: `window.TableFX.BaseTableFX`, `public/games/tableBase.css`, `/assets/love-letter/*.png`.
- Produces:
  - `window.LoveLetterFX` (`class LoveLetterFX extends window.TableFX.BaseTableFX`) implementing `getHandlers()` for `LL_DEAL`, `LL_DRAW`, `LL_PLAY_CARD`, `LL_SHIELD`, `LL_PEEK`, `LL_COMPARE`, `LL_SWAP`, `LL_ELIMINATE`, `LL_ASSASSIN_COUNTER`, `LL_HEART_GAIN`, `LL_JESTER_MARK`, `LL_SYCOPHANT_MARK`, `LL_SYCOPHANT_CLEAR`, plus `SEAT_REACTION` inherited from `BaseTableFX`.
  - `public/games/loveLetter.css` defining `.ll-*` royal burgundy-and-gold round-table theme, 3:4 portrait card frames, value badges, fanned mini discard cards, status badges, drawers, overlays, and `< 640px` mobile responsive rules.

- [ ] **Step 1: Implement `public/games/loveLetterFx.js`**

Extend `window.TableFX.BaseTableFX` following `public/games/secretHitlerFx.js` / `coupFx.js` patterns:
- `LL_DEAL`: stagger-fly card backs from `'deck'` to each `playerId` + toast.
- `LL_DRAW`: fly card back from `'deck'` to `ev.toId`.
- `LL_PLAY_CARD`: fly mini played card from `ev.fromId` to `'center'`, optional dashed beam to each target in `ev.targetIds`, toast summary.
- `LL_SHIELD`: golden shield pulse + toast on `ev.playerId`.
- `LL_PEEK`: eye beam from `ev.fromId` to each `ev.targetIds`.
- `LL_COMPARE`: dual crossed-sword beam + seat pulse between `ev.fromId` and `ev.toId`.
- `LL_SWAP`: bidirectional curved card arcs between `ev.playerA` and `ev.playerB`.
- `LL_ELIMINATE` & `LL_ASSASSIN_COUNTER`: heavy crimson hit pulse + dagger/skull token + toast.
- `LL_HEART_GAIN`: golden/crimson heart flying to `ev.toId` + `fx-gain` pulse + toast.
- `LL_JESTER_MARK`, `LL_SYCOPHANT_MARK`, `LL_SYCOPHANT_CLEAR`: colored token fly/pulse + subtle toast.

- [ ] **Step 2: Implement `public/games/loveLetter.css`**

Style `.ll-stage-shell`, `.ll-table-surface` (burgundy velvet `#2a0c16` with gilded `#d4af37` border), `.ll-seat-card` (badges, hearts, mini discard fan, active-turn glow, eliminated dim), `.ll-center-hub` (draw deck stack with `/assets/love-letter/card-back.png`, burned hidden/face-up slots, latest played card spotlight), `.ll-card` (3:4 frame with gold number badge, portrait `<img>`, Vietnamese name & effect footer, hover zoom), `.ll-action-bar`, `.ll-resolve-panel`, `.ll-private-notice`, `.ll-deck-grid`, and mobile breakpoints (`@media (max-width: 640px)`).

- [ ] **Step 3: Verify syntax**

Run: `node --check public/games/loveLetterFx.js`
Expected: exits 0 with no errors.

- [ ] **Step 4: Commit Task 4**

```bash
git add public/games/loveLetterFx.js public/games/loveLetter.css
git commit -m "feat(love-letter): add LoveLetterFX animations and royal palace theme CSS"
```

---

### Task 5: Frontend Plugin (`public/games/loveLetter.js`), HTML Views & Client Drawer Wiring

**Files:**
- Create: `public/games/loveLetter.js`
- Modify: `public/index.html`
- Modify: `public/client.js`

**Interfaces:**
- Consumes: `window.GameRegistry`, `window.RoundTable`, `window.TableFX`, `window.FirstPlayerUI`, `window.LoveLetterFX`, Backend sanitized state & `LOVE_LETTER_EVENTS` (`ll:*`).
- Produces:
  - Frontend plugin registered as `'love-letter'` via `window.GameRegistry.register({ id: 'love-letter', name: 'Love Letter', icon: '💌', minPlayers: 2, maxPlayers: 8, viewId: 'view-love-letter', lobbyContainerId: 'lobby-config-love-letter', rulesContentId: 'rules-content-love-letter', rulesTabLabel: '💌 Love Letter (2–8)', phaseDurationsMs, init, renderLobby, getStartStatus, renderGame, onStateChange, updateTimers, getNoteRoles })`.
  - DOM containers in `public/index.html`: `#lobby-config-love-letter`, `#view-love-letter`, `#rules-content-love-letter`, `#ll-chat-drawer`, `#ll-log-drawer`, `#ll-deck-drawer`, plus `<link rel="stylesheet" href="/games/loveLetter.css" />` and `<script>` tags for `loveLetterFx.js` and `loveLetter.js`.
  - Updated `showView()` in `public/client.js` hiding `#ll-chat-drawer`, `#ll-log-drawer`, `#ll-deck-drawer` when leaving `#view-love-letter`.

- [ ] **Step 1: Wire HTML containers & scripts in `public/index.html` and drawer cleanup in `public/client.js`**

1. In `public/index.html`:
   - Include `<link rel="stylesheet" href="/games/loveLetter.css" />` and update `<title>` / `<h1>` to include `Love Letter`.
   - Add `<button type="button" class="seg-btn" data-gametype="love-letter">💌 Love Letter (2–8 người)</button>` in `#cfg-gametype-group`.
   - Add `#lobby-config-love-letter` (deck mode buttons `AUTO` / `PREMIUM_32`, turn timeout buttons `60` / `90` / `120`, heart goal & card summary pill).
   - Add `#view-love-letter` (topbar, `#ll-arena`, `#ll-seats-layer`, `#ll-center-hub`, `#ll-fx-layer`, `#ll-self-dock` with hand cards + action bar + `privateNotices` + `LL_RESOLVE_CARD` overlay + `LL_FIRST_PLAYER_PICK`/`RESULT` stage + `LL_ROUND_OVER` & `GAME_OVER` summary panels).
   - Add `#rules-content-love-letter` detailing 16/32-card rules, heart goals, and all 17 character cards.
   - Add `#ll-chat-drawer`, `#ll-log-drawer`, `#ll-deck-drawer`, and `<script src="/games/loveLetterFx.js"></script>` + `<script src="/games/loveLetter.js"></script>` before `/client.js`.
2. In `public/client.js` `showView(activeViewId)`: add `if (activeViewId !== 'view-love-letter')` block to hide `#ll-chat-drawer`, `#ll-log-drawer`, `#ll-deck-drawer`.

- [ ] **Step 2: Implement `public/games/loveLetter.js`**

Implement all plugin lifecycle & interaction methods:
- Mirror `LL_CARDS` (with `img: '/assets/love-letter/<id>.png'`) and `LL_PHASE_DURATIONS_MS` (including `LL_FIRST_PLAYER_PICK: 90000`).
- `renderLobby` & `getStartStatus`: sync deck mode buttons (disabling 16-card `AUTO` override note when `>= 5` players), timeout selector, and `canStart` for `2–8` players.
- `renderGame`:
  - `LL_FIRST_PLAYER_PICK` / `LL_FIRST_PLAYER_RESULT`: use `window.FirstPlayerUI.renderChallengeControls` (`roleLabel: 'người đi đầu'`, `ll:firstPlayerPick`, `ll:skipFirstPlayerResult`).
  - Active round (`LL_PLAY_CARD`, `LL_RESOLVE_CARD`, `LL_ROUND_OVER`, `GAME_OVER`): render `RoundTable` seats (Hearts, `🛡️ Hầu Gái`, `🃏 Chú Hề`, `🎯 Bị Nịnh Bợ`, `💀 Đã loại`, discard fan clickable to inspect card modal/tooltip, click seat to select target when choosing a card or open reaction popover `👍 Tin tưởng` / `🤨 Nghi ngờ` via `ll:react`).
  - Bottom self dock: render 1–2 hand cards with portrait artwork, Countess forced-play lock & badge, contextual action bar for target(s) + guess number (`0, 2–9`) + Sycophant forced indicator + `Đánh lá này` button (`ll:playCard`).
  - Render `LL_RESOLVE_CARD` interaction box (`PRIEST_PEEK`, `BARONESS_PEEK`, `CARDINAL_PEEK_PICK`, `CARDINAL_PEEK_SHOW`, `BISHOP_DECIDE` with explicit Princess warning on redraw) and dismissible `privateNotices` for Baron/Dowager Queen.
  - Render `#ll-deck-drawer` (showing total `16`/`32`, remaining unknown count, and `revealed / total` per character), `#ll-chat-drawer` (with lock banner when eliminated during active play), `#ll-log-drawer`, and `getNoteRoles(state)` returning the 8 classic or 17 premium characters for the shared Notes drawer.
  - Trigger `fxController.enqueue(state.fxEvents)` and floating chat bubbles on new messages.

- [ ] **Step 3: Verify JavaScript syntax**

Run: `node --check public/games/loveLetter.js && node --check public/client.js`
Expected: exits 0 with no syntax errors.

- [ ] **Step 4: Commit Task 5**

```bash
git add public/games/loveLetter.js public/index.html public/client.js
git commit -m "feat(love-letter): add frontend plugin, round-table UI, and HTML wiring"
```

---

### Task 6: End-to-End Verification, Smoke Test & `AGENTS.md` Update

**Files:**
- Modify: `AGENTS.md`

- [ ] **Step 1: Run the entire `node:test` suite**

Run: `node --test`
Expected: PASS across `test/engine.test.js`, `test/werewolf.test.js`, `test/secretHitler.test.js`, `test/firstPlayerChallenge.test.js`, and `test/loveLetter.test.js` (0 failures, 0 skipped).

- [ ] **Step 2: Run live server & Socket.IO smoke test**

Start `server.js` on an ephemeral test port in a single node verification script (no background orphan left behind) and verify:
- `GET /health` returns `200 {"ok":true}`.
- `GET /assets/love-letter/princess.png`, `GET /assets/love-letter/card-back.png`, `GET /games/loveLetter.js`, `GET /games/loveLetterFx.js`, `GET /games/loveLetter.css` return `200`.
- Two Socket.IO clients create a room, join, select `love-letter`, start game (enters `LL_FIRST_PLAYER_PICK` with `~90s` timer), submit picks, skip result, and play a card cleanly with zero server errors.

Expected: Smoke script prints `SMOKE_OK` and exits 0.

- [ ] **Step 3: Update `AGENTS.md`**

Add Love Letter Premium (`game/games/loveLetter.js`, `game/loveLetter/*`, `public/games/loveLetter*.{js,css}`, `public/assets/love-letter/*`, `ll:*` socket events, `test/loveLetter.test.js` count, and `LL_CARDS` / `LL_PHASE_DURATIONS_MS` gotcha) to [AGENTS.md](file:///home/minhthanh/coup-online/AGENTS.md).

- [ ] **Step 4: Re-run `node --test` after final edit and commit**

Run: `node --test`
Expected: PASS (all tests green).

```bash
git add AGENTS.md
git commit -m "docs: document Love Letter Premium plugin in AGENTS.md"
```
