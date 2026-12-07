import { NextRequest } from 'next/server';
import { currentUser } from '@/server/auth';
import { schoolContext, studentBalances } from '@/modules/school/queries';
import { number } from '@/server/db';
export const dynamic = 'force-dynamic';
// Neutralize spreadsheet formula injection in exported user-entered text.
function cell(value: unknown) {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replaceAll('"', '""')}"`;
}
export async function GET(request: NextRequest) {
  if (!(await currentUser())) return new Response('Unauthorized', { status: 401 });
  const ctx = await schoolContext(request.nextUrl.searchParams.get('period') || undefined);
  if (!ctx.period) return new Response('No academic period', { status: 400 });
  const balances = await studentBalances(String(ctx.period.id));
  const rows = balances.filter(
    (s) =>
      request.nextUrl.searchParams.get('outstanding') !== 'true' ||
      number(s.billed) > number(s.paid),
  );
  const csv = [
    [
      'Admission number',
      'Student',
      'Class',
      `Net billed (${ctx.settings.currency})`,
      'Paid toward fees',
      'Outstanding',
      'Overdue',
      'Available credit',
    ],
    ...rows.map((s) => [
      s.admission_number,
      `${s.first_name} ${s.last_name}`,
      s.class_name,
      (number(s.billed) / 100).toFixed(2),
      (number(s.paid) / 100).toFixed(2),
      ((number(s.billed) - number(s.paid)) / 100).toFixed(2),
      (number(s.overdue) / 100).toFixed(2),
      (number(s.credit) / 100).toFixed(2),
    ]),
  ]
    .map((row) => row.map(cell).join(','))
    .join('\r\n');
  return new Response('\uFEFF' + csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="schoolledger-balances.csv"',
      'Cache-Control': 'private, no-store',
    },
  });
}
