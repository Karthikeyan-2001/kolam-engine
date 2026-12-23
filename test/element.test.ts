// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { generateKolam, hashSeed, kolamCode } from '../src/index';
import '../src/element';

async function mount(html: string): Promise<HTMLElement> {
  const host = document.createElement('div');
  host.innerHTML = html;
  const el = host.firstElementChild as HTMLElement;
  document.body.appendChild(el);
  await Promise.resolve();
  return el;
}

const paths = (el: Element) => [...el.shadowRoot!.querySelectorAll<SVGPathElement>('path.kolam-line')];
const dots = (el: Element) => [...el.shadowRoot!.querySelectorAll('circle.kolam-dot')];
const d = (el: Element) => paths(el).map((p) => p.getAttribute('d'));

describe('<kolam-art> still render', () => {
  it('renders the same kolam as generateKolam with app-kolam defaults', async () => {
    const el = await mount('<kolam-art seed="M-014"></kolam-art>');
    const k = generateKolam({ cols: 5, rows: 5, seed: 'M-014', symmetry: 'd4', density: 0.35 });
    expect(d(el)).toEqual(k.loops);
    expect(dots(el)).toHaveLength(25);
    expect(el.shadowRoot!.querySelector('svg')!.getAttribute('viewBox')).toBe('-2 -2 124 124');
    expect(el.shadowRoot!.querySelector('svg')!.getAttribute('part')).toBe('svg');
  });

  it('rows defaults to cols, and attributes map to options', async () => {
    const el = await mount('<kolam-art seed="s" cols="6" rows="2" symmetry="d2" density="0.12"></kolam-art>');
    expect(d(el)).toEqual(generateKolam({ cols: 6, rows: 2, seed: 's', symmetry: 'd2', density: 0.12 }).loops);
    const sq = await mount('<kolam-art seed="s" cols="4"></kolam-art>');
    expect(d(sq)).toEqual(generateKolam({ cols: 4, rows: 4, seed: 's', symmetry: 'd4', density: 0.35 }).loops);
  });

  it('weight sets stroke width and dot radius', async () => {
    const el = await mount('<kolam-art seed="w" weight="3"></kolam-art>');
    expect(paths(el).every((p) => p.getAttribute('stroke-width') === '3')).toBe(true);
    expect(dots(el).every((c) => c.getAttribute('r') === '2.85')).toBe(true);
    const thin = await mount('<kolam-art seed="w" weight="1"></kolam-art>');
    expect(dots(thin).every((c) => c.getAttribute('r') === '1.6')).toBe(true);
  });

  it('no-dots hides the pullis', async () => {
    const el = await mount('<kolam-art seed="n" no-dots></kolam-art>');
    expect(dots(el)).toHaveLength(0);
  });

  it('progress below 1 draws only the main loop', async () => {
    const el = await mount('<kolam-art seed="p" progress="0.3"></kolam-art>');
    expect(paths(el)).toHaveLength(1);
    expect(paths(el)[0].style.strokeDasharray).toBe('0.3 1');
  });

  it('batches changes into one redraw', async () => {
    const el = (await mount('<kolam-art seed="a"></kolam-art>')) as any;
    const svg = el.shadowRoot.querySelector('svg') as SVGElement;
    let added = 0;
    const obs = new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) if ((n as Element).tagName?.toLowerCase() === 'g') added++;
    });
    obs.observe(svg, { childList: true });
    el.seed = 'b';
    el.cols = 4;
    el.weight = 3;
    await Promise.resolve();
    await Promise.resolve();
    obs.disconnect();
    expect(added).toBe(1);
    expect(d(el)).toEqual(generateKolam({ cols: 4, rows: 4, seed: 'b', symmetry: 'd4', density: 0.35 }).loops);
    expect(paths(el)[0].getAttribute('stroke-width')).toBe('3');
  });

  it('properties reflect attributes', async () => {
    const el = (await mount('<kolam-art></kolam-art>')) as any;
    expect(el.symmetry).toBe('d4');
    el.cols = 7;
    expect(el.getAttribute('cols')).toBe('7');
    el.noDots = true;
    expect(el.getAttribute('no-dots')).toBe('');
    el.noDots = false;
    expect(el.hasAttribute('no-dots')).toBe(false);
  });

  it('is decorative unless labelled', async () => {
    const plain = await mount('<kolam-art seed="x"></kolam-art>');
    expect(plain.getAttribute('aria-hidden')).toBe('true');
    expect(plain.hasAttribute('role')).toBe(false);
    const named = await mount('<kolam-art seed="x" label="Wedding kolam"></kolam-art>');
    expect(named.getAttribute('role')).toBe('img');
    expect(named.getAttribute('aria-label')).toBe('Wedding kolam');
    expect(named.hasAttribute('aria-hidden')).toBe(false);
  });

  it('bad attribute values fall back', async () => {
    const abc = await mount('<kolam-art seed="b" cols="abc"></kolam-art>');
    expect(dots(abc)).toHaveLength(25);
    const zero = await mount('<kolam-art seed="b" cols="0"></kolam-art>');
    expect(dots(zero)).toHaveLength(1);
    const hi = await mount('<kolam-art seed="b" density="2"></kolam-art>');
    expect(d(hi)).toEqual(generateKolam({ cols: 5, rows: 5, seed: 'b', symmetry: 'd4', density: 1 }).loops);
    const spin = await mount('<kolam-art seed="b" draw="spin"></kolam-art>');
    expect((spin as any).draw).toBe('none');
    expect(d(spin)).toEqual(d(await mount('<kolam-art seed="b"></kolam-art>')));
    const sym = await mount('<kolam-art seed="b" symmetry="weird"></kolam-art>');
    expect((sym as any).symmetry).toBe('d4');
  });
});

