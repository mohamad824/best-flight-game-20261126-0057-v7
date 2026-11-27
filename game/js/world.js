// world.js — assembles one living 3D world per map: the heightfield terrain,
// the animated sea, the sky dome, drifting clouds, forests, villages, the
// carrier, the enemy ship, icebergs, the lighthouse, the ring course and
// the floating pickups. Placement is seeded, so every map rebuilds the same.
import { makeRng, clamp } from './noise.js';
import { buildTerrain, buildWater, buildSky, buildSunDisc, buildAurora, groundHeight, WORLD_HALF } from './terrain.js';
import {
  newMesh, finishMesh, mergeInto, buildAircraft, buildRing, buildTree, buildSnowTree,
  buildHouse, buildCloud, buildIceberg, buildCarrier, buildCarrierLights, buildCarrierRadar, buildDestroyer, buildLighthouse, buildItem,
} from './meshes.js';
import { SHIPS, ACES, ITEM_KINDS } from './data.js';

function tint(mesh, rgb) {
  for (let i = 0; i < mesh.col.length; i += 3) {
    mesh.col[i] *= rgb[0]; mesh.col[i + 1] *= rgb[1]; mesh.col[i + 2] *= rgb[2];
  }
  return mesh;
}

function placeOnGround(map, rng, tries, accept) {
  for (let t = 0; t < tries; t++) {
    const x = (rng() * 2 - 1) * 2600;
    const z = (rng() * 2 - 1) * 2600;
    const h = groundHeight(map, x, z);
    if (accept(x, z, h)) return { x, z, h };
  }
  return null;
}

