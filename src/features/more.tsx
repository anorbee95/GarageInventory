import {
  BarChart3,
  Box,
  CircleHelp,
  Cog,
  FileSpreadsheet,
  Handshake,
  LayoutGrid,
  ListChecks,
  Map,
  RefreshCw,
  Smartphone,
  Stethoscope,
  Tags,
  Users,
} from 'lucide-react';
import { useNavigate } from 'react-router';
import { Page } from '@/app/shell';
import { Card, Row } from '@/ui/kit';

const GROUPS = [
  {
    title: 'Készlet',
    rows: [
      ['/attekintes', 'Áttekintés', 'Statisztika, legutóbbiak, kedvencek', BarChart3],
      ['/dobozok', 'Dobozok', 'Minden doboz egy listában', Box],
      ['/kiadott', 'Kölcsön és hiány', 'Kölcsönadott, használatban lévő, hiányzó', Handshake],
      ['/leltar', 'Leltár', 'Számolás és korrekció', ListChecks],
      ['/garazs-mod', 'Garázs mód', 'Nagy gombok, QR, gyors készlet', Smartphone],
    ],
  },
  {
    title: 'Rendszerezés',
    rows: [
      ['/besorolas', 'Kategóriák, címkék, mezők', 'Besorolás szerkesztése', Tags],
      ['/cimkek', 'QR-címkék', 'Tervezés, PDF, nyomtatás', LayoutGrid],
      ['/szerkeszto', 'Garázs alaprajza', 'Állványok, polcok, ajtó', Map],
      ['/adatok', 'Import és export', 'CSV, Excel, demókészlet', FileSpreadsheet],
    ],
  },
  {
    title: 'Alkalmazás',
    rows: [
      ['/szinkron', 'Szinkronizálás', 'Függő műveletek és ütközések', RefreshCw],
      ['/tagok', 'Tagok', 'Meghívás és szerepkörök', Users],
      ['/beallitasok', 'Beállítások', 'Megjelenés, 3D minőség, frissítés', Cog],
      ['/diagnosztika', 'Diagnosztika', 'Kapcsolat, tárhely, adatellenőrzés', Stethoscope],
      ['/sugo', 'Súgó', 'Kereshető útmutató', CircleHelp],
    ],
  },
] as const;
export function MorePage() {
  const navigate = useNavigate();
  return (
    <Page title="Továbbiak">
      {GROUPS.map((g) => (
        <Card key={g.title} className="p-2">
          <h2 className="px-3 pt-2 text-sm font-semibold text-muted">{g.title}</h2>
          {g.rows.map(([to, title, sub, I]) => (
            <Row
              key={to}
              icon={<I className="size-6 text-accent-ink" aria-hidden />}
              title={title}
              sub={sub}
              onClick={() => navigate(to)}
            />
          ))}
        </Card>
      ))}
    </Page>
  );
}
