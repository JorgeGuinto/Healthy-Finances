import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, afterEach, it, expect } from 'vitest';
import { DexieRepository } from '../infrastructure/dexie';
import { FinanceService } from '../application/services';
import {
  budgetResult,
  expectedInMonth,
  goalResults,
  monthlyPlan,
  planningTables,
  position,
  savingsProgress,
} from '../domain/planning';
import { analytics, monthRange, expenseFacts } from '../domain/reporting';
import { balance } from '../domain/ledger';
import { metadata } from '../application/seed';
import type { BudgetDefinition, ExpectedIncome, Meta, SavingsGoal } from '../domain/models';
const key = () => crypto.randomUUID(),
  date = '2026-01-01',
  month = '2026-01';
let repo: DexieRepository,
  service: FinanceService,
  bank: string,
  saving: string,
  cardId: string,
  card: string,
  category: string,
  child: string,
  incomeCategory: string;
beforeEach(async () => {
  repo = new DexieRepository('real', `m4-test-${key()}`);
  await repo.initialize();
  service = new FinanceService(repo);
  bank = await service.createAccount(
    { name: 'Cuenta sintética', subtype: 'debit', date, openingCents: 1000000 },
    key(),
  );
  saving = await service.createAccount(
    { name: 'Ahorro sintético', subtype: 'savings', date, openingCents: 100000 },
    key(),
  );
  cardId = await service.cards.create(
    {
      name: 'Tarjeta sintética',
      institution: 'Ejemplo',
      limitCents: 3000000,
      color: '#075e4a',
      status: 'active',
      aliases: [],
    },
    { date, totalDebtCents: 0, billedCents: 0, unbilledCents: 0, futureCents: 0 },
    key(),
  );
  const s = await service.read();
  card = s.cards.find((c) => c.id === cardId)!.accountId;
  const c = s.categories.find((c) => c.direction === 'expense' && c.parentId)!;
  child = c.id;
  category = c.parentId!;
  incomeCategory = s.categories.find((c) => c.direction === 'income')!.id;
});
afterEach(async () => {
  await repo.db.delete();
});
const definition = (): BudgetDefinition => ({
  name: 'Grupo sintético',
  limitCents: 10000,
  categoryIds: [category],
  classification: 'all',
  overall: false,
});
const budget = (patch: Partial<BudgetDefinition & { month: string }> = {}) =>
  service.planning.budget({ ...definition(), month, ...patch }, key());
const spend = (amountCents = 1000, accountId = bank, at = date, categoryId = child) =>
  service.record({
    kind: 'expense',
    amountCents,
    accountId,
    date: at,
    categoryId,
    key: key(),
    merchant: 'Comercio sintético',
  });
const earn = (amountCents = 100000) =>
  service.record({
    kind: 'income',
    amountCents,
    accountId: bank,
    date,
    categoryId: incomeCategory,
    key: key(),
  });
const transfer = (amountCents = 10000, sourceId = bank, destinationId = saving) =>
  service.record({
    kind: 'transfer',
    accountId: sourceId,
    destinationId,
    amountCents,
    date,
    key: key(),
  });
const source = (): Omit<ExpectedIncome, keyof Meta> => ({
  name: 'Fuente sintética',
  amountCents: 100000,
  frequency: 'semimonthly',
  firstDay: 15,
  secondDay: 31,
  startDate: date,
  active: true,
});
const goal = (patch: Partial<Omit<SavingsGoal, keyof Meta>> = {}) =>
  service.planning.goal(
    {
      name: 'Meta sintética',
      targetCents: 200000,
      priority: 5,
      accountId: saving,
      mode: 'earmark',
      allocatedCents: 50000,
      status: 'active',
      ...patch,
    },
    key(),
  );
