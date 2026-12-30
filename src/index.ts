/**
 * Pulli-kolam generator (pure TS: no DOM, no Angular, no clock).
 *
 * The model is Gerdes' mirror curve, the formal description of a sikku kolam:
 *  - Pullis (dots) sit on a cols x rows grid. In "half units" dot (i, j) is at (2i+1, 2j+1).
 *  - The line runs diagonally through the *nodes*: integer points with x+y odd, i.e. the midpoint
 *    between two neighbouring dots (interior) or between a dot and the border.
 *  - At each interior node the line either crosses straight on, or meets a two-sided mirror that
 *    separates the two dots and bends it back around its own dot. The border is all mirrors
 *    (or, with `wrap`, the grid is a torus so the pattern tiles).
 *  - Each step between two nodes is drawn as a quarter circle round the one dot at a corner of
 *    that step's unit square. Consecutive steps share a tangent, so loops are smooth, and an
 *    isolated dot becomes a full circle: the classic kolam line that curls round every pulli.
 *  - A diamond grid leaves out the corner dots. The nodes on its stepped edge are border mirrors, so
 *    the line stays inside the diamond. A frame grid leaves out the middle in the same way.
 *  - A staggered grid is the same lattice turned by 45 degrees: rows of dots offset by half a step, each
 *    dot next to the ones diagonally above and below it. Everything up to the drawing works on the
 *    unturned lattice; `Board.place` turns the result. Hexagons and triangles are cut from it.
 */
import { strokesOf, type KolamStroke } from './strokes.js';

export type { KolamMark, KolamStroke } from './strokes.js';

/** d4 = all eight, d2 = left/right and top/bottom, d1 = left/right only; r4 and r2 look the same after a quarter or half turn, without being mirrored. */
export type KolamSymmetry = 'd4' | 'd2' | 'd1' | 'r4' | 'r2' | 'none';

/**
 * square = every dot of cols x rows; diamond = rows that grow to the middle and shrink again (1-3-5-3-1);
 * staggered = rows of cols and cols - 1 dots in turn, offset by half a step; frame = only the outer dots;
 * circle, cross, star (a diamond over a square) and heart = that shape cut from cols x rows;
 * hexagon = offset rows that grow to cols dots and shrink again (3-4-5-4-3); triangle = offset rows that grow to cols (1-2-3-4-5).
 */
export type KolamGrid = 'square' | 'diamond' | 'staggered' | 'frame' | 'circle' | 'cross' | 'star' | 'heart' | 'hexagon' | 'triangle';

/**
 * How the mirrors are laid out. scatter = anywhere, then nudged towards fewer loops; rings = walls on squares round
 * the centre; diamonds = walls on diamonds round the centre; lattice = a small motif that repeats.
 */
export type KolamPattern = 'scatter' | 'rings' | 'diamonds' | 'lattice';

/** round = smooth turns; pointed = every turn comes to a tip; double = two parallel lines; chalk = round, with a rough powdery edge. */
export type KolamLine = 'round' | 'pointed' | 'double' | 'chalk';

export interface KolamOptions {
  cols: number;
  rows: number;
  /** Any string or number; the same seed always gives the same kolam. */
  seed: string | number;
  /**
   * d4 = square medallion (needs cols === rows), d2 = mirrored left/right and top/bottom, d1 = left/right only.
   * r4 (needs cols === rows) and r2 turn instead of mirroring, like a pinwheel.
   * Where the dots do not allow a symmetry it is lowered: a staggered grid allows d2 with an odd number of rows
   * and d1 with an even one, a heart or triangle d1.
   */
  symmetry?: KolamSymmetry;
  /** Probability that an interior node holds a mirror (0..1). Low = long weaving lines, high = more rings. */
  density?: number;
  /** Torus mode: the edges wrap so the result tiles seamlessly (background texture). */
  wrap?: boolean;
  /** Distance between neighbouring dots in output units. */
  spacing?: number;
  /** Hill-climb passes spent merging loops towards a single line. 0 = keep the random layout. */
  passes?: number;
  /** Which dots of the cols x rows box exist. Ignored (square) with `wrap`. Default square. */
  grid?: KolamGrid;
  /** How many rings of dots a `frame` grid keeps. Default 1. */
  thickness?: number;
  /** How the mirrors are laid out. Default scatter. Ignored with `wrap`. */
  pattern?: KolamPattern;
  /** How the line is drawn. It never changes the design. Default round. With `wrap`, chalk is drawn round. */
  line?: KolamLine;
  /** Turn in true quarter circles, as a hand does, instead of hugging the corners. It never changes the design. Default false. Pointed turns stay pointed. */
  rounded?: boolean;
  /**
   * Always end with one closed line. The symmetry is kept if the search finds a single line with it;
   * otherwise it is relaxed (d4 to d2, then a few single mirrors). See `Kolam.symmetry` for the outcome.
   */
  singleLine?: boolean;
}

export interface KolamDot { x: number; y: number; /** 0..1, distance from the centre (for staggered entry). */ order: number }

export interface Kolam {
  width: number;
  height: number;
  dots: KolamDot[];
  /** One SVG path per closed loop (wrap mode: one path of loose arcs, see `tile`). */
  loops: string[];
  /** The paths to stroke, in the order of `loops`: the same paths, or two side by side per loop for a double line. */
  strands: string[];
  /** Length of each loop in output units. */
  lengths: number[];
  /** Mirror state per interior node, keyed "x,y" in half units: dot (i, j) is at (2i+1, 2j+1). `kolamNodes` gives their places. */
  mirrors: Map<string, boolean>;
  /** The dot grid this was drawn on. */
  cols: number;
  rows: number;
  grid: KolamGrid;
  /** Rings of dots in a frame; 0 on every other grid. */
  thickness: number;
  line: KolamLine;
  /** Whether the turns are true quarter circles. */
  rounded: boolean;
  spacing: number;
  /** True when the whole kolam is one closed line (wrap mode: one loop on the torus). */
  singleLine: boolean;
  /** The symmetry the mirrors really have, which can be more or less than was asked for. `none` in wrap mode. */
  symmetry: KolamSymmetry;
}

/** FNV-1a: a stable 32-bit hash for string seeds. */
export function hashSeed(seed: string | number): number {
  const s = String(seed);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: tiny, fast, good enough for pattern choices. */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mod = (v: number, m: number) => ((v % m) + m) % m;
const isOdd = (v: number) => mod(v, 2) === 1;
type Pair = readonly [number, number];
const DIRS: ReadonlyArray<Pair> = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

/** All interior nodes (half units). In wrap mode the border nodes are interior too. */
function interiorNodes(W: number, H: number, wrap: boolean): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const x0 = wrap ? 0 : 1, y0 = wrap ? 0 : 1;
  const x1 = W - 1, y1 = H - 1;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) if (mod(x + y, 2) === 1) out.push([x, y]);
  }
  return out;
}

/** Whether dot (i, j) belongs to the diamond inscribed in cols x rows. The middle row and column are always full. */
function inDiamond(i: number, j: number, cols: number, rows: number): boolean {
  const a = Math.abs(2 * i + 1 - cols), b = Math.abs(2 * j + 1 - rows);
  return a <= 1 || b <= 1 || a * rows + b * cols <= cols * rows;
}

