import { kolamFromCode, type KolamGrid, type KolamLine, type KolamPattern, type KolamSymmetry } from '../src/index';
import type { KolamDraw } from '../src/element';

export interface PlaygroundState {
  seed: string;
  cols: number;
  /** null = same as cols (the element default). */
  rows: number | null;
  grid: KolamGrid;
  /** Rings of dots in a frame. */
  thickness: number;
  symmetry: KolamSymmetry;
  pattern: KolamPattern;
  density: number;
  singleLine: boolean;
  /** A hand-edited design (a `kolamCode`), which replaces the generated one. cols, rows and grid always match it. */
  mirrors: string | null;
  line: KolamLine;
  /** True circles at the turns: on here, off by default in the package. */
  rounded: boolean;
  /** Colour lists as typed: one per loop, and one per ring round the pullis. */
  palette: string;
  fill: string;
  draw: KolamDraw;
  noDots: boolean;
  weight: number;
  progress: number;
  delay: number;
  /** null = the element's own default, which depends on `draw`. */
  duration: number | null;
  period: number;
  color: string;
  dot: string;
  bg: string;
}

export const DEFAULT_STATE: PlaygroundState = {
  seed: 'kolam', cols: 5, rows: null, grid: 'square', thickness: 1, symmetry: 'd4', pattern: 'scatter', density: 0.35, singleLine: false, mirrors: null,
  line: 'round', rounded: true, palette: '', fill: '', draw: 'none', noDots: false,
  weight: 2.2, progress: 1, delay: 0, duration: null, period: 14000,
  color: '#7a2e1f', dot: '#c8901a', bg: '#fbf6ec',
};

export const PRESETS: Record<'medallion' | 'diamond' | 'rangoli' | 'heart' | 'star' | 'pinwheel' | 'nested' | 'hexagon' | 'staggered' | 'chalk' | 'ring' | 'divider' | 'loader' | 'tile', Partial<PlaygroundState>> = {
  medallion: { cols: 7, draw: 'enter' },
  diamond: { cols: 9, grid: 'diamond', singleLine: true, draw: 'enter' },
  rangoli: {
    cols: 9, grid: 'diamond', draw: 'enter',
    palette: '#7a2e1f, #c8501a, #2f6f5e, #7b3f8c', fill: '#f7d9a0, #f1b7a0, #cfe3c8, #e3cfe8',
    color: '#7a2e1f', dot: '#c8901a', bg: '#fbf6ec', // made for a light floor
  },
  heart: { cols: 9, grid: 'heart', weight: 2.8, draw: 'enter' },
  star: { cols: 11, grid: 'star', draw: 'enter' },
  pinwheel: { cols: 7, symmetry: 'r4', draw: 'enter' },
  nested: { cols: 9, pattern: 'diamonds', draw: 'enter' },
  hexagon: { cols: 7, rows: 9, grid: 'hexagon', draw: 'enter' },
  staggered: { cols: 6, rows: 9, grid: 'staggered', line: 'double', draw: 'enter' },
  chalk: { cols: 5, symmetry: 'd2', singleLine: true, line: 'chalk', weight: 3, draw: 'hand' },
  ring: { cols: 13, draw: 'cycle' },
  divider: { cols: 7, rows: 1, symmetry: 'd2', density: 0.12, weight: 2.6 },
  loader: { cols: 3, draw: 'loop', weight: 3, duration: 2600 },
  // Rendered as a CSS-mask background by the page, not as an element.
  tile: {},
};

const SYMMETRIES: readonly string[] = ['d4', 'd2', 'd1', 'r4', 'r2', 'none'];
const PATTERNS: readonly string[] = ['scatter', 'rings', 'diamonds', 'lattice'];
const DRAWS: readonly string[] = ['none', 'enter', 'hand', 'loop', 'cycle'];
const GRIDS: readonly string[] = ['square', 'diamond', 'staggered', 'frame', 'circle', 'cross', 'star', 'heart', 'hexagon', 'triangle'];
const LINES: readonly string[] = ['round', 'pointed', 'double', 'chalk'];

/** Numeric field limits: [min, max, integer?]. Out-of-range values are clamped, non-numbers ignored. */
const RANGES = {
  thickness: [1, 20, true], cols: [1, 40, true], rows: [1, 40, true], density: [0, 1, false], weight: [0.5, 12, false],
  progress: [0, 1, false], delay: [0, 60000, false], duration: [100, 60000, false], period: [1000, 300000, false],
} as const;

