// main.js — DANGER ZONE v7: the game controller. Boots the WebGL world,
// runs the title / flying / paused / results state machine, reads keyboard
// and mouse, flies the true-3D cameras, and draws every frame: terrain,
// sea, sky, clouds, forests, villages, ships, rings, tracers and weather.
import { MAPS, AIRCRAFT, MISSIONS } from './data.js';
import { makeState, resetSortie, updateFlight, endSortie } from './flight.js';
import { buildWorld, tracerMesh } from './world.js';
import { Renderer, matIdentity, matMultiply, matTranslate, matScale, matRotX, matRotY, matRotZ, matYawPitchRoll, matPerspective, matLookAt } from './renderer.js';
import { newMesh, finishMesh, buildAircraft, ellipsoid } from './meshes.js';
import { groundHeight } from './terrain.js';
import { updateHud, fmtClock } from './hud.js';
import { SoundBank } from './audio.js';
import { makeRng, clamp, lerp } from './noise.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const sceneParam = params.get('scene') || '';

const canvas = $('gl');
const renderer = new Renderer(canvas);
const sounds = new SoundBank();

let mapIdx = 2; // MOUNTAIN VALLEY default, like the series' home turf
let acIdx = 0; // TIDEHAWK, the hero floatplane
let missionIdx = 0;
let S = makeState(MAPS[mapIdx], AIRCRAFT[acIdx], MISSIONS[missionIdx]);
let world = null;
let playerMeshName = 'player';

const input = {
  throttleUp: false, throttleDown: false,
  left: false, right: false, up: false, down: false,
  fire: false, missile: false, wep: false, boost: false,
};

const cam = { pos: [0, 60, 420], target: [0, 40, 0], up: [0, 1, 0] };
let flash = 0; // lightning flash brightness, decays each frame
let boltTimer = 5; // seconds until the next strike on the storm map
let boltMesh = null, boltLife = 0;
let rainTimer = 0;
let particles = [];
let orbitAngle = 0;

function envFor(map) {
  return {
    sunDir: map.sunDir, sunColor: map.sunColor, ambient: map.ambient,
    fog: map.sky.fog, waveAmp: map.storm ? 3.4 : map.id === 'arctic' ? 1.1 : 1.6,
    glint: map.water.glint,
  };
}

function loadMap(i, keepSortie) {
  mapIdx = i;
  const map = MAPS[i];
  world = buildWorld(map, renderer);
  renderer.upload('player', buildAircraft(AIRCRAFT[acIdx]));
  uploadPropDisc();
  S.map = map;
  if (!keepSortie) {
    S = makeState(map, AIRCRAFT[acIdx], MISSIONS[missionIdx]);
    S.screen = 'title';
  }
}

// The prop disc is rebuilt only when the aircraft changes, never per frame.
function uploadPropDisc() {
  const disc = newMesh();
  const r = AIRCRAFT[acIdx].span * 0.32;
  ellipsoid(disc, [0, 0, 0], [r, r, 0.1], [0.85, 0.87, 0.9], 14, 4);
  renderer.upload('propdisc', finishMesh(disc));
}

function selectAircraft(i) {
  acIdx = i;
  S.aircraft = AIRCRAFT[i];
  renderer.upload('player', buildAircraft(AIRCRAFT[i]));
  uploadPropDisc();
  refreshTitleCards();
  if (S.screen === 'flying') {
    S.message = 'NOW FLYING THE ' + AIRCRAFT[i].id;
    S.messageTimer = 2;
  }
}

function selectMission(i) {
  missionIdx = i;
  S.mission = MISSIONS[i];
  refreshTitleCards();
}

