import { z } from 'zod';
import { cardSchemas } from './cardValidation';
import { planningSchemas } from './planningValidation';
import { obligationSchemas } from './obligationValidation';
const id = z.uuid(),
  name = z.string().min(1).max(100),
  note = z.string().max(500),
  date = z.iso.date();
const cents = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const meta = {
  profileId: true,
  schemaVersion: true,
  createdAt: true,
  updatedAt: true,
  revision: true,
} as const;
const rate = z.string().regex(/^\d{1,3}(\.\d{1,6})?$/);
export const initializationMetadataSchema = z.strictObject({
  batchId: id,
  date,
  importedAt: z.iso.datetime(),
  institutions: z.array(z.strictObject({ id, name })),
  groups: z.array(
    z.strictObject({
      id,
      name,
      institutionId: id.optional(),
      reportedTotalCents: cents.nullable(),
    }),
  ),
  accounts: z.array(
    z.strictObject({
      accountId: id,
      institutionId: id.optional(),
      groupId: id.optional(),
      annualRate: rate.optional(),
      purpose: note.optional(),
    }),
  ),
  unresolved: z.array(
    z.strictObject({
      id,
      entityType: z.enum([
        'account',
        'card',
        'statement',
        'installment',
        'debt',
        'refund',
        'recurring',
        'income',
        'budget',
        'goal',
      ]),
      name,
      amountCents: z.null(),
      reason: note.min(1),
    }),
  ),
  warnings: z.array(note),
});
export const initializationSchema = z.strictObject({
  format: z.literal('finanzas-initialization'),
  version: z.literal(1),
  batchId: id,
  initializationDate: date,
  institutions: initializationMetadataSchema.shape.institutions,
  groups: initializationMetadataSchema.shape.groups,
  unresolved: initializationMetadataSchema.shape.unresolved,
  categories: z.array(
    z.strictObject({ id, name, direction: z.enum(['expense', 'income']), parentId: id.optional() }),
  ),
  accounts: z.array(
    z.strictObject({
      id,
      name,
      subtype: z.enum(['debit', 'cash', 'savings', 'pocket']),
      institutionId: id.optional(),
      groupId: id.optional(),
      openingCents: cents.nullable(),
      annualRate: rate.optional(),
      purpose: note.optional(),
    }),
  ),
  cards: z.array(
    z.strictObject({
      id,
      accountId: id,
      name,
      institutionId: id.optional(),
      openingDebtCents: cents.nullable(),
      config: cardSchemas.cards.element.pick({
        limitCents: true,
        closingDay: true,
        dueDay: true,
        color: true,
        annualRate: true,
        aliases: true,
        status: true,
      }),
      billedCents: cents.optional(),
      unbilledCents: cents.optional(),
      futureCents: cents.optional(),
    }),
  ),
  statements: z.array(
    cardSchemas.statements.element.omit({
      ...meta,
      rootId: true,
      supersedesId: true,
      version: true,
    }),
  ),
  transactions: z.array(
    z.strictObject({
      id,
      mode: z.enum(['information', 'posted']),
      date,
      kind: z.enum(['expense', 'income', 'interest', 'transfer']),
      accountId: id.optional(),
      destinationId: id.optional(),
      categoryId: id.optional(),
      amountCents: cents.positive(),
      description: note.optional(),
      merchant: name.optional(),
      nature: z
        .enum(['necesidad', 'compromiso', 'deseo', 'desarrollo personal', 'generación de ingresos'])
        .optional(),
      personalCents: cents.optional(),
      recoverableDebtIds: z.array(id).optional(),
      installmentPlanId: id.optional(),
    }),
  ),
  installmentPlans: z.array(
    z.strictObject({
      id,
      cardId: id,
      categoryId: id,
      amountCents: cents.positive(),
      date,
      count: z.number().int().min(1).max(120),
      firstDueDate: date,
      firstSequence: z.number().int().min(1).max(120),
      billedBefore: z.number().int().min(0).max(120),
      paidBefore: z.number().int().min(0).max(120).optional(),
      currentBilled: z.boolean(),
      trackedCents: cents.positive(),
      description: note.optional(),
    }),
  ),
  debts: z.array(
    z.strictObject({
      id,
      accountId: id,
      direction: z.enum(['receivable', 'payable']),
      remainingCents: cents.positive(),
      person: name.optional(),
      dueDate: date.optional(),
      description: note.optional(),
    }),
  ),
  refunds: z.array(
    z.strictObject({
      id,
      originalId: id,
      destinationId: id,
      merchant: name,
      expectedCents: cents.positive(),
      requestDate: date,
      status: z.enum(['planned', 'requested', 'approved']),
      notes: note.optional(),
    }),
  ),
  recurring: z.array(obligationSchemas.recurring.element.omit(meta)),
  expectedIncome: z.array(planningSchemas.expectedIncome.element.omit(meta)),
  budgets: z.array(planningSchemas.budgets.element.omit(meta)),
  savingsTargets: z.array(planningSchemas.savingsTargets.element.omit(meta)),
  goals: z.array(planningSchemas.goals.element.omit(meta)),
});
export type InitializationInput = z.infer<typeof initializationSchema>;
export type InitializationMetadata = z.infer<typeof initializationMetadataSchema>;
