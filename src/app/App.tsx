import { lazy, useEffect, type ComponentType } from 'react';
import { createBrowserRouter, Navigate, useNavigate, useParams, useRouteError } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { boot, rememberInvite, useSession } from '@/data/session';
import { useGarage } from '@/data/hooks';
import { AuthScreen } from '@/features/auth';
import { Button, Empty } from '@/ui/kit';
import { GarageProvider } from './provider';
import { ErrorBoundary, Page, Shell, Splash } from './shell';
import { recoverChunk } from './update';

const page = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) =>
  lazy(() => recoverChunk(load).then((m) => ({ default: m[name] })));
/** Minden lusta modul: offline előkészítéshez is ezt a listát használjuk. */
export const modules = {
  home: () => import('@/features/home'),
  search: () => import('@/features/search'),
  item: () => import('@/features/item'),
  location: () => import('@/features/location'),
  more: () => import('@/features/more'),
  classify: () => import('@/features/classify'),
  dashboard: () => import('@/features/dashboard'),
  stocktake: () => import('@/features/stocktake'),
  allocations: () => import('@/features/allocations'),
  scan: () => import('@/features/scan'),
  labels: () => import('@/features/labels'),
  transfer: () => import('@/features/transfer'),
  editor: () => import('@/features/editor'),
  settings: () => import('@/features/settings'),
  account: () => import('@/features/account'),
  sync: () => import('@/features/sync-center'),
  mode: () => import('@/features/garage-mode'),
  help: () => import('@/features/help'),
};
const P = {
  Home: page(modules.home, 'HomePage'),
  Search: page(modules.search, 'SearchPage'),
  Item: page(modules.item, 'ItemPage'),
  Location: page(modules.location, 'LocationPage'),
  Boxes: page(modules.location, 'BoxesPage'),
  More: page(modules.more, 'MorePage'),
  Classify: page(modules.classify, 'ClassifyPage'),
  Dashboard: page(modules.dashboard, 'DashboardPage'),
  Takes: page(modules.stocktake, 'StocktakesPage'),
  Take: page(modules.stocktake, 'StocktakePage'),
  Allocations: page(modules.allocations, 'AllocationsPage'),
  Scan: page(modules.scan, 'ScanPage'),
  Labels: page(modules.labels, 'LabelsPage'),
  Transfer: page(modules.transfer, 'TransferPage'),
  Editor: page(modules.editor, 'EditorPage'),
  Settings: page(modules.settings, 'SettingsPage'),
  Diagnostics: page(modules.settings, 'DiagnosticsPage'),
  Profile: page(modules.account, 'ProfilePage'),
  Members: page(modules.account, 'MembersPage'),
  Sync: page(modules.sync, 'SyncPage'),
  Mode: page(modules.mode, 'GarageModePage'),
  Help: page(modules.help, 'HelpPage'),
  Privacy: page(modules.help, 'PrivacyPage'),
};

/** Állandó QR-hivatkozás: a kód csak azonosító, a jogosultságot a letöltött adatok és a szerver adják. */
function QrLink() {
  const { id = '' } = useParams();
  const { inv } = useGarage();
  if (inv.location.has(id)) return <Navigate replace to={`/hely/${id}`} />;
  return (
    <NotFound
      title="Ez a hely nem található"
      text="Lehet, hogy törölték, más garázshoz tartozik, vagy ez az eszköz még nem szinkronizált."
    />
  );
}
export function NotFound({ title = 'Az oldal nem található', text }: { title?: string; text?: string }) {
  const navigate = useNavigate();
  return (
    <Page title={title}>
      <Empty title={title}>
        <p>{text}</p>
        <Button variant="primary" onClick={() => navigate('/')}>
          Vissza a garázshoz
        </Button>
      </Empty>
    </Page>
  );
}
function RouteError() {
  const e = useRouteError();
  return (
    <ErrorBoundary>
      <Throw error={e instanceof Error ? e : new Error(String(e))} />
    </ErrorBoundary>
  );
}
function Throw({ error }: { error: Error }): never {
  throw error;
}
const router = createBrowserRouter([
  {
    element: <Shell />,
    errorElement: <RouteError />,
    children: [
      { path: '/', element: <P.Home /> },
      { path: '/kereses', element: <P.Search /> },
      { path: '/targy/:id', element: <P.Item /> },
      { path: '/hely/:id', element: <P.Location /> },
      { path: '/q/:id', element: <QrLink /> },
      { path: '/dobozok', element: <P.Boxes /> },
      { path: '/tovabbi', element: <P.More /> },
      { path: '/besorolas', element: <P.Classify /> },
      { path: '/attekintes', element: <P.Dashboard /> },
      { path: '/leltar', element: <P.Takes /> },
      { path: '/leltar/:id', element: <P.Take /> },
      { path: '/kiadott', element: <P.Allocations /> },
      { path: '/qr', element: <P.Scan /> },
      { path: '/cimkek', element: <P.Labels /> },
      { path: '/adatok', element: <P.Transfer /> },
      { path: '/szerkeszto', element: <P.Editor /> },
      { path: '/beallitasok', element: <P.Settings /> },
      { path: '/diagnosztika', element: <P.Diagnostics /> },
      { path: '/profil', element: <P.Profile /> },
      { path: '/tagok', element: <P.Members /> },
      { path: '/szinkron', element: <P.Sync /> },
      { path: '/garazs-mod', element: <P.Mode /> },
      { path: '/sugo', element: <P.Help /> },
      { path: '/adatvedelem', element: <P.Privacy /> },
      { path: '/meghivo', element: <Navigate replace to="/" /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

export function App() {
  const { stage, db, repo } = useSession();
  useEffect(() => {
    if (location.pathname === '/meghivo' && location.hash.length > 20) {
      rememberInvite(location.hash.slice(1));
      history.replaceState(null, '', '/');
    }
    void boot();
  }, []);
  if (stage === 'boot') return <Splash label="Indítás" />;
  if (stage === 'ready' && db && repo)
    return (
      <GarageProvider db={db} repo={repo}>
        <RouterProvider router={router} />
      </GarageProvider>
    );
  return <AuthScreen />;
}
