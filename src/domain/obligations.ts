import type { Recurring, State, PersonalDebt, Occurrence } from './models';
import { validDate, today } from './dates';
import { monthDate, currentStatements, statementRemaining } from './cards';
import { balance } from './ledger';
import { ensure } from './errors';
import { fromBigInt, positive, sum } from './money';

export const obligationTables = [
  'recurring',
  'occurrences',
  'debts',
  'settlements',
  'sharedPurchases',
  'refundRequests',
  'refundReceipts',
] as const;
export const emptyObligations = () => ({
  recurring: [],
  occurrences: [],
  debts: [],
  settlements: [],
  sharedPurchases: [],
  refundRequests: [],
  refundReceipts: [],
});
export function occurrenceDate(
  t: Pick<Recurring, 'anchorDate' | 'frequency' | 'customDays'>,
  index: number,
): string {
  validDate(t.anchorDate);
  ensure(
    Number.isSafeInteger(index) && index >= 0 && index <= 100000,
    'DATE',
    'Índice de calendario inválido.',
  );
  const months = { monthly: 1, quarterly: 3, semiannual: 6, annual: 12 };
  if (t.frequency in months)
    return monthDate(t.anchorDate, index * months[t.frequency as keyof typeof months]);
  const days = t.frequency === 'weekly' ? 7 : t.frequency === 'biweekly' ? 14 : t.customDays;
  ensure(
    days && Number.isInteger(days) && days > 0 && days <= 3650,
    'DATE',
    'Indica de 1 a 3650 días para la frecuencia personalizada.',
  );
  const d = new Date(`${t.anchorDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + index * days);
  const result = d.toISOString().slice(0, 10);
  validDate(result);
  return result;
}
export function occurrenceStatus(o: Occurrence, date = today()) {
  return o.status !== 'planned'
    ? o.status
    : o.dueDate < date
      ? 'overdue'
      : o.dueDate === date
        ? 'due'
        : 'upcoming';
}
export function debtRemaining(s: State, d: PersonalDebt) {
  return d.direction === 'receivable' ? balance(s, d.accountId) : -balance(s, d.accountId);
}
export function debtStatus(s: State, d: PersonalDebt) {
  const remaining = debtRemaining(s, d);
  return d.cancelled
    ? 'cancelled'
    : remaining === 0
      ? 'settled'
      : remaining < d.originalCents
        ? 'partial'
        : 'open';
}
export function monthlyEquivalent(
  t: Pick<Recurring, 'amountCents' | 'frequency' | 'customDays'>,
): number {
  const factors: Record<string, [number, number]> = {
    weekly: [52, 12],
    biweekly: [26, 12],
    monthly: [1, 1],
    quarterly: [1, 3],
    semiannual: [1, 6],
    annual: [1, 12],
    custom: [365, 12 * (t.customDays ?? 1)],
  };
  const [n, d] = factors[t.frequency]!;
  return fromBigInt((BigInt(t.amountCents) * BigInt(n) + BigInt(d) / 2n) / BigInt(d));
}
// Hundredths of a percent; the personal share receives the residual cent(s).
export function percentageShares(total: number, basisPoints: number[]): number[] {
  positive(total);
  ensure(
    basisPoints.every((p) => Number.isInteger(p) && p > 0 && p <= 10000) &&
      sum(basisPoints) <= 10000,
    'SPLIT',
    'Los porcentajes recuperables deben sumar como máximo 100%.',
  );
  return basisPoints.map((p) => fromBigInt((BigInt(total) * BigInt(p)) / 10000n));
}
export function upcomingSummary(s: State) {
  const planned = s.occurrences.filter(
    (o) =>
      o.status === 'planned' &&
      s.recurring.some((t) => t.id === o.templateId && t.status === 'active'),
  );
  return {
    cash: sum(
      planned
        .filter((o) => s.accounts.find((a) => a.id === o.accountId)?.type === 'asset')
        .map((o) => o.amountCents),
    ),
    cardCharges: sum(
      planned
        .filter((o) => s.accounts.find((a) => a.id === o.accountId)?.type === 'liability')
        .map((o) => o.amountCents),
    ),
    cardPayments: sum(currentStatements(s).map((st) => statementRemaining(s, st) ?? 0)),
    unknownStatements: currentStatements(s).some((st) => statementRemaining(s, st) === undefined),
    planned,
  };
}
