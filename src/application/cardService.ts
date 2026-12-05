import type {
  Card,
  CardPayment,
  Installment,
  InstallmentPlan,
  Meta,
  Nature,
  State,
  Statement,
} from '../domain/models';
import type { UnitOfWork } from './ports';
import { metadata } from './seed';
import { actualDate, allowDate, audit, post } from './services';
import { ensure } from '../domain/errors';
import { cents, positive, sum } from '../domain/money';
import { balance } from '../domain/ledger';
import { currentStatements, monthDate, splitInstallments } from '../domain/cards';
import { validDate } from '../domain/dates';

export type CardConfig = Pick<
  Card,
  'limitCents' | 'closingDay' | 'dueDay' | 'last4' | 'color' | 'annualRate' | 'aliases' | 'status'
> & { name: string; institution: string };
export interface OpeningInput {
  date: string;
  totalDebtCents?: number;
  billedCents?: number;
  unbilledCents?: number;
  futureCents?: number;
  reportedAvailableCents?: number;
  creditCents?: number;
}
export type StatementInput = Omit<Statement, keyof Meta | 'rootId' | 'supersedesId' | 'version'>;
export interface PlanInput {
  cardId: string;
  amountCents: number;
  date: string;
  count: number;
  firstDueDate: string;
  categoryId: string;
  description?: string;
  merchant?: string;
  postingDate?: string;
  nature?: Nature;
}
export interface ExistingPlanInput extends PlanInput {
  firstSequence: number;
  billedBefore: number;
  paidBefore?: number;
  currentBilled: boolean;
  trackedCents: number;
}
export type PaymentInput = Pick<
  CardPayment,
  | 'cardId'
  | 'sourceId'
  | 'amountCents'
  | 'date'
  | 'description'
  | 'statementRootId'
  | 'qualifyingCents'
