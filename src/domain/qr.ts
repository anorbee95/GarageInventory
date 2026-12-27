const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Állandó hivatkozás egy helyre. Az azonosító sosem változik, átnevezéskor sem; jogosultságot nem ad. */
export const qrUrl = (origin: string, id: string) => `${origin.replace(/\/+$/, '')}/q/${id}`;
/** Csak a saját formátumunkat fogadja el; az origin eltérhet (domainváltás), idegen kódot nem nyit meg. */
export function parseQr(text: string): string | null {
  try {
    const u = new URL(text.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const m = /^\/q\/([^/]+)\/?$/.exec(u.pathname);
    return m && UUID.test(m[1]!) ? m[1]!.toLowerCase() : null;
  } catch {
    return null;
  }
}
