// flight.js — the flight model and the fight: throttle and turn discipline,
// the ace that weaves down the ring course, the three bandits, guns and
// missiles, fuel and hull as real decisions, rings, pickups and the score.
import { clamp, lerp } from './noise.js';
import { groundHeight } from './terrain.js';

export function makeState(map, aircraft, mission) {
  return {
    screen: 'title', // title | flying | paused | results
    view: 'chase', // chase | cockpit | far
    map, aircraft, mission,
    // Player kinematics. Forward is -Z at heading 0; x east, y up.
    px: 0, py: 14, pz: 340,
    heading: 0, pitch: 0, roll: 0,
    spd: 0, thr: 0.55,
    fuel: 100, hull: 100, gear: true,
    score: 0, chain: 1, chainTimer: 0,
    ringsPassed: 0, ringsTotal: 8,
    itemsCollected: 0,
    inventory: { fuel: 0, repair: 0, missile: 2, shield: 0, boost: 0 },
    time: 0, sortieClock: 0,
    gForce: 1.0,
    ace: null, shipSunk: 0, aceDown: false,
    resultLine: '', resultWin: false,
    pursuit: 0, pursuitDist: 0,
    lock: false, wep: false,
    kills: 0, banditsDown: 0,
    crash: false, message: '',
    messageTimer: 0,
  };
}

export function resetSortie(S, world) {
  S.px = world.carrier.x; S.py = 12; S.pz = world.carrier.z + 20;
  S.heading = 0; S.pitch = 0; S.roll = 0;
  S.spd = 0; S.thr = 0.55;
  S.fuel = 100; S.hull = 100; S.gear = true;
  S.score = 0; S.chain = 1; S.chainTimer = 0;
  S.ringsPassed = 0; S.itemsCollected = 0;
  S.inventory = { fuel: 0, repair: 0, missile: 2, shield: 0, boost: 0 };
  S.sortieClock = 0; S.aceDown = false; S.shipSunk = 0;
  S.resultLine = ''; S.resultWin = false; S.kills = 0; S.banditsDown = 0;
  S.crash = false; S.pursuit = 0; S.message = ''; S.messageTimer = 0;
  for (const r of world.rings) r.passed = false;
  for (const it of world.items) it.taken = false;
  for (const sh of world.ships) { sh.hull = sh.maxHull; sh.sunk = false; }
  const ace = world.aceSpec;
  S.ace = { x: 0, y: 230, z: -260, heading: 0, pitch: 0, roll: 0, hull: ace.hull, maxHull: ace.hull, speed: 150, phase: 0, weave: 0 };
  for (const b of world.bandits) { b.alive = true; b.hull = 40; }
  S.screen = 'flying';
}

// The ace flies the ring course ahead of the player, weaving to shake a
// tail. His heading always points at the next ring on his route.
export function updateAce(S, world, dt) {
  const ace = S.ace;
  if (!ace || S.aceDown) return;
  const target = world.rings[Math.min(S.ringsPassed + 1, world.rings.length - 1)];
  ace.weave += dt * 0.9;
  const tx = target.x + Math.sin(ace.weave) * 45;
  const ty = target.y + Math.sin(ace.weave * 1.7) * 30;
  const tz = target.z;
  const dx = tx - ace.x, dy = ty - ace.y, dz = tz - ace.z;
  const dist = Math.hypot(dx, dy, dz) || 1;
  const wantHeading = Math.atan2(-dx, -dz);
  let dh = wantHeading - ace.heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  ace.heading += clamp(dh, -1.1 * dt, 1.1 * dt);
  const wantPitch = clamp(Math.asin(clamp(dy / dist, -1, 1)), -0.4, 0.4);
  ace.pitch += (wantPitch - ace.pitch) * Math.min(1, dt * 1.5);
  ace.roll = clamp(-dh * 2.2, -0.9, 0.9);
  const v = ace.speed;
  ace.x += -Math.sin(ace.heading) * Math.cos(ace.pitch) * v * dt;
  ace.z += -Math.cos(ace.heading) * Math.cos(ace.pitch) * v * dt;
  ace.y += Math.sin(ace.pitch) * v * dt;
  ace.y = clamp(ace.y, 60, 900);
  // The ace never flies into a mountainside: stay clear of the ground.
  const ag = groundHeight(S.map, ace.x, ace.z);
  if (ace.y < ag + 70) ace.y = ag + 70;
  // Loop the route: when the ace reaches the end, he turns back up-course.
  if (ace.z < -2700) {
    ace.z = -200; ace.x = 0; ace.y = 240;
    S.ringsPassed = Math.max(0, S.ringsPassed - 2);
  }
}