export function buildWorld(map, renderer) {
  const rng = makeRng(map.id === 'valley' ? 41 : map.id === 'arctic' ? 42 : map.id === 'storm' ? 43 : 44);
  const W = { map, rings: [], items: [], ships: [], bandits: [], clouds: [], tracers: [], particles: [] };

  renderer.upload('terrain', buildTerrain(map));
  renderer.upload('water', buildWater(map));
  renderer.upload('sky', buildSky(map));
  renderer.upload('sun', buildSunDisc(map));
  if (map.aurora) renderer.upload('aurora', buildAurora());

  // Clouds: one merged mesh per layer, drifting as a group.
  const cloudMesh = newMesh();
  const cloudTint = map.storm ? [0.16, 0.17, 0.22] : map.aurora ? [0.35, 0.38, 0.5] : [1, 1, 1];
  const cloudBase = map.storm ? 420 : map.aurora ? 700 : 620;
  for (let i = 0; i < 26; i++) {
    const c = buildCloud(rng);
    mergeInto(cloudMesh, c, (rng() * 2 - 1) * 3000, cloudBase + rng() * 260, (rng() * 2 - 1) * 3000, 1.4 + rng() * 1.2);
  }
  tint(cloudMesh, cloudTint);
  renderer.upload('clouds', finishMesh(cloudMesh));
  W.cloudDrift = 0;

  // Forest: trees clustered where the ground is low and gentle, thicker
  // along the valley river and the fjord shore.
  const treeMesh = newMesh();
  const snowTrees = map.id === 'arctic';
  const treeCount = map.terrain.amp === 0 ? 90 : 340;
  let placed = 0;
  for (let i = 0; i < treeCount * 4 && placed < treeCount; i++) {
    const spot = placeOnGround(map, rng, 1, (x, z, h) => {
      if (map.terrain.amp === 0) return h > 10 && h < 90;
      if (map.id === 'arctic') return h > 6 && h < 120;
      return h > 10 && h < 210;
    });
    if (!spot) continue;
    const t = snowTrees ? buildSnowTree(rng) : buildTree(rng);
    const s = 0.8 + rng() * 0.9;
    mergeInto(treeMesh, t, spot.x, spot.h - 0.5, spot.z, s);
    placed++;
  }
  renderer.upload('trees', finishMesh(treeMesh));

  // Village: a cluster of houses with lit windows around a clearing.
  const houseMesh = newMesh();
  const night = map.id === 'arctic' || map.id === 'storm';
  const village = map.id === 'valley' ? { x: 620, z: 700 } : map.id === 'arctic' ? { x: -720, z: 500 } : { x: 900, z: -900 };
  for (let i = 0; i < 12; i++) {
    const hx = village.x + (rng() * 2 - 1) * 150;
    const hz = village.z + (rng() * 2 - 1) * 120;
    const h = groundHeight(map, hx, hz);
    if (h < 2) continue;
    const house = buildHouse(rng, night);
    mergeInto(houseMesh, house, hx, h - 0.3, hz, 1 + rng() * 0.4);
  }
  renderer.upload('village', finishMesh(houseMesh));
  W.village = village;

  // The carrier: home base. On land maps it anchors in the river or the
  // fjord channel, where the water is deep — never beached on a hillside.
  // The island's lit windows are a separate emissive mesh, and the radar
  // antenna spins on its own mesh above the mast. `night` is the village
  // flag declared above (arctic/storm).
  renderer.upload('carrier', buildCarrier(night));
  renderer.upload('carrierLights', buildCarrierLights(night));
  renderer.upload('carrierRadar', buildCarrierRadar());
  const channelX = (z) => map.id === 'valley' ? Math.sin(z * 0.00045) * 320 : map.id === 'arctic' ? Math.sin(z * 0.00035 + 2) * 420 : 0;
  const carrierPos = map.terrain.amp === 0 ? { x: 0, y: 0, z: 300 } : { x: channelX(850), y: 0, z: 850 };
  W.carrier = { x: carrierPos.x, y: carrierPos.y, z: carrierPos.z, heading: 0 };
  W.radarPos = { x: carrierPos.x + 16, y: 44.5, z: carrierPos.z - 28 };

  // Enemy ship: DUSKFANG on ocean/storm/valley, RIMEFANG in the arctic.
  // It always floats on real water: on the river/fjord centreline on land
  // maps, on a scanned open-water spot on sea maps.
  const shipSpec = SHIPS[map.ship];
  renderer.upload('destroyer', buildDestroyer(shipSpec));
  let shipPos;
  if (map.id === 'valley') {
    shipPos = { x: Math.sin(-1400 * 0.00045) * 320, y: 0, z: -1400 };
  } else if (map.id === 'arctic') {
    shipPos = { x: Math.sin(-1100 * 0.00035 + 2) * 420, y: 0, z: -1100 };
  } else {
    shipPos = { x: 300, y: 0, z: -700 };
    for (let t = 0; t < 40; t++) {
      const sx = (rng() * 2 - 1) * 1200, sz = -400 - rng() * 1600;
      if (groundHeight(map, sx, sz) < -5) { shipPos = { x: sx, y: 0, z: sz }; break; }
    }
  }
  W.ships.push({ name: shipSpec.name, role: shipSpec.role, x: shipPos.x, y: 0, z: shipPos.z, hull: shipSpec.hull, maxHull: shipSpec.hull, heading: 0.6, sunk: false, kind: 'enemy' });

  // Lighthouse on the arctic shore.
  if (map.id === 'arctic') {
    renderer.upload('lighthouse', buildLighthouse());
    W.lighthouse = { x: 620, y: groundHeight(map, 620, -500), z: -500 };
  }

  // Icebergs drifting in the fjord.
  if (map.id === 'arctic') {
    const bergMesh = newMesh();
    for (let i = 0; i < 14; i++) {
      const bx = Math.sin(i * 1.7) * 380 + (rng() * 2 - 1) * 120;
      const bz = -2400 + i * 320 + rng() * 120;
      const b = buildIceberg(rng);
      mergeInto(bergMesh, b, bx, -2, bz, 1);
    }
    renderer.upload('icebergs', finishMesh(bergMesh));
  }

  // The ring course: a weaving line of rings down the map, the ace's route.
  // Every ring hangs clear above the ground beneath it.
  renderer.upload('ring', buildRing(26, 2.2));
  for (let i = 0; i < 8; i++) {
    const z = -150 - i * 340;
    const x = Math.sin(i * 0.9) * 420 + Math.sin(i * 0.37) * 160;
    const y0 = 150 + Math.sin(i * 1.3) * 90 + (map.id === 'valley' ? 60 : 0);
    const y = Math.max(y0, groundHeight(map, x, z) + 70);
    W.rings.push({ x, y, z, r: 26, passed: false, index: i });
  }

  // Pickups floating near the course and around the carrier, always above
  // the ground so they can be reached without scraping a hillside.
  const kinds = Object.keys(ITEM_KINDS);
  for (let i = 0; i < 14; i++) {
    const kind = kinds[i % kinds.length];
    const ring = W.rings[i % W.rings.length];
    const ix = ring.x + (rng() * 2 - 1) * 130;
    const iz = ring.z + (rng() * 2 - 1) * 120;
    const iy = Math.max(ring.y + (rng() * 2 - 1) * 45, groundHeight(map, ix, iz) + 40);
    const it = { kind, x: ix, y: iy, z: iz, taken: false };
    W.items.push(it);
    renderer.upload('item-' + kind + '-' + i, buildItem(kind, ITEM_KINDS[kind].color));
  }

  // The enemy ace, built from his own colours.
  const aceSpec = ACES[map.ace];
  renderer.upload('ace', buildAircraft({ colors: aceSpec.colors, len: aceSpec.len, span: aceSpec.span, prop: false, floats: false }));
  W.aceSpec = aceSpec;

  // Three bandits for the ESCAPE mission.
  for (let i = 0; i < 3; i++) {
    const spec = { colors: { body: [0.55, 0.20, 0.20], wing: [0.35, 0.15, 0.15], tail: [0.55, 0.20, 0.20], trim: [0.9, 0.9, 0.9] }, len: 13, span: 11, prop: false, floats: false };
    renderer.upload('bandit-' + i, buildAircraft(spec));
  }
  W.bandits = [
    { x: -120, y: 220, z: -300, hull: 40, alive: true },
    { x: 140, y: 260, z: -420, hull: 40, alive: true },
    { x: 0, y: 200, z: -600, hull: 40, alive: true },
  ];

  return W;
}

