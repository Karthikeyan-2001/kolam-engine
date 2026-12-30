import '../src/element';
import '../src/frame';
import { colours } from '../src/paint';
import { generateKolam, kolamCode, kolamFromCode, kolamPlot, kolamSheet, kolamSvg, type Kolam } from '../src/index';
import { makePdf } from './pdf';
import { MirrorOverlay, clearMirrors, flipMirror } from './editor';
import { DEFAULT_STATE, FLOORS, PRESETS, SHOWCASE, clampField, patchFromCode, queryFromState, snippetFor, stateFromQuery, type PlaygroundState, type SnippetKind } from './state';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const art = $('art');
const frame = document.querySelector('kolam-frame')!;
const root = document.documentElement;
const tile = $('tile');
const tagBox = $<HTMLTextAreaElement>('tag');
const statusEl = $('status');

let state: PlaygroundState = location.search.length > 1 ? stateFromQuery(location.search.slice(1)) : SHOWCASE;
let snippet: SnippetKind = 'html';
/** True while a value is being typed or dragged: the kolam is shown whole, and drawn once the hand rests. */
let busy = false;
let restTimer = 0;
/** The address stays clean until something is changed. */
let touched = false;
let tileMode = false;
let activePreset: string | null = null;
let editing = false;

/** What decides the design. Undo restores these and leaves colours and motion alone. */
const DESIGN_KEYS = ['seed', 'cols', 'rows', 'grid', 'thickness', 'symmetry', 'pattern', 'density', 'singleLine', 'mirrors'] as const;
type Design = Pick<PlaygroundState, (typeof DESIGN_KEYS)[number]>;
const designOf = (s: PlaygroundState): Design => Object.fromEntries(DESIGN_KEYS.map((k) => [k, s[k]])) as unknown as Design;
/** Designs to go back to: one entry for every change to, or loss of, a hand-edited design. */
const past: Design[] = [];

let drawn: { key: string; kolam: Kolam } | null = null;
/** The kolam the settings describe (for `cycle`, the design it starts from). */
function currentKolam(): Kolam {
  const s = state;
  const key = JSON.stringify([designOf(s), s.line, s.rounded]);
  if (drawn?.key !== key) {
    const { seed, cols, grid, thickness, symmetry, pattern, density, singleLine, line, rounded } = s;
    const kolam = (s.mirrors !== null && kolamFromCode(s.mirrors, { line, rounded }))
      || generateKolam({ seed, cols, rows: s.rows ?? cols, grid, thickness, symmetry, pattern, density, singleLine, line, rounded });
    drawn = { key, kolam };
  }
  return drawn.kolam;
}

function facts(k: Kolam): string {
  if (tileMode) return '';
  if (state.draw === 'cycle' && !editing) return 'A new design every period';
  if (k.cols === 1 && k.rows === 1) return 'A single pulli';
  const lines = k.singleLine ? 'one unbroken line' : `${k.loops.length} separate lines`;
  const sym = { d4: 'd4 symmetry', d2: 'd2 symmetry', d1: 'left/right symmetry', r4: 'pinwheel symmetry', r2: 'half-turn symmetry', none: 'no symmetry' }[k.symmetry];
  return `${k.cols} × ${k.rows}${k.grid === 'square' ? '' : ` ${k.grid}`}, ${lines}, ${sym}${state.mirrors !== null ? ', hand-edited' : ''}`;
}

const rowsRaw = (s: PlaygroundState): string => (s.rows === null ? '' : String(s.rows));

