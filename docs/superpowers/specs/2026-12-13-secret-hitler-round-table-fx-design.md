# Design Spec: Secret Hitler Classic Parliament Round-Table UI & Inheritable Table/FX Architecture

**Date:** 2026-12-13  
**Status:** Approved by user  

## 1. Intent & Goals
1. Redesign **Secret Hitler** with an interactive round-table experience matching **Coup**, adapted to **Layout B** (2 Policy Boards strip above the round table) and a **Classic Parliament** visual theme (mahogany wood, antique brass gold, deep burgundy felt, sky-blue Liberal, crimson Fascist).
2. Add **player-to-player social interactions**:
   - Click any alive opponent seat (when not in a target-selection phase) to send a quick **Trust** (`👍 Tin tưởng`) or **Suspect** (`🤨 Nghi ngờ`) reaction with animated curved beam + temporary pill on the target seat, respecting Legislative silence and dead-player rules.
   - Display **floating chat bubbles** directly above the speaker's seat whenever a new chat message arrives (`table` channel public to all; `dead` channel visible only to dead players / `GAME_OVER`).
3. Add **3-tab Lobby Board Preview** (`5–6`, `7–8`, `9–10` players) so the user can inspect every board bracket's role distribution, Hitler visibility rule, and 6-slot Fascist track regardless of current lobby player count.
4. Refactor the round-table geometry, base FX CSS, backend FX queue, and frontend FX animation engine into an **inheritable, reusable architecture** (`game/fxQueue.js`, `roundTable.js`, `BaseTableFX` in `tableFx.js`, `tableBase.css`) used by both **Coup** and **Secret Hitler**, ready for future board games.

## 2. Architecture Overview

### Backend
- `game/fxQueue.js`: Shared FX event buffer helper (`initFxState`, `pushFxEvent`, `clearFxEvents`, `snapshotFxEvents`) with monotonic sequence numbers preserved across `restartToLobby`.
- `game/engine.js` (Coup): Uses `game/fxQueue.js` (`room._fxSeq`, `room.fxEvents`, `maxSize: 16`).
- `game/secretHitler/rules.js`: Exports `getAllBoardPreviews()`, `SH_REACTIONS`, `SH_REACTION_COOLDOWN_MS`.
- `game/secretHitler/engine.js` & `game/games/secretHitler.js`:
  - Uses `game/fxQueue.js` (`room._shFxSeq`, `room._shFxEvents`) and exposes `fxEvents` in `sanitizeStateForPlayer`.
  - Emits leak-free FX events for `DEAL_ROLES`, `PRESIDENT_SELECT`, `NOMINATE`, `VOTE_REVEAL`, `LEG_DRAW`, `LEG_PASS`, `POLICY_ENACT`, `CHAOS_POLICY`, `VETO_PROPOSE`, `VETO_DECIDE`, `EXEC_PEEK`, `EXEC_INVESTIGATE`, `EXEC_SPECIAL_ELECTION`, `EXEC_KILL`, and `SEAT_REACTION`.
  - Implements `sh:react` (`handleReaction`) with alive checks, Legislative silence check for President/Chancellor, and 2-second cooldown.

### Frontend
- `public/games/roundTable.js` (`window.RoundTable`): Shared clockwise opponent ordering, seat angle presets for 1–9 opponents (2–10 total players), and countdown formatting.
- `public/games/tableBase.css`: Shared `.fx-*` overlay, flying tokens, beams, toast, floating seat bubbles, reaction popover, and keyframe animations.
- `public/games/tableFx.js` (`window.TableFX.BaseTableFX`): Inheritable base class providing `[data-fx-anchor]` resolution across a unified `rootEl`, 4 atomic primitives (`flyToken`, `flyBatch`, `drawBeam`, `pulseSeat`, `showToast`), shared `showSeatBubble` & `showSeatReaction`, sequential FX queue, reconnect replay protection, and preference persistence.
- `public/games/coupFx.js` (`class CoupFX extends BaseTableFX`) & `public/games/secretHitlerFx.js` (`class SecretHitlerFX extends BaseTableFX`).
- `public/games/secretHitler.css` & `public/games/secretHitler.js`: Layout B stage shell (`#sh-stage-shell`) wrapping `#sh-boards-center` + `#sh-arena` + unified `#sh-fx-layer` so policy cards fly seamlessly from Chancellor/Draw Pile directly onto exact Liberal/Fascist board slots (`sh-lib-1..5`, `sh-fas-1..6`).
