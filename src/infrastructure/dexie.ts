import { planningTables } from '../domain/planning';
import { obligationTables } from '../domain/obligations';
import Dexie, { type Table } from 'dexie';
import type {
  Account,
  AuditEvent,
  Category,
  Journal,
  Posting,
  Profile,
  Reconciliation,
  State,
} from '../domain/models';
import type { UnitOfWork } from '../application/ports';
import { initialState } from '../application/seed';
import { validateState } from '../domain/validation';
import { ensure } from '../domain/errors';
import { cardTables } from '../domain/cards';
import { legacyCardMetadata } from '../application/migrations';

export class FinanceDatabase extends Dexie {
  profiles!: Table<Profile>;
  accounts!: Table<Account>;
  categories!: Table<Category>;
  journals!: Table<Journal>;
  postings!: Table<Posting>;
  reconciliations!: Table<Reconciliation>;
  audit!: Table<AuditEvent>;
  constructor(name: string) {
    super(name);
    this.version(1).stores({
      profiles: 'id',
      accounts: 'id, profileId, type, subtype',
      categories: 'id, profileId, parentId, direction, &ledgerAccountId',
      journals: 'id, profileId, effectiveDate, categoryId, status, &idempotencyKey, &reversalOf',
      postings: 'id, profileId, journalId, accountId, [accountId+journalId]',
      reconciliations: 'id, profileId, accountId, [accountId+asOfDate], &adjustmentJournalId',
      audit: 'id, profileId, entityId, createdAt',
    });
    this.version(2)
      .stores({
        cards: 'id, profileId, &accountId, status',
        statements:
          'id, profileId, cardId, rootId, closingDate, dueDate, &supersedesId, &[rootId+version]',
        statementAllocations: 'id, profileId, statementRootId, journalId',
        cardPayments: 'id, profileId, cardId, sourceId, status, &idempotencyKey, &journalId',
        plans: 'id, profileId, cardId, &purchaseJournalId',
        installments: 'id, profileId, planId, dueDate, &[planId+sequence]',
        installmentPayments: 'id, profileId, installmentId, journalId',
        planRefunds: 'id, profileId, planId, &journalId',
      })
      .upgrade(async (transaction) => {
        const accounts = await transaction
          .table<Account>('accounts')
          .where('type')
          .equals('liability')
          .toArray();
        await transaction.table('cards').bulkAdd(accounts.map(legacyCardMetadata));
      }); // Additive migration: existing v1 records and IDs remain untouched.
    this.version(3).stores({
      recurring: 'id, profileId, status',
      occurrences:
        'id, profileId, templateId, dueDate, status, &[templateId+scheduledDate], &journalId',
      debts: 'id, profileId, direction, person, &accountId, &originJournalId',
      settlements: 'id, profileId, debtId, &journalId',
      sharedPurchases: 'id, profileId, &journalId',
      refundRequests: 'id, profileId, originalId, status',
      refundReceipts: 'id, profileId, requestId, &journalId',
    }); // Additive: v2 ledger and IDs are preserved; new tables start empty.
    this.version(4).stores({
      budgets: 'id, profileId, month',
      budgetTemplates: 'id, profileId',
      expectedIncome: 'id, profileId',
      savingsTargets: 'id, profileId, &month',
      goals: 'id, profileId, accountId, status',
      savingsEvents: 'id, profileId, &journalId, savingsAccountId, goalId',
      historicalInfo: 'id, profileId, date',
    });
  }
}
export class DexieRepository implements UnitOfWork {
  readonly db: FinanceDatabase;
  constructor(
    readonly mode: 'real' | 'demo',
    name = `finanzas-${mode}-v1`,
  ) {
    this.db = new FinanceDatabase(name);
  }
  async initialize(): Promise<void> {
    await this.db.transaction('rw', this.db.tables, async () => {
      if ((await this.db.profiles.count()) === 0) await this.write(initialState(this.mode));
    });
  }
  private async load(): Promise<State> {
    const [profiles, accounts, categories, journals, postings, reconciliations, audit] =
      await Promise.all([
        this.db.profiles.toArray(),
        this.db.accounts.toArray(),
        this.db.categories.toArray(),
        this.db.journals.toArray(),
        this.db.postings.toArray(),
        this.db.reconciliations.toArray(),
        this.db.audit.toArray(),
      ]);
    ensure(
      profiles.length === 1 && profiles[0]?.mode === this.mode,
      'PROFILE',
      'El perfil local no está disponible o es incompatible.',
    );
    return {
      profile: profiles[0],
      accounts,
      categories,
      journals,
      postings,
      reconciliations,
      audit,
      ...(Object.fromEntries(
        await Promise.all(
          [...cardTables, ...obligationTables, ...planningTables].map(async (table) => [
            table,
            await this.db.table(table).toArray(),
          ]),
        ),
      ) as Pick<
        State,
        | (typeof cardTables)[number]
        | (typeof obligationTables)[number]
        | (typeof planningTables)[number]
      >),
    };
  }
  private async write(state: State): Promise<void> {
    validateState(state);
    for (const table of this.db.tables) await table.clear();
    await this.db.profiles.add(state.profile);
    await this.db.accounts.bulkAdd(state.accounts);
    await this.db.categories.bulkAdd(state.categories);
    await this.db.journals.bulkAdd(state.journals);
    await this.db.postings.bulkAdd(state.postings);
    await this.db.reconciliations.bulkAdd(state.reconciliations);
    await this.db.audit.bulkAdd(state.audit);
    for (const table of [...cardTables, ...obligationTables, ...planningTables])
      await this.db.table(table).bulkAdd(state[table]);
  }
  read(): Promise<State> {
    return this.db.transaction('r', this.db.tables, () => this.load());
  }
  run<T>(work: (state: State) => T): Promise<T> {
    return this.db.transaction('rw', this.db.tables, async () => {
      const state = await this.load();
      const result = work(state);
      state.profile.updatedAt = new Date().toISOString();
      await this.write(state);
      return result;
    });
  }
  replace(state: State): Promise<void> {
    const snapshot = structuredClone(state);
    validateState(snapshot);
    ensure(
      snapshot.profile.mode === this.mode,
      'MODE',
      'El modo del respaldo no coincide con este perfil.',
    );
    return this.db.transaction('rw', this.db.tables, () => this.write(snapshot));
  }
}