/** Write every control from the state (skipping the one being typed in, so the caret is not disturbed). */
function syncControls(except?: HTMLElement): void {
  const set = (id: string, v: string): void => {
    const el = $<HTMLInputElement>(id);
    if (el !== except && el.value !== v) el.value = v;
  };
  set('seed', state.seed); set('cols', String(state.cols)); set('rows', rowsRaw(state));
  set('symmetry', state.symmetry);
  for (const name of ['grid', 'pattern', 'line', 'draw'] as const) {
    for (const radio of document.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)) radio.checked = radio.value === state[name];
  }
  set('density', String(state.density)); set('weight', String(state.weight)); set('progress', String(state.progress));
  set('thickness', String(state.thickness)); set('palette', state.palette); set('fill', state.fill);
  $('thickness-field').hidden = state.grid !== 'frame';
  $('period-field').hidden = state.draw !== 'cycle';
  $<HTMLInputElement>('duration').placeholder = state.draw === 'hand' ? '9000' : '2400';
  set('delay', String(state.delay)); set('duration', state.duration === null ? '' : String(state.duration)); set('period', String(state.period));
  set('color', state.color); set('dot', state.dot); set('bg', state.bg);
  $<HTMLInputElement>('noDots').checked = state.noDots;
  $<HTMLInputElement>('singleLine').checked = state.singleLine;
  $<HTMLInputElement>('rounded').checked = state.rounded;
  $<HTMLInputElement>('rounded').disabled = state.line === 'pointed';
  const code = $<HTMLInputElement>('code');
  if (code !== except) { set('code', kolamCode(currentKolam())); code.removeAttribute('aria-invalid'); }
  $('density-out').textContent = state.density.toFixed(2);
  $('weight-out').textContent = state.weight.toFixed(1);
  $('progress-out').textContent = state.progress.toFixed(2);
}

/** Black or white-ish, whichever reads better on the floor. */
function toneOf(hex: string): 'light' | 'dark' {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? 'light' : 'dark';
}

const aspectOf = (k: Kolam): string => String((k.width + 4) / (k.height + 4));

function tileUrl(): string {
  const svg = kolamSvg(generateKolam({ cols: 6, rows: 6, seed: state.seed, wrap: true, density: 0.3, spacing: 22, rounded: state.rounded }), '#000', 1.6);
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

function render(except?: HTMLElement): void {
  const s = state;
  // The element: set every attribute explicitly (removing the optional ones).
  const attr = (name: string, v: string | null): void => {
    if (v === null) art.removeAttribute(name);
    else if (art.getAttribute(name) !== v) art.setAttribute(name, v);
  };
  attr('seed', s.seed); attr('cols', String(s.cols)); attr('rows', s.rows === null ? null : String(s.rows));
  attr('symmetry', s.symmetry); attr('pattern', s.pattern); attr('density', String(s.density));
  attr('grid', s.grid); attr('thickness', s.grid === 'frame' ? String(s.thickness) : null); attr('line', s.line);
  attr('palette', s.palette.trim() || null); attr('fill', s.fill.trim() || null);
  attr('rounded', s.rounded ? '' : null); attr('single-line', s.singleLine ? '' : null); attr('mirrors', s.mirrors);
  // While editing, the kolam holds still and is complete, so every click shows its result at once.
  attr('draw', editing || busy ? 'none' : s.draw);
  attr('no-dots', s.noDots ? '' : null);
  attr('weight', String(s.weight)); attr('progress', String(editing ? 1 : s.progress));
  attr('delay', String(s.delay)); attr('duration', s.duration === null ? null : String(s.duration)); attr('period', String(s.period));
  attr('label', 'auto');
  // The frame demo shares the seed and the look.
  frame.seed = s.seed;
  frame.line = s.line;
  frame.rounded = s.rounded;
  frame.palette = s.palette.trim() || null;
  frame.fill = s.fill.trim() || null;
  frame.noDots = s.noDots;
  for (const el of [art, frame]) {
    el.style.setProperty('--kolam', s.color);
    el.style.setProperty('--kolam-dot', s.dot);
  }
  const tone = toneOf(s.bg);
  root.dataset.tone = tone;
  root.style.setProperty('--bg', s.bg);
  root.style.setProperty('--ink', tone === 'light' ? '#120c0a' : '#fffaf4');
  document.querySelector('meta[name="theme-color"]')!.setAttribute('content', s.bg);

  const k = currentKolam();
  $('board').hidden = tileMode;
  $('board').style.setProperty('--aspect', aspectOf(k));
  document.querySelector('.stage')!.classList.toggle('tiled', tileMode);
  $('board').style.setProperty('--mark', s.dot);
  overlaySvg.toggleAttribute('hidden', !editing);
  if (editing) overlay.show(k);
  $('edit').setAttribute('aria-pressed', String(editing));
  for (const id of ['join', 'clear', 'hint']) $(id).hidden = !editing;
  $<HTMLButtonElement>('join').disabled = k.singleLine;
  $<HTMLButtonElement>('clear').disabled = ![...k.mirrors.values()].includes(true);
  $<HTMLButtonElement>('undo').disabled = past.length === 0;
  $('facts').textContent = facts(k);
  tile.hidden = !tileMode;
  if (tileMode) {
    const url = tileUrl();
    tile.style.background = s.color;
    tile.style.setProperty('mask-image', url);
    tile.style.setProperty('-webkit-mask-image', url);
    tile.style.setProperty('mask-size', '132px 132px');
    tile.style.setProperty('-webkit-mask-size', '132px 132px');
  }

  tagBox.value = snippetFor(snippet, s, colours);
  syncControls(except);
  showThumbs();
  showWall();
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-floor]')) {
    const f = FLOORS[Number(b.dataset.floor)];
    b.setAttribute('aria-pressed', String(f.bg === s.bg && f.color === s.color && f.dot === s.dot));
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-preset]')) {
    b.setAttribute('aria-pressed', String(b.dataset.preset === activePreset));
  }
  previewSheets();
  if (touched) history.replaceState(null, '', address() + location.hash);
}

