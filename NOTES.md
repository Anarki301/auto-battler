# Auto Battler — Project Notes

## Concept (short)
2D top-down strategy / auto-battler. All graphics are simple geometric shapes.
Core loop: Resource -> Factory -> Energy -> Barracks -> Units -> Auto-combat.
Units grow by killing other units. Goal: destroy enemy Command Center.
Planned: multiplayer (2-8 players), bot mode, mobile versions (PWA/Capacitor later).
Language: English (more languages later).

## Current Status
- **Step: 2.5** — bot + victory condition
- Last updated: [fill date when you commit]

## What Works (implemented)
- Fixed map (2000x2000), top-down view, camera centered on map center.
- Command Center (square), Factory (triangle), Barracks (diamond), Resource (circle).
- Economy: Factory must be on/next to resource; harvests resource -> energy.
- Power network: Factory = source; BFS through buildings within powerRange (400).
  - On-grid buildings: full efficiency.
  - Off-grid: battery backup (capacity 100), reduced efficiency (30%).
  - Factory off-grid: 50% energy lost, rest to battery then pool.
  - Yellow power lines drawn between connected buildings.
  - Green dot above building = on grid. Yellow bar under Barracks = battery level.
- Units: auto-spawn from Barracks, auto-move to center, auto-combat.
  - Target priority: nearest enemy unit in range; else enemy Command Center.
  - Kill -> unit grows (HP, damage, radius scale by 1.15 per kill, max radius 60).
- Bot: enemy faction with own CC, Factory, Barracks, resource. Same rules as player.
- Victory/defeat: enemy CC destroyed = VICTORY; player CC destroyed = DEFEAT.
- HUD: Energy, Enemy Energy, Units (player vs enemy), Kills, On Grid count, result.

## Key Decisions (don't forget)
- Factory is the ONLY energy source. Command Center and Barracks are consumers.
- Energy is a global pool per player (one number).
- Buildings have batteries for limited off-grid operation.
- Power lines are physical, visible, and (later) destructible — NOT yet destructible.
- Connection is currently automatic (BFS); manual UI connection comes later.
- Map is fixed for testing; random generation per player count comes later.
- Resources are limited (5000 each); center resource is contested.
- Combat tuning (current): spawn 1.2s, speed 90, base HP 80, damage 15,
  attack cooldown 0.5, grow 1.15x per kill.
- Command Center HP = 800 (higher than other buildings).
- Units currently ignore buildings other than enemy Command Center.
- No UI for building placement yet — buildings are created in setup().

## Next Steps (planned, in rough order)
1. Player UI: click to place Factory (on resource) and Barracks; build costs.
2. Manual power connection UI (optional for now).
3. Better combat: target selection, maybe units attack other buildings too.
4. Victory/defeat screen with restart button.
5. Map generation per player count (symmetric, resource fields).
6. Balance pass (economy, combat, growth).
7. Multiplayer architecture (server-authoritative, WebSocket).
8. PWA / mobile packaging (Capacitor).
9. Localization (start with English, add more later).

## File Structure
- `index.html` — canvas + script load
- `style.css` — basic styles
- `game.js` — all game logic (will split into modules later)
- `NOTES.md` — this file

## How to Continue
1. Read this file first.
2. Read `game.js` to see current code.
3. Pick the next item from "Next Steps".
4. After each step: update "Current Status", "What Works", "Next Steps".
5. Keep code in `game.js` until it grows too big, then split into modules.
