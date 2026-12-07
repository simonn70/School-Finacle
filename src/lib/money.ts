export function toMinor(value: string): number {
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(value.trim()))
    throw new Error('Enter a valid amount with up to two decimal places.');
  const [whole, fraction = ''] = value.trim().split('.');
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 1_000_000_000_000)
    throw new Error('Amount must be greater than zero and within the supported limit.');
  return amount;
}
export function money(minor: number, currency = 'GHS') {
  return new Intl.NumberFormat('en-GH', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
  }).format(minor / 100);
}
export function dateLabel(value: string | Date) {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'Africa/Accra' }).format(
    new Date(value),
  );
}
export function isoDate(value: unknown) {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}
export function receipt(value: unknown) {
  return `RCT-${String(value).padStart(6, '0')}`;
}