// Bandits hunt the player from behind in the ESCAPE mission.
export function updateBandits(S, world, dt) {
  if (S.mission.id !== 'escape') return;
  for (const b of world.bandits) {
    if (!b.alive) continue;
    const dx = S.px - b.x, dy = S.py - b.y, dz = S.pz - b.z;
    const dist = Math.hypot(dx, dy, dz) || 1;
    const speed = 165;
    b.x += (dx / dist) * speed * dt;
    b.y += (dy / dist) * speed * dt * 0.6;
    b.z += (dz / dist) * speed * dt;
    const bg = groundHeight(S.map, b.x, b.z);
    if (b.y < bg + 60) b.y = bg + 60;
    // A bandit on the player's tail chips the hull.
    if (dist < 260 && Math.abs(dy) < 60) {
      S.hull -= 2.2 * dt * (S.inventory.shield > 0 ? 0.3 : 1);
      if (S.inventory.shield > 0) S.inventory.shield = Math.max(0, S.inventory.shield - dt * 0.05);
    }
  }
}

function fireGuns(S, world, dt) {
  // Guns reach 700 m straight ahead; a hit needs the target near the line.
  const fx = -Math.sin(S.heading) * Math.cos(S.pitch);
  const fy = Math.sin(S.pitch);
  const fz = -Math.cos(S.heading) * Math.cos(S.pitch);
  const from = [S.px + fx * 8, S.py + fy * 8, S.pz + fz * 8];
  let best = null, bestD = 700;
  const targets = [];
  if (S.ace && !S.aceDown) targets.push({ obj: S.ace, kind: 'ace', x: S.ace.x, y: S.ace.y, z: S.ace.z, radius: 16 });
  for (const sh of world.ships) if (!sh.sunk) targets.push({ obj: sh, kind: 'ship', x: sh.x, y: sh.y + 8, z: sh.z, radius: 55 });
  for (const b of world.bandits) if (b.alive) targets.push({ obj: b, kind: 'bandit', x: b.x, y: b.y, z: b.z, radius: 14 });
  for (const t of targets) {
    const dx = t.x - from[0], dy = t.y - from[1], dz = t.z - from[2];
    const along = dx * fx + dy * fy + dz * fz;
    if (along < 20 || along > bestD) continue;
    const perp = Math.hypot(dx - fx * along, dy - fy * along, dz - fz * along);
    if (perp < t.radius + along * 0.06) { best = t; bestD = along; }
  }
  const to = best
    ? [best.x, best.y, best.z]
    : [from[0] + fx * 650, from[1] + fy * 650, from[2] + fz * 650];
  world.tracers.push({ from, to, life: 0.09, max: 0.09 });
  if (best) {
    if (best.kind === 'ace') {
      best.obj.hull -= 26 * dt * 60 / 60 * 0.9;
      S.score += 25;
      if (best.obj.hull <= 0 && !S.aceDown) {
        S.aceDown = true;
        S.kills++;
        S.score += 5000 * S.chain;
        endSortie(S, true, 'ACE DOWN — ' + S.map.ace + ' IS DOWN. SORTIE COMPLETE.');
      }
    } else if (best.kind === 'ship') {
      best.obj.hull -= 14 * dt * 60 / 60;
      S.score += 15;
      if (best.obj.hull <= 0 && !best.obj.sunk) {
        best.obj.sunk = true;
        S.shipSunk++;
        S.score += 2000 * S.chain;
        S.message = best.obj.name + ' SUNK — +2000';
        S.messageTimer = 3;
      }
    } else {
      best.obj.hull -= 30 * dt;
      S.score += 25;
      if (best.obj.hull <= 0) {
        best.obj.alive = false;
        S.banditsDown++;
        S.kills++;
        S.score += 1500 * S.chain;
        S.message = 'BANDIT DOWN — ' + S.banditsDown + ' OF 3';
        S.messageTimer = 3;
        if (S.mission.id === 'escape' && S.banditsDown >= 3) {
          endSortie(S, true, 'ALL BANDITS DOWN — THE SKY IS YOURS.');
        }
      }
    }
  }
}

