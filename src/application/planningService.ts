import type {
  State,
  Budget,
  BudgetDefinition,
  ExpectedIncome,
  SavingsGoal,
  SavingsTarget,
  Meta,
  HistoricalInfo,
} from '../domain/models';
import type { UnitOfWork } from './ports';
import { metadata } from './seed';
import { audit, recordMovement } from './services';
import { ensure } from '../domain/errors';
import { monthRange } from '../domain/reporting';
import { balance } from '../domain/ledger';
import { sum } from '../domain/money';
import { isSavingsAccount } from '../domain/planning';
function touch(s: State, x: Meta) {
  audit(s, x.id, 'update', JSON.stringify(x));
  x.revision++;
  x.updatedAt = new Date().toISOString();
}
type GoalInput = Omit<SavingsGoal, keyof Meta>;
function checkAllocation(s: State, g: SavingsGoal) {
  if (g.status === 'archived' || !g.accountId || g.mode === 'whole') return;
  const total = sum(
    s.goals
      .filter((x) => x.id !== g.id && x.status !== 'archived' && x.accountId === g.accountId)
      .map((x) => x.allocatedCents),
  );
  ensure(
    sum([total, g.allocatedCents]) <= Math.max(0, balance(s, g.accountId)),
    'ALLOCATION',
    'Las asignaciones superan el saldo confirmado de la cuenta.',
  );
}
export class PlanningService {
  constructor(private readonly repository: UnitOfWork) {}
  budget(input: BudgetDefinition & { month: string }, key: string, id?: string) {
    return this.repository.run((s) => {
      monthRange(input.month);
      const old = id ? s.budgets.find((b) => b.id === id && !b.deleted) : undefined;
      ensure(!id || old, 'BUDGET', 'No existe el presupuesto.');
      if (old) {
        ensure(old.month === input.month, 'BUDGET', 'Para otro mes, copia el presupuesto.');
        touch(s, old);
        Object.assign(old, input);
        return old.id;
      }
      ensure(!s.budgets.some((b) => b.id === key), 'DUPLICATE', 'El presupuesto ya existe.');
      const b: Budget = {
        ...metadata(s.profile.id),
        ...input,
        id: key,
        archived: false,
        deleted: false,
      };
      s.budgets.push(b);
      audit(s, b.id, 'create');
      return b.id;
    });
  }
  budgetStatus(id: string, action: 'archive' | 'restore' | 'delete') {
    return this.repository.run((s) => {
      const b = s.budgets.find((b) => b.id === id);
      ensure(b, 'BUDGET', 'No existe el presupuesto.');
      touch(s, b);
      b.archived = action !== 'restore';
      b.deleted = action === 'delete';
    });
  }
  copyBudgets(from: string, to: string) {
    return this.repository.run((s) => {
      monthRange(from);
      monthRange(to);
      ensure(from !== to, 'MONTH', 'Selecciona otro mes.');
      const source = s.budgets.filter((b) => b.month === from && !b.archived && !b.deleted);
      ensure(source.length, 'BUDGET', 'El mes no contiene presupuestos activos.');
      for (const b of source) {
        const copy = { ...b, ...metadata(s.profile.id), month: to };
        s.budgets.push(copy);
        audit(s, copy.id, 'create');
      }
    });
  }
  saveTemplate(name: string, month: string, key: string) {
    return this.repository.run((s) => {
      ensure(!s.budgetTemplates.some((t) => t.id === key), 'DUPLICATE', 'La plantilla ya existe.');
      const definitions = s.budgets
        .filter((b) => b.month === month && !b.archived && !b.deleted)
        .map(({ name, limitCents, categoryIds, classification, overall }) => ({
          name,
          limitCents,
          categoryIds: [...categoryIds],
          classification,
          overall,
        }));
      const t = { ...metadata(s.profile.id), id: key, name, definitions, archived: false };
      s.budgetTemplates.push(t);
      audit(s, t.id, 'create');
    });
  }
  applyTemplate(id: string, month: string) {
    return this.repository.run((s) => {
      monthRange(month);
      const t = s.budgetTemplates.find((t) => t.id === id && !t.archived);
      ensure(t, 'TEMPLATE', 'Selecciona una plantilla activa.');
      for (const definition of t.definitions) {
        const b = {
          ...metadata(s.profile.id),
          ...definition,
          categoryIds: [...definition.categoryIds],
          month,
          archived: false,
          deleted: false,
        };
        s.budgets.push(b);
        audit(s, b.id, 'create');
      }
    });
  }
  income(input: Omit<ExpectedIncome, keyof Meta>, key: string, id?: string) {
    return this.repository.run((s) => {
      const old = id ? s.expectedIncome.find((i) => i.id === id) : undefined;
      ensure(!id || old, 'INCOME', 'No existe la fuente.');
      if (old) {
        touch(s, old);
        Object.assign(old, input);
        return old.id;
      }
      ensure(!s.expectedIncome.some((i) => i.id === key), 'DUPLICATE', 'La fuente ya existe.');
      const i = { ...metadata(s.profile.id), ...input, id: key };
      s.expectedIncome.push(i);
      audit(s, i.id, 'create');
      return i.id;
    });
  }
  target(input: Omit<SavingsTarget, keyof Meta>) {
    return this.repository.run((s) => {
      const t = s.savingsTargets.find((t) => t.month === input.month);
      if (t) {
        touch(s, t);
        Object.assign(t, input);
      } else {
        const x = { ...metadata(s.profile.id), ...input };
        s.savingsTargets.push(x);
        audit(s, x.id, 'create');
      }
    });
  }
  goal(input: GoalInput, key: string, id?: string) {
    return this.repository.run((s) => {
      const old = id ? s.goals.find((g) => g.id === id) : undefined;
      ensure(!id || old, 'GOAL', 'No existe el objetivo.');
      if (old) {
        ensure(
          !s.savingsEvents.some((e) => e.goalId === id) ||
            (old.accountId === input.accountId && old.mode === input.mode),
          'GOAL',
          'No cambies la cuenta ni el tipo de reserva de un objetivo con aportaciones vinculadas. Archívalo y crea otro.',
        );
        touch(s, old);
        Object.assign(old, input);
        checkAllocation(s, old);
        return old.id;
      }
      ensure(!s.goals.some((g) => g.id === key), 'DUPLICATE', 'El objetivo ya existe.');
      const g = { ...metadata(s.profile.id), ...input, id: key };
      checkAllocation(s, g);
      s.goals.push(g);
      audit(s, g.id, 'create');
      return g.id;
    });
  }
  savings(
    input: {
      journalId?: string;
      sourceId?: string;
      destinationId?: string;
      amountCents?: number;
      date?: string;
      goalId?: string;
    },
    key: string,
  ) {
    return this.repository.run((s) => {
      let journalId = input.journalId;
      if (!journalId)
        journalId = recordMovement(s, {
          kind: 'transfer',
          accountId: input.sourceId!,
          destinationId: input.destinationId!,
          amountCents: input.amountCents!,
          date: input.date!,
          key,
        });
      const j = s.journals.find((j) => j.id === journalId);
      ensure(
        j?.kind === 'transfer' && !s.journals.some((r) => r.reversalOf === journalId),
        'SAVINGS',
        'Selecciona una transferencia no revertida.',
      );
      ensure(
        !s.savingsEvents.some((e) => e.journalId === journalId),
        'DUPLICATE',
        'Esta transferencia ya cuenta como ahorro.',
      );
      const ps = s.postings.filter((p) => p.journalId === journalId),
        saving = ps.filter((p) => isSavingsAccount(s, p.accountId));
      ensure(
        saving.length === 1,
        'SAVINGS',
        'Designa una transferencia entre una cuenta de efectivo/débito y una cuenta de ahorro/cajita.',
      );
      const line = saving[0]!,
        direction = line.signedCents > 0 ? 'contribution' : 'withdrawal';
      const e = {
        ...metadata(s.profile.id),
        journalId,
        savingsAccountId: line.accountId,
        goalId: input.goalId,
        direction: direction as 'contribution' | 'withdrawal',
        amountCents: Math.abs(line.signedCents),
      };
      s.savingsEvents.push(e);
      audit(s, e.id, 'create');
      if (input.goalId) {
        const g = s.goals.find((g) => g.id === input.goalId);
        ensure(
          g && g.status === 'active' && g.accountId === line.accountId,
          'GOAL',
          'El objetivo debe estar activo y vinculado a la cuenta de ahorro.',
        );
        if (g.mode === 'earmark') {
          ensure(
            line.signedCents > 0 || -line.signedCents <= g.allocatedCents,
            'GOAL',
            'El retiro vinculado supera la reserva del objetivo. Designa el excedente sin objetivo.',
          );
          touch(s, g);
          g.allocatedCents = Math.max(0, sum([g.allocatedCents, line.signedCents]));
          checkAllocation(s, g);
        }
      }
      return e.id;
    });
  }
  information(input: Omit<HistoricalInfo, keyof Meta>, key: string) {
    return this.repository.run((s) => {
      ensure(!s.historicalInfo.some((h) => h.id === key), 'DUPLICATE', 'El dato ya existe.');
      const h = { ...metadata(s.profile.id), ...input, id: key };
      s.historicalInfo.push(h);
      audit(s, h.id, 'create');
    });
  }
}