/** A link to what is on screen. The plain address is the showcase, so the defaults need a query too. */
const address = (): string => `${location.pathname}?${queryFromState(state) || `seed=${encodeURIComponent(state.seed)}`}`;

/** While a value is changing, show each result whole; draw it when the changes stop. */
function settle(): void {
  busy = true;
  clearTimeout(restTimer);
  restTimer = window.setTimeout(() => { busy = false; render(document.activeElement as HTMLElement); }, 700);
}

/** Replace the state, remembering the design first when a hand edit is made, changed or dropped. */
function setState(next: PlaygroundState): void {
  if (next.mirrors !== state.mirrors) {
    past.push(designOf(state));
    if (past.length > 200) past.shift();
  }
  state = next;
  touched = true;
}

/** Settings that generate a design; changing one replaces a hand-edited kolam (Undo brings it back). */
const GENERATIVE: readonly string[] = ['seed', 'cols', 'rows', 'grid', 'thickness', 'pattern', 'density', 'singleLine'];

function update(patch: Partial<PlaygroundState>, except?: HTMLElement): void {
  const keys = Object.keys(patch);
  let design: Partial<PlaygroundState> = {};
  if (keys.some((k) => GENERATIVE.includes(k))) design = { mirrors: null };
  // While editing, Symmetry only sets how edits repeat, so hold on to the design on screen.
  else if (keys.includes('symmetry')) design = editing ? patchFromCode(kolamCode(currentKolam())) ?? {} : { mirrors: null };
  setState({ ...state, ...design, ...patch });
  activePreset = null;
  tileMode = false;
  if (except) settle();
  render(except);
}

const numberOr = (el: HTMLInputElement, fallback: number): number => {
  const n = el.valueAsNumber;
  return Number.isFinite(n) ? n : fallback;
};