describe('<kolam-art> grid, single-line and mirrors', () => {
  it('grid="diamond" and single-line map to the options', async () => {
    const el = await mount('<kolam-art seed="s" cols="7" grid="diamond" single-line></kolam-art>');
    const k = generateKolam({ cols: 7, rows: 7, seed: 's', symmetry: 'd4', density: 0.35, grid: 'diamond', singleLine: true });
    expect(d(el)).toEqual(k.loops);
    expect(paths(el)).toHaveLength(1);
    expect(dots(el)).toHaveLength(25);
  });

  it('mirrors decides the whole design, and a bad code falls back to the seed', async () => {
    const k = generateKolam({ cols: 6, rows: 4, seed: 'other', symmetry: 'none' });
    const el = (await mount(`<kolam-art seed="s" cols="3" mirrors="${kolamCode(k)}"></kolam-art>`)) as any;
    expect(d(el)).toEqual(k.loops);
    expect(dots(el)).toHaveLength(24);
    const three = generateKolam({ cols: 3, rows: 3, seed: 's', symmetry: 'd4', density: 0.35 }).loops;
    el.mirrors = 'not a code';
    await Promise.resolve();
    expect(d(el)).toEqual(three);
    el.mirrors = null;
    await Promise.resolve();
    expect(el.hasAttribute('mirrors')).toBe(false);
    expect(d(el)).toEqual(three);
  });

  it('single-line joins the loops of a mirrors code', async () => {
    const k = generateKolam({ cols: 6, rows: 6, seed: 's', symmetry: 'd4' });
    expect(k.loops.length).toBeGreaterThan(1);
    const el = (await mount(`<kolam-art mirrors="${kolamCode(k)}"></kolam-art>`)) as any;
    expect(paths(el)).toHaveLength(k.loops.length);
    el.singleLine = true;
    await Promise.resolve();
    expect(paths(el)).toHaveLength(1);
  });

  it('new properties reflect attributes and fall back', async () => {
    const el = (await mount('<kolam-art grid="hexagon"></kolam-art>')) as any;
    expect([el.grid, el.singleLine, el.mirrors]).toEqual(['square', false, null]);
    el.grid = 'diamond';
    expect(el.getAttribute('grid')).toBe('diamond');
    const one = await mount('<kolam-art mirrors="1x1-"></kolam-art>');
    expect([paths(one).length, dots(one).length]).toEqual([0, 1]);
  });
});