/** Grids on the lattice turned by 45 degrees. */
const isTurned = (grid: KolamGrid): boolean => grid === 'staggered' || grid === 'hexagon' || grid === 'triangle';

/** Whether dot (i, j) of the cols x rows box belongs to a shape cut from the square lattice. */
function inShape(grid: KolamGrid, i: number, j: number, cols: number, rows: number): boolean {
  const a = Math.abs(2 * i + 1 - cols), b = Math.abs(2 * j + 1 - rows);
  switch (grid) {
    case 'diamond': return inDiamond(i, j, cols, rows);
    case 'circle': return (a / cols) ** 2 + (b / rows) ** 2 <= 1;
    case 'cross': return a <= Math.max(1, cols / 3) || b <= Math.max(1, rows / 3);
    case 'star': return inDiamond(i, j, cols, rows) || (a <= 0.7 * cols && b <= 0.7 * rows);
    case 'heart': {
      const lobe = Math.max(1, Math.min(Math.round(rows * 0.2), Math.ceil(cols / 4) - 1));
      // The top rows: a notch in the middle, and rounded shoulders. Then a taper down to the point.
      if (j < lobe) return a > 2 * (lobe - j) - 1 && a <= cols - 1 - 2 * (lobe - j);
      return a <= Math.max(1, 2 * (rows - 1 - j) * Math.max(1, cols / rows));
    }
    default: return true;
  }
}

/** The fixed part of a grid: which nodes can hold a mirror, and what is closed off. */
interface Board {
  cols: number;
  rows: number;
  /** Size of the lattice in half units. */
  W: number;
  H: number;
  wrap: boolean;
  grid: KolamGrid;
  thickness: number;
  /** Whether the lattice is drawn turned by 45 degrees, and then 1 when its first row is an offset one. */
  turned: boolean;
  shift: number;
  /** Nodes between two existing dots, in reading order of the lattice. */
  nodes: Array<[number, number]>;
  /** Every node a line can pass, border included, in the order loops are looked for. */
  starts: Pair[];
  /** 1 = the unit square belongs to a missing dot (indexed by its top-left corner). */
  closed: Uint8Array;
  /** 1 = a permanent mirror on the edge of the dots. */
  walls: Layout;
  /** Whether the lattice has a dot at (i, j). */
  has: (i: number, j: number) => boolean;
  /** Size of the drawing, and where a lattice point lands on it, in half units. */
  size: Pair;
  place: (x: number, y: number) => Pair;
  /** Reflections of the lattice as seen on the drawing; null where the dots do not allow one. */
  flips: { leftRight: Flip; topBottom: Flip | null; diagonal: Flip | null };
}
type Flip = (x: number, y: number) => Pair;

function makeBoard(cols: number, rows: number, asked: KolamGrid, wrap: boolean, rings = 1): Board {
  // Staggered dots only touch diagonally, so a single row or column would fall apart into loose dots.
  // A heart needs room for its two lobes.
  const small = (isTurned(asked) && (cols < 2 || rows < 2)) || (asked === 'heart' && (cols < 5 || rows < 4));
  const grid = wrap || small ? 'square' : asked;
  // The slopes of a hexagon or triangle lose a dot in every row, so it cannot have more rows than this.
  if (grid === 'hexagon') rows = Math.min(rows, 2 * cols - 1);
  if (grid === 'triangle') rows = Math.min(rows, cols);
  /** The widest row of a hexagon or triangle. */
  const widest = grid === 'hexagon' ? Math.floor(rows / 2) : rows - 1;
  const thickness = grid === 'frame' ? Math.min(Math.ceil(Math.min(cols, rows) / 2), Math.max(1, Math.floor(rings) || 1)) : 0;
  const turned = isTurned(grid);
  const shift = grid === 'hexagon' || grid === 'triangle' ? widest % 2 : 0;
  const n = cols + (shift ? Math.ceil((rows - 1) / 2) + 1 : Math.floor((rows - 1) / 2) + (grid === 'staggered' ? 0 : (rows + 1) % 2));
  const W = 2 * (turned ? n : cols), H = 2 * (turned ? n : rows), stride = W + 1;
  const has = (i: number, j: number): boolean => {
    if (grid === 'frame') return Math.min(i, j, cols - 1 - i, rows - 1 - j) < thickness;
    if (!turned) return inShape(grid, i, j, cols, rows);
    const x = i - j + cols - 1, y = i + j - cols + 1 - shift; // half steps across, rows down
    if (y < 0 || y >= rows) return false;
    return grid === 'staggered' ? x >= 0 && x <= 2 * cols - 2 : Math.abs(x - cols + 1) <= cols - 1 - Math.abs(y - widest);
  };
  const closed = new Uint8Array(stride * (H + 1));
  const walls: Layout = new Uint8Array(stride * (H + 1));
  let nodes = interiorNodes(W, H, wrap);
  if (grid !== 'square') {
    const dot = (x: number, y: number) => has((x - 1) / 2, (y - 1) / 2);
    for (let y = 1; y < H; y += 2) {
      for (let x = 1; x < W; x += 2) {
        if (!dot(x, y)) for (const sq of [0, 1, stride, stride + 1]) closed[(y - 1) * stride + x - 1 + sq] = 1;
      }
    }
    nodes = nodes.filter(([x, y]) => {
      const [p, q] = isOdd(x) ? [dot(x, y - 1), dot(x, y + 1)] : [dot(x - 1, y), dot(x + 1, y)];
      if (p !== q) walls[y * stride + x] = 1;
      return p && q;
    });
  }
  const starts: Pair[] = [];
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && closed[y * stride + x] === 0;
  for (let y = 0; y <= (wrap ? H - 1 : H); y++) {
    for (let x = 1 - (y % 2); x <= (wrap ? W - 1 : W); x += 2) {
      if (wrap || open(x - 1, y - 1) || open(x, y - 1) || open(x - 1, y) || open(x, y)) starts.push([x, y]);
    }
  }
  // Hearts and triangles have a top and a bottom.
  const upright = grid === 'heart' || grid === 'triangle' || (turned && rows % 2 === 0);
  return {
    cols, rows, W, H, wrap, grid, thickness, turned, shift, nodes, starts, closed, walls, has,
    size: turned ? [2 * cols * Math.SQRT2, (rows + 1) * Math.SQRT2] : [W, H],
    place: turned ? (x, y) => [((x - y) / 2 + cols) * Math.SQRT2, ((x + y) / 2 - cols + 1 - shift) * Math.SQRT2] : (x, y) => [x, y],
    flips: turned
      ? { leftRight: (x, y) => [y, x], topBottom: upright ? null : (x, y) => [W - y, W - x], diagonal: null }
      : { leftRight: (x, y) => [W - x, y], topBottom: upright ? null : (x, y) => [x, H - y], diagonal: W === H && !upright ? (x, y) => [y, x] : null },
  };
}

/** The closest symmetry to the requested one that the grid allows. */
function allowed({ wrap, flips }: Board, symmetry: KolamSymmetry): KolamSymmetry {
  if (wrap) return 'none';
  if (symmetry === 'r4' && !flips.diagonal) symmetry = 'r2';
  if (symmetry === 'r2') return flips.topBottom ? 'r2' : 'none';
  if (symmetry === 'd4' && !flips.diagonal) symmetry = 'd2';
  return symmetry === 'd2' && !flips.topBottom ? 'd1' : symmetry;
}

