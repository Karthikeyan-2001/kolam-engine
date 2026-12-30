/** One page of a PDF: a JPEG that fills it. Sizes in millimetres. */
export interface PdfPage { jpeg: Uint8Array; pixels: [number, number]; size: [number, number] }

/** The smallest PDF that shows each picture on a page of its own, so it prints the same everywhere, in any script. */
export function makePdf(pages: readonly PdfPage[]): Uint8Array<ArrayBuffer> {
  const encode = new TextEncoder(), chunks: Uint8Array[] = [], offsets: number[] = [];
  let at = 0;
  const put = (v: string | Uint8Array): void => { const b = typeof v === 'string' ? encode.encode(v) : v; chunks.push(b); at += b.length; };
  const object = (head: string, stream?: Uint8Array): void => {
    offsets.push(at);
    put(`${offsets.length} 0 obj\n${head}\n`);
    if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); }
    put('endobj\n');
  };
  put('%PDF-1.4\n');
  object('<< /Type /Catalog /Pages 2 0 R >>');
  object(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + 3 * i} 0 R`).join(' ')}] >>`);
  pages.forEach(({ jpeg, pixels, size }, i) => {
    const [w, h] = size.map((mm) => ((mm * 72) / 25.4).toFixed(2)), id = 3 + 3 * i;
    const content = encode.encode(`q ${w} 0 0 ${h} 0 0 cm /P Do Q`);
    object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /P ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`);
    object(`<< /Length ${content.length} >>`, content);
    object(`<< /Type /XObject /Subtype /Image /Width ${pixels[0]} /Height ${pixels[1]} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
  });
  const table = at;
  put(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  put(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`);
  const out = new Uint8Array(at);
  let pos = 0;
  for (const c of chunks) { out.set(c, pos); pos += c.length; }
  return out;
}
