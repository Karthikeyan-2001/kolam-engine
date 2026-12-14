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
 */

export type KolamSymmetry = 'd4' | 'd2' | 'none';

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
  /** Mirror state per interior node, keyed "x,y" in half units (exposed for tests). */
  mirrors: Map<string, boolean>;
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

/** Random symmetric mirror layout, plus the node groups (orbits) that must flip together. */
function placeMirrors(W: number, H: number, opts: Required<Pick<KolamOptions, 'symmetry' | 'density' | 'wrap'>>, rand: () => number) {
  const mirrors: Layout = new Uint8Array((W + 1) * (H + 1));
  const orbits = new Map<string, number[]>();
  const symmetry = opts.wrap ? 'none' : opts.symmetry;
  for (const [x, y] of interiorNodes(W, H, opts.wrap)) {
    const k = orbitKey(x, y, W, H, symmetry);
    const idx = y * (W + 1) + x;
    const group = orbits.get(k);
    if (group) {
      mirrors[idx] = mirrors[group[0]];
      group.push(idx);
    } else {
      mirrors[idx] = rand() < opts.density ? 1 : 0;
      orbits.set(k, [idx]);
    }
  }
  return { mirrors, orbits: [...orbits.values()] };
}

interface Step { ax: number; ay: number; bx: number; by: number }

/**
 * Follow the line from every unvisited (node, heading) until each loop closes.
 * With `collect` false it only counts loops (the search calls this hundreds of times).
 */
function traceLoops(W: number, H: number, wrap: boolean, mirrors: Layout, collect = true): Step[][] {
  const stride = W + 1;
  // Each step is the diagonal of exactly one unit square, so a square index marks it visited.
  const visited = new Uint8Array(stride * (H + 1));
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
          visited[square(cx, cy, nx, ny)] = 1;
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

export function generateKolam(options: KolamOptions): Kolam {
  const cols = Math.max(1, Math.floor(options.cols));
  const rows = Math.max(1, Math.floor(options.rows));
  const wrap = options.wrap ?? false;
  const symmetry: KolamSymmetry = options.symmetry === 'd4' && cols !== rows ? 'd2' : options.symmetry ?? 'd2';
  const density = Math.min(1, Math.max(0, options.density ?? 0.35));
  const spacing = options.spacing ?? 24;
  const passes = Math.max(0, options.passes ?? (wrap ? 0 : 4));
  const u = spacing / 2;
  const W = 2 * cols, H = 2 * rows;
  const rand = prng(hashSeed(options.seed));

  // Start from a random symmetric layout, then walk towards one closed loop (a true sikku kolam).
  // Moves flip a whole orbit of nodes (so the symmetry holds); a move is kept when it doesn't add
  // loops, so the walk can cross plateaus. The mirror share stays inside a band so it never
  // collapses into the plain diagonal lattice (no mirrors), which would look the same for every seed.
  const { mirrors, orbits } = placeMirrors(W, H, { symmetry, density, wrap }, rand);
  const total = orbits.reduce((n, g) => n + g.length, 0) || 1;
  let on = orbits.reduce((n, g) => n + (mirrors[g[0]] ? g.length : 0), 0);
  const lo = Math.max(1, Math.round(total * Math.max(0.12, density * 0.5)));
  const hi = Math.round(total * Math.min(0.8, density * 1.6 + 0.1));
  const flip = (group: number[]) => { for (const i of group) { mirrors[i] ^= 1; on += mirrors[i] ? 1 : -1; } };
  const score = () => traceLoops(W, H, wrap, mirrors, false).length + (on < lo || on > hi ? 1000 : 0);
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
  const loops = traceLoops(W, H, wrap, mirrors);

  const cxm = cols / 2, cym = rows / 2, maxD = Math.hypot(cxm, cym) || 1;
  const dots: KolamDot[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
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
    mirrors: new Map(interiorNodes(W, H, wrap).map(([x, y]) => [`${x},${y}`, mirrors[y * (W + 1) + x] === 1])),
  };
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