/** The state changes that load a pasted or edited code, or null when it is not a valid design of at most 40x40. */
export function patchFromCode(code: string): Pick<PlaygroundState, 'mirrors' | 'cols' | 'rows' | 'grid' | 'thickness' | 'singleLine'> | null {
  const k = kolamFromCode(code);
  if (!k || k.cols > RANGES.cols[1] || k.rows > RANGES.rows[1]) return null;
  // The code is the exact design, so nothing is left for singleLine to do.
  return { mirrors: code.trim(), cols: k.cols, rows: k.rows === k.cols ? null : k.rows, grid: k.grid, thickness: k.thickness || 1, singleLine: false };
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
  const pattern = q.get('pattern');
  const draw = q.get('draw');
  const grid = q.get('grid');
  const style = q.get('style');
  const seed = q.get('seed');
  return {
    seed: seed !== null && seed !== '' ? seed : d.seed,
    cols: num(q.get('cols'), 'cols', d.cols),
    rows: rowsRaw === null ? d.rows : num(rowsRaw, 'rows', d.cols),
    symmetry: sym !== null && SYMMETRIES.includes(sym) ? (sym as KolamSymmetry) : d.symmetry,
    pattern: pattern !== null && PATTERNS.includes(pattern) ? (pattern as KolamPattern) : d.pattern,
    density: num(q.get('density'), 'density', d.density),
    grid: grid !== null && GRIDS.includes(grid) ? (grid as KolamGrid) : d.grid,
    thickness: num(q.get('thickness'), 'thickness', d.thickness),
    line: style !== null && LINES.includes(style) ? (style as KolamLine) : d.line,
    rounded: q.get('rounded') !== '0',
    palette: q.get('palette') ?? d.palette,
    fill: q.get('fill') ?? d.fill,
    singleLine: q.get('single') === '1',
    mirrors: null,
    draw: draw !== null && DRAWS.includes(draw) ? (draw as KolamDraw) : d.draw,
    noDots: q.get('nodots') === '1',
    weight: num(q.get('weight'), 'weight', d.weight),
    progress: num(q.get('progress'), 'progress', d.progress),
    delay: num(q.get('delay'), 'delay', d.delay),
    duration: q.has('duration') ? num(q.get('duration'), 'duration', 2400) : d.duration,
    period: num(q.get('period'), 'period', d.period),
    color: hex(q.get('line'), d.color), // `line` was the colour before there were line styles; old links keep working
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
    if (s.grid === 'frame' && s.thickness !== d.thickness) q.set('thickness', String(s.thickness));
    if (s.pattern !== d.pattern) q.set('pattern', s.pattern);
    if (s.singleLine) q.set('single', '1');
  }
  if (s.symmetry !== d.symmetry) q.set('symmetry', s.symmetry);
  if (s.density !== d.density) q.set('density', String(s.density));
  if (s.line !== d.line) q.set('style', s.line);
  if (!s.rounded) q.set('rounded', '0');
  if (s.palette !== d.palette) q.set('palette', s.palette);
  if (s.fill !== d.fill) q.set('fill', s.fill);
  if (s.draw !== d.draw) q.set('draw', s.draw);
  if (s.noDots) q.set('nodots', '1');
  if (s.weight !== d.weight) q.set('weight', String(s.weight));
  if (s.progress !== d.progress) q.set('progress', String(s.progress));
  if (s.delay !== d.delay) q.set('delay', String(s.delay));
  if (s.duration !== null) q.set('duration', String(s.duration));
  if (s.period !== d.period) q.set('period', String(s.period));
  if (s.color !== d.color) q.set('line', s.color.slice(1));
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
    if (s.grid === 'frame' && s.thickness !== d.thickness) attrs.push(`thickness="${s.thickness}"`);
    if (s.symmetry !== d.symmetry) attrs.push(`symmetry="${s.symmetry}"`);
    if (s.pattern !== d.pattern) attrs.push(`pattern="${s.pattern}"`);
    if (s.density !== d.density) attrs.push(`density="${s.density}"`);
    if (s.singleLine) attrs.push('single-line');
  }
  if (s.line !== d.line) attrs.push(`line="${s.line}"`);
  if (s.rounded && s.line !== 'pointed') attrs.push('rounded');
  if (s.palette.trim()) attrs.push(`palette="${escapeAttr(s.palette.trim())}"`);
  if (s.fill.trim()) attrs.push(`fill="${escapeAttr(s.fill.trim())}"`);
  if (s.draw !== d.draw) attrs.push(`draw="${s.draw}"`);
  if (s.noDots) attrs.push('no-dots');
  if (s.weight !== d.weight) attrs.push(`weight="${s.weight}"`);
  if (s.progress !== d.progress) attrs.push(`progress="${s.progress}"`);
  if (s.delay !== d.delay) attrs.push(`delay="${s.delay}"`);
  if (s.duration !== null) attrs.push(`duration="${s.duration}"`);
  if (s.period !== d.period) attrs.push(`period="${s.period}"`);
  attrs.push(`style="--kolam:${s.color};--kolam-dot:${s.dot}"`);
  return `<kolam-art ${attrs.join(' ')}></kolam-art>`;
}

/** Line, pulli and floor colours that suit each other. */
export const FLOORS = [
  { name: 'Stone', color: '#f7f4ea', dot: '#eeb04a', bg: '#1b2322' },
  { name: 'Red oxide', color: '#fff6ea', dot: '#f0b64a', bg: '#6d231c' },
  { name: 'Indigo', color: '#f4f6ff', dot: '#ff9f7c', bg: '#22306b' },
  { name: 'Plum', color: '#fdf1f6', dot: '#f2b05e', bg: '#43213f' },
  { name: 'Leaf', color: '#1d4a33', dot: '#b8441c', bg: '#dcead3' },
  { name: 'Paper', color: DEFAULT_STATE.color, dot: DEFAULT_STATE.dot, bg: DEFAULT_STATE.bg },
] as const;

