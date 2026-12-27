import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import QRCode from 'qrcode';

export interface LabelData {
  url: string;
  code: string;
  name: string;
  type: string;
}
export interface LabelDesign {
  width: number;
  height: number;
  fontPt: number;
  showName: boolean;
  showType: boolean;
  showCode: boolean;
  showBrand: boolean;
}
export interface SheetLayout {
  margin: number;
  gap: number;
  copies: number;
}
export const SIZES = [
  { id: '50x30', width: 50, height: 30 },
  { id: '30x30', width: 30, height: 30 },
  { id: '40x40', width: 40, height: 40 },
  { id: '60x40', width: 60, height: 40 },
] as const;
export const DEFAULT_DESIGN: LabelDesign = {
  width: 50,
  height: 30,
  fontPt: 10,
  showName: true,
  showType: true,
  showCode: true,
  showBrand: true,
};
const PT = 72 / 25.4;
/** A QR körül kötelező 4 modulnyi csendes zóna. */
export const QUIET = 4;

export function matrix(url: string): boolean[][] {
  const m = QRCode.create(url, { errorCorrectionLevel: 'M' }).modules;
  return Array.from({ length: m.size }, (_, r) =>
    Array.from({ length: m.size }, (_, c) => Boolean(m.get(r, c))),
  );
}
/** Soronként összevont, egész koordinátás útvonal: a szomszédos modulok között nem maradhat hajszálvékony rés. */
export function qrPath(url: string): string {
  return matrix(url)
    .flatMap((row, r) => {
      const runs: string[] = [];
      for (let c = 0; c < row.length; c++) {
        if (!row[c]) continue;
        const from = c;
        while (row[c + 1]) c++;
        const n = c - from + 1;
        runs.push(`M${from + QUIET} ${r + QUIET}h${n}v1h-${n}z`);
      }
      return runs;
    })
    .join('');
}
interface TextLine {
  text: string;
  pt: number;
  bold: boolean;
  muted?: boolean;
}
export interface Placement {
  /** A QR (csendes zónával együtt) bal felső sarka és mérete mm-ben. */
  qr: { x: number; y: number; size: number };
  module: number;
  text: { x: number; y: number; w: number; h: number; center: boolean };
  lines: TextLine[];
}
type Measure = (t: TextLine) => (s: string) => number;
/** Szóhatáron két sorba tör, ha egyben nem fér ki. */
function wrap(t: TextLine, width: number, measure: Measure): TextLine[] {
  const m = measure(t);
  const words = t.text.split(' ');
  if (m(t.text) <= width || words.length < 2) return [t];
  let n = words.length - 1;
  while (n > 1 && m(words.slice(0, n).join(' ')) > width) n--;
  return [
    { ...t, text: words.slice(0, n).join(' ') },
    { ...t, text: words.slice(n).join(' ') },
  ];
}
/** Fekvő címkén a QR mellett, álló vagy négyzetes címkén a QR alatt van a szöveg. */
export function layoutLabel(d: LabelDesign, l: LabelData, measure?: Measure): Placement {
  const pad = 1;
  const lines: TextLine[] = [];
  if (d.showCode) lines.push({ text: l.code, pt: d.fontPt * 1.25, bold: true });
  if (d.showName) lines.push({ text: l.name, pt: d.fontPt, bold: false });
  if (d.showType) lines.push({ text: l.type, pt: d.fontPt * 0.75, bold: false, muted: true });
  if (d.showBrand)
    lines.push({ text: 'Garage Pro', pt: Math.max(5, d.fontPt * 0.6), bold: true, muted: true });
  const [w, h] = [d.width - 2 * pad, d.height - 2 * pad];
  const modules = matrix(l.url).length + 2 * QUIET;
  const wide = d.width / d.height >= 1.25;
  let size: number;
  let text: Placement['text'];
  if (!lines.length) {
    size = Math.min(w, h);
    text = { x: 0, y: 0, w: 0, h: 0, center: true };
  } else if (wide) {
    size = Math.min(h, w * 0.6);
    text = { x: pad + size, y: pad, w: w - size, h, center: false };
    if (measure)
      lines.splice(
        0,
        lines.length,
        ...lines.flatMap((t) => (t.text === l.name ? wrap(t, text.w - 0.5, measure) : [t])),
      );
  } else {
    // Kis címkén legfeljebb két szövegsor, hogy a QR olvasható maradjon.
    const keep = lines.slice(0, d.height <= 32 ? 1 : 2);
    lines.splice(0, lines.length, ...keep);
    const th = keep.reduce((n, x) => n + (x.pt * 1.25) / PT, 0);
    size = Math.min(w, h - th);
    text = { x: pad, y: pad + size, w, h: h - size, center: true };
  }
  const qr = {
    x: wide || !lines.length ? pad : pad + (w - size) / 2,
    y: wide ? pad + (h - size) / 2 : pad,
    size,
  };
  return { qr, module: size / modules, text, lines };
}
export function fitText(text: string, width: number, measure: (s: string) => number): string {
  if (measure(text) <= width) return text;
  let s = text;
  while (s.length > 1 && measure(`${s}…`) > width) s = s.slice(0, -1);
  return `${s.replace(/[\s.,›(-]+$/, '')}…`;
}
export const isTooSmall = (d: LabelDesign, l: LabelData) => layoutLabel(d, l).module < 0.45;

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
let measureCtx: CanvasRenderingContext2D | null = null;
function measureMm(t: TextLine): (s: string) => number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  return (s) => {
    if (!measureCtx) return (s.length * t.pt * 0.55) / PT;
    measureCtx.font = `${t.bold ? 700 : 400} 100px "Inter Variable", sans-serif`;
    return ((measureCtx.measureText(s).width / 100) * t.pt) / PT;
  };
}
/** Önálló SVG valós mm méretben, fehér háttérrel. */
export function labelSvg(d: LabelDesign, l: LabelData, measure: Measure = measureMm): string {
  const p = layoutLabel(d, l, measure);
  const total = p.lines.reduce((n, x) => n + (x.pt * 1.25) / PT, 0);
  let y = p.text.center ? p.text.y : p.text.y + (p.text.h - total) / 2;
  const text = p.lines
    .map((t) => {
      y += (t.pt * 1.25) / PT;
      const s = fitText(t.text, p.text.w - 0.5, measure(t));
      return `<text x="${(p.text.center ? p.text.x + p.text.w / 2 : p.text.x).toFixed(2)}" y="${(y - (t.pt * 0.33) / PT).toFixed(2)}" font-size="${(t.pt / PT).toFixed(3)}" font-weight="${t.bold ? 700 : 400}" fill="${t.muted ? '#444' : '#000'}"${p.text.center ? ' text-anchor="middle"' : ''}>${esc(s)}</text>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${d.width}mm" height="${d.height}mm" viewBox="0 0 ${d.width} ${d.height}" font-family="'Inter Variable',Inter,Arial,sans-serif"><rect width="${d.width}" height="${d.height}" fill="#fff"/><path transform="translate(${p.qr.x.toFixed(4)} ${p.qr.y.toFixed(4)}) scale(${p.module.toFixed(6)})" d="${qrPath(l.url)}" fill="#000"/>${text}</svg>`;
}
export async function labelPng(d: LabelDesign, l: LabelData, dpi = 600): Promise<Blob> {
  const k = dpi / 25.4;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(labelSvg(d, l).replace(/width="[\d.]+mm" height="[\d.]+mm"/, `width="${d.width * k}" height="${d.height * k}"`))}`;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = Math.round(d.width * k);
  c.height = Math.round(d.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error('png'))), 'image/png'));
}
export function sheetCapacity(d: LabelDesign, s: SheetLayout): { cols: number; rows: number } {
  return {
    cols: Math.floor((210 - 2 * s.margin + s.gap) / (d.width + s.gap)),
    rows: Math.floor((297 - 2 * s.margin + s.gap) / (d.height + s.gap)),
  };
}
export type Fonts = { regular: ArrayBuffer | Uint8Array; bold: ArrayBuffer | Uint8Array };
export async function loadFonts(): Promise<Fonts> {
  const get = async (n: string) => {
    const r = await fetch(`/fonts/Inter-${n}.ttf`);
    if (!r.ok) throw new Error('font');
    return r.arrayBuffer();
  };
  const [regular, bold] = await Promise.all([get('Regular'), get('Bold')]);
  return { regular, bold };
}
/** `sheet` nélkül címkénként egy, pontos méretű oldal; különben A4 ív. Minden méret valós mm. */
export async function labelsPdf(
  labels: LabelData[],
  d: LabelDesign,
  sheet: SheetLayout | null,
  fonts: Fonts,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle('Garage Pro címkék');
  pdf.setLanguage('hu');
  const font = {
    regular: await pdf.embedFont(fonts.regular, { subset: true }),
    bold: await pdf.embedFont(fonts.bold, { subset: true }),
  };
  const all = labels.flatMap((l) => Array.from({ length: sheet?.copies ?? 1 }, () => l));
  if (!sheet) {
    for (const l of all) drawLabel(pdf.addPage([d.width * PT, d.height * PT]), d, l, 0, 0, d.height, font);
  } else {
    const { cols, rows } = sheetCapacity(d, sheet);
    if (cols < 1 || rows < 1) throw new Error('label_too_big');
    let page: PDFPage | null = null;
    all.forEach((l, i) => {
      const n = i % (cols * rows);
      if (n === 0) page = pdf.addPage([210 * PT, 297 * PT]);
      drawLabel(
        page!,
        d,
        l,
        sheet.margin + (n % cols) * (d.width + sheet.gap),
        sheet.margin + Math.floor(n / cols) * (d.height + sheet.gap),
        297,
        font,
      );
    });
  }
  return pdf.save();
}
function drawLabel(
  page: PDFPage,
  d: LabelDesign,
  l: LabelData,
  ox: number,
  oy: number,
  pageH: number,
  font: { regular: PDFFont; bold: PDFFont },
) {
  const p = layoutLabel(
    d,
    l,
    (t) => (x) => (t.bold ? font.bold : font.regular).widthOfTextAtSize(x, t.pt) / PT,
  );
  const Y = (mm: number) => (pageH - mm) * PT;
  page.drawRectangle({
    x: ox * PT,
    y: Y(oy + d.height),
    width: d.width * PT,
    height: d.height * PT,
    color: rgb(1, 1, 1),
    borderColor: rgb(0.85, 0.85, 0.85),
    borderWidth: 0.25,
  });
  page.drawSvgPath(qrPath(l.url), {
    x: (ox + p.qr.x) * PT,
    y: Y(oy + p.qr.y),
    scale: p.module * PT,
    color: rgb(0, 0, 0),
    borderWidth: 0,
  });
  const total = p.lines.reduce((n, x) => n + (x.pt * 1.25) / PT, 0);
  let y = p.text.center ? p.text.y : p.text.y + (p.text.h - total) / 2;
  for (const t of p.lines) {
    y += (t.pt * 1.25) / PT;
    const f = t.bold ? font.bold : font.regular;
    const text = fitText(t.text, p.text.w - 0.5, (x) => f.widthOfTextAtSize(x, t.pt) / PT);
    const x = p.text.center ? p.text.x + (p.text.w - f.widthOfTextAtSize(text, t.pt) / PT) / 2 : p.text.x;
    page.drawText(text, {
      x: (ox + x) * PT,
      y: Y(oy + y) + t.pt * 0.33,
      size: t.pt,
      font: f,
      color: t.muted ? rgb(0.27, 0.27, 0.27) : rgb(0, 0, 0),
    });
  }
}
