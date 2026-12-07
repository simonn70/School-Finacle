import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { db, mongoClient, nativeDatabase, number } from '../src/server/db';
import { withMongoRequest } from '../src/server/db/connection';
import { initializeDatabase } from '../src/server/db/schema';
import { chargeBalances, paymentBalances } from '../src/server/db/balances';
import {
  postPayment,
  issueCharge,
  reversePayment,
  adjustCharge,
  applySchedule,
} from '../src/modules/finance/service';
let replica: MongoMemoryReplSet;
const actor = randomUUID(),
  period = randomUUID(),
  classId = randomUUID();
before(async () => {
  // Always use a disposable real MongoDB replica set, never the configured school database.
  replica = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
    binary: {
      downloadDir: process.env.MONGOMS_DOWNLOAD_DIR || '/tmp/schoolledger-mongodb-binaries',
    },
  });
  process.env.MONGODB_URI = replica.getUri();
  process.env.MONGODB_DATABASE = `schoolledger_test_${randomUUID().replaceAll('-', '')}`;
  await initializeDatabase(await nativeDatabase());
  await db().insert('users', {
    id: actor,
    name: 'Test Admin',
    email: 'test@example.test',
    password_hash: 'not-a-login-hash',
    role: 'ADMIN',
  });
  await db().insert('periods', {
    id: period,
    name: 'Test Term',
    academic_year: '2026/27',
    starts_on: '2026-01-01',
    ends_on: '2026-12-31',
  });
  await db().insert('classes', { id: classId, name: 'Test class' });
});
after(async () => {
  await db().close();
  await replica?.stop();
});

test('Worker bindings supply MongoDB credentials and database without process environment values', async () => {
  const previousUri = process.env.MONGODB_URI;
  const previousDatabase = process.env.MONGODB_DATABASE;
  const clients: Awaited<ReturnType<typeof mongoClient>>[] = [];
  try {
    delete process.env.MONGODB_URI;
    process.env.MONGODB_DATABASE = 'wrong_process_database';
    const databases = ['worker_binding_a', 'worker_binding_b'];
    const responses = await Promise.all(
      databases.map((database) =>
        withMongoRequest(
          async () => {
            const native = await nativeDatabase();
            assert.equal(native.databaseName, database);
            assert.equal((await native.command({ ping: 1 })).ok, 1);
            const client = await mongoClient();
            assert.equal(await mongoClient(), client);
            clients.push(client);
            return new Response('ready');
          },
          { uri: replica.getUri(), database },
        ),
      ),
    );
    assert.notEqual(clients[0], clients[1]);
    await Promise.all(responses.map((response) => response.text()));
  } finally {
    process.env.MONGODB_URI = previousUri;
    process.env.MONGODB_DATABASE = previousDatabase;
  }
});

test('a missing Worker secret fails explicitly rather than using Node process credentials', async () => {
  assert.ok(process.env.MONGODB_URI);
  await assert.rejects(
    withMongoRequest(async () => {
      await nativeDatabase();
      return new Response('unexpected');
    }, {}),
    { name: 'DatabaseConfigurationError', code: 'MONGODB_URI_MISSING' },
  );
});
async function student() {
  const id = randomUUID();
  await db().insert('students', {
    id,
    admission_number: id,
    first_name: 'Test',
    last_name: 'Student',
  });
  await db().insert('enrollments', { student_id: id, period_id: period, class_id: classId });
  return id;
}
const pay = (studentId: string, amount: string, key = randomUUID()) => ({
  studentId,
  periodId: period,
  amount,
  method: 'CASH',
  reference: '',
  paidOn: '2026-01-10',
  idempotencyKey: key,
});
const charge = (studentId: string, amount: string, dueOn = '2026-01-05') =>
  issueCharge(actor, { studentId, periodId: period, amount, dueOn, description: 'Tuition' });
