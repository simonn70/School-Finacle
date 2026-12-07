import { z } from 'zod';
import { ensureAdmissionCounter } from './admissions';
import type { Db, IndexDescription } from 'mongodb';
const uuid = z.uuid();
const text = z.string().min(1);
const date = z.iso.date();
const timestamp = z.iso.datetime();
const money = z.number().int().min(1).max(1_000_000_000_000);
const base = { id: uuid, created_at: timestamp };
export const schemas = {
  settings: z.object({
    id: z.literal('1'),
    school_name: text,
    currency: text,
    demo: z.boolean(),
    created_at: timestamp,
  }),
  users: z.object({
    ...base,
    name: text,
    email: z.email(),
    password_hash: text,
    role: z.enum(['ADMIN', 'FINANCE', 'VIEWER']),
    active: z.boolean().default(true),
  }),
  sessions: z.object({ ...base, token_hash: text, user_id: uuid, expires_at: z.date() }),
  login_attempts: z.object({
    ...base,
    email: text,
    failures: z.number().int(),
    window_start: z.date(),
    locked_until: z.date().nullable(),
  }),
  periods: z
    .object({ ...base, name: text, academic_year: text, starts_on: date, ends_on: date })
    .refine((p) => p.ends_on >= p.starts_on, 'End date must follow the start date.'),
  teachers: z.object({
    ...base,
    name: text,
    email: z.string().nullable().default(null),
    phone: z.string().default(''),
  }),
  classes: z.object({ ...base, name: text, teacher_id: uuid.nullable().default(null) }),
  students: z.object({
    ...base,
    admission_number: text,
    first_name: text,
    last_name: text,
    date_of_birth: date.nullable().default(null),
    gender: z.enum(['FEMALE', 'MALE', 'NOT_SPECIFIED']).default('NOT_SPECIFIED'),
    address: z.string().default(''),
    status: z.enum(['ACTIVE', 'INACTIVE', 'GRADUATED']).default('ACTIVE'),
    finance_version: z.number().int().default(0),
  }),
  guardians: z.object({
    ...base,
    name: text,
    phone: text,
    email: z.string().nullable().default(null),
    address: z.string().default(''),
  }),
  student_guardians: z.object({
    ...base,
    student_id: uuid,
    guardian_id: uuid,
    relationship: text,
    is_primary: z.boolean().default(false),
  }),
  enrollments: z.object({ ...base, student_id: uuid, period_id: uuid, class_id: uuid }),
  fee_schedules: z.object({
    ...base,
    name: text,
    class_id: uuid,
    period_id: uuid,
    amount: money,
    due_on: date,
  }),
  charges: z.object({
    ...base,
    student_id: uuid,
    period_id: uuid,
    class_id: uuid,
    schedule_id: uuid.nullable().default(null),
    description: text,
    amount: money,
    due_on: date,
    created_by: uuid,
  }),
  adjustments: z.object({
    ...base,
    charge_id: uuid,
    amount: z
      .number()
      .int()
      .min(-1_000_000_000_000)
      .max(1_000_000_000_000)
      .refine((n) => n !== 0),
    reason: text,
    created_by: uuid,
  }),
  payments: z
    .object({
      ...base,
      receipt_number: z.number().int().positive(),
      student_id: uuid,
      period_id: uuid,
      amount: money,
      method: z.enum(['CASH', 'BANK', 'MOBILE_MONEY']),
      reference: z.string().default(''),
      paid_on: date,
      idempotency_key: uuid,
      status: z.enum(['POSTED', 'REVERSED']).default('POSTED'),
      reversal_reason: z.string().nullable().default(null),
      reversed_by: uuid.nullable().default(null),
      reversed_at: timestamp.nullable().default(null),
      created_by: uuid,
    })
    .refine(
      (p) => p.status !== 'REVERSED' || (p.reversed_at && p.reversal_reason && p.reversed_by),
      'Reversals require a reason, actor and timestamp.',
    ),
  allocations: z.object({ ...base, payment_id: uuid, charge_id: uuid, amount: money }),
  audit_events: z.object({
    ...base,
    actor_id: uuid,
    action: text,
    entity_type: text,
    entity_id: text,
    details: z.record(z.string(), z.unknown()).default({}),
  }),
  counters: z.object({ id: text, value: z.number().int().nonnegative(), created_at: timestamp }),
};
export type CollectionName = keyof typeof schemas;
export const references: Partial<Record<CollectionName, Record<string, CollectionName>>> = {
  sessions: { user_id: 'users' },
  classes: { teacher_id: 'teachers' },
  student_guardians: { student_id: 'students', guardian_id: 'guardians' },
  enrollments: { student_id: 'students', period_id: 'periods', class_id: 'classes' },
  fee_schedules: { class_id: 'classes', period_id: 'periods' },
  charges: {
    student_id: 'students',
    period_id: 'periods',
    class_id: 'classes',
    schedule_id: 'fee_schedules',
    created_by: 'users',
  },
  adjustments: { charge_id: 'charges', created_by: 'users' },
  payments: {
    student_id: 'students',
    period_id: 'periods',
    created_by: 'users',
    reversed_by: 'users',
  },
  allocations: { payment_id: 'payments', charge_id: 'charges' },
  audit_events: { actor_id: 'users' },
};
const unique = (
  key: IndexDescription['key'],
  extra: Partial<IndexDescription> = {},
): IndexDescription => ({ key, unique: true, ...extra });
const indexes: Partial<Record<CollectionName, IndexDescription[]>> = {
  users: [unique({ email: 1 })],
  sessions: [
    unique({ token_hash: 1 }),
    { key: { user_id: 1 } },
    { key: { expires_at: 1 }, expireAfterSeconds: 0 },
  ],
  login_attempts: [unique({ email: 1 }), { key: { window_start: 1 }, expireAfterSeconds: 86400 }],
  periods: [unique({ name: 1 }), { key: { starts_on: -1 } }],
  classes: [unique({ name: 1 })],
  students: [unique({ admission_number: 1 }), { key: { last_name: 1, first_name: 1 } }],
  guardians: [{ key: { name: 1 } }],
  student_guardians: [
    unique({ student_id: 1, guardian_id: 1 }),
    unique({ student_id: 1 }, { partialFilterExpression: { is_primary: true } }),
    { key: { guardian_id: 1 } },
  ],
  enrollments: [unique({ student_id: 1, period_id: 1 }), { key: { period_id: 1, class_id: 1 } }],
  fee_schedules: [unique({ name: 1, class_id: 1, period_id: 1 })],
  charges: [
    unique(
      { student_id: 1, schedule_id: 1 },
      { partialFilterExpression: { schedule_id: { $type: 'string' } } },
    ),
    { key: { student_id: 1, due_on: 1, created_at: 1 } },
    { key: { period_id: 1, due_on: 1 } },
    { key: { schedule_id: 1 } },
  ],
  adjustments: [{ key: { charge_id: 1 } }],
  payments: [
    unique({ receipt_number: 1 }),
    unique({ idempotency_key: 1 }),
    unique(
      { method: 1, reference: 1 },
      {
        name: 'unique_posted_external_reference',
        partialFilterExpression: {
          method: { $in: ['BANK', 'MOBILE_MONEY'] },
          reference: { $gt: '' },
          status: 'POSTED',
        },
      },
    ),
    { key: { student_id: 1 } },
    { key: { period_id: 1, paid_on: -1, created_at: -1 } },
  ],
  allocations: [unique({ payment_id: 1, charge_id: 1 }), { key: { charge_id: 1 } }],
  audit_events: [{ key: { created_at: -1 } }],
};
// Run once as a release job, never inside a financial transaction.
export async function initializeDatabase(database: Db) {
  for (const name of Object.keys(schemas) as CollectionName[]) {
    if (!(await database.listCollections({ name }, { nameOnly: true }).hasNext()))
      await database.createCollection(name);
    await database.collection(name).createIndexes([unique({ id: 1 }), ...(indexes[name] || [])]);
  }
  await database
    .collection<{ _id: string; id: string; value: number; created_at: string }>('counters')
    .updateOne(
      { _id: 'receipts' },
      { $setOnInsert: { id: 'receipts', value: 0, created_at: new Date().toISOString() } },
      { upsert: true },
    );
  await ensureAdmissionCounter(database);
}