// Chase-camera geometry shared by the render loop and the snap: a three-
// quarter rear view, back and to the side, so the whole aircraft — wings,
// fuselage, floats — reads as one built machine, big in frame.
function chaseEyeTarget() {
  const fx = -Math.sin(S.heading) * Math.cos(S.pitch);
  const fy = Math.sin(S.pitch);
  const fz = -Math.cos(S.heading) * Math.cos(S.pitch);
  const rx = Math.cos(S.heading), rz = -Math.sin(S.heading);
  const eye = [S.px - fx * 24 + rx * 6, S.py - fy * 24 + 4, S.pz - fz * 24 + rz * 6];
  const target = [S.px + fx * 30, S.py + fy * 30, S.pz + fz * 30];
  return { eye, target };
}

function snapCamera() {
  const { eye, target } = chaseEyeTarget();
  cam.pos = eye.slice();
  cam.target = target.slice();
}

function startSortie() {
  sounds.ensure();
  sounds.startEngine();
  resetSortie(S, world);
  $('title').style.display = 'none';
  $('results').style.display = 'none';
  $('pause').style.display = 'none';
  $('hud').style.display = 'block';
  $('cockpit-frame').style.display = S.view === 'cockpit' ? 'block' : 'none';
  snapCamera();
}

function backToTitle() {
  S.screen = 'title';
  $('title').style.display = 'flex';
  $('results').style.display = 'none';
  $('pause').style.display = 'none';
  $('hud').style.display = 'none';
  $('cockpit-frame').style.display = 'none';
  refreshTitleCards();
}

function showResults() {
  $('title').style.display = 'none';
  $('results').style.display = 'flex';
  $('hud').style.display = 'block';
  $('result-title').textContent = S.resultWin ? 'MISSION COMPLETE' : 'SORTIE LOST';
  $('result-title').className = S.resultWin ? 'win' : 'lose';
  $('result-line').textContent = S.resultLine;
  $('result-stats').textContent =
    'SCORE ' + S.score.toLocaleString('en-US') +
    '  ·  RINGS ' + S.ringsPassed + '/8' +
    '  ·  PICKUPS ' + S.itemsCollected +
    '  ·  KILLS ' + S.kills +
    '  ·  TIME ' + fmtSortie(S.sortieClock);
  if (S.resultWin) sounds.win(); else sounds.lose();
}

