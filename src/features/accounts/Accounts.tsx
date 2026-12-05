import { Wallet, Plus, Pencil, CheckCheck } from 'lucide-react';
import type { Account, State } from '../../domain/models';
import { balance } from '../../domain/ledger';
import { money, sum } from '../../domain/money';
import { displayDate } from '../../domain/dates';
import { Empty } from '../../shared/ui';
import { MovementRows } from '../transactions/Movements';

const subtypeNames = {
  personal: 'Personal',
  debit: 'Débito',
  savings: 'Ahorro',
  cash: 'Efectivo',
  pocket: 'Cajita',
  card: 'Tarjeta',
  category: 'Categoría',
  opening: 'Patrimonio',
  adjustment: 'Ajuste',
};
export function Accounts({
  state,
  add,
  edit,
  confirm,
  reconcile,
}: {
  state: State;
  add: () => void;
  edit: (a: Account) => void;
  confirm: (a: Account) => void;
  reconcile: (a: Account) => void;
}) {
  const accounts = state.accounts.filter((a) => a.type === 'asset');
  const groups = [...new Set(accounts.map((a) => a.institution || 'Sin institución'))];
  return (
    <>
      <div className="section-heading">
        <p className="muted">
          Saldos derivados de tus movimientos. Cada cajita es una cuenta individual.
        </p>
        <button className="button primary" onClick={add}>
          <Plus size={18} />
          Agregar cuenta
        </button>
      </div>
      {!accounts.length && (
        <section className="panel">
          <Empty
            title="Dale un lugar a tu dinero"
            action={
              <button className="button primary" onClick={add}>
                Crear mi primera cuenta
              </button>
            }
          >
            Agrega una cuenta de débito, ahorro, efectivo o cajita. No necesitas datos bancarios.
          </Empty>
        </section>
      )}
      {groups.map((group) => {
        const members = accounts.filter((a) => (a.institution || 'Sin institución') === group);
        const total = sum(members.filter((a) => a.confirmed).map((a) => balance(state, a.id)));
        return (
          <section className="account-group" key={group}>
            <div className="section-heading">
              <h2>{group}</h2>
              <span className="muted">
                {members.some((a) => !a.confirmed) ? 'Total parcial' : 'Total neto'}{' '}
                <strong>{money(total)}</strong>
              </span>
            </div>
            <div className="account-grid">
              {members.map((a) => {
                const last = state.reconciliations
                  .filter((r) => r.accountId === a.id)
                  .sort(
                    (x, y) =>
                      y.asOfDate.localeCompare(x.asOfDate) ||
                      y.createdAt.localeCompare(x.createdAt),
                  )[0];
                const journals = state.journals
                  .filter((j) =>
                    state.postings.some((p) => p.accountId === a.id && p.journalId === j.id),
                  )
                  .sort((x, y) => y.effectiveDate.localeCompare(x.effectiveDate));
                return (
                  <article
                    key={a.id}
                    className={`panel account-card ${a.archived ? 'archived' : ''}`}
                  >
                    <div className="section-heading">
                      <span className="tile">
                        <Wallet size={22} />
                      </span>
                      <button
                        className="icon-button"
                        onClick={() => edit(a)}
                        aria-label={`Editar ${a.name}`}
                      >
                        <Pencil size={18} />
                      </button>
                    </div>
                    <p className="eyebrow">
                      {subtypeNames[a.subtype]} {a.archived && '· ARCHIVADA'}
                    </p>
                    <h3>{a.name}</h3>
                    <div className="account-balance">
                      {a.confirmed ? money(balance(state, a.id)) : 'Saldo pendiente'}
                    </div>
                    <p className="muted small">
                      {a.openingDate
                        ? `Saldo inicial al ${displayDate(a.openingDate)}`
                        : 'Sin fecha de inicio confirmada'}
                    </p>
                    <p className="reconciled">
                      <CheckCheck size={16} />
                      {last ? `Conciliada al ${displayDate(last.asOfDate)}` : 'Aún no conciliada'}
                    </p>
                    {!a.archived &&
                      (a.confirmed ? (
                        <button className="button secondary full" onClick={() => reconcile(a)}>
                          Conciliar saldo
                        </button>
                      ) : (
                        <button className="button primary full" onClick={() => confirm(a)}>
                          Confirmar saldo inicial
                        </button>
                      ))}
                    <details>
                      <summary>Historial de la cuenta ({journals.length})</summary>
                      <MovementRows state={state} journals={journals} />
                    </details>
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}
