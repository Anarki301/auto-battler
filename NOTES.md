# Auto Battler — Project Notes

## Concept (short)
2D top-down strategy / auto-battler. All graphics are simple geometric shapes.
Core loop: Resource -> Factory -> Energy -> Barracks -> Units -> Auto-combat.
Units grow by killing other units. Goal: destroy enemy Command Center.
Planned: multiplayer (2-8 players), bot mode, mobile versions (PWA/Capacitor later).
Language: English (more languages later).

## Current Status
- **Combat: Phase 1.2** — state machine, shared vision disabled
- **Management:** stable (economy, power network, batteries)
- **Interface/Map:** minimal (HUD only, no build UI yet)
- Last updated: [fill date when you commit]

## Development Sections
We track work in three sections (independent, can progress in parallel):
- **Management** — economy, power network, buildings, costs
- **Combat** — units, targeting, movement, attack, growth, decay, explosions
- **Interface / Map** — UI, HUD, map generation, camera, fog of war

## What Works (implemented)

### Management
- Fixed map (2000x2000), top-down view, camera centered on map center.
- Command Center (square), Factory (triangle), Barracks (diamond), Resource (circle).
- Factory must be on/next to resource; harvests resource -> energy.
- Power network: Factory = source; BFS through buildings within powerRange (400).
  - On-grid buildings: full efficiency.
  - Off-grid: battery backup (capacity 100), reduced efficiency (30%).
  - Factory off-grid: 50% energy lost, rest to battery then pool.
  - Yellow power lines drawn between connected buildings.
  - Green dot above building = on grid. Yellow bar under Barracks = battery level.
- Resources are limited (5000 each); center resource is contested.
- Bot: enemy faction with own CC, Factory, Barracks, resource. Same rules as player.

### Combat (Phase 1.2)
- Units: auto-spawn from Barracks, auto-combat, auto-explore.
- **Unit state machine**: `phase` = `'march'` | `'combat'` | `'explore'`.
  - `march`: unit moves to map center. If enemy in vision -> `combat`.
    When reaches center (within 50) -> `explore`.
  - `combat`: unit attacks target (nearest enemy in vision).
    If target lost -> `explore`.
  - `explore`: unit wanders to random points (ring 300-800 from center).
    If enemy in vision -> `combat`.
- **Vision**: each unit sees only its own vision range (250). Shared vision
  currently DISABLED (see Next Steps).
- **Target priority** (within vision range):
  1. Enemy units (closest)
  2. Power links (closest)
  3. Buildings: Barracks -> Factory -> Command Center
- **Avoidance**: friendly units and buildings (not enemy units — those are attacked).
- **Attack**: direct damage, no special effects. Same stats for all units.
- **Growth**: kill -> +15% HP/damage/radius (max radius 60), +20 HP heal,
  activates decay bar.
- **Decay**: fixed bar (100), drains slowly at base radius, faster as unit grows
  (`decayBaseRate * (radius / baseRadius)`). When empty -> unit dies + explosion.
- **Explosion**: weak (damage = radius * 0.3, radius = radius * 1.5),
  damages nearby units.
- **Power lines as targets**: HP 50, midpoint is attack point, easily destroyed.
  When destroyed, network recalculates.
- **Visual phase indicator**: small dot above unit:
  - red = combat, yellow = explore, none = march.
- **Decay bar**: magenta bar below unit (only after first kill).

### Interface / Map
- HUD: Energy, Enemy Energy, Units (player vs enemy), Kills,
  Known targets (debug), result.
- Victory/defeat: enemy CC destroyed = VICTORY; player CC destroyed = DEFEAT.

## Key Decisions (don't forget)
- Factory is the ONLY energy source. Command Center and Barracks are consumers.
- Energy is a global pool per player (one number).
- Buildings have batteries for limited off-grid operation.
- Power lines are physical, visible, and (later) destructible — currently
  destructible by units (HP 50).
- Connection is currently automatic (BFS); manual UI connection comes later.
- Map is fixed for testing; random generation per player count comes later.
- Combat tuning (current):
  - spawn 1.2s, speed 90, base HP 80, damage 15, attack cooldown 0.5,
    grow 1.15x per kill, max radius 60, base radius 12.
  - vision 250, avoidance radius 1.5x, avoidance strength 0.4.
  - heal per kill 20, decay bar 100, decay base rate 0.5/s.
  - explosion damage factor 0.3, explosion radius factor 1.5.
  - power line HP 50.
  - vision memory duration 2.0s (for shared vision when re-enabled).
  - explore ring: 300-800 from center.
  - center arrival radius: 50.
- Command Center HP = 800 (higher than other buildings).
- No UI for building placement yet — buildings are created in setup().
- **Shared vision**: currently DISABLED. Each unit sees only its own vision.
  Plan: re-enable with 2s memory (when a unit sees a target, all friendly units
  know it for 2s after last sighting). `knownTargets` Map is already updated
  for debug purposes, just not used for targeting.

## Next Steps (planned, in rough order)

### Immediate next (Combat Phase 1.3)
1. **Re-enable shared vision** with 2s memory:
   - `findTargetForUnit` should use `knownTargets` (Map with timestamps)
     instead of only own vision.
   - Test and tune `visionMemoryDuration` (currently 2.0s).
2. **Fog of war**:
   - Grid cells (suggest 50x50 -> 40x40 = 1600 cells).
   - Each faction has `fog` Set of known cells.
   - Unit vision reveals cells.
   - `pickExploreTarget` picks random point in UNKNOWN cell (not known).
   - Visual: unknown cells darker (e.g. #0d0d1a), known cells normal.
   - Decide: fog for enemy buildings too? (suggest yes)
   - Decide: fog permanent (once seen = always known) or dynamic?
     (suggest permanent, classic RTS)

### After that
3. Player UI: click to place Factory (on resource) and Barracks; build costs.
4. Manual power connection UI (optional for now).
5. Better combat: target selection tweaks, maybe units attack other buildings too.
6. Victory/defeat screen with restart button.
7. Map generation per player count (symmetric, resource fields).
8. Balance pass (economy, combat, growth).
9. Multiplayer architecture (server-authoritative, WebSocket).
10. PWA / mobile packaging (Capacitor).
11. Localization (start with English, add more later).

## File Structure
- `index.html` — canvas + script load
- `style.css` — basic styles
- `game.js` — all game logic (will split into modules later)
- `NOTES.md` — this file

## How to Continue
1. Read this file first.
2. Read `game.js` to see current code.
3. Pick the next item from "Next Steps" (or continue where we stopped).
4. After each step: update "Current Status", "What Works", "Next Steps".
5. Keep code in `game.js` until it grows too big, then split into modules.

## Open Questions (to discuss when relevant)
- Fog of war: cell size 50x50? visual style? fog for enemy buildings?
  permanent or dynamic?
- Shared vision: 2s memory enough, or should it be longer/shorter?
- Should units attack other buildings besides Barracks/Factory/CC?
- Should player be able to direct units (RTS style) or keep full auto?
- How many Factory/Barracks can player build? (currently 1 each in setup)
- Should power lines be manually connectable by player, or auto (current)?
