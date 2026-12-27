// Futtatókörnyezet-független logika: Deno alatt az index.ts, helyi tesztben a tools/local-backend.mjs hívja.
export interface InviteDeps {
  createInvitation(
    garage: string,
    email: string,
    role: string,
  ): Promise<{ id: string; token: string; email: string; garage_name: string; inviter: string }>;
  revokeInvitation(id: string): Promise<void>;
  ensureUser(email: string): Promise<void>;
  sendMail(m: { to: string; subject: string; html: string; text: string }): Promise<void>;
  appOrigin: string;
}
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function inviteMail(o: { garage: string; inviter: string; link: string }) {
  const [g, i, l] = [esc(o.garage), esc(o.inviter), esc(o.link)];
  return {
    subject: `Meghívó: ${o.garage.replace(/[\r\n]/g, ' ')} – Garage Pro`,
    text: `${o.inviter} meghívott a(z) „${o.garage}” garázsba.\n\nElfogadás: ${o.link}\n\nA meghívó 7 napig érvényes, egyszer használható, és csak ezzel az e-mail-címmel fogadható el.`,
    html: `<!doctype html><html lang="hu"><body style="margin:0;background:#101318;font-family:-apple-system,Segoe UI,Arial,sans-serif;color:#f4f4f5"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="100%" style="max-width:480px;background:#1c222b;border-radius:16px"><tr><td style="padding:32px"><p style="margin:0 0 24px;font-weight:700;font-size:18px;color:#f59e0b">Garage Pro</p><h1 style="margin:0 0 12px;font-size:22px">Meghívtak egy garázsba</h1><p style="margin:0 0 24px;line-height:1.5;color:#c9d1db">${i} meghívott a(z) „${g}” garázsba.</p><p style="margin:0 0 24px"><a href="${l}" style="display:inline-block;background:#f59e0b;color:#101318;font-weight:700;text-decoration:none;padding:14px 24px;border-radius:10px">Meghívó elfogadása</a></p><p style="margin:0;font-size:13px;line-height:1.5;color:#8d98a8">A meghívó 7 napig érvényes, egyszer használható, és csak ezzel az e-mail-címmel fogadható el. Ha nem számítottál rá, hagyd figyelmen kívül.</p></td></tr></table></td></tr></table></body></html>`,
  };
}

export async function handleInvite(body: unknown, d: InviteDeps): Promise<{ status: number; body: object }> {
  const b = (body ?? {}) as Record<string, unknown>;
  if (
    typeof b.garage_id !== 'string' ||
    typeof b.email !== 'string' ||
    !['editor', 'viewer'].includes(String(b.role))
  )
    return { status: 400, body: { code: 'invalid_data' } };
  let inv;
  try {
    // A jogosultságot az adatbázis ellenőrzi a hívó saját JWT-jével.
    inv = await d.createInvitation(b.garage_id, b.email, String(b.role));
  } catch (e) {
    return { status: 403, body: { code: (e as Error).message } };
  }
  try {
    await d.ensureUser(inv.email);
    await d.sendMail({
      to: inv.email,
      ...inviteMail({
        garage: inv.garage_name,
        inviter: inv.inviter,
        link: `${d.appOrigin}/meghivo#${inv.token}`,
      }),
    });
  } catch {
    await d.revokeInvitation(inv.id).catch(() => {});
    return { status: 502, body: { code: 'mail_failed' } };
  }
  return { status: 200, body: { id: inv.id } }; // a token nem kerül vissza a klienshez
}
