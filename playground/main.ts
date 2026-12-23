import '../src/element';
import '../src/frame';
import { colours } from '../src/paint';
import { generateKolam, kolamCode, kolamFromCode, kolamPlot, kolamSheet, kolamSvg, kolamTile, type Kolam } from '../src/index';
import { MirrorOverlay, clearMirrors, flipMirror } from './editor';
import { DEFAULT_STATE, PRESETS, clampField, patchFromCode, queryFromState, stateFromQuery, tagFor, type PlaygroundState } from './state';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const art = $('art');
const frame = document.querySelector('kolam-frame')!;
const canvas = $('canvas');
const tile = $('tile');
const tagBox = $<HTMLTextAreaElement>('tag');
const statusEl = $('status');

let state: PlaygroundState = stateFromQuery(location.search.slice(1));
let tileMode = false;
let activePreset: string | null = null;
let editing = false;

/** What decides the design. Undo restores these and leaves colours and motion alone. */
const DESIGN_KEYS = ['seed', 'cols', 'rows', 'grid', 'thickness', 'symmetry', 'density', 'singleLine', 'mirrors'] as const;
type Design = Pick<PlaygroundState, (typeof DESIGN_KEYS)[number]>;
const designOf = (s: PlaygroundState): Design => Object.fromEntries(DESIGN_KEYS.map((k) => [k, s[k]])) as unknown as Design;
/** Designs to go back to: one entry for every change to, or loss of, a hand-edited design. */
const past: Design[] = [];

let drawn: { key: string; kolam: Kolam } | null = null;
/** The kolam the settings describe (for `cycle`, the design it starts from). */
function currentKolam(): Kolam {
  const s = state;
  const key = JSON.stringify([designOf(s), s.line]);
  if (drawn?.key !== key) {
    const { seed, cols, grid, thickness, symmetry, density, singleLine, line } = s;
    const kolam = (s.mirrors !== null && kolamFromCode(s.mirrors, { line }))
      || generateKolam({ seed, cols, rows: s.rows ?? cols, grid, thickness, symmetry, density, singleLine, line });
    drawn = { key, kolam };
  }
  return drawn.kolam;
}

function facts(k: Kolam): string {
  if (tileMode) return '';
  if (state.draw === 'cycle' && !editing) return 'A new design every period';
  if (k.cols === 1 && k.rows === 1) return 'A single pulli';
  const lines = k.singleLine ? 'one unbroken line' : `${k.loops.length} separate lines`;
  const sym = { d4: 'd4 symmetry', d2: 'd2 symmetry', d1: 'left/right symmetry', none: 'no mirror symmetry' }[k.symmetry];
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
  set('grid', state.grid); set('symmetry', state.symmetry); set('draw', state.draw);
  set('density', String(state.density)); set('weight', String(state.weight)); set('progress', String(state.progress));
  set('thickness', String(state.thickness)); set('line', state.line); set('palette', state.palette); set('fill', state.fill);
  $('thickness-field').hidden = state.grid !== 'frame';
  $<HTMLInputElement>('duration').placeholder = state.draw === 'hand' ? '9000' : '2400';
  set('delay', String(state.delay)); set('duration', state.duration === null ? '' : String(state.duration)); set('period', String(state.period));
  set('color', state.color); set('dot', state.dot); set('bg', state.bg);
  $<HTMLInputElement>('noDots').checked = state.noDots;
  $<HTMLInputElement>('singleLine').checked = state.singleLine;
  const code = $<HTMLInputElement>('code');
  if (code !== except) { set('code', kolamCode(currentKolam())); code.removeAttribute('aria-invalid'); }
  $('density-out').textContent = state.density.toFixed(2);
  $('weight-out').textContent = state.weight.toFixed(1);
  $('progress-out').textContent = state.progress.toFixed(2);
}

function tileUrl(): string {
  const svg = kolamSvg(kolamTile(state.seed), '#000', 1.6);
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
  attr('symmetry', s.symmetry); attr('density', String(s.density));
  attr('grid', s.grid); attr('thickness', s.grid === 'frame' ? String(s.thickness) : null); attr('line', s.line);
  attr('palette', s.palette.trim() || null); attr('fill', s.fill.trim() || null);
  attr('single-line', s.singleLine ? '' : null); attr('mirrors', s.mirrors);
  // While editing, the kolam holds still and is complete, so every click shows its result at once.
  attr('draw', editing ? 'none' : s.draw);
  attr('no-dots', s.noDots ? '' : null);
  attr('weight', String(s.weight)); attr('progress', String(editing ? 1 : s.progress));
  attr('delay', String(s.delay)); attr('duration', s.duration === null ? null : String(s.duration)); attr('period', String(s.period));
  attr('label', 'auto');
  // The frame demo shares the seed and the look.
  frame.seed = s.seed;
  frame.line = s.line;
  frame.palette = s.palette.trim() || null;
  frame.fill = s.fill.trim() || null;
  frame.noDots = s.noDots;
  for (const el of [art, frame]) {
    el.style.setProperty('--kolam', s.color);
    el.style.setProperty('--kolam-dot', s.dot);
  }
  canvas.style.setProperty('--bg', s.bg);

  const k = currentKolam();
  $('board').hidden = tileMode;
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

  tagBox.value = tagFor(s);
  syncControls(except);
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-preset]')) {
    b.setAttribute('aria-pressed', String(b.dataset.preset === activePreset));
  }
  const q = queryFromState(s);
  history.replaceState(null, '', q ? `?${q}` : location.pathname);
}

