import nextEnv from '@next/env';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { db } from '../src/server/db';
import { postPayment, issueCharge } from '../src/modules/finance/service';
import { SCHOOL_NAME } from '../src/lib/school-brand';
nextEnv.loadEnvConfig(process.cwd());
const client = db();
try {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  const existing = await client.findOne('users');
  if (!existing && (!email || password.length < 12))
    throw new Error(
      'Set ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters in .env.local before seeding.',
    );
  let adminId = String(existing?.id || randomUUID());
  if (!existing)
    await client.insert('users', {
      id: adminId,
      name: 'School Administrator',
      email: email,
      password_hash: await bcrypt.hash(password, 12),
      role: 'ADMIN',
    });
  const demo = process.env.SEED_DEMO === 'true' && process.env.NODE_ENV !== 'production';
  await client.upsert(
    'settings',
    { id: '1' },
    {
      id: '1',
      school_name: process.env.SCHOOL_NAME || SCHOOL_NAME,
      currency: process.env.SCHOOL_CURRENCY || 'GHS',
      demo: demo,
    },
  );
  let period = await client.findOne('periods', {}, { sort: { starts_on: -1 } });
  if (!period) {
    const year = new Date().getUTCFullYear();
    const pid = randomUUID();
    await client.insert('periods', {
      id: pid,
      name: `Term 1 · ${year}/${year + 1}`,
      academic_year: `${year}/${year + 1}`,
      starts_on: `${year}-09-01`,
      ends_on: `${year}-12-31`,
    });
    period = { id: pid };
  }
  if (demo && !(await client.findOne('students'))) {
    const firstNames = [
      'Ama',
      'Kwame',
      'Akosua',
      'Kofi',
      'Esi',
      'Yaw',
      'Abena',
      'Kojo',
      'Afia',
      'Kwaku',
      'Adwoa',
      'Kwesi',
      'Akua',
      'Fiifi',
      'Efua',
      'Nana',
      'Adjoa',
      'Kweku',
      'Araba',
      'Ato',
      'Aba',
      'Paa',
      'Dede',
      'Nii',
    ];
    const families = [
      'Owusu',
      'Asante',
      'Boateng',
      'Addo',
      'Agyeman',
      'Mensah',
      'Osei',
      'Appiah',
      'Darko',
      'Adjei',
      'Ansah',
      'Bonsu',
    ];
    const classIds: string[] = [];
    const scheduleIds: string[] = [];
    for (let i = 0; i < 6; i++) {
      const tid = randomUUID(),
        cid = randomUUID();
      await client.insert('teachers', {
        id: tid,
        name: [
          'Sarah Aidoo',
          'Daniel Osei',
          'Linda Mensah',
          'Emmanuel Appiah',
          'Mary Asare',
          'Joseph Darko',
        ][i],
        email: `teacher${i + 1}@example.test`,
        phone: `024000000${i}`,
      });
      await client.insert('classes', { id: cid, name: `Basic ${i + 1}`, teacher_id: tid });
      classIds.push(cid);
      await client.insert('fee_schedules', {
        id: (scheduleIds[i] = randomUUID()),
        name: 'Term tuition',
        class_id: cid,
        period_id: period.id,
        amount: 180000 + i * 20000,
        due_on: new Date().toISOString().slice(0, 10),
      });
    }
    for (let i = 0; i < 24; i++) {
      const sid = randomUUID(),
        gid = randomUUID(),
        classIndex = i % 6;
      const family = families[Math.floor(i / 2) % families.length];
      await client.transaction(async (tx) => {
        await tx.insert('students', {
          id: sid,
          admission_number: `ADM-${String(i + 1).padStart(4, '0')}`,
          first_name: firstNames[i],
          last_name: family,
          date_of_birth: `${2015 - classIndex}-0${(i % 8) + 1}-12`,
          gender: i % 2 ? 'MALE' : 'FEMALE',
          address: 'Accra, Ghana',
        });
        await tx.insert('guardians', {
          id: gid,
          name: `${i % 2 ? 'Kwaku' : 'Abena'} ${family}`,
          phone: `024${String(1000000 + i)}`,
          email: `guardian${i + 1}@example.test`,
          address: 'Accra, Ghana',
        });
        await tx.insert('student_guardians', {
          student_id: sid,
          guardian_id: gid,
          relationship: 'Parent',
          is_primary: true,
        });
        await tx.insert('enrollments', {
          id: randomUUID(),
          student_id: sid,
          period_id: period.id,
          class_id: classIds[classIndex],
        });
      });
      const due = new Date();
      due.setUTCDate(due.getUTCDate() - (i % 3 === 0 ? -10 : 25));
      const tuitionId = await issueCharge(adminId, {
        studentId: sid,
        periodId: String(period.id),
        description: 'Term tuition',
        amount: String(1800 + classIndex * 200),
        dueOn: due.toISOString().slice(0, 10),
      });
      await client.update(
        'charges',
        { id: tuitionId },
        { $set: { schedule_id: scheduleIds[classIndex] } },
      );
      await issueCharge(adminId, {
        studentId: sid,
        periodId: String(period.id),
        description: 'Meals & learning materials',
        amount: '300',
        dueOn: due.toISOString().slice(0, 10),
      });
      const total = 2100 + classIndex * 200;
      const paid = [
        total,
        Math.round(total * 0.6),
        Math.round(total * 0.4),
        0,
        total + 200,
        Math.round(total * 0.8),
      ][i % 6];
      if (paid) {
        const paidDate = new Date();
        paidDate.setUTCDate(paidDate.getUTCDate() - (i % 6) * 7);
        await postPayment(adminId, {
          studentId: sid,
          periodId: String(period.id),
          amount: String(paid),
          method: ['CASH', 'BANK', 'MOBILE_MONEY'][i % 3],
          reference: `DEMO-${String(i + 1).padStart(4, '0')}`,
          paidOn: paidDate.toISOString().slice(0, 10),
          idempotencyKey: randomUUID(),
        });
      }
    }
    console.log(
      'Created explicitly labeled fictional records: 24 students, guardians, 6 classes, charges and payments.',
    );
  }
  console.log('Database ready. Sign in using ADMIN_EMAIL and ADMIN_PASSWORD from .env.local.');
} finally {
  await client.close();
}
