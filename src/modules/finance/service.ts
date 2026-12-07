import { randomUUID } from 'node:crypto';
import { db, number, type Store } from '@/server/db';
import { chargeBalances, paymentBalances } from '@/server/db/balances';
import { audit } from '@/server/audit';
import { toMinor, isoDate } from '@/lib/money';
import { paymentSchema, id as uuid, date, text } from '@/lib/validation';

export class DomainError extends Error {
  constructor(
    message: string,
    public field?: string,
  ) {
    super(message);
  }
}
// A real write creates a conflict between concurrent transactions for this student.
// MongoDB retries the losing transaction against a fresh snapshot before allocating.
async function lockStudent(tx: Store, studentId: string) {
  if (!(await tx.update('students', { id: studentId }, { $inc: { finance_version: 1 } })))
    throw new DomainError('Student not found.');
}
export async function reconcile(tx: Store, studentId: string) {
  const charges = await chargeBalances({ student_id: studentId }, tx, [
    { $match: { $expr: { $gt: ['$net_amount', '$paid_amount'] } } },
    { $sort: { due_on: 1, created_at: 1, id: 1 } },
  ]);
  const payments = await paymentBalances({ student_id: studentId, status: 'POSTED' }, tx, [
    { $match: { $expr: { $gt: ['$amount', '$allocated_amount'] } } },
    { $sort: { paid_on: 1, created_at: 1, id: 1 } },
  ]);
  for (const payment of payments) {
    let available = number(payment.amount) - number(payment.allocated_amount);
    for (const charge of charges) {
      const outstanding = number(charge.net_amount) - number(charge.paid_amount);
      const allocation = Math.min(available, outstanding);
      if (allocation <= 0) continue;
      const previous = await tx.findOne('allocations', {
        payment_id: payment.id,
        charge_id: charge.id,
      });
      if (previous)
        await tx.update('allocations', { id: previous.id }, { $inc: { amount: allocation } });
      else
        await tx.insert('allocations', {
          payment_id: payment.id,
          charge_id: charge.id,
          amount: allocation,
        });
      available -= allocation;
      charge.paid_amount = number(charge.paid_amount) + allocation;
      if (!available) break;
    }
  }
}
export async function postPayment(actor: string, input: unknown) {
  const data = paymentSchema.parse(input);
  const amount = toMinor(data.amount);
  if (data.paidOn > new Date().toISOString().slice(0, 10))
    throw new DomainError('Payment dates cannot be in the future.', 'paidOn');
  return db().transaction(async (tx) => {
    await lockStudent(tx, data.studentId);
    const duplicate = await tx.findOne('payments', { idempotency_key: data.idempotencyKey });
    if (duplicate) {
      if (
        duplicate.student_id !== data.studentId ||
        number(duplicate.amount) !== amount ||
        duplicate.method !== data.method ||
        duplicate.period_id !== data.periodId ||
        duplicate.reference !== data.reference ||
        isoDate(duplicate.paid_on) !== data.paidOn
      )
        throw new DomainError('This payment request has already been used with different details.');
      return duplicate;
    }
    const period = await tx.findOne('periods', { id: data.periodId });
    if (!period) throw new DomainError('Academic period not found.', 'periodId');
    if (data.paidOn < isoDate(period.starts_on) || data.paidOn > isoDate(period.ends_on))
      throw new DomainError(
        'The payment date must fall within its collection period. Choose the period when the school received the funds.',
        'paidOn',
      );
    const counter = await tx.update('counters', { id: 'receipts' }, { $inc: { value: 1 } });
    if (!counter) throw new Error('Run npm run db:migrate before recording payments.');
    const payment = await tx.insert('payments', {
      student_id: data.studentId,
      period_id: data.periodId,
      receipt_number: number(counter.value),
      amount,
      method: data.method,
      reference: data.reference,
      paid_on: data.paidOn,
      idempotency_key: data.idempotencyKey,
      created_by: actor,
    });
    await reconcile(tx, data.studentId);
    await audit(tx, actor, 'PAYMENT_POSTED', 'payment', payment.id, {
      amount,
      method: data.method,
      studentId: data.studentId,
    });
    return payment;
  });
}
export async function issueCharge(
  actor: string,
  data: { studentId: string; periodId: string; description: string; amount: string; dueOn: string },
) {
  uuid.parse(data.studentId);
  uuid.parse(data.periodId);
  date.parse(data.dueOn);
  text.parse(data.description);
  const amount = toMinor(data.amount);
  return db().transaction(async (tx) => {
    await lockStudent(tx, data.studentId);
    const enrollment = await tx.findOne('enrollments', {
      student_id: data.studentId,
      period_id: data.periodId,
    });
    if (!enrollment)
      throw new DomainError('Enroll this student in the selected academic period before billing.');
    const charge = await tx.insert('charges', {
      student_id: data.studentId,
      period_id: data.periodId,
      class_id: enrollment.class_id,
      description: data.description,
      amount,
      due_on: data.dueOn,
      created_by: actor,
    });
    await reconcile(tx, data.studentId);
    await audit(tx, actor, 'CHARGE_ISSUED', 'charge', charge.id, {
      amount,
      studentId: data.studentId,
    });
    return charge.id;
  });
}
export async function reversePayment(actor: string, paymentId: string, reason: string) {
  text.min(5).parse(reason);
  return db().transaction(async (tx) => {
    const payment = await tx.findOne('payments', { id: paymentId });
    if (!payment) throw new DomainError('Payment not found.');
    await lockStudent(tx, String(payment.student_id));
    const result = await tx.update(
      'payments',
      { id: paymentId, status: 'POSTED' },
      {
        $set: {
          status: 'REVERSED',
          reversal_reason: reason,
          reversed_by: actor,
          reversed_at: new Date().toISOString(),
        },
      },
    );
    if (!result) throw new DomainError('This payment has already been reversed.');
    await reconcile(tx, String(payment.student_id));
    await audit(tx, actor, 'PAYMENT_REVERSED', 'payment', paymentId, { reason });
  });
}
export async function adjustCharge(
  actor: string,
  chargeId: string,
  amount: number,
  reason: string,
) {
  if (!Number.isSafeInteger(amount) || !amount || Math.abs(amount) > 1_000_000_000_000)
    throw new DomainError('Enter a valid adjustment amount.');
  text.min(5).parse(reason);
  return db().transaction(async (tx) => {
    const charge = await tx.findOne('charges', { id: chargeId });
    if (!charge) throw new DomainError('Charge not found.');
    await lockStudent(tx, String(charge.student_id));
    const [balance] = await chargeBalances({ id: chargeId }, tx);
    if (number(balance.net_amount) + amount < number(balance.paid_amount))
      throw new DomainError(
        'This discount would reduce the charge below its allocated payments. Reverse the affected payment first.',
      );
    await tx.insert('adjustments', { charge_id: chargeId, amount, reason, created_by: actor });
    await reconcile(tx, String(charge.student_id));
    await audit(tx, actor, 'CHARGE_ADJUSTED', 'charge', chargeId, { amount, reason });
  });
}
export async function applySchedule(actor: string, scheduleId: string) {
  // Each student gets a bounded transaction, avoiding Atlas transaction timeouts for a whole class.
  // A retry skips committed charges using the unique student/schedule index.
  const schedule = await db().findOne('fee_schedules', { id: scheduleId });
  if (!schedule) throw new DomainError('Fee schedule not found.');
  const enrollments = await db().find(
    'enrollments',
    { class_id: schedule.class_id, period_id: schedule.period_id },
    { sort: { student_id: 1 } },
  );
  let count = 0;
  for (const enrollment of enrollments) {
    count += await db().transaction(async (tx) => {
      const studentId = String(enrollment.student_id);
      await lockStudent(tx, studentId);
      const student = await tx.findOne('students', { id: studentId, status: 'ACTIVE' });
      const currentEnrollment = await tx.findOne('enrollments', {
        id: enrollment.id,
        class_id: schedule.class_id,
        period_id: schedule.period_id,
      });
      if (
        !student ||
        !currentEnrollment ||
        (await tx.findOne('charges', { student_id: studentId, schedule_id: scheduleId }))
      )
        return 0;
      const charge = await tx.insert('charges', {
        id: randomUUID(),
        student_id: studentId,
        period_id: schedule.period_id,
        class_id: schedule.class_id,
        schedule_id: scheduleId,
        description: schedule.name,
        amount: schedule.amount,
        due_on: schedule.due_on,
        created_by: actor,
      });
      await reconcile(tx, studentId);
      await audit(tx, actor, 'SCHEDULE_APPLIED', 'fee_schedule', scheduleId, {
        studentsBilled: 1,
        studentId,
        chargeId: charge.id,
      });
      return 1;
    });
  }
  return count;
}
