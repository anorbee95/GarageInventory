import { Download, LogOut, ShieldAlert, UserPlus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Avatar, Page } from '@/app/shell';
import { useGarage, useQuery } from '@/data/hooks';
import {
  afterGarageGone,
  changeEmail,
  emailChanged,
  logout,
  online,
  saveProfile,
  sendInvite,
  supabase,
  useSession,
  verifyOtp,
} from '@/data/session';
import { toMessage } from '@/domain/errors';
import { t } from '@/domain/texts';
import type { Role } from '@/domain/types';
import { download, fmtDate, today } from '@/lib/util';
import { Badge, Button, Card, Field, Input, Row, Select } from '@/ui/kit';
import { confirmDialog, Sheet } from '@/ui/sheet';
import { OtpForm, useSubmit } from './auth';
import { ColorPicker } from './pickers';

/** Érzékeny művelet: előbb friss OTP, utána maga a művelet. */
function ReauthSheet({
  title,
  onClose,
  action,
}: {
  title: string;
  onClose: () => void;
  action: () => Promise<void>;
}) {
  const email = useSession((s) => s.identity?.email ?? '');
  return (
    <Sheet open onClose={onClose} title={title} snap="half">
      <p className="mb-4 text-muted">A biztonságod érdekében erősítsd meg egy új kóddal.</p>
      <OtpForm
        email={email}
        submitLabel="Megerősítés"
        onDone={async () => {
          await action();
          onClose();
        }}
      />
    </Sheet>
  );
}
async function guardPending(count: number, what: string): Promise<boolean> {
  return (
    !count ||
    confirmDialog({
      title: `${count} módosítás nincs szinkronizálva`,
      text: `Ha most ${what}, ezek a módosítások véglegesen elvesznek erről az eszközről. Ha van internet, előbb várd meg a szinkront.`,
      confirm: 'Elvetés és folytatás',
      danger: true,
    })
  );
}
export function ProfilePage() {
  const { members, userId, garage, role } = useGarage();
  const { identity } = useSession();
  const navigate = useNavigate();
  const me = members.find((m) => m.id === userId);
  const [name, setName] = useState(me?.display_name ?? '');
  const [color, setColor] = useState(me?.monogram_color ?? '#F59E0B');
  const [step, setStep] = useState<'email' | 'account' | null>(null);
  const pending = useQuery((db) => db.outbox.where('status').notEqual('applied').count()) ?? 0;
  const { busy, error, run } = useSubmit();
  const leave = async (scope: 'local' | 'global') => {
    if (!(await guardPending(pending, 'kijelentkezel'))) return;
    if (
      scope === 'global' &&
      !(await confirmDialog({
        title: 'Kijelentkezés minden eszközről?',
        text: 'A többi eszközön a következő kapcsolódáskor újra be kell lépni.',
        confirm: 'Kijelentkezés',
      }))
    )
      return;
    await logout(scope).catch((e: unknown) => toast.error(toMessage(e)));
  };
  return (
    <Page title="Profil">
      <Card className="space-y-4">
        <div className="flex items-center gap-4">
          <Avatar name={name || '?'} color={color} className="size-16 text-2xl" />
          <div className="min-w-0">
            <p className="truncate font-semibold">{identity?.email}</p>
            <Badge tone="accent">{t.roles[role]}</Badge>{' '}
            <span className="text-sm text-muted">{garage.name}</span>
          </div>
        </div>
        <form
          className="space-y-4"
          onSubmit={run(async () => {
            await saveProfile(name, color);
            toast.success('Profil mentve');
          })}
        >
          <Field label="Megjelenő név" error={error}>
            {(a) => (
              <Input {...a} required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
            )}
          </Field>
          <ColorPicker label="Monogram színe" value={color} onChange={setColor} />
          <Button
            type="submit"
            variant="primary"
            busy={busy}
            disabled={!name.trim() || (name === me?.display_name && color === me?.monogram_color)}
          >
            Mentés
          </Button>
        </form>
      </Card>
      <Card className="p-2">
        <Row
          title="E-mail-cím módosítása"
          sub="Kódot küldünk a régi és az új címre is"
          onClick={() => setStep('email')}
        />
        <Row title="Tagok és meghívók" onClick={() => navigate('/tagok')} />
        <Row
          icon={<Download className="size-5" aria-hidden />}
          title="Saját adataim letöltése"
          sub="JSON fájl"
          onClick={() =>
            void online<unknown>('export_my_data').then(
              (d) =>
                download(
                  JSON.stringify(d, null, 2),
                  `garage-pro-sajat-adatok-${today()}.json`,
                  'application/json',
                ),
              (e: unknown) => toast.error(toMessage(e)),
            )
          }
        />
        <Row title="Adatvédelmi tájékoztató" onClick={() => navigate('/adatvedelem')} />
      </Card>
      <Card className="flex flex-wrap gap-2">
        <Button onClick={() => void leave('local')}>
          <LogOut aria-hidden />
          Kijelentkezés
        </Button>
        <Button onClick={() => void leave('global')}>Kijelentkezés mindenhol</Button>
        <Button
          variant="ghost"
          className="text-danger"
          onClick={() =>
            role === 'owner'
              ? void confirmDialog({ title: 'Előbb add át a garázst', text: t.errors.owner_must_transfer })
              : void guardPending(pending, 'törlöd a fiókodat').then((ok) => ok && setStep('account'))
          }
        >
          Fiók törlése
        </Button>
      </Card>
      {step === 'account' && (
        <ReauthSheet
          title="Fiók végleges törlése"
          onClose={() => setStep(null)}
          action={async () => {
            if (
              !(await confirmDialog({
                title: 'Végleg törlöd a fiókodat?',
                text: 'A neved és a személyes beállításaid törlődnek. A közös tárgyak megmaradnak, a korábbi műveleteidnél „Törölt felhasználó” látszik.',
                confirm: 'Fiók törlése',
                danger: true,
              }))
            )
              return;
            await online('delete_account');
            await afterGarageGone();
          }}
        />
      )}
      {step === 'email' && <EmailSheet onClose={() => setStep(null)} />}
    </Page>
  );
}
function EmailSheet({ onClose }: { onClose: () => void }) {
  const current = useSession((s) => s.identity?.email ?? '');
  const [ok, setOk] = useState(false);
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const { busy, error, run } = useSubmit();
  return (
    <Sheet open onClose={onClose} title="E-mail-cím módosítása" snap="half">
      {!ok ? (
        <OtpForm email={current} submitLabel="Megerősítés" onDone={() => setOk(true)} />
      ) : !sent ? (
        <form
          className="space-y-4"
          onSubmit={run(async () => {
            await changeEmail(email);
            setSent(true);
          })}
        >
          <Field label="Új e-mail-cím" error={error}>
            {(a) => (
              <Input {...a} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            )}
          </Field>
          <Button type="submit" block variant="primary" busy={busy}>
            Kód küldése az új címre
          </Button>
        </form>
      ) : (
        <form
          className="space-y-4"
          onSubmit={run(async () => {
            await verifyOtp(email, code, 'email_change');
            emailChanged(email.trim().toLowerCase());
            toast.success('E-mail-cím módosítva');
            onClose();
          })}
        >
          <Field label="Az új címre küldött kód" error={error}>
            {(a) => (
              <Input
                {...a}
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
              />
            )}
          </Field>
          <Button type="submit" block variant="primary" busy={busy} disabled={code.length !== 8}>
            Megerősítés
          </Button>
        </form>
      )}
    </Sheet>
  );
}

