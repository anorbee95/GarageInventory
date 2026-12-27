import type { Cell } from '@/domain/transfer';

/** Szöveg mindig String típusú cella, szám mindig Number: képlet soha nem keletkezik. */
export async function toXlsx(rows: Cell[][]): Promise<Blob> {
  const { default: write } = await import('write-excel-file/browser');
  const data = rows.map((r, n) =>
    r.map((v) =>
      typeof v === 'number'
        ? { value: v, type: Number }
        : { value: v, type: String, ...(n === 0 ? { fontWeight: 'bold' as const } : {}) },
    ),
  );
  return write(data, {
    sheet: 'Készlet',
    columns: rows[0]!.map((h) => ({ width: h === 'Hely' || h === 'Megjegyzés' || h === 'Név' ? 32 : 16 })),
    stickyRowsCount: 1,
  }).toBlob();
}
export async function fromXlsx(file: Blob): Promise<string[][]> {
  const { readSheet } = await import('read-excel-file/browser');
  const rows = await readSheet(file);
  return rows
    .map((r) =>
      r.map((c) =>
        c === null || c === undefined ? '' : c instanceof Date ? c.toISOString().slice(0, 10) : String(c),
      ),
    )
    .filter((r) => r.some(Boolean));
}
