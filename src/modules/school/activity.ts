import 'server-only';
import { requireUser } from '@/server/auth';
import { db, type Row } from '@/server/db';
import { auditRegister } from './registers';
import { activityDescription } from '@/lib/activity';
export async function activityEntries(currency: string) {
  await requireUser(['ADMIN']);
  const events = (await auditRegister()).rows;
  const sources = {
    payment: 'payments',
    charge: 'charges',
    fee_schedule: 'fee_schedules',
    class: 'classes',
    teacher: 'teachers',
    guardian: 'guardians',
    student: 'students',
    period: 'periods',
    user: 'users',
  } as const;
  const groups = await Promise.all(
    Object.entries(sources).map(async ([type, collection]) => {
      const ids = [
        ...new Set(events.filter((e) => e.entity_type === type).map((e) => String(e.entity_id))),
      ];
      return [
        type,
        ids.length
          ? await db().find(
              collection,
              { id: { $in: ids } },
              {
                projection: {
                  id: 1,
                  name: 1,
                  first_name: 1,
                  last_name: 1,
                  description: 1,
                  student_id: 1,
                  amount: 1,
                  receipt_number: 1,
                },
              },
            )
          : [],
      ] as const;
    }),
  );
  const records = new Map<string, Map<string, Row>>(
    groups.map(([type, rows]) => [type, new Map(rows.map((row) => [row.id, row]))]),
  );
  const relatedStudentIds = [
    ...new Set(
      groups.flatMap(([, rows]) =>
        rows.map((row) => row.student_id).filter((id): id is string => typeof id === 'string'),
      ),
    ),
  ];
  const students = relatedStudentIds.length
    ? await db().find(
        'students',
        { id: { $in: relatedStudentIds } },
        { projection: { id: 1, first_name: 1, last_name: 1 } },
      )
    : [];
  const studentMap = new Map(
    students.map((student) => [student.id, `${student.first_name} ${student.last_name}`]),
  );
  return events.map((event) => {
    const type = String(event.entity_type),
      record = records.get(type)?.get(String(event.entity_id)),
      details =
        event.details && typeof event.details === 'object'
          ? (event.details as Record<string, unknown>)
          : {};
    const studentName = record?.student_id ? studentMap.get(String(record.student_id)) : undefined;
    const subject =
      type === 'student' && record
        ? `${record.first_name} ${record.last_name}`
        : type === 'payment'
          ? studentName || 'Student payment'
          : type === 'charge'
            ? [studentName, record?.description].filter(Boolean).join(' · ')
            : String(record?.name || (type === 'settings' ? 'School details' : 'School record'));
    const financial = [
      'PAYMENT_POSTED',
      'PAYMENT_REVERSED',
      'CHARGE_ISSUED',
      'CHARGE_ADJUSTED',
    ].includes(String(event.action));
    const amount = financial
      ? typeof details.amount === 'number'
        ? details.amount
        : typeof record?.amount === 'number'
          ? record.amount
          : undefined
      : undefined;
    const href =
      type === 'payment' && record
        ? `/payments/${record.id}`
        : type === 'student' && record
          ? `/students/${record.id}`
          : type === 'charge' && record
            ? `/students/${record.student_id}?view=statement`
            : type === 'fee_schedule' && record
              ? `/billing?schedule=${record.id}#schedule-${record.id}`
              : ['class', 'teacher', 'period'].includes(type)
                ? `/academics?tab=${type === 'class' ? 'classes' : type === 'teacher' ? 'teachers' : 'periods'}`
                : type === 'guardian'
                  ? '/guardians'
                  : type === 'user' || type === 'settings'
                    ? '/settings'
                    : undefined;
    return {
      id: event.id,
      actor: String(event.actor || 'Staff member'),
      createdAt: String(event.created_at),
      action: String(event.action),
      details,
      href,
      ...activityDescription(
        String(event.action),
        subject,
        details,
        currency,
        amount,
        type === 'payment' ? record?.receipt_number : undefined,
      ),
    };
  });
}
