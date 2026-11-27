// hud.js — the instrument layer: round gauges, speed and altitude tapes,
// the compass tape, the top-down map, the pursuit bar, status lights and
// the real clock. Everything here is DOM and 2D canvas over the 3D view.
import { clamp } from './noise.js';

function $(id) { return document.getElementById(id); }

export function fmtClock(date) {
  const p = (n) => String(n).padStart(2, '0');
  return p(date.getHours()) + ':' + p(date.getMinutes()) + ':' + p(date.getSeconds());
}

function drawGauge(cv, label, value, max, unit, color, opts = {}) {
  const ctx = cv.getContext('2d');
  const w = cv.width, h = cv.height, cx = w / 2, cy = h / 2, r = w / 2 - 4;
  ctx.clearRect(0, 0, w, h);
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8, 12, 20, 0.92)'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.stroke();
  // Tick ring.
  for (let i = 0; i <= 10; i++) {
    const a = -Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    const major = i % 5 === 0;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - (major ? 10 : 6)), cy + Math.sin(a) * (r - (major ? 10 : 6)));
    ctx.lineTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
    ctx.lineWidth = major ? 2.5 : 1.2;
    ctx.strokeStyle = major ? '#ffd27a' : 'rgba(255,255,255,0.55)';
    ctx.stroke();
  }
  // Needle.
  const frac = clamp(value / max, 0, 1);
  const na = -Math.PI * 0.75 + frac * Math.PI * 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(na) * 6, cy - Math.sin(na) * 6);
  ctx.lineTo(cx + Math.cos(na) * (r - 14), cy + Math.sin(na) * (r - 14));
  ctx.lineWidth = 3; ctx.strokeStyle = color; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
  // Attitude ball for the attitude gauge.
  if (opts.attitude) {
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r - 16, 0, Math.PI * 2); ctx.clip();
    const roll = opts.roll || 0, pitch = opts.pitch || 0;
    ctx.translate(cx, cy);
    ctx.rotate(-roll);
    const py = pitch * 60;
    ctx.fillStyle = '#3f7fd0'; ctx.fillRect(-r, -r + py, r * 2, r - py);
    ctx.fillStyle = '#8a6a3f'; ctx.fillRect(-r, py, r * 2, r - py + r);
    ctx.fillStyle = '#fff'; ctx.fillRect(-r, py - 1, r * 2, 2);
    ctx.restore();
    ctx.beginPath(); ctx.arc(cx, cy, r - 16, 0, Math.PI * 2);
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.stroke();
  }
  // Readout.
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(opts.text !== undefined ? opts.text : String(Math.round(value)), cx, cy + r * 0.42);
  ctx.fillStyle = '#ffd27a';
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.fillText(label, cx, cy - r * 0.62);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '9px system-ui, sans-serif';
  ctx.fillText(unit, cx, cy + r * 0.68);
}

function drawTape(cv, value, max, step, unit, color) {
  const ctx = cv.getContext('2d');
  const w = cv.width, h = cv.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(8, 12, 20, 0.88)';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
  const pxPer = h / (max * 0.5);
  const top = value - max * 0.25, bottom = value + max * 0.25;
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const first = Math.ceil(top / step) * step;
  for (let v = first; v <= bottom; v += step) {
    const y = h / 2 - (v - value) * pxPer;
    const major = v % (step * 5) === 0;
    ctx.beginPath();
    ctx.moveTo(w - (major ? 18 : 10), y);
    ctx.lineTo(w, y);
    ctx.strokeStyle = major ? '#ffd27a' : 'rgba(255,255,255,0.6)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.stroke();
    if (major) {
      ctx.fillStyle = '#fff';
      ctx.fillText(String(v), 6, y);
    }
  }
  // Centre readout.
  ctx.fillStyle = '#0a0e18';
  ctx.fillRect(0, h / 2 - 15, w, 30);
  ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 2;
  ctx.strokeRect(1, h / 2 - 15, w - 2, 30);
  ctx.fillStyle = '#ffd27a';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(value)), w / 2, h / 2 + 1);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '9px system-ui, sans-serif';
  ctx.fillText(unit, w / 2, h - 8);
}

