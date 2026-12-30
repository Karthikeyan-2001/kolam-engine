/** Turns a finished kolam into numbered strokes with arrows, for drawing it by hand. Internal; see `kolamStrokes`. */

export interface KolamMark {
  x: number;
  y: number;
  /** The way the hand moves here, in degrees clockwise from the x axis. */
  angle: number;
}

export interface KolamStroke {
  /** The loop in `Kolam.loops` this is a part of. */
  loop: number;
  /** The line to draw, from `start`. A stroke ends where the next one of its loop starts, and the last ends at the first. */
  d: string;
  start: KolamMark;
  /** Where to put arrows: clear of the crossings, in the order the hand passes them. */
  arrows: KolamMark[];
}

type Point = readonly [number, number];
/** The points of a line (2) or a cubic curve (4). */
type Segment = Point[];
interface Sample extends KolamMark { seg: number; t: number; at: number; clear: number }

const RAD = 180 / Math.PI;
const mix = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function segmentsOf(d: string): Segment[] {
  const out: Segment[] = [];
  let from: Point = [0, 0], first: Point = from;
  for (const [, cmd, args] of d.matchAll(/([MLC])([^MLCZ]+)/g)) {
    const n = args.trim().split(/[\s,]+/).map(Number);
    const to: Point = [n[n.length - 2], n[n.length - 1]];
    if (cmd === 'M') first = to;
    else if (cmd === 'C') out.push([from, [n[0], n[1]], [n[2], n[3]], to]);
    else out.push([from, to]);
    from = to;
  }
  if (Math.hypot(from[0] - first[0], from[1] - first[1]) > 0.02) out.push([from, first]);
  return out.filter((s) => s.length === 4 || Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]) > 1e-6);
}

/** Cut a segment at t (de Casteljau). */
function cut(s: Segment, t: number): [Segment, Segment] {
  const left: Point[] = [], right: Point[] = [];
  let row = s;
  while (row.length) {
    left.push(row[0]);
    right.unshift(row[row.length - 1]);
    row = row.slice(1).map((p, i) => mix(row[i], p, t));
  }
  return [left, right];
}

const part = (s: Segment, from: number, to: number): Segment => cut(cut(s, to)[0], to > 0 ? from / to : 0)[1];

/** Points about `step` apart all along a closed line, each with the direction there. */
function sample(segs: Segment[], step: number): { samples: Sample[]; length: number } {
  const samples: Sample[] = [];
  let at = 0;
  segs.forEach((s, seg) => {
    const hull = s.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - s[i][0], p[1] - s[i][1]), 0);
    const n = Math.max(1, Math.ceil(hull / step));
    let [px, py] = s[0];
    for (let i = 0; i < n; i++) {
      const end = cut(s, (i + 1) / n)[1][0];
      samples.push({ seg, t: i / n, x: px, y: py, angle: Math.atan2(end[1] - py, end[0] - px) * RAD, at, clear: 0 });
      at += Math.hypot(end[0] - px, end[1] - py);
      [px, py] = end;
    }
  });
  return { samples, length: at };
}

const between = (a: number, b: number): number => Math.abs(((b - a + 540) % 360) - 180);

/** Points in squares, to find the ones near a place quickly. */
class Near {
  #cells = new Map<string, Point[]>();
  constructor(readonly size: number) {}
  add(x: number, y: number): void {
    const key = `${Math.floor(x / this.size)},${Math.floor(y / this.size)}`;
    const cell = this.#cells.get(key);
    if (cell) cell.push([x, y]); else this.#cells.set(key, [[x, y]]);
  }
  /** Distance to the nearest point, or `size` when none is closer. */
  distance(x: number, y: number): number {
    let best = this.size;
    const cx = Math.floor(x / this.size), cy = Math.floor(y / this.size);
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cy - 1; j <= cy + 1; j++) for (const p of this.#cells.get(`${i},${j}`) ?? []) best = Math.min(best, Math.hypot(p[0] - x, p[1] - y));
    }
    return best;
  }
}

const num = (v: number): string => String(Math.round(v * 100) / 100);
const pair = (p: Point): string => `${num(p[0])} ${num(p[1])}`;

/** The piece of the closed line from sample `a` forward to sample `b` (all of it when they are the same). */
function pieceOf(segs: Segment[], a: Sample, b: Sample): string {
  let d = '';
  const add = (s: Segment): void => {
    if (!d) d = `M${pair(s[0])}`;
    d += (s.length === 4 ? 'C' : 'L') + s.slice(1).map(pair).join(' ');
  };
  if (a.seg === b.seg && a.t < b.t) add(part(segs[a.seg], a.t, b.t));
  else {
    add(part(segs[a.seg], a.t, 1));
    for (let i = (a.seg + 1) % segs.length; i !== b.seg; i = (i + 1) % segs.length) add(segs[i]);
    if (b.t > 0) add(part(segs[b.seg], 0, b.t));
  }
  return d;
}

