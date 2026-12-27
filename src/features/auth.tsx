import { useEffect, useRef, useState, type FormEvent } from 'react';
import { toMessage } from '@/domain/errors';
import { defaultTemplate, emptyTemplate } from '@/domain/templates';
import {
  boot,
  createGarage,
  finishLogin,
  logout,
  requestOtp,
  saveProfile,
  useSession,
  verifyOtp,
} from '@/data/session';
import { newId } from '@/lib/util';
import { Logo, LogoMark } from '@/app/logo';
import { AppToaster } from '@/app/shell';
import { Button, Card, Field, Input, Segmented } from '@/ui/kit';
import { COLORS } from '@/ui/icons';
import { ColorPicker } from './pickers';

/** Aszinkron űrlapküldés egységes hibaszöveggel. */
export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const run = (fn: () => Promise<unknown>) => async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await fn();
    } catch (x) {
      setError(toMessage(x));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, setError };
}
const COOLDOWN = 60;
export function OtpForm({
  email: fixed,
  onDone,
  submitLabel = 'Belépés',
}: {
  email?: string;
  onDone: () => Promise<void> | void;
  submitLabel?: string;
}) {
  const [email, setEmail] = useState(fixed ?? '');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(0);
  const { busy, error, run } = useSubmit();
  const codeRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!wait) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  const send = run(async () => {
    await requestOtp(email);
    setSent(true);
    setCode('');
    setWait(COOLDOWN);
    setTimeout(() => codeRef.current?.focus(), 50);
  });
  const check = run(async () => {
    await verifyOtp(email, code);
    await onDone();
  });
  if (!sent)
    return (
      <form onSubmit={send} className="space-y-4">
        <Field label="E-mail-cím" error={error}>
          {(a) => (
            <Input
              {...a}
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              required
              readOnly={Boolean(fixed)}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" size="lg" block busy={busy}>
          Kód kérése
        </Button>
      </form>
    );
  return (
    <form onSubmit={check} className="space-y-4">
      <p className="text-muted">
        Ha a <b className="text-fg">{email}</b> cím jogosult, elküldtük a 8 jegyű kódot. 10 percig érvényes.
      </p>
      <Field label="Belépési kód" error={error}>
        {(a) => (
          <Input
            {...a}
            ref={codeRef}
            name="one-time-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{8}"
            required
            className="text-center text-2xl font-bold tracking-[0.4em]"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
          />
        )}
      </Field>
      <Button type="submit" variant="primary" size="lg" block busy={busy} disabled={code.length !== 8}>
        {submitLabel}
      </Button>
      <div className="flex justify-between gap-2">
        <Button variant="ghost" onClick={() => setSent(false)} disabled={Boolean(fixed)}>
          Másik cím
        </Button>
        <Button variant="ghost" disabled={wait > 0 || busy} onClick={() => void send()}>
          {wait ? `Új kód ${wait} mp múlva` : 'Új kód küldése'}
        </Button>
      </div>
    </form>
  );
}
function ProfileStep() {
  const [name, setName] = useState('');
  const [color, setColor] = useState(COLORS[0]!);
  const { busy, error, run } = useSubmit();
  return (
    <form className="space-y-4" onSubmit={run(() => saveProfile(name, color))}>
      <h1 className="text-2xl font-bold">Hogy hívnak?</h1>
      <Field label="Megjelenő név" error={error}>
        {(a) => (
          <Input
            {...a}
            autoComplete="name"
            required
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        )}
      </Field>
      <ColorPicker label="Monogram színe" value={color} onChange={setColor} />
      <Button type="submit" variant="primary" size="lg" block busy={busy} disabled={!name.trim()}>
        Tovább
      </Button>
    </form>
  );
}
function GarageStep() {
  const [name, setName] = useState('Saját garázs');
  const [kind, setKind] = useState<'template' | 'empty'>('template');
  const [size, setSize] = useState({ w: '300', l: '500' });
  const [id] = useState(newId);
  const { busy, error, run } = useSubmit();
  return (
    <form
      className="space-y-4"
      onSubmit={run(() =>
        createGarage(
          id,
          kind === 'template'
            ? defaultTemplate(newId, name)
            : emptyTemplate(name, Math.round(Number(size.w) * 10), Math.round(Number(size.l) * 10)),
        ),
      )}
    >
      <h1 className="text-2xl font-bold">Garázs létrehozása</h1>
      <Field label="Garázs neve" error={error}>
        {(a) => (
          <Input {...a} required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        )}
      </Field>
      <Segmented
        label="Kiindulás"
        value={kind}
        onChange={setKind}
        options={[
          { value: 'template', label: 'Alapsablon' },
          { value: 'empty', label: 'Üres garázs' },
        ]}
      />
      {kind === 'template' ? (
        <p className="text-sm text-muted">
          4 × 2,5 méter, 7 állvány, 35 polc. Az ajtó mérete, az állványköz és az állványmagasság becsült
          érték, a szerkesztőben pontosíthatod.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Szélesség (cm)">
            {(a) => (
              <Input
                {...a}
                inputMode="numeric"
                required
                value={size.w}
                onChange={(e) => setSize({ ...size, w: e.target.value.replace(/\D/g, '') })}
              />
            )}
          </Field>
          <Field label="Hosszúság (cm)">
            {(a) => (
              <Input
                {...a}
                inputMode="numeric"
                required
                value={size.l}
                onChange={(e) => setSize({ ...size, l: e.target.value.replace(/\D/g, '') })}
              />
            )}
          </Field>
        </div>
      )}
      <Button type="submit" variant="primary" size="lg" block busy={busy}>
        Létrehozás
      </Button>
    </form>
  );
}
export function AuthScreen() {
  const { stage, notice, identity } = useSession();
  return (
    <main className="pt-safe pb-safe grid min-h-dvh place-items-center p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex justify-center">
          <Logo />
        </div>
        {notice && (
          <p role="alert" className="rounded-xl bg-raised p-3 text-sm">
            {notice}
          </p>
        )}
        <Card className="p-6">
          {stage === 'config' && (
            <>
              <h1 className="mb-2 text-xl font-bold">Hiányzó beállítás</h1>
              <p className="text-muted">
                Add meg a VITE_SUPABASE_URL és a VITE_SUPABASE_PUBLISHABLE_KEY értékét, majd építsd újra az
                alkalmazást.
              </p>
            </>
          )}
          {stage === 'login' && (
            <>
              <h1 className="mb-4 text-2xl font-bold">Belépés</h1>
              <OtpForm onDone={finishLogin} />
              <p className="mt-4 text-sm text-muted">Csak meghívott e-mail-címmel lehet belépni.</p>
            </>
          )}
          {stage === 'profile' && <ProfileStep />}
          {stage === 'onboarding' && <GarageStep />}
          {stage === 'no_garage' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold">Még nem vagy tagja garázsnak</h1>
              <p className="text-muted">
                Nyisd meg a meghívó e-mailben kapott hivatkozást, vagy kérj új meghívót a tulajdonostól.
              </p>
              <Button block onClick={() => void logout()}>
                Kijelentkezés
              </Button>
            </div>
          )}
          {stage === 'locked' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold">Offline hozzáférés lejárt</h1>
              <p className="text-muted">
                Több mint 30 napja nem kapcsolódtál a szerverhez. A nem szinkronizált módosításaid
                megmaradtak. Internetkapcsolattal lépj be újra.
              </p>
              <OtpForm {...(identity?.email ? { email: identity.email } : {})} onDone={finishLogin} />
            </div>
          )}
          {stage === 'unreachable' && (
            <div className="space-y-4">
              <LogoMark />
              <h1 className="text-xl font-bold">Nincs kapcsolat</h1>
              <p className="text-muted">Az első belépéshez internet kell. Utána offline is használható.</p>
              <Button block variant="primary" onClick={() => void boot()}>
                Újrapróbálás
              </Button>
            </div>
          )}
        </Card>
      </div>
      <AppToaster />
    </main>
  );
}