for (const key of ['cols', 'thickness', 'delay', 'period', 'density', 'weight', 'progress'] as const) {
  const el = $<HTMLInputElement>(key);
  el.addEventListener('input', () => {
    if (!Number.isFinite(el.valueAsNumber)) return; // mid-typing; keep the last good value
    update({ [key]: clampField(key, el.valueAsNumber) }, el);
  });
}
$<HTMLInputElement>('duration').addEventListener('input', (e) => {
  const el = e.currentTarget as HTMLInputElement;
  update({ duration: el.value === '' ? null : clampField('duration', numberOr(el, 2400)) }, el);
});
for (const key of ['palette', 'fill'] as const) {
  $<HTMLInputElement>(key).addEventListener('input', (e) => update({ [key]: (e.currentTarget as HTMLInputElement).value }, e.currentTarget as HTMLElement));
}
$<HTMLInputElement>('rows').addEventListener('input', (e) => {
  const el = e.currentTarget as HTMLInputElement;
  update({ rows: el.value === '' ? null : clampField('rows', numberOr(el, 1)) }, el);
});
$<HTMLInputElement>('seed').addEventListener('input', (e) => {
  const el = e.currentTarget as HTMLInputElement;
  update({ seed: el.value === '' ? DEFAULT_STATE.seed : el.value }, el);
});
$<HTMLSelectElement>('symmetry').addEventListener('change', (e) => update({ symmetry: (e.currentTarget as HTMLSelectElement).value as PlaygroundState['symmetry'] }));
const CHOICES = { grid: ['square', 'diamond', 'circle', 'star', 'heart', 'cross', 'hexagon', 'triangle', 'staggered', 'frame'], pattern: ['scatter', 'rings', 'diamonds', 'lattice'], line: ['round', 'pointed', 'double', 'chalk'], draw: ['none', 'enter', 'hand', 'loop', 'cycle'] } as const;
for (const group of document.querySelectorAll<HTMLElement>('.seg[data-for]')) {
  const name = group.dataset.for as keyof typeof CHOICES;
  for (const value of CHOICES[name]) {
    const label = document.createElement('label');
    const radio = Object.assign(document.createElement('input'), { type: 'radio', name, value });
    const text = document.createElement('span');
    text.textContent = value[0].toUpperCase() + value.slice(1);
    if (name === 'grid') {
      // The dots of each shape, as its picture.
      const { dots, width, height } = generateKolam({ cols: 7, rows: 7, seed: '', grid: value as PlaygroundState['grid'] });
      const side = Math.max(width, height);
      text.insertAdjacentHTML('afterbegin', `<svg viewBox="${(width - side) / 2} ${(height - side) / 2} ${side} ${side}" aria-hidden="true">${dots.map((d) => `<circle cx="${d.x}" cy="${d.y}" r="8"/>`).join('')}</svg>`);
    }
    radio.addEventListener('change', () => update({ [name]: value } as Partial<PlaygroundState>));
    label.append(radio, text);
    group.append(label);
  }
}
for (const key of ['color', 'dot', 'bg'] as const) {
  $<HTMLInputElement>(key).addEventListener('input', (e) => update({ [key]: (e.currentTarget as HTMLInputElement).value }, e.currentTarget as HTMLElement));
}
$<HTMLInputElement>('noDots').addEventListener('change', (e) => update({ noDots: (e.currentTarget as HTMLInputElement).checked }));

$<HTMLInputElement>('rounded').addEventListener('change', (e) => update({ rounded: (e.currentTarget as HTMLInputElement).checked }));
$<HTMLInputElement>('singleLine').addEventListener('change', (e) => update({ singleLine: (e.currentTarget as HTMLInputElement).checked }));

$<HTMLInputElement>('code').addEventListener('input', (e) => {
  const el = e.currentTarget as HTMLInputElement;
  const patch = patchFromCode(el.value);
  if (!patch) { el.setAttribute('aria-invalid', 'true'); return; } // mid-typing; keep the last good design
  el.removeAttribute('aria-invalid');
  if (patch.mirrors !== kolamCode(currentKolam())) update(patch, el);
});
// Leaving the box with an unfinished code puts the current one back.
$('code').addEventListener('change', (e) => {
  if ((e.currentTarget as HTMLInputElement).getAttribute('aria-invalid') === 'true') say('That is not a design code.');
  syncControls();
});

function edit(code: string): void {
  const patch = patchFromCode(code);
  if (patch) update(patch);
}
const overlaySvg = document.getElementById('overlay') as unknown as SVGSVGElement;
const overlay = new MirrorOverlay(overlaySvg, (key) => edit(flipMirror(currentKolam(), key, state.symmetry)));

$('edit').addEventListener('click', () => {
  editing = !editing;
  if (editing) { tileMode = false; activePreset = null; }
  render();
});
$('join').addEventListener('click', () => {
  const joined = kolamFromCode(kolamCode(currentKolam()), { singleLine: true });
  if (joined) edit(kolamCode(joined));
});
$('clear').addEventListener('click', () => edit(clearMirrors(currentKolam())));