/**
 * `crossings` are the places where the line meets itself, which arrows and starts keep away from.
 * `reach` is how much line one stroke may hold, in dot spacings, before it is split.
 */
export function strokesOf(loops: readonly string[], crossings: readonly { x: number; y: number }[], spacing: number, reach: number): KolamStroke[] {
  const u = spacing / 24;
  const nodes = new Near(12 * u), marks = new Near(15 * u);
  for (const c of crossings) nodes.add(c.x, c.y);

  const measure = (segs: Segment[]) => {
    const line = sample(segs, 1.2 * u), { samples } = line, n = samples.length;
    const k = Math.min(3, (n - 1) >> 1);
    samples.forEach((s, i) => {
      // A corner has no direction of its own, so nothing is placed on one.
      const corner = between(samples[(i - k + n) % n].angle, samples[(i + k) % n].angle) > 50;
      s.clear = corner ? 0 : Math.min(8 * u, nodes.distance(s.x, s.y));
    });
    return line;
  };

  const lines = loops.map((d, loop) => {
    let segs = segmentsOf(d);
    let { samples, length } = measure(segs);
    const topLeft = (s: Sample): number => s.y + 0.3 * s.x - 6 * s.clear;
    const top = (all: Sample[]): Sample => all.reduce((a, b) => (topLeft(b) < topLeft(a) ? b : a));
    // Clockwise, as seen from the top of the loop.
    if (Math.abs(top(samples).angle) > 90) {
      segs = segs.map((s) => s.slice().reverse()).reverse();
      ({ samples, length } = measure(segs));
    }
    return { loop, segs, samples, length, topLeft, top: top(samples) };
  });
  const xs = lines.flatMap((l) => [l.top.x]), mid = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0;
  // Longest first; loops of the same length from the top down, starting nearest the middle line.
  lines.sort((a, b) => (Math.abs(b.length - a.length) > 2 * u ? b.length - a.length
    : Math.abs(a.top.y - b.top.y) > 2 * u ? a.top.y - b.top.y : Math.abs(a.top.x - mid) - Math.abs(b.top.x - mid) || a.top.x - b.top.x));

  // Every start gets its place before the arrows fill the rest.
  const starts = lines.map((line) => {
    const { samples, length, topLeft } = line;
    const room = (s: Sample): number => 14 * Math.max(0, 15 * u - marks.distance(s.x, s.y));
    const first = samples.reduce((a, b) => (topLeft(b) + room(b) < topLeft(a) + room(a) ? b : a));
    marks.add(first.x, first.y);
    const parts = Math.min(8, Math.max(1, Math.round(length / (reach * spacing))));
    const out = [first];
    for (let i = 1; i < parts; i++) {
      const s = pick(samples, length, first.at + (i * length) / parts, 20 * u);
      marks.add(s.x, s.y);
      out.push(s);
    }
    return out;
  });

  /** The clearest place on the line close to a distance along it. */
  function pick(samples: Sample[], length: number, target: number, window: number): Sample {
    const want = ((target % length) + length) % length;
    const off = (s: Sample): number => { const d = Math.abs(s.at - want); return Math.min(d, length - d); };
    // Samples are nearly even, so only the ones around the target need a look.
    const n = samples.length, guess = Math.floor((want / length) * n), span = Math.min(n >> 1, Math.ceil((window / length) * n) + 24);
    let best = samples[guess % n], score = -Infinity;
    for (let i = guess - span; i <= guess + span; i++) {
      const s = samples[((i % n) + n) % n];
      if (off(s) > window) continue;
      const v = 2 * s.clear - 6 * Math.max(0, 5.5 * u - s.clear) - 0.35 * off(s) - 3 * Math.max(0, 12 * u - marks.distance(s.x, s.y));
      if (v > score) { score = v; best = s; }
    }
    return best;
  }

  return lines.flatMap(({ loop, segs, samples, length }, l) => starts[l].map((start, i) => {
    const end = starts[l][(i + 1) % starts[l].length];
    const run = (end.at - start.at + length) % length || length;
    const arrows: Sample[] = [];
    // One arrow straight after the number says which way to go; then one about every two dots.
    const gaps = Math.max(1, Math.round((run - 14 * u) / (50 * u)));
    for (let j = 0; j < gaps; j++) {
      const s = pick(samples, length, start.at + 14 * u + (j * (run - 14 * u)) / gaps, j ? 12 * u : 6 * u);
      marks.add(s.x, s.y);
      arrows.push(s);
    }
    const mark = ({ x, y, angle }: Sample): KolamMark => ({ x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, angle: Math.round(angle) });
    return { loop, d: pieceOf(segs, start, end), start: mark(start), arrows: arrows.map(mark) };
  }));
}