it('creates, edits, archives, restores and deletes monthly budgets without ledger entries', async () => {
  const before = await service.read(),
    id = await budget();
  await service.planning.budget({ ...definition(), month, limitCents: 20000 }, key(), id);
  expect((await service.read()).budgets[0]!.limitCents).toBe(20000);
  await service.planning.budgetStatus(id, 'archive');
  expect((await service.read()).budgets[0]!.archived).toBe(true);
  await service.planning.budgetStatus(id, 'restore');
  await service.planning.budgetStatus(id, 'delete');
  expect((await service.read()).budgets[0]!.deleted).toBe(true);
  expect((await service.read()).postings).toEqual(before.postings);
});
it('copies a month and edits only the destination; source and template snapshots survive', async () => {
  await budget();
  await service.planning.saveTemplate('Plantilla sintética', month, key());
  const before = (await service.read()).budgets[0]!;
  await service.planning.copyBudgets(month, '2026-02');
  const copy = (await service.read()).budgets.find((b) => b.month === '2026-02')!;
  await service.planning.budget(
    { ...definition(), month: '2026-02', limitCents: 30000 },
    key(),
    copy.id,
  );
  const s = await service.read();
  expect(s.budgets.find((b) => b.id === before.id)).toEqual(before);
  expect(s.budgetTemplates[0]!.definitions[0]!.limitCents).toBe(10000);
});
it('applies templates to future months and rejects overlapping application atomically', async () => {
  await budget();
  const id = key();
  await service.planning.saveTemplate('Plantilla', month, id);
  await service.planning.applyTemplate(id, '2027-01');
  const before = await service.read();
  await expect(service.planning.applyTemplate(id, '2027-01')).rejects.toThrow(/superponen/);
  expect(await service.read()).toEqual(before);
});
it('aggregates parent and selected child only once within a group', async () => {
  await spend(1234);
  await budget({ categoryIds: [category, child] });
  const s = await service.read();
  expect(budgetResult(s, s.budgets[0]!).spent).toBe(1234);
});
it('prevents parent-child and custom-group overlap but permits disjoint classifications', async () => {
  await budget({ classification: 'recurring' });
  await budget({ categoryIds: [child], classification: 'discretionary' });
  const before = await service.read();
  await expect(budget({ categoryIds: [child] })).rejects.toThrow(/superponen/);
  expect(await service.read()).toEqual(before);
});
it.each([
  [7999, 'normal'],
  [8000, 'warning'],
  [9999, 'warning'],
  [10000, 'full'],
  [10001, 'overspent'],
] as const)('computes exact threshold for %i cents', async (amount, status) => {
  await budget();
  await spend(amount);
  const s = await service.read();
  expect(budgetResult(s, s.budgets[0]!)).toMatchObject({ status, remaining: 10000 - amount });
});
it('excludes card payments and transfers from budget consumption and income', async () => {
  await budget();
  await spend(5000, card);
  await transfer();
  await service.cards.payment(
    { cardId, sourceId: bank, amountCents: 3000, date, qualifyingCents: 0, pending: false },
    key(),
  );
  const s = await service.read();
  expect(budgetResult(s, s.budgets[0]!).spent).toBe(5000);
  expect(analytics(s, monthRange(month)).income).toBe(0);
  expect(position(s, date).debt).toBe(2000);
});
it('allocates MSI by due month without duplicating purchases or billing', async () => {
  await budget({ month: '2026-02' });
  const id = await service.cards.purchaseMSI(
    { cardId, categoryId: child, amountCents: 10001, count: 3, date, firstDueDate: '2026-02-01' },
    key(),
  );
  let s = await service.read();
  expect(analytics(s, monthRange(month)).spending).toBe(0);
  const row = s.installments.find((i) => i.planId === id)!;
  await service.cards.bill(row.id);
  s = await service.read();
  expect(budgetResult(s, s.budgets[0]!).spent).toBe(row.amountCents);
  expect(position(s, date).debt).toBe(10001);
  expect(s.installments.reduce((n, i) => n + i.amountCents, 0)).toBe(10001);
});
it('reports only personal shared spending and settles receivables without ordinary income', async () => {
  await budget();
  await service.obligations.shared(
    { kind: 'expense', accountId: card, amountCents: 60000, categoryId: child, date, key: key() },
    20000,
    [{ person: 'Persona sintética', amountCents: 40000 }],
  );
  let s = await service.read();
  expect(budgetResult(s, s.budgets[0]!).spent).toBe(20000);
  expect(analytics(s, monthRange(month)).recoverable).toBe(40000);
  await service.obligations.settle(s.debts[0]!.id, 40000, bank, date, key());
  s = await service.read();
  expect(analytics(s, monthRange(month))).toMatchObject({ income: 0, spending: 20000 });
  expect(position(s, date).receivables).toBe(0);
});
it('pending refunds change no spending; confirmation adjusts its effective month only', async () => {
  const originalId = await spend(10000);
  const id = await service.obligations.refundRequest(
    {
      originalId,
      merchant: 'Ejemplo',
      expectedCents: 4000,
      destinationId: bank,
      requestDate: date,
    },
    key(),
  );
  expect(analytics(await service.read(), monthRange(month)).spending).toBe(10000);
  await service.obligations.receiveRefund(id, 4000, '2026-02-01', key());
  const s = await service.read();
  expect(analytics(s, monthRange(month)).spending).toBe(10000);
  expect(analytics(s, monthRange('2026-02')).spending).toBe(-4000);
});
it('separates expected income from actual ledger income and net worth', async () => {
  const before = await service.read();
  await service.planning.income(source(), key());
  expect((await service.read()).postings).toEqual(before.postings);
  await earn(50000);
  expect(monthlyPlan(await service.read(), month)).toMatchObject({
    expected: 200000,
    income: 50000,
  });
});
it('counts semimonthly payments at month end, including leap February and partial periods', async () => {
  const s = { ...metadata((await service.read()).profile.id), ...source() };
  expect(expectedInMonth(s, '2026-02')).toBe(200000);
  expect(expectedInMonth({ ...s, startDate: '2024-01-01' }, '2024-02')).toBe(200000);
  expect(expectedInMonth({ ...s, startDate: '2026-01-16' }, month)).toBe(100000);
  expect(expectedInMonth({ ...s, active: false }, month)).toBe(0);
});
it('counts anchored weekly, biweekly, custom and monthly dates without floating point money', async () => {
  const s = {
    ...metadata((await service.read()).profile.id),
    ...source(),
    amountCents: 101,
    anchorDate: date,
  };
  expect(expectedInMonth({ ...s, frequency: 'weekly' }, month)).toBe(505);
  expect(expectedInMonth({ ...s, frequency: 'biweekly' }, month)).toBe(303);
  expect(expectedInMonth({ ...s, frequency: 'custom', customDays: 10 }, month)).toBe(404);
  expect(expectedInMonth({ ...s, frequency: 'monthly', anchorDate: '2026-01-31' }, '2026-02')).toBe(
    101,
  );
  expect(expectedInMonth({ ...s, frequency: 'weekly', anchorDate: undefined }, month)).toBe(438);
});
it('calculates fixed and percentage savings targets with exact qualifying net savings', async () => {
  await earn(100001);
  await service.planning.target({ month, mode: 'percentage', amountCents: 0, basisPoints: 1000 });
  const j = await transfer(5000);
  await service.planning.savings({ journalId: j }, key());
  expect(savingsProgress(await service.read(), month)).toMatchObject({
    targetCents: 10000,
    actual: 5000,
    remaining: 5000,
    ratio: 5000,
  });
  await service.planning.target({ month, mode: 'amount', amountCents: 6000, basisPoints: 0 });
  expect(savingsProgress(await service.read(), month).targetCents).toBe(6000);
});
it('designates contributions and withdrawals once; plain transfers never count automatically', async () => {
  const j = await transfer(10000);
  expect(savingsProgress(await service.read(), month).actual).toBe(0);
  await service.planning.savings({ journalId: j }, key());
  await expect(service.planning.savings({ journalId: j }, key())).rejects.toThrow();
  await service.planning.savings(
    { sourceId: saving, destinationId: bank, amountCents: 3000, date },
    key(),
  );
  expect(savingsProgress(await service.read(), month).actual).toBe(7000);
});
it('reverses designated savings in the reversal period without duplicating transfers', async () => {
  const j = await transfer(10000);
  await service.planning.savings({ journalId: j }, key());
  await service.reverse(j, key());
  const s = await service.read(),
    reversal = s.journals.find((x) => x.reversalOf === j)!;
  expect(savingsProgress(s, reversal.effectiveDate.slice(0, 7)).actual).toBe(
    reversal.effectiveDate.startsWith(month) ? 0 : -10000,
  );
});
it('uses account balance for a whole-account goal without new assets', async () => {
  const before = await service.read();
  await goal({ mode: 'whole', allocatedCents: 0 });
  const s = await service.read();
  expect(goalResults(s)[0]!.progress).toBe(100000);
  expect(position(s, date).netWorth).toBe(position(before, date).netWorth);
  expect(s.postings).toEqual(before.postings);
});
it('prevents duplicate whole-account goals and allocations exceeding actual funds', async () => {
  await goal({ mode: 'whole', allocatedCents: 0 });
  await expect(goal()).rejects.toThrow();
  await service.planning.goal(
    { ...(await service.read()).goals[0]!, status: 'archived' },
    key(),
    (await service.read()).goals[0]!.id,
  );
  await goal({ allocatedCents: 60000 });
  await expect(goal({ allocatedCents: 40001 })).rejects.toThrow(/saldo/);
  await goal({ allocatedCents: 40000 });
  expect(goalResults(await service.read()).reduce((a, r) => a + r.progress, 0)).toBe(100000);
});
it('caps backed earmarks after an unrelated withdrawal, by priority, without duplicate funds', async () => {
  await goal({ allocatedCents: 60000, priority: 1 });
  await goal({ allocatedCents: 40000, priority: 2 });
  await transfer(50000, saving, bank);
  const rows = goalResults(await service.read());
  expect(rows.map((r) => r.progress)).toEqual([50000, 0]);
  expect(rows.map((r) => r.shortfall)).toEqual([10000, 40000]);
});
it('rejects savings-to-savings designation and rolls back the attempted transfer', async () => {
  const second = await service.createAccount(
    { name: 'Otra cajita sintética', subtype: 'pocket', date, openingCents: 0 },
    key(),
  );
  const before = await service.read();
  await expect(
    service.planning.savings(
      { sourceId: saving, destinationId: second, amountCents: 100, date },
      key(),
    ),
  ).rejects.toThrow();
  expect(await service.read()).toEqual(before);
});
it('atomically updates goal earmark, transfer and designation and rolls back storage failures', async () => {
  const id = await goal({ allocatedCents: 0 });
  await service.planning.savings(
    { sourceId: bank, destinationId: saving, amountCents: 10000, date, goalId: id },
    key(),
  );
  expect((await service.read()).goals[0]!.allocatedCents).toBe(10000);
  const before = await service.read();
  const fail = () => {
    throw new Error('Synthetic storage failure');
  };
  repo.db.table('savingsEvents').hook('creating', fail);
  await expect(
    service.planning.savings(
      { sourceId: bank, destinationId: saving, amountCents: 10000, date, goalId: id },
      key(),
    ),
  ).rejects.toThrow();
  repo.db.table('savingsEvents').hook('creating').unsubscribe(fail);
  expect(await service.read()).toEqual(before);
});
it('reconstructs dated net worth, recognizes full card debt and never fabricates pre-baseline data', async () => {
  await spend(25000, card, '2026-02-01');
  const s = await service.read();
  expect(position(s, '2025-12-31')).toMatchObject({ available: false, netWorth: 0 });
  expect(position(s, date)).toMatchObject({ liquid: 1100000, debt: 0, netWorth: 1100000 });
  expect(position(s, '2026-02-01')).toMatchObject({
    debt: 25000,
    netWorth: 1075000,
    liquidLessLiabilities: 1075000,
  });
});
it('filters historical ranges, account, category descendants, merchant and missing nature', async () => {
  await spend(1000, bank, date);
  await spend(2000, card, '2026-02-01');
  const s = await service.read();
  expect(
    analytics(s, {
      start: date,
      end: '2026-02-28',
      accountId: card,
      categoryId: category,
      merchant: 'sintético',
      nature: 'none',
    }).spending,
  ).toBe(2000);
  expect(analytics(s, monthRange(month)).spending).toBe(1000);
});
it('retains uncategorized report facts instead of silently dropping them', async () => {
  const j = await spend();
  const s = await service.read();
  delete s.journals.find((x) => x.id === j)!.categoryId;
  expect(analytics(s, monthRange(month)).byCategory).toEqual([
    { name: 'Sin categoría', cents: 1000 },
  ]);
  expect(expenseFacts(s)).toHaveLength(1);
});
it('excludes opening and reconciliation from income, spending and qualifying savings', async () => {
  const s = await service.read();
  expect(analytics(s, monthRange(month))).toMatchObject({ income: 0, spending: 0 });
  expect(savingsProgress(s, month).actual).toBe(0);
});
it('keeps historical information-only records visible and outside ledger totals', async () => {
  const before = await service.read();
  await service.planning.information({ date, direction: 'expense', amountCents: 999999 }, key());
  const s = await service.read(),
    r = analytics(s, monthRange(month));
  expect(r.information).toHaveLength(1);
  expect(r.spending).toBe(0);
  expect(s.postings).toEqual(before.postings);
  expect(balance(s, bank)).toBe(1000000);
});
it('subtracts recurring commitments only once from an inclusive monthly budget', async () => {
  await budget();
  await service.obligations.recurring(
    {
      name: 'Servicio sintético',
      categoryId: child,
      amountCents: 3000,
      variable: false,
      frequency: 'monthly',
      startDate: date,
      anchorDate: date,
      accountId: bank,
      reminder: false,
    },
    key(),
    date,
  );
  await service.planning.income(source(), key());
  expect(monthlyPlan(await service.read(), month)).toMatchObject({
    commitments: 3000,
    discretionary: 7000,
    margin: 190000,
  });
  await budget({ overall: true, categoryIds: [], limitCents: 20000 });
  expect(monthlyPlan(await service.read(), month)).toMatchObject({
    commitments: 3000,
    discretionary: 17000,
    margin: 180000,
  });
});
it('round trips all M4 entities and preserves them after reopening the database', async () => {
  await budget();
  await service.planning.saveTemplate('Ejemplo', month, key());
  await service.planning.income(source(), key());
  await service.planning.target({ month, mode: 'amount', amountCents: 1000, basisPoints: 0 });
  await goal();
  await service.planning.savings({ journalId: await transfer() }, key());
  await service.planning.information({ date, direction: 'income', amountCents: 1000 }, key());
  const backup = await service.exportBackup();
  expect(backup.version).toBe(4);
  await service.restore(await service.previewBackup(JSON.stringify(backup)));
  repo.db.close();
  await repo.db.open();
  const s = await service.read();
  for (const table of planningTables) expect(s[table]).toEqual(backup.state[table]);
});
it('migrates genuine M3 database and v3 backup preserving every existing row', async () => {
  await spend();
  const before = await service.read(),
    old = new Dexie(`legacy-m3-${key()}`);
  const schema = Object.fromEntries(
    repo.db.tables
      .filter((t) => !planningTables.includes(t.name as (typeof planningTables)[number]))
      .map((t) => [
        t.name,
        [t.schema.primKey.src, ...t.schema.indexes.map((i) => i.src)].join(','),
      ]),
  );
  old.version(3).stores(schema);
  await old.open();
  await old.table('profiles').add(before.profile);
  for (const name of Object.keys(schema).filter((n) => n !== 'profiles'))
    await old.table(name).bulkAdd(before[name as Exclude<keyof typeof before, 'profile'>]);
  old.close();
  const migrated = new DexieRepository('real', old.name);
  try {
    await migrated.initialize();
    const s = await migrated.read();
    expect(canonical(s)).toEqual(canonical(before));
    expect(migrated.db.verno).toBe(4);
  } finally {
    await migrated.db.delete();
  }
  const legacy = Object.fromEntries(
    Object.entries(before).filter(
      ([name]) => !planningTables.includes(name as (typeof planningTables)[number]),
    ),
  );
  const backup = await service.previewBackup(
    JSON.stringify({
      format: 'finanzas-local',
      version: 3,
      exportedAt: new Date().toISOString(),
      state: legacy,
    }),
  );
  expect(canonical(backup.state)).toEqual(canonical(JSON.parse(JSON.stringify(before))));
});

