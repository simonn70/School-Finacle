import { paymentRegister } from '@/modules/school/registers';
import { PeriodLink as Link } from '@/components/period-context';
import { requireUser } from '@/server/auth';
import { schoolContext } from '@/modules/school/queries';
import { number } from '@/server/db';
import { money, dateLabel, receipt } from '@/lib/money';
import { PageHeading, Panel, AddLink, Badge } from '@/components/ui';
export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; q?: string }>;
}) {
  const user = await requireUser(),
    search = await searchParams,
    ctx = await schoolContext(search.period);
  const payments = (await paymentRegister(ctx.period?.id || null, search.q || '')).rows;
  const currency = String(ctx.settings.currency);
  return (
    <>
      <PageHeading
        title="Payments"
        description="Posted receipts, allocation and a complete record of corrections."
      >
        {user.role !== 'VIEWER' && <AddLink href="/payments/new">Record payment</AddLink>}
      </PageHeading>
      {ctx.period && (
        <div className="page-filter">
          <span className="period-caption">{String(ctx.period?.name || 'No academic period')}</span>
        </div>
      )}
      <Panel
        title="Payment register"
        description="Latest 200 matching receipts. Reversed receipts remain in the register."
        action={
          <form className="inline-actions">
            <input type="hidden" name="period" value={String(ctx.period?.id || '')} />
            <input
              name="q"
              type="search"
              aria-label="Search receipts"
              placeholder="Student, reference or receipt"
              defaultValue={search.q}
            />
            <button className="button small">Search</button>
          </form>
        }
      >
        <div
          className="table-scroll"
          tabIndex={0}
          role="region"
          aria-label="Scrollable records; scroll horizontally to see all columns"
        >
          <table>
            <thead>
              <tr>
                <th>Receipt</th>
                <th>Student</th>
                <th>Date</th>
                <th>Method</th>
                <th className="numeric">Amount</th>
                <th className="numeric">Unused credit</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={String(p.id)}>
                  <td>
                    <Link href={`/payments/${p.id}`}>{receipt(p.receipt_number)}</Link>
                    <small className="cell-sub">{String(p.reference || 'Cash payment')}</small>
                  </td>
                  <td>
                    <Link className="plain-link" href={`/students/${p.student_id}`}>
                      {String(p.first_name)} {String(p.last_name)}
                    </Link>
                    <small className="cell-sub">{String(p.admission_number)}</small>
                  </td>
                  <td>{dateLabel(String(p.paid_on))}</td>
                  <td>{String(p.method).replace('_', ' ')}</td>
                  <td className="numeric">{money(number(p.amount), currency)}</td>
                  <td className="numeric">
                    {money(
                      p.status === 'POSTED' ? number(p.amount) - number(p.allocated_amount) : 0,
                      currency,
                    )}
                  </td>
                  <td>
                    <Badge tone={p.status === 'POSTED' ? 'success' : 'danger'}>
                      {String(p.status)}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!payments.length && <p className="form-hint">No payments match this period and search.</p>}
      </Panel>
    </>
  );
}
