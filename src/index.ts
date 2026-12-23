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
 *    the line stays inside the diamond.
 */

export type KolamSymmetry = 'd4' | 'd2' | 'none';

/** square = every dot of cols x rows; diamond = rows that grow to the middle and shrink again (1-3-5-3-1). */
export type KolamGrid = 'square' | 'diamond';

export interface KolamOptions {
  cols: number;
  rows: number;
  /** Any string or number; the same seed always gives the same kolam. */
  seed: string | number;
  /** d4 = square medallion (needs cols === rows), d2 = mirrored left/right and top/bottom. */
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
  /** Length of each loop in output units. */
  lengths: number[];
  /** Mirror state per interior node, keyed "x,y" in half units: dot (i, j) is at (2i+1, 2j+1). */
  mirrors: Map<string, boolean>;
  /** The dot grid this was drawn on. */
  cols: number;
  rows: number;
  grid: KolamGrid;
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
const DIRS: ReadonlyArray<readonly [number, number]> = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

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

/** The fixed part of a grid: which nodes can hold a mirror, and what is closed off. */
interface Board {
  cols: number;
  rows: number;
  W: number;
  H: number;
  wrap: boolean;
  grid: KolamGrid;
  /** Nodes between two existing dots, in reading order. */
  nodes: Array<[number, number]>;
  /** 1 = the unit square belongs to a missing dot (indexed by its top-left corner). */
  closed: Uint8Array;
  /** 1 = a permanent mirror on the diamond's stepped edge. */
  walls: Layout;
}

function makeBoard(cols: number, rows: number, grid: KolamGrid, wrap: boolean): Board {
  const W = 2 * cols, H = 2 * rows, stride = W + 1;
  const closed = new Uint8Array(stride * (H + 1));
  const walls: Layout = new Uint8Array(stride * (H + 1));
  let nodes = interiorNodes(W, H, wrap);
  if (grid === 'diamond') {
    const has = (x: number, y: number) => inDiamond((x - 1) / 2, (y - 1) / 2, cols, rows);
    for (let y = 1; y < H; y += 2) {
      for (let x = 1; x < W; x += 2) {
        if (!has(x, y)) for (const sq of [0, 1, stride, stride + 1]) closed[(y - 1) * stride + x - 1 + sq] = 1;
      }
    }
    nodes = nodes.filter(([x, y]) => {
      const [p, q] = isOdd(x) ? [has(x, y - 1), has(x, y + 1)] : [has(x - 1, y), has(x + 1, y)];
      if (p !== q) walls[y * stride + x] = 1;
      return p && q;
    });
  }
  return { cols, rows, W, H, wrap, grid, nodes, closed, walls };
}

/** Canonical representative of a node's orbit under the chosen symmetry. */
function orbitKey(x: number, y: number, W: number, H: number, symmetry: KolamSymmetry): string {
  if (symmetry === 'none') return `${x},${y}`;
  const pts: Array<[number, number]> = [[x, y], [W - x, y], [x, H - y], [W - x, H - y]];
  if (symmetry === 'd4') for (const [a, b] of pts.slice()) pts.push([b, a]);
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  return `${pts[0][0]},${pts[0][1]}`;
}

/** Mirror layouts are flat arrays indexed by node: y * (W + 1) + x. */
type Layout = Uint8Array;

/** The node groups (orbits) that must flip together to keep a symmetry. */
function orbitsOf({ W, H, wrap, nodes }: Board, symmetry: KolamSymmetry): number[][] {
  const orbits = new Map<string, number[]>();
  for (const [x, y] of nodes) {
    const k = orbitKey(x, y, W, H, wrap ? 'none' : symmetry);
    const idx = y * (W + 1) + x;
    const group = orbits.get(k);
    if (group) group.push(idx);
    else orbits.set(k, [idx]);
  }
  return [...orbits.values()];
}

interface Step { ax: number; ay: number; bx: number; by: number }

/**
 * Follow the line from every unvisited (node, heading) until each loop closes.
 * With `collect` false it only counts loops (the search calls this hundreds of times).
 * `labels`, when given, receives the loop number of every unit square.
 */
function traceLoops({ W, H, wrap, closed }: Board, mirrors: Layout, collect = true, labels?: Int32Array): Step[][] {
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
  for (let y = 0; y <= (wrap ? H - 1 : H); y++) {
    for (let x = 0; x <= (wrap ? W - 1 : W); x++) {
      if (mod(x + y, 2) !== 1) continue;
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
  }
  return loops;
}

const fmt = (v: number) => (Math.round(v * 100) / 100).toString();

/** How hard a turn hugs its node: 0 = cut the corner, 1 = run into the node. */
const BEND = 0.82;

/**
 * The stretch of line through one node: from the middle of the step arriving there to the middle
 * of the step leaving it. Crossing straight on it is a diagonal line (the X between two pullis);
 * meeting a mirror it is a rounded U-turn that hugs the pulli behind the mirror.
 * Path points are always step midpoints, which sit between dots, so the line never touches a pulli.
 */
function through(nx: number, ny: number, din: readonly [number, number], dout: readonly [number, number], u: number, move: boolean): string {
  const m0x = nx - din[0] / 2, m0y = ny - din[1] / 2;
  const m1x = nx + dout[0] / 2, m1y = ny + dout[1] / 2;
  const head = move ? `M${fmt(m0x * u)} ${fmt(m0y * u)}` : '';
  if (din[0] === dout[0] && din[1] === dout[1]) return `${head}L${fmt(m1x * u)} ${fmt(m1y * u)}`;
  const c1x = m0x + BEND * (nx - m0x), c1y = m0y + BEND * (ny - m0y);
  const c2x = m1x + BEND * (nx - m1x), c2y = m1y + BEND * (ny - m1y);
  return `${head}C${fmt(c1x * u)} ${fmt(c1y * u)} ${fmt(c2x * u)} ${fmt(c2y * u)} ${fmt(m1x * u)} ${fmt(m1y * u)}`;
}

const dir = (s: Step) => [s.bx - s.ax, s.by - s.ay] as const;

function loopPath(loop: Step[], u: number): string {
  return loop.map((s, i) => through(s.bx, s.by, dir(s), dir(loop[(i + 1) % loop.length]), u, i === 0)).join('') + 'Z';
}

/** Wrap mode: each node's stretch on its own, plus copies shifted by a period where it spills over an edge. */
function tilePath(loops: Step[][], u: number, W: number, H: number): string {
  const parts: string[] = [];
  const copies = (v: number, P: number) => [0, ...(v - 0.5 < 0 ? [P] : []), ...(v + 0.5 > P ? [-P] : [])];
  for (const loop of loops) {
    loop.forEach((s, i) => {
      const nx = mod(s.bx, W), ny = mod(s.by, H);
      for (const sx of copies(nx, W)) for (const sy of copies(ny, H)) parts.push(through(nx + sx, ny + sy, dir(s), dir(loop[(i + 1) % loop.length]), u, true));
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

/** The highest symmetry the mirror layout has. */
function symmetryOf({ W, H, wrap, nodes }: Board, mirrors: Layout): KolamSymmetry {
  if (wrap) return 'none';
  const at = (x: number, y: number) => mirrors[y * (W + 1) + x];
  if (!nodes.every(([x, y]) => at(x, y) === at(W - x, y) && at(x, y) === at(x, H - y))) return 'none';
  return W === H && nodes.every(([x, y]) => at(x, y) === at(y, x)) ? 'd4' : 'd2';
}

/** Trace a finished mirror layout and turn it into paths and dots. */
function build(board: Board, mirrors: Layout, spacing: number): Kolam {
  const { cols, rows, W, H, wrap, grid, nodes } = board;
  const u = spacing / 2;
  const loops = traceLoops(board, mirrors);
  const cxm = cols / 2, cym = rows / 2, maxD = Math.hypot(cxm, cym) || 1;
  const dots: KolamDot[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      if (grid === 'diamond' && !inDiamond(i, j, cols, rows)) continue;
      dots.push({ x: (2 * i + 1) * u, y: (2 * j + 1) * u, order: Math.hypot(i + 0.5 - cxm, j + 0.5 - cym) / maxD });
    }
  }

  // Longest loop first, so a "draw one loop" empty state shows the main line.
  const sorted = loops.slice().sort((a, b) => b.length - a.length);
  const stepLength = Math.SQRT2 * u;
  return {
    width: W * u,
    height: H * u,
    dots,
    loops: wrap ? [tilePath(sorted, u, W, H)] : sorted.map((l) => loopPath(l, u)),
    lengths: sorted.map((l) => l.length * stepLength),
    mirrors: new Map(nodes.map(([x, y]) => [`${x},${y}`, mirrors[y * (W + 1) + x] === 1])),
    cols,
    rows,
    grid,
    singleLine: loops.length === 1,
    symmetry: symmetryOf(board, mirrors),
  };
}

export function generateKolam(options: KolamOptions): Kolam {
  const cols = Math.max(1, Math.floor(options.cols));
  const rows = Math.max(1, Math.floor(options.rows));
  const wrap = options.wrap ?? false;
  const symmetry: KolamSymmetry = options.symmetry === 'd4' && cols !== rows ? 'd2' : options.symmetry ?? 'd2';
  const density = Math.min(1, Math.max(0, options.density ?? 0.35));
  const passes = Math.max(0, options.passes ?? (wrap ? 0 : 4));
  const board = makeBoard(cols, rows, !wrap && options.grid === 'diamond' ? 'diamond' : 'square', wrap);
  const rand = prng(hashSeed(options.seed));

  // Start from a random symmetric layout, then search from there.
  const orbits = orbitsOf(board, symmetry);
  const scatter = (groups: number[][]) => {
    const layout = board.walls.slice();
    for (const group of groups) if (rand() < density) for (const i of group) layout[i] = 1;
    return layout;
  };
  let mirrors: Layout = scatter(orbits);
  const count = search(board, mirrors, orbits, density, passes, rand);
  if (options.singleLine && count > 1) mirrors = toSingleLine();
  return build(board, mirrors, options.spacing ?? 24);

  /** Relax d4 to d2, restart a few times, and as a last resort splice the leftover loops together. */
  function toSingleLine(): Layout {
    const looser = symmetry === 'd4' ? orbitsOf(board, 'd2') : orbits;
    if (looser !== orbits && search(board, mirrors, looser, density, passes, rand) === 1) return mirrors;
    // With an even number of both rows and columns no d2 layout is a single line, so don't look for one.
    const hopeless = wrap || symmetry === 'none' || (cols % 2 === 0 && rows % 2 === 0);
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

/**
 * A short, URL-safe text for a kolam's exact design: `7x7-…`, or `7x7d-…` for a diamond.
 * It holds the grid and one bit per mirror, not the seed. `kolamFromCode` reads it back.
 */
export function kolamCode(k: Pick<Kolam, 'cols' | 'rows' | 'grid' | 'mirrors'>): string {
  if (k.mirrors.has('0,1')) throw new TypeError('kolamCode: a seamless (wrap) kolam has no code');
  let out = `${k.cols}x${k.rows}${k.grid === 'diamond' ? 'd' : ''}-`;
  const { nodes } = makeBoard(k.cols, k.rows, k.grid, false);
  for (let i = 0; i < nodes.length; i += 6) {
    let six = 0;
    for (let b = 0; b < 6; b++) six = six * 2 + (i + b < nodes.length && k.mirrors.get(`${nodes[i + b][0]},${nodes[i + b][1]}`) ? 1 : 0);
    out += CODE_CHARS[six];
  }
  return out;
}

/** The kolam a code stands for, or null when the text is not a valid code. `singleLine` joins its loops into one. */
export function kolamFromCode(code: string, options: Pick<KolamOptions, 'spacing' | 'singleLine'> = {}): Kolam | null {
  const m = /^([1-9]\d*)x([1-9]\d*)(d?)-([\w-]*)$/.exec(code.trim());
  if (!m) return null;
  const cols = Number(m[1]), rows = Number(m[2]), data = m[4];
  // A grid this much larger than its data cannot be valid; refuse before allocating it.
  if (cols * rows > 24 * data.length + 100) return null;
  const board = makeBoard(cols, rows, m[3] ? 'diamond' : 'square', false);
  const { nodes, W } = board;
  if (data.length !== Math.ceil(nodes.length / 6)) return null;
  const mirrors = board.walls.slice();
  for (let i = 0; i < data.length * 6; i++) {
    if (!((CODE_CHARS.indexOf(data[Math.floor(i / 6)]) >> (5 - (i % 6))) & 1)) continue;
    if (i >= nodes.length) return null; // stray padding bits: not something kolamCode writes
    mirrors[nodes[i][1] * (W + 1) + nodes[i][0]] = 1;
  }
  if (options.singleLine) joinLoops(board, mirrors);
  return build(board, mirrors, options.spacing ?? 24);
}

/** A seamless background tile (use as a CSS mask so it recolours with the theme). */
export function kolamTile(seed: string | number, cols = 6, spacing = 22): Kolam {
  return generateKolam({ cols, rows: cols, seed, wrap: true, density: 0.3, spacing });
}

/** A one-row chain for dividers and the app-bar band. */
export function kolamStrip(n: number, seed: string | number, spacing = 14): Kolam {
  return generateKolam({ cols: n, rows: 1, seed, symmetry: 'd2', density: 0.12, spacing });
}

/** Self-contained SVG markup, for data URIs and canvas export. */
export function kolamSvg(k: Kolam, stroke = '#000', strokeWidth = 1.6, dotRadius = 0): string {
  const dots = dotRadius > 0 ? k.dots.map((d) => `<circle cx="${fmt(d.x)}" cy="${fmt(d.y)}" r="${dotRadius}" fill="${stroke}"/>`).join('') : '';
  const paths = k.loops.map((d) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linecap="round"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${k.width}" height="${k.height}" viewBox="0 0 ${k.width} ${k.height}">${paths}${dots}</svg>`;
}
