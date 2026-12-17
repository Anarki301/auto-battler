// ============================================================
// AUTO BATTLER - Prototype (Combat Phase 1)
// Adds: vision range, shared vision per target, auto-explore,
// avoidance, decay bar, explosions, power lines as targets.
// ============================================================

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

// ---------- Config ----------
const CONFIG = {
  mapSize: 2000,
  viewScale: 0.5,
  playerColor: '#4fc3f7',
  enemyColor: '#ef5350',
  resourceColor: '#ffd54f',
  commandCenterColor: '#4fc3f7',
  factoryColor: '#81c784',
  barracksColor: '#ba68c8',
  unitColor: '#4fc3f7',
  enemyUnitColor: '#ef5350',
  powerLineColor: '#ffeb3b',

  // Economy
  resourceMaxAmount: 5000,
  factoryHarvestRate: 10,
  factoryHarvestRange: 60,
  commandCenterEnergyMax: 1000,

  // Power network
  powerRange: 400,
  unconnectedEfficiency: 0.3,
  batteryCapacity: 100,
  factoryLossRate: 0.5,

  // Building costs
  factoryCost: 200,
  barracksCost: 300,
  unitCost: 50,

  // Unit base stats
  unitSpawnInterval: 1.2,
  unitSpeed: 90,
  unitBaseHp: 80,
  unitBaseDamage: 15,
  unitAttackRange: 30,
  unitAttackCooldown: 0.5,
  unitGrowPerKill: 1.15,
  unitMaxSize: 60,
  unitBaseRadius: 12,

  // Combat Phase 1
  unitVisionRange: 250,          // how far a unit can "see"
  unitAvoidanceRadius: 1.5,      // multiplier of radius for avoidance
  healPerKill: 20,               // HP restored on kill
  decayBarMax: 100,              // fixed decay bar length
  decayBaseRate: 0.5,            // decay per second at base radius
  explosionDamageFactor: 0.3,    // damage = radius * factor
  explosionRadiusFactor: 1.5,    // explosion radius = radius * factor
  powerLineHp: 50,               // HP of a power line

  // Building priority (for units when no enemy units nearby)
  buildingPriority: ['barracks', 'factory', 'commandCenter'],

  // Combat
  centerPoint: { x: 1000, y: 1000 },
  centerRadius: 150,
};

// ---------- State ----------
const state = {
  time: 0,
  resource: 0,
  energy: 0,
  enemyEnergy: 200,
  buildings: [],
  units: [],
  lastSpawn: 0,
  lastEnemySpawn: 0,
  playerCC: null,
  playerFactory: null,
  playerBarracks: null,
  enemyCC: null,
  enemyFactory: null,
  enemyBarracks: null,
  enemyResource: null,
  powerLinks: [],       // [{a, b, hp, maxHp, id}]
  poweredBuildings: new Set(),
  knownTargets: { player: new Set(), enemy: new Set() }, // shared vision per faction
  gameOver: false,
  winner: null,
  nextLinkId: 1,
};

