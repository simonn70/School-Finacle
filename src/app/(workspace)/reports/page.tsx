import { arrearsAging } from '@/modules/school/registers';
import { PeriodLink as Link } from '@/components/period-context';
import { requireUser } from '@/server/auth';
import { schoolContext, financeDashboard, studentBalances } from '@/modules/school/queries';
import { number } from '@/server/db';
import { money, isoDate } from '@/lib/money';
import { PageHeading, Panel } from '@/components/ui';
import { ClassesChart, CollectionChart, MethodsChart } from '@/components/charts';
export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  await requireUser();
  const search = await searchParams,
    ctx = await schoolContext(search.period),
    currency = String(ctx.settings.currency);
  if (!ctx.period)
    return (
      <PageHeading title="Reports" description="Create an academic period to begin reporting." />
    );
  const periodId = String(ctx.period.id),
    data = await financeDashboard(periodId);
  const [agingData, students] = await Promise.all([
    arrearsAging(periodId),
    studentBalances(periodId),
  ]);
  const aging = agingData.rows[0];
  const priorOutstanding = students.reduce((sum, s) => sum + number(s.prior_outstanding), 0);
  const totalOutstanding = students.reduce((sum, s) => sum + number(s.total_outstanding), 0);
  return (
    <>
      <PageHeading
        title="Financial reports"
        description="Understand fee settlement, collections and arrears across your school."
      >
        <Link className="button" href={`/api/reports?period=${periodId}`}>
          Export student balances
        </Link>
      </PageHeading>
      <div className="page-filter">
        <span className="period-caption">{String(ctx.period?.name || 'No academic period')}</span>
        <span className="muted">Current balances · {currency}</span>
      </div>
      <div className="summary-grid three">
        <div className="card summary">
          <small>Fees billed</small>
          <strong>{money(number(data.summary.billed), currency)}</strong>
        </div>
        <div className="card summary">
          <small>Paid toward these fees</small>
          <strong>{money(number(data.summary.settled), currency)}</strong>
        </div>
        <div className="card summary">
          <small>Still owed</small>
          <strong>
            {money(number(data.summary.billed) - number(data.summary.settled), currency)}
          </strong>
          <small>{money(number(data.summary.overdue), currency)} overdue</small>
        </div>
      </div>
      <Panel
        title="Debt through the selected period"
        description="Live unpaid balances across all student records, including students not yet enrolled in this term. Later periods are excluded; these are not historical opening balances."
      >
        <div className="summary-grid three">
          <div className="summary">
            <small>Earlier periods still owed</small>
            <strong>{money(priorOutstanding, currency)}</strong>
          </div>
          <div className="summary">
            <small>Selected period still owed</small>
            <strong>
              {money(number(data.summary.billed) - number(data.summary.settled), currency)}
            </strong>
          </div>
          <div className="summary">
            <small>Total still owed</small>
            <strong>{money(totalOutstanding, currency)}</strong>
          </div>
        </div>
        <Link href="/arrears" className="text-link">
          Review outstanding student balances →
        </Link>
      </Panel>
      <div className="charts-row report-charts">
        <Panel
          title="Collection trend"
          description={`Money received during ${ctx.period.name}, including receipts applied to earlier fees.`}
        >
          <p className="report-total">{money(number(data.collections.collected), currency)}</p>
          <CollectionChart
            currency={currency}
            data={data.trend.map((row) => ({
              week: new Date(isoDate(row.week)).toLocaleDateString('en-GB', {
                day: 'numeric',
                month: 'short',
                timeZone: 'Africa/Accra',
              }),
              amount: number(row.amount),
            }))}
          />
        </Panel>
        <Panel title="Payment methods" description="How payments were received in this period.">
          <MethodsChart
            currency={currency}
            data={data.methods.map((row) => ({
              name:
                row.method === 'MOBILE_MONEY'
                  ? 'Mobile money'
                  : row.method === 'BANK'
                    ? 'Bank transfer'
                    : 'Cash',
              amount: number(row.amount),
            }))}
          />
        </Panel>
      </div>
      <Panel
        title="Fee settlement by class"
        description="Net billed and payments allocated to charges in the selected academic period."
      >
        <ClassesChart
          currency={currency}
          data={data.classSummary.map((c) => ({
            name: String(c.name),
            billed: number(c.billed),
            paid: number(c.paid),
          }))}
        />
        <div
          className="table-scroll"
          tabIndex={0}
          role="region"
          aria-label="Scrollable records; scroll horizontally to see all columns"
        >
          <table>
            <thead>
              <tr>
                <th>Class</th>
                <th className="numeric">Net billed</th>
                <th className="numeric">Paid toward fees</th>
                <th className="numeric">Outstanding</th>
                <th className="numeric">Fees paid (%)</th>
              </tr>
            </thead>
            <tbody>
              {data.classSummary.map((c) => (
                <tr key={String(c.id)}>
                  <td>{String(c.name)}</td>
                  <td className="numeric">{money(number(c.billed), currency)}</td>
                  <td className="numeric">{money(number(c.paid), currency)}</td>
                  <td className="numeric">{money(number(c.billed) - number(c.paid), currency)}</td>
                  <td className="numeric">
                    {number(c.billed) ? Math.round((number(c.paid) / number(c.billed)) * 100) : 0}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel
        title="Selected-period arrears aging"
        description="Outstanding charges grouped by days past their due date. Fees not yet due are excluded."
      >
        <div className="summary-grid">
          {[
            ['1–30 days', aging.days_30],
            ['31–60 days', aging.days_60],
            ['61–90 days', aging.days_90],
            ['Over 90 days', aging.days_over],
          ].map(([label, value]) => (
            <div className="summary" key={String(label)}>
              <small>{String(label)}</small>
              <strong>{money(number(value), currency)}</strong>
            </div>
          ))}
        </div>
      </Panel>
      <p className="alert neutral">
        Cash received during a period can settle earlier bills or remain as student credit. “Paid
        toward this period’s fees” counts money applied to charges from that period.
      </p>
    </>
  );
}
