import { kolamFromCode, type KolamGrid, type KolamSymmetry } from '../src/index';
import type { KolamDraw } from '../src/element';

export interface PlaygroundState {
  seed: string;
  cols: number;
  /** null = same as cols (the element default). */
  rows: number | null;
  grid: KolamGrid;
  symmetry: KolamSymmetry;
  density: number;
  singleLine: boolean;
  /** A hand-edited design (a `kolamCode`), which replaces the generated one. cols, rows and grid always match it. */
  mirrors: string | null;
  draw: KolamDraw;
  noDots: boolean;
  weight: number;
  progress: number;
  delay: number;
  duration: number;
  period: number;
  line: string;
  dot: string;
  bg: string;
}

export const DEFAULT_STATE: PlaygroundState = {
  seed: 'kolam', cols: 5, rows: null, grid: 'square', symmetry: 'd4', density: 0.35, singleLine: false, mirrors: null, draw: 'none', noDots: false,
  weight: 2.2, progress: 1, delay: 0, duration: 2400, period: 14000,
  line: '#7a2e1f', dot: '#c8901a', bg: '#fbf6ec',
};

export const PRESETS: Record<'medallion' | 'diamond' | 'ring' | 'divider' | 'loader' | 'tile', Partial<PlaygroundState>> = {
  medallion: { cols: 7, draw: 'enter' },
  diamond: { cols: 9, grid: 'diamond', singleLine: true, draw: 'enter' },
  ring: { cols: 13, draw: 'cycle' },
  divider: { cols: 7, rows: 1, symmetry: 'd2', density: 0.12, weight: 2.6 },
  loader: { cols: 3, draw: 'loop', weight: 3, duration: 2600 },
  // Rendered as a CSS-mask background by the page, not as an element.
  tile: {},
};

const SYMMETRIES: readonly string[] = ['d4', 'd2', 'none'];
const DRAWS: readonly string[] = ['none', 'enter', 'loop', 'cycle'];

/** Numeric field limits: [min, max, integer?]. Out-of-range values are clamped, non-numbers ignored. */
const RANGES = {
  cols: [1, 40, true], rows: [1, 40, true], density: [0, 1, false], weight: [0.5, 12, false],
  progress: [0, 1, false], delay: [0, 60000, false], duration: [100, 60000, false], period: [1000, 300000, false],
} as const;

/** The state changes that load a pasted or edited code, or null when it is not a valid design of at most 40x40. */
export function patchFromCode(code: string): Pick<PlaygroundState, 'mirrors' | 'cols' | 'rows' | 'grid' | 'singleLine'> | null {
  const k = kolamFromCode(code);
  if (!k || k.cols > RANGES.cols[1] || k.rows > RANGES.rows[1]) return null;
  // The code is the exact design, so nothing is left for singleLine to do.
  return { mirrors: code.trim(), cols: k.cols, rows: k.rows === k.cols ? null : k.rows, grid: k.grid, singleLine: false };
}

/** Clamp a typed number to a field's range (integers rounded); the same limits as the URL. */
export function clampField(key: keyof typeof RANGES, n: number): number {
  const [min, max, int] = RANGES[key];
  const v = Math.min(max, Math.max(min, n));
  return int ? Math.round(v) : v;
}

