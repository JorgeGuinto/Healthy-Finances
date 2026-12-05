import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FinanceService } from '../application/services';
import { DexieRepository } from '../infrastructure/dexie';
import { balance, dashboard } from '../domain/ledger';
import { money, parseMoney, sum } from '../domain/money';
import { today, validDate } from '../domain/dates';
import { validateState } from '../domain/validation';

let repo: DexieRepository;
let service: FinanceService;
const key = () => crypto.randomUUID();
const date = '2026-01-01';
async function asset(amount = 1000000, name = 'Cuenta sintética') {
  return service.createAccount({ name, subtype: 'debit', openingCents: amount, date }, key());
}
async function category(direction: 'expense' | 'income') {
  return (await service.read()).categories.find((c) => c.direction === direction)!.id;
}
beforeEach(async () => {
  repo = new DexieRepository('real', `test-${key()}`);
  await repo.initialize();
  service = new FinanceService(repo);
});
afterEach(async () => {
  await repo.db.delete();
});

describe('integer money and local calendar primitives', () => {
  it('parses MXN exactly and adds 0.10 + 0.20', () => {
    expect(sum([parseMoney('0.10'), parseMoney('0.20')])).toBe(30);
    expect(parseMoney('1,234.50')).toBe(123450);
    expect(parseMoney('-3.10', true)).toBe(-310);
    expect(money(-123450)).toBe('−$1,234.50');
    expect(parseMoney('90071992547409.91')).toBe(Number.MAX_SAFE_INTEGER);
  });
  it.each([
    '',
    '1,23',
    '1.001',
    '1e3',
    '-1',
    'NaN',
    'Infinity',
    '90071992547409.92',
    '1.000,00',
    '$5',
    '.50',
  ])('rejects ambiguous/unsafe amount %s', (value) => expect(() => parseMoney(value)).toThrow());
  it('rejects unsafe sums even with integer inputs', () =>
    expect(() => sum([Number.MAX_SAFE_INTEGER, 1])).toThrow());
  it('uses Mexico City date across UTC month boundary', () => {
    expect(today(new Date('2026-03-01T03:00:00Z'))).toBe('2026-02-28');
    expect(today(new Date('2026-03-01T06:01:00Z'))).toBe('2026-03-01');
    expect(validDate('2024-02-29')).toBe('2024-02-29');
    expect(() => validDate('2026-02-29')).toThrow();
    expect(() => validDate('2026-13-01')).toThrow();
  });
});
describe('canonical ledger use cases', () => {
  it('seeds categories without balances and marks empty totals partial', async () => {
    const s = await service.read();
    expect(s.journals).toHaveLength(0);
    expect(s.categories.length).toBeGreaterThan(70);
    expect(dashboard(s, '2026-01').partial).toBe(true);
  });
  it('opens asset 10000 and liability 2000 without income/expense; unknown stays partial', async () => {
    await asset();
    await service.createAccount(
      { name: 'Tarjeta sintética', subtype: 'card', openingCents: 200000, date },
      key(),
    );
    const unknown = await service.createAccount(
      { name: 'Pendiente', subtype: 'cash', date },
      key(),
    );
    expect(dashboard(await service.read(), '2026-01')).toMatchObject({
      netWorth: 800000,
      income: 0,
      expenses: 0,
      partial: true,
    });
    await service.confirmOpening(unknown, 0, date);
    expect(dashboard(await service.read(), '2026-01').partial).toBe(false);
    await expect(service.confirmOpening(unknown, 5, date)).rejects.toThrow();
  });
  it('expenses, income, manual interest and transfers have exact effects', async () => {
    const a = await asset();
    const b = await asset(0, 'Cajita');
    await service.record({
      kind: 'expense',
      amountCents: 50000,
      accountId: a,
      categoryId: await category('expense'),
      date,
      key: key(),
    });
    await service.record({
      kind: 'income',
      amountCents: 20000,
      accountId: a,
      categoryId: await category('income'),
      date,
      key: key(),
    });
    await service.record({
      kind: 'interest',
      amountCents: 1000,
      accountId: a,
      categoryId: await category('income'),
      date,
      key: key(),
    });
    await service.record({
      kind: 'transfer',
      amountCents: 100000,
      accountId: a,
      destinationId: b,
      date,
      key: key(),
    });
    const s = await service.read();
    expect(balance(s, a)).toBe(871000);
    expect(balance(s, b)).toBe(100000);
    expect(dashboard(s, '2026-01')).toMatchObject({
      netWorth: 971000,
      expenses: 50000,
      income: 21000,
      cashFlow: -29000,
    });
    validateState(s);
  });
  it('rejects self transfers, wrong category, zero/negative and pre-baseline amounts atomically', async () => {
    const a = await asset();
    const before = await service.read();
    await expect(
      service.record({
        kind: 'transfer',
        amountCents: 1,
        accountId: a,
        destinationId: a,
        date,
        key: key(),
      }),
    ).rejects.toThrow();
    for (const amount of [0, -1, 0.1, Number.MAX_SAFE_INTEGER + 1])
      await expect(
        service.record({
          kind: 'expense',
          amountCents: amount,
          accountId: a,
          categoryId: await category('expense'),
          date,
          key: key(),
        }),
      ).rejects.toThrow();
    await expect(
      service.record({
        kind: 'expense',
        amountCents: 100,
        accountId: a,
        categoryId: await category('income'),
        date,
        key: key(),
      }),
    ).rejects.toThrow();
    await expect(
      service.record({
        kind: 'income',
        amountCents: 100,
        accountId: a,
        categoryId: await category('income'),
        date: '2025-12-31',
        key: key(),
      }),
    ).rejects.toThrow();
    await expect(
      service.record({
        kind: 'income',
        amountCents: 100,
        accountId: a,
        categoryId: await category('income'),
        date: '2099-01-01',
        key: key(),
      }),
    ).rejects.toThrow();
    expect(await service.read()).toEqual(before);
  });
  it('rejects concurrent duplicate idempotency keys with one committed journal', async () => {
    const a = await asset();
    const input = {
      kind: 'expense' as const,
      amountCents: 100,
      accountId: a,
      categoryId: await category('expense'),
      date,
      key: key(),
    };
    const results = await Promise.allSettled([service.record(input), service.record(input)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((await service.read()).journals.filter((j) => j.kind === 'expense')).toHaveLength(1);
  });
  it('reconciles positive, negative and zero deltas without ordinary income', async () => {
    const a = await asset(100000);
    expect(await service.reconciliationPreview(a, date, 100310)).toEqual({
      expected: 100000,
      delta: 310,
    });
    await service.reconcile(a, date, 100310, 100000, '', key());
    await service.reconcile(a, date, 99990, 100310, 'Corrección sintética', key());
    await service.reconcile(a, date, 99990, 99990, '', key());
    const s = await service.read();
    expect(balance(s, a)).toBe(99990);
    expect(dashboard(s, '2026-01')).toMatchObject({ income: 0, expenses: 0, cashFlow: 0 });
    expect(s.reconciliations).toHaveLength(3);
    await expect(service.reconcile(a, date, 99995, 99990 + 1, '', key())).rejects.toThrow(
      'saldo cambió',
    );
    await expect(
      service.record({
        kind: 'income',
        amountCents: 100,
        accountId: a,
        categoryId: await category('income'),
        date,
        key: key(),
      }),
    ).rejects.toThrow('conciliada');
  });
  it('reverses once with preserved audit and no destructive updates', async () => {
    const a = await asset();
    const id = await service.record({
      kind: 'expense',
      amountCents: 50000,
      accountId: a,
      categoryId: await category('expense'),
      date: today(),
      key: key(),
    });
    await service.reverse(id, key());
    const s = await service.read();
    expect(balance(s, a)).toBe(1000000);
    expect(dashboard(s, today().slice(0, 7)).expenses).toBe(0);
    expect(s.journals.some((j) => j.id === id)).toBe(true);
    expect(s.audit.some((a) => a.action === 'reverse')).toBe(true);
    await expect(service.reverse(id, key())).rejects.toThrow();
    await expect(
      service.reverse(s.journals.find((j) => j.kind === 'opening')!.id, key()),
    ).rejects.toThrow();
  });
  it('archives referenced accounts without deleting balances, rejects new postings and supports reactivation', async () => {
    const a = await asset();
    await service.updateAccount(a, 'Archivada', true);
    expect(balance(await service.read(), a)).toBe(1000000);
    await expect(
      service.record({
        kind: 'income',
        amountCents: 100,
        accountId: a,
        categoryId: await category('income'),
        date,
        key: key(),
      }),
    ).rejects.toThrow();
    await service.updateAccount(a, 'Activa', false);
    await service.record({
      kind: 'income',
      amountCents: 100,
      accountId: a,
      categoryId: await category('income'),
      date,
      key: key(),
    });
  });
  it('creates nested categories and renames without changing ledger links', async () => {
    const parent = await category('expense');
    await service.saveCategory('Nueva sintética', 'expense', undefined, parent);
    const c = (await service.read()).categories.find((c) => c.name === 'Nueva sintética')!;
    await service.saveCategory('Renombrada', 'expense', c.id);
    expect((await service.read()).categories.find((x) => x.id === c.id)).toMatchObject({
      name: 'Renombrada',
      ledgerAccountId: c.ledgerAccountId,
    });
    await expect(service.saveCategory('Inválida', 'income', undefined, parent)).rejects.toThrow();
  });
  it('flags mixed opening dates and rejects aggregate overflow', async () => {
    await asset();
    await service.createAccount(
      { name: 'Otra', subtype: 'cash', date: '2026-01-02', openingCents: 0 },
      key(),
    );
    expect(dashboard(await service.read(), '2026-01').mixedDates).toBe(true);
    const before = await service.read();
    await expect(asset(Number.MAX_SAFE_INTEGER)).rejects.toThrow();
    expect(await service.read()).toEqual(before);
  });
  it('does not allow unknown accounts or an unconfirmed destination to receive movements', async () => {
    const a = await asset();
    const unknown = await service.createAccount(
      { name: 'Pendiente sintética', subtype: 'cash', date },
      key(),
    );
    const before = await service.read();
    await expect(
      service.record({
        kind: 'income',
        amountCents: 100,
        accountId: unknown,
        categoryId: await category('income'),
        date,
        key: key(),
      }),
    ).rejects.toThrow();
    await expect(
      service.record({
        kind: 'transfer',
        amountCents: 100,
        accountId: a,
        destinationId: unknown,
        date,
        key: key(),
      }),
    ).rejects.toThrow();
    expect(await service.read()).toEqual(before);
  });
  it('checks the destination baseline and closed reconciliation dates during transfers', async () => {
    const a = await asset();
    const b = await service.createAccount(
      { name: 'Destino', subtype: 'pocket', openingCents: 0, date: '2026-01-05' },
      key(),
    );
    await expect(
      service.record({
        kind: 'transfer',
        amountCents: 100,
        accountId: a,
        destinationId: b,
        date,
        key: key(),
      }),
    ).rejects.toThrow();
    await service.reconcile(b, '2026-01-06', 0, 0, '', key());
    await expect(
      service.record({
        kind: 'transfer',
        amountCents: 100,
        accountId: a,
        destinationId: b,
        date: '2026-01-06',
        key: key(),
      }),
    ).rejects.toThrow();
    await service.record({
      kind: 'transfer',
      amountCents: 100,
      accountId: a,
      destinationId: b,
      date: '2026-01-07',
      key: key(),
    });
    expect(balance(await service.read(), b)).toBe(100);
  });
  it('reconciles as of the selected date without absorbing later posted movements', async () => {
    const a = await asset(100000);
    await service.record({
      kind: 'income',
      amountCents: 1000,
      accountId: a,
      categoryId: await category('income'),
      date: '2026-02-01',
      key: key(),
    });
    expect(await service.reconciliationPreview(a, '2026-01-31', 100310)).toEqual({
      expected: 100000,
      delta: 310,
    });
    await service.reconcile(a, '2026-01-31', 100310, 100000, '', key());
    expect(balance(await service.read(), a)).toBe(101310);
  });
  it('does not duplicate account opening on resubmission', async () => {
    const id = key();
    const input = { name: 'Cuenta sintética', subtype: 'cash' as const, openingCents: 0, date };
    await service.createAccount(input, id);
    const before = await service.read();
    await expect(service.createAccount(input, id)).rejects.toThrow();
    expect(await service.read()).toEqual(before);
  });
});
describe('atomic persistence, schema and backup integrity', () => {
  it('rolls back a failure after accounts/journals were written, including audit', async () => {
    const a = await asset();
    const before = await service.read();
    const failure = () => {
      throw new Error('Injected synthetic storage failure');
    };
    repo.db.postings.hook('creating', failure);
    await expect(
      service.record({
        kind: 'income',
        amountCents: 100,
        accountId: a,
        categoryId: await category('income'),
        date,
        key: key(),
      }),
    ).rejects.toThrow('Injected');
    repo.db.postings.hook('creating').unsubscribe(failure);
    expect(await service.read()).toEqual(before);
  });
  it('persists across close/reopen without reseeding, and uses schema version 2', async () => {
    const a = await asset();
    repo.db.close();
    await repo.db.open();
    await repo.initialize();
    expect(balance(await service.read(), a)).toBe(1000000);
    expect(repo.db.verno).toBe(4);
  });
  it('round trips a backup including audit/reconciliation and atomically restores', async () => {
    const a = await asset();
    await service.reconcile(a, date, 1000310, 1000000, '', key());
    const backup = await service.exportBackup();
    await asset(12345, 'Temporal');
    await service.restore(await service.previewBackup(JSON.stringify(backup)));
    const restored = await service.read();
    expect(restored.accounts).toEqual(backup.state.accounts);
    expect(restored.postings).toEqual(backup.state.postings);
    expect(restored.reconciliations).toEqual(backup.state.reconciliations);
    expect(restored.audit).toHaveLength(backup.state.audit.length + 1);
  });
  it('rejects corrupt, unbalanced, dangling, duplicate, semantic and foreign-profile backups without mutation', async () => {
    await asset();
    const before = await service.read();
    const source = await service.exportBackup();
    const invalid = [
      (b: typeof source) => {
        b.state.postings[0]!.signedCents += 1;
      },
      (b: typeof source) => {
        b.state.postings[0]!.accountId = key();
      },
      (b: typeof source) => {
        b.state.journals.push(b.state.journals[0]!);
      },
      (b: typeof source) => {
        b.state.journals[0]!.kind = 'income';
      },
      (b: typeof source) => {
        b.state.accounts[0]!.profileId = key();
      },
      (b: typeof source) => {
        b.state.accounts[0]!.openingDate = '2026-02-30';
      },
      (b: typeof source) => {
        b.state.journals[0]!.effectiveDate = '2099-01-01';
      },
    ];
    for (const mutate of invalid) {
      const backup = structuredClone(source);
      mutate(backup);
      await expect(service.restore(backup)).rejects.toThrow();
      expect(await service.read()).toEqual(before);
    }
    await expect(service.previewBackup('{broken')).rejects.toThrow();
    await expect(
      service.previewBackup(JSON.stringify({ ...source, version: 99 })),
    ).rejects.toThrow();
  });
  it('rolls back restore after a mid-write failure', async () => {
    await asset();
    const backup = await service.exportBackup();
    await asset(1, 'Otra');
    const before = await service.read();
    const fail = () => {
      throw new Error('restore failure');
    };
    repo.db.audit.hook('creating', fail);
    await expect(service.restore(backup)).rejects.toThrow();
    repo.db.audit.hook('creating').unsubscribe(fail);
    expect(await service.read()).toEqual(before);
  });
  it('isolates demo database and prohibits demo imports into real mode', async () => {
    const demo = new DexieRepository('demo', `demo-${key()}`);
    await demo.initialize();
    try {
      const ds = new FinanceService(demo);
      await ds.createAccount({ name: 'Ejemplo', subtype: 'cash', openingCents: 500, date }, key());
      expect((await service.read()).journals).toHaveLength(0);
      await expect(service.previewBackup(JSON.stringify(await ds.exportBackup()))).rejects.toThrow(
        'demostración',
      );
    } finally {
      await demo.db.delete();
    }
  });
});