/** The half and quarter turn, each made of two reflections; null where the dots do not allow it. */
function turnsOf({ leftRight, topBottom, diagonal }: Board['flips']): { half: Flip | null; quarter: Flip | null } {
  const then = (f: Flip | null): Flip | null => f && ((x, y) => leftRight(...f(x, y)));
  return { half: then(topBottom), quarter: then(diagonal) };
}

/** Every place a node goes under a symmetry, itself included (with repeats). */
function images(board: Board, x: number, y: number, symmetry: KolamSymmetry): Pair[] {
  const sym = allowed(board, symmetry), { leftRight, topBottom, diagonal } = board.flips;
  let pts: Pair[] = [[x, y]];
  const add = (f: Flip | null) => { if (f) pts = [...pts, ...pts.map(([a, b]) => f(a, b))]; };
  if (sym === 'r2' || sym === 'r4') {
    const { half, quarter } = turnsOf(board.flips);
    add(half);
    if (sym === 'r4') add(quarter);
    return pts;
  }
  if (sym !== 'none') add(leftRight);
  if (sym === 'd2' || sym === 'd4') add(topBottom);
  if (sym === 'd4') add(diagonal);
  return pts;
}

/** Mirror layouts are flat arrays indexed by node: y * (W + 1) + x. */
type Layout = Uint8Array;

/** The node groups (orbits) that must flip together to keep a symmetry. */
function orbitsOf(board: Board, symmetry: KolamSymmetry): number[][] {
  const orbits = new Map<number, number[]>();
  const index = (p: Pair) => p[1] * (board.W + 1) + p[0];
  for (const [x, y] of board.nodes) {
    const k = Math.min(...images(board, x, y, symmetry).map(index));
    const group = orbits.get(k);
    if (group) group.push(index([x, y]));
    else orbits.set(k, [index([x, y])]);
  }
  return [...orbits.values()];
}

interface Step { ax: number; ay: number; bx: number; by: number }

/**
 * Follow the line from every unvisited (node, heading) until each loop closes.
 * With `collect` false it only counts loops (the search calls this hundreds of times).
 * `labels`, when given, receives the loop number of every unit square.
 */
function traceLoops({ W, H, wrap, closed, starts }: Board, mirrors: Layout, collect = true, labels?: Int32Array): Step[][] {
  const stride = W + 1;
  // Each step is the diagonal of exactly one unit square, so a square index marks it visited.
  const visited = closed.slice();
  const square = (ax: number, ay: number, bx: number, by: number) => {
    let sx = Math.min(ax, bx), sy = Math.min(ay, by);
    if (wrap) { sx = mod(sx, W); sy = mod(sy, H); }
    return sy * stride + sx;
  };
  const inside = (x: number, y: number) => wrap || (x >= 0 && x <= W && y >= 0 && y <= H);
  const max = 4 * stride * (H + 1) + 8;
  const loops: Step[][] = [];
  for (const [x, y] of starts) {
    for (const [dx0, dy0] of DIRS) {
      if (!inside(x + dx0, y + dy0) || visited[square(x, y, x + dx0, y + dy0)]) continue;
      const loop: Step[] = [];
      let cx = x, cy = y, dx = dx0, dy = dy0, n = 0;
      // The dynamics is a permutation of (node, heading), so it always comes back to the start.
      // Wrap mode: each step starts on a node inside the tile and may end one step outside it.
      do {
        const nx = cx + dx, ny = cy + dy;
        const sq = square(cx, cy, nx, ny);
        visited[sq] = 1;
        if (labels) labels[sq] = loops.length;
        if (collect) loop.push({ ax: cx, ay: cy, bx: nx, by: ny });
        cx = wrap ? mod(nx, W) : nx;
        cy = wrap ? mod(ny, H) : ny;
        // Turn at the node: the border is all mirrors; an even-x node sits between a left and a
        // right dot, so its mirror stands vertical (flip dx), else it lies flat (flip dy).
        const mirror = (!wrap && (cx === 0 || cx === W || cy === 0 || cy === H)) || mirrors[cy * stride + cx] === 1;
        if (mirror) { if (isOdd(cx)) dy = -dy; else dx = -dx; }
      } while (!(cx === x && cy === y && dx === dx0 && dy === dy0) && ++n < max);
      loops.push(loop);
    }
  }
  return loops;
}

const fmt = (v: number) => (Math.round(v * 100) / 100).toString();

/** How hard a turn hugs its node: 0 = cut the corner, 1 = run into the node. */
const BEND = 0.82;
/** The bend that makes a turn a quarter circle round its pulli: 4/3 (sqrt(2) - 1). */
const CIRCLE = 0.5523;

/** How a line is drawn: where points land, how its turns look, and how far it runs beside the true line. */
interface Pen {
  put: (x: number, y: number) => string;
  bend: number;
  pointed: boolean;
  /** Sideways shift in half units: 0, or plus and minus for the two strands of a double line. */
  side: number;
}

/** Half the gap between the strands of a double line, in half units. */
const DOUBLE_SHIFT = 0.16;

function penFor(board: Board, u: number, line: KolamLine, rounded: boolean, side = 0): Pen {
  const { place } = board;
  return {
    put: (x, y) => { const [px, py] = place(x, y); return `${fmt(px * u)} ${fmt(py * u)}`; },
    // The outer strand of a double line needs room at the mirrors, where two turns meet back to back.
    bend: rounded ? CIRCLE : line === 'double' ? 0.55 : BEND,
    pointed: line === 'pointed',
    side,
  };
}

/**
 * The stretch of line through one node: from the middle of the step arriving there to the middle
 * of the step leaving it. Crossing straight on it is a diagonal line (the X between two pullis);
 * meeting a mirror it is a rounded U-turn that hugs the pulli behind the mirror.
 * Path points are always step midpoints, which sit between dots, so the line never touches a pulli.
 */
function through(nx: number, ny: number, din: Pair, dout: Pair, pen: Pen, move: boolean): string {
  const { put, bend, side } = pen;
  const s = side * Math.SQRT1_2; // the steps are diagonals, sqrt(2) long
  const m0x = nx - din[0] / 2 - s * din[1], m0y = ny - din[1] / 2 + s * din[0];
  const m1x = nx + dout[0] / 2 - s * dout[1], m1y = ny + dout[1] / 2 + s * dout[0];
  const head = move ? `M${put(m0x, m0y)}` : '';
  if (din[0] === dout[0] && din[1] === dout[1]) return `${head}L${put(m1x, m1y)}`;
  // Where the two shifted straights would meet (the node itself when there is no shift).
  const tx = nx - s * (din[1] + dout[1]), ty = ny + s * (din[0] + dout[0]);
  if (pen.pointed) {
    // Two mirrored curves that swing in and rise to a tip on the line from the pulli to the node.
    const mx = (m0x + m1x) / 2, my = (m0y + m1y) / 2, ax = tx - mx, ay = ty - my;
    const tip = put(mx + 0.72 * ax, my + 0.72 * ay);
    const near = (x: number, y: number) => put(mx + 0.4 * ax + 0.22 * (x - mx), my + 0.4 * ay + 0.22 * (y - my));
    const out = (x: number, y: number) => put(x + 0.4 * (tx - x), y + 0.4 * (ty - y));
    return `${head}C${out(m0x, m0y)} ${near(m0x, m0y)} ${tip}C${near(m1x, m1y)} ${out(m1x, m1y)} ${put(m1x, m1y)}`;
  }
  const c1x = m0x + bend * (tx - m0x), c1y = m0y + bend * (ty - m0y);
  const c2x = m1x + bend * (tx - m1x), c2y = m1y + bend * (ty - m1y);
  return `${head}C${put(c1x, c1y)} ${put(c2x, c2y)} ${put(m1x, m1y)}`;
}

