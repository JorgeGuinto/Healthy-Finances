import type { State } from '../../domain/models';
import { currentStatements, statementRemaining } from '../../domain/cards';
import { money } from '../../domain/money';
import { displayDate, today } from '../../domain/dates';
export function UpcomingCards({ state }: { state: State }) {
  const upcoming = currentStatements(state)
    .filter((st) => statementRemaining(state, st) !== 0)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return (
    <section className="panel">
      <div className="section-heading">
        <h2>Agenda de pagos de tarjetas</h2>
        <a href="#/tarjetas" className="text-button">
          Ver tarjetas
        </a>
      </div>
      {upcoming.length ? (
        <div className="obligation-list">
          {upcoming.map((st) => {
            const card = state.cards.find((c) => c.id === st.cardId)!;
            const a = state.accounts.find((a) => a.id === card.accountId)!;
            const remaining = statementRemaining(state, st);
            return (
              <a key={st.id} href={`#/tarjetas?card=${card.id}`}>
                <span>
                  <strong>{displayDate(st.dueDate)}</strong>
                  <small>
                    {a.name} · corte {st.closingDate}
                    {st.dueDate < today() ? ' · vencido' : ''}
                  </small>
                </span>
                <strong>{remaining === undefined ? 'Por verificar' : money(remaining)}</strong>
              </a>
            );
          })}
        </div>
      ) : (
        <p className="muted">
          No hay pagos pendientes en los estados registrados. Un estado no registrado permanece
          desconocido.
        </p>
      )}
    </section>
  );
}
