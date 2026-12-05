import { z } from 'zod';
import type { State, BudgetDefinition } from './models';
import { validDate } from './dates';
import { ensure } from './errors';
import { budgetsOverlap, isSavingsAccount } from './planning';
import { sum } from './money';
const id = z.uuid(),
  amount = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  note = z.string().max(500).optional(),
  name = z.string().trim().min(1).max(100);
const date = z.string().refine((v) => {
    try {
      validDate(v);
      return true;
    } catch {
      return false;
    }
  }),
  month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const meta = {
  id,
  profileId: id,
  schemaVersion: z.literal(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  revision: z.number().int().positive(),
};
const definition = {
  name,
  limitCents: amount.positive(),
  categoryIds: z.array(id),
  classification: z.enum(['all', 'recurring', 'discretionary']),
  overall: z.boolean(),
};
export const planningSchemas = {
  budgets: z.array(
    z.strictObject({ ...meta, ...definition, month, archived: z.boolean(), deleted: z.boolean() }),
  ),
  budgetTemplates: z.array(
    z.strictObject({
      ...meta,
      name,
      definitions: z.array(z.strictObject(definition)).min(1),
      archived: z.boolean(),
    }),
  ),
  expectedIncome: z.array(
    z.strictObject({
      ...meta,
      name,
      description: note,
      amountCents: amount.positive(),
      frequency: z.enum(['weekly', 'biweekly', 'semimonthly', 'monthly', 'custom']),
      startDate: date,
      endDate: date.optional(),
      anchorDate: date.optional(),
      customDays: z.number().int().min(1).max(3650).optional(),
      firstDay: z.number().int().min(1).max(30),
      secondDay: z.number().int().min(2).max(31),
      accountId: id.optional(),
      active: z.boolean(),
    }),
  ),
  savingsTargets: z.array(
    z.strictObject({
      ...meta,
      month,
      mode: z.enum(['amount', 'percentage']),
      amountCents: amount,
      basisPoints: z.number().int().min(0).max(10000),
    }),
  ),
  goals: z.array(
    z.strictObject({
      ...meta,
      name,
      description: note,
      targetCents: amount.positive(),
      targetDate: date.optional(),
      priority: z.number().int().min(1).max(99),
      accountId: id.optional(),
      mode: z.enum(['whole', 'earmark']),
      allocatedCents: amount,
      status: z.enum(['active', 'paused', 'completed', 'archived']),
    }),
  ),
  savingsEvents: z.array(
    z.strictObject({
      ...meta,
      journalId: id,
      savingsAccountId: id,
      goalId: id.optional(),
      direction: z.enum(['contribution', 'withdrawal']),
      amountCents: amount.positive(),
    }),
  ),
  historicalInfo: z.array(
    z.strictObject({
      nature: z
        .enum(['necesidad', 'compromiso', 'deseo', 'desarrollo personal', 'generación de ingresos'])
        .optional(),
      accountId: id.optional(),
      personalCents: amount.optional(),
      recoverableDebtIds: z.array(id).optional(),
      installmentPlanId: id.optional(),
      ...meta,
      date,
      direction: z.enum(['expense', 'income']),
      amountCents: amount.positive(),
      categoryId: id.optional(),
      merchant: z.string().max(100).optional(),
      description: note,
    }),
  ),
};
export function validatePlanning(s: State) {
  const ok = (x: unknown, m: string) => ensure(x, 'PLANNING', m);
  function definitions(defs: BudgetDefinition[]) {
    ok(defs.filter((b) => b.overall).length <= 1, 'Solo un presupuesto global por mes/plantilla.');
    for (const b of defs) {
      ok(
        b.overall
          ? b.categoryIds.length === 0 && b.classification === 'all'
          : b.categoryIds.length > 0,
        'Elige categorías para el grupo o usa un global sin categorías.',
      );
      ok(
        new Set(b.categoryIds).size === b.categoryIds.length &&
          b.categoryIds.every((id) =>
            s.categories.some((c) => c.id === id && c.direction === 'expense'),
          ),
        'Categorías de presupuesto inválidas.',
      );
    }
    for (let i = 0; i < defs.length; i++)
      for (let j = i + 1; j < defs.length; j++)
        ok(
          !budgetsOverlap(s, defs[i]!, defs[j]!),
          'Los presupuestos se superponen: no repitas categorías/descendientes en grupos de la misma clasificación.',
        );
  }
  for (const budget of s.budgets) definitions([budget]);
  for (const month of new Set(s.budgets.map((b) => b.month)))
    definitions(s.budgets.filter((b) => b.month === month && !b.archived && !b.deleted));
  for (const t of s.budgetTemplates) definitions(t.definitions);
  ok(
    new Set(s.savingsTargets.map((t) => t.month)).size === s.savingsTargets.length,
    'Meta mensual duplicada.',
  );
  for (const i of s.expectedIncome)
    ok(
      (!i.accountId || s.accounts.some((a) => a.id === i.accountId && a.type === 'asset')) &&
        (!i.endDate || i.endDate >= i.startDate) &&
        (!i.anchorDate || i.anchorDate >= i.startDate) &&
        i.firstDay < i.secondDay &&
        (i.frequency !== 'custom' || i.customDays),
      'Fuente de ingreso inválida.',
    );
  for (const g of s.goals) {
    ok(
      g.mode !== 'whole' || g.allocatedCents === 0,
      'El saldo completo no admite una asignación parcial adicional.',
    );
    ok(
      !g.accountId ||
        s.accounts.some((a) => a.id === g.accountId && a.type === 'asset' && a.confirmed),
      'La cuenta del objetivo debe estar confirmada.',
    );
    ok(
      g.accountId || g.allocatedCents === 0,
      'Una asignación requiere una cuenta real que la respalde.',
    );
    if (g.status !== 'archived' && g.accountId)
      ok(
        !s.goals.some(
          (other) =>
            other.id !== g.id &&
            other.status !== 'archived' &&
            other.accountId === g.accountId &&
            (g.mode === 'whole' || other.mode === 'whole'),
        ),
        'Una cuenta completa no puede financiar varios objetivos. Usa asignaciones parciales.',
      );
  }
  ok(
    new Set(s.savingsEvents.map((e) => e.journalId)).size === s.savingsEvents.length,
    'La transferencia ya fue designada como ahorro.',
  );
  for (const e of s.savingsEvents) {
    const j = s.journals.find((j) => j.id === e.journalId),
      ps = s.postings.filter((p) => p.journalId === e.journalId),
      saving = ps.find((p) => p.accountId === e.savingsAccountId),
      other = ps.find((p) => p.accountId !== e.savingsAccountId);
    ok(
      j?.kind === 'transfer' &&
        isSavingsAccount(s, e.savingsAccountId) &&
        other &&
        !isSavingsAccount(s, other.accountId) &&
        saving?.signedCents === (e.direction === 'contribution' ? e.amountCents : -e.amountCents),
      'Solo designa transferencias que crucen entre efectivo y ahorro/cajita; no entre dos cuentas de ahorro.',
    );
    ok(
      !e.goalId || s.goals.some((g) => g.id === e.goalId && g.accountId === e.savingsAccountId),
      'El objetivo no corresponde a la cuenta de ahorro.',
    );
  }
  for (const h of s.historicalInfo) {
    if (h.recoverableDebtIds?.length)
      ok(
        h.direction === 'expense' &&
          h.personalCents !== undefined &&
          sum([
            h.personalCents,
            ...h.recoverableDebtIds.map(
              (id) => s.debts.find((d) => d.id === id)?.originalCents ?? 0,
            ),
          ]) <= h.amountCents,
        'División histórica inconsistente.',
      );
    ok(
      !h.accountId ||
        s.accounts.some((a) => a.id === h.accountId && ['asset', 'liability'].includes(a.type)),
      'Cuenta histórica inválida.',
    );
    ok(
      h.personalCents === undefined || h.personalCents <= h.amountCents,
      'Parte personal histórica inválida.',
    );
    ok(
      !h.installmentPlanId || s.plans.some((p) => p.id === h.installmentPlanId),
      'Plan histórico inválido.',
    );
    ok(
      !h.recoverableDebtIds ||
        (new Set(h.recoverableDebtIds).size === h.recoverableDebtIds.length &&
          h.recoverableDebtIds.every((id) =>
            s.debts.some((d) => d.id === id && d.direction === 'receivable'),
          )),
      'Adeudo histórico inválido.',
    );
    ok(
      !h.categoryId ||
        s.categories.some((c) => c.id === h.categoryId && c.direction === h.direction),
      'Categoría informativa inválida.',
    );
  }
  for (const p of s.plans) {
    const history = s.historicalInfo.filter((h) => h.installmentPlanId === p.id),
      first = s.installments
        .filter((i) => i.planId === p.id)
        .map((i) => i.dueDate)
        .sort()[0];
    ok(
      history.every(
        (h) =>
          h.direction === 'expense' &&
          h.categoryId === p.categoryId &&
          h.date < (first ?? '') &&
          !h.recoverableDebtIds?.length,
      ) && sum(history.map((h) => h.amountCents)) <= sum([p.originalCents, -p.trackedCents]),
      'Cuotas históricas duplicadas o fuera del principal previo.',
    );
    ok(new Set(history.map((h) => h.date)).size === history.length, 'Cuota histórica duplicada.');
  }
}