/** What a first visit shows: one chalk line drawn by hand on a stone floor. A link with settings in it shows those instead. */
export const SHOWCASE: PlaygroundState = {
  ...DEFAULT_STATE, cols: 7, singleLine: true, line: 'chalk', weight: 2.8, draw: 'hand',
  color: FLOORS[0].color, dot: FLOORS[0].dot, bg: FLOORS[0].bg,
};

export type SnippetKind = 'html' | 'react' | 'vue' | 'svelte' | 'js' | 'cli';

const js = (v: string): string => `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;
/** Plain double quotes where they are safe in every shell, else single quotes for a Unix shell. */
const sh = (v: string): string => (/["$`\\!%]/.test(v) ? `'${v.replace(/'/g, "'\\''")}'` : `"${v}"`);

/** Code to paste for the current settings. `split` turns a colour list into its colours. */
export function snippetFor(kind: SnippetKind, s: PlaygroundState, split: (v: string) => string[]): string {
  const tag = tagFor(s);
  if (kind === 'html') return `<script type="module">\n  import 'kolam-engine/element';\n</script>\n\n${tag}`;
  if (kind === 'vue') return `<script setup>\nimport 'kolam-engine/vue';\n</script>\n\n<template>\n  ${tag}\n</template>`;
  if (kind === 'svelte') return `<script>\n  import 'kolam-engine/svelte';\n</script>\n\n${tag.replace(/\{/g, '&#123;')}`;
  if (kind === 'react') {
    const style = `style={{ '--kolam': '${s.color}', '--kolam-dot': '${s.dot}' } as React.CSSProperties}`;
    return `import 'kolam-engine/react';\n\nexport const Kolam = () => (\n  ${tag.replace(/style="[^"]*"(?=><\/kolam-art>$)/, () => style)}\n);`;
  }
  const palette = split(s.palette), fill = split(s.fill);
  if (kind === 'cli') {
    const a = ['npx kolam-engine'];
    if (s.mirrors !== null) a.push(`--code ${sh(s.mirrors)}`);
    else {
      a.push(`--seed ${sh(s.seed)}`, `--cols ${s.cols}`);
      if (s.rows !== null && s.rows !== s.cols) a.push(`--rows ${s.rows}`);
      if (s.grid !== 'square') a.push(`--grid ${s.grid}`);
      if (s.grid === 'frame' && s.thickness !== 1) a.push(`--thickness ${s.thickness}`);
      if (s.symmetry !== 'd4') a.push(`--symmetry ${s.symmetry}`);
      if (s.pattern !== 'scatter') a.push(`--pattern ${s.pattern}`);
      if (s.density !== 0.35) a.push(`--density ${s.density}`);
      if (s.singleLine) a.push('--single-line');
    }
    if (s.line !== 'round') a.push(`--line ${s.line}`);
    if (s.rounded && s.line !== 'pointed') a.push('--rounded');
    if (s.weight !== 2.2) a.push(`--weight ${s.weight}`);
    a.push(`--color "${s.color}"`, `--dot-color "${s.dot}"`, `--background "${s.bg}"`);
    if (palette.length) a.push(`--palette ${sh(palette.join(','))}`);
    if (fill.length) a.push(`--fill ${sh(fill.join(','))}`);
    if (s.noDots) a.push('--no-dots');
    return `${a.join(' ')} -o kolam.svg`;
  }
  const line = [s.line === 'round' ? '' : `line: '${s.line}'`, s.rounded && s.line !== 'pointed' ? 'rounded: true' : ''].filter(Boolean).join(', ');
  const design = s.mirrors !== null
    ? `kolamFromCode(${js(s.mirrors)}${line && `, { ${line} }`})`
    : `generateKolam({ ${[
      `cols: ${s.cols}`, `rows: ${s.rows ?? s.cols}`, `seed: ${js(s.seed)}`, `symmetry: '${s.symmetry}'`, `density: ${s.density}`,
      s.grid === 'square' ? '' : `grid: '${s.grid}'`, s.grid === 'frame' ? `thickness: ${s.thickness}` : '', s.pattern === 'scatter' ? '' : `pattern: '${s.pattern}'`, s.singleLine ? 'singleLine: true' : '', line,
    ].filter(Boolean).join(', ')} })`;
  const extras = [
    `dotColor: '${s.dot}'`, `background: '${s.bg}'`, 'padding: 4',
    palette.length ? `palette: [${palette.map(js).join(', ')}]` : '', fill.length ? `fill: [${fill.map(js).join(', ')}]` : '',
  ].filter(Boolean).join(', ');
  const dot = s.noDots ? 0 : Math.max(1.6, +(s.weight * 0.95).toFixed(4));
  return `import { ${s.mirrors !== null ? 'kolamFromCode' : 'generateKolam'}, kolamSvg } from 'kolam-engine';\n\nconst kolam = ${design};\nconst svg = kolamSvg(kolam, '${s.color}', ${s.weight}, ${dot}, { ${extras} });`;
}