function fmtSortie(t) {
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

// ---------------------------------------------------------------- title UI
function refreshTitleCards() {
  const mapRow = $('map-cards');
  mapRow.innerHTML = '';
  MAPS.forEach((m, i) => {
    const d = document.createElement('div');
    d.className = 'card map-card' + (i === mapIdx ? ' sel' : '');
    d.innerHTML = '<b>' + (i + 1) + ' · ' + m.name + '</b><span class="tag">' + m.tag + '</span>' +
      '<p>' + m.desc + '</p>' +
      '<span class="foot">ACE ' + m.ace + ' · SHIP ' + m.ship + '</span>' +
      '<span class="foot">' + m.features + '</span>';
    d.onclick = () => { loadMap(i); refreshTitleCards(); };
    mapRow.appendChild(d);
  });
  const acRow = $('ac-cards');
  acRow.innerHTML = '';
  const letterKeys = ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', 'A', 'S', 'D', 'F'];
  AIRCRAFT.forEach((a, i) => {
    const d = document.createElement('div');
    d.className = 'card ac-card' + (i === acIdx ? ' sel' : '') + (a.hero ? ' hero' : '');
    d.innerHTML = '<b>' + letterKeys[i] + ' · ' + a.id + (a.hero ? ' ★ HERO' : '') + '</b>' +
      '<span class="tag">' + a.role + '</span>' +
      '<span class="stats">SPD ' + a.spd + ' · AGI ' + a.agi + ' · HULL ' + a.hull + '</span>' +
      '<p>' + a.desc + '</p>';
    d.onclick = () => selectAircraft(i);
    acRow.appendChild(d);
  });
  const msRow = $('mission-cards');
  msRow.innerHTML = '';
  MISSIONS.forEach((m, i) => {
    const d = document.createElement('div');
    d.className = 'card ms-card' + (i === missionIdx ? ' sel' : '');
    d.innerHTML = '<b>' + (i + 5) + ' · ' + m.name + '</b><p>' + m.desc + '</p>';
    d.onclick = () => selectMission(i);
    msRow.appendChild(d);
  });
  $('title-sub').textContent = 'CARRIER FIGHTER SCHOOL — FOUR MAPS · FOURTEEN AIRCRAFT · THREE MISSIONS — TRUE 3D';
}

// ---------------------------------------------------------------- input
const LETTER_TO_AC = { KeyQ: 0, KeyW: 1, KeyE: 2, KeyR: 3, KeyT: 4, KeyY: 5, KeyU: 6, KeyI: 7, KeyO: 8, KeyP: 9, KeyA: 10, KeyS: 11, KeyD: 12, KeyF: 13 };
const DIGIT_TO_AC = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4, Digit6: 5, Digit7: 6, Digit8: 7, Digit9: 8, Digit0: 9, KeyA: 10, KeyB: 11, KeyC: 12, KeyD: 13 };

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  sounds.ensure();
  const c = e.code;
  if (c === 'KeyW') input.throttleUp = true;
  if (c === 'KeyS') input.throttleDown = true;
  if (c === 'ArrowLeft') input.left = true;
  if (c === 'ArrowRight') input.right = true;
  if (c === 'ArrowUp') input.up = true;
  if (c === 'ArrowDown') input.down = true;
  if (c === 'Space') { input.fire = true; e.preventDefault(); }
  if (c === 'ShiftLeft' || c === 'ShiftRight') input.wep = true;
  if (c === 'KeyF' && S.screen === 'flying') { input.missile = true; sounds.missile(); }
  if (c === 'KeyM') { sounds.muted = !sounds.muted; }

  if (S.screen === 'title') {
    if (c >= 'Digit1' && c <= 'Digit4') loadMap(parseInt(c.slice(5), 10) - 1);
    if (c >= 'Digit5' && c <= 'Digit7') selectMission(parseInt(c.slice(5), 10) - 5);
    if (LETTER_TO_AC[c] !== undefined) selectAircraft(LETTER_TO_AC[c]);
    if (c === 'Enter') startSortie();
  } else if (S.screen === 'flying') {
    if (DIGIT_TO_AC[c] !== undefined) selectAircraft(DIGIT_TO_AC[c]);
    if (c === 'KeyG') { S.gear = !S.gear; S.message = S.gear ? 'GEAR DOWN' : 'GEAR UP'; S.messageTimer = 1.5; }
    if (c === 'KeyV') {
      S.view = S.view === 'chase' ? 'cockpit' : S.view === 'cockpit' ? 'far' : 'chase';
      $('cockpit-frame').style.display = S.view === 'cockpit' ? 'block' : 'none';
    }
    if (c === 'KeyP') { S.screen = 'paused'; $('pause').style.display = 'flex'; }
    if (c === 'KeyR') { startSortie(); }
    if (c === 'KeyT') backToTitle();
  } else if (S.screen === 'paused') {
    if (c === 'KeyP' || c === 'Escape') { S.screen = 'flying'; $('pause').style.display = 'none'; }
    if (c === 'KeyR') { $('pause').style.display = 'none'; startSortie(); }
    if (c === 'KeyT') { $('pause').style.display = 'none'; backToTitle(); }
  } else if (S.screen === 'results') {
    if (c === 'Enter' || c === 'KeyR') { $('results').style.display = 'none'; startSortie(); }
    if (c === 'KeyT') { $('results').style.display = 'none'; backToTitle(); }
  }
});

window.addEventListener('keyup', (e) => {
  const c = e.code;
  if (c === 'KeyW') input.throttleUp = false;
  if (c === 'KeyS') input.throttleDown = false;
  if (c === 'ArrowLeft') input.left = false;
  if (c === 'ArrowRight') input.right = false;
  if (c === 'ArrowUp') input.up = false;
  if (c === 'ArrowDown') input.down = false;
  if (c === 'Space') input.fire = false;
  if (c === 'ShiftLeft' || c === 'ShiftRight') input.wep = false;
});

