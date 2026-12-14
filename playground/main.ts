import '../src/element';
import { generateKolam, kolamSvg, kolamTile } from '../src/index';
import { DEFAULT_STATE, PRESETS, clampField, queryFromState, stateFromQuery, tagFor, type PlaygroundState } from './state';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const art = $('art');
const canvas = $('canvas');
const tile = $('tile');
const tagBox = $<HTMLTextAreaElement>('tag');
const statusEl = $('status');

let state: PlaygroundState = stateFromQuery(location.search.slice(1));
let tileMode = false;
let activePreset: string | null = null;

const rowsRaw = (s: PlaygroundState): string => (s.rows === null ? '' : String(s.rows));

/** Write every control from the state (skipping the one being typed in, so the caret is not disturbed). */
function syncControls(except?: HTMLElement): void {
  const set = (id: string, v: string): void => {
    const el = $<HTMLInputElement>(id);
    if (el !== except && el.value !== v) el.value = v;
  };
  set('seed', state.seed); set('cols', String(state.cols)); set('rows', rowsRaw(state));
  set('symmetry', state.symmetry); set('draw', state.draw);
  set('density', String(state.density)); set('weight', String(state.weight)); set('progress', String(state.progress));
  set('delay', String(state.delay)); set('duration', String(state.duration)); set('period', String(state.period));
  set('line', state.line); set('dot', state.dot); set('bg', state.bg);
  $<HTMLInputElement>('noDots').checked = state.noDots;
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
  attr('symmetry', s.symmetry); attr('density', String(s.density)); attr('draw', s.draw);
  attr('no-dots', s.noDots ? '' : null);
  attr('weight', String(s.weight)); attr('progress', String(s.progress));
  attr('delay', String(s.delay)); attr('duration', String(s.duration)); attr('period', String(s.period));
  attr('label', `Kolam for seed ${s.seed}`);
  art.style.setProperty('--kolam', s.line);
  art.style.setProperty('--kolam-dot', s.dot);
  canvas.style.setProperty('--bg', s.bg);

  art.hidden = tileMode;
  tile.hidden = !tileMode;
  if (tileMode) {
    const url = tileUrl();
    tile.style.background = s.line;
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

function update(patch: Partial<PlaygroundState>, except?: HTMLElement): void {
  state = { ...state, ...patch };
  activePreset = null;
  tileMode = false;
  render(except);
}

const numberOr = (el: HTMLInputElement, fallback: number): number => {
  const n = el.valueAsNumber;
  return Number.isFinite(n) ? n : fallback;
};

for (const key of ['cols', 'delay', 'duration', 'period', 'density', 'weight', 'progress'] as const) {
  const el = $<HTMLInputElement>(key);
  el.addEventListener('input', () => {
    if (!Number.isFinite(el.valueAsNumber)) return; // mid-typing; keep the last good value
    update({ [key]: clampField(key, el.valueAsNumber) }, el);
  });
}
$<HTMLInputElement>('rows').addEventListener('input', (e) => {
  const el = e.currentTarget as HTMLInputElement;
  update({ rows: el.value === '' ? null : clampField('rows', numberOr(el, 1)) }, el);
});
$<HTMLInputElement>('seed').addEventListener('input', (e) => {
  const el = e.currentTarget as HTMLInputElement;
  update({ seed: el.value === '' ? DEFAULT_STATE.seed : el.value }, el);
});
for (const key of ['symmetry', 'draw'] as const) {
  $<HTMLSelectElement>(key).addEventListener('change', (e) => update({ [key]: (e.currentTarget as HTMLSelectElement).value } as Partial<PlaygroundState>));
}
for (const key of ['line', 'dot', 'bg'] as const) {
  $<HTMLInputElement>(key).addEventListener('input', (e) => update({ [key]: (e.currentTarget as HTMLInputElement).value }, e.currentTarget as HTMLElement));
}
$<HTMLInputElement>('noDots').addEventListener('change', (e) => update({ noDots: (e.currentTarget as HTMLInputElement).checked }));

$('shuffle').addEventListener('click', () => {
  update({ seed: Math.random().toString(36).slice(2, 8) });
});
$('reset').addEventListener('click', () => update({ ...DEFAULT_STATE }));

for (const b of document.querySelectorAll<HTMLButtonElement>('[data-preset]')) {
  b.addEventListener('click', () => {
    const name = b.dataset.preset as keyof typeof PRESETS;
    // A preset sets the shape and motion; seed and colours stay as the visitor chose them.
    const { seed, line, dot, bg } = state;
    state = { ...DEFAULT_STATE, seed, line, dot, bg, ...PRESETS[name] };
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

$('download').addEventListener('click', () => {
  const s = state;
  const k = generateKolam({ cols: s.cols, rows: s.rows ?? s.cols, seed: s.seed, symmetry: s.symmetry, density: s.density });
  const dotR = s.noDots ? 0 : Math.max(1.6, +(s.weight * 0.95).toFixed(4));
  // Same line weight and dot radius as the element; 2 units of padding keep thick strokes from clipping.
  let svg = kolamSvg(k, s.line, s.weight, dotR);
  svg = svg.replace(/(<svg[^>]*?) width="[\d.]+" height="[\d.]+" viewBox="0 0 ([\d.]+) ([\d.]+)"/, (_m, head: string, w: string, h: string) =>
    `${head} width="${+w + 4}" height="${+h + 4}" viewBox="-2 -2 ${+w + 4} ${+h + 4}"`);
  // kolamSvg paints the pullis in the line colour; use the pulli colour instead.
  svg = svg.replace(/(<circle [^>]*?)fill="[^"]*"/g, `$1fill="${s.dot}"`);
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `kolam-${s.seed.replace(/[^\w.-]+/g, '_')}.svg`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  say('SVG downloaded.');
});

$('panel').addEventListener('submit', (e) => e.preventDefault());
render();