// ---------- Helpers ----------
function dist(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function midpoint(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

// ---------- Buildings ----------
function createBuilding(type, x, y, faction = 'player') {
  const b = {
    type, x, y, faction,
    hp: type === 'commandCenter' ? 800 : 500,
    maxHp: type === 'commandCenter' ? 800 : 500,
    radius: type === 'commandCenter' ? 40 : 25,
    battery: CONFIG.batteryCapacity,
    onGrid: false,
  };
  state.buildings.push(b);
  return b;
}

function createResource(x, y, amount) {
  const r = {
    type: 'resource', x, y,
    amount, maxAmount: amount,
    radius: 30,
  };
  state.buildings.push(r);
  return r;
}

// ---------- Units ----------
function createUnit(x, y, faction) {
  const u = {
    x, y, faction,
    hp: CONFIG.unitBaseHp,
    maxHp: CONFIG.unitBaseHp,
    damage: CONFIG.unitBaseDamage,
    radius: CONFIG.unitBaseRadius,
    attackCooldown: 0,
    kills: 0,
    target: null,
    // decay bar only active after first kill
    decayBar: CONFIG.decayBarMax,
    decayActive: false,
    // exploration
    exploreTarget: null,
  };
  state.units.push(u);
  return u;
}

function growUnit(unit) {
  unit.kills++;
  const factor = CONFIG.unitGrowPerKill;
  unit.maxHp = Math.round(unit.maxHp * factor);
  unit.damage = Math.round(unit.damage * factor);
  unit.radius = Math.min(CONFIG.unitMaxSize, unit.radius * factor);
  // Heal +20 HP (but not above maxHp)
  unit.hp = Math.min(unit.maxHp, unit.hp + CONFIG.healPerKill);
  // Activate decay bar on first kill
  if (!unit.decayActive) {
    unit.decayActive = true;
    unit.decayBar = CONFIG.decayBarMax;
  }
}

function killUnit(unit) {
  // Explosion
  const dmg = unit.radius * CONFIG.explosionDamageFactor;
  const expRadius = unit.radius * CONFIG.explosionRadiusFactor;
  for (const o of state.units) {
    if (o === unit || o.hp <= 0) continue;
    if (dist(o, unit) <= expRadius) {
      o.hp -= dmg;
    }
  }
  // Remove from units (done by filter later)
}

// ---------- Power network ----------
function updatePowerNetwork() {
  const factories = state.buildings.filter(b => b.type === 'factory' && b.hp > 0);
  const buildingNodes = state.buildings.filter(b => b.type !== 'resource' && b.hp > 0);

  for (const b of buildingNodes) b.onGrid = false;
  state.powerLinks = [];
  state.poweredBuildings = new Set();

  const queue = [...factories];
  for (const f of factories) {
    f.onGrid = true;
    state.poweredBuildings.add(f);
  }

  while (queue.length > 0) {
    const current = queue.shift();
    for (const other of buildingNodes) {
      if (other === current) continue;
      if (other.onGrid) continue;
      if (dist(current, other) <= CONFIG.powerRange) {
        other.onGrid = true;
        state.poweredBuildings.add(other);
        state.powerLinks.push({
          a: current,
          b: other,
          hp: CONFIG.powerLineHp,
          maxHp: CONFIG.powerLineHp,
          id: state.nextLinkId++,
        });
        queue.push(other);
      }
    }
  }
}

// ---------- Target helpers ----------
function isEnemyFaction(faction, other) {
  return faction !== other;
}

// Get all enemy targets (units, buildings, power links) for a faction
function getEnemyTargets(faction) {
  const targets = [];
  // enemy units
  for (const u of state.units) {
    if (u.hp > 0 && isEnemyFaction(faction, u.faction)) {
      targets.push({ kind: 'unit', ref: u, x: u.x, y: u.y, radius: u.radius });
    }
  }
  // enemy buildings
  for (const b of state.buildings) {
    if (b.type === 'resource') continue;
    if (b.hp <= 0) continue;
    if (!isEnemyFaction(faction, b.faction)) continue;
    targets.push({ kind: 'building', ref: b, x: b.x, y: b.y, radius: b.radius, type: b.type });
  }
  // enemy power links
  for (const link of state.powerLinks) {
    // link connects two buildings; it's enemy if either endpoint is enemy
    if (isEnemyFaction(faction, link.a.faction) || isEnemyFaction(faction, link.b.faction)) {
      const mid = midpoint(link.a, link.b);
      targets.push({ kind: 'link', ref: link, x: mid.x, y: mid.y, radius: 5 });
    }
  }
  return targets;
}

// Shared vision: a unit sees targets within vision range; add to faction's knownTargets
function updateVision() {
  for (const faction of ['player', 'enemy']) {
    const factionUnits = state.units.filter(u => u.faction === faction && u.hp > 0);
    const targets = getEnemyTargets(faction);
    for (const u of factionUnits) {
      for (const t of targets) {
        if (dist(u, t) <= CONFIG.unitVisionRange) {
          state.knownTargets[faction].add(t.ref);
        }
      }
    }
    // Remove known targets that no longer exist
    for (const ref of Array.from(state.knownTargets[faction])) {
      if (ref.hp !== undefined && ref.hp <= 0) {
        state.knownTargets[faction].delete(ref);
      }
      if (ref.kind === 'link' && !state.powerLinks.includes(ref)) {
        state.knownTargets[faction].delete(ref);
      }
    }
  }
}

// Find the best target for a unit
// Priority: enemy units in vision -> links -> barracks -> factory -> commandCenter
function findTargetForUnit(unit) {
  const faction = unit.faction;
  const known = state.knownTargets[faction];

  // 1. Enemy unit in vision range (closest)
  let bestUnit = null, bestUnitDist = Infinity;
  for (const o of state.units) {
    if (o.hp <= 0 || o.faction === faction) continue;
    if (!known.has(o)) continue;
    const d = dist(unit, o);
    if (d < bestUnitDist) {
      bestUnitDist = d;
      bestUnit = o;
    }
  }
  if (bestUnit) return { kind: 'unit', ref: bestUnit, dist: bestUnitDist };

  // 2. Power links (closest known)
  let bestLink = null, bestLinkDist = Infinity;
  for (const link of state.powerLinks) {
    if (!known.has(link)) continue;
    const mid = midpoint(link.a, link.b);
    const d = dist(unit, mid);
    if (d < bestLinkDist) {
      bestLinkDist = d;
      bestLink = link;
    }
  }
  if (bestLink) {
    const mid = midpoint(bestLink.a, bestLink.b);
    return { kind: 'link', ref: bestLink, x: mid.x, y: mid.y, dist: bestLinkDist };
  }

  // 3. Buildings by priority
  for (const priorityType of CONFIG.buildingPriority) {
    let bestB = null, bestBDist = Infinity;
    for (const b of state.buildings) {
      if (b.type !== priorityType) continue;
      if (b.hp <= 0) continue;
      if (b.faction === faction) continue;
      if (!known.has(b)) continue;
      const d = dist(unit, b);
      if (d < bestBDist) {
        bestBDist = d;
        bestB = b;
      }
    }
    if (bestB) return { kind: 'building', ref: bestB, dist: bestBDist };
  }

  return null;
}

// ---------- Setup ----------
function setup() {
  state.playerCC = createBuilding('commandCenter', 300, 300, 'player');
  const playerRes = createResource(450, 350, CONFIG.resourceMaxAmount);
  state.playerResource = playerRes;
  state.playerFactory = createBuilding('factory', playerRes.x, playerRes.y, 'player');
  state.playerBarracks = createBuilding('barracks', 500, 300, 'player');

  state.enemyCC = createBuilding('commandCenter', 1700, 1700, 'enemy');
  const enemyRes = createResource(1550, 1650, CONFIG.resourceMaxAmount);
  state.enemyResource = enemyRes;
  state.enemyFactory = createBuilding('factory', enemyRes.x, enemyRes.y, 'enemy');
  state.enemyBarracks = createBuilding('barracks', 1500, 1700, 'enemy');

  createResource(CONFIG.centerPoint.x, CONFIG.centerPoint.y, CONFIG.resourceMaxAmount);
}

// ---------- Update loop ----------
function update(dt) {
  if (state.gameOver) return;

  state.time += dt;

  // 0. Power network
  updatePowerNetwork();

  // 1. Factories harvest
  for (const factory of state.buildings.filter(b => b.type === 'factory' && b.hp > 0)) {
    const res = state.buildings.find(
      b => b.type === 'resource' && b.amount > 0 && dist(b, factory) < CONFIG.factoryHarvestRange
    );
    if (res) {
      const amount = Math.min(res.amount, CONFIG.factoryHarvestRate * dt);
      res.amount -= amount;

      const isPlayer = factory.faction === 'player';
      const pool = isPlayer ? 'energy' : 'enemyEnergy';
      const max = CONFIG.commandCenterEnergyMax;

      if (factory.onGrid) {
        state[pool] = Math.min(max, state[pool] + amount);
      } else {
        const kept = amount * (1 - CONFIG.factoryLossRate);
        const toBattery = Math.min(kept, CONFIG.batteryCapacity - factory.battery);
        factory.battery += toBattery;
        const overflow = kept - toBattery;
        state[pool] = Math.min(max, state[pool] + overflow);
      }
    }
  }

  // 2. Barracks spawn
  for (const barracks of state.buildings.filter(b => b.type === 'barracks' && b.hp > 0)) {
    const isPlayer = barracks.faction === 'player';
    const pool = isPlayer ? 'energy' : 'enemyEnergy';
    const lastKey = isPlayer ? 'lastSpawn' : 'lastEnemySpawn';

    if (state.time - state[lastKey] > CONFIG.unitSpawnInterval) {
      if (!barracks.onGrid) {
        if (barracks.battery <= 0) {
          state[lastKey] = state.time;
          continue;
        }
        barracks.battery = Math.max(0, barracks.battery - CONFIG.unitCost * 0.1);
      }

      if (state[pool] >= CONFIG.unitCost) {
        state[pool] -= CONFIG.unitCost;
        createUnit(barracks.x, barracks.y, barracks.faction);
        state[lastKey] = state.time;
      }
    }
  }

  // 3. Vision update (shared vision)
  updateVision();

  // 4. Units: decay, targeting, movement, attack
  for (const u of state.units) {
    if (u.hp <= 0) continue;

    // 4a. Decay
    if (u.decayActive) {
      const scale = u.radius / CONFIG.unitBaseRadius;
      const rate = CONFIG.decayBaseRate * scale;
      u.decayBar -= rate * dt;
      if (u.decayBar <= 0) {
        u.hp = 0; // dies of decay
        killUnit(u);
        continue;
      }
    }

    // 4b. Find target
    const targetInfo = findTargetForUnit(u);
    let goal = null;
    let targetRef = null;
    let targetKind = null;

    if (targetInfo) {
      targetKind = targetInfo.kind;
      targetRef = targetInfo.ref;
      if (targetInfo.kind === 'link') {
        goal = { x: targetInfo.x, y: targetInfo.y };
      } else {
        goal = targetInfo.ref;
      }
    } else {
      // No known target -> move to center, then auto-explore
      const dToCenter = dist(u, CONFIG.centerPoint);
      if (dToCenter > 50) {
        goal = CONFIG.centerPoint;
      } else {
        // auto-explore: pick random point on map
        if (!u.exploreTarget || dist(u, u.exploreTarget) < 20) {
          u.exploreTarget = {
            x: Math.random() * CONFIG.mapSize,
            y: Math.random() * CONFIG.mapSize,
          };
        }
        goal = u.exploreTarget;
      }
    }

    // 4c. Attack or move
    if (targetRef && targetKind !== 'link') {
      const tDist = dist(u, targetRef);
      const attackDist = CONFIG.unitAttackRange + (targetRef.radius || 0);
      if (tDist <= attackDist) {
        // Attack
        u.attackCooldown -= dt;
        if (u.attackCooldown <= 0) {
          targetRef.hp -= u.damage;
          u.attackCooldown = CONFIG.unitAttackCooldown;
          if (targetRef.hp <= 0) {
            if (targetKind === 'unit') growUnit(u);
            // building destroyed: no grow (for now)
          }
        }
        continue;
      }
    } else if (targetRef && targetKind === 'link') {
      const tDist = dist(u, goal);
      if (tDist <= CONFIG.unitAttackRange + 5) {
        u.attackCooldown -= dt;
        if (u.attackCooldown <= 0) {
          targetRef.hp -= u.damage;
          u.attackCooldown = CONFIG.unitAttackCooldown;
          if (targetRef.hp <= 0) {
            // remove link
            const idx = state.powerLinks.indexOf(targetRef);
            if (idx >= 0) state.powerLinks.splice(idx, 1);
          }
        }
        continue;
      }
    }

    // Move toward goal
    if (goal) {
      let dx = goal.x - u.x;
      let dy = goal.y - u.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      dx /= d;
      dy /= d;

      // Avoidance: push away from nearby friendly units and all buildings
      let avoidX = 0, avoidY = 0;
      const avoidR = u.radius * CONFIG.unitAvoidanceRadius;
      for (const o of state.units) {
        if (o === u || o.hp <= 0) continue;
        if (o.faction !== u.faction) continue; // don't avoid enemies
        const od = dist(u, o);
        if (od < avoidR && od > 0) {
          avoidX += (u.x - o.x) / od;
          avoidY += (u.y - o.y) / od;
        }
      }
      for (const b of state.buildings) {
        if (b.type === 'resource') continue;
        if (b.hp <= 0) continue;
        const od = dist(u, b);
        const minD = u.radius + b.radius + 5;
        if (od < minD && od > 0) {
          avoidX += (u.x - b.x) / od * 2;
          avoidY += (u.y - b.y) / od * 2;
        }
      }

      const moveX = dx + avoidX * 0.8;
      const moveY = dy + avoidY * 0.8;
      const mLen = Math.sqrt(moveX * moveX + moveY * moveY) || 1;
      u.x += (moveX / mLen) * CONFIG.unitSpeed * dt;
      u.y += (moveY / mLen) * CONFIG.unitSpeed * dt;

      // Clamp to map
      u.x = clamp(u.x, 0, CONFIG.mapSize);
      u.y = clamp(u.y, 0, CONFIG.mapSize);
    }
  }

  // 5. Remove dead units (with explosion already done in killUnit or here)
  for (const u of state.units) {
    if (u.hp <= 0) {
      // If not already exploded (e.g. killed by attack), explode now
      // We use a flag to avoid double explosion
      if (!u._exploded) {
        u._exploded = true;
        killUnit(u);
      }
    }
  }
  state.units = state.units.filter(u => u.hp > 0);

  // 6. Remove destroyed buildings
  // (for now buildings stay with hp <= 0, but we skip them in logic)

  // 7. Check victory/defeat
  if (state.enemyCC.hp <= 0) {
    state.gameOver = true;
    state.winner = 'player';
  } else if (state.playerCC.hp <= 0) {
    state.gameOver = true;
    state.winner = 'enemy';
  }
}

// ---------- Rendering ----------
function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(CONFIG.viewScale, CONFIG.viewScale);
  ctx.translate(-CONFIG.mapSize / 2, -CONFIG.mapSize / 2);

  ctx.fillStyle = '#1a1a2e';
  ctx.fillRect(0, 0, CONFIG.mapSize, CONFIG.mapSize);

  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(CONFIG.centerPoint.x, CONFIG.centerPoint.y, CONFIG.centerRadius, 0, Math.PI * 2);
  ctx.stroke();

  // Power lines
  for (const link of state.powerLinks) {
    ctx.strokeStyle = CONFIG.powerLineColor;
    ctx.lineWidth = 4;
    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    ctx.moveTo(link.a.x, link.a.y);
    ctx.lineTo(link.b.x, link.b.y);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Buildings
  for (const b of state.buildings) {
    if (b.type === 'resource') {
      ctx.fillStyle = CONFIG.resourceColor;
      ctx.globalAlpha = clamp(b.amount / b.maxAmount, 0.1, 1);
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

    } else if (b.type === 'commandCenter') {
      if (b.hp <= 0) continue;
      ctx.fillStyle = b.faction === 'player' ? CONFIG.commandCenterColor : CONFIG.enemyColor;
      ctx.fillRect(b.x - b.radius, b.y - b.radius, b.radius * 2, b.radius * 2);
      drawGridDot(b);
      drawHpBar(b);

    } else if (b.type === 'factory') {
      if (b.hp <= 0) continue;
      ctx.fillStyle = CONFIG.factoryColor;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y - b.radius);
      ctx.lineTo(b.x + b.radius, b.y + b.radius);
      ctx.lineTo(b.x - b.radius, b.y + b.radius);
      ctx.closePath();
      ctx.fill();
      drawGridDot(b);
      drawHpBar(b);

    } else if (b.type === 'barracks') {
      if (b.hp <= 0) continue;
      ctx.fillStyle = CONFIG.barracksColor;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y - b.radius);
      ctx.lineTo(b.x + b.radius, b.y);
      ctx.lineTo(b.x, b.y + b.radius);
      ctx.lineTo(b.x - b.radius, b.y);
      ctx.closePath();
      ctx.fill();
      drawGridDot(b);
      drawHpBar(b);
      if (!b.onGrid) drawBatteryBar(b);
    }
  }

  // Units
  for (const u of state.units) {
    ctx.fillStyle = u.faction === 'player' ? CONFIG.unitColor : CONFIG.enemyUnitColor;
    ctx.beginPath();
    ctx.arc(u.x, u.y, u.radius, 0, Math.PI * 2);
    ctx.fill();

    const barW = u.radius * 2;
    const barH = 4;
    const hpRatio = clamp(u.hp / u.maxHp, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(u.x - barW / 2, u.y - u.radius - 10, barW, barH);
    ctx.fillStyle = hpRatio > 0.5 ? '#66bb6a' : hpRatio > 0.25 ? '#ffa726' : '#ef5350';
    ctx.fillRect(u.x - barW / 2, u.y - u.radius - 10, barW * hpRatio, barH);

    // Decay bar (below unit, only if active)
    if (u.decayActive) {
      const dRatio = clamp(u.decayBar / CONFIG.decayBarMax, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(u.x - barW / 2, u.y + u.radius + 4, barW, 3);
      ctx.fillStyle = '#e040fb';
      ctx.fillRect(u.x - barW / 2, u.y + u.radius + 4, barW * dRatio, 3);
    }
  }

  ctx.restore();

  // HUD
  const playerUnits = state.units.filter(u => u.faction === 'player').length;
  const enemyUnits = state.units.filter(u => u.faction === 'enemy').length;
  const totalKills = state.units.reduce((s, u) => s + u.kills, 0);
  let line =
    `Energy: ${Math.floor(state.energy)} | Enemy Energy: ${Math.floor(state.enemyEnergy)} | ` +
    `Units: ${playerUnits} vs ${enemyUnits} | Kills: ${totalKills}`;
  if (state.gameOver) {
    line += state.winner === 'player' ? ' | *** VICTORY ***' : ' | *** DEFEAT ***';
  }
  statusEl.textContent = line;
}

function drawGridDot(b) {
  if (b.onGrid) {
    ctx.fillStyle = '#66bb6a';
    ctx.beginPath();
    ctx.arc(b.x, b.y - b.radius - 10, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBatteryBar(b) {
  const ratio = clamp(b.battery / CONFIG.batteryCapacity, 0, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(b.x - 15, b.y + b.radius + 6, 30, 4);
  ctx.fillStyle = '#ffeb3b';
  ctx.fillRect(b.x - 15, b.y + b.radius + 6, 30 * ratio, 4);
}

function drawHpBar(b) {
  const barW = b.radius * 2;
  const barH = 6;
  const ratio = clamp(b.hp / b.maxHp, 0, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(b.x - barW / 2, b.y - b.radius - 20, barW, barH);
  ctx.fillStyle = ratio > 0.5 ? '#66bb6a' : ratio > 0.25 ? '#ffa726' : '#ef5350';
  ctx.fillRect(b.x - barW / 2, b.y - b.radius - 20, barW * ratio, barH);
}

// ---------- Resize ----------
function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

// ---------- Main loop ----------
let lastTime = performance.now();
function loop(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.1);
  lastTime = now;
  update(dt);
  render();
  requestAnimationFrame(loop);
}

// ---------- Start ----------
setup();
state.energy = 200;

requestAnimationFrame(loop);
