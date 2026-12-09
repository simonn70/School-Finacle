import { randomUUID } from 'node:crypto';
import { db, nativeDatabase, type Store } from '@/server/db';
import { allocateAdmissionNumber, ensureAdmissionCounter } from '@/server/db/admissions';
import { audit } from '@/server/audit';
import { DomainError } from '@/modules/finance/service';
import { enrollmentSchema, rolloverSchema, studentSchema } from '@/lib/validation';
export async function registerStudent(actor: string, input: unknown) {
  const data = studentSchema.parse(input);
  for (let attempt = 0; attempt < 3; attempt++) {
    await ensureAdmissionCounter(await nativeDatabase());
    try {
      return await db().transaction(async (tx) => {
        const admissionNumber = await allocateAdmissionNumber(tx);
        const id = randomUUID();
        await tx.insert('students', {
          id,
          admission_number: admissionNumber,
          first_name: data.firstName,
          last_name: data.lastName,
          date_of_birth: data.dateOfBirth || null,
          gender: data.gender,
          address: data.address,
        });
        let guardianId = data.guardianId;
        if (!guardianId) {
          guardianId = randomUUID();
          await tx.insert('guardians', {
            id: guardianId,
            name: data.guardianName,
            phone: data.guardianPhone,
            email: data.guardianEmail || null,
          });
        }
        await tx.insert('student_guardians', {
          student_id: id,
          guardian_id: guardianId,
          relationship: data.relationship,
          is_primary: true,
        });
        await tx.insert('enrollments', {
          student_id: id,
          period_id: data.periodId,
          class_id: data.classId,
        });
        await audit(tx, actor, 'STUDENT_CREATED', 'student', id, { admissionNumber });
        return { id, admissionNumber, periodId: data.periodId };
      });
    } catch (error) {
      const duplicate = error as { code?: number; keyPattern?: Record<string, unknown> };
      // A concurrent manual correction/import can take the candidate after the snapshot starts.
      if (duplicate.code !== 11000 || !duplicate.keyPattern?.admission_number || attempt === 2)
        throw error;
    }
  }
  throw new Error('Could not assign an admission number. Please try again.');
}

// Enroll the existing identity; never copy students, guardians, charges or payments.
export async function enrollStudent(actor: string, input: unknown) {
  const data = enrollmentSchema.parse(input);
  return db().transaction((tx) => addEnrollment(tx, actor, data));
}
async function addEnrollment(
  tx: Store,
  actor: string,
  data: { studentId: string; classId: string; periodId: string },
  sourcePeriodId?: string,
) {
  const student = await tx.update(
    'students',
    { id: data.studentId },
    { $inc: { finance_version: 1 } },
  );
  if (!student) throw new DomainError('Student not found.');
  if (student.status !== 'ACTIVE')
    throw new DomainError('Only active students can be enrolled. Update their status first.');
  const existing = await tx.findOne('enrollments', {
    student_id: data.studentId,
    period_id: data.periodId,
  });
  // Retrying an enrollment is safe, and a different class is never silently overwritten.
  if (existing) return { created: false, differentClass: existing.class_id !== data.classId };
  await tx.insert('enrollments', {
    student_id: data.studentId,
    period_id: data.periodId,
    class_id: data.classId,
  });
  await audit(tx, actor, 'STUDENT_ENROLLED', 'student', data.studentId, {
    classId: data.classId,
    periodId: data.periodId,
    ...(sourcePeriodId ? { sourcePeriodId } : {}),
  });
  return { created: true, differentClass: false };
}
export async function rolloverStudents(actor: string, input: unknown) {
  const data = rolloverSchema.parse(input);
  return db().transaction(async (tx) => {
    const source = await tx.findOne('periods', { id: data.sourcePeriodId });
    const target = await tx.findOne('periods', { id: data.periodId });
    if (!source || !target) throw new DomainError('Choose existing academic periods.');
    if (String(target.starts_on) <= String(source.starts_on))
      throw new DomainError(
        'The destination period must start after the source period.',
        'periodId',
      );
    if (!(await tx.findOne('classes', { id: data.classId })))
      throw new DomainError('Destination class not found.', 'classId');
    let enrolled = 0,
      skipped = 0;
    // Stable lock order also makes overlapping class batches safe to retry.
    for (const studentId of [...new Set(data.studentIds)].sort()) {
      if (
        !(await tx.findOne('enrollments', {
          student_id: studentId,
          period_id: data.sourcePeriodId,
          class_id: data.sourceClassId,
        }))
      )
        throw new DomainError(
          'A selected student is no longer in the source class. Reload the list and try again.',
        );
      const result = await addEnrollment(
        tx,
        actor,
        { studentId, periodId: data.periodId, classId: data.classId },
        data.sourcePeriodId,
      );
      if (result.created) enrolled++;
      else skipped++;
    }
    return { enrolled, skipped };
  });
}