const dir = (s: Step) => [s.bx - s.ax, s.by - s.ay] as const;

function loopPath(loop: Step[], pen: Pen): string {
  return loop.map((s, i) => through(s.bx, s.by, dir(s), dir(loop[(i + 1) % loop.length]), pen, i === 0)).join('') + 'Z';
}

/** Wrap mode: each node's stretch on its own, plus copies shifted by a period where it spills over an edge. */
function tilePath(loops: Step[][], pen: Pen, W: number, H: number): string {
  const parts: string[] = [];
  const copies = (v: number, P: number) => [0, ...(v - 0.5 < 0 ? [P] : []), ...(v + 0.5 > P ? [-P] : [])];
  for (const loop of loops) {
    loop.forEach((s, i) => {
      const nx = mod(s.bx, W), ny = mod(s.by, H);
      for (const sx of copies(nx, W)) for (const sy of copies(ny, H)) parts.push(through(nx + sx, ny + sy, dir(s), dir(loop[(i + 1) % loop.length]), pen, true));
    });
  }
  return parts.join('');
}

/**
 * Walk towards one closed loop (a true sikku kolam), changing `mirrors` in place; returns the loop count.
 * Moves flip a whole orbit of nodes (so the symmetry holds); a move is kept when it doesn't add
 * loops, so the walk can cross plateaus. The mirror share stays inside a band so it never
 * collapses into the plain diagonal lattice (no mirrors), which would look the same for every seed.
 */
function search(board: Board, mirrors: Layout, orbits: number[][], density: number, passes: number, rand: () => number): number {
  const count = () => traceLoops(board, mirrors, false).length;
  if (orbits.length === 0) return count();
  const total = orbits.reduce((n, g) => n + g.length, 0);
  let on = orbits.reduce((n, g) => n + g.reduce((m, i) => m + mirrors[i], 0), 0);
  const lo = Math.max(1, Math.round(total * Math.max(0.12, density * 0.5)));
  const hi = Math.round(total * Math.min(0.8, density * 1.6 + 0.1));
  const flip = (group: number[]) => { for (const i of group) { mirrors[i] ^= 1; on += mirrors[i] ? 1 : -1; } };
  const score = () => count() + (on < lo || on > hi ? 1000 : 0);
  let current = score();
  let best = { score: current, layout: mirrors.slice() };
  // Stop after a stretch with no new best: some symmetries (full d4) can't reach a single line.
  const moves = passes * Math.max(8, orbits.length) * 3;
  const patience = Math.max(48, orbits.length * 4);
  for (let i = 0, lastBest = 0; i < moves && best.score > 1 && i - lastBest < patience; i++) {
    const group = orbits[Math.floor(rand() * orbits.length)];
    flip(group);
    const s = score();
    if (s <= current) {
      current = s;
      if (s < best.score) { best = { score: s, layout: mirrors.slice() }; lastBest = i; }
    } else {
      flip(group);
    }
  }
  mirrors.set(best.layout);
  return count();
}

/**
 * Join every loop into one, changing `mirrors` in place. Two strands pass each node; when they belong
 * to different loops, flipping that node's mirror always splices the two loops together. The dots are
 * connected, so one pass over the nodes with a union-find (as in Kruskal's algorithm) leaves one loop.
 */
function joinLoops(board: Board, mirrors: Layout): void {
  const { W, H, nodes } = board, stride = W + 1;
  const labels = new Int32Array(stride * (H + 1));
  const parent = traceLoops(board, mirrors, false, labels).map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  let left = parent.length;
  // From the centre outwards, so the few odd mirrors sit in the busiest part of the design.
  const far = ([x, y]: [number, number]) => (x - W / 2) ** 2 + (y - H / 2) ** 2;
  for (const [x, y] of nodes.slice().sort((p, q) => far(p) - far(q))) {
    if (left === 1) return;
    // The four unit squares round the node hold its two strands.
    const roots = [[x - 1, y - 1], [x, y - 1], [x - 1, y], [x, y]].map(([sx, sy]) => find(labels[mod(sy, H) * stride + mod(sx, W)]));
    const other = roots.find((id) => id !== roots[0]);
    if (other === undefined) continue;
    mirrors[y * stride + x] ^= 1;
    parent[other] = roots[0];
    left--;
  }
}

/** Which walls stand in one sector of the kolam, and where they are open. */
interface Walls { at: Set<number>; gate: number; motif: Set<string> }

/**
 * A layout with an order the eye can follow: mirrors standing side by side make long walls, and the line weaves
 * freely between them. rings = walls on squares round the centre, diamonds = on diamonds; lattice has no
 * walls but a small motif that repeats. The seed picks the motif, or how far apart the walls stand and where they open. With more than one try, the layout with the fewest loops wins.
 */
