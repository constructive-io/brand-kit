import {
  colorways,
  depth,
  exposedFaces,
  FACE_LABEL,
  FACE_NORMALS,
  FaceColors,
  faceCorners,
  FaceId,
  isVisibleFace,
  project,
  Vec2,
  Vec3,
  VoxelModel,
} from '@constructive-io/brand-geometry';

export type RenderMode =
  /** Visible faces filled per colorway, stroked edges. */
  | 'filled'
  /** Visible faces, no fill — the hidden-line drawing. */
  | 'outline'
  /** Every exposed face as a stroke — see-through construction lines. */
  | 'wireframe'
  /** CSS-mask-safe silhouette: transparent top/left faces, solid right face and edges. */
  | 'mask';

export interface RenderOptions {
  mode?: RenderMode;
  /** Edge length in px. */
  size?: number;
  padding?: number;
  colors?: Partial<FaceColors>;
  stroke?: string;
  strokeWidth?: number;
  strokeLinejoin?: 'round' | 'miter' | 'bevel';
  /** Wireframe/outline opacity of edges hidden behind the solid. */
  hiddenOpacity?: number;
  background?: string;
  /** Emit `data-face` / `data-voxel` attributes for scripting. */
  annotate?: boolean;
  /** Fixed decimal places in path data. */
  precision?: number;
}

export interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RenderedFace {
  voxel: { x: number; y: number; z: number };
  face: FaceId;
  points: Vec2[];
  fill: string;
  depth: number;
}

export interface RenderResult {
  svg: string;
  viewBox: ViewBox;
  faces: RenderedFace[];
}

const DEFAULTS: Required<Omit<RenderOptions, 'colors' | 'background'>> = {
  mode: 'filled',
  size: 120,
  padding: 20,
  stroke: colorways.light.stroke,
  strokeWidth: 10,
  strokeLinejoin: 'round',
  hiddenOpacity: 0.35,
  annotate: false,
  precision: 3,
};

/** Distance below this is treated as on-boundary (shared edges), not interior. */
const BOUNDARY_EPS = 1e-6;

function fmt(n: number, precision: number): string {
  const s = n.toFixed(precision);
  return s.replace(/\.?0+$/, '') || '0';
}

