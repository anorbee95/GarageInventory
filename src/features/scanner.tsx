import { BrowserQRCodeReader } from '@zxing/browser';
import { Flashlight, ImageUp, Keyboard, SwitchCamera, ZoomIn } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useGarage, usePrefs } from '@/data/hooks';
import { parseQr } from '@/domain/qr';
import type { Location } from '@/domain/types';
import { cn } from '@/lib/util';
import { Button, Field, Input } from '@/ui/kit';

type Track = Omit<MediaStreamTrack, 'getCapabilities'> & {
  getCapabilities?(): { torch?: boolean; zoom?: { min: number; max: number } };
};
let audio: AudioContext | null = null;
export function feedback(ok: boolean, o: { sound?: boolean | undefined; vibration?: boolean | undefined }) {
  if (o.vibration !== false) navigator.vibrate?.(ok ? 40 : [60, 50, 60]);
  if (!o.sound) return;
  try {
    audio ??= new AudioContext();
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = ok ? 880 : 220;
    gain.gain.setValueAtTime(0.12, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.16);
    osc.connect(gain).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + 0.17);
  } catch {
    // Hang nélkül is teljes értékű a visszajelzés.
  }
}
/** Kép helyi dekódolása; a kép nem hagyja el az eszközt. */
export async function decodeImage(file: Blob): Promise<string | null> {
  const bmp = await createImageBitmap(file);
  for (const size of [1200, 700, 2000]) {
    const k = Math.min(1, size / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    try {
      return new BrowserQRCodeReader().decodeFromCanvas(c).getText();
    } catch {
      // Más méretben még olvasható lehet.
    }
  }
  return null;
}
const DENIED: Record<string, string> = {
  NotAllowedError:
    'A kamera nincs engedélyezve. iPhone-on: Beállítások › Alkalmazások › Safari › Kamera, vagy a címsor melletti menüben. Addig kézzel vagy képből is beolvashatsz.',
  NotFoundError: 'Ezen az eszközön nem található kamera.',
  NotReadableError: 'A kamerát most más alkalmazás használja.',
};

/** Kamerás, képes és kézi beolvasás. Sikeres találat után a kamera leáll, hacsak nem sorozatos a mód. */
export function Scanner({
  onLocation,
  continuous,
  compact,
}: {
  onLocation: (l: Location) => void;
  continuous?: boolean;
  compact?: boolean;
}) {
  const { inv } = useGarage();
  const { prefs } = usePrefs();
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const last = useRef({ text: '', at: 0 });
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [on, setOn] = useState(true);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [caps, setCaps] = useState<{ torch: boolean; zoom: { min: number; max: number } | null }>({
    torch: false,
    zoom: null,
  });
  const [torch, setTorch] = useState(false);
  const [flash, setFlash] = useState(false);
  const [manual, setManual] = useState(false);
  const [code, setCode] = useState('');
  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);
  const accept = useCallback(
    (l: Location | undefined, miss: string) => {
      if (!l) {
        feedback(false, prefs);
        setMessage(miss);
        return;
      }
      feedback(true, prefs);
      setMessage(null);
      setFlash(true);
      setTimeout(() => setFlash(false), 250);
      if (!continuous) {
        stop();
        setOn(false);
      }
      onLocation(l);
    },
    [continuous, onLocation, prefs, stop],
  );
  const handle = useCallback(
    (text: string) => {
      const now = Date.now();
      if (last.current.text === text && now - last.current.at < 2500) return;
      last.current = { text, at: now };
      const id = parseQr(text);
      if (!id) return accept(undefined, 'Ez nem Garage Pro címke.');
      accept(
        inv.location.get(id),
        'Ez a hely nem található. Lehet, hogy törölték, vagy ez az eszköz még nem szinkronizált.',
      );
    },
    [accept, inv],
  );
  const latest = useRef(handle);
  latest.current = handle;
  useEffect(() => {
    if (!on) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const reader = new BrowserQRCodeReader();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const loop = () => {
      const v = video.current;
      if (!live) return;
      if (v && v.readyState >= 2 && v.videoWidth) {
        const k = Math.min(1, 900 / Math.max(v.videoWidth, v.videoHeight));
        canvas.width = v.videoWidth * k;
        canvas.height = v.videoHeight * k;
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        try {
          latest.current(reader.decodeFromCanvas(canvas).getText());
        } catch {
          // Ezen a képkockán nem volt olvasható kód.
        }
      }
      timer = setTimeout(loop, 140);
    };
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia)
          throw Object.assign(new Error(), { name: 'NotFoundError' });
        const s = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: facing }, width: { ideal: 1280 } },
        });
        if (!live) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        const c = (s.getVideoTracks()[0] as Track | undefined)?.getCapabilities?.();
        setCaps({
          torch: Boolean(c?.torch),
          zoom: c?.zoom ? { min: c.zoom.min, max: Math.min(c.zoom.max, 5) } : null,
        });
        setError(null);
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play().catch(() => {});
        }
        loop();
      } catch (e) {
        if (live)
          setError(
            DENIED[(e as Error).name] ?? 'A kamera nem indítható. Próbáld kézi azonosítóval vagy képből.',
          );
      }
    })();
    const hide = () => document.visibilityState === 'hidden' && (stop(), setOn(false));
    document.addEventListener('visibilitychange', hide);
    return () => {
      live = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', hide);
      stop();
    };
  }, [on, facing, stop]);
  const constrain = (c: object) =>
    void stream.current
      ?.getVideoTracks()[0]
      ?.applyConstraints({ advanced: [c] } as MediaTrackConstraints)
      .catch(() => {});
  const byCode = () =>
    accept(
      inv.data.locations.find((l) => l.code.toLowerCase() === code.trim().toLowerCase()),
      'Nincs ilyen azonosító.',
    );
  return (
    <div className={cn('flex flex-col gap-3', !compact && 'h-full')}>
      <div
        className={cn(
          'relative overflow-hidden rounded-2xl bg-black',
          compact ? 'h-[38dvh]' : 'min-h-64 flex-1',
        )}
      >
        <video
          ref={video}
          muted
          playsInline
          className={cn('size-full object-cover', facing === 'user' && '-scale-x-100', !on && 'opacity-30')}
          aria-label="Kamerakép"
        />
        {on && !error && (
          <div
            aria-hidden
            className={cn(
              'absolute left-1/2 top-1/2 size-56 -translate-x-1/2 -translate-y-1/2 rounded-3xl border-4 transition-colors',
              flash ? 'border-ok' : 'border-accent',
            )}
          />
        )}
        {!on && (
          <div className="absolute inset-0 grid place-items-center">
            <Button
              variant="primary"
              size="lg"
              onClick={() => {
                last.current = { text: '', at: 0 };
                setOn(true);
              }}
            >
              Új beolvasás
            </Button>
          </div>
        )}
        {error && (
          <p role="alert" className="absolute inset-0 grid place-items-center p-6 text-center text-white">
            {error}
          </p>
        )}
        {on && !error && (
          <div className="absolute inset-x-0 bottom-0 flex justify-center gap-2 p-3">
            <Button
              size="icon"
              aria-label="Kamera váltása"
              onClick={() => setFacing(facing === 'user' ? 'environment' : 'user')}
            >
              <SwitchCamera aria-hidden />
            </Button>
            {caps.torch && (
              <Button
                size="icon"
                aria-label="Vaku"
                aria-pressed={torch}
                variant={torch ? 'primary' : 'secondary'}
                onClick={() => {
                  constrain({ torch: !torch });
                  setTorch(!torch);
                }}
              >
                <Flashlight aria-hidden />
              </Button>
            )}
            {caps.zoom && (
              <label className="flex min-h-11 items-center gap-2 rounded-xl bg-raised px-3">
                <ZoomIn className="size-5" aria-hidden />
                <span className="sr-only">Nagyítás</span>
                <input
                  type="range"
                  min={caps.zoom.min}
                  max={caps.zoom.max}
                  step={0.1}
                  defaultValue={caps.zoom.min}
                  onChange={(e) => constrain({ zoom: Number(e.target.value) })}
                />
              </label>
            )}
          </div>
        )}
      </div>
      {message && (
        <p role="alert" className="rounded-xl bg-raised p-3 text-sm text-warn">
          {message}
        </p>
      )}
      <div className="flex gap-2">
        <Button className="flex-1" aria-expanded={manual} onClick={() => setManual(!manual)}>
          <Keyboard aria-hidden />
          Kézi
        </Button>
        <Button className="flex-1" asChild>
          <label>
            <ImageUp aria-hidden />
            Képből
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              aria-label="QR-kód beolvasása képből"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f)
                  void decodeImage(f).then(
                    (x) => {
                      last.current = { text: '', at: 0 };
                      if (x) handle(x);
                      else accept(undefined, 'A képen nem találtam QR-kódot.');
                    },
                    () => accept(undefined, 'Ez a kép nem olvasható.'),
                  );
              }}
            />
          </label>
        </Button>
      </div>
      {manual && (
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            byCode();
          }}
        >
          <Field label="Azonosító" className="flex-1">
            {(a) => (
              <Input
                {...a}
                autoFocus
                autoCapitalize="characters"
                autoComplete="off"
                placeholder="pl. B1-P3"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            )}
          </Field>
          <Button type="submit" variant="primary" disabled={!code.trim()}>
            Keresés
          </Button>
        </form>
      )}
    </div>
  );
}