> & { pending: boolean };
export type ScheduleRow = Pick<Installment, 'id' | 'amountCents' | 'dueDate'>;
function getCard(s: State, id: string) {
  const c = s.cards.find((c) => c.id === id);
  ensure(c, 'CARD', 'No se encontró la tarjeta.');
  return c;
}
function financialAccount(s: State, id: string, date: string, reconciliation = false) {
  const a = s.accounts.find((a) => a.id === id);
  ensure(
    a?.confirmed && (a.type === 'liability' || !a.archived),
    'ACCOUNT',
    'La cuenta debe estar confirmada y disponible.',
  );
  allowDate(s, a, date, reconciliation);
  return a;
}
function category(s: State, id: string, direction = 'expense') {
  const c = s.categories.find((c) => c.id === id && c.direction === direction && !c.archived);
  ensure(c, 'CATEGORY', 'Selecciona una categoría válida.');
  return c;
}
function touch(entity: Meta) {
  entity.revision++;
  entity.updatedAt = new Date().toISOString();
}
function opening(s: State, card: Card, input: OpeningInput) {
  const a = s.accounts.find((a) => a.id === card.accountId)!;
  ensure(
    !a.confirmed,
    'OPENING',
    'El saldo inicial ya fue confirmado. Usa una conciliación para corregirlo.',
  );
  actualDate(input.date);
  for (const v of [
    input.totalDebtCents,
    input.billedCents,
    input.unbilledCents,
    input.futureCents,
    input.creditCents,
  ])
    if (v !== undefined)
      ensure(cents(v) >= 0, 'AMOUNT', 'Los componentes deben ser cero o positivos.');
  card.openingBilledCents = input.billedCents;
  card.openingUnbilledCents = input.unbilledCents;
  card.openingFutureCents = input.futureCents;
  card.reportedAvailableCents = input.reportedAvailableCents;
  card.reportedAt = input.reportedAvailableCents === undefined ? undefined : input.date;
  if (input.totalDebtCents === undefined) {
    ensure(!input.creditCents, 'OPENING', 'Confirma la deuda total, incluso si es cero.');
    return;
  }
  if ([input.billedCents, input.unbilledCents, input.futureCents].every((v) => v !== undefined))
    ensure(
      sum([input.billedCents!, input.unbilledCents!, input.futureCents!]) === input.totalDebtCents,
      'OPENING',
      'La deuda total no coincide con facturado + compras sin facturar + MSI futuros.',
    );
  ensure(
    !input.creditCents || input.totalDebtCents === 0,
    'OPENING',
    'No combines deuda inicial con saldo a favor.',
  );
  const signed = sum([input.creditCents ?? 0, -input.totalDebtCents]);
  a.confirmed = true;
  a.openingDate = input.date;
  post(s, 'opening', input.date, `opening:${a.id}`, [
    [a.id, signed],
    [s.accounts.find((a) => a.subtype === 'opening')!.id, -signed],
  ]);
}
function saveStatement(s: State, input: StatementInput, key: string, replaces?: string) {
  const c = getCard(s, input.cardId);
  const a = s.accounts.find((a) => a.id === c.accountId)!;
  actualDate(input.closingDate);
  validDate(input.dueDate);
  ensure(
    !s.statements.some((st) => st.id === key),
    'DUPLICATE',
    'Este estado de cuenta ya fue guardado.',
  );
  const old = replaces ? currentStatements(s, c.id).find((st) => st.id === replaces) : undefined;
  ensure(
    !replaces || old,
    'STALE',
    'El estado de cuenta ya fue corregido. Abre su versión vigente.',
  );
  ensure(
    !currentStatements(s, c.id).some(
      (st) => st.id !== old?.id && st.closingDate === input.closingDate,
    ),
    'DUPLICATE',
    'Ya existe un estado para ese corte. Corrige la versión existente.',
  );
  ensure(
    !input.settledBeforeTrackingCents || (a.openingDate && input.closingDate <= a.openingDate),
    'STATEMENT',
    'Los pagos previos sin asiento solo se admiten en el estado inicial. Registra los pagos posteriores desde Pagar.',
  );
  const st: Statement = {
    ...metadata(s.profile.id),
    ...input,
    id: key,
    rootId: old?.rootId ?? key,
    version: old ? old.version + 1 : 1,
    ...(old ? { supersedesId: old.id } : {}),
  };
  s.statements.push(st);
  audit(s, st.id, old ? 'update' : 'create', old ? JSON.stringify(old) : undefined);
  return st.id;
}
function addPlan(
  s: State,
  input: PlanInput,
  purchaseJournalId: string | undefined,
  existing?: ExistingPlanInput,
  key?: string,
) {
  ensure(!key || !s.plans.some((p) => p.id === key), 'DUPLICATE', 'Este plan ya fue registrado.');
  const card = getCard(s, input.cardId);
  const a = s.accounts.find((a) => a.id === card.accountId)!;
  ensure(a.confirmed, 'MSI', 'Confirma primero el saldo inicial.');
  category(s, input.categoryId);
  const standard = splitInstallments(input.amountCents, input.count);
  validDate(input.firstDueDate);
  let amounts = standard;
  let first = 1;
  if (existing) {
    ensure(
      input.date <= a.openingDate! &&
        existing.firstSequence >= 1 &&
        existing.firstSequence <= input.count,
      'MSI',
      'Revisa fecha y número de la primera cuota pendiente.',
    );
    ensure(
      existing.billedBefore <= input.count &&
        (existing.currentBilled
          ? existing.billedBefore >= existing.firstSequence
          : existing.billedBefore === existing.firstSequence - 1),
      'MSI',
      'Las cuotas ya facturadas deben coincidir con la primera cuota pendiente y su estado.',
    );
    positive(existing.trackedCents);
    ensure(
      existing.trackedCents <= input.amountCents,
      'MSI',
      'El pendiente excede la compra original.',
    );
    first = existing.firstSequence;
    const remainingCount = input.count - first + 1;
    amounts =
      remainingCount === 1
        ? [existing.trackedCents]
        : splitInstallments(existing.trackedCents, remainingCount);
  }
  const p: InstallmentPlan = {
    ...metadata(s.profile.id),
    cardId: card.id,
    originalCents: input.amountCents,
    originalDate: input.date,
    totalCount: input.count,
    categoryId: input.categoryId,
    trackedCents: existing?.trackedCents ?? input.amountCents,
    billedBefore: existing?.billedBefore ?? 0,
    ...(existing?.paidBefore !== undefined ? { paidBefore: existing.paidBefore } : {}),
    ...(purchaseJournalId
      ? { purchaseJournalId }
      : {
          openingFutureIncludedCents: sum(
            amounts.slice(existing?.currentBilled ? existing.billedBefore - first + 1 : 0),
          ),
        }),
    ...(input.description ? { description: input.description } : {}),
  };
  if (key) p.id = key;
  if (!purchaseJournalId)
    ensure(
      card.openingFutureCents !== undefined,
      'MSI',
      'Declara el saldo MSI futuro de apertura antes de agregar planes existentes.',
    );
  s.plans.push(p);
  amounts.forEach((amountCents, index) =>
    s.installments.push({
      ...metadata(s.profile.id),
      planId: p.id,
      sequence: first + index,
      amountCents,
      dueDate: monthDate(input.firstDueDate, index),
      billed: !!existing?.currentBilled && first + index <= existing.billedBefore,
      paidCents: 0,
    }),
  );
  audit(s, p.id, 'create');
  return p.id;
}
function allocate(s: State, journalId: string, rootId: string, amount: number) {
  positive(amount);
  s.statementAllocations.push({
    ...metadata(s.profile.id),
    journalId,
    statementRootId: rootId,
    amountCents: amount,
  });
}
function confirmPayment(s: State, p: CardPayment) {
  ensure(p.status === 'pending', 'DUPLICATE', 'Este pago ya fue confirmado o cancelado.');
  const card = getCard(s, p.cardId);
  financialAccount(s, card.accountId, p.date);
  const source = financialAccount(s, p.sourceId, p.date);
  ensure(source.type === 'asset', 'PAYMENT', 'El origen debe ser una cuenta de activo.');
  const j = post(
    s,
    'card-payment',
    p.date,
    `payment:${p.id}`,
    [
      [source.id, -p.amountCents],
      [card.accountId, p.amountCents],
    ],
    { description: p.description, postingDate: p.date },
  );
  p.status = 'confirmed';
  p.journalId = j.id;
  touch(p);
  if (p.qualifyingCents > 0) {
    ensure(p.statementRootId, 'PAYMENT', 'Selecciona el estado de cuenta para asignar el pago.');
    allocate(s, j.id, p.statementRootId, p.qualifyingCents);
  }
  audit(s, p.id, 'update');
}
function changeSchedule(s: State, planId: string, rows: ScheduleRow[], reason: string) {
  ensure(reason.trim(), 'REASON', 'Describe el motivo de la corrección del calendario.');
  const old = s.installments.filter((i) => i.planId === planId);
  ensure(
    rows.length === old.length &&
      new Set(rows.map((r) => r.id)).size === old.length &&
      rows.every((r) => old.some((i) => i.id === r.id)),
    'MSI',
    'Conserva todas las cuotas y sus identificadores.',
  );
  const p = s.plans.find((p) => p.id === planId)!;
  audit(s, p.id, 'update', JSON.stringify({ reason, schedule: old }));
  for (const row of rows) {
    const i = old.find((i) => i.id === row.id)!;
    ensure(
      row.amountCents >= i.paidCents || s.planRefunds.some((r) => r.planId === planId),
      'MSI',
      'Una cuota no puede quedar por debajo de lo pagado.',
    );
    Object.assign(i, row);
    touch(i);
  }
  touch(p);
}
export class CardService {
  constructor(private readonly repository: UnitOfWork) {}
  create(
    config: CardConfig,
    initial: OpeningInput,
    key: string,
    statement?: Omit<StatementInput, 'cardId'>,
    existingPlans: Omit<ExistingPlanInput, 'cardId'>[] = [],
  ) {
    return this.repository.run((s) => {
      ensure(!s.cards.some((c) => c.id === key), 'DUPLICATE', 'Esta tarjeta ya fue creada.');
      const a = {
        ...metadata(s.profile.id),
        name: config.name.trim(),
        institution: config.institution.trim(),
        type: 'liability' as const,
        subtype: 'card' as const,
        confirmed: false,
        archived: config.status === 'archived',
      };
      s.accounts.push(a);
      const { name: _name, institution: _institution, ...fields } = config;
      void _name;
      void _institution;
      const card: Card = { ...metadata(s.profile.id), ...fields, id: key, accountId: a.id };
      s.cards.push(card);
      opening(s, card, initial);
      audit(s, card.id, 'create');
      audit(s, a.id, 'create');
      if (statement) saveStatement(s, { ...statement, cardId: card.id }, crypto.randomUUID());
      for (const plan of existingPlans)
        addPlan(s, { ...plan, cardId: card.id }, undefined, { ...plan, cardId: card.id });
      return card.id;
    });
  }
  initialize(cardId: string, input: OpeningInput) {
    return this.repository.run((s) => {
      const c = getCard(s, cardId);
      opening(s, c, input);
      touch(c);
      audit(s, c.id, 'update');
    });
  }
  openingDetails(
    cardId: string,
    billedCents: number | undefined,
    unbilledCents: number | undefined,
    futureCents: number | undefined,
    reason: string,
  ) {
    return this.repository.run((s) => {
      const c = getCard(s, cardId);
      ensure(reason.trim(), 'REASON', 'Describe por qué corriges el desglose inicial.');
      audit(s, c.id, 'update', JSON.stringify({ reason, card: c }));
      c.openingBilledCents = billedCents;
      c.openingUnbilledCents = unbilledCents;
      c.openingFutureCents = futureCents;
      touch(c);
    });
  }
  configure(cardId: string, config: CardConfig) {
    return this.repository.run((s) => {
      const c = getCard(s, cardId);
      const a = s.accounts.find((a) => a.id === c.accountId)!;
      audit(s, c.id, 'update', JSON.stringify({ card: c, account: a }));
      const { name, institution, ...fields } = config;
      Object.assign(c, fields);
      a.name = name.trim();
      a.institution = institution.trim();
      a.archived = c.status === 'archived';
      touch(a);
      touch(c);
    });
  }
  statement(input: StatementInput, key: string, replaces?: string) {
    return this.repository.run((s) => saveStatement(s, input, key, replaces));
  }
  payment(input: PaymentInput, key: string) {
    return this.repository.run((s) => {
      ensure(
        !s.cardPayments.some((p) => p.idempotencyKey === key),
        'DUPLICATE',
        'Este pago ya fue registrado.',
      );
      positive(input.amountCents);
      validDate(input.date);
      const { pending, ...fields } = input;
      const p: CardPayment = {
        ...metadata(s.profile.id),
        ...fields,
        status: 'pending',
        idempotencyKey: key,
      };
      s.cardPayments.push(p);
      audit(s, p.id, 'create');
      if (!pending) confirmPayment(s, p);
      return p.id;
    });
  }
  confirmPayment(id: string) {
    return this.repository.run((s) => {
      const p = s.cardPayments.find((p) => p.id === id);
      ensure(p, 'PAYMENT', 'No se encontró el pago.');
      confirmPayment(s, p);
    });
  }
  cancelPayment(id: string) {
    return this.repository.run((s) => {
      const p = s.cardPayments.find((p) => p.id === id);
      ensure(p?.status === 'pending', 'PAYMENT', 'Solo puedes cancelar pagos pendientes.');
      p.status = 'cancelled';
      touch(p);
      audit(s, p.id, 'update');
    });
  }
  allocateStatement(journalId: string, rootId: string, amount: number) {
    return this.repository.run((s) => {
      allocate(s, journalId, rootId, amount);
      audit(s, journalId, 'update');
    });
  }
  purchaseMSI(input: PlanInput, key: string) {
    return this.repository.run((s) => {
      const card = getCard(s, input.cardId);
      ensure(card.status === 'active', 'BLOCKED', 'La tarjeta no permite compras nuevas.');
      financialAccount(s, card.accountId, input.date);
      positive(input.amountCents);
      const c = category(s, input.categoryId);
      const postingDate = input.postingDate || input.date;
      actualDate(postingDate);
      ensure(
        postingDate >= input.date,
        'DATE',
        'La contabilización no puede ser anterior a la compra.',
      );
      const j = post(
        s,
        'expense',
        input.date,
        key,
        [
          [c.ledgerAccountId, input.amountCents],
          [card.accountId, -input.amountCents],
        ],
        {
          categoryId: c.id,
          description: input.description,
          merchant: input.merchant,
          postingDate,
          nature: input.nature,
        },
      );
      return addPlan(s, input, j.id);
    });
  }
  existingPlan(input: ExistingPlanInput, key: string = crypto.randomUUID()) {
    return this.repository.run((s) => addPlan(s, input, undefined, input, key));
  }
  bill(installmentId: string, statementRootId?: string) {
    return this.repository.run((s) => {
      const i = s.installments.find((i) => i.id === installmentId);
      ensure(i && !i.billed, 'MSI', 'La cuota ya fue facturada o no existe.');
      i.billed = true;
      i.statementRootId = statementRootId;
      touch(i);
      audit(s, i.id, 'update');
    });
  }
  allocateInstallment(installmentId: string, journalId: string, amount: number) {
    return this.repository.run((s) => {
      positive(amount);
      const i = s.installments.find((i) => i.id === installmentId);
      ensure(i?.billed, 'MSI', 'Primero confirma que la cuota está facturada.');
      ensure(
        sum([i.paidCents, amount]) <= i.amountCents,
        'MSI',
        'El importe excede el saldo de la cuota.',
      );
      i.paidCents = sum([i.paidCents, amount]);
      s.installmentPayments.push({
        ...metadata(s.profile.id),
        installmentId,
        journalId,
        amountCents: amount,
      });
      touch(i);
      audit(s, i.id, 'update');
    });
  }
  schedule(planId: string, rows: ScheduleRow[], reason: string) {
    return this.repository.run((s) => changeSchedule(s, planId, rows, reason));
  }
  credit(input: CreditInput, key: string) {
    return this.repository.run((s) => recordCredit(s, input, key));
  }
  report(cardId: string, available: number | undefined, pending: number | undefined, date: string) {
    return this.repository.run((s) => {
      actualDate(date);
      const c = getCard(s, cardId);
      audit(s, c.id, 'update', JSON.stringify(c));
      c.reportedAvailableCents = available;
      c.pendingAuthorizationsCents = pending;
      c.reportedAt = date;
      touch(c);
    });
  }
  reconcile(
    cardId: string,
    date: string,
    observedDebt: number,
    expectedSigned: number,
    reason: string,
    key: string,
  ) {
    return this.repository.run((s) => {
      const c = getCard(s, cardId);
      financialAccount(s, c.accountId, date, true);
      cents(observedDebt);
      const expected = balance(s, c.accountId, date);
      ensure(
        expected === expectedSigned,
        'STALE',
        'El saldo cambió. Revisa nuevamente la diferencia.',
      );
      const observed = -observedDebt;
      const delta = sum([observed, -expected]);
      const j = post(
        s,
        'reconciliation',
        date,
        key,
        [
          [c.accountId, delta],
          [s.accounts.find((a) => a.subtype === 'adjustment')!.id, -delta],
        ],
        { postingDate: date },
      );
      const r = {
        ...metadata(s.profile.id),
        accountId: c.accountId,
        asOfDate: date,
        expectedCents: expected,
        observedCents: observed,
        adjustmentJournalId: j.id,
        reason,
      };
      s.reconciliations.push(r);
      audit(s, r.id, 'create');
    });
  }
  charge(
    cardId: string,
    amount: number,
    categoryId: string,
    date: string,
    description: string,
    key: string,
  ) {
    return this.repository.run((s) => {
      const c = getCard(s, cardId);
      financialAccount(s, c.accountId, date);
      const cat = category(s, categoryId);
      positive(amount);
      return post(
        s,
        'expense',
        date,
        key,
        [
          [cat.ledgerAccountId, amount],
          [c.accountId, -amount],
        ],
        { categoryId, description, postingDate: date },
      ).id;
    });
  }
}