// A tracer bolt: a thin stretched box from the gun to the hit point.
export function tracerMesh(from, to) {
  const m = newMesh();
  const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  const ux = dx / len, uy = dy / len, uz = dz / len;
  // Build a box along the bolt direction using a perpendicular frame.
  const px = -uz, pz = ux, py = 0;
  const pl = Math.hypot(px, py, pz) || 1;
  const q = [px / pl, 0, pz / pl];
  const r = [uy * q[2] - uz * q[1], uz * q[0] - ux * q[2], ux * q[1] - uy * q[0]];
  const w = 0.35;
  const a = [from[0] + q[0] * w, from[1] + q[1] * w, from[2] + q[2] * w];
  const b = [from[0] - q[0] * w, from[1] - q[1] * w, from[2] - q[2] * w];
  const c = [to[0] + q[0] * w, to[1] + q[1] * w, to[2] + q[2] * w];
  const d = [to[0] - q[0] * w, to[1] - q[1] * w, to[2] - q[2] * w];
  const e = [from[0] + r[0] * w, from[1] + r[1] * w, from[2] + r[2] * w];
  const f = [from[0] - r[0] * w, from[1] - r[1] * w, from[2] - r[2] * w];
  const g = [to[0] + r[0] * w, to[1] + r[1] * w, to[2] + r[2] * w];
  const h = [to[0] - r[0] * w, to[1] - r[1] * w, to[2] - r[2] * w];
  const col = [1.0, 0.85, 0.30];
  // Two crossing quads read as a bolt from any angle.
  const pushQuad = (p1, p2, p3, p4) => {
    const base = m.pos.length / 3;
    const u = [p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]];
    const v = [p3[0] - p1[0], p3[1] - p1[1], p3[2] - p1[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const nl = Math.hypot(n[0], n[1], n[2]) || 1;
    n = [n[0] / nl, n[1] / nl, n[2] / nl];
    for (const p of [p1, p2, p3, p1, p3, p4]) {
      m.pos.push(p[0], p[1], p[2]);
      m.norm.push(n[0], n[1], n[2]);
      m.col.push(col[0], col[1], col[2]);
    }
    m.idx.push(base, base + 1, base + 2, base + 3, base + 4, base + 5);
  };
  pushQuad(a, b, d, c);
  pushQuad(e, f, h, g);
  return finishMesh(m);
}
