/** `draw="hand"`: one pen draws the whole kolam, loop after loop, slowing down in the turns. Internal. */
import type { Kolam } from './index.js';
import { DASH, make } from './paint.js';

/** How much longer the hand takes over a stretch of turn than over a straight of the same length. */
const TURN_COST = 1.9;
/** Pause to lift the pen to the next loop, as a share of the average loop, at most this much. */
const LIFT = 0.12;

/** The hand changes speed over this share of the dot spacing each way, rather than all at once. */
const EASE = 0.3;
/** Steps per dot spacing, about. */
const FINE = 16;

/** Time and distance along one loop, both 0 to 1, at even steps of distance. */
export interface Pace { time: number[]; way: number[]; cost: number }

export function paceOf(d: string, spacing = 24): Pace {
  // Where each segment ends, and how hard it is for the hand.
  const ends: number[] = [], effort: number[] = [];
  let x = 0, y = 0, total = 0;
  for (const [, cmd, args] of d.matchAll(/([MLC])([^MLCZ]+)/g)) {
    const n = args.trim().split(/\s+/).map(Number);
    const [ex, ey] = n.slice(-2);
    if (cmd !== 'M') {
      let len = Math.hypot(ex - x, ey - y);
      if (cmd === 'C') {
        len = 0;
        let px = x, py = y;
        for (let i = 1; i <= 8; i++) {
          const s = i / 8, r = 1 - s;
          const qx = r * r * r * x + 3 * r * r * s * n[0] + 3 * r * s * s * n[2] + s * s * s * ex;
          const qy = r * r * r * y + 3 * r * r * s * n[1] + 3 * r * s * s * n[3] + s * s * s * ey;
          len += Math.hypot(qx - px, qy - py);
          px = qx; py = qy;
        }
      }
      total += len;
      ends.push(total);
      effort.push(cmd === 'C' ? TURN_COST : 1);
    }
    x = ex; y = ey;
  }
  if (!total) return { time: [0], way: [0], cost: 0 };

  const steps = Math.max(1, Math.ceil((total / spacing) * FINE));
  const raw: number[] = [];
  for (let i = 0, seg = 0; i < steps; i++) {
    while (seg < ends.length - 1 && ends[seg] < ((i + 0.5) / steps) * total) seg++;
    raw.push(effort[seg]);
  }
  // Average the effort over the stretch around each step; a loop is closed, so it carries on across the start.
  const reach = Math.min(Math.round(EASE * FINE), (steps - 1) >> 1);
  const time = [0], way = [0];
  let t = 0;
  for (let i = 0; i < steps; i++) {
    let sum = 0;
    for (let j = -reach; j <= reach; j++) sum += raw[(i + j + steps) % steps];
    t += sum / (2 * reach + 1);
    time.push(t);
    way.push((i + 1) / steps);
  }
  return { time: time.map((v) => v / t), way, cost: (t * total) / steps };
}

/** How far along the loop the pen is at a moment (both 0 to 1). */
export function wayAt({ time, way }: Pace, t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  let lo = 0, hi = time.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (time[mid] <= t) lo = mid; else hi = mid; }
  return way[lo] + ((t - time[lo]) / (time[hi] - time[lo] || 1)) * (way[hi] - way[lo]);
}

/** Start drawing; returns a function that stops it. The lines are complete as soon as it ends. */
export function drawByHand(svg: SVGSVGElement, k: Kolam, lines: SVGPathElement[][], weight: number, delay: number, duration: number, palette: string[]): () => void {
  const paces = k.loops.map((d) => paceOf(d, k.spacing));
  const lift = (LIFT * paces.reduce((s, p) => s + p.cost, 0)) / (paces.length || 1);
  const whole = paces.reduce((s, p) => s + p.cost, 0) + lift * Math.max(0, paces.length - 1);
  if (typeof requestAnimationFrame !== 'function' || !whole || !(duration > 0)) return () => {};
  const nib = make('circle', 'kolam-nib', { r: weight * 1.5, part: 'nib' });
  nib.style.opacity = '0';
  // The pen follows the middle of a double line, which is never painted itself.
  const guides = k.loops.map((d) => make('path', '', { d }));
  const lengths = guides.map((p) => p.getTotalLength?.() ?? 0);
  const show = (i: number, way: number): void => {
    for (const p of lines[i]) {
      p.style.strokeDasharray = way >= 1 ? '' : `${DASH} ${DASH}`;
      p.style.strokeDashoffset = way >= 1 ? '' : String(DASH - way);
      p.style.visibility = way > 0 ? '' : 'hidden';
    }
  };
  lines.forEach((_, i) => show(i, 0));
  svg.firstElementChild?.appendChild(nib);
  let frame = 0, start = -1, current = 0;
  const finish = (): void => {
    cancelAnimationFrame(frame);
    lines.forEach((_, i) => show(i, 1));
    nib.remove();
  };
  const tick = (now: number): void => {
    if (start < 0) start = now;
    let at = ((now - start - delay) / duration) * whole;
    if (at >= whole) { finish(); return; }
    frame = requestAnimationFrame(tick);
    if (at < 0) return;
    let i = 0;
    while (i < paces.length - 1 && at >= paces[i].cost + lift) { at -= paces[i].cost + lift; i++; }
    for (; current < i; current++) show(current, 1);
    const way = wayAt(paces[i], at / paces[i].cost);
    show(i, way);
    const guide = guides[i];
    if (typeof guide.getPointAtLength === 'function') {
      const p = guide.getPointAtLength(way * lengths[i]);
      nib.setAttribute('cx', String(p.x));
      nib.setAttribute('cy', String(p.y));
      if (palette.length) nib.style.setProperty('fill', `var(--kolam-nib, ${palette[i % palette.length]})`);
      nib.style.opacity = way < 1 ? '1' : '0';
    }
  };
  frame = requestAnimationFrame(tick);
  return finish;
}
