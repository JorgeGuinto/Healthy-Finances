import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { beforeEach, afterEach, it, expect } from 'vitest';
import { DexieRepository } from '../infrastructure/dexie';
import { FinanceService } from '../application/services';
import { parseInitialization, initializationSummary } from '../application/initialization';
import { balance } from '../domain/ledger';
import { analytics, monthRange } from '../domain/reporting';
import { budgetResult } from '../domain/planning';
const example = readFileSync(new URL('../../initialization-example.json', import.meta.url), 'utf8');
let repo: DexieRepository, service: FinanceService;
beforeEach(async () => {
  repo = new DexieRepository('real', `initialization-test-${crypto.randomUUID()}`);
  await repo.initialize();
  service = new FinanceService(repo);
});
afterEach(async () => {
  await repo.db.delete();
});
it('validates the complete synthetic example and previews without mutation', async () => {
  const before = await repo.read();
  const p = await service.previewInitialization(example);
  expect(await repo.read()).toEqual(before);
  expect(p.state.profile.initialization?.batchId).toBe(p.input.batchId);
  expect(initializationSummary(p).position).toMatchObject({
    liquid: 160000,
    receivables: 5000,
    payables: 10000,
    debt: 60000,
    netWorth: 95000,
  });
  expect(p.warnings.some((w) => w.includes('desconocido'))).toBe(true);
});
it('imports opening balances once, keeps history out of cash, and posts later movements', async () => {
  const p = await service.previewInitialization(example);
  await service.importInitialization(p, true);
  const s = await service.read();
  expect(balance(s, p.input.accounts[0]!.id)).toBe(99000);
  expect(balance(s, p.input.cards[0]!.accountId)).toBe(-60000);
  expect(s.occurrences).toHaveLength(0);
  expect(s.savingsEvents).toHaveLength(0);
  expect(analytics(s, monthRange('2026-01'))).toMatchObject({ income: 0, spending: 31000 });
  expect(analytics(s, monthRange('2025-12'))).toMatchObject({ income: 0, spending: 30000 });
  expect(budgetResult(s, s.budgets[0]!).spent).toBe(31000);
});
it.each(['{', '{}', JSON.stringify({ ...JSON.parse(example), version: 99 })])(
  'rejects invalid JSON/version without writes: %s',
  async (text) => {
    const before = await repo.read();
    await expect(service.previewInitialization(text)).rejects.toThrow();
    expect(await repo.read()).toEqual(before);
  },
);
it('rejects unsafe/fractional cents, missing references, duplicate identifiers and future information', async () => {
  for (const mutate of [
    (x: ReturnType<typeof parseInitialization>) => {
      x.accounts[0]!.openingCents = 1.5;
    },
    (x: ReturnType<typeof parseInitialization>) => {
      x.accounts[0]!.institutionId = crypto.randomUUID();
    },
    (x: ReturnType<typeof parseInitialization>) => {
      x.accounts[1]!.id = x.accounts[0]!.id;
    },
    (x: ReturnType<typeof parseInitialization>) => {
      x.transactions[0]!.date = '2026-02-01';
    },
  ]) {
    const x = parseInitialization(example);
    mutate(x);
    const before = await repo.read();
    await expect(service.previewInitialization(JSON.stringify(x))).rejects.toThrow();
    expect(await repo.read()).toEqual(before);
  }
});
it('rejects MSI debt inconsistency and duplicated historic allocation', async () => {
  const x = parseInitialization(example);
  x.cards[0]!.futureCents = 1;
  await expect(service.previewInitialization(JSON.stringify(x))).rejects.toThrow();
  const y = parseInitialization(example);
  y.transactions.find((t) => t.installmentPlanId)!.date = '2026-01-20';
  await expect(service.previewInitialization(JSON.stringify(y))).rejects.toThrow();
});
it('requires confirmation and blocks duplicate or nonempty initialization', async () => {
  const p = await service.previewInitialization(example);
  await expect(service.importInitialization(p, false)).rejects.toThrow();
  await service.importInitialization(p, true);
  await expect(service.importInitialization(p, true)).rejects.toThrow(/vacíos/);
  await expect(service.previewInitialization(example)).rejects.toThrow(/vacíos/);
});
it('blocks when a financial account exists even without journals', async () => {
  await service.createAccount(
    { name: 'Cuenta sintética', subtype: 'cash', date: '2026-01-01' },
    crypto.randomUUID(),
  );
  await expect(service.previewInitialization(example)).rejects.toThrow(/vacíos/);
});
it('detects configuration changes after preview', async () => {
  const p = await service.previewInitialization(example);
  await service.saveCategory('Categoría nueva sintética', 'expense');
  await expect(service.importInitialization(p, true)).rejects.toThrow(/cambiaron/);
});
it('rolls back all entities, ledger and import marker on a late storage failure', async () => {
  const p = await service.previewInitialization(example),
    before = await repo.read();
  const fail = () => {
    throw new Error('Synthetic import failure');
  };
  repo.db.table('historicalInfo').hook('creating', fail);
  await expect(service.importInitialization(p, true)).rejects.toThrow();
  repo.db.table('historicalInfo').hook('creating').unsubscribe(fail);
  expect(await repo.read()).toEqual(before);
});
it('persists all imported records and metadata through reload and backup restore', async () => {
  const p = await service.previewInitialization(example);
  await service.importInitialization(p, true);
  const backup = await service.exportBackup();
  repo.db.close();
  await repo.db.open();
  expect((await repo.read()).profile.initialization).toEqual(backup.state.profile.initialization);
  await service.restore(await service.previewBackup(JSON.stringify(backup)));
  expect((await repo.read()).profile.initialization).toEqual(backup.state.profile.initialization);
  expect((await repo.read()).postings).toEqual(backup.state.postings);
});
it('receives an imported historical refund once without recreating its original purchase', async () => {
  const p = await service.previewInitialization(example);
  await service.importInitialization(p, true);
  await service.obligations.receiveRefund(
    p.input.refunds[0]!.id,
    2000,
    '2026-01-03',
    crypto.randomUUID(),
  );
  const s = await service.read();
  expect(balance(s, p.input.accounts[0]!.id)).toBe(101000);
  expect(s.historicalInfo).toHaveLength(4);
  expect(s.refundRequests[0]!.status).toBe('received');
});
it('settles imported receivables without income and preserves shared history', async () => {
  const p = await service.previewInitialization(example);
  await service.importInitialization(p, true);
  await service.obligations.settle(
    p.input.debts[0]!.id,
    5000,
    p.input.accounts[0]!.id,
    '2026-01-03',
    crypto.randomUUID(),
  );
  const s = await service.read();
  expect(balance(s, p.input.debts[0]!.accountId)).toBe(0);
  expect(analytics(s, monthRange('2026-01')).income).toBe(0);
  expect(s.historicalInfo.find((h) => h.recoverableDebtIds)?.personalCents).toBe(5000);
});
