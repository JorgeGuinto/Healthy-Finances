import { lazy, Suspense, useEffect, useState } from 'react';
import {
  House,
  ArrowLeftRight,
  Plus,
  ChartNoAxesCombined,
  Ellipsis,
  Wallet,
  Settings2,
  Leaf,
  CircleHelp,
  CreditCard,
} from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import type { Account, State } from './domain/models';
import { today } from './domain/dates';
import type { FinanceService } from './application/services';
import { Dashboard } from './features/dashboard/Dashboard';
import { Accounts } from './features/accounts/Accounts';
import { AccountForm, EditAccountForm, ReconcileForm } from './features/accounts/AccountForms';
import { MovementForm } from './features/transactions/MovementForm';
import { Movements } from './features/transactions/Movements';
import { Settings } from './features/settings/Settings';
import { Modal } from './shared/ui';
const Planning = lazy(() =>
  import('./features/planning/Planning').then((m) => ({ default: m.Planning })),
);
const Obligations = lazy(() =>
  import('./features/obligations/Obligations').then((m) => ({ default: m.Obligations })),
);
const Cards = lazy(() =>
  import('./features/cards/Cards').then((module) => ({ default: module.Cards })),
);

const Analysis = lazy(() =>
  import('./features/analysis/Analysis').then((module) => ({ default: module.Analysis })),
);

type Dialog = {
  type: 'account' | 'movement' | 'reconcile' | 'edit' | 'opening';
  account?: Account;
};
const routes = {
  presupuestos: ['Presupuestos', 'Límites mensuales y consumo personal asignado.'],
  objetivos: ['Objetivos de ahorro', 'Aportaciones y reservas respaldadas por tu dinero.'],
  plan: ['Plan mensual', 'Lo esperado, comprometido y real, por separado.'],
  patrimonio: ['Patrimonio', 'Posición confirmada y cobertura histórica.'],
  inicio: ['Tu dinero, en orden', 'Un vistazo claro a tus finanzas.'],
  movimientos: ['Tus movimientos', 'Cada registro, parte de tu historia.'],
  cuentas: ['Tus cuentas', 'Todo tu dinero, con un punto de partida claro.'],
  recurrentes: ['Gastos recurrentes', 'Calendario previsto, pagos confirmados por ti.'],
  proximos: ['Próximos pagos', 'Distingue obligaciones, cargos a tarjeta y pagos de estados.'],
  recuperar: ['Dinero por recuperar', 'Lo confirmado separado de lo potencial.'],
  'me-deben': ['Personas que me deben', 'Préstamos y compras por cuenta de otras personas.'],
  debo: ['Personas a las que debo', 'Principal y abonos sin confundirlos con gastos.'],
  devoluciones: ['Devoluciones pendientes', 'Solicitudes sin anticipar dinero disponible.'],
  tarjetas: ['Tus tarjetas', 'Deuda, estados y pagos, sin contar dos veces.'],
  analisis: ['Entiende tu mes', 'Más contexto para tus decisiones.'],
  mas: ['Tu espacio', 'Preferencias, categorías y respaldo de datos.'],
} as const;
type Route = keyof typeof routes;
function currentRoute(): Route {
  const value = location.hash.replace('#/', '').split('?')[0] || 'inicio';
  return value in routes ? (value as Route) : 'inicio';
}