function ordered(board: Board, orbits: number[][], symmetry: KolamSymmetry, pattern: KolamPattern, density: number, tries: number, rand: () => number): Layout {
  const { W, H, size, place, turned } = board, unit = turned ? Math.SQRT1_2 : 1;
  const chosen = (n: number) => Math.floor(rand() * n);
  /** Distances from the centre line: across and down in units, then the longer and the shorter. */
  const measure = (index: number) => {
    const x = index % (W + 1), [px, py] = place(x, Math.floor(index / (W + 1)));
    const dx = Math.round((px - size[0] / 2) / unit), dy = Math.round((py - size[1] / 2) / unit);
    const a = Math.abs(dx), b = Math.abs(dy);
    return { x, dx, dy, a, b, far: Math.max(a, b), near: Math.min(a, b) };
  };
  /** Where a mirror sits in the repeating motif, which is its own mirror image. */
  let period = 4;
  const placeInMotif = (index: number): string => {
    const { a, b } = measure(index), fold = (v: number) => Math.min(v % period, period - (v % period));
    return [fold(a), fold(b)].sort((p, q) => p - q).join();
  };
  let places = new Set<string>();
  const plan = (): Walls => {
    const at = new Set<number>(), motif = new Set<string>();
    const widest = Math.max(1, Math.min(4, Math.round(1 / Math.max(0.05, density))));
    for (let i = chosen(widest + 1); i <= W + H; i += 1 + chosen(widest)) at.add(i);
    if (pattern === 'lattice') {
      const left = [...places];
      for (let n = Math.max(1, Math.round(density * left.length)); n > 0 && left.length; n--) motif.add(left.splice(chosen(left.length), 1)[0]);
    }
    return { at, gate: chosen(4), motif };
  };
  const stands = (index: number, sectors: Map<string, Walls>): boolean => {
    const { x, dx, dy, a, b, far, near } = measure(index);
    // What may differ from place to place depends on the symmetry.
    const sector = [
      symmetry === 'd4' || symmetry === 'r4' ? 0 : Math.sign(a - b),
      symmetry[0] === 'd' ? 0 : Math.sign(dx) * Math.sign(dy) * Math.sign(a - b),
      symmetry === 'd1' || symmetry === 'none' ? Math.sign(dy) : 0,
      symmetry === 'none' ? Math.sign(dx) : 0,
    ].join();
    let walls = sectors.get(sector);
    if (!walls) sectors.set(sector, (walls = plan()));
    if (pattern === 'lattice') return walls.motif.has(placeInMotif(index));
    // On the unturned lattice only every other node on a square has its mirror along the side.
    if (pattern === 'rings' && !turned && (a >= b) !== (x % 2 === 0)) return false;
    const [value, along] = pattern === 'rings' ? [far, near] : [a + b, far - near];
    if (!walls.at.has(value >> 1)) return false;
    return walls.gate === 0 || (walls.gate === 1 ? along > 2 : along % (2 + 2 * walls.gate) > 1);
  };
  let best: Layout = board.walls.slice(), fewest = Infinity;
  if (density === 0) return best;
  // Now and then the walls all fall outside the dots, which leaves the plain weave: then draw again.
  for (let i = 0, plain = 0; i < tries + plain && fewest > 1; i++) {
    const layout = board.walls.slice(), sectors = new Map<string, Walls>();
    period = 4 + 2 * chosen(3);
    places = new Set(orbits.map((group) => placeInMotif(group[0])));
    for (const group of orbits) if (stands(group[0], sectors)) for (const index of group) layout[index] = 1;
    if (plain < 10 && orbits.length && !orbits.some(([index]) => layout[index])) { plain++; continue; }
    const loops = tries > 1 ? traceLoops(board, layout, false).length : 1;
    if (loops < fewest) { fewest = loops; best = layout; }
  }
  return best;
}

/** The highest symmetry the mirror layout has. */
function symmetryOf({ W, wrap, nodes, flips }: Board, mirrors: Layout): KolamSymmetry {
  if (wrap) return 'none';
  const keeps = (f: Flip | null) => f !== null && nodes.every(([x, y]) => {
    const [a, b] = f(x, y);
    return mirrors[y * (W + 1) + x] === mirrors[b * (W + 1) + a];
  });
  if (!keeps(flips.leftRight)) {
    const { half, quarter } = turnsOf(flips);
    return keeps(quarter) ? 'r4' : keeps(half) ? 'r2' : 'none';
  }
  if (!keeps(flips.topBottom)) return 'd1';
  return keeps(flips.diagonal) ? 'd4' : 'd2';
}

/** Every dot of the board as lattice (i, j), row by row as drawn. */
function dotsOf({ cols, rows, turned, shift, has }: Board): Pair[] {
  const out: Pair[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // Staggered: column c of row r sits 2c (+1 in odd rows) half steps across.
      const row = r + shift, x = 2 * c + (row % 2);
      const dot: Pair = turned ? [(x + row) / 2, (row - x) / 2 + cols - 1] : [c, r];
      if (has(dot[0], dot[1])) out.push(dot);
    }
  }
  return out;
}

/** Trace a finished mirror layout and turn it into paths and dots. */
function build(board: Board, mirrors: Layout, spacing: number, asked: KolamLine = 'round', rounded = false): Kolam {
  const { cols, rows, W, H, wrap, grid, thickness, turned, nodes, size, place } = board;
  const u = spacing / 2;
  // The roughening filter for chalk would not match up across the edges of a tile.
  const line = wrap && asked === 'chalk' ? 'round' : asked;
  const loops = traceLoops(board, mirrors);
  const cxm = cols / 2, cym = rows / 2, maxD = Math.hypot(cxm, cym) || 1;
  const tidy = (v: number) => (turned ? Math.round(v * 100) / 100 : v);
  const dots: KolamDot[] = dotsOf(board).map(([i, j]) => {
    const [x, y] = place(2 * i + 1, 2 * j + 1);
    const order = turned
      ? Math.hypot(x - size[0] / 2, y - size[1] / 2) / Math.hypot(size[0] / 2, size[1] / 2)
      : Math.hypot(i + 0.5 - cxm, j + 0.5 - cym) / maxD;
    return { x: tidy(x * u), y: tidy(y * u), order };
  });

  // Longest loop first, so a "draw one loop" empty state shows the main line.
  const sorted = loops.slice().sort((a, b) => b.length - a.length);
  const stepLength = Math.SQRT2 * u;
  const draw = (pen: Pen) => (wrap ? [tilePath(sorted, pen, W, H)] : sorted.map((l) => loopPath(l, pen)));
  const paths = draw(penFor(board, u, line === 'double' ? 'round' : line, rounded));
  let strands = paths;
  if (line === 'double') {
    const [left, right] = [-DOUBLE_SHIFT, DOUBLE_SHIFT].map((side) => draw(penFor(board, u, line, rounded, side)));
    strands = left.flatMap((d, i) => [d, right[i]]);
  }
  return {
    width: tidy(size[0] * u),
    height: tidy(size[1] * u),
    dots,
    loops: paths,
    strands,
    lengths: sorted.map((l) => l.length * stepLength),
    mirrors: new Map(nodes.map(([x, y]) => [`${x},${y}`, mirrors[y * (W + 1) + x] === 1])),
    cols,
    rows,
    grid,
    thickness,
    line,
    rounded,
    spacing,
    singleLine: loops.length === 1,
    symmetry: symmetryOf(board, mirrors),
  };
}

export function generateKolam(options: KolamOptions): Kolam {
  const wrap = options.wrap ?? false;
  const density = Math.min(1, Math.max(0, options.density ?? 0.35));
  const passes = Math.max(0, options.passes ?? (wrap ? 0 : 4));
  const board = makeBoard(Math.max(1, Math.floor(options.cols)), Math.max(1, Math.floor(options.rows)), options.grid ?? 'square', wrap, options.thickness);
  const { cols, rows } = board;
  const symmetry = allowed(board, options.symmetry ?? 'd2');
  const rand = prng(hashSeed(options.seed));

  // Start from a random symmetric layout, then search from there.
  const orbits = orbitsOf(board, symmetry);
  if (!wrap && options.pattern && options.pattern !== 'scatter') {
    const layout = ordered(board, orbits, symmetry, options.pattern, density, options.singleLine ? 40 : 1, rand);
    if (options.singleLine) joinLoops(board, layout);
    return build(board, layout, options.spacing ?? 24, options.line, options.rounded);
  }
  const scatter = (groups: number[][]) => {
    const layout = board.walls.slice();
    for (const group of groups) if (rand() < density) for (const i of group) layout[i] = 1;
    return layout;
  };
  let mirrors: Layout = scatter(orbits);
  const count = search(board, mirrors, orbits, density, passes, rand);
  if (options.singleLine && count > 1) mirrors = toSingleLine();
  return build(board, mirrors, options.spacing ?? 24, options.line, options.rounded);

  /** Relax d4 to d2, restart a few times, and as a last resort splice the leftover loops together. */
  function toSingleLine(): Layout {
    const looser = symmetry === 'd4' || symmetry === 'r4' ? orbitsOf(board, symmetry === 'd4' ? 'd2' : 'r2') : orbits;
    if (looser !== orbits && search(board, mirrors, looser, density, passes, rand) === 1) return mirrors;
    // With an even number of both rows and columns no d2 layout is a single line, so don't look for one.
    // Nor is any mirrored staggered one with two dots on the upright axis: a line that is its own mirror image
    // crosses the axis at exactly two points, and each dot there already takes two.
    const axisDots = cols % 2 === 1 ? Math.ceil(rows / 2) : Math.floor(rows / 2);
    const hopeless = symmetry === 'none'
      || (board.grid === 'staggered' ? axisDots > 1 && symmetry[0] === 'd' : (symmetry === 'd4' || symmetry === 'd2') && cols % 2 === 0 && rows % 2 === 0);
    const tries = hopeless || passes === 0 ? 0 : Math.min(12, Math.floor(1200 / (cols * rows)));
    for (let i = 0; i < tries; i++) {
      const fresh = scatter(looser);
      if (search(board, fresh, looser, density, passes, rand) === 1) return fresh;
    }
    joinLoops(board, mirrors);
    return mirrors;
  }
}

const CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

type Drawn = Pick<Kolam, 'cols' | 'rows' | 'grid' | 'mirrors'> & { thickness?: number };

/** The board behind a finished kolam. */
function boardOf(k: Drawn, who: string): Board {
  if (k.mirrors.has('0,1')) throw new TypeError(`${who}: not available for a seamless (wrap) kolam`);
  return makeBoard(k.cols, k.rows, k.grid, false, k.thickness);
}

/** The letter that names a grid in a design code. */
const GRID_LETTERS: Record<KolamGrid, string> = { square: '', diamond: 'd', staggered: 's', frame: 'f', circle: 'c', cross: 'p', star: 'a', heart: 'h', hexagon: 'g', triangle: 't' };

/**
 * A short, URL-safe text for a kolam's exact design: `7x7-…`, with a letter for the other grids: `7x7d-…`
 * (diamond), `7x7s-…` (staggered), `7x7f2-…` (a frame two dots thick), c (circle), p (cross), a (star), h (heart),
 * g (hexagon), t (triangle).
 * It holds the grid and one bit per mirror, not the seed or the line style. `kolamFromCode` reads it back.
 */
export function kolamCode(k: Drawn): string {
  const { nodes, grid, thickness } = boardOf(k, 'kolamCode');
  let out = `${k.cols}x${k.rows}${GRID_LETTERS[grid]}${thickness || ''}-`;
  for (let i = 0; i < nodes.length; i += 6) {
    let six = 0;
    for (let b = 0; b < 6; b++) six = six * 2 + (i + b < nodes.length && k.mirrors.get(`${nodes[i + b][0]},${nodes[i + b][1]}`) ? 1 : 0);
    out += CODE_CHARS[six];
  }
  return out;
}

/** The kolam a code stands for, or null when the text is not a valid code. `singleLine` joins its loops into one. */
export function kolamFromCode(code: string, options: Pick<KolamOptions, 'spacing' | 'singleLine' | 'line' | 'rounded'> = {}): Kolam | null {
  const m = /^([1-9]\d*)x([1-9]\d*)([dscpahgt]|f([1-9]\d*))?-([\w-]*)$/.exec(code.trim());
  if (!m) return null;
  const cols = Number(m[1]), rows = Number(m[2]), data = m[5];
  const grid = (Object.keys(GRID_LETTERS) as KolamGrid[]).find((g) => GRID_LETTERS[g] === (m[3] ?? '').charAt(0))!;
  // A lattice this much larger than its data cannot be valid; refuse before allocating it.
  // The other grids can be mostly empty, so those get a flat limit instead.
  const n = cols + Math.floor(rows / 2);
  if (grid === 'square' || grid === 'diamond' ? cols * rows > 24 * data.length + 100 : (isTurned(grid) ? n * n : cols * rows) > 1e6) return null;
  const board = makeBoard(cols, rows, grid, false, Number(m[4]));
  const { nodes, W } = board;
  // The grid must be one kolamCode writes: not a staggered row of one, nor a frame thicker or a triangle taller than it can be.
  if (board.grid !== grid || board.rows !== rows || (grid === 'frame' && board.thickness !== Number(m[4]))) return null;
  if (data.length !== Math.ceil(nodes.length / 6)) return null;
  const mirrors = board.walls.slice();
  for (let i = 0; i < data.length * 6; i++) {
    if (!((CODE_CHARS.indexOf(data[Math.floor(i / 6)]) >> (5 - (i % 6))) & 1)) continue;
    if (i >= nodes.length) return null; // stray padding bits: not something kolamCode writes
    mirrors[nodes[i][1] * (W + 1) + nodes[i][0]] = 1;
  }
  if (options.singleLine) joinLoops(board, mirrors);
  return build(board, mirrors, options.spacing ?? 24, options.line, options.rounded);
}

export interface KolamNode {
  /** The node's key in `Kolam.mirrors`. */
  key: string;
  x: number;
  y: number;
  /** Direction a mirror here lies in, in degrees clockwise from the x axis. */
  angle: number;
}

/** Every place that can hold a mirror, in output units, top to bottom and left to right. For editors. */
export function kolamNodes(k: Drawn & Pick<Kolam, 'spacing'>): KolamNode[] {
  const { nodes, place, turned } = boardOf(k, 'kolamNodes');
  const out = nodes.map(([x, y]) => {
    const [px, py] = place(x, y);
    return { key: `${x},${y}`, x: (px * k.spacing) / 2, y: (py * k.spacing) / 2, angle: (isOdd(x) ? 0 : 90) + (turned ? 45 : 0) };
  });
  return out.sort((a, b) => (Math.abs(a.y - b.y) > 1e-6 ? a.y - b.y : a.x - b.x));
}

/** The keys of all mirrors that must change together with one to keep a symmetry (as far as the grid allows it). */
export function mirrorImages(k: Drawn, key: string, symmetry: KolamSymmetry): string[] {
  const [x, y] = key.split(',').map(Number);
  return [...new Set(images(boardOf(k, 'mirrorImages'), x, y, symmetry).map(([a, b]) => `${a},${b}`))];
}

export interface KolamCell {
  /** Closed path round one pulli, in the order of `Kolam.dots`. */
  d: string;
  /** 0 at the centre, one more for each ring outwards. */
  ring: number;
}

