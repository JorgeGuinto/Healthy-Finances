import { refundSource } from '../domain/refundSource';
import type { State, Recurring, PersonalDebt, RefundRequest, RefundStatus } from '../domain/models';
import type { UnitOfWork } from './ports';
import { metadata } from './seed';
import { actualDate, allowDate, audit, post, recordMovement, type MovementInput } from './services';
import { recordCredit, type CreditInput } from './cardService';
import { ensure } from '../domain/errors';
import { cents, positive, sum } from '../domain/money';
import { validDate } from '../domain/dates';
import { debtRemaining, occurrenceDate } from '../domain/obligations';

export type RecurringInput = Pick<
  Recurring,
  | 'name'
  | 'categoryId'
  | 'description'
  | 'amountCents'
  | 'variable'
  | 'frequency'
  | 'customDays'
  | 'startDate'
  | 'anchorDate'
  | 'endDate'
  | 'accountId'
  | 'reminder'
>;
export type Share = { person?: string; amountCents: number };
export interface DebtInput {
  person?: string;
  direction: 'receivable' | 'payable';
  amountCents: number;
  date: string;
  dueDate?: string;
  description?: string;
  notes?: string;
  accountId: string;
  linkedJournalId?: string;
}
export type RefundInput = Pick<
  RefundRequest,
  | 'originalId'
  | 'merchant'
  | 'expectedCents'
  | 'destinationId'
  | 'requestDate'
  | 'resolutionDate'
  | 'notes'
