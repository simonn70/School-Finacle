import { StudentPicker } from '@/components/student-picker';
import { studentOption } from '@/lib/student-option';
import { scheduleRegister, chargeRegister } from '@/modules/school/registers';
import { pendingSchedules } from '@/modules/school/overview';
import { requireUser } from '@/server/auth';
import { schoolContext, studentBalances } from '@/modules/school/queries';
import { number } from '@/server/db';
import { money, dateLabel } from '@/lib/money';
import { PageHeading, Panel, Field, SelectOptions, Badge, Empty } from '@/components/ui';
import { ActionForm } from '@/components/action-form';
import { FeeNav, WorkflowPage, SavedNotice } from '@/components/workflows';
import { PeriodLink as Link } from '@/components/period-context';
import { scheduleAction, applyScheduleAction, chargeAction } from '@/app/actions';
export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{
    period?: string;
    task?: string;
    class?: string;
    student?: string;
    schedule?: string;
    saved?: string;
  }>;
}) {
  const search = await searchParams,
    user = await requireUser(),
    ctx = await schoolContext(search.period),
    currency = String(ctx.settings.currency),
    periodId = ctx.period?.id || '',
    canWrite = user.role !== 'VIEWER';
  const selectedClass = ctx.classes.find((c) => c.id === search.class);
  if (search.task === 'schedule' || search.task === 'charge') {
    await requireUser(['ADMIN', 'FINANCE']);
    if (!ctx.period || !ctx.classes.length)
      return (
        <Empty
          title="Complete academic setup first"
          description="Create an academic period and a class before defining fees."
          href="/academics"
          label="Open school setup"
        />
      );
    const schedule = search.task === 'schedule',
      students = schedule ? [] : await studentBalances(periodId);
    if (!schedule && !students.length)
      return <Empty title="Register a student first" href="/students/new" label="Add student" />;
    return (
      <WorkflowPage
        title={schedule ? 'Create a fee schedule' : 'Issue an individual charge'}
        description={
          schedule
            ? `Define a class fee for ${ctx.period.name}. Saving the schedule does not issue bills.`
            : `Add a student-specific fee for ${ctx.period.name}. Available credit is applied after saving.`
        }
        backHref="/billing"
        backLabel="Back to fees"
        note={
          schedule
            ? 'After saving, review the schedule and issue it to eligible students. Previously issued bills are skipped.'
            : undefined
        }
      >
        <ActionForm
          action={schedule ? scheduleAction : chargeAction}
          submitLabel={schedule ? 'Save schedule & continue' : 'Issue charge'}
          pendingLabel={schedule ? 'Saving schedule…' : 'Issuing charge…'}
          cancelHref="/billing"
        >
          <input type="hidden" name="periodId" value={periodId} />
          <p className="form-context">
            Academic period: <strong>{String(ctx.period.name)}</strong>
          </p>
          {schedule ? (
            <>
              <Field label="Fee name">
                <input name="name" required placeholder="e.g. Term tuition" maxLength={150} />
              </Field>
              <Field label="Class">
                <select name="classId" defaultValue={selectedClass?.id || ''} required>
                  <SelectOptions rows={ctx.classes} empty="Choose a class" />
                </select>
              </Field>
            </>
          ) : (
            <>
              <Field label="Student">
                <StudentPicker
                  students={students.map(studentOption)}
                  currency={currency}
                  name="studentId"
                  defaultValue={search.student || ''}
                />
              </Field>
              <Field label="Description">
                <input name="description" required placeholder="e.g. Transport" maxLength={150} />
              </Field>
            </>
          )}
          <div className="form-grid">
            <Field label={`Amount (${currency})`}>
              <input
                name="amount"
                inputMode="decimal"
                required
                placeholder="0.00"
                pattern="[0-9]+(\.[0-9]{1,2})?"
              />
            </Field>
            <Field label="Due date">
              <input name="dueOn" type="date" required />
            </Field>
          </div>
        </ActionForm>
      </WorkflowPage>
    );
  }
  const [allSchedules, allCharges, pending] = await Promise.all([
    scheduleRegister(periodId || null),
    chargeRegister(periodId || null),
    pendingSchedules(periodId),
  ]);
  const schedules = allSchedules.rows.filter(
      (s) => !selectedClass || s.class_id === selectedClass.id,
    ),
    charges = allCharges.rows.filter((c) => !selectedClass || c.class_id === selectedClass.id),
    saved =
      search.saved === 'schedule'
        ? allSchedules.rows.find((s) => s.id === search.schedule)
        : undefined;
  return (
    <>
      <PageHeading
        title="Fees"
        description="Define fees, issue student bills and follow up unpaid balances."
      >
        {canWrite && (
          <>
            <Link className="button" href="/billing?task=charge">
              Individual charge
            </Link>
            <Link
              className="button primary"
              href={
                selectedClass
                  ? `/billing?task=schedule&class=${selectedClass.id}`
                  : '/billing?task=schedule'
              }
            >
              Create fee schedule
            </Link>
          </>
        )}
      </PageHeading>
      <FeeNav />
      {saved && (
        <SavedNotice
          title="Fee schedule saved"
          description={`${saved.name} · ${saved.class_name} · ${money(number(saved.amount), currency)} per student. Review the schedule below and issue bills when enrollment is ready.`}
          dismissHref="/billing"
          actions={[
            {
              label: 'Review and issue bills',
              href: `/billing?class=${saved.class_id}#schedule-${saved.id}`,
            },
            { label: 'Add students to this class', href: `/students/new?class=${saved.class_id}` },
          ]}
        />
      )}
      {selectedClass && (
        <div className="context-strip">
          <span>
            Showing <strong>{String(selectedClass.name)}</strong> · {String(ctx.period?.name)}
          </span>
          <Link className="text-link" href="/billing">
            Show all classes
          </Link>
        </div>
      )}
      <Panel
        title="Class fee schedules"
        description="Step 1: save a schedule. Step 2: issue bills to enrolled students. Saving alone does not charge anyone."
      >
        {schedules.length ? (
          <div className="table-scroll" role="region" aria-label="Class fee schedules" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>Fee / class</th>
                  <th>Due date</th>
                  <th className="numeric">Per student</th>
                  <th>Billing progress</th>
                  <th>Next action</th>
                </tr>
              </thead>
              <tbody>
                {schedules.map((f) => {
                  const waiting = number(pending.find((p) => p.id === f.id)?.unbilled_count),
                    billed = number(f.billed_count);
                  return (
                    <tr
                      key={f.id}
                      id={`schedule-${f.id}`}
                      className={search.schedule === f.id ? 'highlight-row' : ''}
                    >
                      <td>
                        <strong>{String(f.name)}</strong>
                        <small className="cell-sub">{String(f.class_name)}</small>
                      </td>
                      <td>{dateLabel(String(f.due_on))}</td>
                      <td className="numeric">{money(number(f.amount), currency)}</td>
                      <td>
                        {billed} student{billed === 1 ? '' : 's'} billed
                        <small className="cell-sub">
                          {waiting
                            ? `${waiting} eligible student${waiting === 1 ? '' : 's'} still to bill`
                            : billed
                              ? 'No unissued bills for eligible students'
                              : 'No eligible students enrolled yet'}
                        </small>
                      </td>
                      <td>
                        {canWrite ? (
                          waiting > 0 ? (
                            <ActionForm
                              action={applyScheduleAction}
                              submitLabel={`Issue bills to ${waiting} student${waiting === 1 ? '' : 's'}`}
                              pendingLabel="Issuing bills…"
                              className="compact"
                              confirmation={{
                                title: 'Review class billing',
                                description:
                                  'This creates student charges. It does not record payments. Previously billed students are skipped.',
                                details: [
                                  { label: 'Fee', value: String(f.name) },
                                  { label: 'Class', value: String(f.class_name) },
                                  { label: 'Period', value: String(ctx.period?.name) },
                                  {
                                    label: 'Per student',
                                    value: money(number(f.amount), currency),
                                  },
                                  { label: 'Students', value: String(waiting) },
                                ],
                                confirmLabel: 'Issue bills',
                              }}
                            >
                              <input type="hidden" name="scheduleId" value={f.id} />
                            </ActionForm>
                          ) : billed ? (
                            <Badge tone="success">Up to date</Badge>
                          ) : (
                            <Link className="text-link" href={`/students/new?class=${f.class_id}`}>
                              Enroll students
                            </Link>
                          )
                        ) : (
                          <span className="muted">Read only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="No fee schedules for this term"
            description="Create a schedule for a class, then issue student bills."
            href={canWrite ? '/billing?task=schedule' : undefined}
            label="Create fee schedule"
          />
        )}
      </Panel>
      <Panel
        title="Issued charges"
        description="Latest 100 charges in the term. Adjustments and payments are reflected in these balances."
      >
        {charges.length ? (
          <div className="table-scroll" role="region" aria-label="Issued charges" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>Student / fee</th>
                  <th>Due date</th>
                  <th className="numeric">Fees billed</th>
                  <th className="numeric">Paid toward fees</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {charges.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link href={`/students/${c.student_id}?view=statement`}>
                        {String(c.first_name)} {String(c.last_name)}
                      </Link>
                      <small className="cell-sub">{String(c.description)}</small>
                    </td>
                    <td>{dateLabel(String(c.due_on))}</td>
                    <td className="numeric">{money(number(c.net_amount), currency)}</td>
                    <td className="numeric">{money(number(c.paid_amount), currency)}</td>
                    <td>
                      <Badge
                        tone={
                          number(c.net_amount) === number(c.paid_amount) ? 'success' : 'warning'
                        }
                      >
                        {number(c.net_amount) === number(c.paid_amount) ? 'Paid' : 'Outstanding'}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="quiet-state">
            No bills issued yet. Create a schedule above and issue it to enrolled students.
          </p>
        )}
      </Panel>
    </>
  );
}
