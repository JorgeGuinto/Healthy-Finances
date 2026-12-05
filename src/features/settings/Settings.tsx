import { ObligationLinks } from '../obligations/ObligationSummary';
import { PlanningLinks } from '../planning/PlanningSummary';
import { FinancialImport } from './FinancialImport';
import { useState } from 'react';
import { Download, Upload, ShieldCheck, FlaskConical, HardDrive } from 'lucide-react';
import type { FinanceService } from '../../application/services';
import type { Backup, State } from '../../domain/models';
import { ActionForm, Field, Modal, Notice } from '../../shared/ui';

export function Settings({
  service,
  state,
  refresh,
  switchMode,
}: {
  service: FinanceService;
  state: State;
  refresh: () => Promise<void>;
  switchMode: () => void;
}) {
  const [backup, setBackup] = useState<Backup>();
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [confirmation, setConfirmation] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [name, setName] = useState('');
  const [direction, setDirection] = useState<'expense' | 'income'>('expense');
  const [parentId, setParentId] = useState('');
  async function exportFile() {
    try {
      const data = await service.exportBackup();
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = `finanzas-${state.profile.mode}-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus('Respaldo generado. Guarda el archivo en un lugar seguro.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo exportar.');
    }
  }
  return (
    <div className="settings-grid">
      <ObligationLinks />
      <PlanningLinks />
      <FinancialImport service={service} state={state} refresh={refresh} />
      <nav className="panel card-page-links" aria-label="Cuentas y tarjetas">
        <a href="#/cuentas" className="button secondary">
          Cuentas
        </a>
        <a href="#/tarjetas" className="button primary">
          Tarjetas de crédito
        </a>
      </nav>
      <section className="panel">
        <div className="section-title">
          <div className="tile">
            <ShieldCheck />
          </div>
          <div>
            <h2>Tus datos, en tu dispositivo</h2>
            <p>Sin cuentas en la nube ni conexiones bancarias.</p>
          </div>
        </div>
        <Notice warning>
          El navegador puede borrar los datos locales. Exporta respaldos con frecuencia. Los datos y
          los archivos de respaldo no están cifrados por esta aplicación.
        </Notice>
        <div className="settings-actions">
          <button className="button primary" onClick={() => void exportFile()}>
            <Download size={18} />
            Exportar respaldo
          </button>
          <label className="button secondary file-button">
            <Upload size={18} />
            Importar respaldo
            <input
              type="file"
              accept=".json,application/json"
              aria-label="Seleccionar respaldo JSON"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                setError('');
                try {
                  if (file.size > 20 * 1024 * 1024)
                    throw new Error('El respaldo supera el límite de 20 MB del prototipo.');
                  setBackup(await service.previewBackup(await file.text()));
                  setConfirmation(false);
                } catch (error) {
                  setError(
                    error instanceof Error ? error.message : 'No se pudo abrir el respaldo.',
                  );
                }
              }}
            />
          </label>
        </div>
        <button
          className="text-button"
          onClick={async () => {
            try {
              setStatus(
                (await navigator.storage?.persist?.())
                  ? 'El navegador concedió almacenamiento persistente.'
                  : 'El navegador no concedió almacenamiento persistente. Conserva tus respaldos.',
              );
            } catch {
              setStatus('No se pudo solicitar almacenamiento persistente.');
            }
          }}
        >
          <HardDrive size={17} />
          Solicitar almacenamiento persistente
        </button>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {status && <p role="status">{status}</p>}
        <div className="settings-divider">
          <FlaskConical />
          <div>
            <h3>
              {state.profile.mode === 'demo'
                ? 'Estás en modo demostración'
                : 'Explora con datos de ejemplo'}
            </h3>
            <p>
              Un espacio separado con movimientos sintéticos. Tus datos reales permanecen intactos.
            </p>
            <button className="button secondary" onClick={switchMode}>
              {state.profile.mode === 'demo' ? 'Volver a mis datos' : 'Abrir demostración'}
            </button>
          </div>
        </div>
      </section>
      <section className="panel">
        <h2>Categorías</h2>
        <p className="muted">
          Personaliza los nombres o agrega categorías y subcategorías. El historial conserva sus
          vínculos.
        </p>
        <ActionForm
          label={categoryId ? 'Guardar nombre' : 'Agregar categoría'}
          onSubmit={async () => {
            await service.saveCategory(
              name,
              direction,
              categoryId || undefined,
              parentId || undefined,
            );
            setName('');
            setCategoryId('');
            setParentId('');
            await refresh();
            setStatus('Categoría guardada.');
          }}
        >
          <Field label="Editar o crear">
            <select
              value={categoryId}
              onChange={(e) => {
                const c = state.categories.find((c) => c.id === e.target.value);
                setCategoryId(e.target.value);
                setName(c?.name ?? '');
                setDirection(c?.direction ?? 'expense');
                setParentId('');
              }}
            >
              <option value="">Nueva categoría</option>
              {state.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.direction === 'income' ? 'Ingreso' : 'Gasto'} ·{' '}
                  {state.categories.find((p) => p.id === c.parentId)?.name
                    ? `${state.categories.find((p) => p.id === c.parentId)!.name} / `
                    : ''}
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Nombre">
            <input
              value={name}
              required
              maxLength={100}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          {!categoryId && (
            <>
              <Field label="Dirección">
                <select
                  value={direction}
                  onChange={(e) => {
                    setDirection(e.target.value as 'expense' | 'income');
                    setParentId('');
                  }}
                >
                  <option value="expense">Gasto</option>
                  <option value="income">Ingreso</option>
                </select>
              </Field>
              <Field label="Categoría principal (opcional)">
                <select value={parentId} onChange={(e) => setParentId(e.target.value)}>
                  <option value="">Sin categoría principal</option>
                  {state.categories
                    .filter((c) => c.direction === direction && !c.parentId)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </Field>
            </>
          )}
        </ActionForm>
      </section>
      {backup && (
        <Modal title="Revisar respaldo" onClose={() => setBackup(undefined)}>
          <ActionForm
            label="Reemplazar mis datos locales"
            onSubmit={async () => {
              if (!confirmation) throw new Error('Confirma el reemplazo para continuar.');
              await service.restore(backup);
              await refresh();
              setBackup(undefined);
              setStatus('Respaldo restaurado correctamente.');
            }}
          >
            <Notice warning>
              Se reemplazarán todos los datos de este espacio. Exporta primero un respaldo de tus
              datos actuales.
            </Notice>
            <dl className="backup-counts">
              <dt>Cuentas de usuario</dt>
              <dd>
                {
                  backup.state.accounts.filter((a) => ['asset', 'liability'].includes(a.type))
                    .length
                }
              </dd>
              <dt>Asientos</dt>
              <dd>{backup.state.journals.length}</dd>
              <dt>Tarjetas</dt>
              <dd>{backup.state.cards.length}</dd>
              <dt>Obligaciones / ocurrencias</dt>
              <dd>
                {backup.state.recurring.length} / {backup.state.occurrences.length}
              </dd>
              <dt>Deudas / abonos personales</dt>
              <dd>
                {backup.state.debts.length} / {backup.state.settlements.length}
              </dd>
              <dt>Compras compartidas</dt>
              <dd>{backup.state.sharedPurchases.length}</dd>
              <dt>Solicitudes / recepciones de devolución</dt>
              <dd>
                {backup.state.refundRequests.length} / {backup.state.refundReceipts.length}
              </dd>
              <dt>Versiones de estados</dt>
              <dd>{backup.state.statements.length}</dd>
              <dt>Presupuestos / plantillas</dt>
              <dd>
                {backup.state.budgets.length} / {backup.state.budgetTemplates.length}
              </dd>
              <dt>Fuentes de ingreso esperado</dt>
              <dd>{backup.state.expectedIncome.length}</dd>
              <dt>Metas mensuales / objetivos / aportes</dt>
              <dd>
                {backup.state.savingsTargets.length} / {backup.state.goals.length} /{' '}
                {backup.state.savingsEvents.length}
              </dd>
              <dt>Historia informativa</dt>
              <dd>{backup.state.historicalInfo.length}</dd>
              <dt>Planes MSI / cuotas</dt>
              <dd>
                {backup.state.plans.length} / {backup.state.installments.length}
              </dd>
              <dt>Pagos de tarjeta</dt>
              <dd>{backup.state.cardPayments.length}</dd>
              <dt>Partidas</dt>
              <dd>{backup.state.postings.length}</dd>
              <dt>Conciliaciones</dt>
              <dd>{backup.state.reconciliations.length}</dd>
              <dt>Categorías</dt>
              <dd>{backup.state.categories.length}</dd>
            </dl>
            <label className="checkbox">
              <input
                required
                type="checkbox"
                checked={confirmation}
                onChange={(e) => setConfirmation(e.target.checked)}
              />
              Entiendo que este respaldo reemplazará los datos actuales.
            </label>
          </ActionForm>
        </Modal>
      )}
    </div>
  );
}