export type CreditInput = {
  cardId?: string;
  destinationId?: string;
  kind: 'refund' | 'cashback';
  amountCents: number;
  categoryId: string;
  date: string;
  description?: string;
  originalId?: string;
  planId?: string;
  schedule?: ScheduleRow[];
  reason?: string;
  statementRootId?: string;
  qualifyingCents?: number;
};
export function recordCredit(s: State, input: CreditInput, key: string) {
  const c = input.cardId ? getCard(s, input.cardId) : undefined;
  const destination = c?.accountId ?? input.destinationId ?? '';
  const target = financialAccount(s, destination, input.date);
  ensure(
    ['asset', 'liability'].includes(target.type),
    'ACCOUNT',
    'Selecciona una cuenta o tarjeta.',
  );
  positive(input.amountCents);
  const cat = category(s, input.categoryId, input.kind === 'refund' ? 'expense' : 'income');
  const p = input.planId
    ? s.plans.find((p) => p.id === input.planId && p.cardId === c?.id)
    : s.plans.find((p) => p.purchaseJournalId === input.originalId && input.originalId);
  ensure(!input.planId || p, 'MSI', 'No se encontró el plan.');
  const j = post(
    s,
    input.kind,
    input.date,
    key,
    [
      [destination, input.amountCents],
      [cat.ledgerAccountId, -input.amountCents],
    ],
    {
      categoryId: cat.id,
      description: input.description,
      ...(input.originalId ? { refundOf: input.originalId } : {}),
      postingDate: input.date,
    },
  );
  if (p) {
    ensure(
      input.kind === 'refund' && input.schedule && input.reason && cat.id === p.categoryId,
      'MSI',
      'La devolución MSI requiere calendario corregido y motivo.',
    );
    s.planRefunds.push({
      ...metadata(s.profile.id),
      planId: p.id,
      journalId: j.id,
      amountCents: input.amountCents,
    });
    changeSchedule(s, p.id, input.schedule, input.reason);
  }
  if (input.qualifyingCents) {
    ensure(
      input.statementRootId,
      'STATEMENT',
      'Selecciona un estado para el crédito confirmado por el banco.',
    );
    allocate(s, j.id, input.statementRootId, input.qualifyingCents);
  }
  return j.id;
}
