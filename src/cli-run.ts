/** The `kolam-engine` command without its side effects: arguments in, text out. */
import { parseArgs } from 'node:util';
import {
  describeKolam, generateKolam, kolamCode, kolamFromCode, kolamPlot, kolamSheet, kolamSvg,
  type KolamGrid, type KolamLine, type KolamPattern, type KolamSymmetry,
} from './index.js';

export interface CliResult { code: number; out?: string; err?: string; file?: string }

const HELP = `Draw a kolam and print it as SVG.

  npx kolam-engine --seed "Meena & Arjun" --cols 7 > kolam.svg

Design
  -s, --seed <text>       any text; the same seed gives the same kolam (default "kolam")
  -c, --cols <n>          dot columns (default 7)
  -r, --rows <n>          dot rows (default: same as cols)
  -g, --grid <kind>       square, diamond, staggered, frame, circle, cross, star,
                          heart, hexagon or triangle (default square)
      --thickness <n>     rings of dots in a frame (default 1)
      --symmetry <kind>   d4, d2, d1 (mirrored), r4, r2 (turning) or none (default d4)
      --pattern <kind>    scatter, rings, diamonds or lattice (default scatter)
      --density <0..1>    share of mirrors (default 0.35)
      --single-line       always one unbroken line
      --code <code>       draw this design code instead of a seed

Look
  -l, --line <style>      round, pointed, double or chalk (default round)
      --rounded           turn in true circles, as a hand does
      --weight <n>        line width; dots are 24 apart (default 2.2)
      --color <colour>    line colour (default #000)
      --dot-color <c>     pulli colour (default: the line colour)
      --palette <a,b,c>   a colour for each loop in turn
      --fill <a,b,c>      colours round the pullis, ring by ring
      --background <c>    background colour
      --no-dots           leave out the pullis

Output
  -f, --format <kind>     svg, sheet (page to print and trace), plot (pen plotter, in mm),
                          code (the design code) or json (default svg)
      --paper <size>      a4 or letter, for sheet (default a4)
      --title <text>      heading, for sheet
      --no-arrows         leave out the arrows and numbers, for sheet
      --no-guide          only the dots, for sheet
      --width <mm>        width, for plot (default 150)
  -o, --out <file>        write to a file instead of printing
  -h, --help
  -v, --version
`;

class UsageError extends Error {}

function number(name: string, v: string | undefined, fallback: number, min: number, max: number): number {
  if (v === undefined) return fallback;
  const n = Number(v);
  if (v.trim() === '' || !Number.isFinite(n) || n < min || n > max) throw new UsageError(`--${name} must be a number from ${min} to ${max}, not "${v}"`);
  return n;
}

function choice<T extends string>(name: string, v: string | undefined, allowed: readonly T[], fallback: T): T {
  if (v === undefined) return fallback;
  if (!(allowed as readonly string[]).includes(v)) throw new UsageError(`--${name} must be ${allowed.join(', ')}, not "${v}"`);
  return v as T;
}

/** Split on commas that are not inside brackets, so rgb(1, 2, 3) stays whole. */
const list = (v: string | undefined): string[] => (v ?? '').split(/,(?![^(]*\))/).map((c) => c.trim()).filter(Boolean);

export function runCli(argv: string[], version: string): CliResult {
  try {
    const { values: v } = parseArgs({
      args: argv,
      options: {
        seed: { type: 'string', short: 's' }, cols: { type: 'string', short: 'c' }, rows: { type: 'string', short: 'r' },
        grid: { type: 'string', short: 'g' }, thickness: { type: 'string' }, symmetry: { type: 'string' }, pattern: { type: 'string' }, density: { type: 'string' },
        'single-line': { type: 'boolean' }, rounded: { type: 'boolean' }, code: { type: 'string' },
        line: { type: 'string', short: 'l' }, weight: { type: 'string' }, color: { type: 'string' }, 'dot-color': { type: 'string' },
        palette: { type: 'string' }, fill: { type: 'string' }, background: { type: 'string' }, 'no-dots': { type: 'boolean' },
        format: { type: 'string', short: 'f' }, paper: { type: 'string' }, title: { type: 'string' }, 'no-guide': { type: 'boolean' }, 'no-arrows': { type: 'boolean' },
        width: { type: 'string' }, out: { type: 'string', short: 'o' },
        help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
      },
    });
    if (v.help) return { code: 0, out: HELP };
    if (v.version) return { code: 0, out: `${version}\n` };

    const cols = number('cols', v.cols, 7, 1, 200);
    const line = choice<KolamLine>('line', v.line, ['round', 'pointed', 'double', 'chalk'], 'round');
    const singleLine = v['single-line'] ?? false;
    const rounded = v.rounded ?? false;
    const options = {
      seed: v.seed ?? 'kolam', cols, rows: number('rows', v.rows, cols, 1, 200), line, singleLine, rounded,
      grid: choice<KolamGrid>('grid', v.grid, ['square', 'diamond', 'staggered', 'frame', 'circle', 'cross', 'star', 'heart', 'hexagon', 'triangle'], 'square'),
      thickness: number('thickness', v.thickness, 1, 1, 100),
      symmetry: choice<KolamSymmetry>('symmetry', v.symmetry, ['d4', 'd2', 'd1', 'r4', 'r2', 'none'], 'd4'),
      pattern: choice<KolamPattern>('pattern', v.pattern, ['scatter', 'rings', 'diamonds', 'lattice'], 'scatter'),
      density: number('density', v.density, 0.35, 0, 1),
    };
    const k = v.code === undefined ? generateKolam(options) : kolamFromCode(v.code, { line, singleLine, rounded });
    if (!k) throw new UsageError(`"${v.code}" is not a design code`);

    const weight = number('weight', v.weight, 2.2, 0.1, 24);
    const width = number('width', v.width, 150, 1, 10000);
    const paper = choice('paper', v.paper, ['a4', 'letter'], 'a4');
    const format = choice('format', v.format, ['svg', 'sheet', 'plot', 'code', 'json'], 'svg');
    let out: string;
    if (format === 'sheet') out = kolamSheet(k, { paper, title: v.title, guide: !v['no-guide'], arrows: !v['no-arrows'] });
    else if (format === 'plot') out = kolamPlot(k, { width });
    else if (format === 'code') out = kolamCode(k);
    else if (format === 'json') out = JSON.stringify({ ...k, mirrors: Object.fromEntries(k.mirrors), code: kolamCode(k), description: describeKolam(k) });
    else {
      out = kolamSvg(k, v.color ?? '#000', weight, v['no-dots'] ? 0 : Math.max(1.6, +(weight * 0.95).toFixed(4)), {
        palette: list(v.palette), fill: list(v.fill), dotColor: v['dot-color'], background: v.background, padding: Math.max(2, weight),
      });
    }
    return { code: 0, out: `${out}\n`, file: v.out };
  } catch (e) {
    // Bad options are the caller's to fix; anything else is a bug and keeps its stack.
    const usage = e instanceof UsageError || (e as { code?: string }).code?.startsWith('ERR_PARSE_ARGS');
    if (!usage) throw e;
    return { code: 2, err: `kolam-engine: ${(e as Error).message}\nRun kolam-engine --help for the options.\n` };
  }
}