interface Invitation {
  id: string;
  email: string;
  role: Role;
  expires_at: string;
}
export function MembersPage() {
  const { members, userId, garage, role } = useGarage();
  const pending = useQuery((db) => db.outbox.where('status').notEqual('applied').count()) ?? 0;
  const owner = role === 'owner';
  const [invites, setInvites] = useState<Invitation[]>([]);
  const [email, setEmail] = useState('');
  const [newRole, setRole] = useState<'editor' | 'viewer'>('editor');
  const [transfer, setTransfer] = useState<string | null>(null);
  const [drop, setDrop] = useState(false);
  const { busy, error, run } = useSubmit();
  const load = useCallback(async () => {
    if (!owner || !navigator.onLine) return;
    const { data } = await supabase()
      .from('invitations')
      .select('id,email,role,expires_at')
      .eq('garage_id', garage.id)
      .is('used_at', null)
      .is('revoked_at', null);
    setInvites(((data ?? []) as Invitation[]).filter((i) => new Date(i.expires_at) > new Date()));
  }, [owner, garage.id]);
  useEffect(() => void load(), [load]);
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
      await load();
    } catch (e) {
      toast.error(toMessage(e));
    }
  };
  return (
    <Page title="Tagok">
      <Card className="p-2">
        {[...members]
          .sort((a, b) => a.joined_at.localeCompare(b.joined_at))
          .map((m) => (
            <Row
              key={m.id}
              icon={<Avatar name={m.display_name} color={m.monogram_color} />}
              title={`${m.display_name}${m.id === userId ? ' (te)' : ''}`}
              sub={t.roles[m.role]}
              right={
                owner && m.id !== userId ? (
                  <span className="flex gap-1">
                    <Select
                      aria-label={`${m.display_name} szerepköre`}
                      className="w-36"
                      value={m.role}
                      onChange={(e) =>
                        e.target.value === 'owner'
                          ? setTransfer(m.id)
                          : void act(
                              () =>
                                online('set_member_role', {
                                  p_garage: garage.id,
                                  p_user: m.id,
                                  p_role: e.target.value,
                                }),
                              'Szerepkör módosítva',
                            )
                      }
                    >
                      <option value="editor">Szerkesztő</option>
                      <option value="viewer">Megtekintő</option>
                      <option value="owner">Tulajdonjog átadása…</option>
                    </Select>
                    <Button
                      variant="ghost"
                      onClick={() =>
                        void confirmDialog({
                          title: `Eltávolítod: ${m.display_name}?`,
                          text: 'A következő kapcsolódáskor elveszíti a hozzáférését, és a készülékéről törlődnek a garázs adatai. A függő módosításai nem kerülnek be.',
                          confirm: 'Eltávolítás',
                          danger: true,
                        }).then((ok) =>
                          ok
                            ? act(
                                () => online('remove_member', { p_garage: garage.id, p_user: m.id }),
                                'Tag eltávolítva',
                              )
                            : undefined,
                        )
                      }
                    >
                      Eltávolítás
                    </Button>
                  </span>
                ) : m.id === userId && !owner ? (
                  <Button
                    variant="ghost"
                    onClick={() =>
                      void guardPending(pending, 'kilépsz').then(async (go) => {
                        if (
                          go &&
                          (await confirmDialog({
                            title: 'Kilépsz a garázsból?',
                            text: 'Csak új meghívóval térhetsz vissza.',
                            confirm: 'Kilépés',
                            danger: true,
                          }))
                        )
                          await act(async () => {
                            await online('remove_member', { p_garage: garage.id, p_user: userId });
                            await afterGarageGone();
                          }, 'Kiléptél a garázsból');
                      })
                    }
                  >
                    Kilépés
                  </Button>
                ) : (
                  <Badge>{t.roles[m.role]}</Badge>
                )
              }
            />
          ))}
      </Card>
      {owner && (
        <Card className="space-y-4">
          <h2 className="flex items-center gap-2 font-bold">
            <UserPlus className="size-5" aria-hidden />
            Meghívás
          </h2>
          <form
            className="space-y-3"
            onSubmit={run(async () => {
              await sendInvite(garage.id, email, newRole);
              toast.success('Meghívó elküldve');
              setEmail('');
              await load();
            })}
          >
            <Field label="E-mail-cím" error={error}>
              {(a) => (
                <Input
                  {...a}
                  type="email"
                  required
                  autoCapitalize="none"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              )}
            </Field>
            <Field
              label="Szerepkör"
              hint={
                newRole === 'editor'
                  ? 'Mindent szerkeszthet: készletet, alaprajzot, végleges törlést is. Tagokat nem kezelhet.'
                  : 'Csak nézhet, kereshet és QR-t olvashat be.'
              }
            >
              {(a) => (
                <Select {...a} value={newRole} onChange={(e) => setRole(e.target.value as 'editor')}>
                  <option value="editor">Szerkesztő</option>
                  <option value="viewer">Megtekintő</option>
                </Select>
              )}
            </Field>
            <Button type="submit" variant="primary" busy={busy}>
              Meghívó küldése
            </Button>
          </form>
          {invites.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-muted">Függő meghívók</h3>
              {invites.map((i) => (
                <Row
                  key={i.id}
                  title={i.email}
                  sub={`${t.roles[i.role]} · lejár: ${fmtDate(i.expires_at)}`}
                  right={
                    <span className="flex">
                      <Button
                        variant="ghost"
                        onClick={() =>
                          void act(
                            () => sendInvite(garage.id, i.email, i.role),
                            'Új meghívó elküldve, a régi érvénytelen',
                          )
                        }
                      >
                        Újraküldés
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() =>
                          void act(() => online('revoke_invitation', { p_id: i.id }), 'Meghívó visszavonva')
                        }
                      >
                        Visszavonás
                      </Button>
                    </span>
                  }
                />
              ))}
            </div>
          )}
        </Card>
      )}
      {owner && (
        <Card className="space-y-3 border-danger">
          <h2 className="flex items-center gap-2 font-bold text-danger">
            <ShieldAlert className="size-5" aria-hidden />
            Garázs törlése
          </h2>
          <p className="text-sm text-muted">
            Minden tárgy, hely, előzmény és tagság véglegesen törlődik minden eszközről. A kinyomtatott
            QR-címkék nem működnek többé. Előtte érdemes Excel-exportot készíteni.
          </p>
          {pending > 0 && <p className="text-sm text-warn">{pending} módosítás még nincs szinkronizálva.</p>}
          <Button
            variant="danger"
            onClick={() =>
              void confirmDialog({
                title: 'Végleg törlöd a garázst?',
                text: (
                  <>
                    Írd be a garázs nevét: <b>{garage.name}</b>
                  </>
                ),
                typed: garage.name,
                confirm: 'Tovább',
                danger: true,
              }).then((ok) => ok && setDrop(true))
            }
          >
            Garázs törlése
          </Button>
        </Card>
      )}
      {transfer && (
        <ReauthSheet
          title="Tulajdonjog átadása"
          onClose={() => setTransfer(null)}
          action={async () => {
            await online('transfer_ownership', { p_garage: garage.id, p_user: transfer });
            toast.success('Tulajdonjog átadva. Te szerkesztő lettél.');
          }}
        />
      )}
      {drop && (
        <ReauthSheet
          title="Garázs végleges törlése"
          onClose={() => setDrop(false)}
          action={async () => {
            await online('delete_garage', { p_garage: garage.id, p_name: garage.name });
            await afterGarageGone();
          }}
        />
      )}
    </Page>
  );
}
