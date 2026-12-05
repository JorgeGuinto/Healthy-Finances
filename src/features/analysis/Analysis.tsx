import { useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import type { State } from '../../domain/models';
import { dashboard } from '../../domain/ledger';
import { money, sum } from '../../domain/money';
import { monthDate } from '../../domain/cards';
import { analytics, monthRange, percent, type ReportFilter } from '../../domain/reporting';
import { budgetResult, savingsAmount } from '../../domain/planning';
import { Empty, Notice, Field } from '../../shared/ui';
import { categoryName } from '../transactions/MovementForm';
import { PlanningLinks, ratioLabel } from '../planning/PlanningSummary';
function Breakdown({ title, rows }: { title: string; rows: { name: string; cents: number }[] }) {
  return (
    <section className="panel">
      <h2>{title}</h2>
      {rows.length ? (
        <table>
          <thead>
            <tr>
              <th>Grupo</th>
              <th>Gasto neto</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <td>{r.name}</td>
                <td>{money(r.cents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <Empty title="Sin movimientos">Prueba otro período o filtro.</Empty>
      )}
    </section>
  );
}
export function Analysis({ state, month }: { state: State; month: string }) {
  const [filter, setFilter] = useState<ReportFilter>({
      ...monthRange(month),
      classification: 'all',
    }),
    [showInfo, setShowInfo] = useState(true);
  const set = (key: keyof ReportFilter, value: string) =>
    setFilter((old) => ({ ...old, [key]: value }));
  const valid = !!filter.start && !!filter.end && filter.start <= filter.end;
  const report = analytics(state, valid ? filter : monthRange(month));
  const previousMonth = monthDate(`${month}-01`, -1).slice(0, 7),
    current = analytics(state, { ...filter, ...monthRange(month) }),
    previous = analytics(state, { ...filter, ...monthRange(previousMonth) });
  const savings = valid ? savingsAmount(state, filter.start, filter.end, filter.accountId) : 0;
  const totals = dashboard(state, month);
  const select = (
    key: keyof ReportFilter,
    label: string,
    options: { id: string; name: string }[],
  ) => (
    <Field label={label}>
      <select value={filter[key] ?? ''} onChange={(e) => set(key, e.target.value)}>
        <option value="">Todos</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </Field>
  );
  return (
    <>
      <PlanningLinks />
      <Notice>
        Meses de calendario, no períodos de estado de tarjeta. MSI por fecha de cuota; la deuda
        completa permanece en Patrimonio. Los reembolsos de personas liquidan cuentas por cobrar y
        no son ingreso. Devoluciones ordinarias ajustan el mes de confirmación; correcciones MSI
        actualizan el calendario auditado.
      </Notice>
      <section className="panel">
        <h2>Filtrar análisis</h2>
        <div className="report-filters">
          <Field label="Desde">
            <input
              type="date"
              required
              value={filter.start}
              onChange={(e) => set('start', e.target.value)}
            />
          </Field>
          <Field label="Hasta">
            <input
              type="date"
              required
              value={filter.end}
              onChange={(e) => set('end', e.target.value)}
            />
          </Field>
          {select(
            'accountId',
            'Cuenta / medio de pago',
            state.accounts.filter((a) => ['asset', 'liability'].includes(a.type)),
          )}
          {select(
            'categoryId',
            'Categoría y descendientes',
            state.categories
              .filter((c) => c.direction === 'expense')
              .map((c) => ({ id: c.id, name: categoryName(state, c.id) })),
          )}
          <Field label="Comercio contiene">
            <input
              value={filter.merchant ?? ''}
              onChange={(e) => set('merchant', e.target.value)}
            />
          </Field>
          {select('nature', 'Naturaleza', [
            ...[
              'necesidad',
              'compromiso',
              'deseo',
              'desarrollo personal',
              'generación de ingresos',
            ].map((name) => ({ id: name, name })),
            { id: 'none', name: 'Sin clasificar' },
          ])}
          {select('classification', 'Clasificación', [
            { id: 'recurring', name: 'Recurrente confirmado' },
            { id: 'discretionary', name: 'Discrecional / no recurrente' },
          ])}
        </div>
        <p className="muted">
          Ingreso y ahorro se filtran por fecha y cuenta; categoría, comercio, naturaleza y
          recurrencia filtran gastos. Historia informativa no mueve saldos. Solo sus cuotas MSI
          explícitas se incluyen en gasto asignado y presupuesto, una vez.
        </p>
      </section>
      {!valid ? (
        <Notice warning>Selecciona un rango válido: el inicio debe preceder al final.</Notice>
      ) : (
        <>
          <section className="panel">
            <h2>Totales del rango</h2>
            <dl className="flow-totals">
              {[
                ['Ingreso real', report.income],
                ['Gasto personal neto asignado', report.spending],
                ['Ingreso menos gasto', report.net],
                ['Ahorro designado neto', savings],
                ['Gasto recurrente', report.recurring],
                ['Gasto discrecional / no recurrente', report.discretionary],
                ['Parte recuperable originada · no gasto personal', report.recoverable],
                ['Cuotas MSI incluidas en gasto', report.installments],
                ['Devoluciones solicitadas pendientes · potencial', report.pendingRefunds],
                ['Devoluciones confirmadas · incluye MSI', report.confirmedRefunds],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{money(value as number)}</dd>
                </div>
              ))}
              <dt>Tasa de ahorro sobre ingreso real</dt>
              <dd>{ratioLabel(percent(savings, report.income))}</dd>
            </dl>
            <p>
              Las devoluciones MSI ya están reflejadas en las cuotas ajustadas; no se restan otra
              vez.
            </p>
          </section>
          <section className="panel">
            <h2>Gasto por categoría y subcategoría</h2>
            {report.byCategory.length ? (
              <div
                className="chart"
                role="img"
                aria-label="Gasto neto por categoría: primeras seis. Todos los importes están en la tabla siguiente."
              >
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart
                    data={report.byCategory.slice(0, 6)}
                    layout="vertical"
                    margin={{ right: 16 }}
                  >
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 12 }} />
                    <Tooltip formatter={(v) => money(Number(v))} />
                    <Bar dataKey="cents" name="Gasto personal neto · MXN" fill="#16735a" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <Empty title="Sin gasto en este rango">
                Los movimientos aparecerán al registrarlos.
              </Empty>
            )}
            <p className="muted">
              Verde: gasto neto. Valores negativos: devoluciones o reversiones superiores a compras
              del período.
            </p>
          </section>
          <div className="analysis-grid">
            <Breakdown title="Importes por categoría" rows={report.byCategory} />
            <Breakdown title="Por comercio" rows={report.byMerchant} />
            <Breakdown title="Por cuenta / medio" rows={report.byAccount} />
            <section className="panel">
              <h2>Cuotas MSI del rango</h2>
              {report.facts
                .filter((f) => f.installment)
                .map((f) => (
                  <p key={f.id}>
                    {f.date} · {categoryName(state, f.categoryId ?? '')} · {money(f.amountCents)}
                  </p>
                ))}
            </section>
          </div>
          <section className="panel">
            <h2>Comparación de meses completos</h2>
            <p>
              Se conservan filtros de gasto; el rango personalizado no modifica esta comparación.
            </p>
            <table>
              <thead>
                <tr>
                  <th>Concepto</th>
                  <th>{previousMonth}</th>
                  <th>{month}</th>
                  <th>Cambio</th>
                </tr>
              </thead>
              <tbody>
                {(['income', 'spending', 'net'] as const).map((key, i) => (
                  <tr key={key}>
                    <td>{['Ingreso real', 'Gasto personal', 'Ingreso menos gasto'][i]}</td>
                    <td>{money(previous[key])}</td>
                    <td>{money(current[key])}</td>
                    <td>{money(sum([current[key], -previous[key]]))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="panel">
            <h2>Presupuesto contra real · {month}</h2>
            <p>
              Mes completo y ámbito propio de cada presupuesto; independiente de los filtros
              anteriores. Global y grupos no se suman.
            </p>
            <table>
              <thead>
                <tr>
                  <th>Presupuesto</th>
                  <th>Límite</th>
                  <th>Real asignado</th>
                  <th>Restante</th>
                </tr>
              </thead>
              <tbody>
                {state.budgets
                  .filter((b) => b.month === month && !b.archived && !b.deleted)
                  .map((b) => {
                    const r = budgetResult(state, b);
                    return (
                      <tr key={b.id}>
                        <td>{b.name}</td>
                        <td>{money(b.limitCents)}</td>
                        <td>{money(r.spent)}</td>
                        <td>{money(r.remaining)}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </section>
          <section className="panel">
            <h2>Flujo efectivo de {month}</h2>
            <p>
              Mes completo, sin filtros de gasto. Transferencias internas, apertura y conciliación
              no son flujo externo ordinario.
            </p>
            <dl className="flow-totals">
              <dt>Ingresos y compras · incluye porciones recuperables</dt>
              <dd>{money(totals.directCashFlow)}</dd>
              <dt>Principal de préstamos y abonos</dt>
              <dd>{money(totals.principalFlow)}</dd>
              <dt>Pagos de tarjetas · no gasto nuevo</dt>
              <dd>{money(totals.cardPaymentFlow)}</dd>
              <dt>Flujo neto externo</dt>
              <dd>{money(totals.cashFlow)}</dd>
            </dl>
          </section>
          <section className="panel">
            <h2>Historia informativa · sin efecto contable</h2>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={showInfo}
                onChange={(e) => setShowInfo(e.target.checked)}
              />
              Mostrar registros informativos
            </label>
            {showInfo &&
              (report.information.length ? (
                <table>
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Tipo / categoría</th>
                      <th>Comercio</th>
                      <th>Importe informativo</th>
                      <th>Personal / recuperable</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.information.map((h) => (
                      <tr key={h.id}>
                        <td>{h.date}</td>
                        <td>
                          {h.direction === 'expense' ? 'Gasto' : 'Ingreso'} ·{' '}
                          {h.categoryId ? categoryName(state, h.categoryId) : 'Sin categoría'}
                        </td>
                        <td>{h.merchant || 'Sin comercio'}</td>
                        <td>{money(h.amountCents)}</td>
                        <td>
                          {h.installmentPlanId
                            ? 'Cuota MSI incluida en asignación'
                            : h.personalCents === undefined
                              ? 'Sin división'
                              : `${money(h.personalCents)} / ${money(sum([h.amountCents, -h.personalCents]))}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p>No hay registros informativos. No se han importado datos personales.</p>
              ))}
          </section>
        </>
      )}
    </>
  );
}
