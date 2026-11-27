// meshes.js — builds real 3D geometry: every aircraft, ship, tree, house,
// cloud and ring is a volumetric mesh with depth, not a flat slab.
// A Mesh is { pos, norm, col, idx } ready for one WebGL draw call.
import { makeRng } from './noise.js';

export function newMesh() {
  return { pos: [], norm: [], col: [], idx: [] };
}

export function finishMesh(m) {
  return {
    pos: new Float32Array(m.pos),
    norm: new Float32Array(m.norm),
    col: new Float32Array(m.col),
    idx: new Uint32Array(m.idx),
  };
}

// Push one triangle; the normal is the face normal (flat shading).
export function tri(m, a, b, c, color) {
  const base = m.pos.length / 3;
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const len = Math.hypot(n[0], n[1], n[2]) || 1;
  n = [n[0] / len, n[1] / len, n[2] / len];
  for (const p of [a, b, c]) {
    m.pos.push(p[0], p[1], p[2]);
    m.norm.push(n[0], n[1], n[2]);
    m.col.push(color[0], color[1], color[2]);
  }
  m.idx.push(base, base + 1, base + 2);
}

export function quad(m, a, b, c, d, color) {
  tri(m, a, b, c, color);
  tri(m, a, c, d, color);
}

// A box centred at c with size s; colour may be a single rgb or {top,side,bottom}.
export function box(m, c, s, color) {
  const x = s[0] / 2, y = s[1] / 2, z = s[2] / 2;
  const top = color.top || color, side = color.side || color, bot = color.bottom || color;
  const v = [
    [c[0] - x, c[1] - y, c[2] - z], [c[0] + x, c[1] - y, c[2] - z],
    [c[0] + x, c[1] + y, c[2] - z], [c[0] - x, c[1] + y, c[2] - z],
    [c[0] - x, c[1] - y, c[2] + z], [c[0] + x, c[1] - y, c[2] + z],
    [c[0] + x, c[1] + y, c[2] + z], [c[0] - x, c[1] + y, c[2] + z],
  ];
  quad(m, v[4], v[5], v[6], v[7], top);    // +y top (drawn first so it wins ties)
  quad(m, v[1], v[0], v[3], v[2], side);   // -z
  quad(m, v[5], v[4], v[7], v[6], side);   // +z
  quad(m, v[0], v[4], v[7], v[3], side);   // -x
  quad(m, v[6], v[2], v[3], v[7], side);   // +x
  quad(m, v[0], v[1], v[5], v[4], bot);    // -y bottom
}

