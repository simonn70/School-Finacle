import { PeriodLink as Link } from '@/components/period-context';
import { Plus, ArrowRight } from 'lucide-react';
import { schoolContext, studentBalances } from '@/modules/school/queries';
import { overviewPosition, pendingSchedules, setupStatus } from '@/modules/school/overview';
import { prioritizeAccounts } from '@/lib/overview';
import { money, dateLabel, receipt } from '@/lib/money';
import { PageHeading, Panel, Empty } from '@/components/ui';
import { SetupGuide } from '@/components/workflows';
import { requireUser } from '@/server/auth';
import { number } from '@/server/db';
export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const user = await requireUser(),
    search = await searchParams,
    ctx = await schoolContext(search.period),
    periodId = ctx.period?.id || '',
    currency = String(ctx.settings.currency);
  const status = await setupStatus(periodId);
  if (!ctx.period)
    return (
      <>
        <PageHeading title="Overview" description="Start with your school’s academic setup." />
        <SetupGuide status={status} role={user.role} />
      </>
    );
  const [position, students, pending] = await Promise.all([
    overviewPosition(periodId),
    studentBalances(periodId),
    pendingSchedules(periodId),
  ]);
  const overdue = prioritizeAccounts(students),
    missingEnrollment = students.filter((s) => s.status === 'ACTIVE' && !s.class_id),
    canWrite = user.role !== 'VIEWER',
    currentOverdueCount = students.filter((s) => number(s.current_overdue) > 0).length,
    throughOverdue = students.reduce((sum, s) => sum + number(s.overdue), 0);
  return (
    <>
      <PageHeading
        title="Overview"
        description={`${ctx.period.name} · Your fees, priorities and latest payments.`}
      >
        {canWrite && (
          <Link className="button primary" href="/payments/new">
            <Plus size={17} />
            Record payment
          </Link>
        )}
      </PageHeading>
      {status.charges === 0 && <SetupGuide status={status} role={user.role} />}
      <section className="card term-position" aria-label="Term fee position">
        <div className="section-intro">
          <h2>This term’s fees</h2>
          <p>Charges issued for {String(ctx.period.name)}, after discounts and adjustments.</p>
        </div>
        <div className="position-grid">
          <div>
            <span>Fees billed</span>
            <strong>{money(position.billed, currency)}</strong>
          </div>
          <div>
            <span>Paid toward these fees</span>
            <strong>{money(position.paid, currency)}</strong>
          </div>
          <div className={position.owed > 0 ? 'position-owed' : ''}>
            <span>Still owed</span>
            <strong>{money(position.owed, currency)}</strong>
            <small>
              {money(position.overdue, currency)} overdue · {currentOverdueCount} student
              {currentOverdueCount === 1 ? '' : 's'}
            </small>
          </div>
        </div>
        {position.percent !== null ? (
          <div className="fee-progress">
            <progress
              value={position.paid}
              max={position.billed}
              aria-label="Share of billed fees paid"
            />
            <span>{position.percent}% of billed fees paid</span>
          </div>
        ) : (
          <p className="position-note">
            {status.charges
              ? 'Issued fees currently total zero after adjustments. There is no collection percentage to report.'
              : 'No fees have been issued for this term yet. Complete billing before assessing collection progress.'}
          </p>
        )}
      </section>
      <div className="overview-columns">
        <Panel title="Needs attention" description="Review the next useful actions for this term.">
          <div className="attention-list">
            {overdue.length > 0 && (
              <Link className="attention-item" href="/arrears?overdue=true">
                <span>
                  <strong>
                    {overdue.length} {overdue.length === 1 ? 'student has' : 'students have'}{' '}
                    overdue fees
                  </strong>
                  <small>
                    {money(throughOverdue, currency)} across this and earlier periods is past its
                    due date. Review accounts and guardian contacts.
                  </small>
                </span>
                <ArrowRight size={18} />
              </Link>
            )}
            {missingEnrollment.length > 0 && (
              <Link
                className="attention-item"
                href={canWrite ? '/students/enroll' : '/students?status=UNENROLLED'}
              >
                <span>
                  <strong>
                    {missingEnrollment.length} active{' '}
                    {missingEnrollment.length === 1 ? 'student is' : 'students are'} not enrolled
                  </strong>
                  <small>Add their class enrollment for this term before billing.</small>
                </span>
                <ArrowRight size={18} />
              </Link>
            )}
            {pending.slice(0, 3).map((schedule) => (
              <Link
                className="attention-item"
                key={schedule.id}
                href={`/billing?schedule=${schedule.id}#schedule-${schedule.id}`}
              >
                <span>
                  <strong>
                    {String(schedule.class_name)} · {String(schedule.name)}
                  </strong>
                  <small>
                    Scheduled fees have not been issued to {number(schedule.unbilled_count)}{' '}
                    eligible {number(schedule.unbilled_count) === 1 ? 'student' : 'students'}.
                    Review billing.
                  </small>
                </span>
                <ArrowRight size={18} />
              </Link>
            ))}
            {pending.length > 3 && (
              <Link className="text-link" href="/billing">
                Review all fee schedules →
              </Link>
            )}
            {!overdue.length && !missingEnrollment.length && !pending.length && (
              <p className="quiet-state">
                {status.charges
                  ? 'No overdue balances or pending scheduled bills for this term.'
                  : 'Your setup steps above show what to do next.'}
              </p>
            )}
          </div>
          {overdue.length > 0 && (
            <div className="priority-accounts">
              <h3>Largest overdue balances</h3>
              {overdue.slice(0, 3).map((student) => (
                <Link key={student.id} href={`/students/${student.id}?view=statement`}>
                  <span>
                    {String(student.first_name)} {String(student.last_name)}
                  </span>
                  <strong>{money(number(student.overdue), currency)}</strong>
                </Link>
              ))}
            </div>
          )}
        </Panel>
        <Panel
          title="Recent payments"
          description="Latest recorded payments in the selected term."
          action={
            <Link className="text-link" href="/payments">
              View all
            </Link>
          }
        >
          <div className="receipts-total">
            <span>Money received this term</span>
            <strong>{money(position.received, currency)}</strong>
            <small>May pay earlier terms or remain as student credit.</small>
          </div>
          {position.recent.length ? (
            <div className="recent-payments">
              {position.recent.map((payment) => (
                <Link key={payment.id} href={`/payments/${payment.id}`}>
                  <span>
                    <strong>
                      {String(payment.first_name)} {String(payment.last_name)}
                    </strong>
                    <small>
                      {receipt(payment.receipt_number)} · {dateLabel(String(payment.paid_on))}
                    </small>
                  </span>
                  <strong>{money(number(payment.amount), currency)}</strong>
                </Link>
              ))}
            </div>
          ) : (
            <Empty
              title="No payments recorded"
              description="Saved receipts will appear here after the school receives and records a payment."
            />
          )}
        </Panel>
      </div>
    </>
  );
}