>;
const clean = (s?: string) => s?.trim() || undefined;
function touch(s: State, entity: { id: string; updatedAt: string; revision: number }) {
  audit(s, entity.id, 'update', JSON.stringify(entity));
  entity.updatedAt = new Date().toISOString();
  entity.revision++;
}
function activeAccount(s: State, id: string, date: string, card = false) {
  const a = s.accounts.find((a) => a.id === id);
  ensure(
    a?.confirmed &&
      !a.archived &&
      (a.type === 'asset' ||
        (card && s.cards.some((c) => c.accountId === id && c.status === 'active'))),
    'ACCOUNT',
    'Selecciona una cuenta activa compatible.',
  );
  allowDate(s, a, date);
  return a;
}
function newDebt(
  s: State,
  input: Omit<DebtInput, 'accountId'>,
  origin: PersonalDebt['origin'],
  key: string,
) {
  positive(input.amountCents);
  actualDate(input.date);
  if (input.dueDate) {
    validDate(input.dueDate);
    ensure(input.dueDate >= input.date, 'DATE', 'El vencimiento no puede preceder al origen.');
  }
  ensure(!s.debts.some((d) => d.id === key), 'DUPLICATE', 'La deuda ya fue registrada.');
  const a = {
    ...metadata(s.profile.id),
    name: clean(input.person) ?? 'Persona sin identificar',
    type: input.direction,
    subtype: 'personal' as const,
    confirmed: true,
    archived: false,
    openingDate: input.date,
  };
  s.accounts.push(a);
  const d: PersonalDebt = {
    ...metadata(s.profile.id),
    id: key,
    accountId: a.id,
    person: clean(input.person),
    direction: input.direction,
    origin,
    originalCents: input.amountCents,
    date: input.date,
    dueDate: input.dueDate,
    description: clean(input.description),
    notes: clean(input.notes),
    originJournalId: '',
    linkedJournalId: input.linkedJournalId,
    cancelled: false,
  };
  s.debts.push(d);
  audit(s, a.id, 'create');
  audit(s, d.id, 'create');
  return d;
}
function generate(s: State, t: Recurring, through: string) {
  validDate(through);
  if (t.status !== 'active') return;
  let count = 0;
  while (true) {
    const date = occurrenceDate(t, t.nextIndex);
    if (date > through || (t.endDate && date > t.endDate)) break;
    ensure(++count <= 500, 'HORIZON', 'Genera como máximo 500 ocurrencias por operación.');
    if (!s.occurrences.some((o) => o.templateId === t.id && o.scheduledDate === date)) {
      const o = {
        ...metadata(s.profile.id),
        templateId: t.id,
        scheduledDate: date,
        dueDate: date,
        amountCents: t.amountCents,
        accountId: t.accountId,
        categoryId: t.categoryId,
        name: t.name,
        variable: t.variable,
        status: 'planned' as const,
      };
      s.occurrences.push(o);
      audit(s, o.id, 'create');
    }
    t.nextIndex++;
  }
}
function shareExisting(
  s: State,
  journalId: string,
  personalCents: number,
  shares: Share[],
  date: string,
  key: string,
) {
  cents(personalCents);
  actualDate(date);
  const original = s.journals.find((j) => j.id === journalId && j.kind === 'expense');
  ensure(
    original &&
      original.effectiveDate <= date &&
      !s.sharedPurchases.some((p) => p.journalId === journalId) &&
      !s.plans.some((p) => p.purchaseJournalId === journalId) &&
      !s.journals.some((j) => j.refundOf === journalId || j.reversalOf === journalId) &&
      !s.refundRequests.some((r) => r.originalId === journalId) &&
      !s.debts.some((d) => d.linkedJournalId === journalId),
    'SPLIT',
    'Selecciona un gasto sin MSI, divisiones, devoluciones o reversiones.',
  );
  const source = s.postings.find((p) => p.journalId === journalId && p.signedCents < 0)!;
  const cat = s.categories.find((c) => c.id === original.categoryId)!;
  ensure(
    personalCents >= 0 &&
      shares.length > 0 &&
      shares.length <= 50 &&
      sum([personalCents, ...shares.map((x) => positive(x.amountCents))]) === -source.signedCents,
    'SPLIT',
    'La parte personal y recuperable deben sumar exactamente la compra.',
  );
  const debtIds = shares.map((share, index) => {
    const d = newDebt(
      s,
      {
        ...share,
        direction: 'receivable',
        date,
        linkedJournalId: journalId,
        description: original.description,
      },
      'shared',
      crypto.randomUUID(),
    );
    d.originJournalId = post(
      s,
      'reclassify',
      date,
      `${key}:${index}`,
      [
        [d.accountId, share.amountCents],
        [cat.ledgerAccountId, -share.amountCents],
      ],
      { categoryId: cat.id, postingDate: date },
    ).id;
    return d.id;
  });
  const p = {
    ...metadata(s.profile.id),
    journalId,
    personalCents,
    totalCents: -source.signedCents,
    debtIds,
  };
  s.sharedPurchases.push(p);
  audit(s, p.id, 'create');
  return p.id;
}
export class ObligationService {
  constructor(private readonly repository: UnitOfWork) {}
  recurring(input: RecurringInput, key: string, through: string, editingId?: string) {
    return this.repository.run((s) => {
      const old = editingId ? s.recurring.find((t) => t.id === editingId) : undefined;
      ensure(!editingId || old, 'RECURRENCE', 'No se encontró la obligación.');
      ensure(
        old || !s.recurring.some((t) => t.id === key),
        'DUPLICATE',
        'La obligación ya existe.',
      );
      positive(input.amountCents);
      validDate(input.startDate);
      validDate(input.anchorDate);
      if (old) {
        touch(s, old);
        const changed =
          old.anchorDate !== input.anchorDate ||
          old.frequency !== input.frequency ||
          old.customDays !== input.customDays;
        Object.assign(old, input, {
          name: input.name.trim(),
          description: clean(input.description),
        });
        // Existing occurrences are snapshots. Edits affect ungenerated dates only.
        if (changed) old.nextIndex = 0;
        generate(s, old, through);
        return old.id;
      }
      const t: Recurring = {
        ...metadata(s.profile.id),
        ...input,
        id: key,
        name: input.name.trim(),
        description: clean(input.description),
        nextIndex: 0,
        status: 'active',
      };
      s.recurring.push(t);
      audit(s, t.id, 'create');
      generate(s, t, through);
      return t.id;
    });
  }
  generate(through: string) {
    return this.repository.run((s) => {
      for (const t of s.recurring) {
        touch(s, t);
        generate(s, t, through);
      }
    });
  }
  recurringStatus(id: string, status: Recurring['status']) {
    return this.repository.run((s) => {
      const t = s.recurring.find((t) => t.id === id);
      ensure(t, 'RECURRENCE', 'No se encontró la obligación.');
      touch(s, t);
      t.status = status;
    });
  }
  occurrence(id: string, action: 'skip' | 'reschedule', date?: string, note?: string) {
    return this.repository.run((s) => {
      const o = s.occurrences.find((o) => o.id === id);
      ensure(o?.status === 'planned', 'OCCURRENCE', 'La ocurrencia ya fue resuelta.');
      touch(s, o);
      if (action === 'skip') o.status = 'skipped';
      else {
        validDate(date!);
        o.dueDate = date!;
      }
      o.note = clean(note);
    });
  }
  confirmOccurrence(
    id: string,
    input: { amountCents: number; date: string; accountId: string; existingId?: string },
    key: string,
  ) {
    return this.repository.run((s) => {
      const o = s.occurrences.find((o) => o.id === id);
      ensure(o?.status === 'planned', 'DUPLICATE', 'La ocurrencia ya fue pagada u omitida.');
      let j = input.existingId ? s.journals.find((j) => j.id === input.existingId) : undefined;
      if (input.existingId) {
        ensure(
          j?.kind === 'expense' &&
            j.categoryId === o.categoryId &&
            !s.plans.some((p) => p.purchaseJournalId === j?.id) &&
            !s.sharedPurchases.some((p) => p.journalId === j?.id),
          'LINK',
          'Selecciona un gasto simple de la misma categoría.',
        );
        const line = s.postings.find((p) => p.journalId === j!.id && p.signedCents < 0)!;
        input = {
          ...input,
          amountCents: -line.signedCents,
          accountId: line.accountId,
          date: j.effectiveDate,
        };
      } else {
        const id = recordMovement(s, {
          kind: 'expense',
          amountCents: input.amountCents,
          accountId: input.accountId,
          categoryId: o.categoryId,
          date: input.date,
          description: o.name,
          key,
        });
        j = s.journals.find((j) => j.id === id)!;
      }
      ensure(
        !s.occurrences.some((x) => x.journalId === j?.id),
        'DUPLICATE',
        'El movimiento ya está vinculado.',
      );
      touch(s, o);
      o.status = 'paid';
      o.journalId = j!.id;
      o.accountId = input.accountId;
      o.amountCents = input.amountCents;
      return j!.id;
    });
  }
  loan(input: DebtInput, key: string) {
    return this.repository.run((s) => {
      const d = newDebt(s, input, input.linkedJournalId ? 'existing' : 'loan', key);
      const sign = input.direction === 'receivable' ? 1 : -1;
      if (input.linkedJournalId) {
        const original = s.journals.find((j) => j.id === input.linkedJournalId);
        ensure(
          original?.kind === (sign === 1 ? 'expense' : 'income') &&
            !s.debts.some((x) => x.id !== d.id && x.linkedJournalId === original.id) &&
            !s.sharedPurchases.some((p) => p.journalId === original.id) &&
            !s.plans.some((p) => p.purchaseJournalId === original.id),
          'LINK',
          'El movimiento no es compatible o ya está vinculado.',
        );
        const cat = s.categories.find((c) => c.id === original.categoryId)!;
        d.originJournalId = post(
          s,
          'reclassify',
          input.date,
          key,
          [
            [d.accountId, sign * input.amountCents],
            [cat.ledgerAccountId, -sign * input.amountCents],
          ],
          { categoryId: cat.id, postingDate: input.date },
        ).id;
      } else {
        const a = activeAccount(s, input.accountId, input.date);
        d.originJournalId = post(
          s,
          'loan',
          input.date,
          key,
          [
            [d.accountId, sign * input.amountCents],
            [a.id, -sign * input.amountCents],
          ],
          { description: clean(input.description), postingDate: input.date },
        ).id;
      }
      return d.id;
    });
  }
  editDebt(
    id: string,
    person: string | undefined,
    dueDate: string | undefined,
    description: string | undefined,
    notes: string | undefined,
  ) {
    return this.repository.run((s) => {
      const d = s.debts.find((d) => d.id === id);
      ensure(d, 'DEBT', 'No se encontró la deuda.');
      touch(s, d);
      Object.assign(d, {
        person: clean(person),
        dueDate,
        description: clean(description),
        notes: clean(notes),
      });
    });
  }
  settle(id: string, amount: number, accountId: string, date: string, key: string) {
    return this.repository.run((s) => {
      const d = s.debts.find((d) => d.id === id);
      ensure(d && !d.cancelled, 'DEBT', 'La deuda no está disponible.');
      positive(amount);
      actualDate(date);
      ensure(
        date >= d.date && amount <= debtRemaining(s, d),
        'AMOUNT',
        'El abono excede el pendiente o precede al origen.',
      );
      const a = activeAccount(s, accountId, date);
      const sign = d.direction === 'receivable' ? 1 : -1;
      const j = post(
        s,
        'settlement',
        date,
        key,
        [
          [a.id, sign * amount],
          [d.accountId, -sign * amount],
        ],
        { postingDate: date },
      );
      const p = {
        ...metadata(s.profile.id),
        debtId: d.id,
        journalId: j.id,
        amountCents: amount,
        date,
      };
      s.settlements.push(p);
      audit(s, p.id, 'create');
      return j.id;
    });
  }
  cancelDebt(id: string, date: string, reason: string, key: string) {
    return this.repository.run((s) => {
      const d = s.debts.find((d) => d.id === id);
      ensure(
        d && !d.cancelled && debtRemaining(s, d) > 0 && reason.trim(),
        'DEBT',
        'Selecciona una deuda pendiente e indica el motivo del ajuste.',
      );
      actualDate(date);
      ensure(
        date >= d.date && s.settlements.filter((p) => p.debtId === id).every((p) => p.date <= date),
        'DATE',
        'La cancelación no puede preceder a sus abonos.',
      );
      touch(s, d);
      const signed = (d.direction === 'receivable' ? 1 : -1) * debtRemaining(s, d);
      d.cancellationJournalId = post(
        s,
        'debt-cancel',
        date,
        key,
        [
          [d.accountId, -signed],
          [s.accounts.find((a) => a.subtype === 'adjustment')!.id, signed],
        ],
        { description: reason, postingDate: date },
      ).id;
      d.cancelled = true;
    });
  }
  shared(input: MovementInput, personalCents: number, shares: Share[]) {
    return this.repository.run((s) => {
      ensure(input.kind === 'expense', 'SPLIT', 'Solo se dividen gastos.');
      const id = recordMovement(s, input);
      shareExisting(s, id, personalCents, shares, input.date, `${input.key}:split`);
      return id;
    });
  }
  convertShared(
    journalId: string,
    personalCents: number,
    shares: Share[],
    date: string,
    key: string,
  ) {
    return this.repository.run((s) =>
      shareExisting(s, journalId, personalCents, shares, date, key),
    );
  }
  refundRequest(input: RefundInput, key: string) {
    return this.repository.run((s) => {
      ensure(!s.refundRequests.some((r) => r.id === key), 'DUPLICATE', 'La solicitud ya existe.');
      ensure(
        !s.sharedPurchases.some((p) => p.journalId === input.originalId) &&
          !s.debts.some((d) => d.linkedJournalId === input.originalId) &&
          !s.journals.some((j) => j.reversalOf === input.originalId),
        'REFUND',
        'La compra está dividida, reclasificada o revertida.',
      );
      const r: RefundRequest = {
        ...metadata(s.profile.id),
        ...input,
        id: key,
        status: 'planned',
        history: [{ status: 'planned', at: new Date().toISOString() }],
      };
      s.refundRequests.push(r);
      audit(s, r.id, 'create');
      return r.id;
    });
  }
  editRefund(id: string, input: RefundInput) {
    return this.repository.run((s) => {
      const r = s.refundRequests.find((r) => r.id === id);
      ensure(
        r &&
          !['received', 'rejected', 'cancelled'].includes(r.status) &&
          !s.refundReceipts.some((x) => x.requestId === id),
        'REFUND',
        'Solo se editan solicitudes abiertas sin abonos recibidos.',
      );
      ensure(
        input.originalId === r.originalId,
        'REFUND',
        'La compra original no se puede cambiar.',
      );
      touch(s, r);
      Object.assign(r, input);
      r.history.push({
        status: r.status,
        at: new Date().toISOString(),
        note: 'Detalles de solicitud corregidos',
      });
    });
  }
  refundStatus(id: string, status: Exclude<RefundStatus, 'received'>, note?: string) {
    return this.repository.run((s) => {
      const r = s.refundRequests.find((r) => r.id === id);
      ensure(
        r && !['received', 'cancelled', 'rejected'].includes(r.status),
        'REFUND',
        'La solicitud ya está cerrada.',
      );
      ensure(status !== r.status, 'DUPLICATE', 'Ese estado ya está registrado.');
      touch(s, r);
      r.status = status;
      r.history.push({ status, at: new Date().toISOString(), note: clean(note) });
    });
  }
  receiveRefund(
    id: string,
    amount: number,
    date: string,
    key: string,
    existingId?: string,
    msi?: Pick<CreditInput, 'schedule' | 'reason'>,
  ) {
    return this.repository.run((s) => {
      const r = s.refundRequests.find((r) => r.id === id);
      ensure(
        r && !['received', 'cancelled', 'rejected'].includes(r.status),
        'REFUND',
        'La solicitud ya está cerrada.',
      );
      positive(amount);
      ensure(
        sum([
          amount,
          ...s.refundReceipts.filter((x) => x.requestId === id).map((x) => x.amountCents),
        ]) <= r.expectedCents,
        'REFUND',
        'El importe supera el pendiente de esta solicitud.',
      );
      const original = refundSource(s, r.originalId)!;
      let journalId = existingId;
      if (!journalId)
        journalId = recordCredit(
          s,
          {
            kind: 'refund',
            destinationId: r.destinationId,
            originalId: r.originalId,
            amountCents: amount,
            categoryId: original.categoryId!,
            date,
            ...msi,
          },
          key,
        );
      ensure(
        !s.refundReceipts.some((x) => x.journalId === journalId),
        'DUPLICATE',
        'Esta devolución ya fue vinculada.',
      );
      const receipt = { ...metadata(s.profile.id), requestId: id, journalId, amountCents: amount };
      s.refundReceipts.push(receipt);
      audit(s, receipt.id, 'create');
      touch(s, r);
      const received = sum(
        s.refundReceipts.filter((x) => x.requestId === id).map((x) => x.amountCents),
      );
      r.status = received === r.expectedCents ? 'received' : r.status;
      r.history.push({
        status: r.status,
        at: new Date().toISOString(),
        note: 'Recepción parcial o total confirmada',
      });
      return journalId;
    });
  }
}