function canonical(s: object) {
  return Object.fromEntries(
    Object.entries(s).map(([k, v]) => [
      k,
      Array.isArray(v) ? [...v].sort((a, b) => a.id.localeCompare(b.id)) : v,
    ]),
  );
}
it('reversal also removes the linked goal earmark and preserves the original event', async () => {
  const id = await goal({ allocatedCents: 0 });
  await service.planning.savings(
    { sourceId: bank, destinationId: saving, amountCents: 10000, date, goalId: id },
    key(),
  );
  const s = await service.read();
  await service.reverse(s.savingsEvents[0]!.journalId, key());
  const after = await service.read();
  expect(after.goals[0]!.allocatedCents).toBe(0);
  expect(after.savingsEvents).toEqual(s.savingsEvents);
});
it('reconciliation changes dated net worth but never ordinary income or expense', async () => {
  await service.reconcile(bank, '2026-02-01', 999000, 1000000, 'Ajuste sintético', key());
  const s = await service.read();
  expect(analytics(s, { start: date, end: '2026-02-28' })).toMatchObject({
    income: 0,
    spending: 0,
  });
  expect(position(s, date).netWorth).toBe(1100000);
  expect(position(s, '2026-02-01').netWorth).toBe(1099000);
  expect(position(s, '2026-02-01').reconciled).toHaveLength(1);
});
it('safe money extremes cannot overflow visual budget percentages', async () => {
  await budget({ limitCents: 1 });
  const s = await service.read();
  const fake = structuredClone(s);
  const journal = {
    ...metadata(s.profile.id),
    kind: 'expense' as const,
    effectiveDate: date,
    postingDate: date,
    status: 'confirmed' as const,
    idempotencyKey: key(),
    categoryId: category,
  };
  fake.journals.push(journal);
  fake.postings.push({
    ...metadata(s.profile.id),
    journalId: journal.id,
    accountId: s.categories.find((c) => c.id === category)!.ledgerAccountId,
    signedCents: Number.MAX_SAFE_INTEGER,
  });
  expect(budgetResult(fake, fake.budgets[0]!).status).toBe('overspent');
  expect(Number.isSafeInteger(budgetResult(fake, fake.budgets[0]!).ratio)).toBe(true);
});