function num(raw: string | null, key: keyof typeof RANGES, fallback: number): number {
  if (raw === null || raw.trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return clampField(key, n);
}

/** Accepts `#rrggbb` or `rrggbb` (case-insensitive); anything else falls back. */
function hex(raw: string | null, fallback: string): string {
  if (raw === null) return fallback;
  const m = /^#?([0-9a-f]{6})$/i.exec(raw.trim());
  return m ? `#${m[1].toLowerCase()}` : fallback;
}

export function stateFromQuery(query: string): PlaygroundState {
  const q = new URLSearchParams(query);
  const d = DEFAULT_STATE;
  const rowsRaw = q.get('rows');
  const sym = q.get('symmetry');
  const draw = q.get('draw');
  const seed = q.get('seed');
  return {
    seed: seed !== null && seed !== '' ? seed : d.seed,
    cols: num(q.get('cols'), 'cols', d.cols),
    rows: rowsRaw === null ? d.rows : num(rowsRaw, 'rows', d.cols),
    symmetry: sym !== null && SYMMETRIES.includes(sym) ? (sym as KolamSymmetry) : d.symmetry,
    density: num(q.get('density'), 'density', d.density),
    grid: q.get('grid') === 'diamond' ? 'diamond' : d.grid,
    singleLine: q.get('single') === '1',
    mirrors: null,
    draw: draw !== null && DRAWS.includes(draw) ? (draw as KolamDraw) : d.draw,
    noDots: q.get('nodots') === '1',
    weight: num(q.get('weight'), 'weight', d.weight),
    progress: num(q.get('progress'), 'progress', d.progress),
    delay: num(q.get('delay'), 'delay', d.delay),
    duration: num(q.get('duration'), 'duration', d.duration),
    period: num(q.get('period'), 'period', d.period),
    line: hex(q.get('line'), d.line),
    dot: hex(q.get('dot'), d.dot),
    bg: hex(q.get('bg'), d.bg),
    ...patchFromCode(q.get('mirrors') ?? ''),
  };
}

/** Query string (no leading `?`) holding only the values that differ from the defaults. */
export function queryFromState(s: PlaygroundState): string {
  const d = DEFAULT_STATE;
  const q = new URLSearchParams();
  if (s.seed !== d.seed) q.set('seed', s.seed);
  if (s.mirrors !== null) {
    q.set('mirrors', s.mirrors); // holds cols, rows and grid
  } else {
    if (s.cols !== d.cols) q.set('cols', String(s.cols));
    if (s.rows !== null) q.set('rows', String(s.rows));
    if (s.grid !== d.grid) q.set('grid', s.grid);
    if (s.singleLine) q.set('single', '1');
  }
  if (s.symmetry !== d.symmetry) q.set('symmetry', s.symmetry);
  if (s.density !== d.density) q.set('density', String(s.density));
  if (s.draw !== d.draw) q.set('draw', s.draw);
  if (s.noDots) q.set('nodots', '1');
  if (s.weight !== d.weight) q.set('weight', String(s.weight));
  if (s.progress !== d.progress) q.set('progress', String(s.progress));
  if (s.delay !== d.delay) q.set('delay', String(s.delay));
  if (s.duration !== d.duration) q.set('duration', String(s.duration));
  if (s.period !== d.period) q.set('period', String(s.period));
  if (s.line !== d.line) q.set('line', s.line.slice(1));
  if (s.dot !== d.dot) q.set('dot', s.dot.slice(1));
  if (s.bg !== d.bg) q.set('bg', s.bg.slice(1));
  return q.toString();
}

const escapeAttr = (v: string): string =>
  v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The `<kolam-art>` tag for the current settings: attributes only where they differ from the element's defaults. */
export function tagFor(s: PlaygroundState): string {
  const d = DEFAULT_STATE; // numeric defaults here equal the element's own
  const attrs: string[] = [];
  if (s.mirrors !== null) {
    attrs.push(`mirrors="${escapeAttr(s.mirrors)}"`); // the whole design; the element needs no seed or shape
  } else {
    attrs.push(`seed="${escapeAttr(s.seed)}"`);
    if (s.cols !== d.cols) attrs.push(`cols="${s.cols}"`);
    if (s.rows !== null && s.rows !== s.cols) attrs.push(`rows="${s.rows}"`);
    if (s.grid !== d.grid) attrs.push(`grid="${s.grid}"`);
    if (s.symmetry !== d.symmetry) attrs.push(`symmetry="${s.symmetry}"`);
    if (s.density !== d.density) attrs.push(`density="${s.density}"`);
    if (s.singleLine) attrs.push('single-line');
  }
  if (s.draw !== d.draw) attrs.push(`draw="${s.draw}"`);
  if (s.noDots) attrs.push('no-dots');
  if (s.weight !== d.weight) attrs.push(`weight="${s.weight}"`);
  if (s.progress !== d.progress) attrs.push(`progress="${s.progress}"`);
  if (s.delay !== d.delay) attrs.push(`delay="${s.delay}"`);
  if (s.duration !== d.duration) attrs.push(`duration="${s.duration}"`);
  if (s.period !== d.period) attrs.push(`period="${s.period}"`);
  attrs.push(`style="--kolam:${s.line};--kolam-dot:${s.dot}"`);
  return `<kolam-art ${attrs.join(' ')}></kolam-art>`;
}