function pathFor(points: Vec2[], precision: number): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${fmt(p.x, precision)} ${fmt(p.y, precision)}`).join('') + 'Z';
}

function cross2(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx;
}

function boundsOverlap(a: Vec2[], b: Vec2[]): boolean {
  let aminX = Infinity, aminY = Infinity, amaxX = -Infinity, amaxY = -Infinity;
  let bminX = Infinity, bminY = Infinity, bmaxX = -Infinity, bmaxY = -Infinity;
  for (const p of a) {
    aminX = Math.min(aminX, p.x); aminY = Math.min(aminY, p.y);
    amaxX = Math.max(amaxX, p.x); amaxY = Math.max(amaxY, p.y);
  }
  for (const p of b) {
    bminX = Math.min(bminX, p.x); bminY = Math.min(bminY, p.y);
    bmaxX = Math.max(bmaxX, p.x); bmaxY = Math.max(bmaxY, p.y);
  }
  return !(amaxX < bminX - BOUNDARY_EPS || bmaxX < aminX - BOUNDARY_EPS || amaxY < bminY - BOUNDARY_EPS || bmaxY < aminY - BOUNDARY_EPS);
}

/** Strict interior test for a convex polygon (winding-agnostic). */
function pointInConvexInterior(p: Vec2, poly: Vec2[]): boolean {
  if (poly.length < 3) return false;
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const c = cross2(b.x - a.x, b.y - a.y, p.x - a.x, p.y - a.y);
    if (Math.abs(c) <= BOUNDARY_EPS) return false; // on boundary
    const s = c > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return sign !== 0;
}

/** Proper segment intersection (not merely shared endpoints / collinear overlap). */
function segmentsCrossProperly(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const abx = b.x - a.x, aby = b.y - a.y;
  const ac = cross2(abx, aby, c.x - a.x, c.y - a.y);
  const ad = cross2(abx, aby, d.x - a.x, d.y - a.y);
  if (ac * ad >= -BOUNDARY_EPS) return false; // c,d on same side (or on) of ab
  const cdx = d.x - c.x, cdy = d.y - c.y;
  const ca = cross2(cdx, cdy, a.x - c.x, a.y - c.y);
  const cb = cross2(cdx, cdy, b.x - c.x, b.y - c.y);
  return ca * cb < -BOUNDARY_EPS;
}

/** True when two convex projected faces share positive interior area (not just an edge). */
function convexPolysOverlapInterior(a: Vec2[], b: Vec2[]): boolean {
  if (!boundsOverlap(a, b)) return false;
  for (const p of a) if (pointInConvexInterior(p, b)) return true;
  for (const p of b) if (pointInConvexInterior(p, a)) return true;
  for (let i = 0; i < a.length; i++) {
    const a0 = a[i], a1 = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j++) {
      if (segmentsCrossProperly(a0, a1, b[j], b[(j + 1) % b.length])) return true;
    }
  }
  return false;
}

/**
 * True when any closer face's projection covers positive area of a farther face —
 * i.e. opaque fills would hide strokes if all strokes were hoisted on top.
 * Shared edges alone do not count.
 */
export function projectedFacesOcclude(faces: ReadonlyArray<Pick<RenderedFace, 'points' | 'depth'>>): boolean {
  for (let i = 0; i < faces.length; i++) {
    for (let j = i + 1; j < faces.length; j++) {
      // Same-depth faces only meet at shared edges on the integer lattice; still
      // run the interior test so diagonal same-depth pairs are handled if needed.
      if (convexPolysOverlapInterior(faces[i].points, faces[j].points)) return true;
    }
  }
  return false;
}

/** Project a voxel model to 2D faces, back-to-front. */
export function projectFaces(model: VoxelModel, opts: RenderOptions = {}): RenderedFace[] {
  const { mode, size } = { ...DEFAULTS, ...opts };
  const colors: FaceColors = { ...colorways.light, ...opts.colors };
  const faces: RenderedFace[] = [];

  for (const { voxel, face } of exposedFaces(model)) {
    if (mode !== 'wireframe' && !isVisibleFace(face)) continue;
    const corners = faceCorners(voxel, face);
    faces.push({
      voxel,
      face,
      points: corners.map((c) => project(c, size)),
      fill: isVisibleFace(face) ? colors[FACE_LABEL[face]] : 'none',
      depth: depth(voxel),
    });
  }

  // Painter's algorithm: farthest first. Within a voxel draw top last so its
  // stroke sits on the silhouette.
  const faceRank: Record<FaceId, number> = { '-x': 0, '-y': 0, '-z': 0, '+y': 1, '+x': 1, '+z': 2 };
  return faces.sort((a, b) => a.depth - b.depth || faceRank[a.face] - faceRank[b.face]);
}

export function viewBoxFor(faces: RenderedFace[], padding: number): ViewBox {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const f of faces) {
    for (const p of f.points) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
  }
  if (!isFinite(minX)) return { x: 0, y: 0, w: padding * 2, h: padding * 2 };
  return { x: minX - padding, y: minY - padding, w: maxX - minX + padding * 2, h: maxY - minY + padding * 2 };
}

interface PathFace {
  points: Vec2[];
  fill: string;
  depth: number;
  opacity?: number;
  hidden?: boolean;
  annotate?: { face: string; voxel: string };
}

function annotateAttrs(a: PathFace['annotate']): string[] {
  if (!a) return [];
  return [`data-face="${a.face}"`, `data-voxel="${a.voxel}"`];
}

function opacityAttr(opacity: number | undefined, precision: number): string[] {
  if (opacity === undefined || opacity >= 1) return [];
  return [`opacity="${fmt(opacity, precision)}"`];
}

/**
 * Assemble an SVG document. In `filled` mode, when projected faces do not occlude
 * each other (the Constructive mark, planar alphabet glyphs, etc.), opaque fills
 * are emitted in a stroke-less layer underneath a fill-less stroke layer so shared
 * edges stay crisp. When faces do occlude (e.g. animated cubes that overlap), each
 * face keeps fill+stroke together in painter's order so nearer fills correctly
 * cover farther strokes.
 */
function assembleSvg(
  faces: PathFace[],
  vb: ViewBox,
  o: Required<Omit<RenderOptions, 'colors' | 'background'>> & { background?: string },
): string {
  const p = o.precision;
  const bg = o.background
    ? `  <rect x="${fmt(vb.x, p)}" y="${fmt(vb.y, p)}" width="${fmt(vb.w, p)}" height="${fmt(vb.h, p)}" fill="${o.background}"/>\n`
    : '';

  const open =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${[vb.x, vb.y, vb.w, vb.h].map((n) => fmt(n, p)).join(' ')}" ` +
    `width="${fmt(vb.w, p)}" height="${fmt(vb.h, p)}">\n` +
    bg;

  const strokeGroupAttrs =
    `stroke="${o.stroke}" stroke-width="${o.strokeWidth}" stroke-linejoin="${o.strokeLinejoin}" stroke-linecap="round"`;

  if (o.mode === 'filled' || o.mode === 'mask') {
    const hoistStrokes = !projectedFacesOcclude(faces);

    if (hoistStrokes) {
      const fillPaths = faces
        .filter((f) => f.fill !== 'none')
        .map((f) => {
          const attrs = [`d="${pathFor(f.points, p)}"`, `fill="${f.fill}"`, ...opacityAttr(f.opacity, p), ...annotateAttrs(f.annotate)];
          return `    <path ${attrs.join(' ')}/>`;
        });
      const strokePaths = faces.map((f) => {
        const attrs = [`d="${pathFor(f.points, p)}"`, ...opacityAttr(f.opacity, p), ...annotateAttrs(f.annotate)];
        return `    <path ${attrs.join(' ')}/>`;
      });
      const fillGroup = fillPaths.length > 0 ? `  <g stroke="none">\n` + fillPaths.join('\n') + `\n  </g>\n` : '';
      return (
        open +
        fillGroup +
        `  <g fill="none" ${strokeGroupAttrs}>\n` +
        strokePaths.join('\n') +
        `\n  </g>\n</svg>\n`
      );
    }

    const paths = faces.map((f) => {
      const attrs = [
        `d="${pathFor(f.points, p)}"`,
        `fill="${f.fill}"`,
        ...opacityAttr(f.opacity, p),
        ...annotateAttrs(f.annotate),
      ];
      return `    <path ${attrs.join(' ')}/>`;
    });
    return open + `  <g ${strokeGroupAttrs}>\n` + paths.join('\n') + `\n  </g>\n</svg>\n`;
  }

  // outline / wireframe: strokes only
  const paths = faces.map((f) => {
    const attrs = [
      `d="${pathFor(f.points, p)}"`,
      'fill="none"',
      ...(f.hidden ? [`opacity="${o.hiddenOpacity}"`] : opacityAttr(f.opacity, p)),
      ...annotateAttrs(f.annotate),
    ];
    return `    <path ${attrs.join(' ')}/>`;
  });
  return open + `  <g ${strokeGroupAttrs}>\n` + paths.join('\n') + `\n  </g>\n</svg>\n`;
}