function undo(): void {
  const last = past.pop();
  if (!last) return;
  state = { ...state, ...last };
  activePreset = null;
  tileMode = false;
  render();
}
$('undo').addEventListener('click', undo);
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return;
  // Text boxes keep their own undo.
  if ((e.target as Element).closest('input, textarea') || past.length === 0) return;
  e.preventDefault();
  undo();
});

$('shuffle').addEventListener('click', () => {
  // Small grids have few designs, so skip seeds that would draw the one on screen again.
  const seen = tileMode ? '' : kolamCode(currentKolam());
  for (let i = 0; i < 20; i++) {
    update({ seed: Math.random().toString(36).slice(2, 8) });
    if (kolamCode(currentKolam()) !== seen) break;
  }
});
// Something quite different: a new shape, size, symmetry, pattern and line, in the colours on screen.
$('surprise').addEventListener('click', () => {
  const one = <T>(from: readonly T[]): T => from[Math.floor(Math.random() * from.length)];
  const grid = one(CHOICES.grid);
  const cols = 5 + Math.floor(Math.random() * 7);
  setState({
    ...DEFAULT_STATE, color: state.color, dot: state.dot, bg: state.bg,
    seed: Math.random().toString(36).slice(2, 8), grid, cols, symmetry: one(['d4', 'd4', 'd2', 'r4', 'r4', 'r2']),
    pattern: one(['scatter', 'scatter', 'rings', 'diamonds', 'lattice']), singleLine: Math.random() < 0.3,
    line: one(CHOICES.line), weight: 2.6, draw: 'enter',
  });
  editing = false;
  busy = false;
  activePreset = null;
  tileMode = false;
  render();
});
$('reset').addEventListener('click', () => update({ ...DEFAULT_STATE }));

// Draw the kolam once more, also when it is set to stand still.
$('replay').addEventListener('click', () => {
  if (tileMode) return;
  editing = false;
  busy = false;
  render();
  art.removeAttribute('draw');
  art.setAttribute('draw', state.draw === 'none' ? 'enter' : state.draw);
});

FLOORS.forEach((f, i) => {
  const b = Object.assign(document.createElement('button'), { type: 'button', title: f.name });
  b.dataset.floor = String(i);
  b.setAttribute('aria-label', f.name);
  b.style.cssText = `--c:${f.bg};--l:${f.color};--d:${f.dot}`;
  b.addEventListener('click', () => {
    const keep = { tileMode, activePreset };
    update({ color: f.color, dot: f.dot, bg: f.bg });
    ({ tileMode, activePreset } = keep);
    render();
  });
  $('floors').append(b);
});

type PresetName = keyof typeof PRESETS;
/** A preset sets the shape and motion; the seed and, unless it brings its own, the colours stay. */
const withPreset = (name: PresetName): PlaygroundState => {
  const { seed, color, dot, bg } = state;
  return { ...DEFAULT_STATE, seed, color, dot, bg, ...PRESETS[name] };
};
const thumbs = new Map<PresetName, HTMLElement>();
for (const name of Object.keys(PRESETS) as PresetName[]) {
  const b = Object.assign(document.createElement('button'), { type: 'button' });
  b.dataset.preset = name;
  const pic = document.createElement('span');
  pic.className = 'thumb';
  const inner = document.createElement(name === 'tile' ? 'i' : 'kolam-art');
  pic.append(inner);
  b.append(pic, name[0].toUpperCase() + name.slice(1));
  thumbs.set(name, inner);
  const shape = withPreset(name);
  inner.style.setProperty('--aspect', aspectOf(generateKolam({ cols: shape.cols, rows: shape.rows ?? shape.cols, grid: shape.grid, seed: '' })));
  b.addEventListener('click', () => {
    setState(withPreset(name));
    editing = false;
    busy = false;
    activePreset = name;
    tileMode = name === 'tile';
    render();
  });
  // A look at how it will be drawn.
  b.addEventListener('pointerenter', () => { if (name !== 'tile') { inner.setAttribute('duration', '1100'); inner.setAttribute('draw', 'enter'); } });
  b.addEventListener('pointerleave', () => inner.removeAttribute('draw'));
  $('presets').append(b);
}

