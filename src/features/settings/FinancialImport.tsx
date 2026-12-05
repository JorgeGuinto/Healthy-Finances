import { useState } from 'react';
import type { FinanceService } from '../../application/services';
import type { State } from '../../domain/models';
import type { InitializationInput } from '../../domain/initializationSchema';
import {
  assertEmptyFinancialData,
  initializationSummary,
  parseInitialization,
  type InitializationPreview,
} from '../../application/initialization';
import { money, parseMoney } from '../../domain/money';
import { decimal } from '../cards/fields';
import { ActionForm, Field, Notice } from '../../shared/ui';
export function FinancialImport({
  service,
  state,
  refresh,
}: {
  service: FinanceService;
  state: State;
  refresh: () => Promise<void>;
}) {
  const [invalidAmounts, setInvalidAmounts] = useState<string[]>([]);
  const [data, setData] = useState<InitializationInput>(),
    [preview, setPreview] = useState<InitializationPreview>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [confirmed, setConfirmed] = useState(false),
    [warningsConfirmed, setWarningsConfirmed] = useState(false),
    [success, setSuccess] = useState('');
  let blocked = '';
  try {
    assertEmptyFinancialData(state);
  } catch (e) {
    blocked = (e as Error).message;
  }
  const invalidate = (next: InitializationInput) => {
    setData(next);
    setPreview(undefined);
    setConfirmed(false);
    setWarningsConfirmed(false);
    setError('');
  };
  const validate = async (next: InitializationInput) => {
    setBusy(true);
    setError('');
    setPreview(undefined);
    setConfirmed(false);
    setWarningsConfirmed(false);
    try {
      setPreview(await service.previewInitialization(JSON.stringify(next)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const summary = preview ? initializationSummary(preview) : undefined;
  return (
    <section className="panel">
      <h2>Importar datos financieros</h2>
      <p>
        Utilidad avanzada de inicialización JSON · formato finanzas-initialization v1. Procesamiento
        local; no es restauración de respaldo ni integración bancaria.
      </p>
      {success && <p role="status">{success}</p>}
      {blocked ? (
        <Notice warning>{blocked}</Notice>
      ) : (
        <>
          <h3>1. Seleccionar y validar</h3>
          <Field label="Archivo JSON de inicialización">
            <input
              type="file"
              accept="application/json,.json"
              disabled={busy}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setData(undefined);
                setInvalidAmounts([]);
                setPreview(undefined);
                setError('');
                try {
                  if (file.size > 20 * 1024 * 1024) throw new Error('Máximo 20 MB.');
                  const next = parseInitialization(await file.text());
                  invalidate(next);
                  await validate(next);
                } catch (err) {
                  setError((err as Error).message);
                }
              }}
            />
          </Field>
          {busy && <p role="status">Validando localmente…</p>}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {data && (
            <>
              <h3>2. Revisar saldos y fecha inicial</h3>
              <Notice>
                Los saldos de apertura deben incluir la historia informativa y el principal de MSI.
                Las operaciones posteriores deben ser contables. Cambiar fecha o saldo requiere
                validar de nuevo; no cambia tu base.
              </Notice>
              <Field label="Fecha de inicialización">
                <input
                  type="date"
                  value={data.initializationDate}
                  disabled={busy}
                  onChange={(e) => invalidate({ ...data, initializationDate: e.target.value })}
                />
              </Field>
              {[
                ...data.accounts.map((a) => ({
                  id: a.id,
                  name: a.name,
                  value: a.openingCents,
                  kind: 'account',
                })),
                ...data.cards.map((a) => ({
                  id: a.id,
                  name: a.name,
                  value: a.openingDebtCents,
                  kind: 'card',
                })),
              ].map((a) => (
                <Field
                  key={`${a.id}-${a.value}`}
                  label={`${a.name} · ${a.kind === 'card' ? 'deuda' : 'saldo'} inicial MXN (vacío = desconocido)`}
                >
                  <input
                    defaultValue={a.value === null ? '' : decimal(a.value)}
                    inputMode="decimal"
                    disabled={busy}
                    onFocus={() => setPreview(undefined)}
                    onBlur={(e) => {
                      try {
                        const value = e.target.value.trim() ? parseMoney(e.target.value) : null;
                        setInvalidAmounts((old) => old.filter((id) => id !== a.id));
                        if (value === a.value) return;
                        invalidate(
                          a.kind === 'account'
                            ? {
                                ...data,
                                accounts: data.accounts.map((x) =>
                                  x.id === a.id ? { ...x, openingCents: value } : x,
                                ),
                              }
                            : {
                                ...data,
                                cards: data.cards.map((x) =>
                                  x.id === a.id ? { ...x, openingDebtCents: value } : x,
                                ),
                              },
                        );
                      } catch (err) {
                        setPreview(undefined);
                        setError((err as Error).message);
                        setInvalidAmounts((old) => [...old.filter((id) => id !== a.id), a.id]);
                      }
                    }}
                  />
                </Field>
              ))}
              <button
                className="button secondary"
                disabled={busy || invalidAmounts.length > 0}
                onClick={() => void validate(data)}
              >
                Validar y recalcular vista previa
              </button>
            </>
          )}
          {preview && summary && (
            <>
              <h3>Vista previa · sin cambios guardados</h3>
              <p>
                Fecha confirmada: {preview.input.initializationDate}. Importes siguientes en MXN.
              </p>
              <dl className="flow-totals">
                {Object.entries(preview.input)
                  .filter(([, v]) => Array.isArray(v))
                  .map(([name, rows]) => (
                    <div key={name}>
                      <dt>
                        {
                          (
                            {
                              institutions: 'Instituciones',
                              groups: 'Grupos sin saldo contable',
                              unresolved: 'Registros sin resolver',
                              categories: 'Categorías',
                              accounts: 'Cuentas',
                              cards: 'Tarjetas',
                              statements: 'Estados',
                              transactions: 'Transacciones',
                              installmentPlans: 'Planes MSI',
                              debts: 'Adeudos personales',
                              refunds: 'Devoluciones pendientes',
                              recurring: 'Recurrentes',
                              expectedIncome: 'Ingresos esperados',
                              budgets: 'Presupuestos',
                              savingsTargets: 'Metas mensuales',
                              goals: 'Objetivos',
                            } as Record<string, string>
                          )[name]
                        }
                      </dt>
                      <dd>{(rows as unknown[]).length}</dd>
                    </div>
                  ))}
              </dl>
              <table>
                <thead>
                  <tr>
                    <th>Cuenta / deuda</th>
                    <th>Saldo contable después de importar</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.accounts.map((a) => (
                    <tr key={a.id}>
                      <td>{a.name}</td>
                      <td>{a.cents === undefined ? 'Desconocido' : money(a.cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p>
                Pasivos se muestran negativos. Puede incluir movimientos posteriores al inicio;
                patrimonio siguiente corresponde a la fecha inicial.
              </p>
              <dl className="flow-totals">
                {[
                  ['Activos líquidos iniciales', summary.position.liquid],
                  ['Deuda de tarjetas inicial', summary.position.debt],
                  ['Por cobrar confirmado', summary.position.receivables],
                  ['Por pagar confirmado', summary.position.payables],
                  ['Patrimonio inicial confirmado', summary.position.netWorth],
                  ['Devoluciones potenciales · no efectivo', summary.position.potentialRefunds],
                  ['Ingreso esperado del mes', summary.plan.expected],
                  ['Ingreso real contable del mes', summary.plan.income],
                  ['Recurrentes · equivalente mensual previsto', summary.recurring],
                  ['Presupuestos de grupos · global no sumado', summary.budgets],
                  ['Meta mensual sobre ingreso real', summary.savings.targetCents],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{money(value as number)}</dd>
                  </div>
                ))}
              </dl>
              {summary.goals.map((g) => (
                <p key={g.goal.id}>
                  {g.goal.name}: reserva {money(g.progress)} / objetivo {money(g.goal.targetCents)}
                </p>
              ))}
              <h3>Advertencias y diferencias por resolver</h3>
              <ul>
                {preview.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
              <h3>3. Confirmar importación atómica</h3>
              <ActionForm
                label="Importar datos financieros confirmados"
                onSubmit={async () => {
                  if (!confirmed || !warningsConfirmed)
                    throw new Error('Confirma fecha, saldos y advertencias.');
                  await service.importInitialization(preview, true);
                  setData(undefined);
                  setPreview(undefined);
                  setSuccess(
                    'Inicialización completada. Todos los registros se guardaron juntos; los totales se recalcularon desde el ledger.',
                  );
                  await refresh();
                }}
              >
                <label className="checkbox">
                  <input
                    type="checkbox"
                    required
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  Confirmo la fecha inicial y los saldos revisados; estos datos no duplican la
                  historia incluida.
                </label>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    required
                    checked={warningsConfirmed}
                    onChange={(e) => setWarningsConfirmed(e.target.checked)}
                  />
                  He revisado las diferencias e importes desconocidos; entiendo que los totales
                  pueden ser parciales.
                </label>
              </ActionForm>
            </>
          )}
        </>
      )}
      {state.profile.initialization && (
        <details>
          <summary>Registro de inicialización y metadatos</summary>
          <p>
            Lote {state.profile.initialization.batchId} · fecha {state.profile.initialization.date}
          </p>
          {state.profile.initialization.warnings.map((w, i) => (
            <p key={i}>{w}</p>
          ))}
          {state.profile.initialization.accounts.map((a) => (
            <p key={a.accountId}>
              {state.accounts.find((x) => x.id === a.accountId)?.name}: propósito{' '}
              {a.purpose || 'sin especificar'} · tasa anual {a.annualRate ?? 'desconocida'} · solo
              metadatos
            </p>
          ))}
        </details>
      )}
    </section>
  );
}