/** Render a voxel model to an SVG document string. */
export function renderSvg(model: VoxelModel, opts: RenderOptions = {}): RenderResult {
  const o = { ...DEFAULTS, ...opts };
  const faces = projectFaces(model, opts);
  const vb = viewBoxFor(faces, o.padding + o.strokeWidth / 2);

  const pathFaces: PathFace[] = faces.map((f) => ({
    points: f.points,
    fill: o.mode === 'filled' ? f.fill : o.mode === 'mask' && f.face === '+x' ? f.fill : 'none',
    depth: f.depth,
    hidden: o.mode === 'wireframe' && !isVisibleFace(f.face),
    annotate: o.annotate ? { face: f.face, voxel: `${f.voxel.x},${f.voxel.y},${f.voxel.z}` } : undefined,
  }));

  return { svg: assembleSvg(pathFaces, vb, o), viewBox: vb, faces };
}

export interface TargetBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FitOptions extends Omit<RenderOptions, 'size' | 'padding'> {
  /** Margin inside the target box in target units. Defaults to 0. */
  margin?: number;
  /** Stroke width as a fraction of cube edge length when `strokeWidth` is omitted. Defaults to 1/12. */
  strokeRatio?: number;
}

export interface FittedResult {
  /** Inner SVG markup (`<g>` elements) positioned inside `box`. */
  inner: string;
  /** Complete standalone `<svg>` wrapping `inner` with `viewBox="0 0 width height"`. */
  svg: string;
  size: number;
  strokeWidth: number;
}

