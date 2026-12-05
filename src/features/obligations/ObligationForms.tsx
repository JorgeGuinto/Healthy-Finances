import { useState } from 'react';
import type {
  State,
  Recurring,
  Occurrence,
  PersonalDebt,
  RefundRequest,
  Frequency,
  RefundStatus,
} from '../../domain/models';
import type { FinanceService } from '../../application/services';
import { today } from '../../domain/dates';
import { money, sum } from '../../domain/money';
import { debtRemaining, occurrenceDate } from '../../domain/obligations';
import { monthDate } from '../../domain/cards';
import { ActionForm, Notice } from '../../shared/ui';
import { decimal, useInputs } from '../cards/fields';
import { categoryName } from '../transactions/MovementForm';
import { SplitFields, useSplit, calculateSplit } from './SplitFields';
type Props = { state: State; service: FinanceService; done: () => Promise<void> };
export const frequencyNames: Record<Frequency, string> = {
  weekly: 'Semanal',
  biweekly: 'Cada 14 días',
  monthly: 'Mensual',
  quarterly: 'Trimestral',
  semiannual: 'Semestral',
  annual: 'Anual',
  custom: 'Cada N días',
};
export const refundNames: Record<RefundStatus, string> = {
  planned: 'Planeada',
  requested: 'Solicitada',
  approved: 'Aprobada',
  received: 'Recibida',
  rejected: 'Rechazada',
  cancelled: 'Cancelada',
};
export const sources = (s: State, card = true) =>
  s.accounts.filter(
    (a) =>
      a.confirmed &&
      !a.archived &&
      (a.type === 'asset' ||
        (card && s.cards.some((c) => c.accountId === a.id && c.status === 'active'))),
  );
export const simpleExpenses = (s: State) =>
  s.journals.filter(
    (j) =>
      j.kind === 'expense' &&
      !s.plans.some((p) => p.purchaseJournalId === j.id) &&
      !s.sharedPurchases.some((p) => p.journalId === j.id) &&
      !s.debts.some((d) => d.linkedJournalId === j.id) &&
      !s.journals.some((r) => r.reversalOf === j.id || r.refundOf === j.id),
  );
export const journalOptions = (s: State, ids: string[]) =>
  s.journals
    .filter((j) => ids.includes(j.id))
    .map((j) => ({
      id: j.id,
      name: `${j.effectiveDate} · ${j.description || (j.categoryId ? categoryName(s, j.categoryId) : 'Movimiento')} · ${money(s.postings.find((p) => p.journalId === j.id && p.signedCents > 0)?.signedCents ?? 0)}`,
    }));
