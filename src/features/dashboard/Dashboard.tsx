import { ObligationSummary } from '../obligations/ObligationSummary';
import { PlanningSummary } from '../planning/PlanningSummary';
import { ArrowDownLeft, ArrowUpRight, Wallet, Landmark, Plus, Sprout } from 'lucide-react';
import type { State } from '../../domain/models';
import { balance, dashboard } from '../../domain/ledger';
import { money, sum } from '../../domain/money';
import { cardSummary } from '../../domain/cards';
import { UpcomingCards } from '../cards/UpcomingCards';
import { Empty, Notice } from '../../shared/ui';
import { MovementRows } from '../transactions/Movements';

export function Dashboard({
  state,
  month,
  addAccount,
  register,
}: {
  state: State;
  month: string;
  addAccount: () => void;
  register: () => void;
}) {
  const totals = dashboard(state, month);
  const accounts = state.accounts.filter((a) => a.type === 'asset' && !a.archived);
  const recent = [...state.journals]
    .sort(
      (a, b) =>
        b.effectiveDate.localeCompare(a.effectiveDate) || b.createdAt.localeCompare(a.createdAt),
    )
    .slice(0, 5);
  return (
    <>
      {!!state.profile.initialization?.unresolved.length && (
        <Notice warning>
          Inicialización incompleta: {state.profile.initialization.unresolved.length} registros con
          importe desconocido, excluidos de los totales. Revisa Configuración.
        </Notice>
      )}
      {totals.partial && (
        <Notice warning>
          <strong>Tu panorama está incompleto.</strong>{' '}
          {accounts.length
            ? 'Confirma los saldos pendientes para completar tus totales.'
            : 'Agrega tu primera cuenta para empezar. Los importes aún no representan tu patrimonio.'}
        </Notice>
      )}
      {totals.mixedDates && (
        <Notice warning>
          Las cuentas tienen distintas fechas de inicio. Los totales históricos pueden ser
          parciales.
        </Notice>
      )}
      <div className="overview-grid">
        <section className="wealth-card">
          <div className="eyebrow">
            TU PANORAMA ACTUAL <span>{totals.partial ? 'PARCIAL' : 'CONFIRMADO'}</span>
          </div>
          <p>Patrimonio neto</p>
          <h2>
            {state.accounts.some((a) => ['asset', 'liability'].includes(a.type) && a.confirmed)
              ? money(totals.netWorth)
              : 'Por confirmar'}
            <small>MXN</small>
          </h2>
          <div className="wealth-bottom">
            <span>
              <span className="live-dot" />
              Guardado en este dispositivo
            </span>
            <Sprout size={33} strokeWidth={1.3} />
          </div>
        </section>
        <div className="metric-stack">
          <section className="metric">
            <div className="tile">
              <Wallet size={21} />
            </div>
            <div>
              <p>Activos confirmados</p>
              <h3>
                {state.accounts.some((a) => ['asset', 'liability'].includes(a.type) && a.confirmed)
                  ? money(totals.assets)
                  : 'Por confirmar'}
              </h3>
              <small>
                Incluye cuentas por cobrar y saldo a favor en tarjetas · líquido{' '}
                {money(totals.liquid)}
              </small>
            </div>
          </section>
          <section className="metric">
            <div className="tile neutral">
              <Landmark size={21} />
            </div>
            <div>
              <p>Deuda registrada</p>
              <h3>
                {state.accounts.some((a) => a.type === 'liability')
                  ? money(sum([totals.debt, totals.payables]))
                  : 'Sin configurar'}
              </h3>
              <small>Incluye tarjetas bloqueadas, canceladas y archivadas</small>
            </div>
          </section>
        </div>
      </div>
      {state.cards.length > 0 && (
        <div className="cards-section">
          <UpcomingCards state={state} />
          <div className="notice card-footnote">
            MSI futuros conocidos:{' '}
            {money(sum(state.cards.map((c) => cardSummary(state, c).future ?? 0)))}
            {state.cards.some((c) => cardSummary(state, c).future === undefined)
              ? ' · total parcial'
              : ''}
            .{' '}
            {state.cards
              .map((c) => {
                const m = cardSummary(state, c);
                return `${m.account.name}: utilización ${m.utilization === undefined ? 'sin verificar' : `${m.utilization}%`}`;
              })
              .join(' · ')}
          </div>
        </div>
      )}
      <ObligationSummary state={state} />
      <PlanningSummary state={state} month={month} />
      <div className="section-heading">
        <div>
          <h2>Este mes, en perspectiva</h2>
          <p>Lo que has registrado en {month}.</p>
        </div>
        <a href="#/analisis" className="text-button">
          Ver resumen
        </a>
      </div>
      <div className="month-grid">
        <section className="mini-metric">
          <span className="round-icon green">
            <ArrowDownLeft size={21} />
          </span>
          <div>
            <p>Ingresos</p>
            <h3>{money(totals.income)}</h3>
          </div>
        </section>
        <section className="mini-metric">
          <span className="round-icon coral">
            <ArrowUpRight size={21} />
          </span>
          <div>
            <p>Gastos asignados</p>
            <h3>{money(totals.expenses)}</h3>
          </div>
        </section>
        <section className="mini-metric">
          <span className="round-icon neutral">
            <Wallet size={21} />
          </span>
          <div>
            <p>Flujo neto externo</p>
            <h3>{money(totals.cashFlow)}</h3>
          </div>
        </section>
      </div>
      <div className="dashboard-bottom">
        <section className="panel">
          <div className="section-heading">
            <h2>Últimos movimientos</h2>
            <a href="#/movimientos" className="text-button">
              Ver todos
            </a>
          </div>
          {recent.length ? (
            <MovementRows state={state} journals={recent} />
          ) : (
            <Empty
              title="Cada movimiento cuenta"
              action={
                <button className="button secondary" onClick={register}>
                  <Plus size={18} />
                  Registrar movimiento
                </button>
              }
            >
              Tus ingresos, gastos y transferencias aparecerán aquí.
            </Empty>
          )}
        </section>
        <section className="panel">
          <div className="section-heading">
            <h2>Mis cuentas</h2>
            <a href="#/cuentas" className="text-button">
              Administrar
            </a>
          </div>
          {accounts.length ? (
            <div className="account-summary">
              {accounts.slice(0, 4).map((a) => (
                <a href={`#/cuentas?account=${a.id}`} key={a.id}>
                  <span className="tile">
                    <Wallet size={18} />
                  </span>
                  <span>
                    <strong>{a.name}</strong>
                    <small>{a.institution || 'Cuenta personal'}</small>
                  </span>
                  <b>{a.confirmed ? money(balance(state, a.id)) : 'Pendiente'}</b>
                </a>
              ))}
            </div>
          ) : (
            <Empty
              title="Tu punto de partida"
              action={
                <button className="button secondary" onClick={addAccount}>
                  Agregar cuenta
                </button>
              }
            >
              Registra el saldo que tienes hoy.
            </Empty>
          )}
          <div className="local-note">
            <ShieldLeaf />
            <p>
              Un hábito a la vez.
              <br />
              <span>Unos segundos hoy, más claridad mañana.</span>
            </p>
          </div>
        </section>
      </div>
    </>
  );
}
function ShieldLeaf() {
  return <Sprout size={30} strokeWidth={1.5} />;
}
