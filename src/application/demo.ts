import { FinanceService } from './services';
import { today } from '../domain/dates';
/** Called only for the dedicated demo database. No bank identifiers or real people. */
export async function seedDemo(service: FinanceService) {
  const state = await service.read();
  if (state.profile.mode !== 'demo' || state.accounts.some((a) => a.type === 'asset')) return;
  const date = today();
  const debit = await service.createAccount(
    {
      name: 'Cuenta de ejemplo',
      subtype: 'debit',
      institution: 'Banco de ejemplo',
      openingCents: 1850000,
      date,
    },
    crypto.randomUUID(),
  );
  const savings = await service.createAccount(
    {
      name: 'Fondo de ejemplo',
      subtype: 'pocket',
      institution: 'Banco de ejemplo',
      openingCents: 650000,
      date,
    },
    crypto.randomUUID(),
  );
  await service.record({
    kind: 'income',
    amountCents: 1200000,
    accountId: debit,
    categoryId: state.categories.find((c) => c.name === 'Nómina')!.id,
    date,
    key: crypto.randomUUID(),
    description: 'Ingreso sintético',
  });
  await service.record({
    kind: 'expense',
    amountCents: 94550,
    accountId: debit,
    categoryId: state.categories.find((c) => c.name === 'Despensa')!.id,
    date,
    key: crypto.randomUUID(),
  });
  await service.record({
    kind: 'expense',
    amountCents: 38000,
    accountId: debit,
    categoryId: state.categories.find((c) => c.name === 'Restaurantes')!.id,
    date,
    key: crypto.randomUUID(),
  });
  await service.record({
    kind: 'transfer',
    amountCents: 150000,
    accountId: debit,
    destinationId: savings,
    date,
    key: crypto.randomUUID(),
  });
}