/** The presets, drawn small from the current seed and colours. */
function showThumbs(): void {
  for (const [name, el] of thumbs) {
    const s = withPreset(name);
    if (name === 'tile') {
      el.style.background = s.color;
      for (const p of ['mask-image', '-webkit-mask-image']) el.style.setProperty(p, tileUrl());
      continue;
    }
    const attrs: Record<string, string | null> = {
      seed: s.seed, cols: String(s.cols), rows: s.rows === null ? null : String(s.rows), grid: s.grid, symmetry: s.symmetry, pattern: s.pattern, density: String(s.density),
      line: s.line, rounded: s.rounded ? '' : null, palette: s.palette || null, fill: s.fill || null, 'single-line': s.singleLine ? '' : null, weight: String(Math.max(3, s.weight)),
    };
    for (const [key, v] of Object.entries(attrs)) {
      if (v === null) el.removeAttribute(key);
      else if (el.getAttribute(key) !== v) el.setAttribute(key, v);
    }
    // Colours made for another floor would vanish on this one.
    el.style.setProperty('--kolam', PRESETS[name].color ? state.color : s.color);
    el.style.setProperty('--kolam-dot', PRESETS[name].dot ? state.dot : s.dot);
    if (PRESETS[name].bg && s.bg !== state.bg) { el.removeAttribute('palette'); }
  }
}

/** Designs on the wall: each is loaded into the playground by a click. */
const WALL: (Partial<PlaygroundState> & { name: string; seed: string })[] = [
  { name: 'One unbroken line', seed: 'Meena & Arjun', cols: 11, grid: 'diamond', singleLine: true },
  { name: 'Heart', seed: 'frame', cols: 9, grid: 'heart' },
  { name: 'Pinwheel', seed: 'wind', cols: 7, symmetry: 'r4' },
  { name: 'Star', seed: 'star', cols: 11, grid: 'star' },
  { name: 'Nested diamonds', seed: 'a', cols: 9, pattern: 'diamonds' },
  { name: 'Double line', seed: 'Thomas', cols: 7, line: 'double' },
  { name: 'Pointed turns', seed: 'Farida', cols: 6, line: 'pointed' },
  { name: 'Hexagon', seed: 'net', cols: 6, rows: 9, grid: 'hexagon' },
  { name: 'Frame', seed: 'frame', cols: 7, grid: 'frame', thickness: 2 },
];
const wallArt: HTMLElement[] = [];
const seen = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target } of entries) {
    if (!isIntersecting) continue;
    seen.unobserve(target);
    const i = Number((target as HTMLElement).dataset.wall), w = WALL[i];
    const el = document.createElement('kolam-art');
    for (const [key, v] of Object.entries({ seed: w.seed, cols: w.cols, rows: w.rows ?? w.cols, thickness: w.thickness ?? 1, grid: w.grid ?? 'square', symmetry: w.symmetry ?? 'd4', pattern: w.pattern ?? 'scatter', line: w.line ?? 'round', rounded: '', weight: 2.4, draw: 'enter', duration: i ? 2000 : 5000, delay: i * 120 })) el.setAttribute(key, String(v));
    if (w.singleLine) el.setAttribute('single-line', '');
    target.append(el);
    wallArt.push(el);
    showWall();
  }
}, { threshold: 0.25 });
WALL.forEach((w, i) => {
  const b = Object.assign(document.createElement('button'), { type: 'button' });
  const pic = document.createElement('span');
  pic.className = 'pic';
  pic.dataset.wall = String(i);
  b.append(pic, w.name);
  b.addEventListener('click', () => {
    const { color, dot, bg } = state;
    const { name: _, ...design } = w;
    setState({ ...DEFAULT_STATE, color, dot, bg, draw: 'enter', ...design });
    editing = false;
    busy = false;
    activePreset = null;
    tileMode = false;
    render();
    $('studio').scrollIntoView();
    $('replay').focus({ preventScroll: true });
  });
  $('wall').append(b);
  seen.observe(pic);
});
function showWall(): void {
  for (const el of wallArt) {
    el.style.setProperty('--kolam', state.color);
    el.style.setProperty('--kolam-dot', state.dot);
  }
}

