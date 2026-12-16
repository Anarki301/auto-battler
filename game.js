// ============================================================
// AUTO BATTLER - Prototype (Step 1.5)
// Adds: power network (Factory = source, others = consumers),
// battery backup for unconnected buildings, visible power lines.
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
  powerRange: 400,              // max distance for a power link
  unconnectedEfficiency: 0.3,   // 30% speed when not on grid
  batteryCapacity: 100,         // each building's backup battery
  factoryLossRate: 0.5,         // 50% energy lost when factory not on grid

  // Building costs
  factoryCost: 200,
  barracksCost: 300,
  unitCost: 50,

  // Unit
  unitSpawnInterval: 2.0,
  unitSpeed: 60,
  unitBaseHp: 100,
  unitBaseDamage: 10,
  unitAttackRange: 30,
  unitAttackCooldown: 0.8,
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
  buildings: [],
  units: [],
  lastSpawn: 0,
  playerCC: null,
  playerFactory: null,
  playerBarracks: null,
  powerLinks: [],       // [{a, b}] pairs of connected buildings
  poweredBuildings: new Set(),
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
function createBuilding(type, x, y) {
  const b = {
    type,
    x,
    y,
    hp: 500,
    maxHp: 500,
    radius: type === 'commandCenter' ? 40 : 25,
    battery: CONFIG.batteryCapacity,
    onGrid: false,
  };
  state.buildings.push(b);
  return b;
}