/** Replace the state, remembering the design first when a hand edit is made, changed or dropped. */
function setState(next: PlaygroundState): void {
  if (next.mirrors !== state.mirrors) {
    past.push(designOf(state));
    if (past.length > 200) past.shift();
  }
  state = next;
}

/** Settings that generate a design; changing one replaces a hand-edited kolam (Undo brings it back). */
const GENERATIVE: readonly string[] = ['seed', 'cols', 'rows', 'grid', 'thickness', 'density', 'singleLine'];

function update(patch: Partial<PlaygroundState>, except?: HTMLElement): void {
  const keys = Object.keys(patch);
  let design: Partial<PlaygroundState> = {};
  if (keys.some((k) => GENERATIVE.includes(k))) design = { mirrors: null };
  // While editing, Symmetry only sets how edits repeat, so hold on to the design on screen.
  else if (keys.includes('symmetry')) design = editing ? patchFromCode(kolamCode(currentKolam())) ?? {} : { mirrors: null };
  setState({ ...state, ...design, ...patch });
  activePreset = null;
  tileMode = false;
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
for (const key of ['grid', 'symmetry', 'line', 'draw'] as const) {
  $<HTMLSelectElement>(key).addEventListener('change', (e) => update({ [key]: (e.currentTarget as HTMLSelectElement).value } as Partial<PlaygroundState>));
}
for (const key of ['color', 'dot', 'bg'] as const) {
  $<HTMLInputElement>(key).addEventListener('input', (e) => update({ [key]: (e.currentTarget as HTMLInputElement).value }, e.currentTarget as HTMLElement));
}
$<HTMLInputElement>('noDots').addEventListener('change', (e) => update({ noDots: (e.currentTarget as HTMLInputElement).checked }));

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
  update({ seed: Math.random().toString(36).slice(2, 8) });
});
$('reset').addEventListener('click', () => update({ ...DEFAULT_STATE }));

for (const b of document.querySelectorAll<HTMLButtonElement>('[data-preset]')) {
  b.addEventListener('click', () => {
    const name = b.dataset.preset as keyof typeof PRESETS;
    // A preset sets the shape and motion; seed and colours stay as the visitor chose them.
    const { seed, color, dot, bg } = state;
    setState({ ...DEFAULT_STATE, seed, color, dot, bg, ...PRESETS[name] });
    editing = false;
    activePreset = name;
    tileMode = name === 'tile';
    render();
  });
}

let statusTimer = 0;
function say(msg: string): void {
  statusEl.textContent = msg;
  clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => { statusEl.textContent = ''; }, 2500);
}

$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(tagBox.value);
    say('Copied.');
  } catch {
    tagBox.select();
    say('Press Ctrl+C to copy.');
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
async function toPng(svg: string, side: number): Promise<Blob> {
  const img = new Image();
  img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  await new Promise((done, fail) => { img.onload = done; img.onerror = fail; });
  const scale = side / Math.max(img.naturalWidth, img.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('no image'))), 'image/png'));
}

$('download').addEventListener('click', async () => {
  const s = state;
  const format = $<HTMLSelectElement>('format').value;
  const named = s.mirrors !== null ? 'design' : s.seed;
  const svgBlob = (svg: string): Blob => new Blob([svg], { type: 'image/svg+xml' });
  let blob: Blob;
  try {
    if (format === 'png') blob = await toPng(pictureSvg(s.bg), 2048);
    else if (format === 'sheet') blob = svgBlob(kolamSheet(currentKolam(), { title: s.mirrors !== null ? '' : s.seed }));
    else if (format === 'plot') blob = svgBlob(kolamPlot(currentKolam()));
    else blob = svgBlob(pictureSvg());
  } catch {
    say('The browser could not make that file.');
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `kolam-${named.replace(/[^\w.-]+/g, '_')}${format === 'sheet' ? '-sheet' : format === 'plot' ? '-plot' : ''}.${format === 'png' ? 'png' : 'svg'}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  say('Downloaded.');
});

$('panel').addEventListener('submit', (e) => e.preventDefault());
render();