const balance = async (id: string) => (await chargeBalances({ id }))[0];
async function credit(studentId: string) {
  return (await paymentBalances({ student_id: studentId, status: 'POSTED' })).reduce(
    (n, p) => n + number(p.amount) - number(p.allocated_amount),
    0,
  );
}
test('partial payments settle oldest charges and overpayments become reusable credit', async () => {
  const sid = await student(),
    first = await charge(sid, '100');
  await charge(sid, '50', '2026-01-15');
  const p = await postPayment(actor, pay(sid, '120'));
  assert.equal((await balance(first)).paid_amount, 10000);
  assert.equal(
    (await chargeBalances({ student_id: sid })).reduce((n, c) => n + number(c.paid_amount), 0),
    12000,
  );
  await postPayment(actor, pay(sid, '70'));
  assert.equal(await credit(sid), 4000);
  await charge(sid, '30');
  assert.equal(await credit(sid), 1000);
  assert.ok(p.id);
});
test('retries and concurrent duplicate submissions post one payment', async () => {
  const sid = await student();
  await charge(sid, '100');
  const input = pay(sid, '50');
  const [a, b] = await Promise.all([postPayment(actor, input), postPayment(actor, input)]);
  assert.equal(a.id, b.id);
  assert.equal(await db().count('payments', { student_id: sid }), 1);
  await assert.rejects(() => postPayment(actor, { ...input, amount: '60' }), /different details/);
});
test('concurrent different payments cannot overallocate a charge and receipts are unique', async () => {
  const sid = await student(),
    cid = await charge(sid, '100');
  const posted = await Promise.all(
    Array.from({ length: 4 }, () => postPayment(actor, pay(sid, '40'))),
  );
  assert.equal((await balance(cid)).paid_amount, 10000);
  assert.equal(await credit(sid), 6000);
  assert.equal(new Set(posted.map((p) => p.receipt_number)).size, 4);
});
test('payment reversal restores balances and preserves its receipt and original allocation', async () => {
  const sid = await student(),
    cid = await charge(sid, '100'),
    payment = await postPayment(actor, pay(sid, '100'));
  await reversePayment(actor, payment.id, 'Incorrect cash entry');
  const reversed = await db().findOne('payments', { id: payment.id });
  assert.equal(reversed?.status, 'REVERSED');
  assert.equal(reversed?.receipt_number, payment.receipt_number);
  assert.equal((await balance(cid)).paid_amount, 0);
  assert.equal(await db().count('allocations', { payment_id: payment.id }), 1);
  await assert.rejects(
    () => reversePayment(actor, payment.id, 'Duplicate reversal'),
    /already been reversed/,
  );
});
test('reversal reallocates remaining posted credit while preserving reversed allocations', async () => {
  const sid = await student(),
    cid = await charge(sid, '100');
  const first = await postPayment(actor, pay(sid, '100'));
  const second = await postPayment(actor, pay(sid, '60'));
  await reversePayment(actor, first.id, 'Incorrect payment entry');
  assert.equal((await balance(cid)).paid_amount, 6000);
  assert.equal(await credit(sid), 0);
  assert.equal((await db().findOne('allocations', { payment_id: first.id }))?.amount, 10000);
  assert.equal((await db().findOne('allocations', { payment_id: second.id }))?.amount, 6000);
});
test('adjustments cannot create negative charges or invalidate allocated payments', async () => {
  const sid = await student(),
    cid = await charge(sid, '100');
  await postPayment(actor, pay(sid, '70'));
  await assert.rejects(
    () => adjustCharge(actor, cid, -4000, 'Excess discount'),
    /below its allocated/,
  );
  await adjustCharge(actor, cid, -2000, 'Approved scholarship');
  assert.equal((await balance(cid)).net_amount, 8000);
  assert.equal((await balance(cid)).paid_amount, 7000);
});
test('failure after inserting a payment rolls back payment, counter, allocations and audit', async () => {
  const sid = await student();
  await charge(sid, '100');
  const audits = await db().count('audit_events'),
    counter = await db().findOne('counters', { id: 'receipts' });
  await assert.rejects(
    () =>
      db().transaction(async (tx) => {
        await tx.update('counters', { id: 'receipts' }, { $inc: { value: 1 } });
        await tx.insert('payments', {
          student_id: sid,
          period_id: period,
          receipt_number: number(counter?.value) + 1,
          amount: 10000,
          method: 'CASH',
          reference: '',
          paid_on: '2026-01-10',
          idempotency_key: randomUUID(),
          created_by: actor,
        });
        await tx.insert('audit_events', {
          actor_id: actor,
          action: 'TEST',
          entity_type: 'payment',
          entity_id: sid,
        });
        throw new Error('forced rollback');
      }),
    /forced rollback/,
  );
  assert.equal(await db().count('payments', { student_id: sid }), 0);
  assert.equal(await db().count('audit_events'), audits);
  assert.equal((await db().findOne('counters', { id: 'receipts' }))?.value, counter?.value);
});
test('invalid collection periods do not leave payments or audit records', async () => {
  const sid = await student(),
    count = await db().count('audit_events');
  await assert.rejects(
    () => postPayment(actor, { ...pay(sid, '100'), periodId: randomUUID() }),
    /period not found/,
  );
  assert.equal(await db().count('payments', { student_id: sid }), 0);
  assert.equal(await db().count('audit_events'), count);
});
test('class schedules are safe to reapply and preserve original amounts', async () => {
  const sid = await student(),
    scheduleId = randomUUID();
  await db().insert('fee_schedules', {
    id: scheduleId,
    name: 'Scheduled tuition',
    class_id: classId,
    period_id: period,
    amount: 12345,
    due_on: '2026-02-01',
  });
  assert.ok((await applySchedule(actor, scheduleId)) > 0);
  assert.equal(await applySchedule(actor, scheduleId), 0);
  await db().update('fee_schedules', { id: scheduleId }, { $set: { amount: 99999 } });
  assert.equal(
    (await db().findOne('charges', { student_id: sid, schedule_id: scheduleId }))?.amount,
    12345,
  );
});
test('cash received in a new term settles earlier debt without changing billing history', async () => {
  const sid = await student(),
    previous = await charge(sid, '100'),
    next = randomUUID();
  await db().insert('periods', {
    id: next,
    name: `Next ${next}`,
    academic_year: '2026/27',
    starts_on: '2026-01-06',
    ends_on: '2026-03-01',
  });
  await postPayment(actor, { ...pay(sid, '40'), periodId: next });
  assert.equal((await balance(previous)).paid_amount, 4000);
  assert.equal((await balance(previous)).period_id, period);
});
test('collection periods reject dates outside their bounds', async () => {
  const sid = await student();
  await assert.rejects(
    () => postPayment(actor, { ...pay(sid, '100'), paidOn: '2025-12-31' }),
    /within its collection period/,
  );
});
test('external references cannot post the same bank payment twice, and may be reused after reversal', async () => {
  const sid = await student(),
    input = { ...pay(sid, '100'), method: 'BANK', reference: 'BANK-UNIQUE-001' };
  const payment = await postPayment(actor, input);
  await assert.rejects(() => postPayment(actor, { ...input, idempotencyKey: randomUUID() }));
  assert.equal(await db().count('payments', { student_id: sid }), 1);
  await reversePayment(actor, payment.id, 'Incorrect bank posting');
  await postPayment(actor, { ...input, idempotencyKey: randomUUID() });
  assert.equal(await db().count('payments', { student_id: sid, status: 'POSTED' }), 1);
});
test('unique indexes and reference validation protect enrollment and guardian links', async () => {
  const sid = await student();
  await assert.rejects(
    () => db().insert('enrollments', { student_id: sid, period_id: period, class_id: classId }),
    { code: 11000 },
  );
  await assert.rejects(
    () =>
      db().insert('student_guardians', {
        student_id: sid,
        guardian_id: randomUUID(),
        relationship: 'Parent',
      }),
    /guardian does not exist/,
  );
  const guardian = await db().insert('guardians', { name: 'Parent', phone: '0240000000' });
  await db().insert('student_guardians', {
    student_id: sid,
    guardian_id: guardian.id,
    relationship: 'Parent',
    is_primary: true,
  });
  const second = await db().insert('guardians', { name: 'Second parent', phone: '0240000001' });
  await assert.rejects(
    () =>
      db().insert('student_guardians', {
        student_id: sid,
        guardian_id: second.id,
        relationship: 'Parent',
        is_primary: true,
      }),
    { code: 11000 },
  );
});
test('database setup can be rerun without resetting receipt counters or records', async () => {
  const counter = await db().findOne('counters', { id: 'receipts' }),
    count = await db().count('payments');
  await initializeDatabase(await nativeDatabase());
  assert.equal((await db().findOne('counters', { id: 'receipts' }))?.value, counter?.value);
  assert.equal(await db().count('payments'), count);
});

