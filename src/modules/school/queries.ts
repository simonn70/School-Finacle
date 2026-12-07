import 'server-only';
import { cookies } from 'next/headers';
import { PERIOD_COOKIE } from '@/lib/period';
import { db } from '@/server/db';
import {
  chargeBalancePipeline,
  chargeBalances,
  paymentBalancePipeline,
  paymentBalances,
} from '@/server/db/balances';
import { join } from '@/server/db/joins';
import { requireUser } from '@/server/auth';
export async function schoolContext(periodId?: string) {
  await requireUser();
  const [settings, periods, classes, teachers, guardians] = await Promise.all([
    db().findOne('settings', { id: '1' }),
    db().find('periods', {}, { sort: { starts_on: -1 } }),
    db().aggregate('classes', [
      ...join('teachers', 'teacher_id', { teacher_name: 'name' }, true),
      { $sort: { name: 1 } },
    ]),
    db().find('teachers', {}, { sort: { name: 1 } }),
    db().find('guardians', {}, { sort: { name: 1 } }),
  ]);
  if (!settings) throw new Error('Database setup is incomplete. Run npm run setup.');
  const savedPeriod = (await cookies()).get(PERIOD_COOKIE)?.value;
  const today = new Date().toISOString().slice(0, 10);
  const period =
    periods.find((p) => p.id === periodId) ??
    periods.find((p) => p.id === savedPeriod) ??
    periods.find((p) => String(p.starts_on) <= today && String(p.ends_on) >= today) ??
    periods[0];
  return { settings, periods, period, classes, teachers, guardians };
}
export async function studentBalances(periodId: string) {
  await requireUser();
  const today = new Date().toISOString().slice(0, 10);
  return db().aggregate('students', [
    {
      $lookup: {
        from: 'enrollments',
        let: { student: '$id' },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [{ $eq: ['$student_id', '$$student'] }, { $eq: ['$period_id', periodId] }],
              },
            },
          },
        ],
        as: '_enrollment',
      },
    },
    { $set: { class_id: { $arrayElemAt: ['$_enrollment.class_id', 0] } } },
    ...join('classes', 'class_id', { class_name: 'name', teacher_id: 'teacher_id' }, true),
    ...join('teachers', 'teacher_id', { teacher_name: 'name' }, true),
    {
      $lookup: {
        from: 'student_guardians',
        let: { student: '$id' },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [{ $eq: ['$student_id', '$$student'] }, { $eq: ['$is_primary', true] }],
              },
            },
          },
        ],
        as: '_links',
      },
    },
    { $set: { guardian_id: { $arrayElemAt: ['$_links.guardian_id', 0] } } },
    ...join('guardians', 'guardian_id', { guardian_name: 'name', guardian_phone: 'phone' }, true),
    {
      $lookup: {
        from: 'charges',
        let: { student: '$id' },
        pipeline: [
          { $match: { period_id: periodId, $expr: { $eq: ['$student_id', '$$student'] } } },
          ...chargeBalancePipeline,
          {
            $group: {
              _id: null,
              billed: { $sum: '$net_amount' },
              paid: { $sum: '$paid_amount' },
              overdue: {
                $sum: {
                  $cond: [
                    { $lt: ['$due_on', today] },
                    { $subtract: ['$net_amount', '$paid_amount'] },
                    0,
                  ],
                },
              },
            },
          },
        ],
        as: '_balances',
      },
    },
    {
      $lookup: {
        from: 'payments',
        let: { student: '$id' },
        pipeline: [
          { $match: { status: 'POSTED', $expr: { $eq: ['$student_id', '$$student'] } } },
          ...paymentBalancePipeline,
          {
            $group: {
              _id: null,
              credit: { $sum: { $subtract: ['$amount', '$allocated_amount'] } },
            },
          },
        ],
        as: '_credits',
      },
    },
    {
      $set: {
        billed: { $ifNull: [{ $arrayElemAt: ['$_balances.billed', 0] }, 0] },
        paid: { $ifNull: [{ $arrayElemAt: ['$_balances.paid', 0] }, 0] },
        overdue: { $ifNull: [{ $arrayElemAt: ['$_balances.overdue', 0] }, 0] },
        credit: { $ifNull: [{ $arrayElemAt: ['$_credits.credit', 0] }, 0] },
      },
    },
    { $unset: ['_enrollment', '_links', '_balances', '_credits', 'teacher_id'] },
    { $sort: { last_name: 1, first_name: 1 } },
  ]);
}
export async function financeDashboard(periodId: string) {
  await requireUser();
  const today = new Date().toISOString().slice(0, 10);
  const [summaries, totals, methods, trend, classSummary] = await Promise.all([
    chargeBalances({ period_id: periodId }, db(), [
      {
        $group: {
          _id: null,
          billed: { $sum: '$net_amount' },
          settled: { $sum: '$paid_amount' },
          overdue: {
            $sum: {
              $cond: [
                { $lt: ['$due_on', today] },
                { $subtract: ['$net_amount', '$paid_amount'] },
                0,
              ],
            },
          },
        },
      },
    ]),
    db().aggregate('payments', [
      { $match: { period_id: periodId, status: 'POSTED' } },
      { $group: { _id: null, collected: { $sum: '$amount' } } },
    ]),
    db().aggregate('payments', [
      { $match: { period_id: periodId, status: 'POSTED' } },
      { $group: { _id: '$method', amount: { $sum: '$amount' } } },
      { $set: { method: '$_id' } },
      { $sort: { amount: -1 } },
    ]),
    db().aggregate('payments', [
      { $match: { period_id: periodId, status: 'POSTED' } },
      {
        $group: {
          _id: {
            $dateToString: {
              format: '%Y-%m-%d',
              date: {
                $dateTrunc: {
                  date: { $dateFromString: { dateString: '$paid_on' } },
                  unit: 'week',
                  startOfWeek: 'monday',
                },
              },
            },
          },
          amount: { $sum: '$amount' },
        },
      },
      { $set: { week: '$_id' } },
      { $sort: { week: 1 } },
    ]),
    db().aggregate('classes', [
      {
        $lookup: {
          from: 'charges',
          let: { class: '$id' },
          pipeline: [
            { $match: { period_id: periodId, $expr: { $eq: ['$class_id', '$$class'] } } },
            ...chargeBalancePipeline,
            {
              $group: {
                _id: null,
                billed: { $sum: '$net_amount' },
                paid: { $sum: '$paid_amount' },
              },
            },
          ],
          as: '_balances',
        },
      },
      {
        $set: {
          billed: { $ifNull: [{ $arrayElemAt: ['$_balances.billed', 0] }, 0] },
          paid: { $ifNull: [{ $arrayElemAt: ['$_balances.paid', 0] }, 0] },
        },
      },
      { $unset: '_balances' },
      { $sort: { name: 1 } },
    ]),
  ]);
  return {
    summary: summaries[0] || { billed: 0, settled: 0, overdue: 0 },
    collections: totals[0] || { collected: 0 },
    methods,
    trend,
    classSummary,
  };
}
export async function studentDetail(studentId: string) {
  await requireUser();
  const student = await db().findOne('students', { id: studentId });
  if (!student) return null;
  const [guardians, enrollments, charges, payments, adjustments] = await Promise.all([
    db().aggregate('student_guardians', [
      { $match: { student_id: studentId } },
      ...join('guardians', 'guardian_id', {
        id: 'id',
        name: 'name',
        phone: 'phone',
        email: 'email',
        address: 'address',
      }),
      { $sort: { is_primary: -1 } },
    ]),
    db().aggregate('enrollments', [
      { $match: { student_id: studentId } },
      ...join('classes', 'class_id', { class_name: 'name', teacher_id: 'teacher_id' }),
      ...join('periods', 'period_id', { period_name: 'name', starts_on: 'starts_on' }),
      ...join('teachers', 'teacher_id', { teacher_name: 'name' }, true),
      { $sort: { starts_on: -1 } },
    ]),
    chargeBalances({ student_id: studentId }, db(), [
      ...join('periods', 'period_id', { period_name: 'name' }),
      { $sort: { due_on: 1, created_at: 1 } },
    ]),
    paymentBalances({ student_id: studentId }, db(), [
      ...join('periods', 'period_id', { period_name: 'name' }),
      { $sort: { paid_on: -1, created_at: -1 } },
    ]),
    db().aggregate('adjustments', [
      ...join('charges', 'charge_id', { student_id: 'student_id', description: 'description' }),
      { $match: { student_id: studentId } },
      { $sort: { created_at: -1 } },
    ]),
  ]);
  return { student, guardians, enrollments, charges, payments, adjustments };
}
