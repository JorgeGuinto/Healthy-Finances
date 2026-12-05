import { useState, type ReactNode } from 'react';
import type { State, Budget, ExpectedIncome, SavingsGoal } from '../../domain/models';
import type { FinanceService } from '../../application/services';
import { money } from '../../domain/money';
import { today } from '../../domain/dates';
import {
  budgetResult,
  monthlyPlan,
  savingsProgress,
  goalResults,
  position,
  expectedInMonth,
} from '../../domain/planning';
import { monthDate } from '../../domain/cards';
import { ActionForm, Modal, Notice, Field, Empty } from '../../shared/ui';
import { BudgetForm, IncomeForm, TargetForm, GoalForm, SavingsForm } from './PlanningForms';
import { PlanningLinks, ratioLabel } from './PlanningSummary';
import { MovementRows } from '../transactions/Movements';
const statuses = {
  normal: 'Normal · menos de 80%',
  warning: 'Advertencia · 80% o más',
  full: 'Consumido · 100%',
  overspent: 'Excedido · más de 100%',
};
type Dialog =
  | { type: 'budget'; item?: Budget }
  | { type: 'income'; item?: ExpectedIncome }
  | { type: 'target' }
  | { type: 'goal'; item?: SavingsGoal }
  | { type: 'savings' };
