import { expenseFacts } from './reporting';
import type { Card, State, Statement } from './models';
import { ensure } from './errors';
import { fromBigInt, positive, sum } from './money';
import { validDate } from './dates';
import { balance } from './ledger';

export const cardTables = [
  'cards',
  'statements',
  'statementAllocations',
  'cardPayments',
  'plans',
  'installments',
  'installmentPayments',
  'planRefunds',
] as const;
export function splitInstallments(amount: number, count: number): number[] {
  positive(amount);
  ensure(
    Number.isInteger(count) && count >= 2 && count <= 120 && amount >= count,
    'MSI',
    'Usa de 2 a 120 mensualidades, de al menos un centavo.',
  );
  const base = (BigInt(amount) + BigInt(count) / 2n) / BigInt(count);
  const last = BigInt(amount) - base * BigInt(count - 1);
  ensure(last > 0n, 'MSI', 'El importe es demasiado pequeño para este número de mensualidades.');
  return Array.from({ length: count }, (_, i) => fromBigInt(i === count - 1 ? last : base));
}
export function monthDate(anchor: string, offset: number): string {
  validDate(anchor);
  const [year, month, day] = anchor.split('-').map(Number) as [number, number, number];
  const end = new Date(Date.UTC(year, month + offset, 0));
  return `${end.getUTCFullYear()}-${String(end.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(day, end.getUTCDate())).padStart(2, '0')}`;
}
export function currentStatements(s: State, cardId?: string): Statement[] {
  const superseded = new Set(s.statements.map((x) => x.supersedesId));
  return s.statements.filter((x) => (!cardId || x.cardId === cardId) && !superseded.has(x.id));
}
export function statementRemaining(s: State, statement: Statement): number | undefined {
  if (
    statement.settledBeforeTrackingCents === undefined &&
    statement.remainingOverrideCents === undefined
  )
    return undefined;
  return Math.max(
    0,
    sum([
      statement.remainingOverrideCents ??
        sum([statement.requiredCents, -(statement.settledBeforeTrackingCents ?? 0)]),
      -sum(
        s.statementAllocations
          .filter((a) => a.statementRootId === statement.rootId)
          .map((a) => a.amountCents),
      ),
    ]),
  );
}
export function futureInstallments(s: State, card: Card): number | undefined {
  const plans = s.plans.filter((p) => p.cardId === card.id);
  const unbilled = sum(
    s.installments
      .filter((i) => !i.billed && plans.some((p) => p.id === i.planId))
      .map((i) => i.amountCents),
  );
  // Unmapped opening schedules remain visible; adding metadata does not add debt.
  const openingMapped = sum(
    plans.filter((p) => !p.purchaseJournalId).map((p) => p.openingFutureIncludedCents ?? 0),
  );
  return card.openingFutureCents === undefined
    ? undefined
    : sum([unbilled, Math.max(0, sum([card.openingFutureCents, -openingMapped]))]);
}
export function cardSummary(s: State, card: Card) {
  const account = s.accounts.find((a) => a.id === card.accountId)!;
  const signed = balance(s, account.id);
  const debt = Math.max(0, -signed);
  const credit = Math.max(0, signed);
  const available =
    card.limitCents === undefined || !account.confirmed
      ? undefined
      : sum([card.limitCents, signed]);
  const statement = currentStatements(s, card.id).sort((a, b) =>
    b.closingDate.localeCompare(a.closingDate),
  )[0];
  const remaining = statement ? statementRemaining(s, statement) : undefined;
  const future = futureInstallments(s, card);
  const allocated = statement
    ? sum(
        s.statementAllocations
          .filter((a) => a.statementRootId === statement.rootId)
          .map((a) => a.amountCents),
      )
    : 0;
  const billedRemaining =
    statement?.settledBeforeTrackingCents === undefined
      ? undefined
      : Math.max(
          0,
          sum([statement.balanceCents, -statement.settledBeforeTrackingCents, -allocated]),
        );
  const unbilledEstimate =
    billedRemaining === undefined || future === undefined
      ? undefined
      : Math.max(0, sum([debt, -billedRemaining, -future]));
  const discrepancy =
    available === undefined || card.reportedAvailableCents === undefined
      ? undefined
      : sum([card.reportedAvailableCents, -available]);
  const lastReconciliation = s.reconciliations
    .filter((r) => r.accountId === account.id)
    .sort((a, b) => b.asOfDate.localeCompare(a.asOfDate))[0];
  const utilization = card.limitCents
    ? fromBigInt((BigInt(debt) * 100n) / BigInt(card.limitCents))
    : undefined;
  return {
    account,
    debt,
    credit,
    available,
    statement,
    remaining,
    future,
    allocated,
    unbilledEstimate,
    discrepancy,
    lastReconciliation,
    utilization,
  };
}
export function allocatedExpenses(s: State, month: string, categoryId?: string): number {
  return sum(
    expenseFacts(s)
      .filter((f) => f.date.startsWith(month) && (!categoryId || f.categoryId === categoryId))
      .map((f) => f.amountCents),
  );
}
