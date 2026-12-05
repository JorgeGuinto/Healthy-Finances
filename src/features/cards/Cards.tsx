import { useEffect, useState } from 'react';
import { CreditCard, Plus } from 'lucide-react';
import type { Card, InstallmentPlan, State, Statement } from '../../domain/models';
import type { FinanceService } from '../../application/services';
import { cardSummary, currentStatements, statementRemaining } from '../../domain/cards';
import { money, sum } from '../../domain/money';
import { displayDate } from '../../domain/dates';
import { ActionForm, Empty, Modal, Notice } from '../../shared/ui';
import {
  CardForm,
  PaymentForm,
  StatementForm,
  OpeningDetailsForm,
  ReportForm,
  ReconcileCardForm,
  statuses,
} from './CardForms';
import { PlanForm, ScheduleForm, CreditForm, ChargeForm, AllocationForm } from './PlanForms';
import { useInputs } from './fields';
import { MovementRows } from '../transactions/Movements';
import { categoryName } from '../transactions/MovementForm';

import { UpcomingCards } from './UpcomingCards';

type Dialog = {
  kind:
    | 'create'
    | 'edit'
    | 'opening'
    | 'openingDetails'
    | 'payment'
    | 'statement'
    | 'report'
    | 'reconcile'
    | 'msi'
    | 'existing'
    | 'schedule'
    | 'credit'
    | 'charge'
    | 'allocate'
    | 'bill';
  statement?: Statement;
  plan?: InstallmentPlan;
  installmentId?: string;
};
export function Cards({
  service,
  state,
  refresh,
}: {
  service: FinanceService;
  state: State;
  refresh: () => Promise<void>;
}) {
  const [selected, setSelected] = useState(
    new URLSearchParams(location.hash.split('?')[1]).get('card') ?? '',
  );
  const [dialog, setDialog] = useState<Dialog>();
  useEffect(() => {
    const navigate = () => {
      const id = new URLSearchParams(location.hash.split('?')[1]).get('card');
      if (id) setSelected(id);
    };
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);
  const [status, setStatus] = useState('');
  const card = state.cards.find((c) => c.id === selected);
  const summary = card ? cardSummary(state, card) : undefined;
  async function done() {
    await refresh();
    setDialog(undefined);
    setStatus('Guardado correctamente.');
  }
  const action = (kind: Dialog['kind'], label: string) => (
    <button className="button secondary" onClick={() => setDialog({ kind })}>
      {label}
    </button>
  );
  return (
    <>
      <div className="section-heading">
        <div className="card-page-links">
          <a className="text-button" href="#/cuentas">
            Cuentas de efectivo y ahorro
          </a>
          {card && (
            <button className="text-button" onClick={() => setSelected('')}>
              Todas las tarjetas
            </button>
          )}
        </div>
        <button className="button primary" onClick={() => setDialog({ kind: 'create' })}>
          <Plus size={18} />
          Agregar tarjeta
        </button>
      </div>
      {status && (
        <p role="status" className="notice">
          {status}
        </p>
      )}
      {!card && (
        <>
          {state.cards.length ? (
            <div className="account-grid">
              {state.cards.map((c) => {
                const m = cardSummary(state, c);
                return (
                  <button
                    key={c.id}
                    className="panel credit-card-tile"
                    style={{ borderTopColor: c.color }}
                    onClick={() => setSelected(c.id)}
                  >
                    <span className="section-heading">
                      <span className="tile">
                        <CreditCard />
                      </span>
                      <span className="badge">{statuses.find((x) => x.id === c.status)?.name}</span>
                    </span>
                    <span className="muted">{m.account.institution}</span>
                    <h2>
                      {m.account.name}
                      {c.last4 && ` · ${c.last4}`}
                    </h2>
                    <span className="account-balance">
                      {m.account.confirmed ? money(m.debt) : 'Deuda por confirmar'}
                    </span>
                    <span className="muted">Deuda total confirmada</span>
                    <dl className="flow-totals">
                      <dt>Disponible calculado</dt>
                      <dd>{m.available === undefined ? 'Sin verificar' : money(m.available)}</dd>
                      <dt>Próximo pago del último estado</dt>
                      <dd>{m.remaining === undefined ? 'Sin verificar' : money(m.remaining)}</dd>
                    </dl>
                    {m.discrepancy !== undefined && m.discrepancy !== 0 && (
                      <span className="error">
                        Disponible reportado diferente: {money(m.discrepancy)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <section className="panel">
              <Empty
                title="Tus tarjetas, con claridad"
                action={
                  <button className="button primary" onClick={() => setDialog({ kind: 'create' })}>
                    Agregar mi primera tarjeta
                  </button>
                }
              >
                Registra la deuda actual y separa estados, pagos y MSI. No se solicitan números
                completos ni credenciales bancarias.
              </Empty>
            </section>
          )}
          <div className="cards-section">
            <UpcomingCards state={state} />
          </div>
        </>
      )}
      {card && summary && (
        <>
          <section className="panel card-detail" style={{ borderTopColor: card.color }}>
            <div className="section-heading">
              <div>
                <p className="eyebrow">
                  {summary.account.institution} · {statuses.find((x) => x.id === card.status)?.name}
                </p>
                <h2>
                  {summary.account.name}
                  {card.last4 && ` · ${card.last4}`}
                </h2>
                <p className="muted">
                  Corte habitual: {card.closingDay ?? 'sin definir'} · pago habitual:{' '}
                  {card.dueDay ?? 'sin definir'}. Las fechas reales de cada estado tienen prioridad.
                </p>
              </div>
              {action('edit', 'Configurar tarjeta')}
            </div>
            {!summary.account.confirmed && (
              <Notice warning>
                Saldo inicial pendiente. {action('opening', 'Confirmar apertura')}
              </Notice>
            )}
            <div className="card-metrics">
              {[
                ['Límite de crédito', card.limitCents],
                ['Deuda total confirmada', summary.account.confirmed ? summary.debt : undefined],
                ['Saldo a tu favor', summary.account.confirmed ? summary.credit : undefined],
                ['Disponible calculado', summary.available],
                ['Disponible reportado por el banco', card.reportedAvailableCents],
                ['Autorizaciones pendientes (sin asiento)', card.pendingAuthorizationsCents],
                ['Saldo histórico del último estado', summary.statement?.balanceCents],
                ['Pago original para no generar intereses', summary.statement?.requiredCents],
                [
                  'Pagos/créditos asignados a ese estado',
                  summary.statement ? summary.allocated : undefined,
                ],
                ['Pago restante de ese estado', summary.remaining],
                ['Resto sin facturar (estimación)', summary.unbilledEstimate],
                ['MSI futuros no facturados', summary.future],
              ].map(([label, value]) => (
                <div key={String(label)}>
                  <span>{label}</span>
                  <strong>{value === undefined ? 'Sin verificar' : money(value as number)}</strong>
                </div>
              ))}
            </div>
            <p className="muted card-footnote">
              Utilización:{' '}
              {summary.utilization === undefined ? 'sin verificar' : `${summary.utilization}%`} ·
              Última conciliación:{' '}
              {summary.lastReconciliation
                ? displayDate(summary.lastReconciliation.asOfDate)
                : 'sin conciliar'}{' '}
              · Reporte bancario: {card.reportedAt ? displayDate(card.reportedAt) : 'sin fecha'}.
            </p>
            {summary.discrepancy !== undefined && summary.discrepancy !== 0 && (
              <Notice warning>
                Diferencia entre disponible reportado y calculado: {money(summary.discrepancy)}.
                Revisa fechas, autorizaciones, cargos y el banco. Esta diferencia no modifica la
                deuda.
              </Notice>
            )}
            <p className="muted small">
              El resto sin facturar es una estimación por diferencia: deuda menos saldo facturado
              pendiente y MSI futuros. Si faltan datos, se muestra sin verificar. El crédito
              disponible calculado incluye saldos a favor y no descuenta autorizaciones pendientes.
            </p>
            {card.aliases.length > 0 && (
              <p>Alias de esta misma cuenta: {card.aliases.join(', ')}.</p>
            )}
            <div className="card-actions">
              {action('payment', 'Registrar pago')}
              {action('statement', 'Registrar estado')}
              {card.status === 'active' && action('msi', 'Compra a MSI')}
              {action('existing', 'MSI existente')}
              {action('credit', 'Devolución / recompensa')}
              {action('charge', 'Interés / comisión / impuesto')}
              {action('reconcile', 'Conciliar deuda')}
              {action('report', 'Datos reportados')}
              {summary.account.confirmed && action('openingDetails', 'Completar desglose inicial')}
              {action('allocate', 'Asignar pago ya registrado')}
            </div>
          </section>
          <section className="panel cards-section">
            <h2>Pagos registrados</h2>
            {state.cardPayments.filter((p) => p.cardId === card.id).length === 0 ? (
              <p className="muted">Aún no hay pagos registrados.</p>
            ) : (
              state.cardPayments
                .filter((p) => p.cardId === card.id)
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((p) => (
                  <div key={p.id} className="payment-row">
                    <span>
                      <strong>{money(p.amountCents)}</strong> · {displayDate(p.date)}
                      <small>
                        {p.status === 'pending'
                          ? 'Pendiente: no afecta saldos'
                          : p.status === 'cancelled'
                            ? 'Cancelado'
                            : 'Confirmado'}{' '}
                        · {state.accounts.find((a) => a.id === p.sourceId)?.name}
                      </small>
                    </span>
                    {p.status === 'pending' && (
                      <div className="inline-actions">
                        <ActionForm
                          label="Confirmar pago"
                          onSubmit={async () => {
                            await service.cards.confirmPayment(p.id);
                            await refresh();
                          }}
                        >
                          <span className="sr-only">Confirmar {money(p.amountCents)}</span>
                        </ActionForm>
                        <ActionForm
                          label="Cancelar pendiente"
                          onSubmit={async () => {
                            await service.cards.cancelPayment(p.id);
                            await refresh();
                          }}
                        >
                          <span className="sr-only">Cancelar este pago pendiente</span>
                        </ActionForm>
                      </div>
                    )}
                  </div>
                ))
            )}
          </section>
          <section className="panel cards-section">
            <h2>Planes MSI y calendario</h2>
            {state.plans.filter((p) => p.cardId === card.id).length === 0 && (
              <p className="muted">
                Sin planes detallados. Un saldo futuro de apertura sin calendario permanece sin
                desglosar.
              </p>
            )}
            {state.plans
              .filter((p) => p.cardId === card.id)
              .map((p) => (
                <details key={p.id} className="plan-detail">
                  <summary>
                    {p.description || categoryName(state, p.categoryId)} · {money(p.originalCents)}{' '}
                    / {p.totalCount} cuotas{!p.purchaseJournalId ? ' · plan existente' : ''}
                  </summary>
                  <p className="muted">
                    Original: {p.originalDate}. Facturadas antes del registro: {p.billedBefore};
                    pagadas antes: {p.paidBefore ?? 'sin verificar'}. Pendiente en calendario:{' '}
                    {money(
                      sum(
                        state.installments
                          .filter((i) => i.planId === p.id)
                          .map((i) => i.amountCents),
                      ),
                    )}
                    .
                  </p>
                  <button
                    className="button secondary"
                    onClick={() => setDialog({ kind: 'schedule', plan: p })}
                  >
                    Corregir calendario / anticipar fechas
                  </button>
                  <div className="installment-list">
                    {state.installments
                      .filter((i) => i.planId === p.id)
                      .sort((a, b) => a.sequence - b.sequence)
                      .map((i) => (
                        <div key={i.id}>
                          <span>
                            <strong>
                              Cuota {i.sequence} · {money(i.amountCents)}
                            </strong>
                            <small>
                              {displayDate(i.dueDate)} · {i.billed ? 'Facturada' : 'Programada'} ·
                              pagado {money(i.paidCents)}
                            </small>
                          </span>
                          <div>
                            {!i.billed ? (
                              <button
                                className="button secondary"
                                onClick={() => setDialog({ kind: 'bill', installmentId: i.id })}
                              >
                                Confirmar facturación
                              </button>
                            ) : (
                              i.paidCents < i.amountCents && (
                                <button
                                  className="button secondary"
                                  onClick={() =>
                                    setDialog({ kind: 'allocate', installmentId: i.id })
                                  }
                                >
                                  Asignar pago
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      ))}
                  </div>
                </details>
              ))}
          </section>
          <section className="panel cards-section">
            <h2>Historial de estados de cuenta</h2>
            {state.statements.filter((st) => st.cardId === card.id).length === 0 && (
              <p className="muted">
                Sin estados. La deuda registrada no permite inferir el pago para no generar
                intereses.
              </p>
            )}
            {state.statements
              .filter((st) => st.cardId === card.id)
              .sort((a, b) => b.closingDate.localeCompare(a.closingDate) || b.version - a.version)
              .map((st) => {
                const active = currentStatements(state, card.id).some((x) => x.id === st.id);
                const remaining = statementRemaining(state, st);
                const regular = state.journals.filter(
                  (j) =>
                    j.kind === 'expense' &&
                    j.postingDate >= st.periodStart &&
                    j.postingDate <= st.closingDate &&
                    state.postings.some(
                      (p) => p.journalId === j.id && p.accountId === card.accountId,
                    ) &&
                    !state.plans.some((p) => p.purchaseJournalId === j.id),
                );
                return (
                  <details key={st.id}>
                    <summary>
                      Corte {st.closingDate} · versión {st.version} ·{' '}
                      {active ? 'vigente' : 'histórica sustituida'}
                    </summary>
                    <p>
                      Período {st.periodStart} – {st.closingDate}. Vence {st.dueDate}.
                    </p>
                    <dl className="flow-totals">
                      {[
                        ['Saldo histórico', st.balanceCents],
                        ['Pago original sin intereses', st.requiredCents],
                        ['Mínimo', st.minimumCents],
                        ['Pagos previos al seguimiento', st.settledBeforeTrackingCents],
                        ['Pago pendiente actual', active ? remaining : undefined],
                        ['Compras reportadas', st.regularCents],
                        ['MSI facturados reportados', st.billedInstallmentsCents],
                        ['MSI futuros reportados', st.futureCents],
                        ['Intereses reportados', st.interestCents],
                        ['Comisiones reportadas', st.feesCents],
                        ['Impuestos reportados', st.taxesCents],
                        ['Pagos reportados del período', st.paymentsCents],
                        ['Devoluciones reportadas', st.refundsCents],
                        ['Deuda total reportada', st.reportedDebtCents],
                        ['Disponible reportado al corte', st.reportedAvailableCents],
                      ].map(([name, value]) => (
                        <div className="definition-pair" key={String(name)}>
                          <dt>{name}</dt>
                          <dd>{value === undefined ? 'Sin verificar' : money(value as number)}</dd>
                        </div>
                      ))}
                    </dl>
                    {st.overrideReason && <p>Corrección bancaria: {st.overrideReason}.</p>}
                    <p className="muted">
                      Compras/cargos regulares en el ledger, por fecha de contabilización:{' '}
                      {regular.length}. Importe:{' '}
                      {money(
                        sum(
                          state.postings
                            .filter(
                              (p) =>
                                regular.some((j) => j.id === p.journalId) &&
                                p.accountId === card.accountId,
                            )
                            .map((p) => -p.signedCents),
                        ),
                      )}
                      . No se agrega deuda al registrar este estado.
                    </p>
                    {active && (
                      <button
                        className="button secondary"
                        onClick={() => setDialog({ kind: 'statement', statement: st })}
                      >
                        Corregir con nueva versión
                      </button>
                    )}
                  </details>
                );
              })}
          </section>
          <section className="panel cards-section">
            <h2>Movimientos de la tarjeta</h2>
            <MovementRows
              state={state}
              journals={state.journals
                .filter((j) =>
                  state.postings.some(
                    (p) => p.journalId === j.id && p.accountId === card.accountId,
                  ),
                )
                .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))}
            />
          </section>
        </>
      )}
      {dialog && (
        <Modal
          title={
            dialog.kind === 'create'
              ? 'Agregar tarjeta'
              : (
                  {
                    edit: 'Configurar tarjeta',
                    opening: 'Confirmar apertura',
                    openingDetails: 'Desglose de apertura',
                    payment: 'Registrar pago',
                    statement: 'Estado de cuenta',
                    report: 'Información del banco',
                    reconcile: 'Conciliar deuda',
                    msi: 'Compra a MSI',
                    existing: 'Plan MSI existente',
                    schedule: 'Corregir calendario',
                    credit: 'Devolución o recompensa',
                    charge: 'Cargo financiero',
                    allocate: 'Asignar pago confirmado',
                    bill: 'Confirmar cuota facturada',
                  } as const
                )[dialog.kind]
          }
          onClose={() => setDialog(undefined)}
        >
          {dialog.kind === 'create' ? (
            <CardForm service={service} state={state} done={done} />
          ) : (
            card && (
              <>
                {(dialog.kind === 'edit' || dialog.kind === 'opening') && (
                  <CardForm
                    service={service}
                    state={state}
                    card={card}
                    openingOnly={dialog.kind === 'opening'}
                    done={done}
                  />
                )}
                {dialog.kind === 'payment' && (
                  <PaymentForm service={service} state={state} card={card} done={done} />
                )}
                {dialog.kind === 'statement' && (
                  <StatementForm
                    service={service}
                    card={card}
                    statement={dialog.statement}
                    done={done}
                  />
                )}
                {dialog.kind === 'report' && (
                  <ReportForm service={service} card={card} done={done} />
                )}
                {dialog.kind === 'openingDetails' && (
                  <OpeningDetailsForm service={service} card={card} done={done} />
                )}
                {dialog.kind === 'reconcile' && (
                  <ReconcileCardForm service={service} state={state} card={card} done={done} />
                )}
                {(dialog.kind === 'msi' || dialog.kind === 'existing') && (
                  <PlanForm
                    service={service}
                    state={state}
                    card={card}
                    done={done}
                    existing={dialog.kind === 'existing'}
                  />
                )}
                {dialog.kind === 'schedule' && dialog.plan && (
                  <ScheduleForm service={service} state={state} plan={dialog.plan} done={done} />
                )}
                {dialog.kind === 'credit' && (
                  <CreditForm service={service} state={state} card={card} done={done} />
                )}
                {dialog.kind === 'charge' && (
                  <ChargeForm service={service} state={state} card={card} done={done} />
                )}
                {dialog.kind === 'allocate' && (
                  <AllocationForm
                    service={service}
                    state={state}
                    card={card}
                    done={done}
                    installmentId={dialog.installmentId}
                  />
                )}
                {dialog.kind === 'bill' && dialog.installmentId && (
                  <BillForm
                    service={service}
                    state={state}
                    card={card}
                    done={done}
                    installmentId={dialog.installmentId}
                  />
                )}
              </>
            )
          )}
        </Modal>
      )}
    </>
  );
}
function BillForm({
  service,
  state,
  card,
  done,
  installmentId,
}: {
  service: FinanceService;
  state: State;
  card: Card;
  done: () => Promise<void>;
  installmentId: string;
}) {
  const f = useInputs({ statement: '' });
  return (
    <ActionForm
      label="Confirmar facturación sin nueva deuda"
      onSubmit={async () => {
        await service.cards.bill(installmentId, f.v.statement || undefined);
        await done();
      }}
    >
      <Notice>
        Confirma únicamente si la cuota ya fue facturada. No se crea otro gasto, no aumenta la deuda
        y no se marca como pagada.
      </Notice>
      {f.select(
        'statement',
        'Estado de cuenta asociado (opcional)',
        currentStatements(state, card.id).map((st) => ({
          id: st.rootId,
          name: `Corte ${st.closingDate}`,
        })),
      )}
    </ActionForm>
  );
}
