import 'server-only';
import { db } from '@/server/db';
import { chargeBalances, paymentBalances } from '@/server/db/balances';
import { join } from '@/server/db/joins';
import { requireUser } from '@/server/auth';
const literalSearch = (value: string) =>
  new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
export async function scheduleRegister(periodId: string | null) {
  await requireUser();
  return {
    rows: await db().aggregate('fee_schedules', [
      { $match: { period_id: periodId } },
      ...join('classes', 'class_id', { class_name: 'name' }),
      {
        $lookup: {
          from: 'charges',
          localField: 'id',
          foreignField: 'schedule_id',
          pipeline: [{ $count: 'n' }],
          as: '_charges',
        },
      },
      { $set: { billed_count: { $ifNull: [{ $arrayElemAt: ['$_charges.n', 0] }, 0] } } },
      { $unset: '_charges' },
      { $sort: { class_name: 1, name: 1 } },
    ]),
  };
}
export async function chargeRegister(periodId: string | null) {
  await requireUser();
  return {
    rows: await chargeBalances({ period_id: periodId }, db(), [
      { $sort: { created_at: -1 } },
      { $limit: 100 },
      ...join('students', 'student_id', { first_name: 'first_name', last_name: 'last_name' }),
    ]),
  };
}
export async function paymentRegister(periodId: string | null, query = '') {
  await requireUser();
  const q = literalSearch(query);
  return {
    rows: await paymentBalances({ period_id: periodId }, db(), [
      ...join('students', 'student_id', {
        first_name: 'first_name',
        last_name: 'last_name',
        admission_number: 'admission_number',
      }),
      {
        $set: {
          _student_name: { $concat: ['$first_name', ' ', '$last_name'] },
          _receipt: {
            $concat: [
              'RCT-',
              {
                $let: {
                  vars: { n: { $toString: '$receipt_number' } },
                  in: {
                    $concat: [
                      {
                        $substrCP: [
                          '000000',
                          0,
                          { $max: [0, { $subtract: [6, { $strLenCP: '$$n' }] }] },
                        ],
                      },
                      '$$n',
                    ],
                  },
                },
              },
            ],
          },
        },
      },
      { $match: { $or: [{ _student_name: q }, { reference: q }, { _receipt: q }] } },
      { $sort: { paid_on: -1, created_at: -1 } },
      { $limit: 200 },
      { $unset: ['_student_name', '_receipt'] },
    ]),
  };
}
export async function paymentReceipt(id: string) {
  await requireUser();
  return (
    await paymentBalances({ id }, db(), [
      ...join('students', 'student_id', {
        first_name: 'first_name',
        last_name: 'last_name',
        admission_number: 'admission_number',
      }),
      ...join('users', 'created_by', { received_by: 'name' }),
      ...join('periods', 'period_id', { period_name: 'name' }),
    ])
  )[0];
}
export async function receiptAllocations(paymentId: string) {
  await requireUser();
  return {
    rows: await db().aggregate('allocations', [
      { $match: { payment_id: paymentId } },
      ...join('charges', 'charge_id', {
        description: 'description',
        period_id: 'period_id',
        due_on: 'due_on',
      }),
      ...join('periods', 'period_id', { period_name: 'name' }),
      { $sort: { due_on: 1 } },
    ]),
  };
}
export async function enrollmentCounts(periodId: string | null) {
  await requireUser();
  return {
    rows: await db().aggregate('enrollments', [
      { $match: { period_id: periodId } },
      { $group: { _id: '$class_id', count: { $sum: 1 } } },
      { $set: { class_id: '$_id' } },
    ]),
  };
}
export async function guardiansDirectory(query = '') {
  await requireUser();
  const q = literalSearch(query);
  return {
    rows: await db().aggregate('guardians', [
      { $match: { $or: [{ name: q }, { phone: q }] } },
      {
        $lookup: {
          from: 'student_guardians',
          localField: 'id',
          foreignField: 'guardian_id',
          pipeline: [
            ...join('students', 'student_id', {
              id: 'id',
              first_name: 'first_name',
              last_name: 'last_name',
            }),
            { $project: { _id: 0, id: 1, name: { $concat: ['$first_name', ' ', '$last_name'] } } },
          ],
          as: 'students',
        },
      },
      { $sort: { name: 1 } },
    ]),
  };
}
export async function auditRegister() {
  await requireUser(['ADMIN']);
  return {
    rows: await db().aggregate('audit_events', [
      { $sort: { created_at: -1 } },
      { $limit: 200 },
      ...join('users', 'actor_id', { actor: 'name' }),
    ]),
  };
}
export async function staffRegister() {
  await requireUser(['ADMIN']);
  return {
    rows: await db().find(
      'users',
      {},
      { projection: { id: 1, name: 1, email: 1, role: 1, active: 1 }, sort: { name: 1 } },
    ),
  };
}
export async function arrearsAging(periodId: string) {
  await requireUser();
  const today = new Date().toISOString().slice(0, 10);
  const bucket = (min: number, max?: number) => ({
    $sum: {
      $cond: [
        { $and: [{ $gte: ['$_days', min] }, ...(max ? [{ $lte: ['$_days', max] }] : [])] },
        { $subtract: ['$net_amount', '$paid_amount'] },
        0,
      ],
    },
  });
  const rows = await chargeBalances({ period_id: periodId }, db(), [
    {
      $set: {
        _days: {
          $dateDiff: {
            startDate: { $dateFromString: { dateString: '$due_on' } },
            endDate: { $dateFromString: { dateString: today } },
            unit: 'day',
          },
        },
      },
    },
    {
      $group: {
        _id: null,
        days_30: bucket(1, 30),
        days_60: bucket(31, 60),
        days_90: bucket(61, 90),
        days_over: bucket(91),
      },
    },
  ]);
  return { rows: rows.length ? rows : [{ days_30: 0, days_60: 0, days_90: 0, days_over: 0 }] };
}
