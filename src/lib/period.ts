export const PERIOD_COOKIE = 'schoolledger_period';
export function withPeriod(href: string, periodId: string) {
  if (!periodId || !href.startsWith('/') || href.startsWith('//')) return href;
  const url = new URL(href, 'http://schoolledger.local');
  if (!url.searchParams.has('period')) url.searchParams.set('period', periodId);
  return `${url.pathname}${url.search}${url.hash}`;
}
