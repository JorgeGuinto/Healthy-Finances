import type { State, Budget, BudgetDefinition, ExpectedIncome, SavingsGoal } from './models';
import { sum, fromBigInt } from './money';
import { balance } from './ledger';
import { today } from './dates';
import { monthDate, currentStatements, statementRemaining } from './cards';
import { expenseFacts, categoryClosure, monthRange, percent, incomeInRange } from './reporting';
import { occurrenceDate } from './obligations';
export const planningTables = [
  'budgets',
  'budgetTemplates',
  'expectedIncome',
  'savingsTargets',
  'goals',
  'savingsEvents',
  'historicalInfo',
] as const;
export const emptyPlanning = () => ({
  budgets: [],
  budgetTemplates: [],
  expectedIncome: [],
  savingsTargets: [],
  goals: [],
  savingsEvents: [],
  historicalInfo: [],
});
export function budgetCategories(s: State, b: BudgetDefinition) {
  return b.overall
    ? new Set(s.categories.filter((c) => c.direction === 'expense').map((c) => c.id))
    : categoryClosure(s, b.categoryIds);
}
export function budgetsOverlap(s: State, a: BudgetDefinition, b: BudgetDefinition) {
  return (
    !a.overall &&
    !b.overall &&
    (a.classification === 'all' ||
      b.classification === 'all' ||
      a.classification === b.classification) &&
    [...budgetCategories(s, a)].some((id) => budgetCategories(s, b).has(id))
  );
}
export function budgetResult(s: State, b: Budget) {
  const range = monthRange(b.month),
    ids = budgetCategories(s, b);
  const spent = sum(
    expenseFacts(s)
      .filter(
        (f) =>
          f.date >= range.start &&
          f.date <= range.end &&
          (b.overall || ids.has(f.categoryId ?? '')) &&
          (b.classification === 'all' || (b.classification === 'recurring') === f.recurring),
      )
      .map((f) => f.amountCents),
  );
  const ratio = percent(spent, b.limitCents),
    remaining = sum([b.limitCents, -spent]);
  const status: 'normal' | 'warning' | 'full' | 'overspent' =
    spent > b.limitCents
      ? 'overspent'
      : spent === b.limitCents
        ? 'full'
        : BigInt(spent) * 100n >= BigInt(b.limitCents) * 80n
          ? 'warning'
          : 'normal';
  return { spent, remaining, ratio, status };
}
export function expectedInMonth(source: ExpectedIncome, month: string) {
  if (!source.active) return 0;
  const { start, end } = monthRange(month);
  if (source.startDate > end || (source.endDate && source.endDate < start)) return 0;
  const eligible = (date: string) =>
    date >= start &&
    date <= end &&
    date >= source.startDate &&
    (!source.endDate || date <= source.endDate);
  if (source.frequency === 'semimonthly') {
    const dates = [source.firstDay, source.secondDay].map(
      (day) => `${month}-${String(Math.min(day, Number(end.slice(8)))).padStart(2, '0')}`,
    );
    return sum(dates.filter(eligible).map(() => source.amountCents));
  }
  if (!source.anchorDate) {
    const [n, d] =
      source.frequency === 'weekly'
        ? [52n, 12n]
        : source.frequency === 'biweekly'
          ? [26n, 12n]
          : source.frequency === 'custom'
            ? [365n, 12n * BigInt(source.customDays ?? 1)]
            : [1n, 1n];
    return fromBigInt((BigInt(source.amountCents) * n + d / 2n) / d);
  }
  let count = 0;
  const monthOffset =
    (Number(month.slice(0, 4)) - Number(source.anchorDate.slice(0, 4))) * 12 +
    Number(month.slice(5)) -
    Number(source.anchorDate.slice(5, 7));
  if (source.frequency === 'monthly')
    return monthOffset >= 0 && eligible(monthDate(source.anchorDate, monthOffset))
      ? source.amountCents
      : 0;
  const step =
    source.frequency === 'weekly' ? 7 : source.frequency === 'biweekly' ? 14 : source.customDays!;
  const diff = Math.floor(
    (Date.parse(`${start}T12:00:00Z`) - Date.parse(`${source.anchorDate}T12:00:00Z`)) / 86400000,
  );
  let index = Math.max(0, Math.floor(diff / step));
  for (let guard = 0; guard < 35; guard++, index++) {
    const date = occurrenceDate(
      { anchorDate: source.anchorDate, frequency: 'custom', customDays: step },
      index,
    );
    if (date > end) break;
    if (eligible(date)) count++;
  }
  return fromBigInt(BigInt(source.amountCents) * BigInt(count));
}
export function savingsAmount(s: State, start: string, end: string, accountId?: string) {
  const values: number[] = [];
  for (const event of s.savingsEvents) {
    const j = s.journals.find((j) => j.id === event.journalId)!;
    if (accountId && !s.postings.some((p) => p.journalId === j.id && p.accountId === accountId))
      continue;
    const amount = event.direction === 'contribution' ? event.amountCents : -event.amountCents;
    if (j.effectiveDate >= start && j.effectiveDate <= end) values.push(amount);
    const reversal = s.journals.find((r) => r.reversalOf === j.id);
    if (reversal && reversal.effectiveDate >= start && reversal.effectiveDate <= end)
      values.push(-amount);
  }
  return sum(values);
}
export function savingsProgress(s: State, month: string, planningIncome?: number) {
  const { start, end } = monthRange(month),
    target = s.savingsTargets.find((t) => t.month === month);
  const income = planningIncome ?? incomeInRange(s, start, end);
  const targetCents = target
    ? target.mode === 'amount'
      ? target.amountCents
      : fromBigInt((BigInt(Math.max(0, income)) * BigInt(target.basisPoints)) / 10000n)
    : 0;
  const actual = savingsAmount(s, start, end);
  return {
    target,
    targetCents,
    actual,
    remaining: Math.max(0, sum([targetCents, -actual])),
    ratio: percent(actual, targetCents),
  };
}
export function goalResults(s: State) {
  const remaining = new Map(
    s.accounts.filter((a) => a.type === 'asset').map((a) => [a.id, Math.max(0, balance(s, a.id))]),
  );
  return [...s.goals]
    .sort(
      (a, b) =>
        a.priority - b.priority ||
        a.createdAt.localeCompare(b.createdAt) ||
        a.id.localeCompare(b.id),
    )
    .map((goal) => {
      const available = goal.accountId ? (remaining.get(goal.accountId) ?? 0) : 0;
      const requested =
        goal.status === 'archived' ? 0 : goal.mode === 'whole' ? available : goal.allocatedCents;
      const progress = Math.min(requested, available);
      if (goal.accountId) remaining.set(goal.accountId, available - progress);
      return {
        goal,
        progress,
        requested,
        shortfall: sum([requested, -progress]),
        remaining: Math.max(0, sum([goal.targetCents, -progress])),
        ratio: percent(progress, goal.targetCents),
      };
    });
}
export function isSavingsAccount(s: State, id: string) {
  const a = s.accounts.find((a) => a.id === id);
  return a?.type === 'asset' && ['savings', 'pocket'].includes(a.subtype);
}
export function position(s: State, date: string) {
  const financial = s.accounts.filter((a) =>
    ['asset', 'liability', 'receivable', 'payable'].includes(a.type),
  );
  const included = financial.filter((a) => a.confirmed && a.openingDate && a.openingDate <= date);
  const dates = financial.flatMap((a) => (a.openingDate ? [a.openingDate] : [])).sort();
  const total = (type: string, sign = 1) =>
    sum(included.filter((a) => a.type === type).map((a) => sign * balance(s, a.id, date)));
  const liquid = total('asset'),
    receivables = total('receivable'),
    payables = total('payable', -1);
  const cards = included.filter((a) => a.type === 'liability');
  const debt = sum(cards.map((a) => Math.max(0, -balance(s, a.id, date)))),
    credit = sum(cards.map((a) => Math.max(0, balance(s, a.id, date))));
  return {
    date,
    potentialRefunds: sum(
      s.refundRequests
        .filter((r) => !['received', 'cancelled', 'rejected'].includes(r.status))
        .map((r) =>
          sum([
            r.expectedCents,
            -sum(s.refundReceipts.filter((x) => x.requestId === r.id).map((x) => x.amountCents)),
          ]),
        ),
    ),
    liquid,
    receivables,
    payables,
    debt,
    credit,
    netWorth: sum([liquid, receivables, credit, -payables, -debt]),
    liquidLessLiabilities: sum([liquid, -payables, -debt]),
    available: included.length > 0,
    coverageStart: dates[0],
    commonBaseline: dates.at(-1),
    partial:
      !!s.profile.initialization?.unresolved.length ||
      included.length !== financial.length ||
      financial.length === 0,
    reconciled: s.reconciliations
      .filter((r) => r.asOfDate <= date)
      .sort((a, b) => b.asOfDate.localeCompare(a.asOfDate)),
    future: date > today(),
  };
}
export function monthlyPlan(s: State, month: string) {
  const range = monthRange(month),
    expected = sum(s.expectedIncome.map((i) => expectedInMonth(i, month))),
    income = incomeInRange(s, range.start, range.end);
  const occurrences = s.occurrences.filter(
    (o) =>
      o.dueDate >= range.start &&
      o.dueDate <= range.end &&
      o.status !== 'skipped' &&
      (o.status === 'paid' ||
        s.recurring.some((t) => t.id === o.templateId && t.status === 'active')),
  );
  const commitments = sum(occurrences.map((o) => o.amountCents));
  const budgets = s.budgets.filter(
    (b) => b.month === month && !b.archived && !b.deleted && !b.overall,
  );
  // For each disjoint budget envelope, reserve only capacity beyond commitments already inside it.
  const overall = s.budgets.find(
    (b) => b.month === month && !b.archived && !b.deleted && b.overall,
  );
  const discretionary = overall
    ? Math.max(0, sum([overall.limitCents, -commitments]))
    : sum(
        budgets.map((b) => {
          const ids = budgetCategories(s, b);
          const included =
            b.classification === 'discretionary'
              ? 0
              : sum(occurrences.filter((o) => ids.has(o.categoryId)).map((o) => o.amountCents));
          return Math.max(0, sum([b.limitCents, -included]));
        }),
      );
  const savings = savingsProgress(s, month, expected);
  const statements = sum(
    currentStatements(s)
      .filter((st) => st.dueDate >= range.start && st.dueDate <= range.end)
      .map((st) => statementRemaining(s, st) ?? 0),
  );
  const personalDue = sum(
    s.debts
      .filter(
        (d) =>
          d.direction === 'payable' &&
          d.dueDate &&
          d.dueDate >= range.start &&
          d.dueDate <= range.end,
      )
      .map((d) => -balance(s, d.accountId)),
  );
  return {
    expected,
    unknownStatements: currentStatements(s).some(
      (st) =>
        st.dueDate >= range.start &&
        st.dueDate <= range.end &&
        statementRemaining(s, st) === undefined,
    ),
    income,
    commitments,
    discretionary,
    savingsTarget: savings.targetCents,
    margin: sum([expected, -commitments, -discretionary, -savings.targetCents]),
    actual: sum(
      expenseFacts(s)
        .filter((f) => f.date >= range.start && f.date <= range.end)
        .map((f) => f.amountCents),
    ),
    statements,
    personalDue,
  };
}
export function goalRequested(g: SavingsGoal) {
  return g.status === 'archived' ? 0 : g.allocatedCents;
}