function drawCompass(cv, headingDeg) {
  const ctx = cv.getContext('2d');
  const w = cv.width, h = cv.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(8, 12, 20, 0.88)';
  ctx.fillRect(0, 0, w, h);
  const pxPerDeg = w / 120;
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let d = Math.floor((headingDeg - 60) / 15) * 15; d <= headingDeg + 60; d += 15) {
    const dd = ((d % 360) + 360) % 360;
    const x = w / 2 + (dd - headingDeg) * pxPerDeg;
    // Wrap: a tick just past 360 shows on the left side too.
    for (const xx of [x, x - 360 * pxPerDeg, x + 360 * pxPerDeg]) {
      if (xx < -20 || xx > w + 20) continue;
      const major = dd % 45 === 0;
      ctx.beginPath();
      ctx.moveTo(xx, major ? 14 : 20);
      ctx.lineTo(xx, 30);
      ctx.strokeStyle = major ? '#ffd27a' : 'rgba(255,255,255,0.6)';
      ctx.lineWidth = major ? 2 : 1;
      ctx.stroke();
      if (major) {
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.fillText(names[dd] || String(dd).padStart(3, '0'), xx, 44);
      }
    }
  }
  // Centre caret and heading readout.
  ctx.fillStyle = '#ff5a4e';
  ctx.beginPath();
  ctx.moveTo(w / 2 - 7, 2); ctx.lineTo(w / 2 + 7, 2); ctx.lineTo(w / 2, 11); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#0a0e18';
  ctx.fillRect(w / 2 - 46, h - 26, 92, 20);
  ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 1.5;
  ctx.strokeRect(w / 2 - 46, h - 26, 92, 20);
  ctx.fillStyle = '#ffd27a';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('HDG ' + String(Math.round(headingDeg)).padStart(3, '0') + '°', w / 2, h - 15);
}

