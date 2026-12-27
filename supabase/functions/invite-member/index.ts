import { createClient } from 'npm:@supabase/supabase-js@2.121.0';
import { handleInvite } from './handler.ts';

const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`Hiányzó környezeti változó: ${k}`);
  return v;
};
/** Új projektben a titkos kulcsok JSON szótárban vannak; a régi service_role csak tartalék. */
function secretKey(): string {
  const dict = Deno.env.get('SUPABASE_SECRET_KEYS');
  const key = dict ? (JSON.parse(dict) as Record<string, string>).default : undefined;
  return key ?? env('SUPABASE_SERVICE_ROLE_KEY');
}
const origin = env('APP_ORIGIN');
const cors = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: cors });
  const url = env('SUPABASE_URL');
  const opts = { auth: { persistSession: false, autoRefreshToken: false } };
  const user = createClient(url, req.headers.get('apikey') ?? '', {
    ...opts,
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const admin = createClient(url, secretKey(), opts);
  const r = await handleInvite(await req.json().catch(() => null), {
    appOrigin: origin,
    async createInvitation(p_garage, p_email, p_role) {
      const { data, error } = await user.rpc('create_invitation', { p_garage, p_email, p_role });
      if (error) throw new Error(error.message);
      return data;
    },
    async revokeInvitation(p_id) {
      await user.rpc('revoke_invitation', { p_id });
    },
    async ensureUser(email) {
      const { error } = await admin.auth.admin.createUser({ email, email_confirm: true });
      if (error && error.code !== 'email_exists') throw error;
    },
    async sendMail(m) {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: env('MAIL_FROM'), ...m }),
      });
      if (!res.ok) throw new Error('mail_failed');
    },
  });
  return Response.json(r.body, { status: r.status, headers: cors });
});
