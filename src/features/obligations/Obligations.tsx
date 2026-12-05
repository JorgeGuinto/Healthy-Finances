import { useState, type ReactNode } from 'react';
import type {
  State,
  Recurring,
  Occurrence,
  PersonalDebt,
  RefundRequest,
} from '../../domain/models';
import type { FinanceService } from '../../application/services';
import { money, sum } from '../../domain/money';
import { today } from '../../domain/dates';
import { ObligationLinks, ObligationSummary } from './ObligationSummary';
import { monthDate } from '../../domain/cards';
import {
  debtRemaining,
  debtStatus,
  occurrenceStatus,
  monthlyEquivalent,
} from '../../domain/obligations';
import { ActionForm, Empty, Field, Modal, Notice } from '../../shared/ui';
import { MovementRows } from '../transactions/Movements';
import { UpcomingCards } from '../cards/UpcomingCards';
import {
  RecurringForm,
  OccurrenceForm,
  DebtForm,
  SettlementForm,
  ConvertForm,
  RefundForm,
  RefundActionForm,
  frequencyNames,
  refundNames,
} from './ObligationForms';

const statusNames: Record<string, string> = {
  open: 'Abierta',
  partial: 'Parcialmente saldada',
  settled: 'Saldada',
  cancelled: 'Cancelada',
  upcoming: 'Próxima',
  due: 'Vence hoy',
  overdue: 'Vencida',
  paid: 'Pagada',
  skipped: 'Omitida',
  active: 'Activa',
  paused: 'Pausada',
  archived: 'Archivada',
};
type Dialog =
  | { type: 'recurring'; item?: Recurring }
  | { type: 'occurrence'; item: Occurrence }
  | { type: 'debt'; item?: PersonalDebt }
  | { type: 'settle'; item: PersonalDebt }
  | { type: 'convert' }
  | { type: 'refund'; item?: RefundRequest }
  | { type: 'refundAction'; item: RefundRequest };
