import { useState } from 'react';
import type { Account, State } from '../../domain/models';
import type { FinanceService, AccountInput } from '../../application/services';
import { today } from '../../domain/dates';
import { money, parseMoney } from '../../domain/money';
import { ActionForm, Field, Notice } from '../../shared/ui';

export function AccountForm({
  service,
  done,
  existing,
}: {
  service: FinanceService;
  done: () => Promise<void>;
  existing?: Account;
}) {
  const [name, setName] = useState(existing?.name ?? '');
  const [subtype, setSubtype] = useState<AccountInput['subtype']>('debit');
  const [institution, setInstitution] = useState('');
  const [unknown, setUnknown] = useState(false);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [id] = useState(() => crypto.randomUUID());
  return (
    <ActionForm
      onSubmit={async () => {
        if (existing) await service.confirmOpening(existing.id, parseMoney(amount), date);
        else
          await service.createAccount(
            {
              name,
              subtype,
              institution,
              date,
              ...(unknown ? {} : { openingCents: parseMoney(amount) }),
            },
            id,
          );
        await done();
      }}
      label={existing ? 'Confirmar saldo inicial' : 'Crear cuenta'}
    >
      <p className="muted">El saldo inicial es tu punto de partida; no se registra como ingreso.</p>
      {!existing && (
        <>
          <Field label="Nombre de la cuenta">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={100}
              placeholder="Ej. Cuenta de débito"
              autoFocus
            />
          </Field>
          <div className="form-grid">
            <Field label="Tipo">
              <select
                value={subtype}
                onChange={(e) => setSubtype(e.target.value as AccountInput['subtype'])}
              >
                <option value="debit">Débito</option>
                <option value="savings">Ahorro</option>
                <option value="cash">Efectivo</option>
                <option value="pocket">Cajita</option>
              </select>
            </Field>
            <Field label="Institución (opcional)">
              <input
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                maxLength={100}
                placeholder="Nombre de la institución"
              />
            </Field>
          </div>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={unknown}
              onChange={(e) => setUnknown(e.target.checked)}
            />
            Todavía no conozco el saldo
          </label>
        </>
      )}
      {!unknown && (
        <div className="form-grid">
          <Field label="Saldo inicial · MXN" hint="Usa punto decimal, por ejemplo 1234.50.">
            <input
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              required
            />
          </Field>
          <Field label="Fecha del saldo">
            <input
              type="date"
              value={date}
              max={today()}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </Field>
        </div>
      )}
      {unknown && (
        <Notice warning>
          Esta cuenta aparecerá como pendiente y tus totales serán parciales hasta confirmar su
          saldo.
        </Notice>
      )}
    </ActionForm>
  );
}
export function EditAccountForm({
  service,
  done,
  account,
}: {
  service: FinanceService;
  done: () => Promise<void>;
  account: Account;
}) {
  const [name, setName] = useState(account.name);
  const [archived, setArchived] = useState(account.archived);
  return (
    <ActionForm
      onSubmit={async () => {
        await service.updateAccount(account.id, name, archived);
        await done();
      }}
    >
      <Field label="Nombre">
        <input
          required
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
      </Field>
      <label className="checkbox">
        <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />
        Archivar cuenta
      </label>
      <p className="muted">
        Archivar conserva el historial y el saldo en los totales. Reactívala para registrar nuevos
        movimientos.
      </p>
    </ActionForm>
  );
}
export function ReconcileForm({
  service,
  state,
  done,
  selected,
}: {
  service: FinanceService;
  state: State;
  done: () => Promise<void>;
  selected?: string;
}) {
  const accounts = state.accounts.filter((a) => a.type === 'asset' && a.confirmed && !a.archived);
  const [id, setId] = useState(selected ?? accounts[0]?.id ?? '');
  const [date, setDate] = useState(today());
  const [observed, setObserved] = useState('');
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState<{ expected: number; delta: number }>();
  const [key] = useState(() => crypto.randomUUID());
  return (
    <ActionForm
      label={preview ? 'Confirmar conciliación' : 'Revisar diferencia'}
      onSubmit={async () => {
        if (!preview) {
          setPreview(await service.reconciliationPreview(id, date, parseMoney(observed, true)));
          return;
        }
        try {
          await service.reconcile(
            id,
            date,
            parseMoney(observed, true),
            preview.expected,
            reason,
            key,
          );
          await done();
        } catch (e) {
          setPreview(undefined);
          throw e;
        }
      }}
    >
      <Field label="Cuenta">
        <select
          required
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            setPreview(undefined);
          }}
        >
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="form-grid">
        <Field label="Saldo observado · MXN">
          <input
            required
            inputMode="decimal"
            placeholder="0.00"
            value={observed}
            onChange={(e) => {
              setObserved(e.target.value);
              setPreview(undefined);
            }}
          />
        </Field>
        <Field label="Al cierre del día">
          <input
            required
            type="date"
            max={today()}
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setPreview(undefined);
            }}
          />
        </Field>
      </div>
      <Field label="Motivo (opcional)">
        <textarea value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
      </Field>
      {preview && (
        <div className="preview">
          <div>
            <span>Saldo esperado</span>
            <strong>{money(preview.expected)}</strong>
          </div>
          <div>
            <span>Ajuste de patrimonio</span>
            <strong>{money(preview.delta)}</strong>
          </div>
        </div>
      )}
      <Notice warning>
        El ajuste no es un ingreso ni un gasto. Después de confirmar, los nuevos movimientos de esta
        cuenta deben tener una fecha posterior al día conciliado.
      </Notice>
    </ActionForm>
  );
}