const KINDS: [SnippetKind, string][] = [['html', 'HTML'], ['react', 'React'], ['vue', 'Vue'], ['svelte', 'Svelte'], ['js', 'JavaScript'], ['cli', 'Command line']];
const tabs = KINDS.map(([kind, name]) => {
  const b = Object.assign(document.createElement('button'), { type: 'button', id: `tab-${kind}`, textContent: name });
  b.setAttribute('role', 'tab');
  b.setAttribute('aria-controls', 'tabpanel');
  b.addEventListener('click', () => pickTab(kind));
  $('tabs').append(b);
  return b;
});
function pickTab(kind: SnippetKind): void {
  snippet = kind;
  KINDS.forEach(([k], i) => {
    tabs[i].setAttribute('aria-selected', String(k === kind));
    tabs[i].tabIndex = k === kind ? 0 : -1;
  });
  $('tabpanel').setAttribute('aria-labelledby', `tab-${kind}`);
  $('install').hidden = kind === 'cli'; // npx fetches it
  tagBox.value = snippetFor(kind, state, colours);
}
$('tabs').addEventListener('keydown', (e) => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  const next = (KINDS.findIndex(([k]) => k === snippet) + step + KINDS.length) % KINDS.length;
  pickTab(KINDS[next][0]);
  tabs[next].focus();
});

const words = $('words');
words.setAttribute('contenteditable', 'plaintext-only');
if (words.contentEditable !== 'plaintext-only') words.setAttribute('contenteditable', 'true');

let statusTimer = 0;
function say(msg: string): void {
  statusEl.textContent = msg;
  statusEl.classList.add('on');
  clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => statusEl.classList.remove('on'), 2500);
}

$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(tagBox.value);
    say('Code copied.');
  } catch {
    tagBox.select();
    say('Press Ctrl+C to copy.');
  }
});

$('share').addEventListener('click', async () => {
  const link = location.origin + address();
  try {
    await navigator.clipboard.writeText(link);
    say('Link copied.');
  } catch {
    history.replaceState(null, '', link);
    say('Copy the link from the address bar.');
  }
});

/** The kolam as it looks on the page, as one SVG file. */
function pictureSvg(background?: string): string {
  const s = state;
  const full = currentKolam();
  // Like the element, a 1x1 grid is the dot alone.
  const alone = full.cols === 1 && full.rows === 1;
  const k = alone ? { ...full, loops: [], strands: [] } : full;
  return kolamSvg(k, s.color, s.weight, s.noDots ? 0 : Math.max(1.6, +(s.weight * 0.95).toFixed(4)), {
    palette: colours(s.palette), fill: alone ? [] : colours(s.fill), dotColor: s.dot, background, padding: Math.max(2, s.weight),
  });
}

/** Paint an SVG onto a canvas whose longer side is `side` pixels. */
async function toCanvas(svg: string, side: number): Promise<HTMLCanvasElement> {
  const img = new Image();
  img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  await new Promise((done, fail) => { img.onload = done; img.onerror = fail; });
  const scale = side / Math.max(img.naturalWidth, img.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> =>
  new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('no image'))), type, quality));

const paperOf = (): 'a4' | 'letter' => (document.querySelector<HTMLInputElement>('[name="paper"]:checked')?.value === 'letter' ? 'letter' : 'a4');
const PAPER_MM = { a4: [210, 297], letter: [215.9, 279.4] } as const;
/** The pages to trace, as SVG. */
function sheetPages(): string[] {
  const k = currentKolam(), title = state.mirrors !== null ? '' : state.seed, paper = paperOf();
  const pages = [kolamSheet(k, { title, paper, arrows: $<HTMLInputElement>('trace-arrows').checked })];
  if ($<HTMLInputElement>('trace-dots').checked) pages.push(kolamSheet(k, { title, paper, guide: false }));
  return pages;
}

