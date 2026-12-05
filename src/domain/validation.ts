import { planningSchemas, validatePlanning } from './planningValidation';
import { initializationMetadataSchema } from './initializationSchema';
import { planningTables } from './planning';
import { z } from 'zod';
import type { State, Meta } from './models';
import { ensure } from './errors';
import { today, validDate } from './dates';
import { assertBalanced, balance, dashboard } from './ledger';
import { sum } from './money';
import { cardSchemas, validateCards } from './cardValidation';
import { obligationSchemas, validateObligations } from './obligationValidation';
import { obligationTables } from './obligations';
import { cardTables } from './cards';

const id = z.uuid();
const date = z.string().refine((v) => {
  try {
    validDate(v);
    return true;
  } catch {
    return false;
  }
});
const timestamp = z.iso.datetime();
const integer = z.number().int().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER);
const name = z.string().trim().min(1).max(100);
const meta = {
  id,
  profileId: id,
  schemaVersion: z.literal(1),
  createdAt: timestamp,
  updatedAt: timestamp,
  revision: z.number().int().min(1),
};
const profile = z.strictObject({
  initialization: initializationMetadataSchema.optional(),
  id,
  schemaVersion: z.literal(1),
  locale: z.literal('es-MX'),
  currency: z.literal('MXN'),
  timezone: z.literal('America/Mexico_City'),
  mode: z.enum(['real', 'demo']),
  createdAt: timestamp,
  updatedAt: timestamp,
});
const account = z.strictObject({
  ...meta,
  name,
  type: z.enum(['asset', 'liability', 'income', 'expense', 'equity', 'receivable', 'payable']),
  subtype: z.enum([
    'debit',
    'savings',
    'cash',
    'pocket',
    'card',
    'category',
    'opening',
    'adjustment',
    'personal',
  ]),
  institution: name.optional(),
  openingDate: date.optional(),
  confirmed: z.boolean(),
  archived: z.boolean(),
});
const category = z.strictObject({
  ...meta,
  name,
  parentId: id.optional(),
  direction: z.enum(['income', 'expense']),
  ledgerAccountId: id,
  archived: z.boolean(),
});
const journal = z.strictObject({
  ...meta,
  kind: z.enum([
    'opening',
    'expense',
    'income',
    'transfer',
    'interest',
    'reconciliation',
    'reversal',
    'card-payment',
    'refund',
    'cashback',
    'loan',
    'settlement',
    'reclassify',
    'debt-cancel',
  ]),
  effectiveDate: date,
  postingDate: date,
  description: z.string().max(500).optional(),
  nature: z
    .enum(['necesidad', 'compromiso', 'deseo', 'desarrollo personal', 'generación de ingresos'])
    .optional(),
  categoryId: id.optional(),
  reversalOf: id.optional(),
  refundOf: id.optional(),
  merchant: z.string().max(100).optional(),
  status: z.literal('confirmed'),
  idempotencyKey: z.string().min(1).max(150),
});
const posting = z.strictObject({ ...meta, journalId: id, accountId: id, signedCents: integer });
const reconciliation = z.strictObject({
  ...meta,
  accountId: id,
  asOfDate: date,
  expectedCents: integer,
  observedCents: integer,
  adjustmentJournalId: id,
  reason: z.string().max(500).optional(),
});
const audit = z.strictObject({
  ...meta,
  entityId: id,
  action: z.enum(['create', 'update', 'archive', 'reactivate', 'reverse', 'restore']),
  before: z.string().max(200000).optional(),
});
export const stateSchema = z.strictObject({
  profile,
  accounts: z.array(account),
  categories: z.array(category),
  journals: z.array(journal),
  postings: z.array(posting),
  reconciliations: z.array(reconciliation),
  audit: z.array(audit),
  ...cardSchemas,
  ...obligationSchemas,
  ...planningSchemas,
});
export const backupSchema = z.strictObject({
  format: z.literal('finanzas-local'),
  version: z.literal(4),
  exportedAt: timestamp,
  state: stateSchema,
});
export const m3StateSchema = stateSchema.omit({
  budgets: true,
  budgetTemplates: true,
  expectedIncome: true,
  savingsTargets: true,
  goals: true,
  savingsEvents: true,
  historicalInfo: true,
});
export const m3BackupSchema = z.strictObject({
  format: z.literal('finanzas-local'),
  version: z.literal(3),
  exportedAt: timestamp,
  state: m3StateSchema,
});
export const m2StateSchema = m3StateSchema.omit({
  recurring: true,
  occurrences: true,
  debts: true,
  settlements: true,
  sharedPurchases: true,
  refundRequests: true,
  refundReceipts: true,
});
export const m2BackupSchema = z.strictObject({
  format: z.literal('finanzas-local'),
  version: z.literal(2),
  exportedAt: timestamp,
  state: m2StateSchema,
});
export const legacyBackupSchema = z.strictObject({
  format: z.literal('finanzas-local'),
  version: z.literal(1),
  exportedAt: timestamp,
  state: m2StateSchema.omit({
    cards: true,
    statements: true,
    statementAllocations: true,
    cardPayments: true,
    plans: true,
    installments: true,
    installmentPayments: true,
    planRefunds: true,
  }),
});

