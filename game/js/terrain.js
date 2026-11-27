// terrain.js — the real 3D ground: a displaced heightfield mesh with smooth
// normals and procedural natural colouring (grass, rock, snow, sand), plus
// the animated water plane, the sky dome and the sun/moon disc.
import { fbm, ridged, clamp, lerp, mix3 } from './noise.js';
import { newMesh, finishMesh } from './meshes.js';

export const WORLD_SIZE = 7000;
export const WORLD_HALF = WORLD_SIZE / 2;

// Height of the ground at (x, z) for a map. Ocean/storm maps are open sea
// with island bumps; valley and arctic maps are real mountain country.
export function groundHeight(map, x, z) {
  const t = map.terrain;
  if (t.amp === 0) {
    // Islands rise out of the sea.
    const n = fbm(x * 0.00045 + 31, z * 0.00045 + 17, 7, 4);
    const r = ridged(x * 0.0011 + 5, z * 0.0011 + 9, 11, 3);
    let h = (n * 0.5 + 0.5) * 90 + r * 130 - 55;
    // Keep a flat lagoon around the carrier start so takeoffs are clean.
    const d = Math.hypot(x - 0, z - 200);
    if (d < 420) h = Math.min(h, -12);
    return h;
  }
  const valley = fbm(x * 0.00016, z * 0.00016, 3, 4);
  const ridge = ridged(x * 0.00055 + 40, z * 0.00055 + 13, 5, 4);
  const detail = fbm(x * 0.0021, z * 0.0021, 9, 3);
  // A valley floor runs along z: low near x=0, mountains rising to the sides.
  const side = clamp(Math.abs(x) / 2400, 0, 1);
  let h = t.base + valley * 120 + ridge * t.amp * (0.25 + 0.75 * side) + detail * 22;
  // Carve the river channel down the middle of the valley map. The
  // smoothstep gives a flat water bottom wide enough for the carrier.
  if (map.id === 'valley') {
    const riverX = Math.sin(z * 0.00045) * 320;
    const d = Math.abs(x - riverX);
    const t = clamp(1 - d / 520, 0, 1);
    const f = t * t * (3 - 2 * t);
    h = lerp(h, 4, f * 0.97);
  }
  // Carve the fjord: a deep water channel down the middle of the arctic map.
  if (map.id === 'arctic') {
    const fjordX = Math.sin(z * 0.00035 + 2) * 420;
    const d = Math.abs(x - fjordX);
    const t = clamp(1 - d / 600, 0, 1);
    const f = t * t * (3 - 2 * t);
    h = lerp(h, -18, f * 0.98);
  }
  return h;
}

function terrainColor(map, x, z, h, slope) {
  const n = fbm(x * 0.004 + 77, z * 0.004 + 55, 21, 3) * 0.5 + 0.5;
  const n2 = fbm(x * 0.013 + 3, z * 0.013 + 8, 33, 2) * 0.5 + 0.5;
  let c;
  if (map.id === 'arctic') {
    // Snowfields with blue shadowed hollows and exposed dark rock on steeps.
    const snow = [0.88, 0.92, 0.97];
    const rock = [0.28, 0.30, 0.34];
    const shadow = [0.62, 0.72, 0.85];
    c = mix3(snow, shadow, n * 0.45);
    if (slope > 0.55) c = mix3(c, rock, clamp((slope - 0.55) * 2.2, 0, 1));
    if (h < 4) c = mix3(c, [0.70, 0.80, 0.88], 0.35); // frozen shore
  } else if (map.terrain.amp === 0) {
    // Island grass, sand beaches at the waterline, dark rock above.
    const grass = [0.22, 0.42, 0.16];
    const grass2 = [0.32, 0.50, 0.20];
    const sand = [0.78, 0.72, 0.52];
    const rock = [0.32, 0.30, 0.28];
    c = mix3(grass, grass2, n);
    if (h < 6) c = mix3(sand, c, clamp(h / 6, 0, 1));
    if (slope > 0.5 || h > 110) c = mix3(c, rock, clamp((slope - 0.5) * 2 + (h - 110) / 120, 0, 1));
    if (h < -2) c = [0.10, 0.24, 0.30]; // seabed
  } else {
    // Valley: meadow greens on the floor, forest floor brown-green, rock and
    // snow on the high slopes.
    const meadow = [0.32, 0.52, 0.20];
    const meadow2 = [0.42, 0.58, 0.24];
    const forest = [0.18, 0.34, 0.14];
    const rock = [0.42, 0.38, 0.34];
    const snow = [0.90, 0.92, 0.96];
    c = mix3(meadow, meadow2, n);
    c = mix3(c, forest, clamp(n2 * 0.8 + 0.1, 0, 0.7));
    const high = clamp((h - 180) / 220, 0, 1);
    c = mix3(c, rock, clamp(high * 1.4 + (slope - 0.45) * 1.6, 0, 1));
    if (h > map.terrain.snow) c = mix3(c, snow, clamp((h - map.terrain.snow) / 90, 0, 1));
    if (h < 8) c = mix3(c, [0.55, 0.60, 0.42], 0.4); // riverbank mud
  }
  // Soft variation so no two patches of ground share one flat colour.
  const v = 0.92 + n2 * 0.16;
  return [c[0] * v, c[1] * v, c[2] * v];
}