canvas.addEventListener('pointerdown', () => { if (S.screen === 'flying') input.fire = true; });
window.addEventListener('pointerup', () => { input.fire = false; });
$('fly-btn').addEventListener('click', startSortie);
$('again-btn').addEventListener('click', () => { $('results').style.display = 'none'; startSortie(); });
$('results-title-btn').addEventListener('click', () => { $('results').style.display = 'none'; backToTitle(); });

// ---------------------------------------------------------------- weather
function makeBolt(rng) {
  const m = newMesh();
  const x0 = (rng() * 2 - 1) * 1500, z0 = -800 - rng() * 1500;
  let x = x0, y = 900, z = z0;
  const col = [0.9, 0.95, 1.0];
  const pts = [[x, y, z]];
  while (y > 120) {
    x += (rng() * 2 - 1) * 90;
    y -= 90 + rng() * 90;
    z += (rng() * 2 - 1) * 40;
    pts.push([x, y, z]);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const px = -dz / len * 3, pz = dx / len * 3;
    const p1 = [a[0] + px, a[1], a[2] + pz], p2 = [a[0] - px, a[1], a[2] - pz];
    const p3 = [b[0] + px, b[1], b[2] + pz], p4 = [b[0] - px, b[1], b[2] - pz];
    const base = m.pos.length / 3;
    const n = [0, 0, 1];
    for (const p of [p1, p2, p3, p1, p3, p4]) {
      m.pos.push(p[0], p[1], p[2]); m.norm.push(n[0], n[1], n[2]); m.col.push(col[0], col[1], col[2]);
    }
    m.idx.push(base, base + 1, base + 2, base + 3, base + 4, base + 5);
  }
  return finishMesh(m);
}

function makeRain(camPos, t) {
  const m = newMesh();
  const rng = makeRng(Math.floor(t * 7) + 3);
  const col = [0.75, 0.82, 0.95];
  for (let i = 0; i < 160; i++) {
    const x = camPos[0] + (rng() * 2 - 1) * 260;
    const y = camPos[1] + (rng() * 2 - 1) * 160;
    const z = camPos[2] + (rng() * 2 - 1) * 260 - 120;
    const yy = y - ((t * 260 + i * 37) % 320);
    const base = m.pos.length / 3;
    const n = [0, 0, 1];
    for (const p of [[x, yy, z], [x + 0.6, yy, z], [x + 0.6, yy + 9, z], [x, yy, z], [x + 0.6, yy + 9, z], [x, yy + 9, z]]) {
      m.pos.push(p[0], p[1], p[2]); m.norm.push(n[0], n[1], n[2]); m.col.push(col[0], col[1], col[2]);
    }
    m.idx.push(base, base + 1, base + 2, base + 3, base + 4, base + 5);
  }
  return finishMesh(m);
}

function spawnBurst(x, y, z, color) {
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2, b = Math.random() * Math.PI - Math.PI / 2;
    particles.push({
      x, y, z,
      vx: Math.cos(a) * Math.cos(b) * 40, vy: Math.sin(b) * 40 + 12, vz: Math.sin(a) * Math.cos(b) * 40,
      life: 1.2, color,
    });
  }
}

// ---------------------------------------------------------------- render
function playerModelMatrix() {
  const rot = matYawPitchRoll(S.heading, S.pitch, S.roll);
  return matMultiply(matTranslate(S.px, S.py, S.pz), rot);
}

