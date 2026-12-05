import { planningTables } from '../domain/planning';
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, afterEach, it, expect } from 'vitest';
import { DexieRepository } from '../infrastructure/dexie';
import { FinanceService } from '../application/services';
import { balance, dashboard } from '../domain/ledger';
import {
  debtRemaining,
  debtStatus,
  occurrenceDate,
  percentageShares,
  obligationTables,
  upcomingSummary,
} from '../domain/obligations';
import type { RecurringInput } from '../application/obligationService';
let repo: DexieRepository, service: FinanceService, bank: string, card: string, category: string;
const key = () => crypto.randomUUID(),
  date = '2026-01-01';
beforeEach(async () => {
  repo = new DexieRepository('real', `m3-test-${key()}`);
  await repo.initialize();
  service = new FinanceService(repo);
  bank = await service.createAccount(
    { name: 'Cuenta sintética', subtype: 'debit', date, openingCents: 1000000 },
    key(),
  );
  const cardId = await service.cards.create(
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
  category = s.categories.find((c) => c.direction === 'expense')!.id;
});
afterEach(async () => {
  await repo.db.delete();
});
const input = (): RecurringInput => ({
  name: 'Servicio sintético',
  categoryId: category,
  amountCents: 10000,
  variable: false,
  frequency: 'monthly',
  startDate: date,
  anchorDate: '2026-01-31',
  accountId: bank,
  reminder: true,
});
const expense = (amount = 60000, accountId = card) =>
  service.record({
    kind: 'expense',
    amountCents: amount,
    accountId,
    categoryId: category,
    date,
    key: key(),
  });
async function shared() {
  const j = await service.obligations.shared(
    {
      kind: 'expense',
      amountCents: 60000,
      accountId: card,
      categoryId: category,
      date,
      key: key(),
    },
    30000,
    [{ person: 'Persona sintética', amountCents: 30000 }],
  );
  const s = await service.read();
  return { j, d: s.debts[0]! };
}
async function refund(amount = 45000, source = card, destination = card) {
  const originalId = await expense(60000, source);
  const id = await service.obligations.refundRequest(
    {
      originalId,
      merchant: 'Comercio sintético',
      expectedCents: amount,
      destinationId: destination,
      requestDate: date,
    },
    key(),
  );
  return { id, originalId };
}
it('generates monthly expected occurrences without changing balances; rerun is idempotent', async () => {
  const before = await service.read();
  await service.obligations.recurring(input(), key(), '2026-03-31');
  await service.obligations.generate('2026-03-31');
  const s = await service.read();
  expect(s.occurrences.map((o) => o.scheduledDate).sort()).toEqual([
    '2026-01-31',
    '2026-02-28',
    '2026-03-31',
  ]);
  expect(s.postings).toEqual(before.postings);
});
it('supports all frequencies and exact percentage splits', () => {
  for (const [frequency, expected] of [
    ['weekly', '2026-02-07'],
    ['biweekly', '2026-02-14'],
    ['quarterly', '2026-04-30'],
    ['semiannual', '2026-07-31'],
    ['annual', '2027-01-31'],
    ['custom', '2026-02-03'],
  ] as const)
    expect(occurrenceDate({ ...input(), frequency, customDays: 3 }, 1)).toBe(expected);
  expect(percentageShares(10001, [3333, 3333])).toEqual([3333, 3333]);
  expect(() => percentageShares(100, [9000, 2000])).toThrow();
});
it('confirms a recurring payment once with modified actual source/date/amount', async () => {
  await service.obligations.recurring(input(), key(), '2026-01-31');
  const o = (await service.read()).occurrences[0]!;
  await service.obligations.confirmOccurrence(
    o.id,
    { amountCents: 12000, date, accountId: card },
    key(),
  );
  await expect(
    service.obligations.confirmOccurrence(
      o.id,
      { amountCents: 12000, date, accountId: card },
      key(),
    ),
  ).rejects.toThrow();
  expect(balance(await service.read(), card)).toBe(-12000);
  expect(dashboard(await service.read(), '2026-01').expenses).toBe(12000);
});
it('links an existing expense without posting it again and prevents reuse/reversal', async () => {
  await service.obligations.recurring(input(), key(), '2026-02-28');
  const id = await expense(13000, bank),
    before = await service.read();
  await service.obligations.confirmOccurrence(
    before.occurrences[0]!.id,
    { amountCents: 1, date, accountId: card, existingId: id },
    key(),
  );
  expect((await service.read()).postings).toEqual(before.postings);
  await expect(
    service.obligations.confirmOccurrence(
      before.occurrences[1]!.id,
      { amountCents: 1, date, accountId: card, existingId: id },
      key(),
    ),
  ).rejects.toThrow();
  await expect(service.reverse(id, key())).rejects.toThrow();
});
it('pauses/resumes/archives generation and keeps resolved occurrence history', async () => {
  const id = await service.obligations.recurring(input(), key(), '2026-01-31');
  await service.obligations.recurringStatus(id, 'paused');
  await service.obligations.generate('2026-03-31');
  expect((await service.read()).occurrences).toHaveLength(1);
  await service.obligations.recurringStatus(id, 'active');
  await service.obligations.generate('2026-02-28');
  const o = (await service.read()).occurrences[0]!;
  await service.obligations.occurrence(o.id, 'reschedule', '2026-02-02');
  await service.obligations.occurrence(o.id, 'skip');
  await service.obligations.recurringStatus(id, 'archived');
  await service.obligations.generate('2026-03-31');
  expect((await service.read()).occurrences).toHaveLength(2);
});
it('rejects invalid recurrence configuration atomically', async () => {
  const before = await service.read();
  await expect(
    service.obligations.recurring(
      { ...input(), frequency: 'custom', customDays: 0 },
      key(),
      '2026-03-31',
    ),
  ).rejects.toThrow();
  expect(await service.read()).toEqual(before);
});
it('shared card purchase creates 600 debt, 300 spending and 300 receivable atomically', async () => {
  await shared();
  const s = await service.read();
  expect(balance(s, card)).toBe(-60000);
  expect(dashboard(s, '2026-01')).toMatchObject({
    expenses: 30000,
    receivables: 30000,
    netWorth: 970000,
  });
});
it('partial reimbursement 100 then remainder closes receivable without income', async () => {
  const { d } = await shared();
  await service.obligations.settle(d.id, 10000, bank, date, key());
  let s = await service.read();
  expect(debtRemaining(s, d)).toBe(20000);
  expect(debtStatus(s, d)).toBe('partial');
  await service.obligations.settle(d.id, 20000, bank, date, key());
  s = await service.read();
  expect(debtStatus(s, d)).toBe('settled');
  expect(balance(s, bank)).toBe(1030000);
  expect(dashboard(s, '2026-01').income).toBe(0);
  await expect(service.obligations.settle(d.id, 1, bank, date, key())).rejects.toThrow();
});
it('supports multiple and unidentified counterparties', async () => {
  await service.obligations.shared(
    {
      kind: 'expense',
      amountCents: 60000,
      accountId: bank,
      categoryId: category,
      date,
      key: key(),
    },
    10000,
    [{ amountCents: 20000 }, { person: 'Persona B sintética', amountCents: 30000 }],
  );
  const s = await service.read();
  expect(s.debts).toHaveLength(2);
  expect(s.debts.some((d) => d.person === undefined)).toBe(true);
  expect(dashboard(s, '2026-01').receivables).toBe(50000);
});
it('converts an expense without a second card charge and rejects a second conversion', async () => {
  const j = await expense();
  await service.obligations.convertShared(j, 30000, [{ amountCents: 30000 }], date, key());
  expect(balance(await service.read(), card)).toBe(-60000);
  await expect(
    service.obligations.convertShared(j, 30000, [{ amountCents: 30000 }], date, key()),
  ).rejects.toThrow();
});
it('rejects a mismatched shared split and rolls back the purchase', async () => {
  const before = await service.read();
  await expect(
    service.obligations.shared(
      {
        kind: 'expense',
        amountCents: 60000,
        accountId: card,
        categoryId: category,
        date,
        key: key(),
      },
      30000,
      [{ amountCents: 30001 }],
    ),
  ).rejects.toThrow();
  expect(await service.read()).toEqual(before);
});
it('loan principal and repayment are never ordinary income or expense', async () => {
  const d = await service.obligations.loan(
    { direction: 'receivable', amountCents: 100000, date, accountId: bank },
    key(),
  );
  await service.obligations.settle(d, 40000, bank, date, key());
  const s = await service.read();
  expect(debtRemaining(s, s.debts[0]!)).toBe(60000);
  expect(dashboard(s, '2026-01')).toMatchObject({ income: 0, expenses: 0, netWorth: 1000000 });
});
it('records and settles a payable without ordinary income or expenses', async () => {
  const d = await service.obligations.loan(
    { direction: 'payable', amountCents: 100000, date, accountId: bank },
    key(),
  );
  expect(balance(await service.read(), bank)).toBe(1100000);
  await service.obligations.settle(d, 100000, bank, date, key());
  expect(dashboard(await service.read(), '2026-01')).toMatchObject({
    income: 0,
    expenses: 0,
    payables: 0,
    netWorth: 1000000,
  });
});
it('links a historical income to a payable through audited reclassification', async () => {
  const s = await service.read(),
    incomeCategory = s.categories.find((c) => c.direction === 'income')!.id;
  const j = await service.record({
    kind: 'income',
    amountCents: 100000,
    accountId: bank,
    categoryId: incomeCategory,
    date,
    key: key(),
  });
  await service.obligations.loan(
    { direction: 'payable', amountCents: 100000, date, accountId: bank, linkedJournalId: j },
    key(),
  );
  expect(dashboard(await service.read(), '2026-01')).toMatchObject({ income: 0, payables: 100000 });
});
it('cancellation requires a reason and explicit equity adjustment preserving settlement history', async () => {
  const d = await service.obligations.loan(
    { direction: 'receivable', amountCents: 10000, date, accountId: bank },
    key(),
  );
  await service.obligations.settle(d, 1000, bank, date, key());
  await expect(service.obligations.cancelDebt(d, date, '', key())).rejects.toThrow();
  await service.obligations.cancelDebt(d, date, 'Acuerdo sintético', key());
  const s = await service.read();
  expect(debtStatus(s, s.debts[0]!)).toBe('cancelled');
  expect(s.settlements).toHaveLength(1);
  expect(dashboard(s, '2026-01').expenses).toBe(0);
});
it('pending 450 merchant refund never changes confirmed balances', async () => {
  const { id } = await refund();
  const before = await service.read();
  await service.obligations.refundStatus(id, 'requested');
  await service.obligations.refundStatus(id, 'approved');
  expect((await service.read()).postings).toEqual(before.postings);
  expect(balance(await service.read(), card)).toBe(-60000);
});
it('received refund reuses financial adjustment, rejects duplicate confirmation', async () => {
  const { id } = await refund();
  await service.obligations.receiveRefund(id, 45000, date, key());
  const s = await service.read();
  expect(balance(s, card)).toBe(-15000);
  expect(dashboard(s, '2026-01').expenses).toBe(15000);
  expect(s.refundRequests[0]!.status).toBe('received');
  await expect(service.obligations.receiveRefund(id, 45000, date, key())).rejects.toThrow();
});
it('supports partial refunds to a bank and links an existing refund without duplication', async () => {
  const { id, originalId } = await refund(45000, bank, bank);
  await service.obligations.receiveRefund(id, 10000, date, key());
  expect((await service.read()).refundRequests[0]!.status).toBe('planned');
  const j = await service.cards.credit(
    {
      destinationId: bank,
      kind: 'refund',
      amountCents: 35000,
      categoryId: category,
      date,
      originalId,
    },
    key(),
  );
  const before = await service.read();
  await service.obligations.receiveRefund(id, 35000, date, key(), j);
  expect((await service.read()).postings).toEqual(before.postings);
});
it('caps refunds across multiple requests against the original transaction', async () => {
  const { id, originalId } = await refund();
  await service.obligations.receiveRefund(id, 45000, date, key());
  const other = await service.obligations.refundRequest(
    {
      originalId,
      merchant: 'Otro reclamo sintético',
      expectedCents: 45000,
      destinationId: card,
      requestDate: date,
    },
    key(),
  );
  const before = await service.read();
  await expect(service.obligations.receiveRefund(other, 45000, date, key())).rejects.toThrow();
  expect(await service.read()).toEqual(before);
});
it('rejects received refunds with dates before the request and closed requests', async () => {
  const { id } = await refund();
  await service.obligations.refundStatus(id, 'rejected');
  await expect(service.obligations.receiveRefund(id, 1, date, key())).rejects.toThrow();
});
it('does not add recurring card charges to projected cash payments', async () => {
  await service.obligations.recurring({ ...input(), accountId: card }, key(), '2026-01-31');
  expect(upcomingSummary(await service.read())).toMatchObject({
    cash: 0,
    cardCharges: 10000,
    cardPayments: 0,
  });
});
it('backs up/restores all M3 entities and rejects corrupt references atomically', async () => {
  await shared();
  await refund();
  await service.obligations.recurring(input(), key(), '2026-02-28');
  const backup = await service.exportBackup();
  expect(backup.version).toBe(4);
  await service.restore(backup);
  const s = await service.read();
  for (const table of obligationTables) expect(s[table]).toEqual(backup.state[table]);
  const bad = structuredClone(backup);
  bad.state.debts[0]!.accountId = key();
  await expect(service.restore(bad)).rejects.toThrow();
  expect(await service.read()).toEqual(s);
});
it('rolls back all writes when saving a related shared receivable fails', async () => {
  const before = await service.read();
  const fail = () => {
    throw new Error('synthetic failure');
  };
  repo.db.table('debts').hook('creating', fail);
  await expect(shared()).rejects.toThrow();
  repo.db.table('debts').hook('creating').unsubscribe(fail);
  expect(await service.read()).toEqual(before);
});
it('migrates a genuine M2 database and normalizes a v2 backup without ledger changes', async () => {
  await expense();
  const before = await service.read();
  const old = new Dexie(`legacy-m2-${key()}`);
  const schema = Object.fromEntries(
    repo.db.tables
      .filter(
        (t) =>
          ![...obligationTables, ...planningTables].includes(
            t.name as (typeof obligationTables)[number],
          ),
      )
      .map((t) => [
        t.name,
        [t.schema.primKey.src, ...t.schema.indexes.map((i) => i.src)].join(','),
      ]),
  );
  old.version(2).stores(schema);
  await old.open();
  await old.table('profiles').add(before.profile);
  for (const name of Object.keys(schema).filter((n) => n !== 'profiles'))
    await old.table(name).bulkAdd(before[name as Exclude<keyof typeof before, 'profile'>]);
  old.close();
  const migrated = new DexieRepository('real', old.name);
  try {
    await migrated.initialize();
    const s = await migrated.read();
    expect(s.postings).toEqual(before.postings);
    expect(s.cards).toEqual(before.cards);
    for (const table of obligationTables) expect(s[table]).toEqual([]);
    expect(migrated.db.verno).toBe(4);
  } finally {
    await migrated.db.delete();
  }
  const legacy = Object.fromEntries(
    Object.entries(before).filter(
      ([name]) =>
        ![...obligationTables, ...planningTables].includes(
          name as (typeof obligationTables)[number],
        ),
    ),
  );
  const preview = await service.previewBackup(
    JSON.stringify({
      format: 'finanzas-local',
      version: 2,
      exportedAt: new Date().toISOString(),
      state: legacy,
    }),
  );
  expect(preview.state.postings).toEqual(JSON.parse(JSON.stringify(before.postings)));
  expect(preview.version).toBe(4);
});
it('recurrence edits preserve occurrence snapshots and apply new estimates to future dates', async () => {
  const id = await service.obligations.recurring(input(), key(), '2026-01-31');
  const before = (await service.read()).occurrences;
  await service.obligations.recurring({ ...input(), amountCents: 20000 }, key(), '2026-02-28', id);
  const s = await service.read();
  expect(s.occurrences.find((o) => o.scheduledDate === '2026-01-31')).toEqual(before[0]);
  expect(s.occurrences.find((o) => o.scheduledDate === '2026-02-28')!.amountCents).toBe(20000);
});
it('rejects recurring confirmation from an inactive card and preserves the plan', async () => {
  await service.obligations.recurring(input(), key(), '2026-01-31');
  const s = await service.read(),
    c = s.cards[0]!;
  await service.cards.configure(c.id, {
    name: 'Tarjeta sintética',
    institution: 'Ejemplo',
    color: c.color,
    aliases: [],
    status: 'blocked',
  });
  const before = await service.read();
  await expect(
    service.obligations.confirmOccurrence(
      before.occurrences[0]!.id,
      { amountCents: 10000, date, accountId: card },
      key(),
    ),
  ).rejects.toThrow();
  expect(await service.read()).toEqual(before);
});
it('editing personal details leaves principal and original ledger untouched', async () => {
  const id = await service.obligations.loan(
    { direction: 'payable', amountCents: 10000, date, accountId: bank },
    key(),
  );
  const before = await service.read();
  await service.obligations.editDebt(
    id,
    'Persona de prueba',
    '2026-02-01',
    undefined,
    'Nota sintética',
  );
  const s = await service.read();
  expect(s.postings).toEqual(before.postings);
  expect(s.debts[0]!.person).toBe('Persona de prueba');
});
it('rejects duplicate settlement idempotency keys and overpayments without changing balances', async () => {
  const id = await service.obligations.loan(
      { direction: 'receivable', amountCents: 10000, date, accountId: bank },
      key(),
    ),
    token = key();
  await service.obligations.settle(id, 3000, bank, date, token);
  const before = await service.read();
  await expect(service.obligations.settle(id, 3000, bank, date, token)).rejects.toThrow();
  await expect(service.obligations.settle(id, 7001, bank, date, key())).rejects.toThrow();
  expect(await service.read()).toEqual(before);
});
it('rejects a refund received before its request and an unrelated existing refund', async () => {
  const originalId = await expense();
  const id = await service.obligations.refundRequest(
    {
      originalId,
      merchant: 'Comercio sintético',
      expectedCents: 45000,
      destinationId: card,
      requestDate: '2026-01-02',
    },
    key(),
  );
  const before = await service.read();
  await expect(service.obligations.receiveRefund(id, 45000, date, key())).rejects.toThrow();
  expect(await service.read()).toEqual(before);
  const other = await expense();
  const j = await service.cards.credit(
    {
      destinationId: card,
      kind: 'refund',
      originalId: other,
      amountCents: 10000,
      date: '2026-01-02',
      categoryId: category,
    },
    key(),
  );
  await expect(
    service.obligations.receiveRefund(id, 10000, '2026-01-02', key(), j),
  ).rejects.toThrow();
});
it('tracks an MSI refund by linking the M2 schedule-adjusted journal once', async () => {
  const c = (await service.read()).cards[0]!;
  const plan = await service.cards.purchaseMSI(
    {
      cardId: c.id,
      categoryId: category,
      amountCents: 60000,
      date,
      count: 2,
      firstDueDate: '2026-02-01',
    },
    key(),
  );
  let s = await service.read();
  const originalId = s.plans.find((p) => p.id === plan)!.purchaseJournalId!;
  const request = await service.obligations.refundRequest(
    {
      originalId,
      merchant: 'Comercio sintético',
      expectedCents: 20000,
      destinationId: card,
      requestDate: date,
    },
    key(),
  );
  const schedule = s.installments
    .filter((i) => i.planId === plan)
    .map((i) => ({ id: i.id, dueDate: i.dueDate, amountCents: 20000 }));
  const j = await service.cards.credit(
    {
      cardId: c.id,
      kind: 'refund',
      originalId,
      amountCents: 20000,
      categoryId: category,
      date,
      schedule,
      reason: 'Devolución sintética',
    },
    key(),
  );
  s = await service.read();
  await service.obligations.receiveRefund(request, 20000, date, key(), j);
  expect((await service.read()).postings).toEqual(s.postings);
  expect(balance(await service.read(), card)).toBe(-40000);
});
it('rejects corrupt M3 backup settlement metadata and rolls back restore failure', async () => {
  const { d } = await shared();
  await service.obligations.settle(d.id, 10000, bank, date, key());
  const backup = await service.exportBackup(),
    bad = structuredClone(backup);
  bad.state.settlements[0]!.amountCents = 99999;
  await expect(service.restore(bad)).rejects.toThrow();
  const before = await service.read();
  const fail = () => {
    throw new Error('synthetic restore failure');
  };
  repo.db.table('settlements').hook('creating', fail);
  await expect(service.restore(backup)).rejects.toThrow();
  repo.db.table('settlements').hook('creating').unsubscribe(fail);
  expect(await service.read()).toEqual(before);
});
it('edits open refund metadata without changing balances and locks edits after receipt', async () => {
  const { id, originalId } = await refund();
  const input = {
    originalId,
    merchant: 'Comercio corregido sintético',
    expectedCents: 40000,
    destinationId: card,
    requestDate: date,
  };
  const before = await service.read();
  await service.obligations.editRefund(id, input);
  expect((await service.read()).postings).toEqual(before.postings);
  await service.obligations.receiveRefund(id, 10000, date, key());
  await expect(service.obligations.editRefund(id, input)).rejects.toThrow();
});
