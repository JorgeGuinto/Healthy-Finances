import { SplitFields, useSplit, calculateSplit } from '../obligations/SplitFields';
import { useState } from 'react';
import type { State, Nature } from '../../domain/models';
import type { FinanceService, MovementInput } from '../../application/services';
import { parseMoney } from '../../domain/money';
import { today } from '../../domain/dates';
import { ActionForm, Empty, Field } from '../../shared/ui';
import { splitInstallments } from '../../domain/cards';
import { money } from '../../domain/money';

export function categoryName(state: State, id: string): string {
  const c = state.categories.find((c) => c.id === id);
  const parent = state.categories.find((p) => p.id === c?.parentId);
  return c ? `${parent ? `${parent.name} / ` : ''}${c.name}` : 'Sin categoría';
}
export function MovementForm({
  service,
  state,
  done,
}: {
  service: FinanceService;
  state: State;
  done: () => Promise<void>;
}) {
  const accounts = state.accounts.filter(
    (a) =>
      a.confirmed &&
      !a.archived &&
      (a.type === 'asset' ||
        state.cards.some((c) => c.accountId === a.id && c.status === 'active')),
  );
  const [kind, setKind] = useState<MovementInput['kind']>('expense');
  const [amount, setAmount] = useState('');
  const [accountId, setAccount] = useState(accounts[0]?.id ?? '');
  const [destination, setDestination] = useState('');
  const [categoryId, setCategory] = useState('');
  const [date, setDate] = useState(today());
  const [description, setDescription] = useState('');
  const [nature, setNature] = useState<Nature | ''>('');
  const [merchant, setMerchant] = useState('');
  const [postingDate, setPostingDate] = useState('');
  const [shared, setShared] = useState(false);
  const split = useSplit();
  const [msi, setMsi] = useState(false);
  const [count, setCount] = useState('');
  const [firstDue, setFirstDue] = useState(today());
  const card = state.cards.find((c) => c.accountId === accountId);
  let preview: number[] | undefined;
  if (msi && amount && count) {
    try {
      preview = splitInstallments(parseMoney(amount), Number(count));
    } catch {
      /* Show detailed validation on submit. */
    }
  }
  const [key] = useState(() => crypto.randomUUID());
  if (!accounts.length)
    return (
      <Empty title="Primero, una cuenta">
        Agrega una cuenta y confirma su saldo inicial para registrar movimientos.
      </Empty>
    );
  return (
    <ActionForm
      label="Registrar movimiento"
      onSubmit={async () => {
        if (msi && card && kind === 'expense') {
          await service.cards.purchaseMSI(
            {
              cardId: card.id,
              nature: nature || undefined,
              amountCents: parseMoney(amount),
              date,
              postingDate: postingDate || undefined,
              categoryId,
              count: Number(count),
              firstDueDate: firstDue,
              description,
              merchant,
            },
            key,
          );
          await done();
          return;
        }
        if (shared && kind === 'expense') {
          const r = calculateSplit(parseMoney(amount), split.rows, split.percentage);
          await service.obligations.shared(
            {
              kind,
              amountCents: parseMoney(amount),
              accountId,
              categoryId,
              date,
              postingDate: postingDate || undefined,
              merchant: merchant || undefined,
              description,
              nature: nature || undefined,
              key,
            },
            r.personal,
            r.shares,
          );
          await done();
          return;
        }
        await service.record({
          kind,
          amountCents: parseMoney(amount),
          accountId,
          destinationId: destination,
          categoryId,
          date,
          postingDate: postingDate || undefined,
          merchant: merchant || undefined,
          description,
          ...(nature ? { nature } : {}),
          key,
        });
        await done();
      }}
    >
      <Field label="Importe · MXN">
        <input
          className="amount-input"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
          autoFocus
          placeholder="0.00"
        />
      </Field>
      <div className="segmented" aria-label="Tipo de movimiento">
        {(
          [
            ['expense', 'Gasto'],
            ['income', 'Ingreso'],
            ['transfer', 'Transferencia'],
            ['interest', 'Interés'],
          ] as const
        ).map(([type, label]) => (
          <button
            type="button"
            key={type}
            aria-pressed={kind === type}
            className={kind === type ? 'selected' : ''}
            onClick={() => {
              setKind(type);
              setCategory('');
              setMsi(false);
              setShared(false);
              if (type !== 'expense' && card)
                setAccount(accounts.find((a) => a.type === 'asset')?.id ?? '');
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="form-grid">
        <Field label={kind === 'transfer' ? 'Cuenta de origen' : 'Cuenta'}>
          <select value={accountId} onChange={(e) => setAccount(e.target.value)} required>
            {accounts
              .filter((a) => kind === 'expense' || a.type === 'asset')
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                  {a.type === 'liability' ? ' · Tarjeta' : ''}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Fecha">
          <input
            type="date"
            value={date}
            max={today()}
            required
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
      </div>
      {kind === 'transfer' ? (
        <Field label="Cuenta de destino">
          <select required value={destination} onChange={(e) => setDestination(e.target.value)}>
            <option value="">Seleccionar cuenta</option>
            {accounts
              .filter((a) => a.id !== accountId && a.type === 'asset')
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </select>
        </Field>
      ) : (
        <Field label="Categoría">
          <select required value={categoryId} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Seleccionar categoría</option>
            {state.categories
              .filter(
                (c) => !c.archived && c.direction === (kind === 'expense' ? 'expense' : 'income'),
              )
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {categoryName(state, c.id)}
                </option>
              ))}
          </select>
        </Field>
      )}
      <details>
        <summary>
          Más detalles <span className="muted">· opcional</span>
        </summary>
        <Field label="Comercio (opcional)">
          <input maxLength={100} value={merchant} onChange={(e) => setMerchant(e.target.value)} />
        </Field>
        <Field label="Fecha de contabilización (opcional)">
          <input
            type="date"
            max={today()}
            value={postingDate}
            onChange={(e) => setPostingDate(e.target.value)}
          />
        </Field>
        <Field label="Descripción (opcional)">
          <textarea
            value={description}
            maxLength={500}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="¿Algo que quieras recordar?"
          />
        </Field>
        {kind !== 'transfer' && (
          <Field label="Naturaleza (opcional)">
            <select value={nature} onChange={(e) => setNature(e.target.value as Nature | '')}>
              <option value="">Sin clasificar</option>
              {[
                'necesidad',
                'compromiso',
                'deseo',
                'desarrollo personal',
                'generación de ingresos',
              ].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </Field>
        )}
      </details>
      {kind === 'expense' && !msi && (
        <>
          <label className="checkbox">
            <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
            Parte de este gasto es recuperable
          </label>
          {shared && <SplitFields split={split} total={amount} />}
        </>
      )}
      {card && kind === 'expense' && !shared && (
        <>
          <label className="checkbox">
            <input type="checkbox" checked={msi} onChange={(e) => setMsi(e.target.checked)} />
            Compra a meses sin intereses
          </label>
          {msi && (
            <>
              <div className="form-grid">
                <Field label="Número de mensualidades">
                  <input
                    type="number"
                    min={2}
                    max={120}
                    value={count}
                    required
                    onChange={(e) => setCount(e.target.value)}
                  />
                </Field>
                <Field label="Primer vencimiento">
                  <input
                    type="date"
                    value={firstDue}
                    required
                    onChange={(e) => setFirstDue(e.target.value)}
                  />
                </Field>
              </div>
              {preview && (
                <p className="notice">
                  Calendario: {preview.map(money).join(' + ')}. La deuda completa se registra una
                  sola vez.
                </p>
              )}
            </>
          )}
        </>
      )}
      <p className="muted small">
        Solo se registra el movimiento. Esta aplicación no mueve dinero entre bancos.
      </p>
    </ActionForm>
  );
}