export function buildTerrain(map) {
  const N = 110;
  const step = WORLD_SIZE / N;
  const m = newMesh();
  const heights = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      const x = -WORLD_HALF + i * step;
      const z = -WORLD_HALF + j * step;
      heights[j * (N + 1) + i] = groundHeight(map, x, z);
    }
  }
  const base = 0;
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      const x = -WORLD_HALF + i * step;
      const z = -WORLD_HALF + j * step;
      const h = heights[j * (N + 1) + i];
      const hx = heights[j * (N + 1) + Math.min(i + 1, N)] - heights[j * (N + 1) + Math.max(i - 1, 0)];
      const hz = heights[Math.min(j + 1, N) * (N + 1) + i] - heights[Math.max(j - 1, 0) * (N + 1) + i];
      const nx = -hx / (2 * step), nz = -hz / (2 * step);
      const nl = Math.hypot(nx, 1, nz);
      const slope = clamp(1 - 1 / nl, 0, 1) * 2.2;
      m.pos.push(x, h, z);
      m.norm.push(nx / nl, 1 / nl, nz / nl);
      const col = terrainColor(map, x, z, h, slope);
      m.col.push(col[0], col[1], col[2]);
    }
  }
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const a = base + j * (N + 1) + i, b = a + N + 1;
      m.idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return finishMesh(m);
}

// Water: a grid whose vertices the shader lifts into travelling waves.
export function buildWater(map) {
  const N = 48;
  const step = WORLD_SIZE / N;
  const m = newMesh();
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      const x = -WORLD_HALF + i * step;
      const z = -WORLD_HALF + j * step;
      m.pos.push(x, map.water.level, z);
      m.norm.push(0, 1, 0);
      m.col.push(map.water.deep[0], map.water.deep[1], map.water.deep[2]);
    }
  }
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i, b = a + N + 1;
      m.idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return finishMesh(m);
}

// Sky dome: a big inverted sphere whose vertex colours grade from the
// horizon haze to the zenith, so the upper sky is never empty.
export function buildSky(map) {
  const m = newMesh();
  const R = 9500;
  const seg = 24, rings = 10;
  const zen = map.sky.zenith, hor = map.sky.horizon;
  for (let i = 0; i <= rings; i++) {
    const th = (i / rings) * Math.PI * 0.52; // horizon to just past overhead
    for (let j = 0; j <= seg; j++) {
      const ph = (j / seg) * Math.PI * 2;
      const nx = Math.sin(th) * Math.cos(ph), ny = Math.cos(th), nz = Math.sin(th) * Math.sin(ph);
      const t = clamp(1 - ny, 0, 1);
      const c = mix3(zen, hor, Math.pow(t, 0.65));
      m.pos.push(nx * R, ny * R, nz * R);
      m.norm.push(-nx, -ny, -nz);
      m.col.push(c[0], c[1], c[2]);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * (seg + 1) + j, b = a + seg + 1;
      m.idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  return finishMesh(m);
}

// The sun (or moon) disc: a flat glowing circle hung in the sky.
export function buildSunDisc(map) {
  const m = newMesh();
  const c = map.sky.sun;
  const R = 420;
  m.pos.push(0, 0, 0); m.norm.push(0, 0, 1); m.col.push(c[0], c[1], c[2]);
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    m.pos.push(Math.cos(a) * R, Math.sin(a) * R, 0);
    m.norm.push(0, 0, 1);
    m.col.push(c[0], c[1], c[2]);
  }
  for (let i = 1; i <= 24; i++) m.idx.push(0, i, i + 1);
  return finishMesh(m);
}

// Aurora curtain: a long wavy ribbon standing in the northern sky.
export function buildAurora() {
  const m = newMesh();
  const segs = 48;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const x = (t - 0.5) * 9000;
    const wave = Math.sin(t * 9.2) * 260 + Math.sin(t * 23.7) * 90;
    const top = 2600 + wave;
    const bot = 1300 + Math.sin(t * 5.1) * 120;
    const green = [0.25, 0.95, 0.45], purple = [0.55, 0.35, 0.95];
    const c = mix3(green, purple, clamp(Math.sin(t * 4.4) * 0.5 + 0.5, 0, 1));
    m.pos.push(x, bot, -6500); m.norm.push(0, 0, 1); m.col.push(c[0] * 0.4, c[1] * 0.4, c[2] * 0.4);
    m.pos.push(x, top, -6500); m.norm.push(0, 0, 1); m.col.push(c[0], c[1], c[2]);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    m.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  return finishMesh(m);
}