function drawScene(now, dt) {
  const env = envFor(S.map);
  const w = canvas.width, h = canvas.height;
  const aspect = w / h;
  const proj = matPerspective(62 * Math.PI / 180, aspect, 0.5, 22000);

  // Camera.
  const fx = -Math.sin(S.heading) * Math.cos(S.pitch);
  const fy = Math.sin(S.pitch);
  const fz = -Math.cos(S.heading) * Math.cos(S.pitch);
  let eye, target, up = [0, 1, 0];
  if (S.screen === 'title') {
    orbitAngle += dt * 0.03;
    const cx = world.carrier.x + Math.cos(orbitAngle) * 420;
    const cz = world.carrier.z + Math.sin(orbitAngle) * 420;
    eye = [cx, 150, cz];
    target = [world.carrier.x, 30, world.carrier.z];
  } else if (S.view === 'cockpit') {
    eye = [S.px + fx * 2 + 0, S.py + 1.4, S.pz + fz * 2];
    target = [S.px + fx * 120, S.py + fy * 120, S.pz + fz * 120];
    up = [Math.sin(S.roll) * 0.9, Math.cos(S.roll), 0];
  } else if (S.view === 'far') {
    eye = [S.px - fx * 38, S.py - fy * 38 + 12, S.pz - fz * 38];
    target = [S.px + fx * 40, S.py + fy * 40, S.pz + fz * 40];
  } else {
    const c = chaseEyeTarget();
    eye = c.eye; target = c.target;
    up = [Math.sin(S.roll) * 0.45, Math.cos(S.roll), 0];
  }
  // Smooth the chase camera so it never fights the pilot.
  const k = S.screen === 'title' ? 1 : Math.min(1, dt * 7);
  cam.pos[0] = lerp(cam.pos[0], eye[0], k);
  cam.pos[1] = lerp(cam.pos[1], eye[1], k);
  cam.pos[2] = lerp(cam.pos[2], eye[2], k);
  cam.target[0] = lerp(cam.target[0], target[0], Math.min(1, dt * 9));
  cam.target[1] = lerp(cam.target[1], target[1], Math.min(1, dt * 9));
  cam.target[2] = lerp(cam.target[2], target[2], Math.min(1, dt * 9));
  const view = matLookAt(cam.pos, cam.target, up);

  renderer.beginFrame(w, h, proj, view, env, now, flash);

  // Sky dome and sun, unlit and unfogged so the sky reads true.
  const skyModel = matTranslate(cam.pos[0], cam.pos[1] - 40, cam.pos[2]);
  renderer.draw('sky', skyModel, { emissive: 1, fogOff: true });
  const sd = S.map.sunDir;
  const sunPos = [cam.pos[0] + sd[0] * 8200, cam.pos[1] + sd[1] * 8200, cam.pos[2] + sd[2] * 8200];
  const fwd = [-sd[0], -sd[1], -sd[2]];
  const right = [fwd[2], 0, -fwd[0]];
  const rl = Math.hypot(right[0], right[2]) || 1;
  right[0] /= rl; right[2] /= rl;
  const up2 = [fwd[1] * right[2] - fwd[2] * right[1], fwd[2] * right[0] - fwd[0] * right[2], fwd[0] * right[1] - fwd[1] * right[0]];
  const bill = new Float32Array(16);
  bill[0] = right[0]; bill[1] = right[1]; bill[2] = right[2]; bill[3] = 0;
  bill[4] = up2[0]; bill[5] = up2[1]; bill[6] = up2[2]; bill[7] = 0;
  bill[8] = fwd[0]; bill[9] = fwd[1]; bill[10] = fwd[2]; bill[11] = 0;
  bill[12] = sunPos[0]; bill[13] = sunPos[1]; bill[14] = sunPos[2]; bill[15] = 1;
  renderer.draw('sun', bill, { emissive: 1, fogOff: true });
  if (S.map.aurora) renderer.draw('aurora', matIdentity(), { emissive: 0.85, alpha: 0.5 + 0.18 * Math.sin(now * 0.7), fogOff: true });

  // Ground and sea.
  renderer.draw('terrain', matIdentity(), {});
  renderer.draw('water', matIdentity(), { water: true, glint: env.glint });
  renderer.draw('trees', matIdentity(), {});
  renderer.draw('village', matIdentity(), {});
  if (world.lighthouse) {
    renderer.draw('lighthouse', matTranslate(world.lighthouse.x, world.lighthouse.y, world.lighthouse.z), {});
    // The sweeping beam: a long thin translucent wedge, rotating.
    const beamAngle = now * 0.5;
    const beam = matMultiply(
      matTranslate(world.lighthouse.x, world.lighthouse.y + 34, world.lighthouse.z),
      matMultiply(matRotY(beamAngle), matTranslate(0, 0, -120)),
    );
    renderer.draw('beam', beam, { emissive: 0.9, alpha: 0.16, fogOff: true });
  }
  if (S.map.id === 'arctic') renderer.draw('icebergs', matIdentity(), {});
  // Clouds drift slowly across the sky.
  world.cloudDrift += dt * 3;
  renderer.draw('clouds', matTranslate(world.cloudDrift % 1200 - 600, 0, 0), { alpha: S.map.storm ? 0.95 : 0.82, emissive: 0.22 });
  // Carrier and the enemy ship. The island's lit windows are emissive so
  // they glow on the night maps; the radar bar spins above the mast.
  renderer.draw('carrier', matMultiply(matTranslate(world.carrier.x, world.carrier.y, world.carrier.z), matRotY(world.carrier.heading)), {});
  renderer.draw('carrierLights', matMultiply(matTranslate(world.carrier.x, world.carrier.y, world.carrier.z), matRotY(world.carrier.heading)), { emissive: 0.85 });
  if (world.radarPos) {
    renderer.draw('carrierRadar', matMultiply(matTranslate(world.radarPos.x, world.radarPos.y, world.radarPos.z), matRotY(now * 0.9)), {});
  }
  for (const sh of world.ships) {
    if (sh.sunk) continue;
    renderer.draw('destroyer', matMultiply(matTranslate(sh.x, sh.y, sh.z), matRotY(sh.heading)), {});
  }
  // Rings, still glowing ahead.
  for (const r of world.rings) {
    if (r.passed) continue;
    const pulse = 1 + 0.12 * Math.sin(now * 3 + r.index);
    renderer.draw('ring', matMultiply(matTranslate(r.x, r.y, r.z), matScale(pulse, pulse, pulse)), { emissive: 0.85 });
  }
  // Pickups bob gently.
  world.items.forEach((it, i) => {
    if (it.taken) return;
    const bob = Math.sin(now * 1.6 + i) * 3;
    renderer.draw('item-' + it.kind + '-' + i, matTranslate(it.x, it.y + bob, it.z), { emissive: 0.5 });
  });
  // The ace, banking through his weave.
  if (S.ace && !S.aceDown) {
    const am = matMultiply(matTranslate(S.ace.x, S.ace.y, S.ace.z), matYawPitchRoll(S.ace.heading, S.ace.pitch, S.ace.roll));
    renderer.draw('ace', am, {});
  }
  // Bandits.
  world.bandits.forEach((b, i) => {
    if (!b.alive || S.mission.id !== 'escape') return;
    const hd = Math.atan2(-(S.px - b.x), -(S.pz - b.z));
    renderer.draw('bandit-' + i, matMultiply(matTranslate(b.x, b.y, b.z), matRotY(hd)), {});
  });
  // The player aircraft, big in frame.
  if (S.screen !== 'title' && S.view !== 'cockpit') {
    const pm = playerModelMatrix();
    renderer.draw('player', pm, {});
    // Afterburner glow when the throttle is high.
    if (S.thr > 0.7 && S.screen === 'flying') {
      const fm = matMultiply(matMultiply(pm, matTranslate(0, 0, S.aircraft.len * 0.55)), matScale(1, 1, 1 + 0.28 * Math.sin(now * 31)));
      renderer.draw('flame', fm, { emissive: 1, alpha: 0.9, fogOff: true });
    }
    // Prop disc for prop aircraft.
    if (S.aircraft.prop && S.screen === 'flying') {
      const dm = matMultiply(pm, matTranslate(0, 0, -S.aircraft.len * 0.58));
      renderer.draw('propdisc', dm, { alpha: 0.22, fogOff: true });
    }
  }
  // Tracers.
  const live = world.tracers.filter((t) => t.life > 0);
  if (live.length) {
    const tm = newMesh();
    for (const t of live) {
      const one = tracerMesh(t.from, t.to);
      const base = tm.pos.length / 3;
      tm.pos.push(...one.pos); tm.norm.push(...one.norm); tm.col.push(...one.col);
      for (const ix of one.idx) tm.idx.push(base + ix);
    }
    renderer.uploadDynamic('tracers', finishMesh(tm));
    renderer.draw('tracers', matIdentity(), { emissive: 1, alpha: 0.9, fogOff: true });
  }
  // Explosion puffs.
  for (const p of particles) {
    const pm = newMesh();
    ellipsoid(pm, [0, 0, 0], [4, 4, 4], p.color, 6, 4);
    renderer.uploadDynamic('puff', finishMesh(pm));
    renderer.draw('puff', matTranslate(p.x, p.y, p.z), { emissive: 0.8, alpha: clamp(p.life, 0, 1) * 0.8, fogOff: true });
  }
  // Lightning bolt.
  if (boltLife > 0 && boltMesh) {
    renderer.draw('bolt', matIdentity(), { emissive: 1, alpha: clamp(boltLife * 4, 0, 1), fogOff: true });
  }
  // Rain streaks around the camera on the storm map.
  if (S.map.storm && S.screen !== 'title') {
    renderer.uploadDynamic('rain', makeRain(cam.pos, now));
    renderer.draw('rain', matIdentity(), { emissive: 0.4, alpha: 0.35, fogOff: true });
  }
}