export function RecurringForm({
  state,
  service,
  done,
  existing,
}: { existing?: Recurring } & Props) {
  const [key] = useState(() => crypto.randomUUID());
  const f = useInputs({
    name: existing?.name ?? '',
    category: existing?.categoryId ?? '',
    amount: decimal(existing?.amountCents),
    variable: existing?.variable ? 'yes' : 'no',
    frequency: existing?.frequency ?? 'monthly',
    custom: String(existing?.customDays ?? 30),
    start: existing?.startDate ?? today(),
    anchor: existing ? occurrenceDate(existing, existing.nextIndex) : today(),
    end: existing?.endDate ?? '',
    source: existing?.accountId ?? '',
    description: existing?.description ?? '',
    reminder: existing?.reminder ? 'yes' : 'no',
    through: monthDate(today(), 3),
  });
  return (
    <ActionForm
      onSubmit={async () => {
        await service.obligations.recurring(
          {
            name: f.v.name!,
            categoryId: f.v.category!,
            amountCents: f.amount('amount'),
            variable: f.v.variable === 'yes',
            frequency: f.v.frequency as Frequency,
            customDays: f.v.frequency === 'custom' ? Number(f.v.custom) : undefined,
            startDate: f.v.start!,
            anchorDate: f.v.anchor!,
            endDate: f.v.end || undefined,
            accountId: f.v.source!,
            description: f.v.description || undefined,
            reminder: f.v.reminder === 'yes',
          },
          key,
          f.v.through!,
          existing?.id,
        );
        await done();
      }}
      label="Guardar obligación y calendario"
    >
      <Notice>
        Solo crea fechas e importes esperados. Cada pago requiere confirmación.{' '}
        {existing
          ? 'Los cambios se aplican a fechas nuevas; revisa, omite o reprograma las ocurrencias ya generadas.'
          : ''}
      </Notice>
      {f.input('name', 'Nombre', 'text', true)}
      {f.select(
        'category',
        'Categoría / subcategoría',
        state.categories
          .filter((c) => c.direction === 'expense')
          .map((c) => ({ id: c.id, name: categoryName(state, c.id) })),
        true,
      )}
      <div className="form-grid">
        {f.input('amount', 'Importe · MXN', 'money', true)}
        {f.select(
          'variable',
          'Tipo de importe',
          [
            { id: 'no', name: 'Fijo' },
            { id: 'yes', name: 'Variable estimado' },
          ],
          true,
        )}
        {f.select(
          'frequency',
          'Frecuencia',
          Object.entries(frequencyNames).map(([id, name]) => ({ id, name })),
          true,
        )}
        {f.v.frequency === 'custom' && f.input('custom', 'Intervalo en días', 'number', true)}
        {f.input('start', 'Fecha de inicio', 'date', true)}
        {f.input('anchor', 'Próximo pago esperado / ancla', 'date', true)}
        {f.input('end', 'Fecha final (opcional)', 'date')}
        {f.input('through', 'Generar calendario hasta', 'date', true)}
      </div>
      {f.select('source', 'Fuente de pago predeterminada', sources(state), true)}
      {f.select(
        'reminder',
        'Recordatorio dentro de la aplicación',
        [
          { id: 'yes', name: 'Mostrar recordatorio' },
          { id: 'no', name: 'Sin recordatorio' },
        ],
        true,
      )}
      {f.input('description', 'Descripción (opcional)')}
    </ActionForm>
  );
}
export function OccurrenceForm({ state, service, done, o }: { o: Occurrence } & Props) {
  const [key] = useState(() => crypto.randomUUID());
  const f = useInputs({
    action: 'confirm',
    amount: decimal(o.amountCents),
    date: today(),
    source: o.accountId,
    existing: '',
    due: o.dueDate,
    note: '',
  });
  return (
    <ActionForm
      label="Confirmar acción"
      onSubmit={async () => {
        if (f.v.action === 'confirm' || f.v.action === 'link')
          await service.obligations.confirmOccurrence(
            o.id,
            {
              amountCents: f.amount('amount'),
              date: f.v.date!,
              accountId: f.v.source!,
              existingId: f.v.action === 'link' ? f.v.existing || undefined : undefined,
            },
            key,
          );
        else
          await service.obligations.occurrence(
            o.id,
            f.v.action === 'skip' ? 'skip' : 'reschedule',
            f.v.due,
            f.v.note,
          );
        await done();
      }}
    >
      <Notice>
        {o.name} · esperado {money(o.amountCents)}. Confirma solamente cuando el pago haya ocurrido.
      </Notice>
      {f.select(
        'action',
        'Acción',
        [
          { id: 'confirm', name: 'Registrar pago confirmado' },
          { id: 'link', name: 'Vincular gasto ya registrado' },
          { id: 'skip', name: 'Omitir ocurrencia' },
          { id: 'reschedule', name: 'Reprogramar vencimiento' },
        ],
        true,
      )}
      {f.v.action === 'confirm' && (
        <>
          {f.input('amount', 'Importe real · MXN', 'money', true)}
          {f.input('date', 'Fecha real del pago', 'date', true)}
          {f.select('source', 'Cuenta o tarjeta real', sources(state), true)}
        </>
      )}
      {f.v.action === 'link' &&
        f.select(
          'existing',
          'Gasto existente',
          journalOptions(
            state,
            simpleExpenses(state)
              .filter(
                (j) =>
                  j.categoryId === o.categoryId &&
                  !state.occurrences.some((x) => x.journalId === j.id),
              )
              .map((j) => j.id),
          ),
          true,
        )}
      {f.v.action === 'reschedule' && f.input('due', 'Nuevo vencimiento', 'date', true)}
      {f.input('note', 'Nota (opcional)')}
    </ActionForm>
  );
}
export function DebtForm({ state, service, done, existing }: { existing?: PersonalDebt } & Props) {
  const [key] = useState(() => crypto.randomUUID());
  const f = useInputs({
    person: existing?.person ?? '',
    direction: existing?.direction ?? 'receivable',
    amount: decimal(existing?.originalCents),
    date: existing?.date ?? today(),
    due: existing?.dueDate ?? '',
    source: '',
    description: existing?.description ?? '',
    notes: existing?.notes ?? '',
    mode: 'new',
    linked: '',
  });
  return (
    <ActionForm
      label={existing ? 'Guardar detalles' : 'Registrar préstamo'}
      onSubmit={async () => {
        if (existing)
          await service.obligations.editDebt(
            existing.id,
            f.v.person,
            f.v.due || undefined,
            f.v.description,
            f.v.notes,
          );
        else
          await service.obligations.loan(
            {
              person: f.v.person,
              direction: f.v.direction as 'receivable' | 'payable',
              amountCents: f.amount('amount'),
              date: f.v.date!,
              dueDate: f.v.due || undefined,
              accountId: f.v.source!,
              description: f.v.description,
              notes: f.v.notes,
              linkedJournalId: f.v.mode === 'link' ? f.v.linked : undefined,
            },
            key,
          );
        await done();
      }}
    >
      <Notice>
        El principal y los abonos no son ingresos ni gastos. Para compras por cuenta de otros, usa
        «Dividir gasto».
      </Notice>
      {f.input('person', 'Persona (opcional; vacío = sin identificar)')}
      {!existing && (
        <>
          {f.select(
            'direction',
            'Dirección',
            [
              { id: 'receivable', name: 'Me deben / préstamo otorgado' },
              { id: 'payable', name: 'Debo / préstamo recibido' },
            ],
            true,
          )}
          {f.select(
            'mode',
            'Origen',
            [
              { id: 'new', name: 'Registrar salida o entrada real' },
              { id: 'link', name: 'Reclasificar movimiento existente' },
            ],
            true,
          )}
          {f.input('amount', 'Principal · MXN', 'money', true)}
          {f.input('date', 'Fecha de creación / reclasificación', 'date', true)}
          {f.v.mode === 'new'
            ? f.select('source', 'Cuenta de efectivo o banco', sources(state, false), true)
            : f.select(
                'linked',
                'Movimiento existente',
                journalOptions(
                  state,
                  state.journals
                    .filter(
                      (j) =>
                        j.kind === (f.v.direction === 'receivable' ? 'expense' : 'income') &&
                        !state.debts.some((d) => d.linkedJournalId === j.id),
                    )
                    .map((j) => j.id),
                ),
                true,
              )}
        </>
      )}
      {f.input('due', 'Vencimiento (opcional)', 'date')}
      {f.input('description', 'Descripción (opcional)')}
      {f.input('notes', 'Notas (opcional)')}
    </ActionForm>
  );
}
export function SettlementForm({ state, service, done, debt }: { debt: PersonalDebt } & Props) {
  const [key] = useState(() => crypto.randomUUID());
  const f = useInputs({
    action: 'pay',
    amount: decimal(debtRemaining(state, debt)),
    source: '',
    date: today(),
    reason: '',
  });
  return (
    <ActionForm
      label="Confirmar registro"
      onSubmit={async () => {
        if (f.v.action === 'pay')
          await service.obligations.settle(
            debt.id,
            f.amount('amount'),
            f.v.source!,
            f.v.date!,
            key,
          );
        else await service.obligations.cancelDebt(debt.id, f.v.date!, f.v.reason!, key);
        await done();
      }}
    >
      <Notice>
        Pendiente: {money(debtRemaining(state, debt))}. Este formulario registra hechos; no
        transfiere dinero.
      </Notice>
      {f.select(
        'action',
        'Acción',
        [
          {
            id: 'pay',
            name: debt.direction === 'receivable' ? 'Recibí un abono' : 'Pagué un abono',
          },
          { id: 'cancel', name: 'Cancelar saldo con ajuste patrimonial' },
        ],
        true,
      )}
      {f.input('date', 'Fecha efectiva', 'date', true)}
      {f.v.action === 'pay' ? (
        <>
          {f.input('amount', 'Importe del abono · MXN', 'money', true)}
          {f.select(
            'source',
            debt.direction === 'receivable' ? 'Cuenta receptora' : 'Cuenta de pago',
            sources(state, false),
            true,
          )}
        </>
      ) : (
        <>
          <Notice warning>
            Se dará de baja el saldo pendiente contra patrimonio. El historial y los abonos se
            conservan. No representa un pago ni un ingreso/gasto.
          </Notice>
          {f.input('reason', 'Motivo del ajuste', 'text', true)}
        </>
      )}
    </ActionForm>
  );
}
export function ConvertForm({ state, service, done }: {} & Props) {
  const [key] = useState(() => crypto.randomUUID());
  const split = useSplit();
  const f = useInputs({ original: '', date: today() });
  const total = -(
    state.postings.find((p) => p.journalId === f.v.original && p.signedCents < 0)?.signedCents ?? 0
  );
  return (
    <ActionForm
      label="Confirmar división"
      onSubmit={async () => {
        const r = calculateSplit(total, split.rows, split.percentage);
        await service.obligations.convertShared(
          f.v.original!,
          r.personal,
          r.shares,
          f.v.date!,
          key,
        );
        await done();
      }}
    >
      <Notice>
        Conserva la compra original y su cargo. La parte recuperable se reclasifica a una cuenta por
        cobrar en la fecha indicada. Compras MSI y compras con devoluciones no se pueden dividir en
        esta versión.
      </Notice>
      {f.select(
        'original',
        'Gasto existente',
        journalOptions(
          state,
          simpleExpenses(state).map((j) => j.id),
        ),
        true,
      )}
      {f.input('date', 'Fecha de reclasificación', 'date', true)}
      <SplitFields split={split} total={decimal(total)} />
    </ActionForm>
  );
}
export function RefundForm({
  state,
  service,
  done,
  existing,
}: { existing?: RefundRequest } & Props) {
  const [key] = useState(() => crypto.randomUUID());
  const f = useInputs({
    original: existing?.originalId ?? '',
    merchant: existing?.merchant ?? '',
    amount: decimal(existing?.expectedCents),
    destination: existing?.destinationId ?? '',
    date: existing?.requestDate ?? today(),
    due: existing?.resolutionDate ?? '',
    notes: existing?.notes ?? '',
  });
  return (
    <ActionForm
      label={existing ? 'Guardar detalles' : 'Crear devolución pendiente'}
      onSubmit={async () => {
        const input = {
          originalId: f.v.original!,
          merchant: f.v.merchant!,
          expectedCents: f.amount('amount'),
          destinationId: f.v.destination!,
          requestDate: f.v.date!,
          resolutionDate: f.v.due || undefined,
          notes: f.v.notes,
        };
        if (existing) await service.obligations.editRefund(existing.id, input);
        else await service.obligations.refundRequest(input, key);
        await done();
      }}
    >
      <Notice>
        Una solicitud pendiente no reduce deuda ni aumenta dinero confirmado. Registra la recepción
        solo después del abono real.
      </Notice>
      {f.select(
        'original',
        'Compra original',
        [
          ...journalOptions(
            state,
            state.journals
              .filter(
                (j) =>
                  j.kind === 'expense' &&
                  !state.sharedPurchases.some((p) => p.journalId === j.id) &&
                  !state.journals.some((r) => r.reversalOf === j.id),
              )
              .map((j) => j.id),
          ),
          ...state.historicalInfo
            .filter(
              (h) =>
                h.direction === 'expense' &&
                h.categoryId &&
                !h.installmentPlanId &&
                !h.recoverableDebtIds?.length &&
                h.personalCents === undefined,
            )
            .map((h) => ({
              id: h.id,
              name: `${h.date} · compra histórica informativa · ${h.merchant || 'Sin comercio'}`,
            })),
        ],
        true,
      )}
      {f.input('merchant', 'Comercio', 'text', true)}
      {f.input('amount', 'Importe esperado · MXN', 'money', true)}
      {f.select(
        'destination',
        'Cuenta o tarjeta de destino',
        state.accounts.filter((a) => a.confirmed && ['asset', 'liability'].includes(a.type)),
        true,
      )}
      {f.input('date', 'Fecha de solicitud', 'date', true)}
      {f.input('due', 'Resolución esperada (opcional)', 'date')}
      {f.input('notes', 'Notas (opcional)')}
    </ActionForm>
  );
}
export function RefundActionForm({
  state,
  service,
  done,
  request,
}: { request: RefundRequest } & Props) {
  const [key] = useState(() => crypto.randomUUID());
  const f = useInputs({
    action: request.status === 'requested' ? 'approved' : 'requested',
    amount: decimal(
      sum([
        request.expectedCents,
        -sum(
          state.refundReceipts.filter((r) => r.requestId === request.id).map((r) => r.amountCents),
        ),
      ]),
    ),
    date: today(),
    existing: '',
    note: '',
  });
  const plan = state.plans.find((p) => p.purchaseJournalId === request.originalId);
  return (
    <ActionForm
      label="Confirmar acción"
      onSubmit={async () => {
        if (f.v.action === 'receive' || f.v.action === 'link')
          await service.obligations.receiveRefund(
            request.id,
            f.amount('amount'),
            f.v.date!,
            key,
            f.v.action === 'link' ? f.v.existing || undefined : undefined,
          );
        else
          await service.obligations.refundStatus(
            request.id,
            f.v.action as Exclude<RefundStatus, 'received'>,
            f.v.note,
          );
        await done();
      }}
    >
      {f.select(
        'action',
        'Acción',
        [
          ...Object.entries(refundNames)
            .filter(([id]) => id !== 'received' && id !== request.status)
            .map(([id, name]) => ({ id, name })),
          ...(!plan ? [{ id: 'receive', name: 'Confirmar abono recibido (parcial o total)' }] : []),
          { id: 'link', name: 'Vincular devolución ya registrada' },
        ],
        true,
      )}
      {plan && (
        <Notice>
          Para una compra MSI, registra primero la devolución en Tarjetas con su calendario
          corregido; después vincula ese movimiento aquí. Se reutiliza el mismo abono, sin
          duplicarlo.
        </Notice>
      )}
      {['receive', 'link'].includes(f.v.action ?? '') && (
        <>
          {f.input('amount', 'Importe recibido · MXN', 'money', true)}
          {f.v.action === 'receive' && f.input('date', 'Fecha recibida', 'date', true)}
          {f.v.action === 'link' &&
            f.select(
              'existing',
              'Devolución financiera existente',
              journalOptions(
                state,
                state.journals
                  .filter(
                    (j) =>
                      j.kind === 'refund' &&
                      j.refundOf === request.originalId &&
                      !state.refundReceipts.some((r) => r.journalId === j.id),
                  )
                  .map((j) => j.id),
              ),
              true,
            )}
        </>
      )}
      {f.input('note', 'Nota (opcional)')}
    </ActionForm>
  );
}
