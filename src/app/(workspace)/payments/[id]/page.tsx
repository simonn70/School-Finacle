import { SavedNotice } from '@/components/workflows';
import { paymentReceipt, receiptAllocations } from '@/modules/school/registers';
import { notFound } from 'next/navigation';
import { PeriodLink as Link } from '@/components/period-context';
import { requireUser } from '@/server/auth';
import { number } from '@/server/db';
import { schoolContext } from '@/modules/school/queries';
import { id as uuid } from '@/lib/validation';
import { money, dateLabel, receipt } from '@/lib/money';
import { DisclosurePanel, PageHeading, Badge, Field } from '@/components/ui';
import { ActionForm, PrintButton } from '@/components/action-form';
import { reversePaymentAction } from '@/app/actions';
export default async function ReceiptPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const search = await searchParams;
  const user = await requireUser(),
    { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const p = await paymentReceipt(id);
  if (!p) notFound();
  const ctx = await schoolContext(),
    currency = String(ctx.settings.currency),
    allocations = (await receiptAllocations(id)).rows;
  return (
    <>
      <PageHeading title={receipt(p.receipt_number)} description="Official school payment record">
        <Link className="button" href={`/students/${p.student_id}?view=statement`}>
          Student statement
        </Link>
        <PrintButton />
      </PageHeading>
      {search.created === '1' && p.status === 'POSTED' && (
        <SavedNotice
          title="Payment recorded"
          description={`${money(number(p.amount), currency)} received for ${p.first_name} ${p.last_name}. The receipt is saved and balances have been updated.`}
          dismissHref={`/payments/${id}`}
          actions={[
            { label: 'View student statement', href: `/students/${p.student_id}?view=statement` },
            { label: 'Record another payment', href: '/payments/new' },
          ]}
        />
      )}
      <section className="card receipt-sheet">
        <div className="receipt-header">
          <div>
            <div className="brand">
              <span className="brand-icon">S</span>
              {String(ctx.settings.school_name)}
            </div>
            <p className="muted">Payment receipt</p>
          </div>
          <div>
            <Badge tone={p.status === 'POSTED' ? 'success' : 'danger'}>{String(p.status)}</Badge>
            <h2>{receipt(p.receipt_number)}</h2>
            <p className="muted">{dateLabel(String(p.paid_on))}</p>
          </div>
        </div>
        <div className="receipt-parties">
          <div>
            <small>RECEIVED FOR</small>
            <h2>
              {String(p.first_name)} {String(p.last_name)}
            </h2>
            <p>{String(p.admission_number)}</p>
          </div>
          <div>
            <small>COLLECTION PERIOD</small>
            <strong>{String(p.period_name)}</strong>
            <p>Received by {String(p.received_by)}</p>
          </div>
        </div>
        <div className="receipt-amount">
          <small>Amount received</small>
          <strong>{money(number(p.amount), currency)}</strong>
          <span>
            {String(p.method).replace('_', ' ')} · {String(p.reference || 'Cash payment')}
          </span>
        </div>
        {p.status === 'REVERSED' && (
          <p className="alert error">
            Reversed on {dateLabel(String(p.reversed_at))}: {String(p.reversal_reason)}. This
            receipt no longer settles any fees.
          </p>
        )}
        <h3>{p.status === 'REVERSED' ? 'Original allocation (reversed)' : 'Applied to fees'}</h3>
        <div
          className="table-scroll"
          tabIndex={0}
          role="region"
          aria-label="Scrollable records; scroll horizontally to see all columns"
        >
          <table>
            <thead>
              <tr>
                <th>Charge / academic period</th>
                <th className="numeric">Amount allocated</th>
              </tr>
            </thead>
            <tbody>
              {allocations.map((a, i) => (
                <tr key={i}>
                  <td>
                    {String(a.description)}
                    <small className="cell-sub">{String(a.period_name)}</small>
                  </td>
                  <td className="numeric">{money(number(a.amount), currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="receipt-credit">
          <span>
            {p.status === 'POSTED'
              ? 'Credit remaining from this payment'
              : 'Reversed payment amount'}
          </span>
          <strong>
            {money(
              p.status === 'POSTED'
                ? number(p.amount) - number(p.allocated_amount)
                : number(p.amount),
              currency,
            )}
          </strong>
        </div>
        <p className="form-hint">
          Receipt generated by SchoolLedger. Allocation may include earlier academic periods. Keep
          this receipt for your records.
        </p>
      </section>
      {user.role === 'ADMIN' && p.status === 'POSTED' && (
        <DisclosurePanel
          title="Correct this payment"
          className="no-print"
          description="Use only to correct an incorrect entry. This records a reversal; it does not send money or issue a bank refund."
        >
          <div className="no-print">
            <ActionForm
              action={reversePaymentAction}
              submitLabel="Review payment reversal"
              variant="danger"
              confirmation={{
                title: 'Confirm payment reversal',
                description:
                  'This removes this payment from fee settlement and recalculates balances. The original receipt stays in the audit history. No money is refunded.',
                details: [
                  { label: 'Receipt', value: receipt(p.receipt_number) },
                  {
                    label: 'Student',
                    value: `${p.first_name} ${p.last_name} · ${p.admission_number}`,
                  },
                  { label: 'Amount', value: money(number(p.amount), currency) },
                ],
                confirmLabel: 'Confirm reversal',
              }}
            >
              <input type="hidden" name="paymentId" value={id} />
              <Field label="Reason for reversal">
                <input
                  name="reason"
                  minLength={5}
                  maxLength={150}
                  required
                  placeholder="Explain why this payment is incorrect"
                />
              </Field>
            </ActionForm>
          </div>
        </DisclosurePanel>
      )}
    </>
  );
}