/** The same pages as a PDF, at 300 dots to the inch. */
async function sheetPdf(): Promise<Blob> {
  const [w, h] = PAPER_MM[paperOf()], pages = [];
  for (const svg of sheetPages()) {
    const canvas = await toCanvas(svg, Math.round((h / 25.4) * 300));
    const jpeg = new Uint8Array(await (await toBlob(canvas, 'image/jpeg', 0.94)).arrayBuffer());
    pages.push({ jpeg, pixels: [canvas.width, canvas.height] as [number, number], size: [w, h] as [number, number] });
  }
  return new Blob([makePdf(pages)], { type: 'application/pdf' });
}

let sheetSeen = false, sheetTimer = 0, sheetKey = '';
/** Redraw the previews once the hand rests, and only when they can be seen. */
function previewSheets(): void {
  clearTimeout(sheetTimer);
  if (!sheetSeen) return;
  sheetTimer = window.setTimeout(() => {
    const pages = sheetPages(), key = pages.join();
    if (key === sheetKey) return;
    sheetKey = key;
    $('sheets').classList.toggle('one', pages.length === 1);
    $('sheets').classList.toggle('letter', paperOf() === 'letter');
    [$<HTMLImageElement>('sheet-1'), $<HTMLImageElement>('sheet-2')].forEach((img, i) => {
      img.hidden = i >= pages.length;
      if (!img.hidden) img.src = `data:image/svg+xml,${encodeURIComponent(pages[i])}`;
    });
    $<HTMLImageElement>('sheet-1').alt = $<HTMLInputElement>('trace-arrows').checked
      ? 'Page 1: the kolam to trace, with numbered starts and arrows, and small pictures of it growing' : 'Page 1: the kolam as a dotted line to trace';
  }, 250);
}
new IntersectionObserver((all) => { sheetSeen = all[all.length - 1].isIntersecting; previewSheets(); }, { rootMargin: '300px' }).observe($('trace'));
if (/^en-(US|CA)$/.test(navigator.language)) document.querySelector<HTMLInputElement>('[name="paper"][value="letter"]')!.checked = true;
$('trace').addEventListener('change', previewSheets);
$('trace-pdf').addEventListener('click', () => download('sheet'));
$('trace-print').addEventListener('click', () => {
  const [w, h] = PAPER_MM[paperOf()];
  document.getElementById('print-frame')?.remove();
  const page = document.createElement('iframe');
  page.id = 'print-frame';
  page.title = 'Pages to print';
  page.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  page.addEventListener('load', () => { page.contentWindow!.focus(); page.contentWindow!.print(); });
  page.srcdoc = `<!doctype html><title>Kolam to trace</title><style>@page{size:${w}mm ${h}mm;margin:0}body{margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}svg{display:block}body>svg+svg{break-before:page}body>svg{height:${h - 0.5}mm}</style>${sheetPages().join('')}`;
  document.body.append(page);
});

type Format = 'svg' | 'png' | 'sheet' | 'plot';
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-format]')) b.addEventListener('click', () => download(b.dataset.format as Format));
async function download(format: Format): Promise<void> {
  const s = state;
  const named = s.mirrors !== null ? 'design' : s.seed;
  const svgBlob = (svg: string): Blob => new Blob([svg], { type: 'image/svg+xml' });
  let blob: Blob;
  try {
    if (format === 'png') blob = await toBlob(await toCanvas(pictureSvg(s.bg), 2048), 'image/png');
    else if (format === 'sheet') blob = await sheetPdf();
    else if (format === 'plot') blob = svgBlob(kolamPlot(currentKolam()));
    else blob = svgBlob(pictureSvg());
  } catch {
    say('The browser could not make that file.');
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `kolam-${named.replace(/[^\w.-]+/g, '_')}${format === 'sheet' ? '-to-trace' : format === 'plot' ? '-plot' : ''}.${format === 'png' ? 'png' : format === 'sheet' ? 'pdf' : 'svg'}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  say('Downloaded.');
}

$('panel').addEventListener('submit', (e) => e.preventDefault());
pickTab('html');
render();
