import { z } from 'zod';
export const id = z.uuid({ error: 'Choose a valid option.' });
export const text = z.string().trim().min(1, 'This field is required.').max(150);
export const optionalText = z.string().trim().max(250).default('');
export const email = z.union([z.email().max(150), z.literal('')]).default('');
export const date = z.iso.date({ error: 'Enter a valid date.' });
export const amount = z
  .string()
  .trim()
  .regex(/^\d{1,10}(\.\d{1,2})?$/, 'Enter an amount with up to two decimal places.')
  .refine(
    (v) => Number(v) > 0 && Number(v) <= 10_000_000_000,
    'Enter an amount greater than zero within the supported limit.',
  );
export const paymentSchema = z
  .object({
    studentId: id,
    periodId: id,
    amount,
    method: z.enum(['CASH', 'BANK', 'MOBILE_MONEY']),
    reference: optionalText,
    paidOn: date,
    idempotencyKey: id,
  })
  .refine((v) => v.method === 'CASH' || v.reference.length > 0, {
    message: 'Enter a bank or mobile money reference.',
    path: ['reference'],
  });
export const birthDate = z
  .union([date, z.literal('')])
  .refine(
    (v) => !v || v <= new Date().toISOString().slice(0, 10),
    'Date of birth cannot be in the future.',
  );
export const studentSchema = z
  .object({
    firstName: text,
    lastName: text,
    dateOfBirth: birthDate,
    gender: z.enum(['FEMALE', 'MALE', 'NOT_SPECIFIED']),
    address: optionalText,
    classId: id,
    periodId: id,
    guardianId: z.union([id, z.literal('')]).default(''),
    guardianName: z.string().trim().max(150).default(''),
    guardianPhone: z.string().trim().max(40).default(''),
    guardianEmail: email,
    relationship: text,
  })
  .superRefine((v, ctx) => {
    if (!v.guardianId && !v.guardianName)
      ctx.addIssue({
        code: 'custom',
        message: 'Enter the guardian’s full name.',
        path: ['guardianName'],
      });
    if (!v.guardianId && !v.guardianPhone)
      ctx.addIssue({
        code: 'custom',
        message: 'Enter the guardian’s phone number.',
        path: ['guardianPhone'],
      });
  });

export const enrollmentSchema = z.object({ studentId: id, classId: id, periodId: id });
export const rolloverSchema = z.object({
  sourcePeriodId: id,
  sourceClassId: id,
  periodId: id,
  classId: id,
  studentIds: z
    .array(id)
    .min(1, 'Select at least one student.')
    .max(500, 'Enroll up to 500 students at a time.'),
});
