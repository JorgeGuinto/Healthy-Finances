import { PlanningService } from './planningService';
import {
  parseInitialization,
  previewInitialization,
  commitInitialization,
  type InitializationPreview,
} from './initialization';
import { emptyPlanning } from '../domain/planning';
import { emptyObligations } from '../domain/obligations';
import { ObligationService } from './obligationService';
import type {
  Account,
  Backup,
  Journal,
  JournalKind,
  Nature,
  State,
  Subtype,
} from '../domain/models';
import { ensure } from '../domain/errors';
import { cents, positive, sum } from '../domain/money';
import { today, validDate } from '../domain/dates';
import { balance } from '../domain/ledger';
import {
  backupSchema,
  legacyBackupSchema,
  m2BackupSchema,
  m3BackupSchema,
  validateState,
} from '../domain/validation';
import { CardService } from './cardService';
import { legacyCardMetadata } from './migrations';
import type { UnitOfWork } from './ports';
import { metadata } from './seed';

export interface MovementInput {
  kind: 'expense' | 'income' | 'interest' | 'transfer';
  amountCents: number;
  accountId: string;
  destinationId?: string;
  categoryId?: string;
  date: string;
  postingDate?: string;
  merchant?: string;
  description?: string;
  nature?: Nature;
  key: string;
}
export interface AccountInput {
  name: string;
  subtype: Extract<Subtype, 'debit' | 'savings' | 'cash' | 'pocket' | 'card'>;
  institution?: string;
  openingCents?: number;
  date: string;
}
function title(value: string): string {
  ensure(
    value.trim().length > 0 && value.trim().length <= 100,
    'NAME',
    'Escribe un nombre de 1 a 100 caracteres.',
  );
  return value.trim();
}
export function actualDate(date: string) {
  validDate(date);
  ensure(date <= today(), 'FUTURE', 'Los movimientos confirmados no pueden tener fecha futura.');
}
export function audit(
  s: State,
  entityId: string,
  action: State['audit'][number]['action'],
  before?: string,
) {
  s.audit.push({ ...metadata(s.profile.id), entityId, action, ...(before ? { before } : {}) });
}
function touch(entity: { updatedAt: string; revision: number }) {
  entity.updatedAt = new Date().toISOString();
  entity.revision++;
}
function account(s: State, id: string): Account {
  const a = s.accounts.find((a) => a.id === id);
  ensure(
    a && !a.archived && a.confirmed,
    'ACCOUNT',
    'Selecciona una cuenta activa con saldo inicial confirmado.',
  );
  return a;
}
export function allowDate(s: State, a: Account, date: string, reconciliation = false) {
  actualDate(date);
  ensure(
    a.openingDate && date >= a.openingDate,
    'BASELINE',
    'La fecha es anterior al saldo inicial de la cuenta.',
  );
  const latest = s.reconciliations
    .filter((r) => r.accountId === a.id)
    .map((r) => r.asOfDate)
    .sort()
    .at(-1);
  ensure(
    !latest || (reconciliation ? date >= latest : date > latest),
    'RECONCILED',
    'La fecha ya está conciliada. Usa una fecha posterior para conservar el historial.',
  );
}
export function post(
  s: State,
  kind: JournalKind,
  date: string,
  key: string,
  lines: [string, number][],
  extra: Partial<
    Pick<
      Journal,
      | 'description'
      | 'categoryId'
      | 'nature'
      | 'reversalOf'
      | 'refundOf'
      | 'postingDate'
      | 'merchant'
    >
  > = {},
): Journal {
  ensure(
    key.length > 0 && !s.journals.some((j) => j.idempotencyKey === key),
    'DUPLICATE',
    'Este movimiento ya fue registrado.',
  );
  const journal: Journal = {
    ...metadata(s.profile.id),
    kind,
    effectiveDate: date,
    postingDate: today(),
    idempotencyKey: key,
    status: 'confirmed',
    ...extra,
  };
  s.journals.push(journal);
  lines.forEach(([accountId, signedCents]) =>
    s.postings.push({
      ...metadata(s.profile.id),
      accountId,
      signedCents: cents(signedCents),
      journalId: journal.id,
    }),
  );
  audit(s, journal.id, kind === 'reversal' ? 'reverse' : 'create');
  return journal;
}
function open(s: State, a: Account, amount: number, date: string, key: string) {
  actualDate(date);
  cents(amount);
  ensure(amount >= 0, 'AMOUNT', 'El saldo inicial debe ser cero o positivo.');
  a.confirmed = true;
  a.openingDate = date;
  const equity = s.accounts.find((a) => a.subtype === 'opening');
  ensure(equity, 'SETUP', 'Falta la cuenta de patrimonio inicial.');
  const signed = a.type === 'liability' ? -amount : amount;
  post(s, 'opening', date, key, [
    [a.id, signed],
    [equity.id, -signed],
  ]);
}