// ---------------------------------------------------------------- loop
let lastNow = performance.now() / 1000;
let lastAceHull = 100;
let lastRings = 0;
let lastItems = 0;
let shownResults = false;

function frame() {
  const now = performance.now() / 1000;
  const dt = clamp(now - lastNow, 0.001, 0.05);
  lastNow = now;

  if (S.screen === 'flying') {
    updateFlight(S, world, input, dt);
    if (input.fire) sounds.gun();
    sounds.setEngine(S.thr, S.spd, S.wep);
    if (S.ringsPassed > lastRings) { sounds.ring(); lastRings = S.ringsPassed; }
    if (S.itemsCollected > lastItems) { sounds.pickup(); lastItems = S.itemsCollected; }
    if (S.ace && S.ace.hull < lastAceHull - 1) lastAceHull = S.ace.hull;
    if (S.aceDown && particles.length === 0) spawnBurst(S.ace.x, S.ace.y, S.ace.z, [1.0, 0.55, 0.15]);
    if (S.screen === 'results' && !shownResults) { shownResults = true; showResults(); }
  } else {
    shownResults = false;
    lastRings = S.ringsPassed;
    lastItems = S.itemsCollected;
  }

  // Lightning: a strike every few seconds on the storm map.
  if (S.map.storm) {
    boltTimer -= dt;
    if (boltTimer <= 0) {
      boltTimer = 5 + Math.random() * 9;
      boltMesh = makeBolt(makeRng(Math.floor(now * 1000)));
      renderer.uploadDynamic('bolt', boltMesh);
      boltLife = 0.22;
      flash = 1.6;
      sounds.thunder();
    }
  }
  if (boltLife > 0) boltLife -= dt;
  flash = Math.max(0, flash - dt * 2.2);

  // Tracers and particles age out.
  for (const t of world.tracers) t.life -= dt;
  world.tracers = world.tracers.filter((t) => t.life > 0);
  for (const p of particles) {
    p.life -= dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.vy -= 6 * dt;
  }
  particles = particles.filter((p) => p.life > 0);

  drawScene(now, dt);
  if (S.screen === 'flying' || S.screen === 'paused' || S.screen === 'results') updateHud(S, world);
  requestAnimationFrame(frame);
}