export function validateState(input: unknown): asserts input is State {
  const parsed = stateSchema.safeParse(input);
  ensure(parsed.success, 'SCHEMA', 'Los datos tienen un formato o versión incompatible.');
  const s = parsed.data;
  const all = [
    ...s.accounts,
    ...s.categories,
    ...s.journals,
    ...s.postings,
    ...s.reconciliations,
    ...s.audit,
    ...cardTables.flatMap<Meta>((table) => s[table]),
    ...obligationTables.flatMap<Meta>((table) => s[table]),
    ...planningTables.flatMap<Meta>((table) => s[table]),
  ];
  ensure(
    new Set(all.map((r) => r.id)).size === all.length,
    'DUPLICATE',
    'Hay identificadores duplicados.',
  );
  ensure(
    all.every((r) => r.profileId === s.profile.id),
    'PROFILE',
    'Los datos pertenecen a otro perfil.',
  );
  const accounts = new Map(s.accounts.map((a) => [a.id, a]));
  const initialization = s.profile.initialization;
  if (initialization) {
    const ids = [
      initialization.batchId,
      ...initialization.institutions.map((i) => i.id),
      ...initialization.groups.map((g) => g.id),
      ...initialization.unresolved.map((u) => u.id),
    ];
    ensure(
      new Set(ids).size === ids.length &&
        ids.every((id) => !all.some((r) => r.id === id) && id !== s.profile.id),
      'IMPORT_IDS',
      'Identificadores de inicialización duplicados.',
    );
    ensure(
      new Set(initialization.accounts.map((a) => a.accountId)).size ===
        initialization.accounts.length &&
        initialization.accounts.every(
          (a) =>
            accounts.has(a.accountId) &&
            (!a.institutionId ||
              initialization.institutions.some((i) => i.id === a.institutionId)) &&
            (!a.groupId || initialization.groups.some((g) => g.id === a.groupId)),
        ) &&
        initialization.groups.every(
          (g) =>
            !g.institutionId || initialization.institutions.some((i) => i.id === g.institutionId),
        ),
      'IMPORT_REFERENCE',
      'Metadatos de inicialización con referencias inválidas.',
    );
    ensure(
      initialization.date <= today() &&
        s.historicalInfo.every((h) => h.date <= initialization.date),
      'IMPORT_DATE',
      'Historia posterior a la inicialización.',
    );
  }
  const journals = new Map(s.journals.map((j) => [j.id, j]));
  const categories = new Map(s.categories.map((c) => [c.id, c]));
  for (const subtype of ['opening', 'adjustment'])
    ensure(
      s.accounts.filter((a) => a.subtype === subtype && a.type === 'equity').length === 1,
      'SETUP',
      'Debe existir una única cuenta de patrimonio por propósito.',
    );
  ensure(
    new Set(s.journals.map((j) => j.idempotencyKey)).size === s.journals.length,
    'DUPLICATE',
    'Este movimiento ya fue registrado.',
  );
  ensure(
    new Set(s.categories.map((c) => c.ledgerAccountId)).size === s.categories.length,
    'CATEGORY',
    'Las categorías no pueden compartir una cuenta contable.',
  );
  for (const a of s.accounts) {
    const valid = ['receivable', 'payable'].includes(a.type)
      ? a.subtype === 'personal'
      : a.type === 'asset'
        ? ['debit', 'savings', 'cash', 'pocket'].includes(a.subtype)
        : a.type === 'liability'
          ? a.subtype === 'card'
          : a.type === 'equity'
            ? ['opening', 'adjustment'].includes(a.subtype)
            : a.subtype === 'category';
    ensure(valid, 'ACCOUNT', 'Tipo de cuenta incompatible.');
    if (['asset', 'liability'].includes(a.type)) {
      ensure(
        a.confirmed === Boolean(a.openingDate),
        'OPENING',
        'Falta la fecha del saldo inicial confirmado.',
      );
      const openings = s.postings.filter(
        (p) => p.accountId === a.id && journals.get(p.journalId)?.kind === 'opening',
      );
      ensure(
        openings.length === (a.confirmed ? 1 : 0),
        'OPENING',
        'Cada cuenta confirmada requiere un único saldo inicial.',
      );
    }
    balance(s, a.id);
  }
  for (const c of s.categories) {
    ensure(
      accounts.get(c.ledgerAccountId)?.type === c.direction,
      'CATEGORY',
      'La categoría no tiene una cuenta contable válida.',
    );
    const visited = new Set([c.id]);
    let parent = c.parentId;
    while (parent) {
      const p = categories.get(parent);
      ensure(
        p && p.direction === c.direction && !visited.has(parent),
        'CATEGORY',
        'La jerarquía de categorías es inválida.',
      );
      visited.add(parent);
      parent = p.parentId;
    }
  }
  for (const p of s.postings) {
    const a = accounts.get(p.accountId);
    const j = journals.get(p.journalId);
    ensure(a && j, 'REFERENCE', 'Una partida apunta a una cuenta o movimiento inexistente.');
    if (['asset', 'liability'].includes(a.type)) {
      ensure(
        a.confirmed && a.openingDate && j.effectiveDate >= a.openingDate,
        'BASELINE',
        'Hay movimientos anteriores al saldo inicial o en una cuenta pendiente.',
      );
      if (j.kind === 'opening')
        ensure(j.effectiveDate === a.openingDate, 'BASELINE', 'El saldo inicial tiene otra fecha.');
    }
  }
  for (const j of s.journals) {
    ensure(
      j.effectiveDate <= today() && j.postingDate <= today() && j.postingDate >= j.effectiveDate,
      'FUTURE',
      'El respaldo contiene movimientos confirmados con fecha futura.',
    );
    const ps = s.postings.filter((p) => p.journalId === j.id);
    assertBalanced(ps.map((p) => p.signedCents));
    ensure(
      ps.length === 2 && new Set(ps.map((p) => p.accountId)).size === 2,
      'LEDGER',
      'M1 requiere dos cuentas distintas por asiento.',
    );
    const pair = ps.map((p) => ({ ...p, account: accounts.get(p.accountId)! }));
    const asset = pair.find((p) => p.account.type === 'asset');
    if (['expense', 'income', 'interest'].includes(j.kind)) {
      const c = j.categoryId ? categories.get(j.categoryId) : undefined;
      const direction = j.kind === 'expense' ? 'expense' : 'income';
      const cp = pair.find((p) => p.accountId === c?.ledgerAccountId);
      ensure(
        c?.direction === direction &&
          cp &&
          (asset || (j.kind === 'expense' && pair.some((p) => p.account.type === 'liability'))) &&
          (direction === 'expense' ? cp.signedCents > 0 : cp.signedCents < 0),
        'SEMANTICS',
        'El movimiento no coincide con su categoría o dirección.',
      );
    } else if (j.kind === 'card-payment') {
      ensure(
        asset &&
          asset.signedCents < 0 &&
          pair.some((p) => p.account.type === 'liability' && p.signedCents > 0),
        'PAYMENT',
        'El pago requiere activo y pasivo.',
      );
    } else if (j.kind === 'refund' || j.kind === 'cashback') {
      const c = categories.get(j.categoryId ?? '');
      ensure(
        c?.direction === (j.kind === 'refund' ? 'expense' : 'income') &&
          pair.some((p) => p.accountId === c.ledgerAccountId && p.signedCents < 0) &&
          pair.some((p) => ['liability', 'asset'].includes(p.account.type) && p.signedCents > 0),
        'CREDIT',
        'La devolución o recompensa no coincide con su categoría.',
      );
    } else if (j.kind === 'transfer') {
      ensure(
        pair.every((p) => p.account.type === 'asset') && ps.some((p) => p.signedCents > 0),
        'SEMANTICS',
        'La transferencia requiere dos activos y un importe positivo.',
      );
    } else if (j.kind === 'opening' || j.kind === 'reconciliation') {
      ensure(
        pair.some((p) =>
          [
            'asset',
            'liability',
            ...(j.kind === 'opening' ? ['receivable', 'payable'] : []),
          ].includes(p.account.type),
        ) &&
          pair.some(
            (p) =>
              p.account.type === 'equity' &&
              p.account.subtype === (j.kind === 'opening' ? 'opening' : 'adjustment'),
          ),
        'SEMANTICS',
        'El saldo inicial o ajuste debe compensarse contra patrimonio.',
      );
      if (j.kind === 'reconciliation')
        ensure(
          s.reconciliations.filter((r) => r.adjustmentJournalId === j.id).length === 1,
          'REFERENCE',
          'Falta el detalle de conciliación.',
        );
    } else if (['loan', 'settlement', 'reclassify', 'debt-cancel'].includes(j.kind)) {
      // Validated with linked personal records below.
    } else {
      const original = j.reversalOf ? journals.get(j.reversalOf) : undefined;
      ensure(
        original &&
          ['expense', 'income', 'interest', 'transfer'].includes(original.kind) &&
          j.effectiveDate >= original.effectiveDate &&
          j.categoryId === original.categoryId,
        'REVERSAL',
        'La reversión no tiene un movimiento original válido.',
      );
      const ops = s.postings.filter((p) => p.journalId === original.id);
      ensure(
        ps.every((p) =>
          ops.some((o) => p.accountId === o.accountId && p.signedCents === -o.signedCents),
        ),
        'REVERSAL',
        'La reversión no compensa el asiento original.',
      );
    }
    if (j.kind !== 'reversal')
      ensure(!j.reversalOf, 'REVERSAL', 'Referencia de reversión inesperada.');
    if (
      !['expense', 'income', 'interest', 'reversal', 'refund', 'cashback', 'reclassify'].includes(
        j.kind,
      )
    )
      ensure(
        !j.categoryId && !j.nature,
        'CATEGORY',
        'Este asiento no lleva categoría ni naturaleza.',
      );
  }
  const reversals = s.journals.filter((j) => j.reversalOf).map((j) => j.reversalOf);
  ensure(
    new Set(reversals).size === reversals.length,
    'REVERSAL',
    'Un movimiento solo puede revertirse una vez.',
  );
  for (const r of s.reconciliations) {
    const j = journals.get(r.adjustmentJournalId);
    const p = s.postings.find((p) => p.journalId === j?.id && p.accountId === r.accountId);
    ensure(
      j?.kind === 'reconciliation' &&
        j.effectiveDate === r.asOfDate &&
        ['asset', 'liability'].includes(accounts.get(r.accountId)?.type ?? '') &&
        p?.signedCents === sum([r.observedCents, -r.expectedCents]),
      'RECONCILIATION',
      'La conciliación no coincide con el ajuste.',
    );
  }
  const entityIds = new Set([
    s.profile.id,
    ...(s.profile.initialization ? [s.profile.initialization.batchId] : []),
    ...all.map((r) => r.id),
  ]);
  ensure(
    s.audit.every((a) => entityIds.has(a.entityId)),
    'AUDIT',
    'El historial contiene referencias inexistentes.',
  );
  validateCards(s);
  validateObligations(s);
  validatePlanning(s);
  dashboard(s, ''); // Also validate cross-account aggregate safe ranges.
  for (const month of new Set(s.journals.map((j) => j.effectiveDate.slice(0, 7))))
    dashboard(s, month);
}
