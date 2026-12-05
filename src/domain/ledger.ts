import type { Account, State } from './models';
import { cents, sum } from './money';
import { ensure } from './errors';
import { allocatedExpenses } from './cards';

export function balance(state: State, accountId: string, asOf?: string): number {
  const ids = asOf
    ? new Set(state.journals.filter((j) => j.effectiveDate <= asOf).map((j) => j.id))
    : undefined;
  return sum(
    state.postings
      .filter((p) => p.accountId === accountId && (!ids || ids.has(p.journalId)))
      .map((p) => p.signedCents),
  );
}
export function normalBalance(state: State, account: Account): number {
  const value = balance(state, account.id);
  return account.type === 'liability' || account.type === 'income' || account.type === 'equity'
    ? -value
    : value;
}
export function assertBalanced(values: readonly number[]): void {
  ensure(values.length >= 2, 'LEDGER', 'El asiento debe contener al menos dos partidas.');
  values.forEach(cents);
  ensure(sum(values) === 0, 'LEDGER', 'El asiento no está balanceado.');
}
export function dashboard(state: State, month: string) {
  const assets = state.accounts.filter((a) => a.type === 'asset' && a.confirmed);
  const liabilities = state.accounts.filter((a) => a.type === 'liability' && a.confirmed);
  const liquid = sum(assets.map((a) => balance(state, a.id)));
  const receivables = sum(
    state.accounts.filter((a) => a.type === 'receivable').map((a) => balance(state, a.id)),
  );
  const payables = sum(
    state.accounts.filter((a) => a.type === 'payable').map((a) => -balance(state, a.id)),
  );
  const debt = sum(liabilities.map((a) => Math.max(0, -balance(state, a.id))));
  const credit = sum(liabilities.map((a) => Math.max(0, balance(state, a.id))));
  const journals = new Set(
    state.journals.filter((j) => j.effectiveDate.startsWith(month)).map((j) => j.id),
  );
  const total = (type: string) =>
    sum(
      state.postings
        .filter(
          (p) =>
            journals.has(p.journalId) &&
            state.accounts.find((a) => a.id === p.accountId)?.type === type,
        )
        .map((p) => p.signedCents),
    );
  const cashJournals = new Set(
    state.journals
      .filter(
        (j) =>
          journals.has(j.id) &&
          [
            'expense',
            'income',
            'interest',
            'reversal',
            'card-payment',
            'refund',
            'cashback',
            'loan',
            'settlement',
          ].includes(j.kind),
      )
      .map((j) => j.id),
  );
  const cashFlow = sum(
    state.postings
      .filter((p) => cashJournals.has(p.journalId) && assets.some((a) => a.id === p.accountId))
      .map((p) => p.signedCents),
  );
  const cardPaymentFlow = sum(
    state.postings
      .filter(
        (p) =>
          journals.has(p.journalId) &&
          assets.some((a) => a.id === p.accountId) &&
          state.journals.find((j) => j.id === p.journalId)?.kind === 'card-payment',
      )
      .map((p) => p.signedCents),
  );
  const principalFlow = sum(
    state.postings
      .filter(
        (p) =>
          journals.has(p.journalId) &&
          assets.some((a) => a.id === p.accountId) &&
          ['loan', 'settlement'].includes(
            state.journals.find((j) => j.id === p.journalId)?.kind ?? '',
          ),
      )
      .map((p) => p.signedCents),
  );
  return {
    principalFlow,
    assets: sum([liquid, credit, receivables]),
    receivables,
    payables,
    liquid,
    debt,
    netWorth: sum([liquid, credit, receivables, -debt, -payables]),
    income: sum([-total('income')]),
    expenses: allocatedExpenses(state, month),
    cashFlow,
    cardPaymentFlow,
    directCashFlow: sum([cashFlow, -cardPaymentFlow, -principalFlow]),
    partial:
      !!state.profile.initialization?.unresolved.length ||
      state.accounts.some(
        (a) => ['asset', 'liability'].includes(a.type) && !a.confirmed && !a.archived,
      ) ||
      assets.length + liabilities.length === 0,
    mixedDates: new Set([...assets, ...liabilities].map((a) => a.openingDate)).size > 1,
  };
}
