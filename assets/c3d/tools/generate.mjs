#!/usr/bin/env node
// Writes the Constructive logo digital asset: one importable .c3d per colourway.
// The mark is the brand kit's 4 x 3 grid of six unit cubes (constructive-io/brand-kit DESIGN.md).
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..');

const MARK_GRID = [
  [0, 1, 1],
  [1, 0, 0],
  [1, 0, 0],
  [0, 1, 1],
];

// Brand kit, Z-up: (row, col) -> (0, -col, -row); its OBJ export to Y-up swaps x and y,
// then (x, y, z) -> (y, z, -x). So in Constructive3D (Y-up): (row, col) -> (-col, -row, 0).
// From the canonical camera at (1, 1, -1), +x points to screen LEFT, so -col puts higher
// columns to screen RIGHT: the spine (col 0) is on the left and the C opens to the right.
const cells = [];
MARK_GRID.forEach((r, row) => r.forEach((v, col) => { if (v) cells.push({ row, col }); }));

// Lattice corner -> centre, then centre the mark on x = 0 and stand it on y = 0.
const raw = cells.map(({ row, col }) => ({ row, col, x: 0.5 - col, y: -row + 0.5, z: 0.5 }));
const midX = (Math.min(...raw.map(c => c.x)) + Math.max(...raw.map(c => c.x))) / 2;
const minY = Math.min(...raw.map(c => c.y)) - 0.5;
const midZ = 0.5;
const cubes = raw.map(c => ({ ...c, x: c.x - midX, y: c.y - minY, z: c.z - midZ }));

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lin = (hex) => [0, 2, 4].map(i => srgbToLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
const fmt = (n) => { const s = n.toFixed(4); return s === '-0.0000' ? '0.0000' : s; };

const COLORWAYS = {
  solid: { stroke: '01A1FF', top: '4FBDFF', left: '0186D6', right: '01A1FF', note: '3D / shaded contexts: top #4FBDFF, left #0186D6, right #01A1FF' },
  light: { stroke: '01A1FF', top: 'FFFFFF', left: 'FFFFFF', right: '01A1FF', note: 'white and mist backgrounds' },
  dark:  { stroke: '01A1FF', top: '232323', left: '232323', right: '01A1FF', note: 'ink and dark backgrounds' },
  brand: { stroke: 'FFFFFF', top: '01A1FF', left: '01A1FF', right: 'FFFFFF', note: 'brand-blue (#01A1FF) backgrounds' },
  mono:  { stroke: '232323', top: 'FFFFFF', left: 'FFFFFF', right: 'FFFFFF', note: 'one colour' },
};

// Unit cube centred on the origin. Seen from the canonical camera at (1, 1, -1):
// +Y is the brand's top face, +X its left face, -Z its right face.
const H = 0.5;
const FACES = [
  { role: 'top',    n: [0, 1, 0],  q: [[-H, H, H], [H, H, H], [H, H, -H], [-H, H, -H]] },
  { role: 'bottom', n: [0, -1, 0], q: [[-H, -H, -H], [H, -H, -H], [H, -H, H], [-H, -H, H]] },
  { role: 'left',   n: [1, 0, 0],  q: [[H, -H, H], [H, H, H], [H, H, -H], [H, -H, -H]] },
  { role: 'back',   n: [-1, 0, 0], q: [[-H, -H, -H], [-H, H, -H], [-H, H, H], [-H, -H, H]] },
  { role: 'front',  n: [0, 0, 1],  q: [[-H, -H, H], [-H, H, H], [H, H, H], [H, -H, H]] },
  { role: 'right',  n: [0, 0, -1], q: [[H, -H, -H], [H, H, -H], [-H, H, -H], [-H, -H, -H]] },
];
for (const f of FACES) {
  const [a, b, c] = f.q;
  const u = b.map((v, i) => v - a[i]), v = c.map((w, i) => w - a[i]);
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  if (n[0] * f.n[0] + n[1] * f.n[1] + n[2] * f.n[2] <= 0) f.q = [f.q[0], f.q[3], f.q[2], f.q[1]];
}


// Solid edge strokes, as in the brand kit SVG: every face is outlined with a flat stroke of width s / 12
// (stroke-width 10 on a 120 px cube edge), centred on the edge, with round joins. In 3D each face of the
// unit cube carries, on each of its three camera-facing faces, four flat stroke strips lying a hair above the face, running half a stroke width past
// each edge, plus a flat disk at each of its four corners for the round joins. Because the strips are flat
// and share the face's plane, they read as the SVG's solid flat strokes rather than as bevelled 3D bars.
// They are part of the shared unit cube mesh, so they scale with cube_size like the cube itself.
const STROKE = 1 / 12;
// Lifted off the face far enough that the far, long-lens camera (znear ~8910) still separates the
// stroke from the face in its depth buffer; a smaller lift z-fought and washed the strokes out.
const LIFT = 0.006;

function addStrokes(cw, positions, indices, colors) {
  const col = lin(cw.stroke).map(fmt).map(Number);
  const hw = STROKE / 2;
  const push = (verts, tris, n) => {
    const base = positions.length / 3;
    for (const v of verts) { positions.push(...v); colors.push(...col); }
    for (let t of tris) {
      const [p0, p1, p2] = t.map(k => verts[k]);
      const u = p1.map((v, i) => v - p0[i]), w = p2.map((v, i) => v - p0[i]);
      const m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      if (m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < 0) t = [t[0], t[2], t[1]];
      indices.push(base + t[0], base + t[1], base + t[2]);
    }
  };
  const add = (p, q, k = 1) => p.map((v, i) => v + q[i] * k);
  const sub = (p, q) => p.map((v, i) => v - q[i]);
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const norm = (p) => { const l = Math.hypot(...p); return p.map(v => v / l); };
  // Only the three faces the canonical camera sees (+Y top, +X left, -Z right): flat strokes drawn on a
  // hidden face lie in that face's plane and would poke out past the silhouette as spikes at the corners.
  for (const f of FACES.filter(f => f.role === 'top' || f.role === 'left' || f.role === 'right')) {
    const n = f.n;
    const q = f.q.map(p => add(p, n, LIFT));
    const centre = [0, 1, 2].map(d => q.reduce((s, p) => s + p[d], 0) / 4);
    for (let e = 0; e < 4; e++) {
      const a = q[e], b = q[(e + 1) % 4];
      const t = norm(sub(b, a));
      // In-plane perpendicular, pointing out of the face.
      let o = norm([t[1] * n[2] - t[2] * n[1], t[2] * n[0] - t[0] * n[2], t[0] * n[1] - t[1] * n[0]]);
      const mid = [0, 1, 2].map(d => (a[d] + b[d]) / 2);
      if (dot(o, sub(mid, centre)) < 0) o = o.map(v => -v);
      const a2 = a, b2 = b; // ends stop at the corners; the corner disks make the round joins
      push([add(a2, o, -hw), add(b2, o, -hw), add(b2, o, hw), add(a2, o, hw)], [[0, 1, 2], [0, 2, 3]], n);
    }
    // Round joins: a disk at each corner of the face.
    const u = norm(sub(q[1], q[0])), v = norm(sub(q[3], q[0]));
    const SEG = 24;
    for (const c of q) {
      const verts = [c], tris = [];
      for (let j = 0; j < SEG; j++) {
        const ph = 2 * Math.PI * j / SEG;
        verts.push(add(add(c, u, hw * Math.cos(ph)), v, hw * Math.sin(ph)));
      }
      for (let j = 0; j < SEG; j++) tris.push([0, 1 + j, 1 + (j + 1) % SEG]);
      push(verts, tris, n);
    }
  }
}

function cubeMesh(cw) {
  const positions = [], indices = [], colors = [];
  for (const f of FACES) {
    const base = positions.length / 3;
    // Hidden faces take the colour of the visible face they continue: the underside
    // continues the left face, the back continues the top, the far side the right.
    const key = { bottom: 'left', back: 'top', front: 'right' }[f.role] ?? f.role;
    const col = lin(cw[key]);
    for (const p of f.q) { positions.push(...p); colors.push(...col.map(fmt).map(Number)); }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  addStrokes(cw, positions, indices, colors);
  return { positions, indices, colors };
}

const n = (x) => (Object.is(x, -0) ? 0 : x).toString();

// Brand-kit motion families, as formulas of two controls (see README):
//   assemble: each cube flies in from outside, along the line from the mark's centre through its place,
//             top row first, and locks into the mark.
//   explode:  radial, each cube flies out from the mark's centre along the line from the centre through it.
const BURST = 1.6;
const CENTRE_Y = 2;

function asset(name, cw) {
  const m = cubeMesh(cw);
  const file = name === 'solid' ? 'constructive-logo.c3d' : 'constructive-logo-' + name + '.c3d';
  const L = [];
  L.push('# Constructive logo: the official mark as a Constructive3D digital asset.');
  L.push('# Six identical cubes on the brand kit\'s Yz isometric lattice, colourway "' + name + '": ' + cw.note + '.');
  L.push('# Made by tools/generate.mjs from the brand kit grid; edit that, not this file.');
  L.push('#');
  L.push('# Use it:    import "' + file + '" as logo');
  L.push('# Size:      select /obj/logo/cube_size, then  scale S S S   (cube edge in metres; default 1).');
  L.push('#            Every cube reads cube_size/sx, so the cubes grow and stay flush, with no gaps or overlap.');
  L.push('# Assemble:  /obj/logo/assemble ty, 0 = cubes out away from the mark, 1 = locked in the mark (default).');
  L.push('# Explode:   /obj/logo/explode ty, 0 = at rest (default), 1 = flown apart.');
  L.push('# Canonical isometric camera: on the (1, 1, -1) diagonal, e.g. position 17.32 19.32 -17.32, lookat 0 2 0.');
  L.push('# Cubes:     ' + cubes.map(c => 'cube_r' + c.row + 'c' + c.col).join(', ') + ' (row, col of the 4 x 3 grid)');
  L.push('');
  L.push('# Controls. Nulls, so they draw nothing; each value is one of their parameters.');
  L.push('add null');
  L.push('name cube_size');
  L.push('');
  L.push('add null');
  L.push('name assemble');
  L.push('position 0 1 0');
  L.push('');
  L.push('add null');
  L.push('name explode');
  L.push('');
  L.push('# One unit cube, shared by all six; each cube object scales it by the cube edge.');
  L.push('add /geo/cube mesh');
  L.push('set positions [' + m.positions.join(', ') + ']');
  L.push('set indices [' + m.indices.join(', ') + ']');
  L.push('set colors [' + m.colors.join(', ') + ']');
  L.push('');
  const f = (x) => { const v = Math.round(x * 10000) / 10000; return n(v); };
  for (const c of cubes) {
    const id = 'cube_r' + c.row + 'c' + c.col;
    const size = "ch('/obj/cube_size/sx')";
    const d = c.row * 0.15;
    const e = "smoothstep(" + f(d) + ", " + f(d + 0.55) + ", ch('/obj/assemble/ty'))";
    const dy = c.y - CENTRE_Y;
    const len = Math.hypot(c.x, dy) || 1;
    const ux = c.x / len, uy = dy / len;
    // Start of the assemble: far out along the same line, and higher for the top rows, so no cube crosses another.
    const OUT = 2.2 + (3 - c.row) * 0.45;
    const sx0 = ux * OUT, sy0 = uy * OUT + (3 - c.row) * 0.5;
    L.push('# grid row ' + c.row + ', col ' + c.col + ': centre (' + n(c.x) + ', ' + n(c.y) + ', ' + n(c.z) + ') cube edges from the mark centre, standing on y = 0');
    L.push('add null');
    L.push('name ' + id);
    L.push('expr /obj/' + id + '/tx "' + n(c.x) + ' * ' + size + '"');
    L.push('expr /obj/' + id + '/ty "' + n(c.y) + ' * ' + size + '"');
    L.push('expr /obj/' + id + '/tz "' + n(c.z) + ' * ' + size + '"');
    L.push('add geo');
    L.push('name ' + id + '_mesh');
    L.push('diffuse 1 1 1 1');
    L.push('roughness 0.6');
    L.push('connect /geo/cube/geometry /obj/' + id + '_mesh/geometry');
    L.push('parent ' + id + '_mesh ' + id);
    L.push('expr /obj/' + id + '_mesh/sx "' + size + '"');
    L.push('expr /obj/' + id + '_mesh/sy "' + size + '"');
    L.push('expr /obj/' + id + '_mesh/sz "' + size + '"');
    L.push('# assemble: in from ' + f(Math.hypot(sx0, sy0)) + ' cube edges out along (' + f(ux) + ', ' + f(uy) + '), row by row; explode: out the same way');
    L.push('expr /obj/' + id + '_mesh/ty "(' + f(sy0) + ' * (1 - ' + e + ') + ' + f(uy * BURST) + ' * ch(\'/obj/explode/ty\')) * ' + size + '"');
    L.push('expr /obj/' + id + '_mesh/tx "(' + f(sx0) + ' * (1 - ' + e + ')' + (Math.abs(ux) > 1e-9 ? ' + ' + f(ux * BURST) + ' * ch(\'/obj/explode/ty\')' : '') + ') * ' + size + '"');
    L.push('');
  }
  return L.join('\n');
}

mkdirSync(out, { recursive: true });
for (const [name, cw] of Object.entries(COLORWAYS)) {
  const file = name === 'solid' ? 'constructive-logo.c3d' : 'constructive-logo-' + name + '.c3d';
  writeFileSync(join(out, file), asset(name, cw));
  console.log('wrote', file);
}
console.log(JSON.stringify(cubes));
