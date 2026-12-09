import { db, type Store } from './index';
import { chargeBalancePipeline, paymentBalancePipeline } from './balances';
import { join } from './joins';

// Live balances through the selected period; later periods are excluded.
export async function studentBalanceRows(periodId: string, store: Store = db()) {
  const periods = await store.find('periods');
  const period = periods.find((p) => p.id === periodId);
  if (!period) return [];
  const earlierIds = periods
    .filter((p) => String(p.starts_on) < String(period.starts_on))
    .map((p) => p.id);
  const today = new Date().toISOString().slice(0, 10);
  return store.aggregate('students', [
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
        from: 'charges',
        let: { student: '$id' },
        pipeline: [
          {
            $match: {
              period_id: { $in: earlierIds },
              $expr: { $eq: ['$student_id', '$$student'] },
            },
          },
          ...chargeBalancePipeline,
          {
            $group: {
              _id: null,
              outstanding: { $sum: { $subtract: ['$net_amount', '$paid_amount'] } },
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
        as: '_prior',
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
        current_overdue: { $ifNull: [{ $arrayElemAt: ['$_balances.overdue', 0] }, 0] },
        prior_outstanding: { $ifNull: [{ $arrayElemAt: ['$_prior.outstanding', 0] }, 0] },
        credit: { $ifNull: [{ $arrayElemAt: ['$_credits.credit', 0] }, 0] },
      },
    },
    {
      $set: {
        current_outstanding: { $subtract: ['$billed', '$paid'] },
        total_outstanding: { $add: ['$prior_outstanding', { $subtract: ['$billed', '$paid'] }] },
        overdue: {
          $add: ['$current_overdue', { $ifNull: [{ $arrayElemAt: ['$_prior.overdue', 0] }, 0] }],
        },
      },
    },
    { $unset: ['_enrollment', '_links', '_balances', '_credits', '_prior', 'teacher_id'] },
    { $sort: { last_name: 1, first_name: 1 } },
  ]);
}
