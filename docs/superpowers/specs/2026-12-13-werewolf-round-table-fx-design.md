# Design Spec: Werewolf Round-Table UI, Audience-Scoped FX & Social Interactions

**Date:** 2026-12-13  
**Status:** Approved by user  

## 1. Intent & Goals
1. Redesign **Ma Sói (Werewolf)** into an interactive **5–10 player Round-Table UI** matching **Coup** and **Secret Hitler**, with the local player anchored at 6 o'clock (`#ww-self-seat`) and other villagers arranged clockwise around the table.
2. Implement the **Rừng Đêm & Bình Minh Lửa Trại (Night Forest & Dawn Campfire)** theme:
   - Night phases use deep moonlit forest indigo/slate tones with sleeping (`💤`) seat states and a compact night role-call stepper (`🛡️ → 🐺 → 🩸 → 👁️ → 🔮 → 🧪 → 🤐`).
   - Day phases shift to warm dawn/campfire tones; Hunter Shot uses crimson tension; Game Over highlights the winning team.
3. Support **direct click-on-seat targeting** for all interactive phases (Guard, Wolves/Tiebreak, Cursed Wolf, Wolf Seer, Seer, Witch Poison/Save, Mute Witch, Hunter Shot, Day Vote), while keeping confirm/lock/skip/save controls accessible in the center Quản trò Hub.
4. Implement **strictly audience-scoped FX (`_audience`)** so zero secret night information or disguised-timer info leaks across clients (`ALL`, `WOLVES`, `PLAYER`).
5. Add **3-button Werewolf seat reactions (`ww:react`)** during active non-night phases (`👍 Tin Dân`, `🐺 Nghi Sói`, `🎯 Kêu gọi treo`, 2s cooldown, blocked when muted or dead) and **3-channel floating chat bubbles** (`village`, `wolves`, `dead`) directly above the speaker's seat (including the local player's 6 o'clock seat).

## 2. Architecture Overview

### Backend
- `game/werewolf/rules.js`: Exports `WW_REACTIONS` (`TRUST`, `SUSPECT`, `LYNCH`) and `WW_REACTION_COOLDOWN_MS` (2000 ms).
- `game/werewolf/engine.js` & `game/games/werewolf.js`:
  - Uses `game/fxQueue.js` (`room._wwFxSeq`, `room._wwFxEvents`, `maxSize: 32`) with internal `_audience` metadata stripped and filtered per viewer in `sanitizeStateForPlayer`.
  - Emits public FX (`WW_DEAL_ROLES`, `WW_PHASE_NIGHT`, `WW_DAWN_SUMMARY`, `WW_HUNTER_SHOOT`, `WW_DAY_VOTE`, `WW_LYNCH`, `SEAT_REACTION`), wolf-only FX (`WW_WOLF_VOTE`, `WW_CURSE`), and actor-only FX (`WW_GUARD_PROTECT`, `WW_WOLF_SEER_SCAN`, `WW_SEER_SCAN`, `WW_WITCH_SAVE`, `WW_WITCH_POISON`, `WW_MUTE_CAST`).
  - Implements `ww:react` (`handleReaction`) and exposes `canReact` in `sanitizeStateForPlayer`.

### Frontend
- `public/games/tableFx.js` & `public/games/tableBase.css`: Adds `wolves` chat bubble tone (`🐺 <Sender>`, crimson styling) and `LYNCH` reaction styling (`tone-lynch`, `.seat-reaction-btn.lynch`).
- `public/games/werewolfFx.js` (`class WerewolfFX extends BaseTableFX`): Handles all Werewolf FX types and 3-button seat reactions.
- `public/games/werewolf.css`, `public/index.html`, `public/games/werewolf.js`, `public/client.js`: Round-table arena, collapsible `#ww-log-drawer`, FX toggle, 3-channel floating seat chat bubbles (with `data-fx-anchor="${state.myPlayerId}"` on `#ww-self-seat`), and direct seat targeting.
