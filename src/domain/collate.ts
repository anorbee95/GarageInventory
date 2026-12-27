// A localeCompare(…, 'hu') hívásonként új Collatort épít; a közös példány nagyságrendekkel gyorsabb.
const collator = new Intl.Collator('hu', { numeric: true });
/** Magyar ábécé szerinti, számokat érték szerint rendező összehasonlítás. */
export const compareHu = (a: string, b: string): number => collator.compare(a, b);