// A smooth-shaded ellipsoid: normals follow the sphere surface, so fuselages
// and canopies read as rounded volumes.
export function ellipsoid(m, c, r, color, seg = 12, rings = 8) {
  const pts = [];
  for (let i = 0; i <= rings; i++) {
    const th = (i / rings) * Math.PI;
    for (let j = 0; j <= seg; j++) {
      const ph = (j / seg) * Math.PI * 2;
      const nx = Math.sin(th) * Math.cos(ph), ny = Math.cos(th), nz = Math.sin(th) * Math.sin(ph);
      pts.push([c[0] + nx * r[0], c[1] + ny * r[1], c[2] + nz * r[2], nx, ny, nz]);
    }
  }
  const base = m.pos.length / 3;
  for (const p of pts) {
    m.pos.push(p[0], p[1], p[2]);
    m.norm.push(p[3], p[4], p[5]);
    m.col.push(color[0], color[1], color[2]);
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < seg; j++) {
      const a = base + i * (seg + 1) + j, b = a + seg + 1;
      m.idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
}

// A cone / cylinder between two points along Y, radii r0 (bottom) and r1 (top).
export function column(m, c, y0, y1, r0, r1, color, seg = 10) {
  const base = m.pos.length / 3;
  for (let i = 0; i <= 1; i++) {
    const y = i === 0 ? y0 : y1, r = i === 0 ? r0 : r1;
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const nx = Math.cos(a), nz = Math.sin(a);
      m.pos.push(c[0] + nx * r, c[1] + y, c[2] + nz * r);
      m.norm.push(nx, 0, nz);
      m.col.push(color[0], color[1], color[2]);
    }
  }
  for (let j = 0; j < seg; j++) {
    const a = base + j, b = a + seg + 1;
    m.idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  // Top cap.
  const tip = m.pos.length / 3;
  m.pos.push(c[0], c[1] + y1, c[2]); m.norm.push(0, 1, 0); m.col.push(color[0], color[1], color[2]);
  for (let j = 0; j < seg; j++) m.idx.push(tip, base + seg + 1 + j + 1, base + seg + 1 + j);
}

// A cone / cylinder between two points along Z, radii r0 (at z0) and r1
// (at z1). Aircraft noses, nozzles, intakes and floats all run along the
// fuselage axis, so they need this instead of the vertical column().
export function columnZ(m, c, z0, z1, r0, r1, color, seg = 10) {
  const base = m.pos.length / 3;
  for (let i = 0; i <= 1; i++) {
    const z = i === 0 ? z0 : z1, r = i === 0 ? r0 : r1;
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const nx = Math.cos(a), ny = Math.sin(a);
      m.pos.push(c[0] + nx * r, c[1] + ny * r, c[2] + z);
      m.norm.push(nx, ny, 0);
      m.col.push(color[0], color[1], color[2]);
    }
  }
  for (let j = 0; j < seg; j++) {
    const a = base + j, b = a + seg + 1;
    m.idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  // End cap at the far end.
  const tip = m.pos.length / 3;
  m.pos.push(c[0], c[1], c[2] + z1); m.norm.push(0, 0, 1); m.col.push(color[0], color[1], color[2]);
  for (let j = 0; j < seg; j++) m.idx.push(tip, base + seg + 1 + j, base + seg + 1 + j + 1);
}
export function wing(m, cx, cy, cz, span, rootChord, tipChord, thick, color, sweep = 0) {
  const h = thick / 2;
  // Root at x=0, tip at x=span (mirrored by caller for the other side).
  const r0 = [cx, cy - h, cz - rootChord / 2], r1 = [cx, cy - h, cz + rootChord / 2];
  const r2 = [cx, cy + h, cz + rootChord / 2], r3 = [cx, cy + h, cz - rootChord / 2];
  const tx = cx + span, tz = cz + sweep;
  const t0 = [tx, cy - h, tz - tipChord / 2], t1 = [tx, cy - h, tz + tipChord / 2];
  const t2 = [tx, cy + h, tz + tipChord / 2], t3 = [tx, cy + h, tz - tipChord / 2];
  quad(m, r2, r3, t3, t2, color); // top
  quad(m, r0, r1, t1, t0, color); // bottom
  quad(m, r1, r2, t2, t1, color); // trailing edge
  quad(m, r3, r0, t0, t3, color); // leading edge
  quad(m, r0, r3, t3, t0, color); // root cap
  quad(m, t1, t2, t3, t0, color); // tip cap
}

// Merge mesh b into mesh a with a translation / uniform scale.
export function mergeInto(a, b, dx = 0, dy = 0, dz = 0, s = 1) {
  const base = a.pos.length / 3;
  for (let i = 0; i < b.pos.length; i += 3) {
    a.pos.push(b.pos[i] * s + dx, b.pos[i + 1] * s + dy, b.pos[i + 2] * s + dz);
    a.norm.push(b.norm[i], b.norm[i + 1], b.norm[i + 2]);
    a.col.push(b.col[i], b.col[i + 1], b.col[i + 2]);
  }
  for (const ix of b.idx) a.idx.push(base + ix);
}

// ---------------------------------------------------------------- aircraft
// One builder for every aircraft in the series: a rounded fuselage, a glass
// canopy, tapered wings with thickness, tailplane and fin, intakes, and
// either a spinning prop or a jet nozzle. Floats bolt on for floatplanes.
export function buildAircraft(spec) {
  const m = newMesh();
  const C = spec.colors;
  const L = spec.len, S = spec.span;
  const fus = [L * 0.14, L * 0.14, L * 0.5]; // fuselage radii (x, y, z)
  ellipsoid(m, [0, 0, 0], fus, C.body, 14, 10);
  // Nose cone: a tapered spike pointing forward (-z) along the axis.
  columnZ(m, [0, 0, 0], -L * 0.52, -L * 0.28, 0.1, fus[0] * 0.95, C.body, 12);
  // Glass canopy, set forward and proud of the fuselage.
  ellipsoid(m, [0, fus[1] * 0.75, -L * 0.12], [L * 0.06, L * 0.06, L * 0.15], [0.10, 0.16, 0.28], 10, 6);
  // Main wings, left and right, swept back slightly. Floatplanes carry a
  // high wing; the rest carry a low wing.
  const wingY = spec.floats ? fus[1] * 0.75 : -0.1;
  wing(m, 0, wingY, L * 0.02, S / 2, L * 0.30, L * 0.12, 0.35, C.wing, L * 0.10);
  const wl = newMesh();
  wing(wl, 0, wingY, L * 0.02, -S / 2, L * 0.30, L * 0.12, 0.35, C.wing, L * 0.10);
  mergeInto(m, wl);
  // Tailplane and fin.
  wing(m, 0, 0.1, L * 0.36, S * 0.20, L * 0.14, L * 0.07, 0.28, C.tail, L * 0.06);
  const tl = newMesh();
  wing(tl, 0, 0.1, L * 0.36, -S * 0.20, L * 0.14, L * 0.07, 0.28, C.tail, L * 0.06);
  mergeInto(m, tl);
  // Vertical fin: a tapered wing standing up (rotate the prism by hand).
  const fin = newMesh();
  wing(fin, 0, 0, 0, S * 0.22, L * 0.16, L * 0.07, 0.24, C.tail, L * 0.08);
  // The fin mesh is built along +x; rotate it 90 degrees about z into +y by
  // remapping coordinates: (x, y, z) -> (-y, x, z) then shift up and back.
  for (let i = 0; i < fin.pos.length; i += 3) {
    const x = fin.pos[i], y = fin.pos[i + 1], z = fin.pos[i + 2];
    fin.pos[i] = -y; fin.pos[i + 1] = x; fin.pos[i + 2] = z;
    const nx = fin.norm[i], ny = fin.norm[i + 1];
    fin.norm[i] = -ny; fin.norm[i + 1] = nx;
  }
  mergeInto(m, fin, 0, fus[1] * 0.4, L * 0.38);
  if (spec.prop) {
    // Spinner cone + two-blade prop at the nose, along the axis.
    columnZ(m, [0, 0, 0], -L * 0.62, -L * 0.50, 0.05, L * 0.05, C.trim, 8);
    box(m, [0, 0, -L * 0.56], [0.35, L * 0.30, 0.18], C.trim);
    box(m, [0, 0, -L * 0.56], [L * 0.30, 0.35, 0.18], C.trim);
  } else {
    // Jet intakes (pods along the fuselage) and a nozzle ring at the tail.
    columnZ(m, [fus[0] * 0.75, -0.2, 0], -L * 0.10, L * 0.10, 0.5, 0.5, C.trim, 8);
    columnZ(m, [-fus[0] * 0.75, -0.2, 0], -L * 0.10, L * 0.10, 0.5, 0.5, C.trim, 8);
    columnZ(m, [0, 0, 0], L * 0.44, L * 0.52, 0.55, 0.42, [0.15, 0.15, 0.18], 10);
  }
  if (spec.floats) {
    // Twin floats slung UNDER the fuselage on struts, each a long tapered
    // hull running along the axis, with a step in the middle.
    for (const side of [-1, 1]) {
      const fx = side * fus[0] * 1.15;
      columnZ(m, [fx, -fus[1] * 1.25, 0], -L * 0.42, L * 0.30, 0.55, 0.55, C.wing, 10);
      box(m, [fx, -fus[1] * 0.85, -L * 0.05], [0.22, 1.4, 0.22], C.trim);
      box(m, [fx, -fus[1] * 0.85, L * 0.22], [0.22, 1.4, 0.22], C.trim);
    }
  }
  // Wingtip navigation lights: tiny bright studs.
  ellipsoid(m, [S / 2 - 0.2, -0.1, L * 0.10], [0.22, 0.22, 0.22], [1.0, 0.15, 0.15], 6, 4);
  ellipsoid(m, [-S / 2 + 0.2, -0.1, L * 0.10], [0.22, 0.22, 0.22], [0.15, 1.0, 0.30], 6, 4);
  return finishMesh(m);
}

// A glowing ring to fly through: a torus built from tube segments.
export function buildRing(radius, tube) {
  const m = newMesh();
  const seg = 28, sides = 8;
  const amber = [1.0, 0.72, 0.18];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const cx = Math.cos(a) * radius, cy = Math.sin(a) * radius;
    for (let j = 0; j <= sides; j++) {
      const b = (j / sides) * Math.PI * 2;
      const nx = Math.cos(a) * Math.cos(b), ny = Math.sin(a) * Math.cos(b), nz = Math.sin(b);
      m.pos.push(cx + nx * tube, cy + ny * tube, nz * tube);
      m.norm.push(nx, ny, nz);
      m.col.push(amber[0], amber[1], amber[2]);
    }
  }
  const base = 0;
  for (let i = 0; i < seg; i++) {
    for (let j = 0; j < sides; j++) {
      const a = base + i * (sides + 1) + j, b = a + sides + 1;
      m.idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return finishMesh(m);
}

// ---------------------------------------------------------------- scenery
export function buildTree(rng) {
  const m = newMesh();
  const h = 14 + rng() * 10;
  const trunk = [0.32 + rng() * 0.25, 0.26 + rng() * 0.12, 0.20 + rng() * 0.10];
  column(m, [0, 0, 0], 0, h * 0.30, 0.7, 0.45, trunk, 7);
  const greens = [[0.10, 0.32, 0.14], [0.13, 0.38, 0.16], [0.08, 0.28, 0.20]];
  const g = greens[Math.floor(rng() * greens.length)];
  column(m, [0, 0, 0], h * 0.22, h * 0.62, h * 0.30, 0.05, g, 9);
  column(m, [0, 0, 0], h * 0.50, h * 0.82, h * 0.22, 0.05, g, 9);
  column(m, [0, 0, 0], h * 0.72, h * 1.0, h * 0.13, 0.05, g, 9);
  return m;
}

export function buildSnowTree(rng) {
  const m = buildTree(rng);
  // Dust the crown with snow: a pale cone cap.
  const h = 16;
  column(m, [0, 0, 0], h * 0.72, h * 1.0, h * 0.13, 0.05, [0.88, 0.92, 0.96], 9);
  return m;
}

export function buildHouse(rng, night) {
  const m = newMesh();
  const w = 8 + rng() * 6, d = 7 + rng() * 5, h = 4.5 + rng() * 2.5;
  const walls = [[0.82, 0.72, 0.55], [0.75, 0.68, 0.60], [0.85, 0.78, 0.66], [0.70, 0.62, 0.55]];
  const roofs = [[0.55, 0.20, 0.14], [0.30, 0.32, 0.38], [0.45, 0.30, 0.20], [0.25, 0.35, 0.30]];
  const wall = walls[Math.floor(rng() * walls.length)];
  const roof = roofs[Math.floor(rng() * roofs.length)];
  box(m, [0, h / 2, 0], [w, h, d], { top: wall, side: wall, bottom: wall });
  // Pitched roof: two slabs meeting at a ridge.
  const ridge = h + 2.2 + rng();
  const s = Math.hypot(d / 2, ridge - h);
  const ang = Math.atan2(d / 2, ridge - h);
  const slab = newMesh();
  box(slab, [0, 0, 0], [w + 1.2, 0.5, s + 0.8], roof);
  // Rotate each slab about the x-axis by +/- ang and place on either side.
  for (const side of [-1, 1]) {
    const c = Math.cos(side * ang), sn = Math.sin(side * ang);
    const copy = newMesh();
    for (let i = 0; i < slab.pos.length; i += 3) {
      const y = slab.pos[i + 1], z = slab.pos[i + 2];
      copy.pos.push(slab.pos[i], y * c - z * sn, y * sn + z * c);
      const ny = slab.norm[i + 1], nz = slab.norm[i + 2];
      copy.norm.push(slab.norm[i], ny * c - nz * sn, ny * sn + nz * c);
      copy.col.push(slab.col[i], slab.col[i + 1], slab.col[i + 2]);
    }
    copy.idx.push(...slab.idx);
    const zoff = side * (d / 4);
    mergeInto(m, copy, 0, (h + ridge) / 2, zoff);
  }
  // Lit windows: warm emissive-looking quads on the front face.
  const win = night || rng() < 0.6 ? [1.0, 0.78, 0.35] : [0.15, 0.20, 0.30];
  quad(m, [-w * 0.28, h * 0.35, d / 2 + 0.06], [-w * 0.28, h * 0.65, d / 2 + 0.06], [w * 0.28, h * 0.65, d / 2 + 0.06], [w * 0.28, h * 0.35, d / 2 + 0.06], win);
  // Chimney with a smoke hint (pale box above it).
  box(m, [w * 0.3, ridge + 0.8, 0], [1.2, 2.4, 1.2], [0.45, 0.40, 0.38]);
  return m;
}

export function buildCloud(rng) {
  const m = newMesh();
  const puffs = 4 + Math.floor(rng() * 4);
  for (let i = 0; i < puffs; i++) {
    const px = (rng() - 0.5) * 90, py = (rng() - 0.5) * 10, pz = (rng() - 0.5) * 40;
    const r = 14 + rng() * 16;
    ellipsoid(m, [px, py, pz], [r, r * 0.42, r * 0.75], [1, 1, 1], 10, 6);
  }
  return m;
}

export function buildIceberg(rng) {
  const m = newMesh();
  const s = 12 + rng() * 22;
  const ice = [0.82, 0.90, 0.95];
  const deep = [0.55, 0.72, 0.85];
  // A jagged berg: several tilted slabs fused together.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rng();
    const px = Math.cos(a) * s * 0.4, pz = Math.sin(a) * s * 0.4;
    const h = s * (0.5 + rng() * 0.9);
    column(m, [px, 0, pz], -s * 0.3, h, s * 0.45, 0.05, i % 2 ? ice : deep, 6);
  }
  return m;
}

export function buildCarrier(night) {
  const m = newMesh();
  const hull = [0.32, 0.34, 0.38], deck = [0.42, 0.44, 0.48], trim = [0.95, 0.75, 0.25];
  // Hull: a long tapered box, bow narrowing toward -z.
  box(m, [0, 4, 10], [42, 9, 150], { top: deck, side: hull, bottom: [0.15, 0.16, 0.20] });
  // Bow wedge.
  const bow = newMesh();
  box(bow, [0, 4, 0], [42, 9, 26], { top: deck, side: hull, bottom: [0.15, 0.16, 0.20] });
  mergeInto(m, bow, 0, 0, -88);
  // Flight deck, slightly wider than the hull.
  box(m, [0, 9.4, 4], [48, 1.2, 168], { top: [0.28, 0.30, 0.34], side: deck, bottom: deck });
  // Deck centre line and landing stripes.
  box(m, [0, 10.1, 4], [1.2, 0.15, 150], trim);
  for (let i = 0; i < 9; i++) box(m, [-18, 10.1, -70 + i * 18], [3, 0.15, 8], [0.9, 0.9, 0.9]);
  // ---- Island: three stepped tiers so it reads as a built structure,
  // not one flat slab. Grey-blue hull, darker base band, lighter bridge,
  // dark roof. The faces the takeoff camera sees are +z (aft, head-on)
  // and -x (port, grazing), so both carry detail.
  const base = [0.30, 0.33, 0.40], mid = [0.38, 0.41, 0.47], bridge = [0.46, 0.49, 0.55];
  // Base tier (y 10..16) with a darker waterline band.
  box(m, [16, 13, -18], [11, 6, 24], { top: [0.36, 0.39, 0.45], side: base, bottom: deck });
  box(m, [16, 10.7, -18], [11.3, 0.9, 24.3], [0.20, 0.22, 0.28]);
  // Mid tier (y 16..22).
  box(m, [16, 19, -19], [10, 6, 21], { top: [0.44, 0.47, 0.53], side: mid, bottom: base });
  // Bridge tier (y 22..26) + dark roof (y 26..27).
  box(m, [16, 24, -20], [9, 4, 19], { top: [0.52, 0.55, 0.60], side: bridge, bottom: mid });
  box(m, [16, 26.5, -20], [9.5, 1, 20], { top: [0.20, 0.22, 0.26], side: [0.24, 0.26, 0.30], bottom: bridge });
  // Roof railings: thin rails around the roof edge.
  box(m, [16, 27.2, -10.2], [9.5, 0.35, 0.35], [0.16, 0.17, 0.20]);
  box(m, [16, 27.2, -29.8], [9.5, 0.35, 0.35], [0.16, 0.17, 0.20]);
  box(m, [11.3, 27.2, -20], [0.35, 0.35, 20], [0.16, 0.17, 0.20]);
  box(m, [20.7, 27.2, -20], [0.35, 0.35, 20], [0.16, 0.17, 0.20]);
  // Radar mast at the forward end of the roof, yard arm, dome.
  column(m, [16, 0, -28], 26, 40, 0.7, 0.4, [0.30, 0.32, 0.36], 8);
  box(m, [16, 34, -28], [6, 0.4, 0.4], [0.30, 0.32, 0.36]);
  ellipsoid(m, [16, 41, -28], [2.6, 2.6, 2.6], [0.85, 0.87, 0.90], 10, 6);
  // Whip antennas on the roof.
  column(m, [12.5, 0, -26], 27, 33, 0.14, 0.06, [0.18, 0.19, 0.22], 6);
  column(m, [19.5, 0, -14], 27, 32, 0.14, 0.06, [0.18, 0.19, 0.22], 6);
  // Funnel aft on the roof, dark cap, pale smoke puffs drifting aft.
  column(m, [16, 0, -12], 27, 34, 1.7, 1.2, [0.32, 0.34, 0.38], 10);
  box(m, [16, 34.2, -12], [3.0, 0.7, 3.0], [0.12, 0.12, 0.14]);
  ellipsoid(m, [16.5, 36.5, -11], [2.0, 1.6, 2.0], [0.72, 0.75, 0.80], 8, 6);
  ellipsoid(m, [17.5, 38.5, -9.5], [2.6, 1.9, 2.6], [0.66, 0.69, 0.74], 8, 6);
  ellipsoid(m, [19, 40.5, -8], [3.1, 2.2, 3.1], [0.60, 0.63, 0.68], 8, 6);
  // Lifeboats davit-hung on the port (-x) mid-tier face.
  for (const bz of [-16, -24]) {
    ellipsoid(m, [10.5, 18.5, bz], [0.9, 0.9, 2.4], [0.95, 0.45, 0.10], 8, 5);
    box(m, [10.5, 19.3, bz], [0.7, 0.5, 3.6], [0.92, 0.93, 0.95]);
    box(m, [10.7, 20.2, bz - 2], [0.3, 1.2, 0.3], [0.25, 0.26, 0.30]);
    box(m, [10.7, 20.2, bz + 2], [0.3, 1.2, 0.3], [0.25, 0.26, 0.30]);
  }
  // Deck aircraft parked in a row, small but volumetric.
  for (let i = 0; i < 3; i++) {
    const p = newMesh();
    ellipsoid(p, [0, 0, 0], [1.6, 1.6, 7], [0.75, 0.28, 0.12], 8, 6);
    wing(p, 0, 0, 0, 6, 3.5, 1.5, 0.3, [0.85, 0.85, 0.82], 1);
    const q = newMesh();
    wing(q, 0, 0, 0, -6, 3.5, 1.5, 0.3, [0.85, 0.85, 0.82], 1);
    mergeInto(p, q);
    mergeInto(m, p, -14, 11.5, -50 + i * 26);
  }
  return finishMesh(m);
}

// Seven-segment "8" digit from thin axis-aligned boxes: a painted hull
// number on a flat island face. `face` is the outward normal axis: 'x'
// puts the digit on a +/-x face (it runs along z), 'z' on a +/-z face
// (runs along x). (cx, cy, cz) is the digit centre, 0.15 proud of the face.
function seg8(m, cx, cy, cz, face, color) {
  const t = 0.7; // stroke thickness
  // [du, dv, horizontal?] — u is the digit's horizontal axis, v vertical.
  const segs = [
    [0, 1.8, 1], [-1.05, 0.9, 0], [1.05, 0.9, 0],
    [0, 0, 1], [-1.05, -0.9, 0], [1.05, -0.9, 0], [0, -1.8, 1],
  ];
  for (const [du, dv, horiz] of segs) {
    if (face === 'x') {
      box(m, [cx, cy + dv, cz + du], horiz ? [0.3, t, 2.8] : [0.3, 1.8, t], color);
    } else {
      box(m, [cx + du, cy + dv, cz], horiz ? [2.8, t, 0.3] : [t, 1.8, 0.3], color);
    }
  }
}

// The island's lit bits, drawn as a separate mesh with emissive so the
// bridge windows read as warm lit glass on the night maps: window panes
// on every tier, the "88" hull number on the base tier, and red yard-arm
// lights. All quads sit 0.15 proud of their face to avoid z-fighting.
export function buildCarrierLights(night) {
  const m = newMesh();
  const warm = night ? [1.0, 0.72, 0.30] : [0.95, 0.80, 0.52];
  const num = [0.95, 0.95, 0.92];
  const win = (x0, y0, z0, x1, y1, z1) => {
    // A flat quad on an axis-aligned face: caller passes the four corners
    // in an order whose face normal points outward (winding only affects
    // the lambert term; the mesh is drawn emissive).
    quad(m, [x0, y0, z0], [x0, y1, z0], [x1, y1, z1], [x1, y0, z1], warm);
  };
  // Bridge band panes (y 23.3..25.1, centre 24.2): aft, port, starboard, bow.
  for (const px of [13.2, 15.4, 17.6, 19.8]) win(px - 0.8, 23.3, -10.35, px + 0.8, 25.1, -10.35);
  for (const pz of [-13, -16.5, -20, -23.5, -27]) win(11.35, 23.3, pz - 0.8, 11.35, 25.1, pz + 0.8);
  for (const pz of [-13, -16.5, -20, -23.5, -27]) win(20.65, 23.3, pz - 0.8, 20.65, 25.1, pz + 0.8);
  for (const px of [13.5, 16, 18.5]) win(px - 0.8, 23.3, -29.65, px + 0.8, 25.1, -29.65);
  // Mid-tier window rows (y 19..20).
  for (const pz of [-12, -20, -28]) win(10.85, 19, pz - 0.6, 10.85, 20, pz + 0.6);
  for (const pz of [-12, -16, -20, -24, -28]) win(21.15, 19, pz - 0.6, 21.15, 20, pz + 0.6);
  for (const px of [13, 15.3, 17.6, 19.9]) win(px - 0.6, 19, -8.35, px + 0.6, 20, -8.35);
  for (const px of [13.5, 16, 18.5]) win(px - 0.6, 19, -29.65, px + 0.6, 20, -29.65);
  // "88" hull number on the base tier: aft (+z), port (-x), starboard (+x), bow (-z).
  for (const dx of [14.3, 18.1]) seg8(m, dx, 13, -5.85, 'z', num);
  for (const dz of [-16, -21]) seg8(m, 10.35, 13, dz, 'x', num);
  for (const dz of [-16, -21]) seg8(m, 21.65, 13, dz, 'x', num);
  for (const dx of [14.3, 18.1]) seg8(m, dx, 13, -30.15, 'z', num);
  // Red yard-arm lights at the mast crossbar ends.
  ellipsoid(m, [13, 34, -28], [0.5, 0.5, 0.5], [1.0, 0.15, 0.15], 6, 4);
  ellipsoid(m, [19, 34, -28], [0.5, 0.5, 0.5], [1.0, 0.15, 0.15], 6, 4);
  return finishMesh(m);
}

// The rotating radar antenna: a horizontal bar with end boxes and a hub,
// centred on the origin so the caller can spin it about Y at the mast top.
export function buildCarrierRadar() {
  const m = newMesh();
  const grey = [0.85, 0.87, 0.90];
  box(m, [0, 0, 0], [7, 0.5, 1.2], grey);
  box(m, [-3.2, 0, 0], [0.8, 1.0, 1.4], grey);
  box(m, [3.2, 0, 0], [0.8, 1.0, 1.4], grey);
  box(m, [0, -0.6, 0], [0.6, 1.0, 0.6], [0.30, 0.32, 0.36]);
  return finishMesh(m);
}

export function buildDestroyer(spec) {
  const m = newMesh();
  const C = spec.colors;
  box(m, [0, 3, 0], [14, 6, 90], { top: C.deck, side: C.hull, bottom: [0.10, 0.11, 0.14] });
  const bow = newMesh();
  box(bow, [0, 3, 0], [14, 6, 18], { top: C.deck, side: C.hull, bottom: [0.10, 0.11, 0.14] });
  mergeInto(m, bow, 0, 0, -52);
  // Superstructure, bridge, mast, funnel, turrets.
  box(m, [0, 9, -8], [9, 6, 26], { top: C.deck, side: C.hull, bottom: C.hull });
  box(m, [0, 13, -16], [7, 4, 10], [0.12, 0.16, 0.24]);
  column(m, [0, 0, 6], 12, 26, 0.6, 0.4, C.hull, 8);
  ellipsoid(m, [0, 27, 6], [2.2, 2.2, 2.2], [0.85, 0.87, 0.90], 8, 6);
  box(m, [0, 12, 12], [5, 7, 6], C.hull);
  column(m, [0, 7.5, -34], -4, 4, 1.8, 1.8, C.trim, 10);
  column(m, [0, 7.5, 34], -4, 4, 1.8, 1.8, C.trim, 10);
  return finishMesh(m);
}

export function buildLighthouse() {
  const m = newMesh();
  const red = [0.85, 0.25, 0.18], white = [0.92, 0.93, 0.95];
  column(m, [0, 0, 0], 0, 8, 5, 4.2, white, 12);
  column(m, [0, 0, 0], 8, 16, 4.2, 3.6, red, 12);
  column(m, [0, 0, 0], 16, 24, 3.6, 3.0, white, 12);
  column(m, [0, 0, 0], 24, 30, 3.0, 2.6, red, 12);
  box(m, [0, 32, 0], [7, 4, 7], [0.15, 0.18, 0.22]);
  ellipsoid(m, [0, 34, 0], [2.4, 2.4, 2.4], [1.0, 0.9, 0.5], 8, 6);
  box(m, [0, 37, 0], [5, 1.5, 5], [0.15, 0.15, 0.18]);
  return finishMesh(m);
}

export function buildItem(kind, color) {
  const m = newMesh();
  if (kind === 'fuel') {
    column(m, [0, 0, 0], -2, 2, 2.2, 2.2, color, 12);
    column(m, [0, 0, 0], 2, 2.6, 2.2, 1.6, [0.6, 0.6, 0.6], 12);
  } else if (kind === 'repair') {
    box(m, [0, 0, 0], [4.5, 4.5, 1.2], [0.92, 0.93, 0.95]);
    box(m, [0, 0, 0.8], [1.2, 3.6, 0.4], color);
    box(m, [0, 0, 0.8], [3.6, 1.2, 0.4], color);
  } else if (kind === 'missile') {
    box(m, [0, 0, 0], [3.5, 2.5, 2.5], [0.55, 0.56, 0.60]);
    column(m, [0, 2.2, 0], -2.5, 2.5, 0.8, 0.8, color, 8);
  } else if (kind === 'shield') {
    ellipsoid(m, [0, 0, 0], [2.8, 2.8, 2.8], color, 10, 8);
    ellipsoid(m, [0, 0, 0], [1.4, 1.4, 1.4], [0.9, 0.95, 1.0], 8, 6);
  } else {
    column(m, [0, 0, 0], -2.2, 2.2, 1.8, 1.8, color, 10);
    box(m, [0, 3, 0], [1.0, 1.6, 1.0], [0.9, 0.9, 0.9]);
  }
  return finishMesh(m);
}
