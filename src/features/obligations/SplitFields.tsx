import { useState } from 'react';
import { Field } from '../../shared/ui';
import { money, parseMoney, sum } from '../../domain/money';
import { percentageShares } from '../../domain/obligations';
import type { Share } from '../../application/obligationService';
export type SplitRow = { person: string; value: string };
export function calculateSplit(total: number, rows: SplitRow[], percentage: boolean) {
  const amounts = percentage
    ? percentageShares(
        total,
        rows.map((r) => parseMoney(r.value)),
      )
    : rows.map((r) => parseMoney(r.value));
  const shares: Share[] = rows.map((r, i) => ({
    person: r.person.trim() || undefined,
    amountCents: amounts[i]!,
  }));
  return { shares, personal: sum([total, -sum(amounts)]) };
}
export function useSplit() {
  const [rows, setRows] = useState<SplitRow[]>([{ person: '', value: '' }]);
  const [percentage, setPercentage] = useState(false);
  return { rows, setRows, percentage, setPercentage };
}
export function SplitFields({
  split,
  total,
}: {
  split: ReturnType<typeof useSplit>;
  total: string;
}) {
  let preview = 'Completa los importes para revisar la división.';
  try {
    const result = calculateSplit(parseMoney(total), split.rows, split.percentage);
    preview = `Tu gasto personal: ${money(result.personal)} · Recuperable: ${money(sum(result.shares.map((s) => s.amountCents)))}`;
  } catch {
    /* Input may be incomplete. */
  }
  return (
    <div className="split-fields">
      <Field label="Dividir por">
        <select
          value={split.percentage ? 'percentage' : 'amount'}
          onChange={(e) => split.setPercentage(e.target.value === 'percentage')}
        >
          <option value="amount">Importes fijos</option>
          <option value="percentage">Porcentajes del total</option>
        </select>
      </Field>
      {split.rows.map((row, i) => (
        <div className="form-grid" key={i}>
          <Field label={`Persona ${i + 1} (opcional)`}>
            <input
              value={row.person}
              maxLength={100}
              placeholder="Sin identificar"
              onChange={(e) =>
                split.setRows((old) =>
                  old.map((r, n) => (n === i ? { ...r, person: e.target.value } : r)),
                )
              }
            />
          </Field>
          <Field
            label={`${split.percentage ? 'Porcentaje' : 'Importe recuperable · MXN'} ${i + 1}`}
          >
            <input
              inputMode="decimal"
              required
              value={row.value}
              onChange={(e) =>
                split.setRows((old) =>
                  old.map((r, n) => (n === i ? { ...r, value: e.target.value } : r)),
                )
              }
            />
          </Field>
          <button
            type="button"
            className="text-button"
            disabled={split.rows.length === 1}
            onClick={() => split.setRows((old) => old.filter((_, n) => n !== i))}
          >
            Quitar persona {i + 1}
          </button>
        </div>
      ))}
      <button
        type="button"
        className="button secondary"
        disabled={split.rows.length >= 50}
        onClick={() => split.setRows((old) => [...old, { person: '', value: '' }])}
      >
        Agregar persona
      </button>
      <p role="status">{preview}</p>
      <p className="muted">
        La parte personal es el remanente. En porcentajes, los centavos residuales quedan en tu
        parte. No se envían mensajes a las personas.
      </p>
    </div>
  );
}
