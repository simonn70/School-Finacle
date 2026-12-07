export type BalanceAccount = {
  id: string;
  first_name?: unknown;
  last_name?: unknown;
  status?: unknown;
  class_id?: unknown;
  overdue?: unknown;
  billed?: unknown;
  paid?: unknown;
};
export function prioritizeAccounts(accounts: BalanceAccount[]) {
  return accounts
    .filter((account) => Number(account.overdue || 0) > 0)
    .sort((a, b) => Number(b.overdue || 0) - Number(a.overdue || 0) || a.id.localeCompare(b.id));
}
export function feePosition(billed: number, paid: number) {
  return {
    billed,
    paid,
    owed: billed - paid,
    percent: billed > 0 ? Math.floor((paid / billed) * 1000) / 10 : null,
  };
}
