import { planningTables } from '../domain/planning';
import { obligationTables } from '../domain/obligations';
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, afterEach, describe, it, expect } from 'vitest';
import { DexieRepository } from '../infrastructure/dexie';
import { FinanceService } from '../application/services';
import type { CardConfig, OpeningInput, StatementInput } from '../application/cardService';
import { balance, dashboard } from '../domain/ledger';
import {
  cardSummary,
  cardTables,
  currentStatements,
  statementRemaining,
  splitInstallments,
  monthDate,
  allocatedExpenses,
} from '../domain/cards';

let repo: DexieRepository;
let service: FinanceService;
const key = () => crypto.randomUUID();
const date = '2026-01-02';
const config: CardConfig = {
  name: 'Tarjeta sintética',
  institution: 'Banco de ejemplo',
  limitCents: 3000000,
  closingDay: 1,
  dueDay: 20,
  color: '#075e4a',
  status: 'active',
  aliases: [],
  annualRate: '45.123456',
};
beforeEach(async () => {
  repo = new DexieRepository('real', `cards-test-${key()}`);
  await repo.initialize();
  service = new FinanceService(repo);
});
afterEach(async () => {
  await repo.db.delete();
});
const create = (
  opening: OpeningInput = {
    date,
    totalDebtCents: 0,
    billedCents: 0,
    unbilledCents: 0,
    futureCents: 0,
  },
) => service.cards.create(config, opening, key());
const cat = async (direction = 'expense') =>
  (await service.read()).categories.find((c) => c.direction === direction)!.id;
const bank = () =>
  service.createAccount(
    { name: 'Banco sintético', subtype: 'debit', openingCents: 2000000, date },
    key(),
  );