// Registration uses the same real replica set to exercise sequence conflicts and rollback.
const { registerStudent } = await import('../src/modules/students/service');
const { admissionNumberPreview } = await import('../src/server/db/admissions');
const registration = () => ({
  firstName: 'New',
  lastName: 'Learner',
  dateOfBirth: '',
  gender: 'NOT_SPECIFIED',
  address: '',
  classId,
  periodId: period,
  guardianId: '',
  guardianName: 'Test Guardian',
  guardianPhone: '0240000000',
  guardianEmail: '',
  relationship: 'Parent',
});
test('admission previews are read-only and registration continues beyond existing admissions', async () => {
  const existing = await db().insert('students', {
    admission_number: 'ADM-0042',
    first_name: 'Existing',
    last_name: 'Learner',
  });
  const before = await db().findOne('counters', { id: 'admissions' });
  assert.equal(await admissionNumberPreview(await nativeDatabase()), 'ADM-0043');
  assert.equal(await admissionNumberPreview(await nativeDatabase()), 'ADM-0043');
  assert.equal((await db().findOne('counters', { id: 'admissions' }))?.value, before?.value);
  const student = await registerStudent(actor, registration());
  assert.equal(student.admissionNumber, 'ADM-0043');
  assert.equal((await db().findOne('students', { id: existing.id }))?.admission_number, 'ADM-0042');
  assert.equal((await db().findOne('students', { id: student.id }))?.admission_number, 'ADM-0043');
  const event = await db().findOne('audit_events', {
    entity_id: student.id,
    action: 'STUDENT_CREATED',
  });
  assert.equal((event?.details as Record<string, unknown>).admissionNumber, 'ADM-0043');
});
test('concurrent registrations receive distinct sequential admission numbers', async () => {
  const first = Number((await admissionNumberPreview(await nativeDatabase())).slice(4));
  const students = await Promise.all(
    Array.from({ length: 4 }, () => registerStudent(actor, registration())),
  );
  const sequences = students
    .map((student) => Number(student.admissionNumber.slice(4)))
    .sort((a, b) => a - b);
  assert.deepEqual(sequences, [first, first + 1, first + 2, first + 3]);
  assert.equal(new Set(students.map((student) => student.admissionNumber)).size, 4);
});
test('registration ignores a submitted admission number and assigns the authoritative value', async () => {
  const next = await admissionNumberPreview(await nativeDatabase());
  const student = await registerStudent(actor, {
    ...registration(),
    admissionNumber: 'FORGED-ADMISSION',
  });
  assert.equal(student.admissionNumber, next);
  assert.equal(await db().count('students', { admission_number: 'FORGED-ADMISSION' }), 0);
});
test('failed registration rolls back the number, student, guardian and links together', async () => {
  const counter = await db().findOne('counters', { id: 'admissions' });
  const counts = await Promise.all([
    db().count('students'),
    db().count('guardians'),
    db().count('student_guardians'),
    db().count('audit_events'),
  ]);
  await assert.rejects(
    () => registerStudent(actor, { ...registration(), periodId: randomUUID() }),
    /period does not exist/,
  );
  assert.equal((await db().findOne('counters', { id: 'admissions' }))?.value, counter?.value);
  assert.deepEqual(
    await Promise.all([
      db().count('students'),
      db().count('guardians'),
      db().count('student_guardians'),
      db().count('audit_events'),
    ]),
    counts,
  );
});
test('existing databases initialize admission numbering on registration without rerunning setup', async () => {
  const next = await admissionNumberPreview(await nativeDatabase());
  await db().remove('counters', { id: 'admissions' });
  const student = await registerStudent(actor, registration());
  assert.equal(student.admissionNumber, next);
  const sequence = (await db().findOne('counters', { id: 'admissions' }))?.value;
  await initializeDatabase(await nativeDatabase());
  assert.equal((await db().findOne('counters', { id: 'admissions' }))?.value, sequence);
});
