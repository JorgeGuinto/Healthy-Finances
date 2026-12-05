import { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Search,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import type { Journal, State } from '../../domain/models';
import type { FinanceService } from '../../application/services';
import { money } from '../../domain/money';
import { displayDate } from '../../domain/dates';
import { ActionForm, Empty, Field, Modal } from '../../shared/ui';
import { categoryName } from './MovementForm';
export const kindNames = {
  opening: 'Saldo inicial',
  expense: 'Gasto',
  income: 'Ingreso',
  interest: 'Interés recibido',
  transfer: 'Transferencia',
  reconciliation: 'Conciliación',
  reversal: 'Reversión',
  'card-payment': 'Pago de tarjeta',
  refund: 'Devolución',
  cashback: 'Recompensa',
  loan: 'Préstamo personal',
  settlement: 'Abono personal',
  reclassify: 'Parte recuperable',
  'debt-cancel': 'Cancelación de deuda',
};

export function MovementRows({
  state,
  journals,
  select,
}: {
  state: State;
  journals: Journal[];
  select?: (j: Journal) => void;
}) {
  return (
    <div className="movement-list">
      {journals.map((j) => {
        const amount =
          state.postings.find((p) => p.journalId === j.id && p.signedCents > 0)?.signedCents ?? 0;
        const assets = state.postings
          .filter((p) => p.journalId === j.id)
          .map((p) => state.accounts.find((a) => a.id === p.accountId))
          .filter((a) => a?.type === 'asset' || a?.type === 'liability');
        const reversed = state.journals.some((r) => r.reversalOf === j.id);
        const content = (
          <>
            <span
              className={`round-icon ${j.kind === 'expense' ? 'coral' : ['income', 'interest'].includes(j.kind) ? 'green' : 'neutral'}`}
            >
              {j.kind === 'expense' ? (
                <ArrowUpRight size={19} />
              ) : ['income', 'interest'].includes(j.kind) ? (
                <ArrowDownLeft size={19} />
              ) : (
                <ArrowLeftRight size={19} />
              )}
            </span>
            <span className="movement-label">
              <strong>
                {j.description ||
                  (j.categoryId
                    ? categoryName(state, j.categoryId).split(' / ').at(-1)
                    : kindNames[j.kind])}
              </strong>
              <small>
                {kindNames[j.kind]} · {assets.map((a) => a!.name).join(' / ')}
                {reversed ? ' · Revertido' : ''}
              </small>
            </span>
            <span className="movement-value">
              <strong className={['income', 'interest'].includes(j.kind) ? 'positive' : ''}>
                {j.kind === 'expense' ? '−' : ['income', 'interest'].includes(j.kind) ? '+' : ''}
                {money(amount)}
              </strong>
              <small>{displayDate(j.effectiveDate)}</small>
            </span>
          </>
        );
        return select ? (
          <button key={j.id} className="movement-row" onClick={() => select(j)}>
            {content}
          </button>
        ) : (
          <div key={j.id} className="movement-row">
            {content}
          </div>
        );
      })}
    </div>
  );
}
export function Movements({
  state,
  service,
  refresh,
}: {
  state: State;
  service: FinanceService;
  refresh: () => Promise<void>;
}) {
  const [month, setMonth] = useState('');
  const [query, setQuery] = useState('');
  const [accountId, setAccount] = useState('');
  const [categoryId, setCategory] = useState('');
  const [selected, setSelected] = useState<Journal>();
  const journals = state.journals
    .filter(
      (j) =>
        (!month || j.effectiveDate.startsWith(month)) &&
        (!accountId ||
          state.postings.some((p) => p.journalId === j.id && p.accountId === accountId)) &&
        (!categoryId ||
          j.categoryId === categoryId ||
          state.categories.find((c) => c.id === j.categoryId)?.parentId === categoryId) &&
        `${j.description ?? ''} ${kindNames[j.kind]} ${j.categoryId ? categoryName(state, j.categoryId) : ''}`
          .toLocaleLowerCase('es-MX')
          .includes(query.toLocaleLowerCase('es-MX')),
    )
    .sort(
      (a, b) =>
        b.effectiveDate.localeCompare(a.effectiveDate) || b.createdAt.localeCompare(a.createdAt),
    );
  return (
    <section className="panel">
      <div className="filters">
        <Field label="Buscar">
          <span className="search-input">
            <Search size={18} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Descripción o categoría"
            />
          </span>
        </Field>
        <Field label="Mes">
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        </Field>
        <Field label="Cuenta">
          <select value={accountId} onChange={(e) => setAccount(e.target.value)}>
            <option value="">Todas las cuentas</option>
            {state.accounts
              .filter((a) => ['asset', 'liability'].includes(a.type))
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Categoría">
          <select value={categoryId} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Todas las categorías</option>
            {state.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {categoryName(state, c.id)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="list-caption">
        <span>{journals.length} movimientos</span>
        <span>
          <SlidersHorizontal size={15} /> Solo registros confirmados
        </span>
      </div>
      {journals.length ? (
        <MovementRows state={state} journals={journals} select={setSelected} />
      ) : (
        <Empty title="No hay movimientos">
          Registra tu primer movimiento o ajusta los filtros.
        </Empty>
      )}
      {selected && (
        <Modal title={kindNames[selected.kind]} onClose={() => setSelected(undefined)}>
          <div className="journal-detail">
            <p>{selected.description || 'Sin descripción'}</p>
            <p className="muted">
              {displayDate(selected.effectiveDate)} · {selected.nature || 'Sin naturaleza asignada'}
            </p>
            {state.postings
              .filter((p) => p.journalId === selected.id)
              .map((p) => (
                <div key={p.id}>
                  <span>{state.accounts.find((a) => a.id === p.accountId)?.name}</span>
                  <strong>{money(p.signedCents)}</strong>
                </div>
              ))}
            <small>Partidas contables firmadas. La suma del asiento es cero.</small>
          </div>
          {['expense', 'income', 'transfer', 'interest'].includes(selected.kind) &&
          !state.journals.some((j) => j.reversalOf === selected.id) ? (
            <ActionForm
              label="Confirmar reversión"
              onSubmit={async () => {
                await service.reverse(selected.id, crypto.randomUUID());
                await refresh();
                setSelected(undefined);
              }}
            >
              <p>
                <RotateCcw size={16} /> Revertir crea un movimiento contrario con fecha de hoy y
                conserva el original. Después puedes registrar la corrección.
              </p>
              <label className="checkbox">
                <input type="checkbox" required />
                Quiero revertir este movimiento.
              </label>
            </ActionForm>
          ) : (
            <p className="muted">
              Este asiento conserva su historial y no admite reversión directa.
            </p>
          )}
        </Modal>
      )}
    </section>
  );
}
