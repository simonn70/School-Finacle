import { randomUUID } from 'node:crypto';
import { db, nativeDatabase } from '@/server/db';
import { allocateAdmissionNumber, ensureAdmissionCounter } from '@/server/db/admissions';
import { audit } from '@/server/audit';
import { studentSchema } from '@/lib/validation';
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