export function Obligations({
  state,
  service,
  refresh,
  route,
}: {
  state: State;
  service: FinanceService;
  refresh: () => Promise<void>;
  route: string;
}) {
  const [dialog, setDialog] = useState<Dialog>();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [through, setThrough] = useState(monthDate(today(), 3));
  const [message, setMessage] = useState('');
  const done = async () => {
    await refresh();
    setDialog(undefined);
    setMessage('Guardado correctamente en este dispositivo.');
  };
  const match = (text: string) =>
    text.toLocaleLowerCase('es-MX').includes(query.toLocaleLowerCase('es-MX'));
  const debtRows = state.debts.filter(
    (d) =>
      (route === 'debo' ? d.direction === 'payable' : d.direction === 'receivable') &&
      match(`${d.person ?? 'Sin identificar'} ${d.description ?? ''}`) &&
      (filter === 'all' || debtStatus(state, d) === filter),
  );
  const recurring = state.recurring.filter(
    (t) => match(t.name) && (filter === 'all' || t.status === filter),
  );
  const occurrences = state.occurrences
    .filter((o) => match(o.name) && (filter === 'all' || occurrenceStatus(o) === filter))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const requests = state.refundRequests.filter(
    (r) => match(`${r.merchant} ${r.notes ?? ''}`) && (filter === 'all' || r.status === filter),
  );
  const options =
    route === 'recurrentes'
      ? ['active', 'paused', 'archived']
      : route === 'proximos'
        ? ['upcoming', 'due', 'overdue', 'paid', 'skipped']
        : route === 'devoluciones'
          ? Object.keys(refundNames)
          : ['open', 'partial', 'settled', 'cancelled'];
  let form: ReactNode;
  const props = { state, service, done };
  if (dialog?.type === 'recurring') form = <RecurringForm {...props} existing={dialog.item} />;
  if (dialog?.type === 'occurrence') form = <OccurrenceForm {...props} o={dialog.item} />;
  if (dialog?.type === 'debt') form = <DebtForm {...props} existing={dialog.item} />;
  if (dialog?.type === 'settle') form = <SettlementForm {...props} debt={dialog.item} />;
  if (dialog?.type === 'convert') form = <ConvertForm {...props} />;
  if (dialog?.type === 'refund') form = <RefundForm {...props} existing={dialog.item} />;
  if (dialog?.type === 'refundAction') form = <RefundActionForm {...props} request={dialog.item} />;
  return (
    <>
      <ObligationLinks />
      {message && <p role="status">{message}</p>}
      {route === 'recuperar' && <ObligationSummary state={state} />}
      <section className="panel">
        <div className="filters">
          <Field label="Buscar por nombre">
            <input value={query} onChange={(e) => setQuery(e.target.value)} />
          </Field>
          <Field label="Estado">
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="all">Todos</option>
              {options.map((id) => (
                <option key={id} value={id}>
                  {statusNames[id] ?? refundNames[id as keyof typeof refundNames]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {['recurrentes', 'proximos'].includes(route) ? (
          <>
            <button className="button primary" onClick={() => setDialog({ type: 'recurring' })}>
              Agregar obligación
            </button>
            <ActionForm
              label="Generar próximas fechas"
              onSubmit={async () => {
                await service.obligations.generate(through);
                await done();
              }}
            >
              <Field label="Generar hasta">
                <input
                  type="date"
                  required
                  value={through}
                  onChange={(e) => setThrough(e.target.value)}
                />
              </Field>
              <p className="muted">
                Solo obligaciones activas. No registra gastos ni pagos automáticos.
              </p>
            </ActionForm>
            {route === 'recurrentes' ? (
              recurring.length ? (
                recurring.map((t) => (
                  <details className="obligation-detail" key={t.id}>
                    <summary>
                      {t.name} · {money(t.amountCents)} · {statusNames[t.status]}
                    </summary>
                    <p>
                      {frequencyNames[t.frequency]} · Equivalente mensual estimado{' '}
                      {money(monthlyEquivalent(t))} ·{' '}
                      {t.variable ? 'Importe estimado variable' : 'Importe fijo'} ·{' '}
                      {state.accounts.find((a) => a.id === t.accountId)?.name}
                    </p>
                    <p>{t.description || 'Sin descripción'}</p>
                    <button
                      className="button secondary"
                      onClick={() => setDialog({ type: 'recurring', item: t })}
                    >
                      Editar obligación
                    </button>
                    <ActionForm
                      label={t.status === 'active' ? 'Pausar' : 'Reanudar'}
                      onSubmit={async () => {
                        await service.obligations.recurringStatus(
                          t.id,
                          t.status === 'active' ? 'paused' : 'active',
                        );
                        await done();
                      }}
                    >
                      <p>El historial se conserva.</p>
                    </ActionForm>
                    {t.status !== 'archived' && (
                      <ActionForm
                        label="Archivar obligación"
                        onSubmit={async () => {
                          await service.obligations.recurringStatus(t.id, 'archived');
                          await done();
                        }}
                      >
                        <p>
                          Deja de generar fechas futuras. Las ocurrencias existentes conservan su
                          historial.
                        </p>
                      </ActionForm>
                    )}
                    <h3>Historial y calendario</h3>
                    {state.occurrences
                      .filter((o) => o.templateId === t.id)
                      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
                      .map((o) => (
                        <p key={o.id}>
                          {o.dueDate} · {money(o.amountCents)} · {statusNames[occurrenceStatus(o)]}{' '}
                          {o.status === 'planned' && (
                            <button
                              className="text-button"
                              onClick={() => setDialog({ type: 'occurrence', item: o })}
                            >
                              Gestionar pago
                            </button>
                          )}
                        </p>
                      ))}
                  </details>
                ))
              ) : (
                <Empty title="Sin obligaciones">
                  Agrega una obligación para preparar su calendario.
                </Empty>
              )
            ) : (
              <>
                <Notice>
                  Los cargos previstos a tarjeta no se suman al efectivo requerido por estados de
                  cuenta. Pausar una regla detiene la generación; las fechas ya generadas se
                  conservan y pueden omitirse.
                </Notice>
                {occurrences.length ? (
                  occurrences.map((o) => (
                    <details className="obligation-detail" key={o.id}>
                      <summary>
                        {o.dueDate} · {o.name} · {money(o.amountCents)} ·{' '}
                        {statusNames[occurrenceStatus(o)]}
                      </summary>
                      <p>
                        {state.accounts.find((a) => a.id === o.accountId)?.name} ·{' '}
                        {o.status === 'paid'
                          ? 'Importe real confirmado'
                          : o.variable
                            ? 'Estimado variable'
                            : 'Importe previsto'}{' '}
                        · regla{' '}
                        {
                          statusNames[
                            state.recurring.find((t) => t.id === o.templateId)?.status ?? 'active'
                          ]
                        }
                      </p>
                      {o.status === 'planned' && (
                        <button
                          className="button primary"
                          onClick={() => setDialog({ type: 'occurrence', item: o })}
                        >
                          Confirmar / vincular / reprogramar
                        </button>
                      )}
                      {o.journalId && (
                        <MovementRows
                          state={state}
                          journals={state.journals.filter((j) => j.id === o.journalId)}
                        />
                      )}
                      <p>{o.note}</p>
                    </details>
                  ))
                ) : (
                  <Empty title="Sin ocurrencias en este filtro">
                    Genera el calendario o cambia el filtro.
                  </Empty>
                )}
                <h3>Deudas personales con vencimiento</h3>
                {state.debts
                  .filter(
                    (d) => d.direction === 'payable' && d.dueDate && debtRemaining(state, d) > 0,
                  )
                  .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))
                  .map((d) => (
                    <p key={d.id}>
                      {d.dueDate} · {d.person || 'Sin identificar'} ·{' '}
                      {money(debtRemaining(state, d))}{' '}
                      <button
                        className="text-button"
                        onClick={() => setDialog({ type: 'settle', item: d })}
                      >
                        Registrar abono
                      </button>
                    </p>
                  ))}
                <UpcomingCards state={state} />
              </>
            )}
          </>
        ) : route === 'devoluciones' ? (
          <>
            <button className="button primary" onClick={() => setDialog({ type: 'refund' })}>
              Agregar devolución pendiente
            </button>
            <Notice>
              Importes potenciales separados del dinero disponible y de las cuentas por cobrar
              confirmadas.
            </Notice>
            {requests.length ? (
              requests.map((r) => (
                <details className="obligation-detail" key={r.id}>
                  <summary>
                    {r.merchant} · {money(r.expectedCents)} · {refundNames[r.status]}
                  </summary>
                  <p>
                    Solicitada: {r.requestDate} · resolución: {r.resolutionDate || 'Sin fecha'} ·
                    destino: {state.accounts.find((a) => a.id === r.destinationId)?.name}
                  </p>
                  <p>
                    Recibido:{' '}
                    {money(
                      sum(
                        state.refundReceipts
                          .filter((x) => x.requestId === r.id)
                          .map((x) => x.amountCents),
                      ),
                    )}
                  </p>
                  <p>{r.notes}</p>
                  {!['received', 'cancelled', 'rejected'].includes(r.status) && (
                    <button
                      className="button primary"
                      onClick={() => setDialog({ type: 'refundAction', item: r })}
                    >
                      Actualizar / registrar recepción
                    </button>
                  )}
                  {!['received', 'rejected', 'cancelled'].includes(r.status) &&
                    !state.refundReceipts.some((x) => x.requestId === r.id) && (
                      <button
                        className="button secondary"
                        onClick={() => setDialog({ type: 'refund', item: r })}
                      >
                        Editar solicitud
                      </button>
                    )}
                  <h3>Historial de estado</h3>
                  {r.history.map((h, i) => (
                    <p key={i}>
                      {h.at.slice(0, 10)} · {refundNames[h.status]} {h.note}
                    </p>
                  ))}
                  <MovementRows
                    state={state}
                    journals={state.journals.filter((j) =>
                      state.refundReceipts.some(
                        (x) => x.requestId === r.id && x.journalId === j.id,
                      ),
                    )}
                  />
                </details>
              ))
            ) : (
              <Empty title="Sin devoluciones pendientes">
                Registra un reclamo sin alterar los saldos confirmados.
              </Empty>
            )}
          </>
        ) : (
          <>
            <div className="card-page-links">
              <button className="button primary" onClick={() => setDialog({ type: 'debt' })}>
                Registrar préstamo personal
              </button>
              <button className="button secondary" onClick={() => setDialog({ type: 'convert' })}>
                Dividir gasto existente
              </button>
            </div>
            {debtRows.length ? (
              debtRows.map((d) => (
                <details className="obligation-detail" key={d.id}>
                  <summary>
                    {d.person || 'Persona sin identificar'} · {money(debtRemaining(state, d))} ·{' '}
                    {statusNames[debtStatus(state, d)]}
                  </summary>
                  <p>
                    {d.origin === 'shared'
                      ? 'Compra por cuenta de otra persona'
                      : d.origin === 'existing'
                        ? 'Movimiento reclasificado'
                        : 'Préstamo real'}{' '}
                    · original {money(d.originalCents)} · {d.date}
                  </p>
                  <p>
                    Vencimiento: {d.dueDate || 'Sin fecha'} · {d.description || 'Sin descripción'}
                  </p>
                  <p>{d.notes}</p>
                  <div className="card-page-links">
                    <button
                      className="button secondary"
                      onClick={() => setDialog({ type: 'debt', item: d })}
                    >
                      Editar detalles
                    </button>
                    {debtRemaining(state, d) > 0 && !d.cancelled && (
                      <button
                        className="button primary"
                        onClick={() => setDialog({ type: 'settle', item: d })}
                      >
                        Registrar abono / cancelar
                      </button>
                    )}
                  </div>
                  <h3>Historial financiero</h3>
                  <MovementRows
                    state={state}
                    journals={state.journals.filter(
                      (j) =>
                        j.id === d.originJournalId ||
                        j.id === d.linkedJournalId ||
                        j.id === d.cancellationJournalId ||
                        state.settlements.some((p) => p.debtId === d.id && p.journalId === j.id),
                    )}
                  />
                </details>
              ))
            ) : (
              <Empty title="Sin deudas en este filtro">
                Registra un préstamo o divide un gasto. Los nombres son opcionales.
              </Empty>
            )}
          </>
        )}
      </section>
      {dialog && (
        <Modal
          title={
            {
              recurring: 'Obligación recurrente',
              occurrence: 'Gestionar ocurrencia',
              debt: 'Deuda personal',
              settle: 'Abono o cancelación',
              convert: 'Dividir gasto existente',
              refund: 'Devolución pendiente',
              refundAction: 'Seguimiento de devolución',
            }[dialog.type]
          }
          onClose={() => setDialog(undefined)}
        >
          {form}
        </Modal>
      )}
    </>
  );
}