export function drawMinimap(cv, S, world) {
  const ctx = cv.getContext('2d');
  const w = cv.width, h = cv.height;
  ctx.clearRect(0, 0, w, h);
  const map = S.map;
  ctx.fillStyle = map.id === 'valley' ? '#2c4d22' : map.id === 'arctic' ? '#aebfd0' : '#0d2f4a';
  ctx.fillRect(0, 0, w, h);
  const toX = (x) => ((x + 3300) / 6600) * w;
  const toY = (z) => ((z + 3300) / 6600) * h;
  // Water: sea, river or fjord.
  ctx.strokeStyle = map.id === 'valley' ? '#4a90c0' : '#16324a';
  ctx.lineWidth = map.id === 'valley' ? 7 : 16;
  ctx.beginPath();
  if (map.id === 'valley') {
    for (let z = -3300; z <= 3300; z += 220) {
      const x = Math.sin(z * 0.00045) * 320;
      if (z === -3300) ctx.moveTo(toX(x), toY(z)); else ctx.lineTo(toX(x), toY(z));
    }
  } else if (map.id === 'arctic') {
    for (let z = -3300; z <= 3300; z += 220) {
      const x = Math.sin(z * 0.00035 + 2) * 420;
      if (z === -3300) ctx.moveTo(toX(x), toY(z)); else ctx.lineTo(toX(x), toY(z));
    }
  } else {
    ctx.fillStyle = '#123a5c';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.stroke();
  // Rings.
  for (const r of world.rings) {
    ctx.beginPath();
    ctx.arc(toX(r.x), toY(r.z), r.passed ? 3 : 5, 0, Math.PI * 2);
    ctx.fillStyle = r.passed ? '#5a8a4a' : '#ffb020';
    ctx.fill();
  }
  // Items.
  for (const it of world.items) {
    if (it.taken) continue;
    ctx.fillStyle = '#fff';
    ctx.fillRect(toX(it.x) - 2, toY(it.z) - 2, 4, 4);
  }
  // Enemy ship.
  for (const sh of world.ships) {
    if (sh.sunk) continue;
    ctx.fillStyle = '#ff4a3d';
    ctx.beginPath();
    ctx.arc(toX(sh.x), toY(sh.z), 5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Carrier.
  ctx.fillStyle = '#ffd27a';
  ctx.fillRect(toX(world.carrier.x) - 4, toY(world.carrier.z) - 7, 8, 14);
  // Ace.
  if (S.ace && !S.aceDown) {
    ctx.fillStyle = '#c05aff';
    ctx.beginPath();
    ctx.arc(toX(S.ace.x), toY(S.ace.z), 6, 0, Math.PI * 2);
    ctx.fill();
  }
  // Player.
  ctx.save();
  ctx.translate(toX(S.px), toY(S.pz));
  ctx.rotate(Math.atan2(-Math.sin(S.heading), -Math.cos(S.heading)) + Math.PI / 2);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6); ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function updateHud(S, world) {
  const map = S.map;
  const headingDeg = ((S.heading * 180 / Math.PI) % 360 + 360) % 360;
  const altM = Math.max(0, Math.round((S.py - map.water.level) * 3.28)); // feet
  const spdKt = Math.round(S.spd);
  $('hud-sortie').textContent = 'SORTIE: ' + S.mission.name;
  $('hud-sub').textContent = S.mission.id === 'chase' ? 'ACE FLEEING — KEEP THE LOCK' : S.mission.id === 'escape' ? 'BANDITS ON YOUR TAIL — BREAK FREE' : 'MUTUAL CHASE — FIRST ONE DOWN LOSES';
  $('hud-goals').textContent = 'GOALS ' + S.ringsPassed + '/8   SCORE ' + S.score.toLocaleString('en-US');
  // Sortie elapsed time (MM:SS); the real wall clock lives in hud-clock.
  const em = Math.floor(S.sortieClock / 60), es = Math.floor(S.sortieClock % 60);
  $('hud-time').textContent = 'TIME ' + String(em).padStart(2, '0') + ':' + String(es).padStart(2, '0') + '   CHAIN ×' + S.chain;
  // The real local clock, always live, never a placeholder.
  $('hud-clock').textContent = fmtClock(new Date());
  $('hud-ac').textContent = S.aircraft.id + ' · ' + map.name + ' · CARRIER 100%';
  $('hud-map-label').textContent = 'MAP — ' + map.name;
  $('hud-pursuit-dist').textContent = S.ace && !S.aceDown ? Math.round(S.pursuitDist) + ' m' : '—';
  $('hud-pursuit-fill').style.width = S.pursuit + '%';
  $('hud-pursuit-label').textContent = S.pursuit > 66 ? 'PURSUIT — ON HIS TAIL' : S.pursuit > 25 ? 'PURSUIT — CLOSING IN' : 'PURSUIT — STAY ON HIS TAIL';
  const ace = S.ace;
  $('hud-ace-name').textContent = map.ace;
  $('hud-ace-fill').style.width = ace ? Math.max(0, ace.hull / ace.maxHull * 100) + '%' : '0%';
  $('hud-ace-sub').textContent = ace ? (S.aceDown ? 'ACE DOWN' : 'PHASE ' + (Math.min(S.ringsPassed, 7) + 1) + ' / 8 · WEAVE THROUGH THE RINGS') : '';
  $('hud-status').textContent = 'TAIL CHASE — RUN DOWN THE ACE — ' + map.name;
  $('hud-msg').textContent = S.messageTimer > 0 ? S.message : '';
  $('hud-lock').style.display = S.lock ? 'block' : 'none';
  // Status lights.
  $('light-gear').className = 'light ' + (S.gear ? 'on' : '');
  $('light-lock').className = 'light ' + (S.lock ? 'on red' : '');
  $('light-shield').className = 'light ' + (S.inventory.shield > 0 ? 'on blue' : '');
  $('light-lowfuel').className = 'light ' + (S.fuel < 25 ? 'on red blink' : '');
  $('light-damage').className = 'light ' + (S.hull < 50 ? 'on red' : '');
  $('hud-msl').textContent = '× ' + Math.max(0, S.inventory.missile);
  $('hud-g').textContent = S.gForce.toFixed(1);
  $('hud-items').textContent = 'F×' + S.inventory.fuel + '  R×' + S.inventory.repair + '  M×' + S.inventory.missile + '  S×' + Math.round(S.inventory.shield / 25) + '  B×' + Math.floor(S.inventory.boost);
  drawGauge($('g-speed'), 'AIRSPEED', spdKt, 350, 'KT', '#5ad08a', { text: String(spdKt) });
  drawGauge($('g-att'), 'ATTITUDE', 0, 1, 'BANK', '#ffd27a', { attitude: true, roll: S.roll, pitch: S.pitch, text: Math.round(S.pitch * 57.3) + '°' });
  drawGauge($('g-thr'), 'THROTTLE', Math.round(S.thr * 100), 100, S.wep ? 'WEP' : '%', '#ffb020', { text: Math.round(S.thr * 100) + '%' });
  drawGauge($('g-fuel'), 'FUEL', S.fuel, 100, '%', S.fuel < 25 ? '#ff5a4e' : '#5ad08a', { text: Math.round(S.fuel) + '%' });
  drawGauge($('g-hull'), 'HULL', S.hull, 100, '%', S.hull < 50 ? '#ff5a4e' : '#5ad08a', { text: Math.round(S.hull) + '%' });
  drawTape($('tape-speed'), spdKt, 350, 10, 'KT', '#5ad08a');
  drawTape($('tape-alt'), altM, 3000, 100, 'FT', '#ffd27a');
  drawCompass($('tape-compass'), headingDeg);
  drawMinimap($('map-canvas'), S, world);
}
