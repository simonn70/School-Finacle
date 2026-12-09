import { FeeNav } from '@/components/workflows';
import { PeriodLink as Link } from '@/components/period-context';
import { requireUser } from '@/server/auth';
import { schoolContext, studentBalances } from '@/modules/school/queries';
import { number } from '@/server/db';
import { money } from '@/lib/money';
import { PageHeading } from '@/components/ui';
import { StudentsTable } from '@/modules/students/table';
export default async function ArrearsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; overdue?: string }>;
}) {
  await requireUser();
  const search = await searchParams,
    ctx = await schoolContext(search.period),
    all = ctx.period ? await studentBalances(String(ctx.period.id)) : [];
  const students = all
    .filter((s) =>
      search.overdue === 'true' ? number(s.overdue) > 0 : number(s.total_outstanding) > 0,
    )
    .sort(
      (a, b) =>
        number(b.overdue) - number(a.overdue) ||
        number(b.total_outstanding) - number(a.total_outstanding),
    );
  const currency = String(ctx.settings.currency),
    outstanding = all.reduce((sum, s) => sum + number(s.total_outstanding), 0),
    overdue = all.reduce((sum, s) => sum + number(s.overdue), 0);
  return (
    <>
      <PageHeading
        title="Outstanding fees"
        description="Unpaid fees from earlier terms and the selected period, including students not yet re-enrolled."
      >
        <Link
          className="button"
          href={`/api/reports?period=${ctx.period?.id || ''}&outstanding=true`}
        >
          Export outstanding balances
        </Link>
      </PageHeading>
      <FeeNav active="Outstanding" />
      {ctx.period && (
        <div className="page-filter">
          <span className="period-caption">{String(ctx.period?.name || 'No academic period')}</span>
          <div className="inline-actions">
            <Link
              className={`button small ${search.overdue !== 'true' ? 'primary' : ''}`}
              href={`/arrears?period=${ctx.period.id}`}
            >
              All outstanding
            </Link>
            <Link
              className={`button small ${search.overdue === 'true' ? 'primary' : ''}`}
              href={`/arrears?period=${ctx.period.id}&overdue=true`}
            >
              Overdue only
            </Link>
          </div>
        </div>
      )}
      <div className="summary-grid three">
        <div className="card summary">
          <small>Total owed · through selected period</small>
          <strong>{money(outstanding, currency)}</strong>
        </div>
        <div className="card summary">
          <small>Overdue</small>
          <strong>{money(overdue, currency)}</strong>
        </div>
        <div className="card summary">
          <small>Accounts shown</small>
          <strong>{students.length}</strong>
        </div>
      </div>
      <p className="scope-note">
        Live balances include earlier periods and exclude later periods. Earlier debts remain on
        their original charges; this is not a historical snapshot.
      </p>
      <section className="card accounts">
        <StudentsTable students={students} currency={currency} />
      </section>
    </>
  );
}
