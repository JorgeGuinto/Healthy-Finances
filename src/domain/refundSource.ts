import type { State } from './models';
/** Historical purchases have no journal/postings; only confirmed receipts enter the ledger. */
export function refundSource(s: State, id: string) {
  const j = s.journals.find((j) => j.id === id);
  if (j) return j;
  const h = s.historicalInfo.find(
    (h) =>
      h.id === id &&
      h.direction === 'expense' &&
      h.categoryId &&
      !h.installmentPlanId &&
      !h.recoverableDebtIds?.length &&
      h.personalCents === undefined,
  );
  return h ? { ...h, kind: 'expense' as const, effectiveDate: h.date } : undefined;
}
export function refundSourceAmount(s: State, id: string) {
  const h = s.historicalInfo.find((h) => h.id === id);
  return (
    h?.amountCents ??
    -(s.postings.find((p) => p.journalId === id && p.signedCents < 0)?.signedCents ?? 0)
  );
}
