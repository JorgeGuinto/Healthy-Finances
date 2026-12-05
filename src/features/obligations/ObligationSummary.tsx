import type { State } from '../../domain/models';
import { money, sum } from '../../domain/money';
import { today } from '../../domain/dates';
import { debtRemaining, upcomingSummary } from '../../domain/obligations';
import { Notice } from '../../shared/ui';
export const obligationLinks = [
  ['recurrentes', 'Gastos recurrentes'],
  ['proximos', 'Próximos pagos'],
  ['recuperar', 'Dinero por recuperar'],
  ['me-deben', 'Personas que me deben'],
  ['debo', 'Personas a las que debo'],
  ['devoluciones', 'Devoluciones pendientes'],
] as const;
export function ObligationLinks() {
  return (
    <nav className="obligation-links" aria-label="Obligaciones y recuperaciones">
      {obligationLinks.map(([route, label]) => (
        <a className="button secondary" key={route} href={`#/${route}`}>
          {label}
        </a>
      ))}
    </nav>
  );
}
export function ObligationSummary({ state }: { state: State }) {
  const receivable = sum(
    state.debts.filter((d) => d.direction === 'receivable').map((d) => debtRemaining(state, d)),
  );
  const payable = sum(
    state.debts.filter((d) => d.direction === 'payable').map((d) => debtRemaining(state, d)),
  );
  const potential = sum(
    state.refundRequests
      .filter((r) => !['received', 'rejected', 'cancelled'].includes(r.status))
      .map((r) =>
        sum([
          r.expectedCents,
          -sum(state.refundReceipts.filter((x) => x.requestId === r.id).map((x) => x.amountCents)),
        ]),
      ),
  );
  const upcoming = upcomingSummary(state);
  const reminders = upcoming.planned.filter(
    (o) => o.dueDate <= today() && state.recurring.find((t) => t.id === o.templateId)?.reminder,
  );
  return (
    <section className="panel">
      <div className="section-heading">
        <h2>Obligaciones y recuperaciones</h2>
        <a href="#/proximos">Ver próximos pagos</a>
      </div>
      <div className="card-metrics">
        <div>
          <span>Por cobrar confirmado · no líquido</span>
          <strong>{money(receivable)}</strong>
        </div>
        <div>
          <span>Deudas personales confirmadas</span>
          <strong>{money(payable)}</strong>
        </div>
        <div>
          <span>Devoluciones potenciales · no disponibles</span>
          <strong>{money(potential)}</strong>
        </div>
        <div>
          <span>Pagos recurrentes de efectivo previstos</span>
          <strong>{money(upcoming.cash)}</strong>
        </div>
      </div>
      <p className="muted">
        Solo calendario generado. Cargos recurrentes previstos en tarjetas:{' '}
        {money(upcoming.cardCharges)}; se muestran separados de los pagos de estados (
        {money(upcoming.cardPayments)}) para no sumarlos dos veces.{' '}
        {upcoming.unknownStatements ? 'Hay estados con pago pendiente sin verificar.' : ''}
      </p>
      {reminders.length > 0 && (
        <Notice warning>
          {reminders.length} obligaciones con recordatorio vencen hoy o están vencidas.{' '}
          <a href="#/proximos">Revisar y confirmar</a>
        </Notice>
      )}
      <ObligationLinks />
    </section>
  );
}
