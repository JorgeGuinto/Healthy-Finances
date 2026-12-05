import { ensure } from './errors';

export function validDate(value: string): string {
  ensure(/^\d{4}-\d{2}-\d{2}$/.test(value), 'DATE', 'La fecha no es válida.');
  const date = new Date(`${value}T12:00:00Z`);
  ensure(
    Number.isFinite(date.valueOf()) &&
      date.toISOString().slice(0, 10) === value &&
      value >= '1900-01-01',
    'DATE',
    'La fecha no es válida.',
  );
  return value;
}
export function today(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
export function displayDate(value: string): string {
  validDate(value);
  return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${value}T12:00:00Z`),
  );
}
