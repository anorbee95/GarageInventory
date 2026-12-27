import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Page } from '@/app/shell';
import { usePrefs } from '@/data/hooks';
import { fold } from '@/domain/search';
import { Button, Card, Empty, Input } from '@/ui/kit';
import { Sheet } from '@/ui/sheet';

const TOPICS: [string, string][] = [
  [
    'Hogyan veszek fel új tárgyat?',
    'Koppints alul a + gombra, majd az Új tárgy sorra. A név és a hely kötelező, a többi később is megadható. A „Mentés és következő” megtartja a helyet és a kategóriát, így egy polcot gyorsan végigvihetsz.',
  ],
  [
    'Még nem tudom, hova kerül',
    'Válaszd az „Elhelyezésre vár” helyet. Az Áttekintés oldalon egy gombbal elhelyezheted, amikor eldőlt.',
  ],
  [
    'Mit jelent az elérhető darabszám?',
    'Azt, ami most a helyén van. A kölcsönadott, a használatban lévő és a hiányzó darab ebből le van vonva, és külön látszik a tárgy adatlapján.',
  ],
  [
    'Készlet növelése, csökkentése',
    'A listában a + és − gomb egyet változtat. Az adatlapon 1, 5 és 10 darabos gombok vannak, és egyedi mennyiség is megadható. Nulla alá nem mehet.',
  ],
  [
    'Mi a korrekció?',
    'Ha a valóságban más a darabszám, mint az alkalmazásban, add meg a tényleges értéket. A különbség bekerül az előzménybe.',
  ],
  [
    'Tárgy és doboz mozgatása',
    'Tárgynál megadhatod, hány darabot viszel. Doboznál a teljes tartalom vele megy. A QR oldalon a Mozgatás módban csak beolvasod a forrást és a célt.',
  ],
  ['Dobozok egymásban', 'Egy dobozba tehető még egy doboz, de abba már nem. Foglalt doboz nem törölhető.'],
  [
    'Kölcsönadás és visszavétel',
    'A tárgy adatlapján a Kiadás gombbal rögzítsd, kinek és hány darabot adtál. A Kölcsön és hiány oldalon részletekben is visszaveheted, akár másik helyre.',
  ],
  [
    'Leltár',
    'Indíts leltárt a teljes garázsra, egy állványra vagy polcra. Tételenként jelöld, hogy egyezik-e. Bármikor félbehagyhatod. A készlet csak a lezáráskor változik.',
  ],
  [
    'QR-címkék nyomtatása',
    'A QR-címkék oldalon válaszd ki a helyeket és a méretet, majd készíts PDF-et. Nyomtatáskor 100%-os méretet állíts be. A kód átnevezés után is működik.',
  ],
  [
    'Nem indul a kamera',
    'Engedélyezd a kamerát a böngésző beállításaiban. Addig a Kézi gombbal beírhatod az azonosítót, vagy a Képből gombbal beolvashatsz egy fotót.',
  ],
  [
    'Működik internet nélkül?',
    'Igen. Minden készletművelet, a leltár, a QR, az import és az export is. A módosítások az eszközön várnak, és kapcsolódáskor maguktól szinkronizálódnak. A belépéshez és a tagkezeléshez internet kell. Legalább 30 naponta kapcsolódj.',
  ],
  [
    'Mi az ütközés?',
    'Ha ketten ugyanazt módosítjátok, vagy több darabot vesztek ki, mint amennyi van, az alkalmazás megkérdezi, melyik érték maradjon. A felső sávban piros jelzés mutatja, a Szinkronizálás oldalon dönthetsz.',
  ],
  [
    'Visszavonás',
    'A mentés utáni üzenetben, vagy a Szinkronizálás oldalon. A végleges törlés nem vonható vissza, lomtár nincs.',
  ],
  [
    'Archiválás vagy törlés?',
    'Az archivált tárgy eltűnik a listákból, de megmarad. A törölt tárgy az előzményeivel együtt végleg eltűnik.',
  ],
  [
    '3D nézet kezelése',
    'Egy ujjal forgatsz, két ujjal nagyítasz és mozgatsz. Koppints egy állványra, majd egy polcra. A kör alakú nyíl visszaállítja a kamerát. Ha akadozik, a Beállításokban válts alacsonyabb minőségre, vagy használd a 2D nézetet.',
  ],
  [
    'Garázs átrendezése',
    'Továbbiak › Garázs alaprajza. Húzd arrébb az állványokat, vagy írd be a méreteket. Csak a Mentés után látják mások. Foglalt állvány és polc nem törölhető.',
  ],
  [
    'Szerepkörök',
    'A tulajdonos mindent megtehet. A szerkesztő a tagkezelésen, a tulajdonjog átadásán és a garázs törlésén kívül mindent. A megtekintő csak nézhet, kereshet és QR-t olvashat.',
  ],
  [
    'Import Excelből',
    'Töltsd le a sablont, vagy használd a saját fájlodat. Az előnézetben minden sort ellenőrizhetsz, és a hibásakat kijavíthatod. Azonos névnél választhatsz: kihagyás, növelés vagy új tárgy.',
  ],
  [
    'Telepítés iPhone-ra',
    'Nyisd meg Safariban, Megosztás › Főképernyőhöz adás. Utána az ikonról indítsd, és ott is lépj be egyszer.',
  ],
];
export function HelpPage() {
  const [q, setQ] = useState('');
  const navigate = useNavigate();
  const { setPrefs } = usePrefs();
  const list = TOPICS.filter(([a, b]) =>
    fold(q)
      .split(/\s+/)
      .every((w) => fold(`${a} ${b}`).includes(w)),
  );
  return (
    <Page
      title="Súgó"
      actions={
        <Button
          onClick={() => {
            void setPrefs({ onboarding_done: false });
            navigate('/');
          }}
        >
          Bemutató újra
        </Button>
      }
    >
      <Input
        type="search"
        aria-label="Keresés a súgóban"
        placeholder="Miben segíthetek?"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {list.map(([a, b]) => (
        <Card key={a} className="p-0">
          <details open={q.length > 2 && list.length < 4}>
            <summary className="flex min-h-12 cursor-pointer items-center px-4 font-semibold">{a}</summary>
            <p className="px-4 pb-4 text-muted">{b}</p>
          </details>
        </Card>
      ))}
      {!list.length && (
        <Empty title="Erről nincs leírás">
          <p>Próbáld más szóval.</p>
        </Empty>
      )}
    </Page>
  );
}
const STEPS: [string, string][] = [
  [
    'Üdv a Garage Próban!',
    'A főoldalon a garázsod látható. Koppints egy állványra, majd egy polcra, és rögtön látod, mi van rajta.',
  ],
  [
    'Vedd fel az első tárgyat',
    'Az alsó + gombbal. Elég a név és a hely. Ha csak kipróbálnád, a Továbbiak › Import és export oldalon tölthetsz be törölhető demókészletet.',
  ],
  [
    'Ragassz fel QR-kódot',
    'A Továbbiak › QR-címkék oldalon nyomtathatsz. Beolvasás után azonnal a polc tartalmát látod.',
  ],
  [
    'Internet nélkül is megy',
    'Minden módosítás előbb az eszközre mentődik, és kapcsolódáskor szinkronizálódik. Az állapotot a felső sáv mutatja.',
  ],
];
export function WelcomeGuide() {
  const { setPrefs } = usePrefs();
  const [i, setI] = useState(0);
  const done = () => void setPrefs({ onboarding_done: true });
  const s = STEPS[i]!;
  return (
    <Sheet
      open
      onClose={done}
      title={s[0]}
      snap="half"
      footer={
        <div className="flex gap-3">
          <Button block onClick={done}>
            Kihagyás
          </Button>
          <Button block variant="primary" onClick={() => (i < STEPS.length - 1 ? setI(i + 1) : done())}>
            {i < STEPS.length - 1 ? 'Tovább' : 'Kezdjük'}
          </Button>
        </div>
      }
    >
      <p className="text-lg text-muted">{s[1]}</p>
      <p className="mt-6 text-sm text-muted" aria-live="polite">
        {i + 1} / {STEPS.length}
      </p>
    </Sheet>
  );
}
export function PrivacyPage() {
  return (
    <Page title="Adatvédelmi tájékoztató">
      <Card className="space-y-4 [&_h2]:font-bold [&_p]:text-muted">
        <div>
          <h2>Ki kezeli az adatokat?</h2>
          <p>
            A garázs tulajdonosa, aki ezt az alkalmazást családi használatra üzemelteti. Kérdéssel hozzá
            fordulj.
          </p>
        </div>
        <div>
          <h2>Milyen adatokat tárolunk?</h2>
          <p>
            E-mail-címet a belépéshez, megjelenő nevet és monogramszínt, személyes beállításokat, kedvenceket,
            keresési előzményt, valamint a garázs készletét és a készletváltozások naplóját (ki, mikor, mit).
            A kölcsönadásnál beírt név is személyes adat, csak annyit írj be, amennyi szükséges.
          </p>
        </div>
        <div>
          <h2>Hol vannak az adatok?</h2>
          <p>
            A Supabase adatbázisában, és offline használathoz a saját eszközöd böngészőjében. A belépési
            kódokat és a meghívókat e-mail-szolgáltató (Resend) kézbesíti. Az alkalmazás nem használ
            analitikát, hirdetést vagy követést.
          </p>
        </div>
        <div>
          <h2>Kamera és képek</h2>
          <p>
            A QR-kód felismerése az eszközödön történik. Kép vagy videó nem kerül feltöltésre és mentésre.
          </p>
        </div>
        <div>
          <h2>Mennyi ideig?</h2>
          <p>A fiókod törléséig. A technikai műveletnapló 90 nap után törlődik.</p>
        </div>
        <div>
          <h2>Jogaid</h2>
          <p>
            A Profil oldalon letöltheted a saját adataidat, módosíthatod a nevedet és e-mail-címedet, vagy
            törölheted a fiókodat. Törléskor a közös tárgyak megmaradnak, de a neved nem szerepel többé.
            Panasszal a Nemzeti Adatvédelmi és Információszabadság Hatósághoz (NAIH) fordulhatsz.
          </p>
        </div>
        <p>
          Fontos: a böngésző tárhelye nem erős biztonsági határ. Zárold az eszközöd, és közös gépen jelentkezz
          ki.
        </p>
      </Card>
    </Page>
  );
}
