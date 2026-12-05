import { refundSource, refundSourceAmount } from './refundSource';
import { z } from 'zod';
import type { State } from './models';
import { ensure } from './errors';
import { validDate, today } from './dates';
import { debtRemaining, occurrenceDate } from './obligations';
import { sum } from './money';
const id = z.uuid();
const date = z.string().refine((v) => {
  try {
    validDate(v);
    return true;
  } catch {
    return false;
  }
});
const amount = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const note = z.string().max(500).optional();
const meta = {
  id,
  profileId: id,
  schemaVersion: z.literal(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  revision: z.number().int().positive(),
};
const refundStatus = z.enum([
  'planned',
  'requested',
  'approved',
  'received',
  'rejected',
  'cancelled',
]);
export const obligationSchemas = {
  recurring: z.array(
    z.strictObject({
      ...meta,
      name: z.string().trim().min(1).max(100),
      categoryId: id,
      description: note,
      amountCents: amount.positive(),
      variable: z.boolean(),
      frequency: z.enum([
        'weekly',
        'biweekly',
        'monthly',
        'quarterly',
        'semiannual',
        'annual',
        'custom',
      ]),
      customDays: z.number().int().min(1).max(3650).optional(),
      startDate: date,
      anchorDate: date,
      nextIndex: z.number().int().min(0).max(100000),
      endDate: date.optional(),
      accountId: id,
      status: z.enum(['active', 'paused', 'archived']),
      reminder: z.boolean(),
    }),
  ),
  occurrences: z.array(
    z.strictObject({
      ...meta,
      templateId: id,
      scheduledDate: date,
      dueDate: date,
      amountCents: amount.positive(),
      accountId: id,
      categoryId: id,
      name: z.string().min(1).max(100),
      variable: z.boolean(),
      status: z.enum(['planned', 'paid', 'skipped']),
      journalId: id.optional(),
      note,
    }),
  ),
  debts: z.array(
    z.strictObject({
      ...meta,
      accountId: id,
      person: z.string().trim().min(1).max(100).optional(),
      direction: z.enum(['receivable', 'payable']),
      origin: z.enum(['loan', 'shared', 'existing', 'opening']),
      originalCents: amount.positive(),
      date,
      dueDate: date.optional(),
      description: note,
      notes: note,
      originJournalId: id,
      linkedJournalId: id.optional(),
      cancelled: z.boolean(),
      cancellationJournalId: id.optional(),
    }),
  ),
  settlements: z.array(
    z.strictObject({ ...meta, debtId: id, journalId: id, amountCents: amount.positive(), date }),
  ),
  sharedPurchases: z.array(
    z.strictObject({
      ...meta,
      journalId: id,
      personalCents: amount,
      totalCents: amount.positive(),
      debtIds: z.array(id).min(1).max(50),
    }),
  ),
  refundRequests: z.array(
    z.strictObject({
      ...meta,
      originalId: id,
      merchant: z.string().trim().min(1).max(100),
      expectedCents: amount.positive(),
      destinationId: id,
      requestDate: date,
      resolutionDate: date.optional(),
      notes: note,
      status: refundStatus,
      history: z.array(z.strictObject({ status: refundStatus, at: z.iso.datetime(), note })).min(1),
    }),
  ),
  refundReceipts: z.array(
    z.strictObject({ ...meta, requestId: id, journalId: id, amountCents: amount.positive() }),
  ),
};
export function validateObligations(s: State) {
  const ok = (v: unknown, m: string) => ensure(v, 'OBLIGATION', m);
  const account = (id: string) => s.accounts.find((a) => a.id === id);
  const journal = (id: string) => s.journals.find((j) => j.id === id);
  const lines = (id: string) => s.postings.filter((p) => p.journalId === id);
  const unique = (xs: string[], message: string) => ok(new Set(xs).size === xs.length, message);
  unique(
    s.occurrences.map((o) => `${o.templateId}:${o.scheduledDate}`),
    'Ocurrencia duplicada.',
  );
  unique(
    s.occurrences.flatMap((o) => (o.journalId ? [o.journalId] : [])),
    'Un movimiento ya está vinculado a otra ocurrencia.',
  );
  unique(
    s.debts.map((d) => d.accountId),
    'Cuenta personal duplicada.',
  );
  unique(
    s.debts.map((d) => d.originJournalId),
    'Origen de deuda duplicado.',
  );
  unique(
    s.settlements.map((p) => p.journalId),
    'Abono duplicado.',
  );
  unique(
    s.sharedPurchases.map((p) => p.journalId),
    'La compra ya está dividida.',
  );
  unique(
    s.refundReceipts.map((r) => r.journalId),
    'Devolución recibida duplicada.',
  );
  for (const t of s.recurring) {
    ok(
      t.startDate <= t.anchorDate && (!t.endDate || t.endDate >= t.startDate),
      'Fechas de recurrencia inválidas.',
    );
    occurrenceDate(t, t.nextIndex);
    ok(
      ['asset', 'liability'].includes(account(t.accountId)?.type ?? '') &&
        s.categories.some((c) => c.id === t.categoryId && c.direction === 'expense'),
      'Cuenta o categoría recurrente inválida.',
    );
  }
  for (const o of s.occurrences) {
    ok(
      s.recurring.some((t) => t.id === o.templateId) &&
        ['asset', 'liability'].includes(account(o.accountId)?.type ?? '') &&
        s.categories.some((c) => c.id === o.categoryId && c.direction === 'expense'),
      'Ocurrencia sin referencias válidas.',
    );
    ok((o.status === 'paid') === Boolean(o.journalId), 'Estado de pago inconsistente.');
    if (o.journalId)
      ok(
        journal(o.journalId)?.kind === 'expense' &&
          journal(o.journalId)?.categoryId === o.categoryId &&
          lines(o.journalId).some(
            (p) => p.accountId === o.accountId && p.signedCents === -o.amountCents,
          ) &&
          !s.journals.some((j) => j.reversalOf === o.journalId),
        'El movimiento vinculado no coincide con la ocurrencia.',
      );
  }
  for (const d of s.debts) {
    const a = account(d.accountId),
      origin = journal(d.originJournalId),
      sign = d.direction === 'receivable' ? 1 : -1;
    ok(
      a?.type === d.direction &&
        a.confirmed &&
        a.openingDate === d.date &&
        d.date <= today() &&
        (!d.dueDate || d.origin === 'opening' || d.dueDate >= d.date),
      'Deuda personal inválida.',
    );
    ok(
      origin &&
        (d.origin === 'opening'
          ? origin.kind === 'opening'
          : ['loan', 'reclassify'].includes(origin.kind)) &&
        origin.effectiveDate === d.date &&
        lines(origin.id).some(
          (p) => p.accountId === d.accountId && p.signedCents === sign * d.originalCents,
        ),
      'El principal no coincide con su asiento.',
    );
    if (d.linkedJournalId) {
      const linked = journal(d.linkedJournalId);
      ok(
        linked &&
          !s.journals.some((j) => j.reversalOf === linked.id || j.refundOf === linked.id) &&
          linked.effectiveDate <= d.date &&
          linked.kind === (d.direction === 'receivable' ? 'expense' : 'income'),
        'Vínculo de deuda inválido.',
      );
      ok(
        origin?.categoryId === linked?.categoryId,
        'La reclasificación debe conservar la categoría.',
      );
    }
    const payments = s.settlements.filter((p) => p.debtId === d.id);
    const paid = sum(payments.map((p) => p.amountCents));
    ok(
      !['loan', 'opening'].includes(d.origin) === Boolean(d.linkedJournalId),
      'El tipo de origen no coincide con su vínculo.',
    );
    ok(
      paid <= d.originalCents && debtRemaining(s, d) >= 0,
      'El abono excede el principal pendiente.',
    );
    ok(d.cancelled === Boolean(d.cancellationJournalId), 'Cancelación incompleta.');
    if (d.cancelled)
      ok(
        journal(d.cancellationJournalId!)?.kind === 'debt-cancel' &&
          journal(d.cancellationJournalId!)!.effectiveDate >= d.date &&
          payments.every((p) => p.date <= journal(d.cancellationJournalId!)!.effectiveDate) &&
          lines(d.cancellationJournalId!).some(
            (p) =>
              p.accountId === d.accountId &&
              p.signedCents === -sign * sum([d.originalCents, -paid]),
          ) &&
          debtRemaining(s, d) === 0,
        'Cancelación sin ajuste explícito.',
      );
    const allowed = new Set([
      d.originJournalId,
      d.cancellationJournalId,
      ...payments.map((p) => p.journalId),
    ]);
    ok(
      s.postings.filter((p) => p.accountId === d.accountId).every((p) => allowed.has(p.journalId)),
      'Movimiento personal sin vínculo.',
    );
  }
  for (const a of s.accounts.filter((a) => ['receivable', 'payable'].includes(a.type)))
    ok(
      s.debts.some((d) => d.accountId === a.id),
      'Cuenta personal sin deuda.',
    );
  for (const p of s.settlements) {
    const d = s.debts.find((d) => d.id === p.debtId),
      j = journal(p.journalId);
    ok(
      d &&
        j?.kind === 'settlement' &&
        j.effectiveDate === p.date &&
        p.date >= d.date &&
        lines(j.id).some(
          (l) =>
            l.accountId === d.accountId &&
            l.signedCents === (d.direction === 'receivable' ? -p.amountCents : p.amountCents),
        ),
      'Abono inconsistente.',
    );
  }
  for (const purchase of s.sharedPurchases) {
    const j = journal(purchase.journalId);
    const debts = purchase.debtIds.map((id) => s.debts.find((d) => d.id === id));
    ok(
      j?.kind === 'expense' &&
        debts.every(
          (d) =>
            d?.origin === 'shared' && d.linkedJournalId === j.id && d.direction === 'receivable',
        ),
      'División de compra inválida.',
    );
    unique(purchase.debtIds, 'Persona duplicada en la división.');
    ok(
      sum([purchase.personalCents, ...debts.map((d) => d!.originalCents)]) ===
        purchase.totalCents &&
        lines(purchase.journalId).some((p) => p.signedCents === -purchase.totalCents),
      'Las partes no suman el importe de la compra.',
    );
    ok(
      !s.plans.some((p) => p.purchaseJournalId === j?.id) &&
        !s.journals.some((r) => r.refundOf === j?.id || r.reversalOf === j?.id),
      'La compra compartida requiere resolver sus vínculos antes de devolución o reversión.',
    );
  }
  for (const d of s.debts.filter((d) => d.origin === 'shared'))
    ok(
      s.sharedPurchases.some((p) => p.debtIds.includes(d.id)),
      'Deuda compartida sin compra.',
    );
  for (const id of new Set(
    s.debts.flatMap((d) => (d.linkedJournalId ? [d.linkedJournalId] : [])),
  )) {
    const original = lines(id).find((p) =>
      ['asset', 'liability'].includes(account(p.accountId)?.type ?? ''),
    );
    ok(
      original &&
        sum(s.debts.filter((d) => d.linkedJournalId === id).map((d) => d.originalCents)) <=
          Math.abs(original.signedCents),
      'La reclasificación excede el movimiento original.',
    );
  }
  for (const r of s.refundRequests) {
    const j = refundSource(s, r.originalId);
    ok(
      j?.kind === 'expense' &&
        !s.journals.some((x) => x.reversalOf === j.id) &&
        r.requestDate >= j.effectiveDate &&
        r.requestDate <= today() &&
        (!r.resolutionDate || r.resolutionDate >= r.requestDate) &&
        ['asset', 'liability'].includes(account(r.destinationId)?.type ?? ''),
      'Solicitud de devolución inválida.',
    );
    const receipts = s.refundReceipts.filter((x) => x.requestId === r.id);
    const received = sum(receipts.map((x) => x.amountCents));
    ok(
      received <= r.expectedCents && (r.status === 'received') === (received === r.expectedCents),
      'Estado o importe recibido inconsistente.',
    );
    ok(r.history.at(-1)?.status === r.status, 'Falta historial del estado.');
    const total = -refundSourceAmount(s, r.originalId);
    ok(r.expectedCents <= -total, 'La solicitud excede la compra.');
  }
  for (const r of s.refundReceipts) {
    const request = s.refundRequests.find((x) => x.id === r.requestId),
      j = journal(r.journalId);
    ok(
      request &&
        j?.kind === 'refund' &&
        j.refundOf === request.originalId &&
        j.effectiveDate >= request.requestDate &&
        lines(j.id).some(
          (p) => p.accountId === request.destinationId && p.signedCents === r.amountCents,
        ),
      'Recepción sin devolución financiera válida.',
    );
  }
  for (const j of s.journals.filter((j) =>
    ['loan', 'reclassify', 'settlement', 'debt-cancel'].includes(j.kind),
  )) {
    const ps = lines(j.id);
    const personal = ps.find((p) =>
      ['receivable', 'payable'].includes(account(p.accountId)?.type ?? ''),
    );
    ok(personal, 'Falta la cuenta personal.');
    const other = ps.find((p) => p !== personal)!;
    if (j.kind === 'loan')
      ok(
        account(other.accountId)?.type === 'asset' &&
          !j.categoryId &&
          s.debts.some((d) => d.originJournalId === j.id),
        'Préstamo sin activo o vínculo.',
      );
    if (j.kind === 'settlement')
      ok(
        account(other.accountId)?.type === 'asset' &&
          !j.categoryId &&
          s.settlements.some((p) => p.journalId === j.id),
        'Abono sin activo o vínculo.',
      );
    if (j.kind === 'reclassify')
      ok(
        s.categories.some((c) => c.id === j.categoryId && c.ledgerAccountId === other.accountId) &&
          s.debts.some((d) => d.originJournalId === j.id),
        'Reclasificación inválida.',
      );
    if (j.kind === 'debt-cancel')
      ok(
        account(other.accountId)?.subtype === 'adjustment' &&
          s.debts.some((d) => d.cancellationJournalId === j.id),
        'Cancelación sin ajuste patrimonial.',
      );
  }
}
