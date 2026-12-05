import { refundSource, refundSourceAmount } from './refundSource';
import { z } from 'zod';
import type { State } from './models';
import { ensure } from './errors';
import { validDate } from './dates';
import { sum } from './money';
import { cardSummary, currentStatements } from './cards';

const id = z.uuid();
const cents = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const signed = z.number().int().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER);
const date = z.string().refine((value) => {
  try {
    validDate(value);
    return true;
  } catch {
    return false;
  }
});
const meta = {
  id,
  profileId: id,
  schemaVersion: z.literal(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  revision: z.number().int().positive(),
};
const optionalCents = cents.optional();
export const cardSchemas = {
  cards: z.array(
    z.strictObject({
      ...meta,
      accountId: id,
      limitCents: optionalCents,
      closingDay: z.number().int().min(1).max(31).optional(),
      dueDay: z.number().int().min(1).max(31).optional(),
      last4: z
        .string()
        .regex(/^\d{4}$/)
        .optional(),
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      annualRate: z
        .string()
        .regex(/^\d{1,3}(\.\d{1,6})?$/)
        .optional(),
      aliases: z.array(z.string().min(1).max(100)),
      status: z.enum(['active', 'blocked', 'cancelled', 'archived']),
      openingBilledCents: optionalCents,
      openingUnbilledCents: optionalCents,
      openingFutureCents: optionalCents,
      reportedAvailableCents: signed.optional(),
      reportedAt: date.optional(),
      pendingAuthorizationsCents: optionalCents,
    }),
  ),
  statements: z.array(
    z.strictObject({
      ...meta,
      cardId: id,
      rootId: id,
      supersedesId: id.optional(),
      version: z.number().int().positive(),
      periodStart: date,
      closingDate: date,
      dueDate: date,
      balanceCents: cents,
      requiredCents: cents,
      minimumCents: cents,
      settledBeforeTrackingCents: optionalCents,
      regularCents: optionalCents,
      billedInstallmentsCents: optionalCents,
      futureCents: optionalCents,
      interestCents: optionalCents,
      feesCents: optionalCents,
      taxesCents: optionalCents,
      paymentsCents: optionalCents,
      refundsCents: optionalCents,
      reportedAvailableCents: signed.optional(),
      reportedDebtCents: optionalCents,
      remainingOverrideCents: optionalCents,
      overrideReason: z.string().min(1).max(500).optional(),
    }),
  ),
  statementAllocations: z.array(
    z.strictObject({ ...meta, statementRootId: id, journalId: id, amountCents: cents.positive() }),
  ),
  cardPayments: z.array(
    z.strictObject({
      ...meta,
      cardId: id,
      sourceId: id,
      amountCents: cents.positive(),
      date,
      description: z.string().max(500).optional(),
      status: z.enum(['pending', 'confirmed', 'cancelled']),
      journalId: id.optional(),
      idempotencyKey: z.string().min(1).max(150),
      statementRootId: id.optional(),
      qualifyingCents: cents,
    }),
  ),
  plans: z.array(
    z.strictObject({
      ...meta,
      cardId: id,
      purchaseJournalId: id.optional(),
      originalCents: cents.positive(),
      originalDate: date,
      totalCount: z.number().int().min(2).max(120),
      categoryId: id,
      trackedCents: cents.positive(),
      billedBefore: z.number().int().min(0).max(120),
      paidBefore: z.number().int().min(0).max(120).optional(),
      description: z.string().max(500).optional(),
      openingFutureIncludedCents: optionalCents,
    }),
  ),
  installments: z.array(
    z.strictObject({
      ...meta,
      planId: id,
      sequence: z.number().int().min(1).max(120),
      amountCents: cents,
      dueDate: date,
      billed: z.boolean(),
      statementRootId: id.optional(),
      paidCents: cents,
    }),
  ),
  installmentPayments: z.array(
    z.strictObject({ ...meta, installmentId: id, journalId: id, amountCents: cents.positive() }),
  ),
  planRefunds: z.array(
    z.strictObject({ ...meta, planId: id, journalId: id, amountCents: cents.positive() }),
  ),
};
export function validateCards(s: State) {
  const fail = (condition: unknown, message: string) =>
    ensure(condition, 'CARD_INTEGRITY', message);
  const card = (id: string) => s.cards.find((c) => c.id === id);
  const root = (id: string) => s.statements.find((st) => st.id === id && st.rootId === id);
  const creditLine = (journalId: string, cardId: string) =>
    s.postings.find((p) => p.journalId === journalId && p.accountId === card(cardId)?.accountId);
  fail(
    new Set(s.statementAllocations.map((a) => `${a.journalId}:${a.statementRootId}`)).size ===
      s.statementAllocations.length,
    'El crédito ya fue asignado a ese estado.',
  );
  fail(
    new Set(s.installmentPayments.map((a) => `${a.journalId}:${a.installmentId}`)).size ===
      s.installmentPayments.length,
    'El pago ya fue asignado a esa cuota.',
  );
  fail(
    new Set(s.cards.map((c) => c.accountId)).size === s.cards.length,
    'Una cuenta no puede tener dos tarjetas contables. Usa alias.',
  );
  for (const c of s.cards) {
    const a = s.accounts.find((a) => a.id === c.accountId);
    fail(
      a?.type === 'liability' && a.subtype === 'card' && a.archived === (c.status === 'archived'),
      'La tarjeta no coincide con su cuenta.',
    );
    const mapped = sum(
      s.plans
        .filter((p) => p.cardId === c.id && !p.purchaseJournalId)
        .map((p) => p.openingFutureIncludedCents ?? 0),
    );
    fail(
      c.openingFutureCents !== undefined ? mapped <= c.openingFutureCents : mapped === 0,
      'Los planes existentes exceden el saldo futuro declarado en la apertura.',
    );
    if (a?.confirmed) {
      const opening = s.postings.find(
        (p) =>
          p.accountId === a.id && s.journals.find((j) => j.id === p.journalId)?.kind === 'opening',
      )!;
      const debt = Math.max(0, -opening.signedCents);
      const parts = [c.openingBilledCents, c.openingUnbilledCents, c.openingFutureCents];
      const known = sum(parts.map((value) => value ?? 0));
      fail(
        known <= debt && (!parts.every((value) => value !== undefined) || known === debt),
        'El desglose inicial no coincide con la deuda original.',
      );
      const existing = s.plans.filter((p) => p.cardId === c.id && !p.purchaseJournalId);
      fail(
        sum(existing.map((p) => p.trackedCents)) <= debt,
        'Los planes existentes exceden la deuda inicial.',
      );
      if (c.openingBilledCents !== undefined)
        fail(
          sum(existing.map((p) => sum([p.trackedCents, -(p.openingFutureIncludedCents ?? 0)]))) <=
            c.openingBilledCents,
          'Las cuotas iniciales facturadas exceden el componente facturado de apertura.',
        );
    }
    cardSummary(s, c);
  }
  const supersedes = s.statements.flatMap((st) => (st.supersedesId ? [st.supersedesId] : []));
  fail(
    new Set(supersedes).size === supersedes.length,
    'El estado de cuenta tiene correcciones incompatibles.',
  );
  for (const st of s.statements) {
    fail(
      card(st.cardId) &&
        st.periodStart <= st.closingDate &&
        st.closingDate < st.dueDate &&
        st.minimumCents <= st.requiredCents,
      'Fechas o importes del estado de cuenta inválidos.',
    );
    fail(
      st.remainingOverrideCents === undefined || !!st.overrideReason,
      'La corrección del pago pendiente requiere motivo.',
    );
    if (st.supersedesId) {
      const old = s.statements.find((x) => x.id === st.supersedesId);
      fail(
        old &&
          old.cardId === st.cardId &&
          old.rootId === st.rootId &&
          old.version + 1 === st.version,
        'La corrección debe conservar la tarjeta y encadenar versiones.',
      );
    } else fail(st.rootId === st.id && st.version === 1, 'Raíz del estado de cuenta inválida.');
  }
  fail(
    new Set(s.cardPayments.map((p) => p.idempotencyKey)).size === s.cardPayments.length,
    'Pago duplicado.',
  );
  for (const p of s.cardPayments) {
    fail(
      card(p.cardId) &&
        s.accounts.some((a) => a.id === p.sourceId && a.type === 'asset') &&
        p.qualifyingCents <= p.amountCents,
      'Pago sin tarjeta, cuenta o importe válido.',
    );
    fail(
      !p.statementRootId || root(p.statementRootId)?.cardId === p.cardId,
      'El pago apunta a otro estado de cuenta.',
    );
    if (p.status === 'confirmed') {
      const j = s.journals.find((j) => j.id === p.journalId);
      fail(
        j?.kind === 'card-payment' &&
          j.effectiveDate === p.date &&
          creditLine(j.id, p.cardId)?.signedCents === p.amountCents &&
          s.postings.some(
            (line) =>
              line.journalId === j.id &&
              line.accountId === p.sourceId &&
              line.signedCents === -p.amountCents,
          ),
        'El pago confirmado no coincide con el asiento.',
      );
      fail(
        p.qualifyingCents === 0 ||
          s.statementAllocations.some(
            (a) =>
              a.journalId === p.journalId &&
              a.statementRootId === p.statementRootId &&
              a.amountCents === p.qualifyingCents,
          ),
        'Falta la asignación confirmada del pago.',
      );
    } else fail(!p.journalId, 'Un pago pendiente/cancelado no puede afectar el saldo.');
  }
  for (const j of s.journals.filter((j) => j.kind === 'card-payment'))
    fail(
      s.cardPayments.filter((p) => p.journalId === j.id).length === 1,
      'Falta el registro del pago.',
    );
  for (const a of s.statementAllocations) {
    const st = currentStatements(s).find((x) => x.rootId === a.statementRootId);
    const j = s.journals.find((j) => j.id === a.journalId);
    fail(
      st &&
        j &&
        ['card-payment', 'refund', 'cashback'].includes(j.kind) &&
        j.effectiveDate > st.closingDate &&
        creditLine(j.id, st.cardId),
      'Asignación de pago/crédito inválida o anterior al corte.',
    );
  }
  for (const j of s.journals) {
    const allocations = s.statementAllocations.filter((a) => a.journalId === j.id);
    if (allocations.length)
      fail(
        sum(allocations.map((a) => a.amountCents)) <=
          Math.max(...s.postings.filter((p) => p.journalId === j.id).map((p) => p.signedCents)),
        'Un pago/crédito está asignado más de una vez.',
      );
    if (j.refundOf) {
      const original = refundSource(s, j.refundOf);
      fail(
        j.kind === 'refund' &&
          original?.kind === 'expense' &&
          original.categoryId === j.categoryId &&
          j.effectiveDate >= original.effectiveDate,
        'Referencia de devolución inválida.',
      );
      const source = s.postings.find(
        (p) =>
          p.journalId === original?.id &&
          ['asset', 'liability'].includes(s.accounts.find((a) => a.id === p.accountId)?.type ?? ''),
      );
      fail(
        (source || s.historicalInfo.some((h) => h.id === j.refundOf)) &&
          s.postings.some(
            (p) =>
              p.journalId === j.id &&
              ['asset', 'liability'].includes(
                s.accounts.find((a) => a.id === p.accountId)?.type ?? '',
              ) &&
              p.signedCents > 0,
          ),
        'La devolución debe aplicarse a la tarjeta original.',
      );
      const refunded = sum(
        s.journals
          .filter((x) => x.refundOf === original?.id)
          .map(
            (x) =>
              s.postings.find((p) => p.journalId === x.id && p.signedCents > 0)?.signedCents ?? 0,
          ),
      );
      fail(
        (source || s.historicalInfo.some((h) => h.id === j.refundOf)) &&
          refunded <= refundSourceAmount(s, j.refundOf) &&
          !s.journals.some((x) => x.reversalOf === original?.id),
        'La devolución excede la compra o la compra ya fue revertida.',
      );
    }
  }
  fail(
    new Set(s.plans.flatMap((p) => (p.purchaseJournalId ? [p.purchaseJournalId] : []))).size ===
      s.plans.filter((p) => p.purchaseJournalId).length,
    'Compra MSI duplicada.',
  );
  for (const p of s.plans) {
    const c = card(p.cardId);
    const account = s.accounts.find((a) => a.id === c?.accountId);
    fail(
      c &&
        account?.confirmed &&
        s.categories.some((cat) => cat.id === p.categoryId && cat.direction === 'expense') &&
        p.trackedCents <= p.originalCents &&
        p.billedBefore <= p.totalCount &&
        (p.paidBefore === undefined || p.paidBefore <= p.billedBefore),
      'Plan MSI inválido.',
    );
    const rows = s.installments.filter((i) => i.planId === p.id);
    fail(
      rows.length > 0 &&
        new Set(rows.map((i) => i.sequence)).size === rows.length &&
        rows.every((i) => i.sequence <= p.totalCount),
      'Secuencias MSI inválidas.',
    );
    const refunds = sum(s.planRefunds.filter((r) => r.planId === p.id).map((r) => r.amountCents));
    fail(
      sum(rows.map((i) => i.amountCents)) === sum([p.trackedCents, -refunds]),
      'El calendario MSI no conserva los centavos pendientes.',
    );
    if (p.purchaseJournalId)
      fail(
        s.journals.some(
          (j) =>
            j.id === p.purchaseJournalId &&
            j.kind === 'expense' &&
            j.categoryId === p.categoryId &&
            j.effectiveDate === p.originalDate,
        ) &&
          creditLine(p.purchaseJournalId, p.cardId)?.signedCents === -p.originalCents &&
          p.trackedCents === p.originalCents &&
          !s.journals.some((j) => j.reversalOf === p.purchaseJournalId),
        'El plan no coincide con su compra.',
      );
    else
      fail(
        p.originalDate <= (account?.openingDate ?? '') &&
          p.openingFutureIncludedCents !== undefined,
        'El plan existente no corresponde a la apertura.',
      );
    for (const i of rows) {
      fail(
        i.dueDate >= (account?.openingDate ?? '') &&
          (i.paidCents <= i.amountCents || refunds > 0) &&
          (!p.purchaseJournalId || i.dueDate >= p.originalDate) &&
          (!i.statementRootId || (i.billed && root(i.statementRootId)?.cardId === p.cardId)),
        'Cuota con fecha, pago o estado de cuenta inválido.',
      );
      fail(
        i.paidCents ===
          sum(
            s.installmentPayments.filter((a) => a.installmentId === i.id).map((a) => a.amountCents),
          ),
        'El pago de la cuota requiere asignaciones explícitas.',
      );
    }
    fail(
      sum(rows.map((i) => Math.max(0, sum([i.paidCents, -i.amountCents])))) <= refunds,
      'Los pagos exceden las cuotas sin devoluciones que expliquen la diferencia.',
    );
  }
  for (const i of s.installments)
    fail(
      s.plans.some((p) => p.id === i.planId),
      'Cuota sin plan.',
    );
  for (const a of s.installmentPayments) {
    const i = s.installments.find((i) => i.id === a.installmentId);
    const p = s.plans.find((p) => p.id === i?.planId);
    fail(
      i?.billed &&
        p &&
        s.journals.find((j) => j.id === a.journalId)?.kind === 'card-payment' &&
        creditLine(a.journalId, p.cardId),
      'Asignación de cuota inválida.',
    );
  }
  for (const p of s.cardPayments.filter((p) => p.journalId))
    fail(
      sum(
        s.installmentPayments.filter((a) => a.journalId === p.journalId).map((a) => a.amountCents),
      ) <= p.amountCents,
      'El pago no alcanza para las cuotas asignadas.',
    );
  for (const r of s.planRefunds) {
    const p = s.plans.find((p) => p.id === r.planId);
    const j = s.journals.find((j) => j.id === r.journalId);
    fail(
      p &&
        j?.kind === 'refund' &&
        j.categoryId === p.categoryId &&
        creditLine(j.id, p.cardId)?.signedCents === r.amountCents,
      'Devolución MSI inconsistente.',
    );
  }
  for (const p of s.plans.filter((p) => p.purchaseJournalId))
    for (const j of s.journals.filter((j) => j.refundOf === p.purchaseJournalId))
      fail(
        s.planRefunds.some((r) => r.planId === p.id && r.journalId === j.id),
        'La devolución MSI requiere ajustar su calendario.',
      );
}