export function App({
  service,
  initial,
  switchMode,
}: {
  service: FinanceService;
  initial: State;
  switchMode: () => void;
}) {
  const [state, setState] = useState(initial);
  const [route, setRoute] = useState<Route>(currentRoute);
  const [month, setMonth] = useState(today().slice(0, 7));
  const [dialog, setDialog] = useState<Dialog>();
  const [toast, setToast] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady],
    updateServiceWorker,
  } = useRegisterSW();
  async function refresh() {
    setState(await service.read());
  }
  async function done() {
    await refresh();
    setDialog(undefined);
    setToast('Guardado correctamente en este dispositivo.');
  }
  useEffect(() => {
    const hash = () => {
      setRoute(currentRoute());
      document.getElementById('main')?.focus();
    };
    const network = () => setOnline(navigator.onLine);
    const reload = () => {
      void service
        .read()
        .then(setState)
        .catch(() => setToast('No se pudieron actualizar los datos locales. Recarga la página.'));
    };
    window.addEventListener('hashchange', hash);
    window.addEventListener('online', network);
    window.addEventListener('offline', network);
    window.addEventListener('focus', reload);
    return () => {
      window.removeEventListener('hashchange', hash);
      window.removeEventListener('online', network);
      window.removeEventListener('offline', network);
      window.removeEventListener('focus', reload);
    };
  }, [service]);
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(''), 6000);
      return () => clearTimeout(timer);
    }
  }, [toast]);
  const register = () => setDialog({ type: 'movement' });
  const addAccount = () => setDialog({ type: 'account' });
  const navigation = [
    { route: 'inicio', text: 'Inicio', icon: House },
    { route: 'movimientos', text: 'Movimientos', icon: ArrowLeftRight },
    { route: 'cuentas', text: 'Cuentas', icon: Wallet },
    { route: 'tarjetas', text: 'Tarjetas', icon: CreditCard },
    { route: 'recurrentes', text: 'Obligaciones', icon: Wallet },
    { route: 'recuperar', text: 'Recuperaciones', icon: ArrowLeftRight },
    { route: 'analisis', text: 'Análisis', icon: ChartNoAxesCombined },
    { route: 'presupuestos', text: 'Presupuestos', icon: Wallet },
    { route: 'objetivos', text: 'Objetivos', icon: Leaf },
    { route: 'mas', text: 'Configuración', icon: Settings2 },
  ] as const;
  return (
    <div className="app">
      <a className="skip-link" href="#main">
        Saltar al contenido
      </a>
      <aside className="sidebar">
        <a className="brand" href="#/inicio">
          <span className="brand-mark">
            F<span>·</span>
          </span>
          finanzas<span className="brand-dot">.</span>
        </a>
        <p className="sidebar-label">MI ESPACIO PERSONAL</p>
        <nav aria-label="Navegación principal">
          {navigation.map((item) => (
            <a
              key={item.route}
              href={`#/${item.route}`}
              className={route === item.route ? 'active' : ''}
              aria-current={route === item.route ? 'page' : undefined}
            >
              <item.icon size={21} />
              {item.text}
            </a>
          ))}
        </nav>
        <button className="button primary sidebar-register" onClick={register}>
          <Plus size={20} />
          Registrar movimiento
        </button>
        <div className="sidebar-foot">
          <Leaf size={23} />
          <strong>Claridad para tu día a día.</strong>
          <p>Tu información se queda contigo.</p>
          <span className="version">PROTOTIPO LOCAL · M4</span>
        </div>
      </aside>
      <div className="main-wrap">
        <header className="topbar">
          <a className="mobile-brand" href="#/inicio">
            <span className="brand-mark">
              F<span>·</span>
            </span>
            finanzas.
          </a>
          <div className="breadcrumb">
            Mi espacio <span>/</span>{' '}
            {navigation.find((n) => n.route === route)?.text ?? routes[route][0]}
          </div>
          <span className="connection">
            <span className="live-dot" />
            {!online
              ? 'Sin conexión'
              : offlineReady
                ? 'Disponible sin conexión'
                : 'Almacenamiento local'}
          </span>
          <span className="profile-avatar" aria-label="Perfil local">
            F
          </span>
        </header>
        {state.profile.mode === 'demo' && (
          <div className="demo-banner">
            <span>DEMOSTRACIÓN · Todos los datos son sintéticos.</span>
            <button onClick={switchMode}>Volver a mis datos</button>
          </div>
        )}
        <main id="main" tabIndex={-1}>
          <div className="page-heading">
            <div>
              <p className="eyebrow">FINANZAS PERSONALES</p>
              <h1>{routes[route][0]}</h1>
              <p>{routes[route][1]}</p>
            </div>
            <div className="heading-actions">
              {['inicio', 'analisis', 'presupuestos', 'objetivos', 'plan'].includes(route) && (
                <label className="month-picker">
                  <span className="sr-only">Mes del resumen</span>
                  <input
                    type="month"
                    required
                    value={month}
                    onChange={(e) => {
                      if (e.target.value) setMonth(e.target.value);
                    }}
                  />
                </label>
              )}
              <button className="button primary desktop-register" onClick={register}>
                <Plus size={18} />
                Registrar
              </button>
            </div>
          </div>
          {route === 'inicio' && (
            <Dashboard state={state} month={month} addAccount={addAccount} register={register} />
          )}
          {route === 'cuentas' && (
            <Accounts
              state={state}
              add={addAccount}
              edit={(account) => setDialog({ type: 'edit', account })}
              confirm={(account) => setDialog({ type: 'opening', account })}
              reconcile={(account) => setDialog({ type: 'reconcile', account })}
            />
          )}
          {route === 'movimientos' && (
            <Movements state={state} service={service} refresh={refresh} />
          )}
          {route === 'tarjetas' && (
            <Suspense fallback={<p role="status">Abriendo tarjetas…</p>}>
              <Cards service={service} state={state} refresh={refresh} />
            </Suspense>
          )}
          {['recurrentes', 'proximos', 'recuperar', 'me-deben', 'debo', 'devoluciones'].includes(
            route,
          ) && (
            <Suspense fallback={<p role="status">Abriendo obligaciones…</p>}>
              <Obligations
                key={route}
                route={route}
                service={service}
                state={state}
                refresh={refresh}
              />
            </Suspense>
          )}
          {route === 'analisis' && (
            <Suspense fallback={<p role="status">Abriendo resumen…</p>}>
              <Analysis key={month} state={state} month={month} />
            </Suspense>
          )}
          {route === 'mas' && (
            <Settings service={service} state={state} refresh={refresh} switchMode={switchMode} />
          )}
          {['presupuestos', 'objetivos', 'plan', 'patrimonio'].includes(route) && (
            <Suspense fallback={<p role="status">Abriendo planeación…</p>}>
              <Planning
                key={`${route}-${month}`}
                route={route}
                month={month}
                state={state}
                service={service}
                refresh={refresh}
              />
            </Suspense>
          )}
          <footer>
            <span>Finanzas · MXN · Hora de Ciudad de México</span>
            <span>
              <CircleHelp size={15} />
              Recuerda respaldar tus datos
            </span>
          </footer>
        </main>
      </div>
      <nav className="bottom-nav" aria-label="Navegación móvil">
        <a href="#/inicio" aria-current={route === 'inicio' ? 'page' : undefined}>
          <House size={21} />
          Inicio
        </a>
        <a href="#/movimientos" aria-current={route === 'movimientos' ? 'page' : undefined}>
          <ArrowLeftRight size={21} />
          Movimientos
        </a>
        <button className="mobile-add" onClick={register}>
          <span>
            <Plus size={23} />
          </span>
          Registrar
        </button>
        <a href="#/analisis" aria-current={route === 'analisis' ? 'page' : undefined}>
          <ChartNoAxesCombined size={21} />
          Análisis
        </a>
        <a href="#/mas" aria-current={route === 'mas' ? 'page' : undefined}>
          <Ellipsis size={22} />
          Más
        </a>
      </nav>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {needRefresh && (
        <div className="update-prompt" role="status">
          <strong>Hay una nueva versión</strong>
          <p>Guarda o cierra tus formularios antes de actualizar.</p>
          <button className="button primary" onClick={() => void updateServiceWorker(true)}>
            Actualizar ahora
          </button>
          <button className="text-button" onClick={() => setNeedRefresh(false)}>
            Más tarde
          </button>
        </div>
      )}
      {dialog && (
        <Modal
          title={
            {
              account: 'Agregar cuenta',
              movement: 'Registrar movimiento',
              reconcile: 'Conciliar saldo',
              edit: 'Editar cuenta',
              opening: 'Confirmar saldo inicial',
            }[dialog.type]
          }
          onClose={() => setDialog(undefined)}
        >
          {(dialog.type === 'account' || dialog.type === 'opening') && (
            <AccountForm service={service} done={done} existing={dialog.account} />
          )}
          {dialog.type === 'edit' && dialog.account && (
            <EditAccountForm service={service} done={done} account={dialog.account} />
          )}
          {dialog.type === 'movement' && (
            <MovementForm service={service} state={state} done={done} />
          )}
          {dialog.type === 'reconcile' && (
            <ReconcileForm
              service={service}
              state={state}
              done={done}
              selected={dialog.account?.id}
            />
          )}
        </Modal>
      )}
    </div>
  );
}
