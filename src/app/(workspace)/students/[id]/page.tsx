import { SavedNotice } from '@/components/workflows';
import { notFound } from 'next/navigation';
import { PeriodLink as Link } from '@/components/period-context';
import { requireUser } from '@/server/auth';
import { studentDetail, schoolContext } from '@/modules/school/queries';
import { money, dateLabel, isoDate, receipt } from '@/lib/money';
import { number } from '@/server/db';
import { id as uuid } from '@/lib/validation';
import { DisclosurePanel, PageHeading, Panel, Field, SelectOptions, Badge } from '@/components/ui';
import { ActionForm, PrintButton } from '@/components/action-form';
import {
  updateStudentAction,
  enrollAction,
  linkGuardianAction,
  adjustmentAction,
} from '@/app/actions';
export default async function StudentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string; period?: string; created?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const search = await searchParams;
  const view = ['statement', 'payments', 'details'].includes(search.view || '')
    ? search.view
    : 'overview';
  if (!uuid.safeParse(id).success) notFound();
  const [detail, ctx] = await Promise.all([studentDetail(id), schoolContext(search.period)]);
  if (!detail) notFound();
  const { student: s } = detail,
    currency = String(ctx.settings.currency);
  const selectedEnrollment = detail.enrollments.find((e) => e.period_id === ctx.period?.id);
  const periodBalances = ctx.periods
    .map((period) => {
      const charges = detail.charges.filter((c) => c.period_id === period.id);
      const billed = charges.reduce((sum, c) => sum + number(c.net_amount), 0);
      const paid = charges.reduce((sum, c) => sum + number(c.paid_amount), 0);
      return { period, billed, paid, outstanding: billed - paid };
    })
    .filter((row) => row.billed || row.paid);
  const earlierOwed = periodBalances
    .filter((row) => ctx.period && String(row.period.starts_on) < String(ctx.period.starts_on))
    .reduce((sum, row) => sum + row.outstanding, 0);
  const currentOwed =
    periodBalances.find((row) => row.period.id === ctx.period?.id)?.outstanding || 0;
  const billed = detail.charges.reduce((sum, c) => sum + number(c.net_amount), 0),
    paid = detail.charges.reduce((sum, c) => sum + number(c.paid_amount), 0),
    credit = detail.payments
      .filter((p) => p.status === 'POSTED')
      .reduce((sum, p) => sum + number(p.amount) - number(p.allocated_amount), 0);
  return (
    <>
      <PageHeading
        title={`${s.first_name} ${s.last_name}`}
        description={`${s.admission_number} · ${selectedEnrollment?.class_name || 'Not enrolled in selected period'} · ${s.status}`}
      >
        <PrintButton />
        {user.role !== 'VIEWER' && (
          <Link className="button primary" href={`/payments/new?student=${id}`}>
            Record payment
          </Link>
        )}
      </PageHeading>
      {search.created === '1' && (
        <SavedNotice
          title="Student registered"
          description={`${s.first_name} ${s.last_name} is enrolled in ${detail.enrollments.find((e) => e.period_id === ctx.period?.id)?.class_name || 'their class'}. No fees have been issued automatically.`}
          dismissHref={`/students/${id}`}
          actions={[
            {
              label: 'Add another student to this class',
              href: `/students/new?class=${detail.enrollments.find((e) => e.period_id === ctx.period?.id)?.class_id || ''}`,
            },
            {
              label: 'Set class fees',
              href: `/billing?task=schedule&class=${detail.enrollments.find((e) => e.period_id === ctx.period?.id)?.class_id || ''}`,
            },
            { label: 'View students', href: '/students' },
          ]}
        />
      )}
      <div className="summary-grid">
        <div className="card summary">
          <small>Net billed · all periods</small>
          <strong>{money(billed, currency)}</strong>
        </div>
        <div className="card summary">
          <small>Paid toward fees · all periods</small>
          <strong>{money(paid, currency)}</strong>
        </div>
        <div className="card summary">
          <small>Outstanding balance</small>
          <strong>{money(billed - paid, currency)}</strong>
        </div>
        <div className="card summary">
          <small>Available credit</small>
          <strong>{money(credit, currency)}</strong>
        </div>
      </div>
      <p className="scope-note">
        Financial totals and statements cover all academic periods. New payments and enrollments use
        the selected academic period.
      </p>
      {ctx.period && (
        <p className="alert neutral">
          {String(ctx.period.name)}: {money(earlierOwed, currency)} owed from earlier periods +{' '}
          {money(currentOwed, currency)} owed for this period ={' '}
          {money(earlierOwed + currentOwed, currency)} total through this period. Balances reflect
          payments posted so far.
        </p>
      )}
      {user.role !== 'VIEWER' && !selectedEnrollment && s.status === 'ACTIVE' && (
        <p className="alert neutral">
          This student needs enrollment in the selected period.{' '}
          <Link href={`/students/${id}?view=details#enrollment`}>Enroll this student</Link> or{' '}
          <Link href="/students/enroll">enroll a class of existing students</Link>.
        </p>
      )}
      <nav className="profile-tabs no-print" aria-label="Student sections">
        {[
          ['overview', 'Overview'],
          ['statement', 'Statement'],
          ['payments', 'Payments'],
          ['details', 'Details & enrollment'],
        ].map(([key, label]) => (
          <Link
            key={key}
            className={view === key ? 'profile-tab active' : 'profile-tab'}
            href={`/students/${id}?view=${key}`}
            aria-current={view === key ? 'page' : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
      <section
        className="profile-section"
        aria-label="Student overview"
        hidden={view !== 'overview'}
      >
        <div className="two-columns">
          <Panel title="Student details">
            <dl className="detail-list">
              <div>
                <dt>Admission number</dt>
                <dd>{String(s.admission_number)}</dd>
              </div>
              <div>
                <dt>Date of birth</dt>
                <dd>{s.date_of_birth ? dateLabel(String(s.date_of_birth)) : 'Not provided'}</dd>
              </div>
              <div>
                <dt>Gender</dt>
                <dd>{String(s.gender).replace('_', ' ').toLowerCase()}</dd>
              </div>
              <div>
                <dt>Address</dt>
                <dd>{String(s.address || 'Not provided')}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>
                  <Badge>{String(s.status)}</Badge>
                </dd>
              </div>
            </dl>
          </Panel>
          <Panel title="Guardians">
            {detail.guardians.map((g) => (
              <div className="guardian-item" key={String(g.id)}>
                <div className="row">
                  <strong>{String(g.name)}</strong>
                  <Badge tone={g.is_primary ? 'success' : 'neutral'}>
                    {g.is_primary ? 'Primary contact' : String(g.relationship)}
                  </Badge>
                </div>
                <p>
                  {String(g.relationship)} · {String(g.phone)}
                </p>
                {Boolean(g.email) && <small>{String(g.email)}</small>}
              </div>
            ))}
          </Panel>
        </div>
      </section>
      <section
        className="profile-section"
        aria-label="Student statement"
        hidden={view !== 'statement'}
      >
        <Panel
          title="Balances by academic period"
          description="Each debt remains linked to its original term. Payments received in a later term can settle these charges."
        >
          <div
            className="table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Balances by academic period"
          >
            <table>
              <thead>
                <tr>
                  <th>Academic period</th>
                  <th className="numeric">Net billed</th>
                  <th className="numeric">Paid toward fees</th>
                  <th className="numeric">Still owed</th>
                </tr>
              </thead>
              <tbody>
                {periodBalances.map((row) => (
                  <tr key={row.period.id}>
                    <td>{String(row.period.name)}</td>
                    <td className="numeric">{money(row.billed, currency)}</td>
                    <td className="numeric">{money(row.paid, currency)}</td>
                    <td className="numeric">{money(row.outstanding, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel
          title="Fee statement"
          description="All academic periods · charge amounts include approved adjustments."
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
                  <th>Charge / period</th>
                  <th>Due date</th>
                  <th className="numeric">Net billed</th>
                  <th className="numeric">Paid toward fees</th>
                  <th className="numeric">Outstanding</th>
                </tr>
              </thead>
              <tbody>
                {detail.charges.map((c) => (
                  <tr key={String(c.id)}>
                    <td>
                      <strong>{String(c.description)}</strong>
                      <small className="cell-sub">{String(c.period_name)}</small>
                    </td>
                    <td>{dateLabel(String(c.due_on))}</td>
                    <td className="numeric">{money(number(c.net_amount), currency)}</td>
                    <td className="numeric">{money(number(c.paid_amount), currency)}</td>
                    <td className="numeric">
                      {money(number(c.net_amount) - number(c.paid_amount), currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!detail.charges.length && <p className="form-hint">No charges issued yet.</p>}
        </Panel>
        {detail.adjustments.length > 0 && (
          <Panel title="Adjustments">
            <div
              className="table-scroll"
              tabIndex={0}
              role="region"
              aria-label="Scrollable records; scroll horizontally to see all columns"
            >
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Charge</th>
                    <th>Reason</th>
                    <th className="numeric">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.adjustments.map((a) => (
                    <tr key={String(a.id)}>
                      <td>{dateLabel(String(a.created_at))}</td>
                      <td>{String(a.description)}</td>
                      <td>{String(a.reason)}</td>
                      <td className="numeric">{money(number(a.amount), currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )}
        {user.role === 'ADMIN' && detail.charges.length > 0 && (
          <div className="no-print">
            <DisclosurePanel
              title="Post a billing adjustment"
              description="Discounts cannot reduce a charge below payments already allocated to it."
            >
              <ActionForm action={adjustmentAction} submitLabel="Post adjustment" resetOnSuccess>
                <div className="form-grid">
                  <Field label="Charge">
                    <select name="chargeId">
                      {detail.charges.map((c) => (
                        <option key={String(c.id)} value={String(c.id)}>
                          {String(c.description)} · {String(c.period_name)} ·{' '}
                          {money(number(c.net_amount), currency)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Type">
                    <select name="direction">
                      <option value="DISCOUNT">Discount / scholarship</option>
                      <option value="ADDITIONAL">Additional charge</option>
                    </select>
                  </Field>
                  <Field label={`Amount (${currency})`}>
                    <input
                      name="amount"
                      inputMode="decimal"
                      required
                      pattern="[0-9]+(\.[0-9]{1,2})?"
                    />
                  </Field>
                  <Field label="Reason">
                    <input name="reason" minLength={5} maxLength={150} required />
                  </Field>
                </div>
              </ActionForm>
            </DisclosurePanel>
          </div>
        )}{' '}
      </section>
      <section
        className="profile-section"
        aria-label="Student payments"
        hidden={view !== 'payments'}
      >
        <Panel
          title="Payment history"
          description="Original payment records remain visible after a reversal."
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
                  <th>Received</th>
                  <th>Method</th>
                  <th className="numeric">Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {detail.payments.map((p) => (
                  <tr key={String(p.id)}>
                    <td>
                      <Link href={`/payments/${p.id}`}>{receipt(p.receipt_number)}</Link>
                    </td>
                    <td>{dateLabel(String(p.paid_on))}</td>
                    <td>{String(p.method).replace('_', ' ')}</td>
                    <td className="numeric">{money(number(p.amount), currency)}</td>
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
        </Panel>
      </section>
      <section
        className="profile-section"
        aria-label="Student details and enrollment"
        hidden={view !== 'details'}
      >
        <Panel title="Enrollment history">
          <div
            className="table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Scrollable records; scroll horizontally to see all columns"
          >
            <table>
              <thead>
                <tr>
                  <th>Academic period</th>
                  <th>Class</th>
                  <th>Class teacher</th>
                </tr>
              </thead>
              <tbody>
                {detail.enrollments.map((e) => (
                  <tr key={String(e.id)}>
                    <td>{String(e.period_name)}</td>
                    <td>{String(e.class_name)}</td>
                    <td>{String(e.teacher_name || 'Not assigned')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        {user.role !== 'VIEWER' && (
          <div className="no-print">
            <details className="card edit-section">
              <summary>Edit student details</summary>
              <ActionForm action={updateStudentAction}>
                <input type="hidden" name="studentId" value={id} />
                <div className="form-grid">
                  <Field label="First name">
                    <input name="firstName" defaultValue={String(s.first_name)} required />
                  </Field>
                  <Field label="Last name">
                    <input name="lastName" defaultValue={String(s.last_name)} required />
                  </Field>
                  <Field label="Admission number">
                    <input
                      name="admissionNumber"
                      defaultValue={String(s.admission_number)}
                      required
                    />
                  </Field>
                  <Field label="Date of birth">
                    <input
                      name="dateOfBirth"
                      type="date"
                      defaultValue={s.date_of_birth ? isoDate(s.date_of_birth) : ''}
                    />
                  </Field>
                  <Field label="Gender">
                    <select name="gender" defaultValue={String(s.gender)}>
                      <option value="NOT_SPECIFIED">Not specified</option>
                      <option value="FEMALE">Female</option>
                      <option value="MALE">Male</option>
                    </select>
                  </Field>
                  <Field label="Status">
                    <select name="status" defaultValue={String(s.status)}>
                      <option>ACTIVE</option>
                      <option>INACTIVE</option>
                      <option>GRADUATED</option>
                    </select>
                  </Field>
                  <Field label="Address">
                    <input name="address" defaultValue={String(s.address)} />
                  </Field>
                </div>
              </ActionForm>
            </details>
            <div className="two-columns" id="enrollment">
              <DisclosurePanel
                title="Enroll existing student"
                open={!selectedEnrollment}
                description="One class per academic period. Historical bills remain unchanged."
              >
                <ActionForm action={enrollAction} submitLabel="Add enrollment">
                  <input type="hidden" name="studentId" value={id} />
                  <Field label="Academic period">
                    <select name="periodId" defaultValue={String(ctx.period?.id || '')}>
                      <SelectOptions rows={ctx.periods} />
                    </select>
                  </Field>
                  <Field label="Class">
                    <select name="classId">
                      <SelectOptions rows={ctx.classes} />
                    </select>
                  </Field>
                </ActionForm>
              </DisclosurePanel>
              <DisclosurePanel title="Link another guardian">
                <ActionForm action={linkGuardianAction} submitLabel="Link guardian">
                  <input type="hidden" name="studentId" value={id} />
                  <Field label="Guardian">
                    <select name="guardianId">
                      <SelectOptions rows={ctx.guardians} />
                    </select>
                  </Field>
                  <Field label="Relationship">
                    <input name="relationship" required placeholder="Parent, uncle, aunt…" />
                  </Field>
                </ActionForm>
              </DisclosurePanel>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
