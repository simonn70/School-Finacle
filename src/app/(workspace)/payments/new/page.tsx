import { StudentPicker } from '@/components/student-picker';
import { studentOption } from '@/lib/student-option';
import { randomUUID } from 'node:crypto';
import { PeriodLink as Link } from '@/components/period-context';
import { requireFinance } from '@/server/auth';
import { schoolContext, studentBalances } from '@/modules/school/queries';
import { PageHeading, Panel, Field, SelectOptions, Empty } from '@/components/ui';
import { ActionForm } from '@/components/action-form';
import { paymentAction } from '@/app/actions';
export default async function NewPayment({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; student?: string }>;
}) {
  await requireFinance();
  const search = await searchParams,
    ctx = await schoolContext(search.period);
  if (!ctx.period) return <Empty title="Create an academic period first" href="/academics" />;
  const students = await studentBalances(String(ctx.period.id));
  if (!students.length)
    return <Empty title="Add a student first" href="/students/new" label="Add student" />;
  return (
    <>
      <PageHeading
        title="Record a payment"
        description="Record received fees, apply them to outstanding charges and issue a receipt."
      >
        <Link href="/payments" className="button">
          Back to payments
        </Link>
      </PageHeading>
      <div className="payment-layout">
        <Panel
          title="Payment details"
          description="A receipt is issued only after the payment has been saved successfully."
        >
          <ActionForm
            action={paymentAction}
            submitLabel="Post payment & issue receipt"
            pendingLabel="Recording payment…"
            cancelHref="/payments"
          >
            <input type="hidden" name="idempotencyKey" value={randomUUID()} />
            <Field label="Student">
              <StudentPicker
                key={String(ctx.period?.id)}
                name="studentId"
                students={students.map(studentOption)}
                currency={String(ctx.settings.currency)}
                defaultValue={search.student || ''}
              />
            </Field>
            <div className="form-grid">
              <Field label={`Amount received (${ctx.settings.currency})`}>
                <input
                  name="amount"
                  inputMode="decimal"
                  placeholder="0.00"
                  required
                  pattern="[0-9]+(\.[0-9]{1,2})?"
                />
              </Field>
              <Field label="Payment date">
                <input
                  name="paidOn"
                  type="date"
                  required
                  max={new Date().toISOString().slice(0, 10)}
                  defaultValue={new Date().toISOString().slice(0, 10)}
                />
              </Field>
              <Field label="Payment method">
                <select name="method">
                  <option value="CASH">Cash</option>
                  <option value="BANK">Bank transfer / deposit</option>
                  <option value="MOBILE_MONEY">Mobile money</option>
                </select>
              </Field>
              <Field label="Collection period">
                <select name="periodId" defaultValue={String(ctx.period.id)}>
                  <SelectOptions rows={ctx.periods} />
                </select>
              </Field>
            </div>
            <Field
              label="Bank / mobile money reference"
              hint="Required for bank and mobile money payments. Optional for cash."
            >
              <input
                name="reference"
                maxLength={250}
                placeholder="Transaction ID or bank reference"
              />
            </Field>
          </ActionForm>
        </Panel>
        <Panel title="How payments are applied">
          <div className="explanation">
            <span className="step">1</span>
            <div>
              <strong>Oldest dues first</strong>
              <p>Payments settle open charges in due-date order, including previous periods.</p>
            </div>
          </div>
          <div className="explanation">
            <span className="step">2</span>
            <div>
              <strong>Credit stays with the student</strong>
              <p>
                Any excess remains as available credit and is applied when new charges are issued.
              </p>
            </div>
          </div>
          <div className="explanation">
            <span className="step">3</span>
            <div>
              <strong>Every correction is traceable</strong>
              <p>
                An administrator can reverse an incorrect payment with a reason. The original
                receipt remains visible.
              </p>
            </div>
          </div>
          <p className="alert neutral">
            Record a payment after confirming that the school has received the funds.
          </p>
        </Panel>
      </div>
    </>
  );
}