it('reports confirmed MSI refunds separately without subtracting them twice from allocations', async () => {
  const plan = await service.cards.purchaseMSI(
    { cardId, categoryId: child, amountCents: 10000, count: 2, date, firstDueDate: '2026-02-01' },
    key(),
  );
  const before = await service.read(),
    originalId = before.plans.find((p) => p.id === plan)!.purchaseJournalId!;
  await service.cards.credit(
    {
      cardId,
      kind: 'refund',
      originalId,
      categoryId: child,
      amountCents: 2000,
      date,
      reason: 'Ajuste sintético',
      schedule: before.installments
        .filter((i) => i.planId === plan)
        .map((i) => ({ id: i.id, dueDate: i.dueDate, amountCents: 4000 })),
    },
    key(),
  );
  const s = await service.read();
  expect(analytics(s, monthRange(month))).toMatchObject({ confirmedRefunds: 2000, spending: 0 });
  expect(analytics(s, monthRange('2026-02')).spending).toBe(4000);
});
it('rejects corrupt archived budget references in backups without changing local data', async () => {
  const id = await budget();
  await service.planning.budgetStatus(id, 'archive');
  const backup = await service.exportBackup();
  backup.state.budgets[0]!.categoryIds = [key()];
  const before = await service.read();
  await expect(service.restore(backup)).rejects.toThrow();
  expect(await service.read()).toEqual(before);
});
