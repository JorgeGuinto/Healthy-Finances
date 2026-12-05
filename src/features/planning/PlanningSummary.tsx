import type { State } from '../../domain/models';
import { monthlyPlan, savingsProgress, budgetResult, goalResults } from '../../domain/planning';
import { money } from '../../domain/money';
export const ratioLabel = (basisPoints: number | undefined) =>
  basisPoints === undefined
    ? 'Sin base'
    : Math.abs(basisPoints) >= 10000000000
      ? `${basisPoints < 0 ? '≤ −' : '≥ '}100,000,000%`
      : `${basisPoints < 0 ? '-' : ''}${Math.floor(Math.abs(basisPoints) / 100)}.${String(Math.abs(basisPoints) % 100).padStart(2, '0')}%`;
export const planningLinks = [
  ['presupuestos', 'Presupuestos'],
  ['objetivos', 'Objetivos de ahorro'],
  ['plan', 'Plan mensual'],
  ['patrimonio', 'Patrimonio'],
] as const;
export function PlanningLinks() {
  return (
    <nav className="obligation-links" aria-label="Planeación financiera">
      {planningLinks.map(([route, name]) => (
        <a className="button secondary" key={route} href={`#/${route}`}>
          {name}
        </a>
      ))}
    </nav>
  );
}
export function PlanningSummary({ state, month }: { state: State; month: string }) {
  const p = monthlyPlan(state, month),
    saving = savingsProgress(state, month),
    budgets = state.budgets.filter((b) => b.month === month && !b.archived && !b.deleted),
    warn = budgets.filter((b) =>
      ['overspent', 'full', 'warning'].includes(budgetResult(state, b).status),
    );
  return (
    <section className="panel">
      <h2>Tu plan de {month}</h2>
      <div className="card-metrics">
        <div>
          <span>Ingreso esperado · no disponible</span>
          <strong>{money(p.expected)}</strong>
        </div>
        <div>
          <span>Ingreso real recibido</span>
          <strong>{money(p.income)}</strong>
        </div>
        <div>
          <span>Ahorro designado neto</span>
          <strong>{money(saving.actual)}</strong>
        </div>
        <div>
          <span>Meta de ahorro · sobre ingreso real</span>
          <strong>{money(saving.targetCents)}</strong>
        </div>
      </div>
      <p>
        {budgets.length} presupuestos activos · {warn.length} en advertencia, consumidos o
        excedidos. Ahorro: {ratioLabel(saving.ratio)}.
      </p>
      {budgets.map((b) => {
        const r = budgetResult(state, b);
        return (
          <p key={b.id}>
            <a href="#/presupuestos">{b.name}</a>: {money(r.spent)} / {money(b.limitCents)} ·{' '}
            {ratioLabel(r.ratio)} {r.status === 'overspent' ? '· Excedido' : ''}
          </p>
        );
      })}
      {goalResults(state)
        .filter((g) => g.goal.status !== 'archived')
        .slice(0, 3)
        .map((g) => (
          <p key={g.goal.id}>
            {g.goal.name}: {money(g.progress)} / {money(g.goal.targetCents)}{' '}
            {g.shortfall > 0 ? '· Asignación sin respaldo suficiente' : ''}
          </p>
        ))}
      <PlanningLinks />
    </section>
  );
}
