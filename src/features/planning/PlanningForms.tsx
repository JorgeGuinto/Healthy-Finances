import { useState } from 'react';
import type {
  State,
  Budget,
  ExpectedIncome,
  SavingsGoal,
  SavingsTarget,
} from '../../domain/models';
import type { FinanceService } from '../../application/services';
import { ActionForm, Notice } from '../../shared/ui';
import { useInputs, decimal } from '../cards/fields';
import { categoryName } from '../transactions/MovementForm';
import { today } from '../../domain/dates';
import { isSavingsAccount } from '../../domain/planning';
import { parseMoney, money } from '../../domain/money';
type Props = { state: State; service: FinanceService; done: () => Promise<void>; month: string };
export function BudgetForm({
  state,
  service,
  done,
  month,
  existing,
}: { existing?: Budget } & Props) {
  const [key] = useState(() => crypto.randomUUID()),
    [ids, setIds] = useState(existing?.categoryIds ?? []);
  const f = useInputs({
    name: existing?.name ?? '',
    amount: decimal(existing?.limitCents),
    overall: existing?.overall ? 'yes' : 'no',
    classification: existing?.classification ?? 'discretionary',
  });
  return (
    <ActionForm
      label="Guardar presupuesto del mes"
      onSubmit={async () => {
        await service.planning.budget(
          {
            month,
            name: f.v.name!,
            limitCents: f.amount('amount'),
            overall: f.v.overall === 'yes',
            categoryIds: f.v.overall === 'yes' ? [] : ids,
            classification:
              f.v.overall === 'yes' ? 'all' : (f.v.classification as Budget['classification']),
          },
          key,
          existing?.id,
        );
        await done();
      }}
    >
      <Notice>
        {month} · Un global es un límite independiente, nunca se suma a los grupos. Un grupo incluye
        todos los descendientes de sus categorías. No se permiten grupos superpuestos de la misma
        clasificación.
      </Notice>
      {f.input('name', 'Nombre del presupuesto', 'text', true)}
      {f.input('amount', 'Límite mensual · MXN', 'money', true)}
      {f.select(
        'overall',
        'Ámbito',
        [
          { id: 'no', name: 'Grupo de categorías' },
          { id: 'yes', name: 'Global: todo el gasto personal' },
        ],
        true,
      )}
      {f.v.overall !== 'yes' && (
        <>
          {f.select(
            'classification',
            'Gasto cubierto',
            [
              { id: 'all', name: 'Todo' },
              { id: 'recurring', name: 'Recurrente confirmado' },
              { id: 'discretionary', name: 'Discrecional / no recurrente' },
            ],
            true,
          )}
          <fieldset className="category-checks">
            <legend>Categorías y subcategorías del grupo</legend>
            {state.categories
              .filter((c) => c.direction === 'expense' && !c.archived)
              .map((c) => (
                <label className="checkbox" key={c.id}>
                  <input
                    type="checkbox"
                    checked={ids.includes(c.id)}
                    onChange={(e) =>
                      setIds((old) =>
                        e.target.checked ? [...old, c.id] : old.filter((id) => id !== c.id),
                      )
                    }
                  />
                  {categoryName(state, c.id)}
                </label>
              ))}
          </fieldset>
        </>
      )}
    </ActionForm>
  );
}
export function IncomeForm({
  state,
  service,
  done,
  existing,
}: { existing?: ExpectedIncome } & Props) {
  const [key] = useState(() => crypto.randomUUID());
  const f = useInputs({
    name: existing?.name ?? '',
    description: existing?.description ?? '',
    amount: decimal(existing?.amountCents),
    frequency: existing?.frequency ?? 'semimonthly',
    start: existing?.startDate ?? today(),
    end: existing?.endDate ?? '',
    anchor: existing?.anchorDate ?? '',
    custom: String(existing?.customDays ?? 30),
    first: String(existing?.firstDay ?? 15),
    second: String(existing?.secondDay ?? 31),
    account: existing?.accountId ?? '',
    active: existing?.active === false ? 'no' : 'yes',
  });
  return (
    <ActionForm
      label="Guardar ingreso esperado"
      onSubmit={async () => {
        await service.planning.income(
          {
            name: f.v.name!,
            description: f.v.description || undefined,
            amountCents: f.amount('amount'),
            frequency: f.v.frequency as ExpectedIncome['frequency'],
            startDate: f.v.start!,
            endDate: f.v.end || undefined,
            anchorDate: f.v.anchor || undefined,
            customDays: f.v.frequency === 'custom' ? Number(f.v.custom) : undefined,
            firstDay: Number(f.v.first),
            secondDay: Number(f.v.second),
            accountId: f.v.account || undefined,
            active: f.v.active === 'yes',
          },
          key,
          existing?.id,
        );
        await done();
      }}
    >
      <Notice>
        Planificación solamente; no genera ingresos reales ni transferencias. Sin fecha ancla,
        semanal/cada 14 días/custom usa un equivalente mensual estimado; con ancla cuenta las fechas
        de ese mes.
      </Notice>
      {f.input('name', 'Nombre de la fuente', 'text', true)}
      {f.input('amount', 'Neto esperado por pago · MXN', 'money', true)}
      {f.select(
        'frequency',
        'Frecuencia',
        [
          { id: 'weekly', name: 'Semanal' },
          { id: 'biweekly', name: 'Cada 14 días' },
          { id: 'semimonthly', name: 'Dos veces por mes' },
          { id: 'monthly', name: 'Mensual' },
          { id: 'custom', name: 'Cada N días' },
        ],
        true,
      )}
      {f.v.frequency === 'custom' && f.input('custom', 'Intervalo en días', 'number', true)}
      {f.v.frequency === 'semimonthly' && (
        <div className="form-grid">
          {f.input('first', 'Primer día del mes', 'number', true)}
          {f.input('second', 'Segundo día (31 = fin de mes)', 'number', true)}
        </div>
      )}
      <div className="form-grid">
        {f.input('start', 'Vigente desde', 'date', true)}
        {f.input('end', 'Vigente hasta (opcional)', 'date')}
        {f.v.frequency !== 'semimonthly' &&
          f.input('anchor', 'Fecha de pago ancla (opcional)', 'date')}
      </div>
      {f.select(
        'account',
        'Destino opcional',
        state.accounts.filter((a) => a.type === 'asset' && !a.archived),
      )}
      {f.select(
        'active',
        'Estado',
        [
          { id: 'yes', name: 'Activa' },
          { id: 'no', name: 'Inactiva' },
        ],
        true,
      )}
      {f.input('description', 'Descripción (opcional)')}
    </ActionForm>
  );
}
export function TargetForm({ state, service, done, month }: Props) {
  const existing = state.savingsTargets.find((t) => t.month === month);
  const f = useInputs({
    mode: existing?.mode ?? 'amount',
    amount: decimal(existing?.amountCents),
    percent: decimal(existing?.basisPoints ?? 1000),
  });
  return (
    <ActionForm
      label="Guardar meta mensual"
      onSubmit={async () => {
        await service.planning.target({
          month,
          mode: f.v.mode as SavingsTarget['mode'],
          amountCents: f.v.mode === 'amount' ? f.amount('amount') : 0,
          basisPoints: f.v.mode === 'percentage' ? parseMoney(f.v.percent!) : 0,
        });
        await done();
      }}
    >
      <Notice>
        Meta de {month}. El porcentaje usa ingreso ordinario real neto del mes; en Plan mensual usa
        ingreso esperado y se etiqueta como previsto. Ahorro real = aportaciones designadas menos
        retiros y reversiones.
      </Notice>
      {f.select(
        'mode',
        'Tipo de meta',
        [
          { id: 'amount', name: 'Importe mensual fijo' },
          { id: 'percentage', name: 'Porcentaje del ingreso' },
        ],
        true,
      )}
      {f.v.mode === 'amount'
        ? f.input('amount', 'Meta mensual · MXN', 'money', true)
        : f.input('percent', 'Porcentaje (0–100)', 'money', true)}
    </ActionForm>
  );
}
export function GoalForm({ state, service, done, existing }: { existing?: SavingsGoal } & Props) {
  const [key] = useState(() => crypto.randomUUID());
  const f = useInputs({
    name: existing?.name ?? '',
    description: existing?.description ?? '',
    amount: decimal(existing?.targetCents),
    date: existing?.targetDate ?? '',
    priority: String(existing?.priority ?? 5),
    account: existing?.accountId ?? '',
    mode: existing?.mode ?? 'earmark',
    allocation: decimal(existing?.allocatedCents ?? 0),
    status: existing?.status ?? 'active',
  });
  return (
    <ActionForm
      label="Guardar objetivo"
      onSubmit={async () => {
        await service.planning.goal(
          {
            name: f.v.name!,
            description: f.v.description || undefined,
            targetCents: f.amount('amount'),
            targetDate: f.v.date || undefined,
            priority: Number(f.v.priority),
            accountId: f.v.account || undefined,
            mode: f.v.mode as SavingsGoal['mode'],
            allocatedCents: f.v.mode === 'whole' ? 0 : f.amount('allocation'),
            status: f.v.status as SavingsGoal['status'],
          },
          key,
          existing?.id,
        );
        await done();
      }}
    >
      <Notice>
        Reserva fondos existentes, sin crear activos ni mover dinero. La cuenta completa es
        exclusiva. Las asignaciones parciales comparten únicamente el saldo disponible; prioridad 1
        es la más alta.
      </Notice>
      {f.input('name', 'Nombre del objetivo', 'text', true)}
      {f.input('amount', 'Importe objetivo · MXN', 'money', true)}
      {f.input('date', 'Fecha objetivo (opcional)', 'date')}
      {f.input('priority', 'Prioridad (1–99)', 'number', true)}
      {f.select(
        'account',
        'Cuenta que respalda el objetivo (opcional)',
        state.accounts.filter((a) => a.type === 'asset' && a.confirmed && !a.archived),
      )}
      {f.select(
        'mode',
        'Fondos designados',
        [
          { id: 'whole', name: 'Saldo completo de la cuenta' },
          { id: 'earmark', name: 'Asignación parcial explícita' },
        ],
        true,
      )}
      {f.v.mode === 'earmark' && f.input('allocation', 'Asignación actual · MXN', 'money', true)}
      {f.select(
        'status',
        'Estado',
        [
          { id: 'active', name: 'Activo' },
          { id: 'paused', name: 'Pausado' },
          { id: 'completed', name: 'Completado' },
          { id: 'archived', name: 'Archivado' },
        ],
        true,
      )}
      {f.input('description', 'Descripción (opcional)')}
    </ActionForm>
  );
}
export function SavingsForm({ state, service, done }: Props) {
  const [key] = useState(() => crypto.randomUUID());
  const f = useInputs({
    mode: 'link',
    journal: '',
    source: '',
    destination: '',
    amount: '',
    date: today(),
    goal: '',
  });
  const assets = state.accounts.filter((a) => a.type === 'asset' && a.confirmed && !a.archived);
  const eligible = state.journals.filter(
    (j) =>
      j.kind === 'transfer' &&
      !state.savingsEvents.some((e) => e.journalId === j.id) &&
      !state.journals.some((r) => r.reversalOf === j.id) &&
      state.postings.filter((p) => p.journalId === j.id && isSavingsAccount(state, p.accountId))
        .length === 1,
  );
  return (
    <ActionForm
      label="Confirmar ahorro designado"
      onSubmit={async () => {
        await service.planning.savings(
          {
            journalId: f.v.mode === 'link' ? f.v.journal : undefined,
            sourceId: f.v.source,
            destinationId: f.v.destination,
            amountCents: f.v.mode === 'new' ? f.amount('amount') : undefined,
            date: f.v.date,
            goalId: f.v.goal || undefined,
          },
          key,
        );
        await done();
      }}
    >
      <Notice>
        Solo cuentan transferencias expresamente designadas entre débito/efectivo y ahorro/cajita.
        Entre dos cuentas de ahorro no cuenta de nuevo. Retirar resta; revertir una transferencia
        resta su aportación en la fecha de reversión. No son ingresos ni gastos.
      </Notice>
      {f.select(
        'mode',
        'Origen',
        [
          { id: 'link', name: 'Designar transferencia existente' },
          { id: 'new', name: 'Registrar transferencia real y designarla' },
        ],
        true,
      )}
      {f.v.mode === 'link' ? (
        f.select(
          'journal',
          'Transferencia existente',
          eligible.map((j) => ({
            id: j.id,
            name: `${j.effectiveDate} · ${money(state.postings.find((p) => p.journalId === j.id && p.signedCents > 0)!.signedCents)} · ${state.postings
              .filter((p) => p.journalId === j.id)
              .map((p) => state.accounts.find((a) => a.id === p.accountId)?.name)
              .join(' / ')}`,
          })),
          true,
        )
      ) : (
        <>
          {f.select('source', 'Cuenta de origen', assets, true)}
          {f.select('destination', 'Cuenta de destino', assets, true)}
          {f.input('amount', 'Importe transferido · MXN', 'money', true)}
          {f.input('date', 'Fecha real', 'date', true)}
        </>
      )}
      {f.select(
        'goal',
        'Objetivo opcional',
        state.goals.filter((g) => g.status === 'active').map((g) => ({ id: g.id, name: g.name })),
      )}
    </ActionForm>
  );
}