export function Planning({
  state,
  service,
  refresh,
  route,
  month,
}: {
  state: State;
  service: FinanceService;
  refresh: () => Promise<void>;
  route: string;
  month: string;
}) {
  const [dialog, setDialog] = useState<Dialog>(),
    [message, setMessage] = useState(''),
    [includeArchived, setIncludeArchived] = useState(false),
    [copyFrom, setCopyFrom] = useState(monthDate(`${month}-01`, -1).slice(0, 7)),
    [templateName, setTemplateName] = useState(''),
    [template, setTemplate] = useState(''),
    [asOf, setAsOf] = useState(today());
  const done = async () => {
    await refresh();
    setDialog(undefined);
    setMessage('Guardado correctamente.');
  };
  const props = { state, service, done, month };
  let form: ReactNode;
  if (dialog?.type === 'budget') form = <BudgetForm {...props} existing={dialog.item} />;
  if (dialog?.type === 'income') form = <IncomeForm {...props} existing={dialog.item} />;
  if (dialog?.type === 'target') form = <TargetForm {...props} />;
  if (dialog?.type === 'goal') form = <GoalForm {...props} existing={dialog.item} />;
  if (dialog?.type === 'savings') form = <SavingsForm {...props} />;
  const budgets = state.budgets.filter(
      (b) => b.month === month && (includeArchived || (!b.archived && !b.deleted)),
    ),
    plan = monthlyPlan(state, month),
    saving = savingsProgress(state, month),
    wealth = position(state, asOf);
  return (
    <>
      <PlanningLinks />
      {message && <p role="status">{message}</p>}
      {route === 'presupuestos' && (
        <>
          <section className="panel">
            <h2>Presupuestos de {month}</h2>
            <Notice>
              Consumo real asignado: MSI por cuota, gasto compartido solo parte personal. Pagos de
              tarjeta, transferencias, préstamos, apertura y conciliación no consumen presupuesto.
              Los globales y grupos se evalúan por separado; nunca sumes sus consumos.
            </Notice>
            <button className="button primary" onClick={() => setDialog({ type: 'budget' })}>
              Crear presupuesto
            </button>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => setIncludeArchived(e.target.checked)}
              />
              Mostrar archivados y eliminados recuperables
            </label>
            {budgets.length ? (
              budgets.map((b) => {
                const r = budgetResult(state, b);
                return (
                  <article className="obligation-detail" key={b.id}>
                    <h3>
                      {b.name} {b.deleted ? '· Eliminado' : b.archived ? '· Archivado' : ''}
                    </h3>
                    <p>
                      {b.overall
                        ? 'Global independiente'
                        : b.classification === 'recurring'
                          ? 'Recurrente'
                          : b.classification === 'discretionary'
                            ? 'Discrecional'
                            : 'Todo el gasto del grupo'}
                    </p>
                    <div className="card-metrics">
                      <div>
                        <span>Límite</span>
                        <strong>{money(b.limitCents)}</strong>
                      </div>
                      <div>
                        <span>Consumido</span>
                        <strong>{money(r.spent)}</strong>
                      </div>
                      <div>
                        <span>Restante (negativo = exceso)</span>
                        <strong>{money(r.remaining)}</strong>
                      </div>
                      <div>
                        <span>{statuses[r.status]}</span>
                        <strong>{ratioLabel(r.ratio)}</strong>
                      </div>
                    </div>
                    <progress
                      aria-label={`Consumo de ${b.name}`}
                      value={Math.max(0, Math.min(10000, r.ratio ?? 0))}
                      max={10000}
                    />
                    <p className="muted">
                      Referencia informativa por mitad de mes:{' '}
                      {money(Number(BigInt(b.limitCents) / 2n))}. Sin rollover.
                    </p>
                    <button
                      className="button secondary"
                      disabled={b.deleted}
                      onClick={() => setDialog({ type: 'budget', item: b })}
                    >
                      Editar este mes
                    </button>
                    <ActionForm
                      label={b.archived ? 'Restaurar definición' : 'Archivar definición'}
                      onSubmit={async () => {
                        await service.planning.budgetStatus(
                          b.id,
                          b.archived ? 'restore' : 'archive',
                        );
                        await done();
                      }}
                    >
                      <p>Se conserva el historial y no cambia otros meses.</p>
                    </ActionForm>
                    {!b.deleted && (
                      <ActionForm
                        label="Eliminar definición"
                        onSubmit={async () => {
                          await service.planning.budgetStatus(b.id, 'delete');
                          await done();
                        }}
                      >
                        <p>Se retira del plan; puedes recuperarla desde este filtro.</p>
                      </ActionForm>
                    )}
                  </article>
                );
              })
            ) : (
              <Empty title="Sin presupuestos para este mes">
                Crea un global, un grupo o aplica una plantilla.
              </Empty>
            )}
          </section>
          <section className="panel">
            <h2>Reutilizar presupuestos</h2>
            <ActionForm
              label="Copiar al mes seleccionado"
              onSubmit={async () => {
                await service.planning.copyBudgets(copyFrom, month);
                await done();
              }}
            >
              <Field label="Mes de origen">
                <input
                  type="month"
                  required
                  value={copyFrom}
                  onChange={(e) => setCopyFrom(e.target.value)}
                />
              </Field>
              <p>Destino: {month}. No reemplaza históricos; rechaza superposiciones.</p>
            </ActionForm>
            <ActionForm
              label="Guardar mes como plantilla"
              onSubmit={async () => {
                await service.planning.saveTemplate(templateName, month, crypto.randomUUID());
                await done();
              }}
            >
              <Field label="Nombre de plantilla">
                <input
                  required
                  maxLength={100}
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                />
              </Field>
            </ActionForm>
            <ActionForm
              label="Aplicar plantilla a este mes"
              onSubmit={async () => {
                await service.planning.applyTemplate(template, month);
                await done();
              }}
            >
              <Field label="Plantilla">
                <select required value={template} onChange={(e) => setTemplate(e.target.value)}>
                  <option value="">Seleccionar</option>
                  {state.budgetTemplates
                    .filter((t) => !t.archived)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
              </Field>
            </ActionForm>
          </section>
        </>
      )}
      {route === 'plan' && (
        <>
          <section className="panel">
            <h2>Plan mensual · {month}</h2>
            {plan.unknownStatements && (
              <Notice warning>
                Hay estados de tarjeta con pago pendiente sin verificar. El total de pagos es
                parcial, no cero confirmado.
              </Notice>
            )}
            <Notice>
              Esperado, comprometido y real son conceptos separados. El margen no es dinero
              disponible. Un global limita el gasto total previsto; sin global se usan grupos
              disjuntos. A cada grupo se le restan los compromisos ya incluidos antes de sumar
              margen discrecional.
            </Notice>
            <dl className="flow-totals">
              {[
                ['Ingreso esperado', plan.expected],
                ['Ingreso real ordinario', plan.income],
                ['Compromisos recurrentes generados', plan.commitments],
                ['Capacidad presupuestada adicional', plan.discretionary],
                ['Meta mensual de ahorro prevista', plan.savingsTarget],
                ['Margen previsto sin asignar', plan.margin],
                ['Gasto personal asignado real', plan.actual],
                ['Pagos restantes de tarjetas · flujo, no gasto', plan.statements],
                ['Deudas personales por pagar este mes · flujo', plan.personalDue],
              ].map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{money(value as number)}</dd>
                </div>
              ))}
            </dl>
            <p className="muted">
              Incluye solo ocurrencias generadas. Genera próximas fechas en Gastos recurrentes para
              ampliar cobertura. Las cuotas MSI futuras conocidas consumen el presupuesto del mes
              programado; no son una nueva deuda.
            </p>
            <button className="button secondary" onClick={() => setDialog({ type: 'target' })}>
              Configurar meta mensual
            </button>
          </section>
          <section className="panel">
            <h2>Fuentes de ingreso esperado</h2>
            <button className="button primary" onClick={() => setDialog({ type: 'income' })}>
              Agregar ingreso esperado
            </button>
            {state.expectedIncome.length ? (
              state.expectedIncome.map((i) => (
                <article className="obligation-detail" key={i.id}>
                  <h3>
                    {i.name} · {i.active ? 'Activa' : 'Inactiva'}
                  </h3>
                  <p>
                    {money(i.amountCents)} por pago · {money(expectedInMonth(i, month))} previsto en{' '}
                    {month}
                  </p>
                  <p>{i.description}</p>
                  <button
                    className="button secondary"
                    onClick={() => setDialog({ type: 'income', item: i })}
                  >
                    Editar / activar / desactivar
                  </button>
                </article>
              ))
            ) : (
              <Empty title="Sin fuentes previstas">
                Los ingresos reales se registran en Movimientos, de manera independiente.
              </Empty>
            )}
          </section>
        </>
      )}
      {route === 'objetivos' && (
        <>
          <section className="panel">
            <h2>Meta periódica de {month}</h2>
            <div className="card-metrics">
              <div>
                <span>Objetivo sobre ingreso real</span>
                <strong>{money(saving.targetCents)}</strong>
              </div>
              <div>
                <span>Ahorro designado neto</span>
                <strong>{money(saving.actual)}</strong>
              </div>
              <div>
                <span>Restante</span>
                <strong>{money(saving.remaining)}</strong>
              </div>
              <div>
                <span>Avance</span>
                <strong>{ratioLabel(saving.ratio)}</strong>
              </div>
            </div>
            <p>Referencia de mitad de mes: {money(Number(BigInt(saving.targetCents) / 2n))}.</p>
            <div className="card-page-links">
              <button className="button primary" onClick={() => setDialog({ type: 'target' })}>
                Configurar meta mensual
              </button>
              <button className="button secondary" onClick={() => setDialog({ type: 'savings' })}>
                Designar aporte / retiro
              </button>
            </div>
            <h3>Historial mensual</h3>
            <table>
              <thead>
                <tr>
                  <th>Mes</th>
                  <th>Meta</th>
                  <th>Ahorro neto</th>
                  <th>Avance</th>
                </tr>
              </thead>
              <tbody>
                {state.savingsTargets
                  .slice()
                  .sort((a, b) => b.month.localeCompare(a.month))
                  .map((t) => {
                    const p = savingsProgress(state, t.month);
                    return (
                      <tr key={t.id}>
                        <td>{t.month}</td>
                        <td>{money(p.targetCents)}</td>
                        <td>{money(p.actual)}</td>
                        <td>{ratioLabel(p.ratio)}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </section>
          <section className="panel">
            <h2>Objetivos por saldo</h2>
            <button className="button primary" onClick={() => setDialog({ type: 'goal' })}>
              Crear objetivo de ahorro
            </button>
            <Notice>
              Los objetivos no se suman al patrimonio. Si un retiro deja insuficientes fondos, la
              reserva respaldada se limita al saldo por prioridad y muestra advertencia; el importe
              solicitado se conserva.
            </Notice>
            {state.goals.length ? (
              goalResults(state).map((r) => (
                <details className="obligation-detail" key={r.goal.id}>
                  <summary>
                    {r.goal.name} · {money(r.progress)} / {money(r.goal.targetCents)} ·{' '}
                    {ratioLabel(r.ratio)}
                  </summary>
                  <p>
                    Estado:{' '}
                    {
                      {
                        active: 'Activo',
                        paused: 'Pausado',
                        completed: 'Completado',
                        archived: 'Archivado',
                      }[r.goal.status]
                    }{' '}
                    · prioridad {r.goal.priority} · fecha {r.goal.targetDate || 'Sin fecha'} ·{' '}
                    {state.accounts.find((a) => a.id === r.goal.accountId)?.name ||
                      'Sin cuenta vinculada'}
                  </p>
                  <p>{r.goal.description}</p>
                  <p>
                    Restante: {money(r.remaining)}.{' '}
                    {r.shortfall > 0
                      ? `Advertencia: ${money(r.shortfall)} de la asignación solicitada no tiene respaldo.`
                      : ''}
                  </p>
                  <button
                    className="button secondary"
                    onClick={() => setDialog({ type: 'goal', item: r.goal })}
                  >
                    Editar / pausar / completar / archivar
                  </button>
                  <h3>Aportaciones y retiros designados</h3>
                  <MovementRows
                    state={state}
                    journals={state.journals.filter((j) =>
                      state.savingsEvents.some(
                        (e) =>
                          (e.goalId === r.goal.id ||
                            (r.goal.mode === 'whole' && e.savingsAccountId === r.goal.accountId)) &&
                          (e.journalId === j.id || e.journalId === j.reversalOf),
                      ),
                    )}
                  />
                  <h3>Historial de cambios de reserva</h3>
                  {state.audit
                    .filter((a) => a.entityId === r.goal.id)
                    .map((a) => (
                      <p key={a.id}>
                        {a.createdAt.slice(0, 10)} ·{' '}
                        {a.action === 'create' ? 'Creación' : 'Actualización auditada'}
                      </p>
                    ))}
                </details>
              ))
            ) : (
              <Empty title="Tus objetivos empiezan aquí">
                Vincula una cuenta completa o reserva una parte de su saldo.
              </Empty>
            )}
          </section>
        </>
      )}
      {route === 'patrimonio' && (
        <section className="panel">
          <h2>Posición financiera por fecha</h2>
          <p>
            Devoluciones potenciales pendientes hoy: {money(wealth.potentialRefunds)} · excluidas de
            los saldos y del patrimonio histórico.
          </p>
          <Field label="Fecha de patrimonio">
            <input
              type="date"
              value={asOf}
              max={today()}
              required
              onChange={(e) => {
                if (e.target.value) setAsOf(e.target.value);
              }}
            />
          </Field>
          <Notice warning={wealth.partial}>
            Cobertura desde {wealth.coverageStart ?? 'sin registros'}; última fecha inicial de
            cuentas: {wealth.commonBaseline ?? 'sin registros'}.{' '}
            {wealth.partial
              ? 'Cobertura parcial: hay cuentas sin saldo o iniciadas después de la fecha elegida.'
              : 'Todas las cuentas configuradas tienen cobertura para esta fecha.'}
          </Notice>
          {wealth.available && !wealth.future ? (
            <dl className="flow-totals">
              {[
                ['Activos líquidos', wealth.liquid],
                ['Saldo a favor en tarjetas', wealth.credit],
                ['Cuentas por cobrar confirmadas', wealth.receivables],
                ['Pasivos personales', wealth.payables],
                ['Deuda de tarjetas', wealth.debt],
                ['Patrimonio neto', wealth.netWorth],
                ['Líquido menos pasivos pendientes', wealth.liquidLessLiabilities],
              ].map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{money(value as number)}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <Empty title="Sin cobertura confirmada">
              No se fabrican saldos anteriores al primer registro ni posteriores a hoy.
            </Empty>
          )}
          <p className="muted">
            Reconstrucción por fechas efectivas del ledger, incluidos saldos iniciales y ajustes. No
            incluye límites de crédito, ingreso esperado, devoluciones potenciales ni objetivos como
            activos nuevos. Revisa devoluciones potenciales por separado en{' '}
            <a href="#/devoluciones">Devoluciones pendientes</a>.
          </p>
          <h3>Conciliaciones hasta esta fecha</h3>
          {wealth.reconciled.length ? (
            wealth.reconciled.map((r) => (
              <p key={r.id}>
                {r.asOfDate} · {state.accounts.find((a) => a.id === r.accountId)?.name} · observado{' '}
                {money(r.observedCents)}
              </p>
            ))
          ) : (
            <p>Sin conciliaciones registradas para esta fecha.</p>
          )}
        </section>
      )}
      {dialog && (
        <Modal
          title={
            {
              budget: 'Presupuesto mensual',
              income: 'Ingreso esperado',
              target: 'Meta periódica de ahorro',
              goal: 'Objetivo por saldo',
              savings: 'Aporte o retiro de ahorro',
            }[dialog.type]
          }
          onClose={() => setDialog(undefined)}
        >
          {form}
        </Modal>
      )}
    </>
  );
}
