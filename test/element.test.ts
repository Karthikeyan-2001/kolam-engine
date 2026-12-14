// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { generateKolam } from '../src/index';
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