/** The area the line encloses round every pulli, for colouring in. */
export function kolamCells(k: Drawn & Pick<Kolam, 'spacing' | 'line'> & { rounded?: boolean }): KolamCell[] {
  const board = boardOf(k, 'kolamCells');
  const { cols, rows, grid, turned, shift } = board;
  const pen = penFor(board, k.spacing / 2, k.line === 'pointed' ? 'pointed' : 'round', k.rounded ?? false);
  const round: Pair[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  return dotsOf(board).map(([i, j]) => {
    let d = '';
    round.forEach((e, n) => {
      const before = round[(n + 3) % 4], after = round[(n + 1) % 4];
      const x = 2 * i + 1 + e[0], y = 2 * j + 1 + e[1];
      const din: Pair = [e[0] - before[0], e[1] - before[1]], dout: Pair = [after[0] - e[0], after[1] - e[1]];
      // Anything that is not an open crossing (a mirror, or the edge of the dots) turns the line back.
      if (k.mirrors.get(`${x},${y}`) === false) {
        d += `${n === 0 ? `M${pen.put(x - din[0] / 2, y - din[1] / 2)}` : ''}L${pen.put(x, y)}L${pen.put(x + dout[0] / 2, y + dout[1] / 2)}`;
      } else d += through(x, y, din, dout, pen, n === 0);
    });
    let ring: number;
    if (turned) ring = Math.floor(Math.max(Math.abs(i - j), Math.abs(i + j - cols + 1 - shift - (rows - 1) / 2)));
    else {
      const a = Math.abs(2 * i + 1 - cols), b = Math.abs(2 * j + 1 - rows);
      ring = (grid === 'diamond' ? a + b : Math.max(a, b)) >> 1;
    }
    return { d: `${d}Z`, ring };
  });
}

const SYMMETRY_WORDS: Record<KolamSymmetry, string> = {
  d4: 'the same from all four sides', d2: 'mirrored left to right and top to bottom', d1: 'mirrored left to right',
  r4: 'the same after a quarter turn', r2: 'the same after a half turn', none: '',
};

/** A plain sentence about a kolam, for labels: "Diamond kolam, 5 by 5 dots, drawn in one unbroken line, …". */
export function describeKolam(k: Kolam): string {
  const kind = k.grid === 'square' ? 'Kolam' : k.grid === 'frame' ? 'Kolam frame' : `${k.grid[0].toUpperCase()}${k.grid.slice(1)} kolam`;
  const dots = k.dots.length === 1 ? '1 dot' : `${k.cols} by ${k.rows} dots`;
  if (k.loops.length === 0) return `${kind}, ${dots}`;
  const lines = k.singleLine ? 'drawn in one unbroken line' : `drawn in ${k.lengths.length} loops`;
  return [kind, dots, lines, SYMMETRY_WORDS[k.symmetry]].filter(Boolean).join(', ');
}

/** A seamless background tile (use as a CSS mask so it recolours with the theme). */
export function kolamTile(seed: string | number, cols = 6, spacing = 22): Kolam {
  return generateKolam({ cols, rows: cols, seed, wrap: true, density: 0.3, spacing });
}

/** A one-row chain for dividers and the app-bar band. */
export function kolamStrip(n: number, seed: string | number, spacing = 14): Kolam {
  return generateKolam({ cols: n, rows: 1, seed, symmetry: 'd2', density: 0.12, spacing });
}

/** A border of dots `thickness` rings deep, woven round an empty middle. */
export function kolamFrame(cols: number, rows: number, seed: string | number, options: Omit<KolamOptions, 'cols' | 'rows' | 'seed' | 'grid' | 'wrap'> = {}): Kolam {
  return generateKolam({ ...options, cols, rows, seed, grid: 'frame' });
}

export interface KolamSvgOptions {
  /** Line colours, one per loop in turn. Default: `stroke` for every loop. */
  palette?: readonly string[];
  /** Colours for the areas round the pullis, one per ring from the centre in turn. Not available with `wrap`. */
  fill?: readonly string[];
  /** Default: `stroke`. */
  dotColor?: string;
  background?: string;
  /** Empty space on every side, so thick lines are not cut off. Default 0. */
  padding?: number;
}

const esc = (v: string | number) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Each strand of a double line is thinner than the single line it stands for. */
export const strandWidth = (k: Pick<Kolam, 'line'>, weight: number): number => (k.line === 'double' ? +(weight * 0.6).toFixed(4) : weight);

/** Two kolams on one page may share an id only when their filters are the same, so it names the size. */
export const chalkId = (k: Pick<Kolam, 'width' | 'height'>): string => `kolam-chalk-${fmt(k.width)}x${fmt(k.height)}`.replace(/\./g, '_');

/** The filter that turns a clean line into rice flour: a ragged edge with some grain knocked out. */
export function chalkFilter(k: Pick<Kolam, 'width' | 'height'>): string {
  const id = chalkId(k);
  const box = `x="-8" y="-8" width="${fmt(k.width + 16)}" height="${fmt(k.height + 16)}"`;
  return `<filter id="${id}" filterUnits="userSpaceOnUse" ${box}>`
    + '<feTurbulence type="fractalNoise" baseFrequency="0.45" numOctaves="2" seed="7" result="rough"/>'
    + '<feDisplacementMap in="SourceGraphic" in2="rough" scale="1.7" xChannelSelector="R" yChannelSelector="G" result="line"/>'
    + '<feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3"/>'
    + '<feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -5 0 0 0 3.9" result="grain"/>'
    + '<feComposite in="line" in2="grain" operator="in"/></filter>';
}

/** Self-contained SVG markup, for data URIs and canvas export. */
export function kolamSvg(k: Kolam, stroke = '#000', strokeWidth = 1.6, dotRadius = 0, options: KolamSvgOptions = {}): string {
  const { palette = [], fill = [], dotColor = stroke, background, padding: p = 0 } = options;
  const w = k.width + 2 * p, h = k.height + 2 * p;
  const dots = dotRadius > 0 ? k.dots.map((d) => `<circle cx="${fmt(d.x)}" cy="${fmt(d.y)}" r="${dotRadius}" fill="${esc(dotColor)}"/>`).join('') : '';
  const perLoop = k.strands.length / (k.loops.length || 1);
  let paths = k.strands.map((d, i) => {
    const colour = palette.length ? palette[Math.floor(i / perLoop) % palette.length] : stroke;
    return `<path d="${d}" fill="none" stroke="${esc(colour)}" stroke-width="${strandWidth(k, strokeWidth)}" stroke-linecap="round"/>`;
  }).join('');
  if (k.line === 'chalk') paths = `<defs>${chalkFilter(k)}</defs><g filter="url(#${chalkId(k)})">${paths}</g>`;
  const cells = fill.length ? kolamCells(k).map((c) => `<path d="${c.d}" fill="${esc(fill[c.ring % fill.length])}"/>`).join('') : '';
  const back = background ? `<rect x="${0 - p}" y="${0 - p}" width="${w}" height="${h}" fill="${esc(background)}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${0 - p} ${0 - p} ${w} ${h}">${back}${cells}${paths}${dots}</svg>`;
}

/** The same design with its dots `spacing` apart. */
const respaced = (k: Kolam, spacing: number, line: KolamLine): Kolam => kolamFromCode(kolamCode(k), { spacing, line, rounded: k.rounded }) as Kolam;

/**
 * SVG for pen plotters, cutters and engravers: true millimetres, no transforms, and one closed path per loop, so a
 * single-line kolam is drawn without lifting the pen. `dots` adds the pullis as small circles of that radius in mm.
 */
export function kolamPlot(k: Kolam, options: { width?: number; dots?: number } = {}): string {
  const { width = 150, dots = 0 } = options;
  const m = respaced(k, (width / k.width) * k.spacing, k.line === 'chalk' ? 'round' : k.line);
  const pen = 'fill="none" stroke="#000" stroke-width="0.3" stroke-linecap="round" stroke-linejoin="round"';
  const lines = m.strands.map((d) => `<path d="${d}"/>`).join('');
  const circles = dots > 0 ? `<g id="pullis" ${pen}>${m.dots.map((d) => `<circle cx="${fmt(d.x)}" cy="${fmt(d.y)}" r="${dots}"/>`).join('')}</g>` : '';
  const [w, h] = [fmt(m.width), fmt(m.height)];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}"><g id="kolam" ${pen}>${lines}</g>${circles}</svg>`;
}