function resize() {
  const w = Math.min(window.innerWidth, 2560);
  const h = Math.min(window.innerHeight, 1600);
  canvas.width = w;
  canvas.height = h;
}
window.addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------- boot
// Fixed-effect meshes, uploaded once: the lighthouse beam and the
// afterburner flame (its pulse comes from the model matrix, not a rebuild).
{
  const beamMesh = newMesh();
  ellipsoid(beamMesh, [0, 0, 0], [3, 3, 120], [1.0, 0.95, 0.6], 6, 4);
  renderer.upload('beam', finishMesh(beamMesh));
  const flameMesh = newMesh();
  ellipsoid(flameMesh, [0, 0, 0], [0.9, 0.9, 3.2], [1.0, 0.55, 0.15], 8, 5);
  renderer.upload('flame', finishMesh(flameMesh));
}
loadMap(mapIdx);
refreshTitleCards();
$('title').style.display = 'flex';
$('hud').style.display = 'none';

// Screenshot scenes for the entry's own renders. A takeoff scene may name
// its map (?scene=takeoff&map=arctic); every other scene stays on the valley.
const sceneMapIdx = MAPS.findIndex((m) => m.id === (params.get('map') || ''));
if (sceneParam === 'cover' || sceneParam === 'takeoff' || sceneParam === 'results' || sceneParam === 'cockpit') {
  if (sceneParam === 'results') {
    loadMap(2);
    S.aircraft = AIRCRAFT[0];
    resetSortie(S, world);
    S.score = 18480;
    S.ringsPassed = 8;
    S.itemsCollected = 6;
    S.kills = 1;
    S.aceDown = true;
    S.sortieClock = 214;
    snapCamera();
    endSortie(S, true, 'ACE DOWN — NIGHTHAWK IS DOWN. SORTIE COMPLETE.');
    showResults();
  } else {
    loadMap(sceneParam === 'takeoff' && sceneMapIdx >= 0 ? sceneMapIdx : 2);
    resetSortie(S, world);
    S.thr = 0.92;
    S.spd = sceneParam === 'takeoff' ? 130 : 210;
    if (sceneParam === 'takeoff') {
      S.px = world.carrier.x; S.py = 16; S.pz = world.carrier.z + 55;
      S.gear = true;
      if (S.map.id === 'arctic') {
        // SNOWBLIND ahead-left in frame, so the arctic takeoff shot shows
        // the ace under the aurora instead of an empty sky.
        S.ace.x = world.carrier.x - 130; S.ace.y = 120; S.ace.z = world.carrier.z - 420;
        S.ace.heading = 0.15; S.ace.speed = 90;
      }
    } else {
      // Cover: on the ace's tail, a ring just past him to frame the chase.
      S.ace.x = 30; S.ace.y = 245; S.ace.z = -280;
      S.px = 40; S.py = 232; S.pz = -180;
      S.heading = 0.08; S.pitch = 0.05;
      S.pursuit = 82; S.pursuitDist = 102;
      S.score = 12480; S.chain = 3;
      S.sortieClock = 96;
      world.rings[0].passed = true;
      S.ringsPassed = 1;
      world.rings[1].x = S.ace.x + 55; world.rings[1].y = S.ace.y + 25; world.rings[1].z = S.ace.z - 170;
    }
    snapCamera();
    if (sceneParam === 'cockpit') {
      S.view = 'cockpit';
      $('cockpit-frame').style.display = 'block';
    }
    $('title').style.display = 'none';
    $('hud').style.display = 'block';
  }
}

// Playtest handle: the driver reads and steers the game through this.
// S and world are getters so they always point at the live objects, even
// after a map load replaces them.
window.DZ = {
  get S() { return S; },
  get world() { return world; },
  renderer,
  groundAt: (x, z) => groundHeight(S.map, x, z),
  get map() { return S.map; },
  startSortie, backToTitle, selectAircraft, loadMap, selectMission,
  version: 'v7-true3d',
};
requestAnimationFrame(frame);