describe('<kolam-art> robustness', () => {
  it('cols="0" draws one dot, no paths, and does not throw', async () => {
    const el = await mount('<kolam-art seed="z" cols="0"></kolam-art>');
    expect(dots(el)).toHaveLength(1);
    expect(paths(el)).toHaveLength(0);
  });

  it('author-set role and aria-label survive when there is no label', async () => {
    const el = await mount('<kolam-art seed="x" role="presentation" aria-label="mine"></kolam-art>');
    expect(el.getAttribute('role')).toBe('presentation');
    expect(el.getAttribute('aria-label')).toBe('mine');
    const own = await mount('<kolam-art seed="x" label="L"></kolam-art>');
    own.removeAttribute('label');
    expect(own.hasAttribute('role')).toBe(false);
    expect(own.hasAttribute('aria-label')).toBe(false);
  });
});

const swing = [-0.15, -0.1, -0.04, 0, 0.06, 0.14, 0.2];
const stubReduce = () =>
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }));
const tick = async (ms: number) => { vi.advanceTimersByTime(ms); await Promise.resolve(); };
const gEl = (el: Element) => el.shadowRoot!.querySelector('g');

describe('<kolam-art> drawing modes', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('shadow styles carry the animations', async () => {
    const el = await mount('<kolam-art seed="a"></kolam-art>');
    const css = el.shadowRoot!.querySelector('style')!.textContent!;
    for (const k of ['@keyframes kolam-trace', 'kolam-dot-in', 'kolam-loop', 'kolam-cycle-line', 'kolam-cycle-dot', 'prefers-reduced-motion']) {
      expect(css).toContain(k);
    }
  });

  it('the tracing dash is longer than the line, so a finished loop has no gap', async () => {
    const css = (await mount('<kolam-art seed="a" draw="enter"></kolam-art>')).shadowRoot!.querySelector('style')!.textContent!;
    const dashes = [...css.matchAll(/stroke-dasharray: ([\d.]+) ([\d.]+)/g)].flatMap((m) => [+m[1], +m[2]]);
    const offsets = [...css.matchAll(/stroke-dashoffset: (-?[\d.]+)/g)].map((m) => Math.abs(+m[1])).filter((v) => v !== 0);
    expect(dashes).toHaveLength(4);
    expect(offsets).toHaveLength(6);
    // The offsets must match the dash, or the hidden end of an animation would show a sliver of line.
    for (const v of [...dashes, ...offsets]) expect(v).toBe(dashes[0]);
    expect(dashes[0]).toBeGreaterThan(1.01);
  });

  it('enter and loop set the mode and timings', async () => {
    const el = await mount('<kolam-art seed="a" draw="enter" delay="200" duration="1500"></kolam-art>');
    const svg = el.shadowRoot!.querySelector('svg')!;
    expect(svg.classList.contains('kolam-draw')).toBe(true);
    expect(svg.style.getPropertyValue('--kolam-delay')).toBe('200ms');
    expect(svg.style.getPropertyValue('--kolam-dur')).toBe('1500ms');
    const loop = await mount('<kolam-art seed="a" draw="loop"></kolam-art>');
    expect(loop.shadowRoot!.querySelector('svg')!.classList.contains('kolam-loop')).toBe(true);
  });

  it('cycle swaps in the next design each period', async () => {
    vi.useFakeTimers();
    // A fixed salt: with a random one, two of the three designs are the same about 1 time in 40.
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const el = await mount('<kolam-art draw="cycle" period="1000" seed="ring" cols="7"></kolam-art>');
    const g0 = gEl(el), d0 = d(el);
    expect(el.shadowRoot!.querySelector('svg')!.classList.contains('kolam-cycle')).toBe(true);
    await tick(1000);
    const g1 = gEl(el), d1 = d(el);
    expect(g1).not.toBe(g0);
    expect(d1).not.toEqual(d0);
    await tick(1000);
    expect(d(el)).not.toEqual(d1);
    expect(d(el)).not.toEqual(d0);
  });

  it('an attribute change while cycling restarts the timer with the new design', async () => {
    vi.useFakeTimers();
    const el = await mount('<kolam-art draw="cycle" period="1000" seed="ring" cols="7"></kolam-art>');
    await tick(600);
    el.setAttribute('seed', 'other');
    await Promise.resolve();
    const g = gEl(el);
    await tick(400); // t = 1000: the old phase would have swapped here
    expect(gEl(el)).toBe(g);
    await tick(250); // t = 1250, still inside the new 1000 ms cycle
    expect(gEl(el)).toBe(g);
    await tick(400); // t = 1650, past 600 + 1000
    expect(gEl(el)).not.toBe(g);
  });

  it('a period of 0 or less is clamped to 100 ms for both timer and CSS', async () => {
    vi.useFakeTimers();
    const el = await mount('<kolam-art draw="cycle" period="0" seed="ring"></kolam-art>');
    expect(el.shadowRoot!.querySelector('svg')!.style.getPropertyValue('--kolam-period')).toBe('100ms');
    const g = gEl(el);
    await tick(100);
    expect(gEl(el)).not.toBe(g);
  });

  it('writing the same value again does not redraw', async () => {
    const el = await mount('<kolam-art seed="a" draw="enter"></kolam-art>');
    let added = 0;
    const obs = new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) if ((n as Element).tagName?.toLowerCase() === 'g') added++;
    });
    obs.observe(el.shadowRoot!.querySelector('svg')!, { childList: true });
    el.setAttribute('seed', 'a');
    el.setAttribute('draw', 'enter');
    await Promise.resolve();
    await Promise.resolve();
    expect(added).toBe(0);
    el.setAttribute('seed', 'b');
    await Promise.resolve();
    await Promise.resolve();
    obs.disconnect();
    expect(added).toBe(1);
  });

  it('changing the label updates ARIA without redrawing', async () => {
    const el = await mount('<kolam-art seed="a" label="one"></kolam-art>');
    let added = 0;
    const obs = new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) if ((n as Element).tagName?.toLowerCase() === 'g') added++;
    });
    obs.observe(el.shadowRoot!.querySelector('svg')!, { childList: true });
    el.setAttribute('label', 'two');
    await Promise.resolve();
    await Promise.resolve();
    obs.disconnect();
    expect(added).toBe(0);
    expect(el.getAttribute('aria-label')).toBe('two');
  });

  it('cycle designs follow the salted seed and density swing', async () => {
    vi.useFakeTimers();
    const el = (await mount('<kolam-art draw="cycle" period="1000" seed="ring" cols="7"></kolam-art>')) as any;
    await tick(1000);
    const seed = `ring~${el.cycleSalt}~1`;
    const density = Math.min(0.6, Math.max(0.15, 0.35 + swing[hashSeed(seed) % 7]));
    expect(d(el)).toEqual(generateKolam({ cols: 7, rows: 7, seed, symmetry: 'd4', density }).loops);
  });

  it('leaving cycle stops the timer', async () => {
    vi.useFakeTimers();
    const el = await mount('<kolam-art draw="cycle" period="1000" seed="ring"></kolam-art>');
    el.setAttribute('draw', 'none');
    await Promise.resolve();
    const g = gEl(el);
    await tick(5000);
    expect(gEl(el)).toBe(g);
    expect(vi.getTimerCount()).toBe(0);
    const el2 = await mount('<kolam-art draw="cycle" period="1000" seed="ring"></kolam-art>');
    el2.remove();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('two cycling elements play different series', async () => {
    const a = (await mount('<kolam-art draw="cycle" seed="same"></kolam-art>')) as any;
    const b = (await mount('<kolam-art draw="cycle" seed="same"></kolam-art>')) as any;
    expect(a.cycleSalt).not.toBe(b.cycleSalt);
    expect(paths(a).length).toBeGreaterThan(0);
    expect(paths(b).length).toBeGreaterThan(0);
    a.remove(); b.remove();
  });

  it('reduced motion shows one finished design', async () => {
    vi.useFakeTimers();
    stubReduce();
    const el = await mount('<kolam-art draw="cycle" period="1000" seed="ring"></kolam-art>');
    expect(d(el)).toEqual(generateKolam({ cols: 5, rows: 5, seed: 'ring', symmetry: 'd4', density: 0.35 }).loops);
    const g = gEl(el);
    await tick(5000);
    expect(gEl(el)).toBe(g);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('honours the hidden attribute (host display:none beats :host{display:block})', async () => {
    const el = await mount('<kolam-art seed="h" hidden></kolam-art>');
    const css = [...el.shadowRoot!.querySelectorAll('style')].map((s) => s.textContent).join('');
    expect(css).toContain(':host([hidden]){display:none}');
  });
});
