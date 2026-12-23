/**
 * Chalk that is cheap to animate. Internal.
 *
 * The chalk filter makes its noise again for every frame, over the whole kolam. For an animated kolam the finished
 * chalk line is painted once into a picture, and the moving line is only seen through it: the same look, but each
 * frame paints a plain line. Until the picture is ready, or where it cannot be made, the filter stays.
 */
import { chalkId, kolamSvg, strandWidth, type Kolam } from './index.js';
import { make } from './paint.js';

/** The longer side of the picture, in pixels, at most this. */
const MAX_SIDE = 2048;
/** The filter can move the edge of the line a little outwards, so the line behind the picture is this much wider. More would show bits of lines still to be drawn where they cross. */
const SPREAD = 0.7;

export function bakeChalk(svg: SVGSVGElement, k: Kolam, lines: SVGPathElement[][], weight: number): void {
  const group = lines[0]?.[0]?.parentElement;
  const width = svg.getBoundingClientRect().width;
  if (k.line !== 'chalk' || !group || !width) return;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return;

  const pad = Math.ceil(weight / 2) + 1;
  const w = k.width + 2 * pad, h = k.height + 2 * pad;
  const scale = Math.min((width / (k.width + 4)) * (globalThis.devicePixelRatio || 1), MAX_SIDE / Math.max(w, h));
  canvas.width = Math.ceil(w * scale);
  canvas.height = Math.ceil(h * scale);

  const picture = new Image();
  picture.onload = () => {
    if (!group.isConnected) return;
    ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
    // Encoded away from the main thread, so the animation does not wait for it.
    const reader = new FileReader();
    reader.onload = () => reveal(reader.result as string);
    try { canvas.toBlob((png) => { if (png) reader.readAsDataURL(png); }); } catch { /* the filter stays */ }
  };
  const reveal = (url: string): void => {
    if (!group.isConnected) return;
    const box = { x: -pad, y: -pad, width: w, height: h };
    const image = make('image', '', { ...box, preserveAspectRatio: 'none' });
    image.addEventListener('load', () => {
      group.setAttribute('mask', `url(#${mask.id})`);
      group.removeAttribute('filter');
      for (const p of lines.flat()) p.setAttribute('stroke-width', String(strandWidth(k, weight) + SPREAD));
    });
    image.setAttribute('href', url);
    const mask = make('mask', '', { id: `${chalkId(k)}-mask`, maskUnits: 'userSpaceOnUse', ...box });
    mask.append(image);
    group.before(mask);
  };
  picture.src = `data:image/svg+xml,${encodeURIComponent(kolamSvg(k, '#fff', weight, 0, { padding: pad }))}`;
}