function createResource(x, y, amount) {
  const r = {
    type: 'resource',
    x,
    y,
    amount,
    maxAmount: amount,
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
// Factory = energy source. BFS from factories through buildings within powerRange.
function updatePowerNetwork() {
  const factories = state.buildings.filter(b => b.type === 'factory');
  const buildingNodes = state.buildings.filter(b => b.type !== 'resource');

  // Reset
  for (const b of buildingNodes) b.onGrid = false;
  state.powerLinks = [];
  state.poweredBuildings = new Set();

  // BFS from each factory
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
  state.playerCC = createBuilding('commandCenter', 300, 300);
  state.playerCC.faction = 'player';

  const playerRes = createResource(450, 350, CONFIG.resourceMaxAmount);

  const enemyCC = createBuilding('commandCenter', 1700, 1700);
  enemyCC.faction = 'enemy';

  createResource(1550, 1650, CONFIG.resourceMaxAmount);
  createResource(CONFIG.centerPoint.x, CONFIG.centerPoint.y, CONFIG.resourceMaxAmount);

  state.playerResource = playerRes;
}

// ---------- Update loop ----------
function update(dt) {
  state.time += dt;

  // 0. Recompute power network
  updatePowerNetwork();

  // 1. Factory harvests resource -> energy
  for (const factory of state.buildings.filter(b => b.type === 'factory' && b.faction === 'player')) {
    const res = state.buildings.find(
      b => b.type === 'resource' && b.amount > 0 && dist(b, factory) < CONFIG.factoryHarvestRange
    );
    if (res) {
      const amount = Math.min(res.amount, CONFIG.factoryHarvestRate * dt);
      res.amount -= amount;

      // If factory is on grid -> full energy to pool.
      // If not -> half lost, rest goes to factory's battery, then pool.
      if (factory.onGrid) {
        state.energy = Math.min(CONFIG.commandCenterEnergyMax, state.energy + amount);
      } else {
        const kept = amount * (1 - CONFIG.factoryLossRate);
        const toBattery = Math.min(kept, CONFIG.batteryCapacity - factory.battery);
        factory.battery += toBattery;
        const overflow = kept - toBattery;
        state.energy = Math.min(CONFIG.commandCenterEnergyMax, state.energy + overflow);
      }
    }
  }

  // 2. Barracks spawns units
  const barracks = state.buildings.find(b => b.type === 'barracks' && b.faction === 'player');
  if (barracks && state.time - state.lastSpawn > CONFIG.unitSpawnInterval) {
    const efficiency = barracks.onGrid ? 1 : CONFIG.unconnectedEfficiency;

    // If not on grid, drain battery
    if (!barracks.onGrid) {
      if (barracks.battery <= 0) {
        // Battery empty -> cannot spawn
        state.lastSpawn = state.time;
        return; // skip this spawn cycle
      }
      barracks.battery = Math.max(0, barracks.battery - CONFIG.unitCost * 0.1);
    }

    const cost = CONFIG.unitCost;
    if (state.energy >= cost) {
      state.energy -= cost;
      createUnit(barracks.x, barracks.y, 'player');
      state.lastSpawn = state.time;
    }
  }

  // 3. Units: move toward center, then fight
  for (const u of state.units) {
    if (u.hp <= 0) continue;

    let target = null;
    let bestDist = Infinity;
    for (const o of state.units) {
      if (o === u || o.hp <= 0 || o.faction === u.faction) continue;
      const d = dist(u, o);
      if (d < bestDist) {
        bestDist = d;
        target = o;
      }
    }

    if (target && bestDist <= CONFIG.unitAttackRange) {
      u.attackCooldown -= dt;
      if (u.attackCooldown <= 0) {
        target.hp -= u.damage;
        u.attackCooldown = CONFIG.unitAttackCooldown;
        if (target.hp <= 0) {
          growUnit(u);
        }
      }
    } else {
      const goal = target || CONFIG.centerPoint;
      const dx = goal.x - u.x;
      const dy = goal.y - u.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      u.x += (dx / d) * CONFIG.unitSpeed * dt;
      u.y += (dy / d) * CONFIG.unitSpeed * dt;
    }
  }

  state.units = state.units.filter(u => u.hp > 0);
}

// ---------- Rendering ----------
function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(CONFIG.viewScale, CONFIG.viewScale);
  ctx.translate(-CONFIG.mapSize / 2, -CONFIG.mapSize / 2);

  // Map background
  ctx.fillStyle = '#1a1a2e';
  ctx.fillRect(0, 0, CONFIG.mapSize, CONFIG.mapSize);

  // Center marker
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(CONFIG.centerPoint.x, CONFIG.centerPoint.y, CONFIG.centerRadius, 0, Math.PI * 2);
  ctx.stroke();

  // Power lines (drawn BEFORE buildings so they sit underneath)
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
      ctx.fillStyle = b.faction === 'player' ? CONFIG.commandCenterColor : CONFIG.enemyColor;
      ctx.fillRect(b.x - b.radius, b.y - b.radius, b.radius * 2, b.radius * 2);

      // Grid indicator: small green dot if on grid
      if (b.onGrid) {
        ctx.fillStyle = '#66bb6a';
        ctx.beginPath();
        ctx.arc(b.x, b.y - b.radius - 10, 4, 0, Math.PI * 2);
        ctx.fill();
      }

    } else if (b.type === 'factory') {
      ctx.fillStyle = CONFIG.factoryColor;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y - b.radius);
      ctx.lineTo(b.x + b.radius, b.y + b.radius);
      ctx.lineTo(b.x - b.radius, b.y + b.radius);
      ctx.closePath();
      ctx.fill();

      if (b.onGrid) {
        ctx.fillStyle = '#66bb6a';
        ctx.beginPath();
        ctx.arc(b.x, b.y - b.radius - 10, 4, 0, Math.PI * 2);
        ctx.fill();
      }

    } else if (b.type === 'barracks') {
      ctx.fillStyle = CONFIG.barracksColor;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y - b.radius);
      ctx.lineTo(b.x + b.radius, b.y);
      ctx.lineTo(b.x, b.y + b.radius);
      ctx.lineTo(b.x - b.radius, b.y);
      ctx.closePath();
      ctx.fill();

      if (b.onGrid) {
        ctx.fillStyle = '#66bb6a';
        ctx.beginPath();
        ctx.arc(b.x, b.y - b.radius - 10, 4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Battery indicator: small yellow bar under building
        const ratio = clamp(b.battery / CONFIG.batteryCapacity, 0, 1);
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(b.x - 15, b.y + b.radius + 6, 30, 4);
        ctx.fillStyle = '#ffeb3b';
        ctx.fillRect(b.x - 15, b.y + b.radius + 6, 30 * ratio, 4);
      }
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
  const powered = state.poweredBuildings.size;
  statusEl.textContent =
    `Energy: ${Math.floor(state.energy)} | Units: ${playerUnits} | Kills: ${state.units.reduce((s, u) => s + u.kills, 0)} | On Grid: ${powered}`;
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

const pFactory = createBuilding('factory', state.playerResource.x, state.playerResource.y);
pFactory.faction = 'player';
state.playerFactory = pFactory;

const pBarracks = createBuilding('barracks', 500, 300);
pBarracks.faction = 'player';
state.playerBarracks = pBarracks;

state.energy = 200;

requestAnimationFrame(loop);
