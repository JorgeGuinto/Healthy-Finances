import { useState } from 'react';
import { Field } from '../../shared/ui';
import { parseMoney } from '../../domain/money';

export function decimal(value: number | undefined): string {
  if (value === undefined) return '';
  const b = BigInt(value);
  const a = b < 0n ? -b : b;
  return `${b < 0n ? '-' : ''}${a / 100n}.${String(a % 100n).padStart(2, '0')}`;
}
export function useInputs(initial: Record<string, string>, changed?: () => void) {
  const [v, setV] = useState(initial);
  const set = (key: string, value: string) => {
    setV((old) => ({ ...old, [key]: value }));
    changed?.();
  };
  const input = (key: string, label: string, type = 'text', required = false, hint?: string) => (
    <Field key={key} label={label} hint={hint}>
      <input
        value={v[key] ?? ''}
        onChange={(e) => set(key, e.target.value)}
        type={type === 'money' ? 'text' : type}
        inputMode={type === 'money' ? 'decimal' : undefined}
        required={required}
        maxLength={type === 'text' ? 500 : undefined}
      />
    </Field>
  );
  const select = (
    key: string,
    label: string,
    options: { id: string; name: string }[],
    required = false,
  ) => (
    <Field key={key} label={label}>
      <select value={v[key] ?? ''} onChange={(e) => set(key, e.target.value)} required={required}>
        <option value="">Seleccionar / sin confirmar</option>
        {options.map((o) => (
          <option value={o.id} key={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </Field>
  );
  const amount = (key: string) => parseMoney(v[key] ?? '');
  const optional = (key: string) => (v[key]?.trim() ? parseMoney(v[key]!, true) : undefined);
  return { v, set, input, select, amount, optional };
}