function fireMissile(S, world) {
  if (S.inventory.missile <= 0) { S.message = 'NO MISSILES — FLY A MISSILE PACK'; S.messageTimer = 2; return; }
  if (!S.ace || S.aceDown) return;
  const d = Math.hypot(S.ace.x - S.px, S.ace.y - S.py, S.ace.z - S.pz);
  if (d > 900) { S.message = 'NO LOCK — CLOSE TO WITHIN 900 M'; S.messageTimer = 2; return; }
  S.inventory.missile--;
  S.ace.hull -= 45;
  S.score += 150;
  world.tracers.push({ from: [S.px, S.py - 2, S.pz], to: [S.ace.x, S.ace.y, S.ace.z], life: 0.5, max: 0.5 });
  if (S.ace.hull <= 0 && !S.aceDown) {
    S.aceDown = true;
    S.kills++;
    S.score += 5000 * S.chain;
    endSortie(S, true, 'MISSILE KILL — ' + S.map.ace + ' IS DOWN. SORTIE COMPLETE.');
  }
}

export function endSortie(S, win, line) {
  S.screen = 'results';
  S.resultWin = win;
  S.resultLine = line;
  S.thr = 0;
}

export function updateFlight(S, world, input, dt) {
  if (S.screen !== 'flying') return;
  S.sortieClock += dt;
  S.time += dt;
  const ac = S.aircraft;
  const maxSpd = 95 + ac.spd * 42; // knots-ish, 137..305
  const agility = 0.55 + ac.agi * 0.16;

  // Throttle.
  if (input.throttleUp) S.thr = clamp(S.thr + dt * 0.45, 0, 1);
  if (input.throttleDown) S.thr = clamp(S.thr - dt * 0.45, 0, 1);
  let targetSpd = S.thr * maxSpd;
  if (S.wep || input.wep) targetSpd = Math.min(targetSpd * 1.25, maxSpd * 1.25);
  if (S.fuel <= 0) targetSpd = 0;
  S.spd += (targetSpd - S.spd) * Math.min(1, dt * 0.55);
  if (S.fuel <= 0 && S.spd < 30) S.spd = Math.max(S.spd - dt * 8, 0);

  // Turn discipline: bank to turn, pitch with the stick, G builds in a
  // hard pull and bleeds speed.
  const bankIn = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const pitchIn = (input.up ? 1 : 0) - (input.down ? 1 : 0);
  const targetRoll = bankIn * 1.05;
  S.roll += (targetRoll - S.roll) * Math.min(1, dt * 2.6 * agility);
  const turnRate = -S.roll * 0.55 * agility * clamp(S.spd / 120, 0.25, 1);
  S.heading += turnRate * dt;
  const targetPitch = clamp(pitchIn * 0.42 - S.roll * 0.06, -0.5, 0.55);
  S.pitch += (targetPitch - S.pitch) * Math.min(1, dt * 2.2 * agility);
  S.gForce = 1 + Math.abs(S.roll) * 1.6 + Math.abs(S.pitch) * 0.9;
  if (S.gForce > 3.2) S.spd -= dt * 14; // hard G bleeds speed

  // Move.
  const v = S.spd * 0.514; // knots to m/s
  S.px += -Math.sin(S.heading) * Math.cos(S.pitch) * v * dt;
  S.pz += -Math.cos(S.heading) * Math.cos(S.pitch) * v * dt;
  S.py += Math.sin(S.pitch) * v * dt;
  // Out of fuel the aircraft sinks fast: it cannot hang in the sky forever.
  if (S.fuel <= 0) S.py -= dt * 30;

  // Fuel burn: throttle and WEP drink it; coasting sips it.
  S.fuel -= dt * (0.10 + S.thr * 0.55 + (S.wep || input.wep ? 0.9 : 0)) * (ac.spd >= 4 ? 1.15 : 1);
  if (S.fuel <= 0) {
    S.fuel = 0;
    if (S.spd < 40) S.message = 'FUEL EMPTY — GLIDING';
  }

  // Stay inside the world. The floor is below the waterline so a dead-stick
  // sink can reach the forced-landing check instead of hovering at y=4.
  S.px = clamp(S.px, -WORLD_EDGE(), WORLD_EDGE());
  S.pz = clamp(S.pz, -WORLD_EDGE(), WORLD_EDGE());
  S.py = clamp(S.py, -20, 1200);

  // Terrain and water: a hard hit ends the sortie.
  const ground = groundHeight(S.map, S.px, S.pz);
  const waterLevel = S.map.water.level;
  if (S.py <= ground + 2 && S.spd > 25) {
    S.hull = 0;
    endSortie(S, false, 'TERRAIN STRIKE — YOU FLEW INTO THE ' + (S.map.id === 'valley' ? 'MOUNTAINSIDE' : S.map.id === 'arctic' ? 'FJORD WALL' : 'ISLAND') + '.');
    return;
  }
  if (S.py <= waterLevel + 2 && S.spd > 25 && ground < waterLevel) {
    S.hull = 0;
    endSortie(S, false, 'DITCHED IN THE ' + (S.map.id === 'arctic' ? 'FROZEN FJORD' : 'SEA') + ' — SORTIE LOST.');
    return;
  }
  // Gentle ground effect: skimming the deck is allowed, not rewarded.
  if (S.py < ground + 12) S.py = ground + 12;

  // Rings: fly through the next ring to bank the chain.
  const ring = world.rings[S.ringsPassed];
  if (ring && !ring.passed) {
    const d = Math.hypot(S.px - ring.x, S.py - ring.y, S.pz - ring.z);
    if (d < ring.r + 6) {
      ring.passed = true;
      S.ringsPassed++;
      S.chain = Math.min(S.chain + 1, 8);
      S.chainTimer = 12;
      S.score += 500 * S.chain;
      S.message = 'RING ' + S.ringsPassed + ' OF 8 — CHAIN x' + S.chain + ' — +' + 500 * S.chain;
      S.messageTimer = 2.5;
      if (S.ringsPassed >= S.ringsTotal) {
        S.score += 1000;
        S.message = 'ALL RINGS FLOWN — THE ACE IS EXPOSED';
        S.messageTimer = 3;
      }
    }
  }
  if (S.chainTimer > 0) {
    S.chainTimer -= dt;
    if (S.chainTimer <= 0) S.chain = 1;
  }

  // Pickups.
  for (const it of world.items) {
    if (it.taken) continue;
    const d = Math.hypot(S.px - it.x, S.py - it.y, S.pz - it.z);
    if (d < 26) {
      it.taken = true;
      S.itemsCollected++;
      S.chain = Math.min(S.chain + 1, 8);
      S.chainTimer = 12;
      if (it.kind === 'fuel') { S.fuel = clamp(S.fuel + 35, 0, 100); S.message = 'FUEL DRUM — +35 FUEL'; }
      else if (it.kind === 'repair') { S.hull = clamp(S.hull + 30, 0, 100); S.message = 'REPAIR KIT — HULL +30'; }
      else if (it.kind === 'missile') { S.inventory.missile += 2; S.message = 'MISSILE PACK — +2 MISSILES'; }
      else if (it.kind === 'shield') { S.inventory.shield = 100; S.message = 'SHIELD CELL — SHIELD UP'; }
      else { S.inventory.boost += 1; S.fuel = clamp(S.fuel + 15, 0, 100); S.message = 'BOOST CAN — WEP FUEL +15'; }
      S.messageTimer = 2.5;
      S.score += 200 * S.chain;
    }
  }

  // Pursuit: how close and how well the player sits on the ace's tail.
  if (S.ace && !S.aceDown) {
    const d = Math.hypot(S.ace.x - S.px, S.ace.y - S.py, S.ace.z - S.pz);
    S.pursuitDist = d;
    const behind = (S.pz > S.ace.z + 40) && d < 700;
    S.pursuit = clamp(S.pursuit + (behind ? dt * 14 : -dt * 8), 0, 100);
    const aim = Math.atan2(-(S.ace.x - S.px), -(S.ace.z - S.pz));
    let dh = aim - S.heading;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    S.lock = d < 800 && Math.abs(dh) < 0.14;
    // Duel: the ace turns and shoots back when the player overshoots.
    if (S.mission.id === 'duel' && d < 300 && S.pz < S.ace.z) {
      S.hull -= 3.5 * dt * (S.inventory.shield > 0 ? 0.3 : 1);
    }
  }

  // Weapons. SHIFT is WEP: a quarter more speed at a heavy fuel cost.
  S.wep = !!input.wep;
  if (input.fire) fireGuns(S, world, dt);
  if (input.missile) { fireMissile(S, world); input.missile = false; }

  // Damage kills.
  if (S.hull <= 0) {
    S.hull = 0;
    endSortie(S, false, 'HULL LOST — YOUR AIRCRAFT IS DOWN.');
    return;
  }
  if (S.fuel <= 0 && S.spd < 25 && S.py <= ground + 18) {
    endSortie(S, false, 'OUT OF FUEL — FORCED LANDING SHORT OF HOME.');
    return;
  }
  if (S.messageTimer > 0) S.messageTimer -= dt;

  updateAce(S, world, dt);
  updateBandits(S, world, dt);

  // Escape mission: survive 90 seconds and the hunt breaks off.
  if (S.mission.id === 'escape' && S.sortieClock > 90) {
    endSortie(S, true, 'YOU BROKE THE PURSUIT — 90 SECONDS SURVIVED.');
  }
}

function WORLD_EDGE() { return 3300; }