export class FinanceService {
  async previewInitialization(text: string) {
    return previewInitialization(this.repository, parseInitialization(text));
  }
  importInitialization(preview: InitializationPreview, confirmed: boolean) {
    return commitInitialization(this.repository, preview, confirmed);
  }
  readonly planning: PlanningService;
  readonly cards: CardService;
  readonly obligations: ObligationService;
  constructor(private readonly repository: UnitOfWork) {
    this.planning = new PlanningService(repository);
    this.cards = new CardService(repository);
    this.obligations = new ObligationService(repository);
  }
  async read() {
    const state = await this.repository.read();
    const label = (category: State['categories'][number]) =>
      `${state.categories.find((parent) => parent.id === category.parentId)?.name ?? category.name} / ${category.parentId ? category.name : ''}`;
    state.categories.sort((a, b) => label(a).localeCompare(label(b), 'es-MX'));
    return state;
  }
  createAccount(input: AccountInput, key: string): Promise<string> {
    return this.repository.run((s) => {
      ensure(!s.audit.some((e) => e.entityId === key), 'DUPLICATE', 'Esta cuenta ya fue creada.');
      const a: Account = {
        ...metadata(s.profile.id),
        id: key,
        name: title(input.name),
        type: input.subtype === 'card' ? 'liability' : 'asset',
        subtype: input.subtype,
        confirmed: false,
        archived: false,
        ...(input.institution?.trim() ? { institution: title(input.institution) } : {}),
      };
      s.accounts.push(a);
      if (input.openingCents !== undefined)
        open(s, a, input.openingCents, input.date, `opening:${key}`);
      audit(s, a.id, 'create');
      return a.id;
    });
  }
  confirmOpening(id: string, amount: number, date: string): Promise<void> {
    return this.repository.run((s) => {
      const a = s.accounts.find((a) => a.id === id && ['asset', 'liability'].includes(a.type));
      ensure(
        a && !a.confirmed && !a.archived,
        'OPENING',
        'Esta cuenta ya tiene saldo inicial o está archivada.',
      );
      open(s, a, amount, date, `opening:${id}`);
      touch(a);
      audit(s, id, 'update');
    });
  }
  updateAccount(id: string, name: string, archived: boolean): Promise<void> {
    return this.repository.run((s) => {
      const a = s.accounts.find((a) => a.id === id && ['asset', 'liability'].includes(a.type));
      ensure(a, 'ACCOUNT', 'No se encontró la cuenta.');
      ensure(!s.cards.some((c) => c.accountId === id), 'CARD', 'Edita esta cuenta desde Tarjetas.');
      a.name = title(name);
      a.archived = archived;
      touch(a);
      audit(s, id, archived ? 'archive' : 'reactivate');
    });
  }
  saveCategory(
    name: string,
    direction: 'expense' | 'income',
    id?: string,
    parentId?: string,
  ): Promise<void> {
    return this.repository.run((s) => {
      if (id) {
        const c = s.categories.find((c) => c.id === id);
        ensure(c, 'CATEGORY', 'No se encontró la categoría.');
        c.name = title(name);
        touch(c);
        const a = s.accounts.find((a) => a.id === c.ledgerAccountId)!;
        a.name = c.name;
        touch(a);
        audit(s, c.id, 'update');
      } else {
        const a: Account = {
          ...metadata(s.profile.id),
          name: title(name),
          type: direction,
          subtype: 'category',
          confirmed: true,
          archived: false,
        };
        s.accounts.push(a);
        const c = {
          ...metadata(s.profile.id),
          name: a.name,
          direction,
          ledgerAccountId: a.id,
          archived: false,
          ...(parentId ? { parentId } : {}),
        };
        s.categories.push(c);
        audit(s, c.id, 'create');
      }
    });
  }
  record(input: MovementInput): Promise<string> {
    return this.repository.run((s) => recordMovement(s, input));
  }
  reconciliationPreview(
    id: string,
    date: string,
    observed: number,
  ): Promise<{ expected: number; delta: number }> {
    return this.repository.read().then((s) => {
      const a = account(s, id);
      ensure(a.type === 'asset', 'ACCOUNT', 'Selecciona una cuenta de activo.');
      allowDate(s, a, date, true);
      cents(observed);
      const expected = balance(s, id, date);
      return { expected, delta: sum([observed, -expected]) };
    });
  }
  reconcile(
    id: string,
    date: string,
    observed: number,
    expected: number,
    reason: string,
    key: string,
  ): Promise<void> {
    return this.repository.run((s) => {
      const a = account(s, id);
      ensure(a.type === 'asset', 'ACCOUNT', 'Selecciona una cuenta de activo.');
      allowDate(s, a, date, true);
      cents(observed);
      ensure(
        balance(s, id, date) === expected,
        'STALE',
        'El saldo cambió. Revisa de nuevo la diferencia antes de confirmar.',
      );
      const adjustment = s.accounts.find((a) => a.subtype === 'adjustment');
      ensure(adjustment, 'SETUP', 'Falta la cuenta de ajustes.');
      const delta = sum([observed, -expected]);
      const j = post(s, 'reconciliation', date, key, [
        [id, delta],
        [adjustment.id, -delta],
      ]);
      const r = {
        ...metadata(s.profile.id),
        accountId: id,
        asOfDate: date,
        expectedCents: expected,
        observedCents: observed,
        adjustmentJournalId: j.id,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      };
      s.reconciliations.push(r);
      audit(s, r.id, 'create');
    });
  }
  reverse(id: string, key: string): Promise<void> {
    return this.repository.run((s) => {
      const original = s.journals.find((j) => j.id === id);
      ensure(
        !s.occurrences.some((o) => o.journalId === id) &&
          !s.debts.some((d) => d.linkedJournalId === id) &&
          !s.refundRequests.some((r) => r.originalId === id) &&
          !s.plans.some((p) => p.purchaseJournalId === id) &&
          !s.journals.some((j) => j.refundOf === id),
        'LINKED',
        'Este movimiento tiene MSI, devoluciones, obligaciones o deudas vinculadas. Conserva su historial y corrige desde el módulo correspondiente.',
      );
      ensure(
        original &&
          ['expense', 'income', 'interest', 'transfer'].includes(original.kind) &&
          !s.journals.some((j) => j.reversalOf === id),
        'REVERSAL',
        'Este movimiento no se puede revertir.',
      );
      const lines = s.postings.filter((p) => p.journalId === id);
      for (const p of lines) {
        const a = account(s, p.accountId);
        if (['asset', 'liability'].includes(a.type)) allowDate(s, a, today());
      }
      post(
        s,
        'reversal',
        today(),
        key,
        lines.map((p) => [p.accountId, -p.signedCents]),
        {
          reversalOf: id,
          ...(original.categoryId ? { categoryId: original.categoryId } : {}),
          ...(original.nature ? { nature: original.nature } : {}),
          description: original.description
            ? `Reversión: ${original.description}`.slice(0, 500)
            : 'Reversión de movimiento',
        },
      );
      const event = s.savingsEvents.find((e) => e.journalId === id);
      const goal = s.goals.find((g) => g.id === event?.goalId);
      if (event && goal?.mode === 'earmark') {
        audit(s, goal.id, 'update', JSON.stringify(goal));
        goal.allocatedCents = Math.max(
          0,
          sum([
            goal.allocatedCents,
            event.direction === 'contribution' ? -event.amountCents : event.amountCents,
          ]),
        );
        goal.revision++;
        goal.updatedAt = new Date().toISOString();
      }
    });
  }
  async exportBackup(): Promise<Backup> {
    const state = await this.repository.read();
    validateState(state);
    return { format: 'finanzas-local', version: 4, exportedAt: new Date().toISOString(), state };
  }
  async previewBackup(text: string): Promise<Backup> {
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new Error('El archivo no contiene JSON válido.');
    }
    const old = legacyBackupSchema.safeParse(raw);
    if (old.success)
      raw = {
        ...old.data,
        version: 2,
        state: {
          ...old.data.state,
          cards: old.data.state.accounts
            .filter((a) => a.type === 'liability')
            .map(legacyCardMetadata),
          statements: [],
          statementAllocations: [],
          cardPayments: [],
          plans: [],
          installments: [],
          installmentPayments: [],
          planRefunds: [],
        },
      };
    const m2 = m2BackupSchema.safeParse(raw);
    if (m2.success)
      raw = { ...m2.data, version: 3, state: { ...m2.data.state, ...emptyObligations() } };
    const m3 = m3BackupSchema.safeParse(raw);
    if (m3.success)
      raw = { ...m3.data, version: 4, state: { ...m3.data.state, ...emptyPlanning() } };
    const result = backupSchema.safeParse(raw);
    ensure(result.success, 'BACKUP', 'El respaldo no tiene un formato o versión compatible.');
    validateState(result.data.state);
    const current = await this.repository.read();
    ensure(
      result.data.state.profile.mode === current.profile.mode,
      'MODE',
      'Un respaldo de demostración solo puede abrirse en modo demostración.',
    );
    return result.data;
  }
  async restore(backup: Backup): Promise<void> {
    const validated = await this.previewBackup(JSON.stringify(backup));
    audit(validated.state, validated.state.profile.id, 'restore');
    await this.repository.replace(validated.state);
  }
}