/**
 * Project a voxel model so it fits centered inside `box`, returning both the
 * standalone `<svg>` and the inner `<g>` markup for composing lockups/icons.
 */
export function renderSvgFitted(model: VoxelModel, box: TargetBox, opts: FitOptions = {}): FittedResult {
  const margin = opts.margin ?? 0;
  const strokeRatio = opts.strokeRatio ?? 1 / 12;
  const unitFaces = projectFaces(model, { ...opts, size: 1 });
  const unitVb = viewBoxFor(unitFaces, 0);
  const availW = box.width - margin * 2;
  const availH = box.height - margin * 2;
  if (!(availW > 0) || !(availH > 0)) {
    throw new Error(`target box (${box.width}x${box.height}) leaves no room after margin ${margin}`);
  }
  const hasExplicitStroke = opts.strokeWidth !== undefined;
  const explicitStroke = opts.strokeWidth ?? 0;
  const s = hasExplicitStroke
    ? Math.min((availW - explicitStroke) / unitVb.w, (availH - explicitStroke) / unitVb.h)
    : Math.min(availW / (unitVb.w + strokeRatio), availH / (unitVb.h + strokeRatio));
  if (s <= 0) {
    throw new Error(`strokeWidth ${explicitStroke} exceeds available target box (${availW}x${availH})`);
  }
  const strokeWidth = hasExplicitStroke ? explicitStroke : s * strokeRatio;
  const p = opts.precision ?? DEFAULTS.precision;
  const roundedStroke = Number(fmt(strokeWidth, p));
  const o = {
    ...DEFAULTS,
    ...opts,
    size: s,
    padding: 0,
    strokeWidth: roundedStroke,
  };

  const cx = unitVb.x + unitVb.w / 2;
  const cy = unitVb.y + unitVb.h / 2;
  const tx = box.x + box.width / 2 - cx * s;
  const ty = box.y + box.height / 2 - cy * s;

  const faces = projectFaces(model, { ...opts, size: s }).map((f) => ({
    ...f,
    points: f.points.map((pt) => ({ x: pt.x + tx, y: pt.y + ty })),
  }));

  const pathFaces: PathFace[] = faces.map((f) => ({
    points: f.points,
    fill: o.mode === 'filled' ? f.fill : o.mode === 'mask' && f.face === '+x' ? f.fill : 'none',
    depth: f.depth,
    hidden: o.mode === 'wireframe' && !isVisibleFace(f.face),
    annotate: o.annotate ? { face: f.face, voxel: `${f.voxel.x},${f.voxel.y},${f.voxel.z}` } : undefined,
  }));

  const vb: ViewBox = { x: box.x, y: box.y, w: box.width, h: box.height };
  const svg = assembleSvg(pathFaces, vb, o);
  const inner = svg
    .replace(/^<svg[^>]*>\n/, '')
    .replace(/\n<\/svg>\n?$/, '');

  return { inner, svg, size: s, strokeWidth: roundedStroke };
}


// ---------------------------------------------------------------------------
// animation frames

/** Per-voxel transform for a single frame (structurally the same as brand-motion's VoxelState). */
export interface VoxelTransform {
  offset: Vec3;
  scale: number;
  opacity: number;
  /** Rotation about the vertical axis through the cube center, radians. */
  spin: number;
}

export interface FrameOptions extends RenderOptions {
  /** Fixed viewBox so a sequence of frames does not jitter. Defaults to the frame's own bounds. */
  viewBox?: ViewBox;
}

const isRest = (t: VoxelTransform): boolean => t.offset.x === 0 && t.offset.y === 0 && t.offset.z === 0 && t.scale === 1 && t.spin === 0;

