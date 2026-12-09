import { PeriodLink as Link } from '@/components/period-context';
import { StudentNav } from '@/components/workflows';
import { schoolContext, studentBalances } from '@/modules/school/queries';
import { requireUser } from '@/server/auth';
import { number } from '@/server/db';
import { StudentsTable } from '@/modules/students/table';
import { PageHeading, AddLink, SelectOptions } from '@/components/ui';
export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    period?: string;
    q?: string;
    status?: string;
    class?: string;
    page?: string;
  }>;
}) {
  const user = await requireUser(),
    search = await searchParams,
    ctx = await schoolContext(search.period);
  const all = ctx.period ? await studentBalances(String(ctx.period.id)) : [];
  const filtered = all.filter(
    (s) =>
      (!search.q ||
        `${s.first_name} ${s.last_name} ${s.admission_number}`
          .toLowerCase()
          .includes(search.q.toLowerCase())) &&
      (!search.class || s.class_id === search.class) &&
      (!search.status ||
        (search.status === 'UNENROLLED'
          ? s.status === 'ACTIVE' && !s.class_id
          : search.status === 'OUTSTANDING'
            ? number(s.total_outstanding) > 0
            : search.status === 'SETTLED'
              ? (number(s.billed) > 0 || number(s.paid) > 0) && number(s.total_outstanding) === 0
              : s.status === search.status)),
  );
  const page = Math.max(
      1,
      Math.min(Math.ceil(filtered.length / 25) || 1, Number(search.page) || 1),
    ),
    rows = filtered.slice((page - 1) * 25, page * 25);
  return (
    <>
      <PageHeading
        title="Students"
        description="Student records, guardian contacts and financial balances in one place."
      >
        {user.role !== 'VIEWER' && (
          <>
            <Link className="button" href="/students/enroll">
              Enroll existing students
            </Link>
            <AddLink href="/students/new">Add student</AddLink>
          </>
        )}
      </PageHeading>
      <StudentNav />
      {ctx.period && (
        <div className="page-filter">
          <span className="period-caption">{String(ctx.period?.name || 'No academic period')}</span>
          <span className="muted">{all.length} student records</span>
        </div>
      )}
      <p className="scope-note">
        Balances show unpaid fees from earlier periods plus the selected period, at their current
        settlement values. Later periods are excluded.
      </p>
      {user.role !== 'VIEWER' && all.some((s) => s.status === 'ACTIVE' && !s.class_id) && (
        <p className="alert neutral">
          {all.filter((s) => s.status === 'ACTIVE' && !s.class_id).length} active students need
          enrollment in this period. <Link href="/students/enroll">Enroll existing students</Link>{' '}
          or open a student’s Details & enrollment tab.
        </p>
      )}
      <section className="card accounts">
        <form className="filter-form" method="get">
          <input type="hidden" name="period" value={String(ctx.period?.id || '')} />
          <input
            name="q"
            type="search"
            placeholder="Search name or admission number"
            defaultValue={search.q}
            aria-label="Search students"
          />
          <select name="class" defaultValue={search.class || ''} aria-label="Class">
            <SelectOptions rows={ctx.classes} empty="All classes" />
          </select>
          <select name="status" defaultValue={search.status || ''} aria-label="Student status">
            <option value="">All statuses</option>
            <option value="OUTSTANDING">Outstanding balance</option>
            <option value="SETTLED">Fees settled</option>
            <option value="UNENROLLED">Missing enrollment</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
            <option value="GRADUATED">Graduated</option>
          </select>
          <button className="button" type="submit">
            Apply filters
          </button>
        </form>
        <StudentsTable students={rows} currency={String(ctx.settings.currency)} />
        <div className="table-footer">
          <span>
            {filtered.length} matching students · Page {page} of{' '}
            {Math.ceil(filtered.length / 25) || 1}
          </span>
          <div className="inline-actions">
            {page > 1 && (
              <a
                href={`?${new URLSearchParams({ ...(Object.fromEntries(Object.entries(search).filter(([, v]) => v !== undefined)) as Record<string, string>), page: String(page - 1) })}`}
              >
                Previous
              </a>
            )}
            {page * 25 < filtered.length && (
              <a
                href={`?${new URLSearchParams({ ...(Object.fromEntries(Object.entries(search).filter(([, v]) => v !== undefined)) as Record<string, string>), page: String(page + 1) })}`}
              >
                Next
              </a>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
