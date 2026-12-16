// ============================================================
// AUTO BATTLER - Prototype (Step 1)
// Single player, no bot yet. Just the core loop:
// economy -> units -> auto-move to center -> auto combat.
// ============================================================

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

// ---------- Config ----------
const CONFIG = {
  mapSize: 2000,           // world is 2000x2000 units
  viewScale: 0.5,          // zoom out so we see more
  playerColor: '#4fc3f7',
  enemyColor: '#ef5350',
  resourceColor: '#ffd54f',
  commandCenterColor: '#4fc3f7',
  factoryColor: '#81c784',
  barracksColor: '#ba68c8',
  unitColor: '#4fc3f7',
  enemyUnitColor: '#ef5350',

  // Economy
  resourceMaxAmount: 5000,
  factoryHarvestRate: 10,   // resource per second
  factoryHarvestRange: 60, // Factory must be on or right next to resource
  commandCenterEnergyMax: 1000,

  // Building costs
  factoryCost: 200,
  barracksCost: 300,
  unitCost: 50,

  // Unit
  unitSpawnInterval: 2.0,   // seconds
  unitSpeed: 60,            // units per second
  unitBaseHp: 100,
  unitBaseDamage: 10,
  unitAttackRange: 30,
  unitAttackCooldown: 0.8,
  unitGrowPerKill: 1.15,    // 15% size/hp/damage increase per kill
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
    x,
    y,
    faction,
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

// ---------- Setup (initial scene) ----------
function setup() {
  // Player Command Center
  state.playerCC = createBuilding('commandCenter', 300, 300);
  state.playerCC.faction = 'player';

  // Resource near player
  const playerRes = createResource(450, 350, CONFIG.resourceMaxAmount);

  // Enemy Command Center (placeholder for later bot)
  const enemyCC = createBuilding('commandCenter', 1700, 1700);
  enemyCC.faction = 'enemy';

  // Resource near enemy
  createResource(1550, 1650, CONFIG.resourceMaxAmount);

  // Center resource (contested)
  createResource(CONFIG.centerPoint.x, CONFIG.centerPoint.y, CONFIG.resourceMaxAmount);

  // Store player's resource so we can place factory on it
  state.playerResource = playerRes;
}

// ---------- Update loop ----------
function update(dt) {
  state.time += dt;

  // 1. Factory harvests resource -> energy
  // (for now we just give player energy from resource within range)
  const factory = state.buildings.find(b => b.type === 'factory' && b.faction === 'player');
  if (factory) {
    const res = state.buildings.find(
      b => b.type === 'resource' && b.amount > 0 && dist(b, factory) < CONFIG.factoryHarvestRange
    );
    if (res) {
      const amount = Math.min(res.amount, CONFIG.factoryHarvestRate * dt);
      res.amount -= amount;
      state.energy = Math.min(CONFIG.commandCenterEnergyMax, state.energy + amount);
    }
  }

  // 2. Barracks spawns units
  const barracks = state.buildings.find(b => b.type === 'barracks' && b.faction === 'player');
  if (barracks && state.time - state.lastSpawn > CONFIG.unitSpawnInterval) {
    if (state.energy >= CONFIG.unitCost) {
      state.energy -= CONFIG.unitCost;
      createUnit(barracks.x, barracks.y, 'player');
      state.lastSpawn = state.time;
    }
  }

  // 3. Units: move toward center, then fight
  for (const u of state.units) {
    if (u.hp <= 0) continue;

    // Find enemy unit within range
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
      // attack
      u.attackCooldown -= dt;
      if (u.attackCooldown <= 0) {
        target.hp -= u.damage;
        u.attackCooldown = CONFIG.unitAttackCooldown;
        if (target.hp <= 0) {
          growUnit(u);
        }
      }
    } else {
      // move toward center (or toward target if exists)
      const goal = target || CONFIG.centerPoint;
      const dx = goal.x - u.x;
      const dy = goal.y - u.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      u.x += (dx / d) * CONFIG.unitSpeed * dt;
      u.y += (dy / d) * CONFIG.unitSpeed * dt;
    }
  }

  // remove dead units
  state.units = state.units.filter(u => u.hp > 0);
}

// ---------- Rendering ----------
function render() {
  // clear
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // camera: center on map center, apply scale
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(CONFIG.viewScale, CONFIG.viewScale);
  ctx.translate(-CONFIG.mapSize / 2, -CONFIG.mapSize / 2);

  // map background
  ctx.fillStyle = '#1a1a2e';
  ctx.fillRect(0, 0, CONFIG.mapSize, CONFIG.mapSize);

  // center point marker
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(CONFIG.centerPoint.x, CONFIG.centerPoint.y, CONFIG.centerRadius, 0, Math.PI * 2);
  ctx.stroke();

  // buildings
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
    } else if (b.type === 'factory') {
      // draw connection line to nearest resource in range
      const res = state.buildings.find(
        r => r.type === 'resource' && r.amount > 0 && dist(r, b) <= CONFIG.factoryHarvestRange
      );
      if (res) {
        ctx.strokeStyle = CONFIG.factoryColor;
        ctx.lineWidth = 3;
        ctx.globalAlpha = 0.6;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(res.x, res.y);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = CONFIG.factoryColor;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y - b.radius);
      ctx.lineTo(b.x + b.radius, b.y + b.radius);
      ctx.lineTo(b.x - b.radius, b.y + b.radius);
      ctx.closePath();
      ctx.fill();
    } else if (b.type === 'barracks') {
      ctx.fillStyle = CONFIG.barracksColor;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y - b.radius);
      ctx.lineTo(b.x + b.radius, b.y);
      ctx.lineTo(b.x, b.y + b.radius);
      ctx.lineTo(b.x - b.radius, b.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  // units
  for (const u of state.units) {
    ctx.fillStyle = u.faction === 'player' ? CONFIG.unitColor : CONFIG.enemyUnitColor;
    ctx.beginPath();
    ctx.arc(u.x, u.y, u.radius, 0, Math.PI * 2);
    ctx.fill();

    // hp bar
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
  statusEl.textContent =
    `Energy: ${Math.floor(state.energy)} | Units: ${state.units.filter(u => u.faction === 'player').length} | Kills: ${state.units.reduce((s, u) => s + u.kills, 0)}`;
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

// Factory MUST be on or right next to a resource.
// For now we place it exactly on the player's starting resource.
const pFactory = createBuilding('factory', state.playerResource.x, state.playerResource.y);
pFactory.faction = 'player';
state.playerFactory = pFactory;

const pBarracks = createBuilding('barracks', 500, 300);
pBarracks.faction = 'player';
state.playerBarracks = pBarracks;

// Give some starting energy so units start spawning immediately
state.energy = 200;

requestAnimationFrame(loop);
