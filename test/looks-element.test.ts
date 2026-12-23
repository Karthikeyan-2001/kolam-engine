// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../src/element';
import '../src/frame';
import { paceOf, wayAt } from '../src/hand';
import { colours } from '../src/paint';
import { describeKolam, generateKolam, kolamFrame } from '../src/index';

async function mount<T extends HTMLElement>(html: string): Promise<T> {
  const host = document.createElement('div');
  host.innerHTML = html;
  const el = host.firstElementChild as T;
  document.body.appendChild(el);
  await Promise.resolve();
  return el;
}
const lines = (el: Element) => [...el.shadowRoot!.querySelectorAll<SVGPathElement>('path.kolam-line')];
const all = (el: Element, sel: string) => el.shadowRoot!.querySelectorAll(sel);

describe('<kolam-art> looks', () => {
  it('draws the line styles', async () => {
    const k = generateKolam({ cols: 5, rows: 5, seed: 's', symmetry: 'd4', line: 'double' });
    const el = await mount<any>('<kolam-art seed="s" line="double" weight="2"></kolam-art>');
    expect(lines(el).map((p) => p.getAttribute('d'))).toEqual(k.strands);
    expect(lines(el)[0].getAttribute('stroke-width')).toBe('1.2');
    el.line = 'chalk';
    await Promise.resolve();
    expect(all(el, 'filter')).toHaveLength(1);
    expect(lines(el)[0].parentElement!.getAttribute('filter')).toBe(`url(#${all(el, 'filter')[0].id})`);
    el.line = 'zigzag';
    expect(el.line).toBe('round');
  });

  it('colours loops and rings in turn', async () => {
    const el = await mount<any>('<kolam-art seed="s" palette="red, blue" fill="pink"></kolam-art>');
    expect(lines(el).length).toBeGreaterThan(2);
    lines(el).forEach((p, i) => expect(p.style.getPropertyValue('stroke')).toBe(i % 2 ? 'blue' : 'red'));
    expect(all(el, '.kolam-cell')).toHaveLength(25);
    el.progress = 0.5;
    el.palette = null;
    await Promise.resolve();
    expect(all(el, '.kolam-cell')).toHaveLength(0);
    expect(lines(el)[0].style.getPropertyValue('stroke')).toBe('');
  });

  it('splits colour lists without breaking functions', () => {
    expect(colours('red, rgb(1, 2, 3) var(--x, hsl(1 2% 3%)),#fff')).toEqual(['red', 'rgb(1, 2, 3)', 'var(--x, hsl(1 2% 3%))', '#fff']);
    expect(colours(null)).toEqual([]);
  });

  it('grid and thickness reach the engine', async () => {
    const el = await mount('<kolam-art seed="s" cols="6" grid="frame" thickness="2"></kolam-art>');
    expect(all(el, 'circle')).toHaveLength(32);
  });

  it('label="auto" describes the kolam and follows it', async () => {
    const el = await mount<any>('<kolam-art seed="s" label="auto"></kolam-art>');
    const text = (cols: number) => describeKolam(generateKolam({ cols, rows: cols, seed: 's', symmetry: 'd4' }));
    expect(el.getAttribute('role')).toBe('img');
    expect(el.getAttribute('aria-label')).toBe(text(5));
    el.cols = 3;
    await Promise.resolve();
    expect(el.getAttribute('aria-label')).toBe(text(3));
    el.label = null;
    expect(el.hasAttribute('aria-label')).toBe(false);
    expect(el.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('draw="hand"', () => {
  let frames: FrameRequestCallback[] = [];
  const step = (now: number) => { const run = frames; frames = []; for (const f of run) f(now); };
  beforeEach(() => {
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
    vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
  });
  afterEach(() => vi.unstubAllGlobals());

  const visible = (el: Element) => lines(el).filter((p) => p.style.visibility !== 'hidden');
  const whole = (el: Element) => lines(el).filter((p) => p.style.visibility !== 'hidden' && !p.style.strokeDasharray);

  it('draws one loop after another and ends with the finished kolam', async () => {
    const el = await mount<any>('<kolam-art seed="s" draw="hand" duration="1000"></kolam-art>');
    const n = lines(el).length;
    expect(n).toBeGreaterThan(1);
    expect(visible(el)).toHaveLength(0);
    step(0);
    step(420 + 300);
    const early = whole(el).length;
    expect(visible(el).length - early).toBeLessThanOrEqual(1);
    expect(visible(el).length).toBeGreaterThan(0);
    step(420 + 800);
    expect(whole(el).length).toBeGreaterThanOrEqual(early);
    expect(whole(el).length).toBeLessThan(n);
    step(420 + 1001);
    expect(whole(el)).toHaveLength(n);
    expect(all(el, '.kolam-nib')).toHaveLength(0);
    expect(frames).toHaveLength(0);
  });

  it('stops when the element is redrawn or removed', async () => {
    const el = await mount<any>('<kolam-art seed="s" draw="hand"></kolam-art>');
    expect(el.duration).toBe(9000);
    expect(frames).toHaveLength(1);
    el.draw = 'none';
    await Promise.resolve();
    expect(frames).toHaveLength(0);
    expect(whole(el)).toHaveLength(lines(el).length);
    el.draw = 'hand';
    await Promise.resolve();
    expect(frames).toHaveLength(1);
    el.remove();
    expect(frames).toHaveLength(0);
  });

  it('slows down in the turns but never goes back', () => {
    const pace = paceOf(generateKolam({ cols: 5, rows: 5, seed: 1, singleLine: true }).loops[0]);
    let last = 0;
    for (let t = 0; t <= 1; t += 0.01) { const w = wayAt(pace, t); expect(w).toBeGreaterThanOrEqual(last); last = w; }
    expect([wayAt(pace, 0), wayAt(pace, 1)]).toEqual([0, 1]);
    // The speed eases into and out of a turn: never a jump from one step to the next.
    const speed = pace.way.slice(1).map((w, i) => (w - pace.way[i]) / (pace.time[i + 1] - pace.time[i]));
    for (let i = 1; i < speed.length; i++) expect(Math.max(speed[i] / speed[i - 1], speed[i - 1] / speed[i])).toBeLessThan(1.15);
    expect(Math.max(...speed) / Math.min(...speed)).toBeGreaterThan(1.4);
    const mixed = paceOf('M0 0L10 0C15 0 15 0 20 0Z');
    expect(wayAt(mixed, 0.5)).toBeGreaterThan(0.5);
  });
});

describe('animated chalk', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  const mask = (el: Element) => all(el, 'mask')[0];
  const settle = () => new Promise((r) => setTimeout(r, 20));
  /** A browser that can paint pictures. */
  const canPaint = () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ width: 300 } as DOMRect);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: () => {} } as any);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob(['x'], { type: 'image/png' })));
    vi.stubGlobal('Image', class { onload = () => {}; set src(_: string) { setTimeout(() => this.onload()); } });
  };

  it('is seen through a picture of the finished chalk instead of the filter', async () => {
    canPaint();
    const el = await mount<any>('<kolam-art seed="s" line="chalk" draw="enter" weight="3"></kolam-art>');
    const g = lines(el)[0].parentElement!;
    expect(g.hasAttribute('filter')).toBe(true);
    await vi.waitFor(() => expect(mask(el)).toBeDefined());
    mask(el).firstElementChild!.dispatchEvent(new Event('load'));
    expect(g.getAttribute('mask')).toBe(`url(#${mask(el).id})`);
    expect(g.hasAttribute('filter')).toBe(false);
    expect(lines(el).every((p) => p.getAttribute('stroke-width') === '3.7')).toBe(true);
  });

  it('keeps the filter when still, and where no picture can be made', async () => {
    const plain = await mount('<kolam-art seed="s" line="chalk" draw="enter"></kolam-art>');
    canPaint();
    const still = await mount('<kolam-art seed="s" line="chalk"></kolam-art>');
    await settle();
    for (const el of [plain, still]) {
      expect(mask(el)).toBeUndefined();
      expect(lines(el)[0].parentElement!.hasAttribute('filter')).toBe(true);
    }
  });
});

describe('<kolam-frame>', () => {
  const sized = async (html: string, w: number, h: number) => {
    const size = [vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(w), vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(h)];
    const el = await mount<any>(html);
    size.forEach((s) => s.mockRestore());
    return el;
  };

  it('weaves a border that fits the box, and keeps the content', async () => {
    const el = await sized('<kolam-frame seed="s" size="20" single-line><p>Hi</p></kolam-frame>', 400, 200);
    expect(lines(el).map((p) => p.getAttribute('d'))).toEqual(kolamFrame(20, 10, 's', { singleLine: true }).loops);
    expect(all(el, 'slot')).toHaveLength(1);
    expect(all(el, 'svg')[0].getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelector('p').textContent).toBe('Hi');
  });

  it('a tiny or hidden box is no problem', async () => {
    expect(lines(await sized('<kolam-frame seed="s" thickness="2"></kolam-frame>', 10, 10)).length).toBeGreaterThan(0);
    expect(lines(await sized('<kolam-frame seed="s"></kolam-frame>', 0, 0))).toHaveLength(0);
  });
});
