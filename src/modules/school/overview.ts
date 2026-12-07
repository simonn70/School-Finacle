import 'server-only';
import { requireUser } from '@/server/auth';
import { db, number } from '@/server/db';
import { chargeBalances } from '@/server/db/balances';
import { join } from '@/server/db/joins';
import { feePosition } from '@/lib/overview';
export async function setupStatus(periodId = '') {
  await requireUser();
  const [classes, enrollments, schedules, charges] = await Promise.all([
    db().count('classes'),
    db().count('enrollments', { period_id: periodId }),
    db().count('fee_schedules', { period_id: periodId }),
    db().count('charges', { period_id: periodId }),
  ]);
  return { periodId, classes, enrollments, schedules, charges };
}
export async function pendingSchedules(periodId: string) {
  await requireUser();
  return db().aggregate('fee_schedules', [
    { $match: { period_id: periodId } },
    ...join('classes', 'class_id', { class_name: 'name' }),
    {
      $lookup: {
        from: 'enrollments',
        let: { class: '$class_id', period: '$period_id', schedule: '$id' },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [{ $eq: ['$class_id', '$$class'] }, { $eq: ['$period_id', '$$period'] }],
              },
            },
          },
          {
            $lookup: {
              from: 'students',
              localField: 'student_id',
              foreignField: 'id',
              as: '_student',
            },
          },
          { $match: { '_student.status': 'ACTIVE' } },
          {
            $lookup: {
              from: 'charges',
              let: { student: '$student_id' },
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $and: [
                        { $eq: ['$student_id', '$$student'] },
                        { $eq: ['$schedule_id', '$$schedule'] },
                      ],
                    },
                  },
                },
              ],
              as: '_issued',
            },
          },
          { $match: { _issued: { $size: 0 } } },
          { $count: 'count' },
        ],
        as: '_pending',
      },
    },
    { $set: { unbilled_count: { $ifNull: [{ $arrayElemAt: ['$_pending.count', 0] }, 0] } } },
    { $unset: '_pending' },
    { $match: { unbilled_count: { $gt: 0 } } },
    { $sort: { unbilled_count: -1, name: 1 } },
  ]);
}
export async function overviewPosition(periodId: string) {
  await requireUser();
  const today = new Date().toISOString().slice(0, 10);
  const [totals, collections, recent] = await Promise.all([
    chargeBalances({ period_id: periodId }, db(), [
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
    ]),
    db().aggregate('payments', [
      { $match: { period_id: periodId, status: 'POSTED' } },
      { $group: { _id: null, received: { $sum: '$amount' } } },
    ]),
    db().aggregate('payments', [
      { $match: { period_id: periodId, status: 'POSTED' } },
      { $sort: { created_at: -1, id: -1 } },
      { $limit: 5 },
      ...join('students', 'student_id', { first_name: 'first_name', last_name: 'last_name' }),
    ]),
  ]);
  return {
    ...feePosition(number(totals[0]?.billed), number(totals[0]?.paid)),
    overdue: number(totals[0]?.overdue),
    received: number(collections[0]?.received),
    recent,
  };
}