export function recordMovement(s: State, input: MovementInput): string {
  positive(input.amountCents);
  const a = account(s, input.accountId);
  ensure(
    a.type === 'asset' ||
      (input.kind === 'expense' &&
        s.cards.some((c) => c.accountId === a.id && c.status === 'active')),
    'ACCOUNT',
    'Este registro requiere una cuenta de efectivo, débito o ahorro.',
  );
  allowDate(s, a, input.date);
  const extra: Partial<Journal> = {};
  if (input.postingDate) {
    actualDate(input.postingDate);
    ensure(
      input.postingDate >= input.date,
      'DATE',
      'La fecha de contabilización no puede ser anterior a la compra.',
    );
    extra.postingDate = input.postingDate;
  } else extra.postingDate = input.date;
  if (input.merchant?.trim()) extra.merchant = input.merchant.trim();
  if (input.description?.trim()) extra.description = input.description.trim();
  let lines: [string, number][];
  if (input.kind === 'transfer') {
    const destination = account(s, input.destinationId ?? '');
    ensure(
      destination.type === 'asset' && destination.id !== a.id,
      'TRANSFER',
      'Selecciona dos cuentas distintas.',
    );
    allowDate(s, destination, input.date);
    lines = [
      [a.id, -input.amountCents],
      [destination.id, input.amountCents],
    ];
  } else {
    const c = s.categories.find((c) => c.id === input.categoryId && !c.archived);
    ensure(
      c && c.direction === (input.kind === 'expense' ? 'expense' : 'income'),
      'CATEGORY',
      'Selecciona una categoría de la dirección correcta.',
    );
    extra.categoryId = c.id;
    if (input.nature) extra.nature = input.nature;
    const assetDelta = input.kind === 'expense' ? -input.amountCents : input.amountCents;
    lines = [
      [a.id, assetDelta],
      [c.ledgerAccountId, -assetDelta],
    ];
  }
  return post(s, input.kind, input.date, input.key, lines, extra).id;
}