const PAPER = { a4: [210, 297], letter: [215.9, 279.4] } as const;

/**
 * How to draw a kolam by hand: numbered strokes in order, longest loop first, each with a start and arrows that show
 * the way. A long loop is split into parts of about `reach` dot spacings that follow on without lifting the hand.
 */
export function kolamStrokes(k: Kolam, options: { reach?: number } = {}): KolamStroke[] {
  const open = kolamNodes(k).filter((n) => k.mirrors.get(n.key) === false);
  return strokesOf(k.loops, open, k.spacing, Math.max(2, options.reach ?? 20));
}

/** Dark enough to read on paper, and far enough apart to follow one line across another. */
const INKS = [['#c8371b', '#f8ddd6'], ['#1f5fbf', '#d9e5f7'], ['#1d8348', '#d5ecdd'], ['#8e3bb0', '#ecdcf3'], ['#a86400', '#f6e5c8'], ['#0f7f8c', '#d1ebee']] as const;

/**
 * A page to print and draw on, in millimetres: the pullis at full width with the line to trace. `arrows` numbers the
 * strokes, shows which way to go and adds a strip at the foot that builds the kolam up. Without `guide` there are
 * only the pullis, and the finished kolam small at the foot.
 */
export function kolamSheet(k: Kolam, options: { paper?: 'a4' | 'letter'; guide?: boolean; arrows?: boolean; title?: string } = {}): string {
  const { guide = true, title = '' } = options;
  const [W, H] = PAPER[options.paper === 'letter' ? 'letter' : 'a4'];
  const wrap = k.mirrors.has('0,1');
  const m = wrap ? k : respaced(k, 24, k.line === 'pointed' ? 'pointed' : 'round');
  const strokes = guide && (options.arrows ?? true) && !wrap ? kolamStrokes(m) : [];
  const steps = strokes.length > 0;
  const margin = 15, top = (title ? 28 : margin) + (steps ? 14 : 0), foot = 52;
  const roomW = W - 2 * margin, roomH = H - top - foot - margin;
  const pad = steps ? 6 : 2;
  const place = (x: number, y: number, w: number, h: number, inner: string) =>
    `<svg x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}" viewBox="${-pad} ${-pad} ${fmt(m.width + 2 * pad)} ${fmt(m.height + 2 * pad)}">${inner}</svg>`;
  const group = (attrs: string, ds: readonly string[]) => `<g fill="none" stroke-linecap="round" stroke-linejoin="round" ${attrs}>${ds.map((d) => `<path d="${d}"/>`).join('')}</g>`;
  const dots = (radius: number) => m.dots.map((d) => `<circle cx="${fmt(d.x)}" cy="${fmt(d.y)}" r="${radius}"/>`).join('');
  const text = (x: number, y: number, size: number, value: string, attrs = '', font = 'Georgia, serif') => `<text x="${fmt(x)}" y="${fmt(y)}" font-family="${font}" font-size="${size}" ${attrs}>${esc(value)}</text>`;
  const fy = H - margin - foot + 8, fh = foot - 8;
  const ink = (i: number) => INKS[i % INKS.length];

  let page = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff"/>`
    + (title ? text(W / 2, 20, 8, title, 'text-anchor="middle"') : '');
  if (steps) {
    const how = m.singleLine
      ? strokes.length === 1 ? 'One unbroken line: start at 1 and follow the arrows back to it.' : `One unbroken line: start at 1, follow the arrows through every number to ${strokes.length}, and come back to 1.`
      : 'Start at 1 and follow the arrows. When a line closes, go on to the next number.';
    const y = top - 9;
    page += text(W / 2, y, 4.2, how, 'text-anchor="middle"') + text(W / 2, y + 5.6, 4.2, 'Where two lines cross, go straight over.', 'text-anchor="middle" fill="#555"');
    // First all the bands, then the dotted lines, then the marks, so nothing hides an arrow.
    page += place(margin, top, roomW, roomH, strokes.map((s, i) => group(`stroke="${ink(i)[1]}" stroke-width="4.4"`, [s.d])).join('')
      + strokes.map((s, i) => group(`stroke="${ink(i)[0]}" stroke-width="0.8" stroke-dasharray="0.1 2.4"`, [s.d])).join('')
      + dots(1.9)
      + strokes.map((s, i) => s.arrows.map((a) => `<path d="M3.7 0L-2.7 2.9L-1.5 0L-2.7 -2.9Z" fill="${ink(i)[0]}" transform="translate(${fmt(a.x)} ${fmt(a.y)}) rotate(${a.angle})"/>`).join('')).join('')
      + strokes.map((s, i) => `<circle cx="${fmt(s.start.x)}" cy="${fmt(s.start.y)}" r="5.2" fill="${ink(i)[0]}" stroke="#fff" stroke-width="0.8"/>`
        + text(s.start.x, s.start.y + (i < 9 ? 2.5 : 2), i < 9 ? 7 : i < 99 ? 5.6 : 4, String(i + 1), 'text-anchor="middle" font-weight="bold" fill="#fff"', 'Arial, Helvetica, sans-serif')).join(''));
  } else {
    page += place(margin, top, roomW, roomH, `${guide ? group('stroke="#b8b8b8" stroke-width="0.7" stroke-dasharray="0.1 2.2"', m.loops) : ''}${dots(1.4)}`);
  }

  if (strokes.length > 1) {
    // The kolam growing, a few strokes at a time: what is new in colour, what is there already in grey.
    const panels = Math.min(5, strokes.length), gap = 5, w = Math.min(fh - 6, (roomW - gap * (panels - 1)) / panels);
    const x0 = (W - panels * w - gap * (panels - 1)) / 2;
    for (let p = 0, from = 0; p < panels; p++) {
      const to = Math.round(((p + 1) * strokes.length) / panels), x = x0 + p * (w + gap);
      page += place(x, fy, w, fh - 7, group('stroke="#9a9a9a" stroke-width="2"', strokes.slice(0, from).map((s) => s.d))
        + strokes.slice(from, to).map((s, i) => group(`stroke="${ink(from + i)[0]}" stroke-width="2.8"`, [s.d])).join('') + dots(1.7));
      page += text(x + w / 2, fy + fh - 1, 4.2, to - from === 1 ? String(to) : `${from + 1} ${to - from === 2 ? 'and' : 'to'} ${to}`, 'text-anchor="middle"');
      from = to;
    }
  } else {
    const words = describeKolam(k).split(', ');
    page += place(margin, fy, fh, fh, `${group('stroke="#000" stroke-width="1.8"', m.loops)}${dots(1.7)}`)
      + text(margin + fh + 6, fy + 8, 4.5, words.slice(0, 2).join(', '))
      + text(margin + fh + 6, fy + 15, 4.5, words.slice(2).join(', '), 'fill="#555"');
  }
  return `${page}</svg>`;
}
