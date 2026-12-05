import type { State, Nature } from './models';
import { sum, fromBigInt } from './money';
import { validDate } from './dates';
import { ensure } from './errors';
export interface ExpenseFact {
  id: string;
  journalId?: string;
  date: string;
  amountCents: number;
  categoryId?: string;
  accountId?: string;
  merchant: string;
  nature?: Nature;
  recurring: boolean;
  installment: boolean;
  informationOnly: boolean;
}
export interface ReportFilter {
  start: string;
  end: string;
  accountId?: string;
  categoryId?: string;
  merchant?: string;
  nature?: string;
  classification?: 'all' | 'recurring' | 'discretionary';
}
export function categoryClosure(s: State, ids: string[]): Set<string> {
  const result = new Set(ids);
  let changed = true;
  while (changed) {
    changed = false;
    for (const c of s.categories)
      if (c.parentId && result.has(c.parentId) && !result.has(c.id)) {
        result.add(c.id);
        changed = true;
      }
  }
  return result;
}
export function monthRange(month: string) {
  ensure(/^\d{4}-\d{2}$/.test(month), 'MONTH', 'Selecciona un mes válido.');
  const start = `${month}-01`;
  validDate(start);
  const d = new Date(`${start}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return { start, end: d.toISOString().slice(0, 10) };
}
export function percent(n: number, d: number): number | undefined {
  if (d <= 0) return undefined;
  const ratio = (BigInt(n) * 10000n) / BigInt(d);
  // Cap only the visual ratio, never money or threshold comparisons.
  return fromBigInt(
    ratio > 10000000000n ? 10000000000n : ratio < -10000000000n ? -10000000000n : ratio,
  );
}
export function expenseFacts(s: State): ExpenseFact[] {
  const plans = new Set(s.plans.map((p) => p.purchaseJournalId)),
    refunds = new Set(s.planRefunds.map((r) => r.journalId));
  const result: ExpenseFact[] = [];
  for (const j of s.journals) {
    if (plans.has(j.id) || refunds.has(j.id)) continue;
    const amount = sum(
      s.postings
        .filter(
          (p) =>
            p.journalId === j.id &&
            s.accounts.find((a) => a.id === p.accountId)?.type === 'expense',
        )
        .map((p) => p.signedCents),
    );
    if (!amount) continue;
    const linked = s.debts.find((d) => d.originJournalId === j.id)?.linkedJournalId;
    const origin = s.journals.find((x) => x.id === (j.refundOf ?? j.reversalOf ?? linked)) ?? j;
    const source = s.postings.find(
      (p) =>
        p.journalId === origin.id &&
        ['asset', 'liability'].includes(s.accounts.find((a) => a.id === p.accountId)?.type ?? ''),
    );
    result.push({
      id: j.id,
      journalId: j.id,
      date: j.effectiveDate,
      amountCents: amount,
      categoryId: j.categoryId,
      accountId: source?.accountId,
      merchant: origin.merchant || 'Sin comercio',
      nature: origin.nature,
      recurring: s.occurrences.some((o) => o.journalId === origin.id),
      installment: false,
      informationOnly: false,
    });
  }
  for (const i of s.installments) {
    const p = s.plans.find((p) => p.id === i.planId)!;
    const j = s.journals.find((j) => j.id === p.purchaseJournalId);
    result.push({
      id: i.id,
      journalId: j?.id,
      date: i.dueDate,
      amountCents: i.amountCents,
      categoryId: p.categoryId,
      accountId: s.cards.find((c) => c.id === p.cardId)?.accountId,
      merchant: j?.merchant || 'Sin comercio',
      nature: j?.nature,
      recurring: false,
      installment: true,
      informationOnly: false,
    });
  }
  for (const h of s.historicalInfo.filter((h) => h.installmentPlanId))
    result.push({
      id: h.id,
      date: h.date,
      amountCents: h.amountCents,
      categoryId: h.categoryId,
      accountId: h.accountId,
      merchant: h.merchant || 'Sin comercio',
      recurring: false,
      installment: true,
      informationOnly: true,
    });
  return result;
}
export function matchesFact(s: State, f: ExpenseFact, filter: ReportFilter) {
  return (
    f.date >= filter.start &&
    f.date <= filter.end &&
    (!filter.accountId || f.accountId === filter.accountId) &&
    (!filter.categoryId || categoryClosure(s, [filter.categoryId]).has(f.categoryId ?? '')) &&
    (!filter.merchant ||
      f.merchant.toLocaleLowerCase('es-MX').includes(filter.merchant.toLocaleLowerCase('es-MX'))) &&
    (!filter.nature || (f.nature ?? 'none') === filter.nature) &&
    (!filter.classification ||
      filter.classification === 'all' ||
      (filter.classification === 'recurring') === f.recurring)
  );
}
export function incomeInRange(s: State, start: string, end: string, accountId?: string): number {
  const ids = new Set(
    s.journals
      .filter(
        (j) =>
          j.effectiveDate >= start &&
          j.effectiveDate <= end &&
          (!accountId ||
            s.postings.some((p) => p.journalId === j.id && p.accountId === accountId) ||
            s.debts.some(
              (d) =>
                d.originJournalId === j.id &&
                d.linkedJournalId &&
                s.postings.some(
                  (p) => p.journalId === d.linkedJournalId && p.accountId === accountId,
                ),
            )),
      )
      .map((j) => j.id),
  );
  return sum(
    s.postings
      .filter(
        (p) =>
          ids.has(p.journalId) && s.accounts.find((a) => a.id === p.accountId)?.type === 'income',
      )
      .map((p) => -p.signedCents),
  );
}
export function analytics(s: State, filter: ReportFilter) {
  validDate(filter.start);
  validDate(filter.end);
  ensure(filter.start <= filter.end, 'DATE', 'El inicio debe preceder al final.');
  const allFacts = expenseFacts(s);
  const facts = allFacts.filter((f) => matchesFact(s, f, filter));
  const originalMatches = (id: string, date: string) => {
    const h = s.historicalInfo.find((h) => h.id === id);
    const original =
      allFacts.find((f) => f.journalId === id) ??
      (h
        ? {
            id: h.id,
            date: h.date,
            amountCents: h.amountCents,
            categoryId: h.categoryId,
            accountId: h.accountId,
            merchant: h.merchant || 'Sin comercio',
            recurring: false,
            installment: false,
            informationOnly: true,
          }
        : undefined);
    return original && matchesFact(s, { ...original, date }, filter);
  };
  const pendingRefunds = sum(
    s.refundRequests
      .filter(
        (r) =>
          !['received', 'rejected', 'cancelled'].includes(r.status) &&
          originalMatches(r.originalId, r.requestDate),
      )
      .map((r) =>
        sum([
          r.expectedCents,
          -sum(s.refundReceipts.filter((x) => x.requestId === r.id).map((x) => x.amountCents)),
        ]),
      ),
  );
  const confirmedRefunds = sum(
    s.journals
      .filter(
        (j) => j.kind === 'refund' && j.refundOf && originalMatches(j.refundOf, j.effectiveDate),
      )
      .map(
        (j) =>
          -sum(
            s.postings
              .filter(
                (p) =>
                  p.journalId === j.id &&
                  s.accounts.find((a) => a.id === p.accountId)?.type === 'expense',
              )
              .map((p) => p.signedCents),
          ),
      ),
  );
  const income = incomeInRange(s, filter.start, filter.end, filter.accountId),
    spending = sum(facts.map((f) => f.amountCents));
  const group = (key: (f: ExpenseFact) => string) =>
    Array.from(
      facts.reduce((m, f) => {
        const k = key(f);
        m.set(k, sum([m.get(k) ?? 0, f.amountCents]));
        return m;
      }, new Map<string, number>()),
      ([name, cents]) => ({ name, cents }),
    ).sort((a, b) => b.cents - a.cents);
  const recoverable = sum(
    s.debts
      .filter((d) => d.linkedJournalId && d.direction === 'receivable')
      .filter((d) => {
        const original = allFacts.find((f) => f.id === d.linkedJournalId);
        return original && matchesFact(s, { ...original, date: d.date }, filter);
      })
      .map((d) => d.originalCents),
  );
  const information = s.historicalInfo.filter(
    (h) =>
      h.date >= filter.start &&
      h.date <= filter.end &&
      (!filter.merchant ||
        (h.merchant || 'Sin comercio')
          .toLocaleLowerCase('es-MX')
          .includes(filter.merchant.toLocaleLowerCase('es-MX'))) &&
      (!filter.categoryId || categoryClosure(s, [filter.categoryId]).has(h.categoryId ?? '')),
  );
  return {
    facts,
    pendingRefunds,
    confirmedRefunds,
    income,
    spending,
    net: sum([income, -spending]),
    recoverable,
    information,
    installments: sum(facts.filter((f) => f.installment).map((f) => f.amountCents)),
    recurring: sum(facts.filter((f) => f.recurring).map((f) => f.amountCents)),
    discretionary: sum(facts.filter((f) => !f.recurring).map((f) => f.amountCents)),
    byCategory: group((f) => {
      const c = s.categories.find((c) => c.id === f.categoryId),
        parent = s.categories.find((p) => p.id === c?.parentId);
      return c ? `${parent ? `${parent.name} / ` : ''}${c.name}` : 'Sin categoría';
    }),
    byMerchant: group((f) => f.merchant),
    byAccount: group((f) => s.accounts.find((a) => a.id === f.accountId)?.name ?? 'Sin cuenta'),
  };
}