const summary = async (id: string) => {
  const s = await service.read();
  return cardSummary(
    s,
    s.cards.find((c) => c.id === id)!,
  );
};
async function scenario() {
  const sourceId = await bank();
  const cardId = await create({
    date,
    totalDebtCents: 900000,
    billedCents: 600000,
    unbilledCents: 250000,
    futureCents: 50000,
    reportedAvailableCents: 2090000,
  });
  const statement: StatementInput = {
    cardId,
    periodStart: '2025-12-02',
    closingDate: '2026-01-01',
    dueDate: '2026-01-20',
    balanceCents: 600000,
    requiredCents: 600000,
    minimumCents: 100000,
    settledBeforeTrackingCents: 0,
    futureCents: 50000,
  };
  const root = await service.cards.statement(statement, key());
  return { sourceId, cardId, root, statement };
}
describe('M2 cards, snapshots and payments', () => {
  it('creates multiple cards from one institution without creating ordinary income', async () => {
    const a = await create();
    const b = await create();
    expect(a).not.toBe(b);
    expect((await service.read()).cards).toHaveLength(2);
    expect(dashboard(await service.read(), '2026-01')).toMatchObject({ income: 0, expenses: 0 });
  });
  it('keeps unknown opening balances unverified and later initializes once', async () => {
    const id = await create({ date });
    expect((await summary(id)).account.confirmed).toBe(false);
    await service.cards.initialize(id, { date, totalDebtCents: 0, futureCents: 0 });
    await expect(service.cards.initialize(id, { date, totalDebtCents: 1 })).rejects.toThrow();
  });
  it('rejects an inconsistent opening breakdown atomically', async () => {
    await expect(
      create({
        date,
        totalDebtCents: 900000,
        billedCents: 600000,
        unbilledCents: 200000,
        futureCents: 50000,
      }),
    ).rejects.toThrow();
    expect((await service.read()).cards).toHaveLength(0);
  });
  it('matches 30000 limit / 9000 debt and full 6000 payment without a second expense', async () => {
    const { cardId, sourceId, root } = await scenario();
    const before = await service.read();
    expect(await summary(cardId)).toMatchObject({
      debt: 900000,
      available: 2100000,
      remaining: 600000,
      future: 50000,
      unbilledEstimate: 250000,
      discrepancy: -10000,
    });
    await service.cards.payment(
      {
        cardId,
        sourceId,
        amountCents: 600000,
        date,
        qualifyingCents: 600000,
        statementRootId: root,
        pending: false,
      },
      key(),
    );
    expect(await summary(cardId)).toMatchObject({ debt: 300000, available: 2700000, remaining: 0 });
    const after = await service.read();
    expect(after.statements).toEqual(before.statements);
    expect(balance(after, sourceId)).toBe(1400000);
    expect(dashboard(after, '2026-01')).toMatchObject({
      expenses: 0,
      netWorth: 1100000,
      cashFlow: -600000,
    });
  });
  it('supports partial payments and unrelated new purchases without increasing old statement due', async () => {
    const { cardId, sourceId, root } = await scenario();
    await service.cards.payment(
      {
        cardId,
        sourceId,
        amountCents: 400000,
        date,
        qualifyingCents: 400000,
        statementRootId: root,
        pending: false,
      },
      key(),
    );
    const a = (await summary(cardId)).account.id;
    const expense = await cat();
    await service.record({
      kind: 'expense',
      accountId: a,
      amountCents: 50000,
      categoryId: expense,
      date,
      postingDate: '2026-01-03',
      merchant: 'Tienda sintética',
      key: key(),
    });
    expect(await summary(cardId)).toMatchObject({ debt: 550000, remaining: 200000 });
    expect(balance(await service.read(), sourceId)).toBe(1600000);
    expect(dashboard(await service.read(), '2026-01').expenses).toBe(50000);
  });
  it('holds pending payments outside the ledger then confirms once', async () => {
    const { cardId, sourceId, root } = await scenario();
    const token = key();
    const input = {
      cardId,
      sourceId,
      amountCents: 10000,
      date,
      qualifyingCents: 10000,
      statementRootId: root,
      pending: true,
    };
    const p = await service.cards.payment(input, token);
    expect((await summary(cardId)).debt).toBe(900000);
    await expect(service.cards.payment(input, token)).rejects.toThrow();
    await service.cards.confirmPayment(p);
    expect((await summary(cardId)).debt).toBe(890000);
    await expect(service.cards.confirmPayment(p)).rejects.toThrow();
    const cancelled = await service.cards.payment(input, key());
    await service.cards.cancelPayment(cancelled);
    await expect(service.cards.confirmPayment(cancelled)).rejects.toThrow();
  });
  it('allows overpayment and presents card credit as an asset', async () => {
    const { cardId, sourceId, root } = await scenario();
    await service.cards.payment(
      {
        cardId,
        sourceId,
        amountCents: 1000000,
        date,
        qualifyingCents: 600000,
        statementRootId: root,
        pending: false,
      },
      key(),
    );
    expect(await summary(cardId)).toMatchObject({
      debt: 0,
      credit: 100000,
      available: 3100000,
      remaining: 0,
    });
    expect(dashboard(await service.read(), '2026-01')).toMatchObject({
      assets: 1100000,
      debt: 0,
      netWorth: 1100000,
      expenses: 0,
    });
  });
  it('rejects cross-card, pre-cutoff and excessive statement allocations', async () => {
    const { cardId, sourceId, root } = await scenario();
    const other = await create();
    await expect(
      service.cards.payment(
        {
          cardId: other,
          sourceId,
          amountCents: 100,
          date,
          qualifyingCents: 100,
          statementRootId: root,
          pending: false,
        },
        key(),
      ),
    ).rejects.toThrow();
    await expect(
      service.cards.payment(
        {
          cardId,
          sourceId,
          amountCents: 100,
          date,
          qualifyingCents: 101,
          statementRootId: root,
          pending: false,
        },
        key(),
      ),
    ).rejects.toThrow();
    const p = await service.cards.payment(
      {
        cardId,
        sourceId,
        amountCents: 100,
        date,
        qualifyingCents: 100,
        statementRootId: root,
        pending: false,
      },
      key(),
    );
    const j = (await service.read()).cardPayments.find((x) => x.id === p)!.journalId!;
    await expect(service.cards.allocateStatement(j, root, 100)).rejects.toThrow();
  });
  it('versions statement corrections, preserves previous snapshots and carries allocated payments', async () => {
    const { cardId, sourceId, root, statement } = await scenario();
    await service.cards.payment(
      {
        cardId,
        sourceId,
        amountCents: 10000,
        date,
        qualifyingCents: 10000,
        statementRootId: root,
        pending: false,
      },
      key(),
    );
    const before = (await service.read()).statements[0]!;
    await service.cards.statement({ ...statement, requiredCents: 550000 }, key(), root);
    const s = await service.read();
    expect(s.statements.find((x) => x.id === root)).toEqual(before);
    expect(currentStatements(s, cardId)).toHaveLength(1);
    expect(statementRemaining(s, currentStatements(s, cardId)[0]!)).toBe(540000);
    await expect(service.cards.statement(statement, key(), root)).rejects.toThrow();
  });
  it('versions statement dates and rejects corrections that invalidate allocated payments', async () => {
    const { cardId, sourceId, root, statement } = await scenario();
    await service.cards.payment(
      {
        cardId,
        sourceId,
        amountCents: 10000,
        date,
        qualifyingCents: 10000,
        statementRootId: root,
        pending: false,
      },
      key(),
    );
    const original = (await service.read()).statements[0]!;
    const corrected = await service.cards.statement(
      { ...statement, periodStart: '2025-12-01', closingDate: '2025-12-31' },
      key(),
      root,
    );
    const before = await service.read();
    expect(before.statements.find((x) => x.id === root)).toEqual(original);
    expect(statementRemaining(before, currentStatements(before, cardId)[0]!)).toBe(590000);
    await expect(
      service.cards.statement({ ...statement, closingDate: date }, key(), corrected),
    ).rejects.toThrow();
    expect(await service.read()).toEqual(before);
    await service.cards.statement({ ...statement, closingDate: '2025-12-30' }, key());
    await expect(
      service.cards.statement({ ...statement, closingDate: '2025-12-30' }, key(), corrected),
    ).rejects.toThrow();
  });
  it('does not assume unknown historical statements are unpaid', async () => {
    const c = await create({ date, totalDebtCents: 10000 });
    await service.cards.statement(
      {
        cardId: c,
        periodStart: '2025-12-01',
        closingDate: '2026-01-01',
        dueDate: '2026-01-20',
        balanceCents: 30000,
        requiredCents: 30000,
        minimumCents: 1000,
      },
      key(),
    );
    expect((await summary(c)).remaining).toBeUndefined();
  });
  it.each(['blocked', 'cancelled', 'archived'] as const)(
    'retains %s liabilities, prevents purchases and allows settlement',
    async (status) => {
      const { cardId, sourceId } = await scenario();
      await service.cards.configure(cardId, { ...config, status });
      const accountId = (await summary(cardId)).account.id;
      await expect(
        service.record({
          kind: 'expense',
          accountId,
          amountCents: 100,
          categoryId: await cat(),
          date,
          key: key(),
        }),
      ).rejects.toThrow();
      await service.cards.payment(
        { cardId, sourceId, amountCents: 100, date, qualifyingCents: 0, pending: false },
        key(),
      );
      expect((await summary(cardId)).debt).toBe(899900);
    },
  );
  it('records refunds, cashback and financial fees with distinct accounting', async () => {
    const c = await create();
    const a = (await summary(c)).account.id;
    const categoryId = await cat();
    const purchase = await service.record({
      kind: 'expense',
      accountId: a,
      amountCents: 10000,
      categoryId,
      date,
      key: key(),
    });
    await service.cards.credit(
      { cardId: c, kind: 'refund', amountCents: 4000, categoryId, date, originalId: purchase },
      key(),
    );
    await service.cards.credit(
      { cardId: c, kind: 'cashback', amountCents: 1000, categoryId: await cat('income'), date },
      key(),
    );
    await service.cards.charge(c, 500, categoryId, date, 'Comisión sintética', key());
    expect(await summary(c)).toMatchObject({ debt: 5500 });
    expect(dashboard(await service.read(), '2026-01')).toMatchObject({
      expenses: 6500,
      income: 1000,
    });
    await expect(
      service.cards.credit(
        { cardId: c, kind: 'refund', amountCents: 6001, categoryId, date, originalId: purchase },
        key(),
      ),
    ).rejects.toThrow();
    await expect(service.reverse(purchase, key())).rejects.toThrow();
  });
  it('reconciles explicitly, detects availability differences and excludes adjustments from income', async () => {
    const c = await create({ date, totalDebtCents: 10000 });
    await service.cards.report(c, 2900000, 1000, date);
    const before = (await summary(c)).account.id;
    await service.cards.reconcile(c, date, 11000, -10000, 'Diferencia sintética', key());
    expect(balance(await service.read(), before)).toBe(-11000);
    expect(dashboard(await service.read(), '2026-01').income).toBe(0);
    await expect(service.cards.reconcile(c, date, 12000, -10000, '', key())).rejects.toThrow();
  });
});
describe('M2 installment invariants', () => {
  it('rounds cents deterministically and clamps month ends with original anchor', () => {
    expect(splitInstallments(39999, 4)).toEqual([10000, 10000, 10000, 9999]);
    expect(splitInstallments(1200000, 6)).toEqual(Array(6).fill(200000));
    expect(monthDate('2026-01-31', 1)).toBe('2026-02-28');
    expect(monthDate('2026-01-31', 2)).toBe('2026-03-31');
  });
  it('posts full MSI liability once and reports monthly allocations', async () => {
    const c = await create();
    const categoryId = await cat();
    const p = await service.cards.purchaseMSI(
      { cardId: c, categoryId, amountCents: 1200000, date, count: 6, firstDueDate: '2026-02-20' },
      key(),
    );
    let s = await service.read();
    expect((await summary(c)).debt).toBe(1200000);
    expect(allocatedExpenses(s, '2026-01')).toBe(0);
    expect(allocatedExpenses(s, '2026-02')).toBe(200000);
    const i = s.installments.find((i) => i.planId === p)!;
    const count = s.journals.length;
    await service.cards.bill(i.id);
    s = await service.read();
    expect(s.journals).toHaveLength(count);
    expect(s.installments.find((x) => x.id === i.id)?.paidCents).toBe(0);
    expect((await summary(c)).future).toBe(1000000);
  });
  it('initializes an existing plan without adding opening debt or assuming billed means paid', async () => {
    const c = await create({
      date,
      totalDebtCents: 60000,
      billedCents: 20000,
      unbilledCents: 0,
      futureCents: 40000,
    });
    const before = (await service.read()).journals.length;
    await service.cards.existingPlan({
      cardId: c,
      amountCents: 120000,
      date: '2025-10-01',
      count: 6,
      categoryId: await cat(),
      firstDueDate: '2026-01-20',
      firstSequence: 4,
      billedBefore: 4,
      paidBefore: 3,
      currentBilled: true,
      trackedCents: 60000,
    });
    const s = await service.read();
    expect(s.journals).toHaveLength(before);
    expect((await summary(c)).debt).toBe(60000);
    expect((await summary(c)).future).toBe(40000);
    expect(s.installments.every((i) => i.paidCents === 0)).toBe(true);
    expect(allocatedExpenses(s, '2026-01')).toBe(20000);
    await service.cards.bill(s.installments.find((i) => !i.billed)!.id);
    expect((await summary(c)).future).toBe(20000);
  });
  it('allocates confirmed payments to billed quotas once and rejects excess', async () => {
    const c = await create();
    const sourceId = await bank();
    const p = await service.cards.purchaseMSI(
      {
        cardId: c,
        amountCents: 10000,
        date,
        count: 2,
        firstDueDate: '2026-02-20',
        categoryId: await cat(),
      },
      key(),
    );
    const i = (await service.read()).installments.find((i) => i.planId === p)!;
    const paymentId = await service.cards.payment(
      { cardId: c, sourceId, amountCents: 5000, date, qualifyingCents: 0, pending: false },
      key(),
    );
    const j = (await service.read()).cardPayments.find((p) => p.id === paymentId)!.journalId!;
    await expect(service.cards.allocateInstallment(i.id, j, 5000)).rejects.toThrow();
    await service.cards.bill(i.id);
    await service.cards.allocateInstallment(i.id, j, 5000);
    await expect(service.cards.allocateInstallment(i.id, j, 1)).rejects.toThrow();
    expect((await service.read()).installments.find((x) => x.id === i.id)?.paidCents).toBe(5000);
  });
  it('requires balanced explicit schedule corrections and atomic linked refunds', async () => {
    const c = await create();
    const categoryId = await cat();
    const p = await service.cards.purchaseMSI(
      { cardId: c, categoryId, amountCents: 10000, date, count: 2, firstDueDate: '2026-02-20' },
      key(),
    );
    const s = await service.read();
    const rows = s.installments
      .filter((i) => i.planId === p)
      .map((i) => ({ id: i.id, dueDate: i.dueDate, amountCents: i.amountCents }));
    const originalId = s.plans.find((x) => x.id === p)!.purchaseJournalId!;
    await expect(
      service.cards.schedule(
        p,
        rows.map((r) => ({ ...r, amountCents: 4000 })),
        'Corrección',
      ),
    ).rejects.toThrow();
    await expect(
      service.cards.credit(
        { cardId: c, kind: 'refund', amountCents: 2000, categoryId, date, originalId },
        key(),
      ),
    ).rejects.toThrow();
    await service.cards.credit(
      {
        cardId: c,
        kind: 'refund',
        amountCents: 2000,
        categoryId,
        date,
        originalId,
        planId: p,
        schedule: rows.map((r) => ({ ...r, amountCents: 4000 })),
        reason: 'Devolución parcial sintética',
      },
      key(),
    );
    expect((await summary(c)).debt).toBe(8000);
    expect(allocatedExpenses(await service.read(), '2026-02')).toBe(4000);
    expect((await service.read()).audit.some((a) => a.before?.includes('schedule'))).toBe(true);
  });
});
describe('M2 migration, backup and atomic failure', () => {
  it('refunds a fully paid MSI purchase without erasing payment history', async () => {
    const cardId = await create();
    const sourceId = await bank();
    const categoryId = await cat();
    const planId = await service.cards.purchaseMSI(
      { cardId, categoryId, amountCents: 10000, date, count: 2, firstDueDate: '2026-02-20' },
      key(),
    );
    const paymentId = await service.cards.payment(
      { cardId, sourceId, amountCents: 10000, date, qualifyingCents: 0, pending: false },
      key(),
    );
    let s = await service.read();
    const journalId = s.cardPayments.find((p) => p.id === paymentId)!.journalId!;
    for (const row of s.installments.filter((i) => i.planId === planId)) {
      await service.cards.bill(row.id);
      await service.cards.allocateInstallment(row.id, journalId, 5000);
    }
    s = await service.read();
    await service.cards.credit(
      {
        cardId,
        categoryId,
        kind: 'refund',
        amountCents: 10000,
        date,
        originalId: s.plans.find((p) => p.id === planId)!.purchaseJournalId,
        planId,
        reason: 'Cancelación total sintética',
        schedule: s.installments
          .filter((i) => i.planId === planId)
          .map((i) => ({ id: i.id, amountCents: 0, dueDate: i.dueDate })),
      },
      key(),
    );
    const after = await service.read();
    expect((await summary(cardId)).credit).toBe(10000);
    expect(after.installmentPayments).toEqual(s.installmentPayments);
    expect(allocatedExpenses(after, '2026-02')).toBe(0);
  });
  it('allows explicit opening metadata completion but not invented liabilities or excessive plan mapping', async () => {
    const c = await create({ date, totalDebtCents: 10000 });
    const before = (await service.read()).postings;
    await service.cards.openingDetails(c, 0, 0, 10000, 'Desglose confirmado');
    expect((await service.read()).postings).toEqual(before);
    await expect(service.cards.openingDetails(c, 0, 0, 10001, 'Incorrecto')).rejects.toThrow();
    const input = {
      cardId: c,
      categoryId: await cat(),
      amountCents: 20000,
      date: '2025-12-01',
      count: 4,
      firstDueDate: '2026-02-20',
      firstSequence: 3,
      billedBefore: 2,
      currentBilled: false,
      trackedCents: 10000,
    };
    const token = key();
    await service.cards.existingPlan(input, token);
    await expect(service.cards.existingPlan(input, token)).rejects.toThrow();
    await expect(service.cards.existingPlan(input, key())).rejects.toThrow();
  });
  it('preserves transaction date, posting date, merchant and optional MSI nature', async () => {
    const c = await create();
    const categoryId = await cat();
    const a = (await summary(c)).account.id;
    const id = await service.record({
      kind: 'expense',
      accountId: a,
      amountCents: 1000,
      categoryId,
      date,
      postingDate: '2026-01-05',
      merchant: 'Comercio sintético',
      key: key(),
    });
    expect((await service.read()).journals.find((j) => j.id === id)).toMatchObject({
      effectiveDate: date,
      postingDate: '2026-01-05',
      merchant: 'Comercio sintético',
    });
    const p = await service.cards.purchaseMSI(
      {
        cardId: c,
        amountCents: 2000,
        count: 2,
        categoryId,
        date,
        firstDueDate: '2026-02-01',
        nature: 'necesidad',
      },
      key(),
    );
    const s = await service.read();
    expect(
      s.journals.find((j) => j.id === s.plans.find((x) => x.id === p)?.purchaseJournalId)?.nature,
    ).toBe('necesidad');
  });
  it('round trips every M2 table and rejects corrupted allocations without mutation', async () => {
    const { cardId, sourceId, root } = await scenario();
    await service.cards.payment(
      {
        cardId,
        sourceId,
        amountCents: 10000,
        date,
        qualifyingCents: 10000,
        statementRootId: root,
        pending: false,
      },
      key(),
    );
    const backup = await service.exportBackup();
    await service.restore(backup);
    const restored = await service.read();
    for (const table of cardTables) expect(restored[table]).toEqual(backup.state[table]);
    const bad = structuredClone(backup);
    bad.state.statementAllocations[0]!.amountCents = 20000;
    const before = await service.read();
    await expect(service.restore(bad)).rejects.toThrow();
    expect(await service.read()).toEqual(before);
  });
  it('rolls back confirmed payment, posting and allocations if a new table write fails', async () => {
    const { cardId, sourceId, root } = await scenario();
    const before = await service.read();
    const fail = () => {
      throw new Error('Synthetic M2 storage failure');
    };
    repo.db.table('statementAllocations').hook('creating', fail);
    await expect(
      service.cards.payment(
        {
          cardId,
          sourceId,
          amountCents: 10000,
          date,
          qualifyingCents: 10000,
          statementRootId: root,
          pending: false,
        },
        key(),
      ),
    ).rejects.toThrow();
    repo.db.table('statementAllocations').hook('creating').unsubscribe(fail);
    expect(await service.read()).toEqual(before);
  });
  it('opens a genuine version-1 database in place without modifying its ledger or IDs', async () => {
    await bank();
    const legacyAccount = await service.createAccount(
      { name: 'Pasivo M1 sintético', subtype: 'card', date, openingCents: 200000 },
      key(),
    );
    const s = await service.read();
    const name = `migration-${key()}`;
    const old = new Dexie(name);
    old.version(1).stores({
      profiles: 'id',
      accounts: 'id, profileId, type, subtype',
      categories: 'id, profileId, parentId, direction, &ledgerAccountId',
      journals: 'id, profileId, effectiveDate, categoryId, status, &idempotencyKey, &reversalOf',
      postings: 'id, profileId, journalId, accountId, [accountId+journalId]',
      reconciliations: 'id, profileId, accountId, [accountId+asOfDate], &adjustmentJournalId',
      audit: 'id, profileId, entityId, createdAt',
    });
    await old.open();
    await old.table('profiles').add(s.profile);
    for (const name of [
      'accounts',
      'categories',
      'journals',
      'postings',
      'reconciliations',
      'audit',
    ] as const)
      await old.table(name).bulkAdd(s[name]);
    old.close();
    const migrated = new DexieRepository('real', name);
    try {
      await migrated.initialize();
      const next = await migrated.read();
      expect(migrated.db.verno).toBe(4);
      expect(next.postings).toEqual(s.postings);
      expect(next.accounts).toEqual(s.accounts);
      expect(next.profile).toEqual(s.profile);
      expect(next.cards).toHaveLength(1);
      expect(next.cards[0]?.accountId).toBe(legacyAccount);
      expect(balance(next, legacyAccount)).toBe(-200000);
    } finally {
      await migrated.db.delete();
    }
  });
  it('imports a strict legacy v1 backup through explicit normalization', async () => {
    await bank();
    const backup = await service.exportBackup();
    const state = Object.fromEntries(
      Object.entries(backup.state).filter(
        ([name]) =>
          ![...cardTables, ...obligationTables, ...planningTables].includes(
            name as (typeof cardTables)[number],
          ),
      ),
    );
    const preview = await service.previewBackup(JSON.stringify({ ...backup, version: 1, state }));
    expect(preview.version).toBe(4);
    expect(preview.state.cards).toEqual([]);
    await service.restore(preview);
    expect((await service.read()).postings).toEqual(backup.state.postings);
  });
});
