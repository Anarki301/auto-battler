// ============================================================
// AUTO BATTLER - Prototype (Step 2.5)
// Adds: faster combat, units attack enemy Command Center
// when no enemy units nearby, victory/defeat condition.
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

  // Unit (faster combat)
  unitSpawnInterval: 1.2,
  unitSpeed: 90,
  unitBaseHp: 80,
  unitBaseDamage: 15,
  unitAttackRange: 30,
  unitAttackCooldown: 0.5,
  unitGrowPerKill: 1.15,
  unitMaxSize: 60,
  unitBaseRadius: 12,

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
  powerLinks: [],
  poweredBuildings: new Set(),
  gameOver: false,
  winner: null,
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
  };
  state.units.push(u);
  return u;
}

function growUnit(unit) {
  unit.kills++;
  const factor = CONFIG.unitGrowPerKill;
  unit.maxHp = Math.round(unit.maxHp * factor);
  unit.hp = unit.maxHp;
  unit.damage = Math.round(unit.damage * factor);
  unit.radius = Math.min(CONFIG.unitMaxSize, unit.radius * factor);
}

// ---------- Power network ----------
function updatePowerNetwork() {
  const factories = state.buildings.filter(b => b.type === 'factory');
  const buildingNodes = state.buildings.filter(b => b.type !== 'resource');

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
        state.powerLinks.push({ a: current, b: other });
        queue.push(other);
      }
    }
  }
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
  for (const factory of state.buildings.filter(b => b.type === 'factory')) {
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
  for (const barracks of state.buildings.filter(b => b.type === 'barracks')) {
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

  // 3. Units: fight enemy units, otherwise attack enemy Command Center
  for (const u of state.units) {
    if (u.hp <= 0) continue;

    // Find nearest enemy unit
    let unitTarget = null;
    let bestUnitDist = Infinity;
    for (const o of state.units) {
      if (o === u || o.hp <= 0 || o.faction === u.faction) continue;
      const d = dist(u, o);
      if (d < bestUnitDist) {
        bestUnitDist = d;
        unitTarget = o;
      }
    }

    // Enemy Command Center
    const enemyCC = u.faction === 'player' ? state.enemyCC : state.playerCC;
    const ccAlive = enemyCC && enemyCC.hp > 0;
    const ccDist = ccAlive ? dist(u, enemyCC) : Infinity;

    // Priority: if enemy unit is within attack range -> attack it.
    // Otherwise, if enemy CC exists and no enemy unit is "close", go for CC.
    if (unitTarget && bestUnitDist <= CONFIG.unitAttackRange) {
      u.attackCooldown -= dt;
      if (u.attackCooldown <= 0) {
        unitTarget.hp -= u.damage;
        u.attackCooldown = CONFIG.unitAttackCooldown;
        if (unitTarget.hp <= 0) growUnit(u);
      }
    } else if (ccAlive && ccDist <= CONFIG.unitAttackRange + enemyCC.radius) {
      // Attack the Command Center
      u.attackCooldown -= dt;
      if (u.attackCooldown <= 0) {
        enemyCC.hp -= u.damage;
        u.attackCooldown = CONFIG.unitAttackCooldown;
      }
    } else {
      // Move toward target: prefer enemy unit if reasonably close, else CC
      let goal;
      if (unitTarget && bestUnitDist < 300) {
        goal = unitTarget;
      } else if (ccAlive) {
        goal = enemyCC;
      } else {
        goal = CONFIG.centerPoint;
      }
      const dx = goal.x - u.x;
      const dy = goal.y - u.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      u.x += (dx / d) * CONFIG.unitSpeed * dt;
      u.y += (dy / d) * CONFIG.unitSpeed * dt;
    }
  }

  // 4. Remove dead units
  state.units = state.units.filter(u => u.hp > 0);

  // 5. Check victory/defeat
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
