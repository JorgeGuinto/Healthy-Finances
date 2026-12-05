import { ensure } from './errors';

export function cents(value: number): number {
  ensure(
    Number.isSafeInteger(value),
    'MONEY_RANGE',
    'El importe excede el rango seguro o contiene fracciones de centavo.',
  );
  return value;
}
export function fromBigInt(value: bigint): number {
  ensure(
    value <= BigInt(Number.MAX_SAFE_INTEGER) && value >= BigInt(Number.MIN_SAFE_INTEGER),
    'MONEY_RANGE',
    'El total excede el rango seguro.',
  );
  return Number(value);
}
export function sum(values: readonly number[]): number {
  return fromBigInt(values.reduce((total, value) => total + BigInt(cents(value)), 0n));
}
export function positive(value: number): number {
  cents(value);
  ensure(value > 0, 'AMOUNT', 'Ingresa un importe mayor que cero.');
  return value;
}
/** es-MX: decimal dot, optional correctly grouped thousands commas; no exponent/coercion. */
export function parseMoney(input: string, signed = false): number {
  const value = input.trim();
  ensure(
    (signed
      ? /^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/
      : /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/
    ).test(value),
    'MONEY_FORMAT',
    'Usa un importe como 1234.50 o 1,234.50 (máximo dos decimales).',
  );
  const negative = value.startsWith('-');
  const [whole = '', fraction = ''] = value.replace(/[-,]/g, '').split('.');
  return fromBigInt(
    (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))) * (negative ? -1n : 1n),
  );
}
export function money(value: number): string {
  const amount = BigInt(cents(value));
  const absolute = amount < 0n ? -amount : amount;
  return `${amount < 0n ? '−' : ''}$${(absolute / 100n).toLocaleString('es-MX')}.${(absolute % 100n).toString().padStart(2, '0')}`;
}
