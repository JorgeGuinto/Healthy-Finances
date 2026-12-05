import { useState } from 'react';
import type { Card, InstallmentPlan, State } from '../../domain/models';
import type { FinanceService } from '../../application/services';
import type { PlanInput } from '../../application/cardService';
import { today } from '../../domain/dates';
import { money, sum } from '../../domain/money';
import { monthDate, splitInstallments, currentStatements } from '../../domain/cards';
import { ActionForm, Field, Notice } from '../../shared/ui';
import { decimal, useInputs } from './fields';
import { categoryName } from '../transactions/MovementForm';

type Props = { service: FinanceService; state: State; card: Card; done: () => Promise<void> };
export function PlanForm({
  service,
  state,
  card,
  done,
  existing = false,
}: Props & { existing?: boolean }) {
  const [key] = useState(() => crypto.randomUUID());
  const [preview, setPreview] = useState<number[]>();
  const f = useInputs(
    {
      amount: '',
      count: '',
      date: today(),
      posting: '',
      firstDue: today(),
      category: '',
      description: '',
      merchant: '',
      firstSequence: '',
      billedBefore: '',
      paidBefore: '',
      currentBilled: 'no',
      tracked: '',
    },
    () => setPreview(undefined),
  );
  return (
    <ActionForm
      label={
        preview
          ? existing
            ? 'Guardar plan existente sin nueva deuda'
            : 'Confirmar compra MSI'
          : 'Revisar calendario'
      }
      onSubmit={async () => {
        const input: PlanInput = {
          cardId: card.id,
          amountCents: f.amount('amount'),
          count: Number(f.v.count),
          date: f.v.date!,
          firstDueDate: f.v.firstDue!,
          categoryId: f.v.category!,
          description: f.v.description || undefined,
          merchant: f.v.merchant || undefined,
          postingDate: f.v.posting || undefined,
        };
        if (!preview) {
          const count = existing ? input.count - Number(f.v.firstSequence) + 1 : input.count;
          const amount = existing ? f.amount('tracked') : input.amountCents;
          setPreview(count === 1 ? [amount] : splitInstallments(amount, count));
          return;
        }
        if (existing)
          await service.cards.existingPlan(
            {
              ...input,
              firstSequence: Number(f.v.firstSequence),
              billedBefore: Number(f.v.billedBefore),
              paidBefore: f.v.paidBefore ? Number(f.v.paidBefore) : undefined,
              currentBilled: f.v.currentBilled === 'yes',
              trackedCents: f.amount('tracked'),
            },
            key,
          );
        else await service.cards.purchaseMSI(input, key);
        await done();
      }}
    >
      <Notice>
        {existing
          ? 'Solo se registra el calendario pendiente. Su deuda debe estar incluida en el saldo inicial; no se crea otro cargo. Incluye la primera cuota facturada aún sin pagar.'
          : 'La compra completa se reconoce una sola vez. Los gastos del mes usarán las cuotas del calendario, no volverán a sumar la compra.'}
      </Notice>
      <div className="form-grid">
        {f.input('amount', 'Importe original · MXN', 'money', true)}
        {f.input('count', 'Número total de mensualidades', 'number', true)}
        {f.input('date', 'Fecha de compra original', 'date', true)}
        {!existing && f.input('posting', 'Fecha de contabilización (opcional)', 'date')}
        {f.input(
          'firstDue',
          existing ? 'Vencimiento de la primera cuota pendiente' : 'Primer vencimiento de pago',
          'date',
          true,
        )}
      </div>
      {f.select(
        'category',
        'Categoría / subcategoría',
        state.categories
          .filter((c) => c.direction === 'expense' && !c.archived)
          .map((c) => ({ id: c.id, name: categoryName(state, c.id) })),
        true,
      )}
      {existing && (
        <>
          <div className="form-grid">
            {f.input('tracked', 'Importe total aún pendiente · MXN', 'money', true)}
            {f.input('firstSequence', 'Número de la primera cuota pendiente', 'number', true)}
            {f.input('billedBefore', 'Cuotas ya facturadas', 'number', true)}
            {f.input('paidBefore', 'Cuotas ya pagadas (opcional)', 'number')}
          </div>
          {f.select(
            'currentBilled',
            '¿La primera cuota pendiente está facturada?',
            [
              { id: 'yes', name: 'Sí, facturada y pendiente de pago' },
              { id: 'no', name: 'No, aún no facturada' },
            ],
            true,
          )}
          <p className="muted">
            Conserva como pendientes las cuotas cuyo pago desconozcas. El historial de pagos previo
            no genera movimientos nuevos.
          </p>
        </>
      )}
      {f.input('merchant', 'Comercio (opcional)')}
      {f.input('description', 'Descripción (opcional)')}
      {preview && (
        <div className="schedule-preview">
          <h3>Calendario propuesto · {money(sum(preview))}</h3>
          {preview.map((amount, index) => (
            <div key={index}>
              <span>
                Cuota {index + (existing ? Number(f.v.firstSequence) : 1)} ·{' '}
                {monthDate(f.v.firstDue!, index)}
              </span>
              <strong>{money(amount)}</strong>
            </div>
          ))}
        </div>
      )}
    </ActionForm>
  );
}
function scheduleValues(state: State) {
  return Object.fromEntries(
    state.installments.flatMap((i) => [
      [`amount-${i.id}`, decimal(i.amountCents)],
      [`date-${i.id}`, i.dueDate],
    ]),
  );
}
function ScheduleFields({
  state,
  plan,
  f,
}: {
  state: State;
  plan: InstallmentPlan;
  f: ReturnType<typeof useInputs>;
}) {
  return (
    <div className="schedule-editor">
      {state.installments
        .filter((i) => i.planId === plan.id)
        .sort((a, b) => a.sequence - b.sequence)
        .map((i) => (
          <div className="form-grid" key={i.id}>
            {f.input(`amount-${i.id}`, `Cuota ${i.sequence} · importe MXN`, 'money', true)}
            {f.input(`date-${i.id}`, `Cuota ${i.sequence} · vencimiento`, 'date', true)}
          </div>
        ))}
    </div>
  );
}
export function ScheduleForm({
  service,
  state,
  plan,
  done,
}: Omit<Props, 'card'> & { plan: InstallmentPlan }) {
  const f = useInputs({ ...scheduleValues(state), reason: '' });
  return (
    <ActionForm
      label="Guardar corrección del calendario"
      onSubmit={async () => {
        await service.cards.schedule(
          plan.id,
          state.installments
            .filter((i) => i.planId === plan.id)
            .map((i) => ({
              id: i.id,
              amountCents: f.amount(`amount-${i.id}`),
              dueDate: f.v[`date-${i.id}`]!,
            })),
          f.v.reason!,
        );
        await done();
      }}
    >
      <Notice>
        Conserva el total pendiente y los pagos ya asignados. Una cancelación o devolución debe
        registrarse desde «Devolución» con su ajuste de calendario. Para anticipar cuotas, cambia
        sus fechas; registrar el pago es un paso independiente.
      </Notice>
      <ScheduleFields state={state} plan={plan} f={f} />
      {f.input('reason', 'Motivo de la corrección', 'text', true)}
    </ActionForm>
  );
}
export function CreditForm({ service, state, card, done }: Props) {
  const [key] = useState(() => crypto.randomUUID());
  const f = useInputs({
    ...scheduleValues(state),
    kind: 'refund',
    amount: '',
    date: today(),
    original: '',
    plan: '',
    category: '',
    description: '',
    reason: '',
    statement: '',
    qualifying: '0',
  });
  const purchases = state.journals.filter(
    (j) =>
      j.kind === 'expense' &&
      state.postings.some((p) => p.journalId === j.id && p.accountId === card.accountId) &&
      !state.journals.some((r) => r.reversalOf === j.id),
  );
  const original = purchases.find((j) => j.id === f.v.original);
  const plan = state.plans.find(
    (p) =>
      p.cardId === card.id &&
      ((f.v.original && p.purchaseJournalId === f.v.original) || p.id === f.v.plan),
  );
  const categoryId =
    f.v.kind === 'refund'
      ? plan?.categoryId || original?.categoryId || f.v.category!
      : f.v.category!;
  return (
    <ActionForm
      label="Registrar crédito"
      onSubmit={async () => {
        await service.cards.credit(
          {
            cardId: card.id,
            kind: f.v.kind as 'refund' | 'cashback',
            amountCents: f.amount('amount'),
            date: f.v.date!,
            categoryId,
            description: f.v.description || undefined,
            originalId: f.v.kind === 'refund' ? plan?.purchaseJournalId || original?.id : undefined,
            planId: f.v.kind === 'refund' ? plan?.id : undefined,
            schedule:
              plan && f.v.kind === 'refund'
                ? state.installments
                    .filter((i) => i.planId === plan.id)
                    .map((i) => ({
                      id: i.id,
                      amountCents: f.amount(`amount-${i.id}`),
                      dueDate: f.v[`date-${i.id}`]!,
                    }))
                : undefined,
            reason: f.v.reason || undefined,
            statementRootId: f.v.statement || undefined,
            qualifyingCents: f.amount('qualifying'),
          },
          key,
        );
        await done();
      }}
    >
      {f.select(
        'kind',
        'Tipo de crédito',
        [
          { id: 'refund', name: 'Devolución de compra' },
          { id: 'cashback', name: 'Cashback / recompensa (ingreso)' },
        ],
        true,
      )}
      {f.input('amount', 'Importe · MXN', 'money', true)}
      {f.input('date', 'Fecha confirmada', 'date', true)}
      {f.v.kind === 'refund' && (
        <>
          {f.select(
            'original',
            'Compra original (si está registrada)',
            purchases.map((j) => ({
              id: j.id,
              name: `${j.effectiveDate} · ${j.description || j.merchant || categoryName(state, j.categoryId!)}`,
            })),
          )}
          {!f.v.original &&
            f.select(
              'plan',
              'Plan MSI existente (si aplica)',
              state.plans
                .filter((p) => p.cardId === card.id && !p.purchaseJournalId)
                .map((p) => ({
                  id: p.id,
                  name: `${p.description || categoryName(state, p.categoryId)} · ${money(p.originalCents)}`,
                })),
            )}
        </>
      )}
      {f.v.kind === 'refund' && (original || plan) ? (
        <p>Categoría original: {categoryName(state, categoryId)}</p>
      ) : (
        f.select(
          'category',
          'Categoría',
          state.categories
            .filter(
              (c) => !c.archived && c.direction === (f.v.kind === 'refund' ? 'expense' : 'income'),
            )
            .map((c) => ({ id: c.id, name: categoryName(state, c.id) })),
          true,
        )
      )}
      {plan && f.v.kind === 'refund' && (
        <>
          <Notice warning>
            Reduce el calendario por exactamente el importe devuelto. El cambio quedará vinculado al
            crédito y conservará el historial anterior. Los pagos ya aplicados se conservan, incluso
            si la devolución supera el saldo pendiente de una cuota.
          </Notice>
          <ScheduleFields state={state} plan={plan} f={f} />
          {f.input('reason', 'Motivo del ajuste MSI', 'text', true)}
        </>
      )}
      <details>
        <summary>Crédito aplicable al pago del estado (confirmación bancaria)</summary>
        {f.select(
          'statement',
          'Estado de cuenta',
          currentStatements(state, card.id).map((st) => ({
            id: st.rootId,
            name: `Corte ${st.closingDate}`,
          })),
        )}
        {f.input(
          'qualifying',
          'Importe que el banco aplica al estado',
          'money',
          true,
          '0 si no hay confirmación. Una devolución no reduce automáticamente el pago requerido.',
        )}
      </details>
      {f.input('description', 'Descripción (opcional)')}
    </ActionForm>
  );
}
export function ChargeForm({ service, state, card, done }: Props) {
  const [key] = useState(() => crypto.randomUUID());
  const f = useInputs({
    amount: '',
    category: '',
    date: today(),
    type: 'Interés',
    description: '',
  });
  return (
    <ActionForm
      label="Registrar cargo financiero"
      onSubmit={async () => {
        await service.cards.charge(
          card.id,
          f.amount('amount'),
          f.v.category!,
          f.v.date!,
          `${f.v.type}${f.v.description ? ` · ${f.v.description}` : ''}`,
          key,
        );
        await done();
      }}
    >
      <Notice>
        Registra solo cargos que todavía no estén en tus movimientos. Capturar un estado de cuenta
        no registra sus intereses, comisiones ni impuestos.
      </Notice>
      {f.select(
        'type',
        'Tipo',
        [
          { id: 'Interés', name: 'Interés' },
          { id: 'Comisión', name: 'Comisión' },
          { id: 'Impuesto', name: 'Impuesto' },
        ],
        true,
      )}
      {f.input('amount', 'Importe · MXN', 'money', true)}
      {f.input('date', 'Fecha del cargo', 'date', true)}
      {f.select(
        'category',
        'Categoría del gasto',
        state.categories
          .filter((c) => c.direction === 'expense')
          .map((c) => ({ id: c.id, name: categoryName(state, c.id) })),
        true,
      )}
      {f.input('description', 'Descripción (opcional)')}
    </ActionForm>
  );
}
export function AllocationForm({
  service,
  state,
  card,
  installmentId,
  done,
}: Props & { installmentId?: string }) {
  const f = useInputs({ journal: '', statement: '', amount: '' });
  const credits = state.journals.filter(
    (j) =>
      (installmentId
        ? j.kind === 'card-payment'
        : ['card-payment', 'refund', 'cashback'].includes(j.kind)) &&
      state.postings.some(
        (p) => p.journalId === j.id && p.accountId === card.accountId && p.signedCents > 0,
      ),
  );
  return (
    <ActionForm
      label="Confirmar asignación"
      onSubmit={async () => {
        if (installmentId)
          await service.cards.allocateInstallment(installmentId, f.v.journal!, f.amount('amount'));
        else
          await service.cards.allocateStatement(f.v.journal!, f.v.statement!, f.amount('amount'));
        await done();
      }}
    >
      <Notice>
        Asigna un pago ya confirmado. No se crea un nuevo movimiento ni se vuelve a descontar
        dinero.
      </Notice>
      {f.select(
        'journal',
        'Pago/crédito confirmado',
        credits.map((j) => ({
          id: j.id,
          name: `${j.effectiveDate} · ${j.description || j.kind} · ${money(state.postings.find((p) => p.journalId === j.id && p.accountId === card.accountId)!.signedCents)}`,
        })),
        true,
      )}
      {!installmentId &&
        f.select(
          'statement',
          'Estado que recibe el pago',
          currentStatements(state, card.id).map((st) => ({
            id: st.rootId,
            name: `Corte ${st.closingDate}`,
          })),
          true,
        )}
      {f.input('amount', 'Importe a asignar · MXN', 'money', true)}
      {installmentId && (
        <Field label="Confirmación">
          <span>
            Este pago se aplicará a la cuota seleccionada. Las fechas no demuestran que una cuota
            esté pagada.
          </span>
        </Field>
      )}
    </ActionForm>
  );
}