/** Apply a transform to a world point about a cube center. */
function transformPoint(p: Vec3, c: Vec3, t: VoxelTransform): Vec3 {
  const rx = (p.x - c.x) * t.scale;
  const ry = (p.y - c.y) * t.scale;
  const rz = (p.z - c.z) * t.scale;
  const cos = Math.cos(t.spin);
  const sin = Math.sin(t.spin);
  return {
    x: c.x + rx * cos - ry * sin + t.offset.x,
    y: c.y + rx * sin + ry * cos + t.offset.y,
    z: c.z + rz + t.offset.z,
  };
}

/**
 * Render one frame of an animation: every voxel displaced by its transform.
 * Faces shared between two cubes are only culled while both cubes are at rest,
 * so pieces reveal their inner faces as they separate.
 */
export function renderFrame(model: VoxelModel, transforms: VoxelTransform[], opts: FrameOptions = {}): RenderResult {
  const o = { ...DEFAULTS, ...opts };
  const colors: FaceColors = { ...colorways.light, ...opts.colors };
  const key = (v: Vec3) => `${v.x},${v.y},${v.z}`;
  const rest = new Set(model.voxels.map((v, i) => (isRest(transforms[i] ?? AT_REST_T) ? key(v) : '')).filter(Boolean));

  type Frameface = RenderedFace & { opacity: number; index: number };
  const faces: Frameface[] = [];
  model.voxels.forEach((voxel, i) => {
    const t = transforms[i] ?? AT_REST_T;
    const c = { x: voxel.x + 0.5, y: voxel.y + 0.5, z: voxel.z + 0.5 };
    for (const face of ALL_FACES) {
      if (o.mode !== 'wireframe' && !isVisibleFace(face)) continue;
      if (isRest(t)) {
        const n = FACE_NORMALS[face];
        if (rest.has(key({ x: voxel.x + n.x, y: voxel.y + n.y, z: voxel.z + n.z }))) continue;
      }
      const corners = faceCorners(voxel, face).map((q) => transformPoint(q, c, t));
      faces.push({
        voxel,
        face,
        points: corners.map((q) => project(q, o.size)),
        fill: isVisibleFace(face) ? colors[FACE_LABEL[face]] : 'none',
        depth: depth(transformPoint(c, c, t)),
        opacity: t.opacity,
        index: i,
      });
    }
  });
  const faceRank: Record<FaceId, number> = { '-x': 0, '-y': 0, '-z': 0, '+y': 1, '+x': 1, '+z': 2 };
  faces.sort((a, b) => a.depth - b.depth || faceRank[a.face] - faceRank[b.face]);

  const vb = opts.viewBox ?? viewBoxFor(faces, o.padding + o.strokeWidth / 2);
  const pathFaces: PathFace[] = faces.map((f) => ({
    points: f.points,
    fill: o.mode === 'filled' ? f.fill : o.mode === 'mask' && f.face === '+x' ? f.fill : 'none',
    depth: f.depth,
    opacity: f.opacity,
    hidden: o.mode === 'wireframe' && !isVisibleFace(f.face),
    annotate: o.annotate ? { face: f.face, voxel: `${f.index}` } : undefined,
  }));

  return { svg: assembleSvg(pathFaces, vb, o), viewBox: vb, faces };
}

const AT_REST_T: VoxelTransform = { offset: { x: 0, y: 0, z: 0 }, scale: 1, opacity: 1, spin: 0 };
const ALL_FACES: readonly FaceId[] = ['-x', '-y', '-z', '+y', '+x', '+z'];

/** ViewBox that contains a whole world-space box, for fixed-frame sequences. */
export function viewBoxForBounds(b: { min: Vec3; max: Vec3 }, opts: RenderOptions = {}): ViewBox {
  const o = { ...DEFAULTS, ...opts };
  const pts: Vec2[] = [];
  for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) pts.push(project({ x, y, z }, o.size));
  return viewBoxFor([{ voxel: { x: 0, y: 0, z: 0 }, face: '+z', points: pts, fill: 'none', depth: 0 }], o.padding + o.strokeWidth / 2);
}
