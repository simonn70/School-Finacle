'use server';
import { cookies } from 'next/headers';
import { withPeriod, PERIOD_COOKIE } from '@/lib/period';
import { validationState, type ActionState } from '@/lib/form-state';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { authenticate, endSession, requireUser, requireFinance } from '@/server/auth';
import { db } from '@/server/db';
import { DatabaseConfigurationError } from '@/server/db/connection';
import { audit } from '@/server/audit';
import { text, optionalText, email, date, id, amount, birthDate } from '@/lib/validation';
import { enrollStudent, rolloverStudents, registerStudent } from '@/modules/students/service';
import { toMinor } from '@/lib/money';
import {
  postPayment,
  issueCharge,
  reversePayment,
  adjustCharge,
  applySchedule,
  DomainError,
} from '@/modules/finance/service';
export type { ActionState } from '@/lib/form-state';
const fields = (f: FormData) => Object.fromEntries(f.entries());
function errorState(error: unknown): ActionState {
  if (error instanceof z.ZodError) return validationState(error);
  if (error instanceof DomainError)
    return {
      error: error.message,
      ...(error.field ? { fieldErrors: { [error.field]: [error.message] } } : {}),
    };
  if (error instanceof Error && error.message.startsWith('You do not have permission'))
    return { error: error.message };
  const code = (error as { code?: number })?.code;
  if (code === 11000) {
    const keys = Object.keys((error as { keyPattern?: Record<string, unknown> }).keyPattern || {});
    const names: Record<string, string> = {
      admission_number: 'admissionNumber',
      email: 'email',
      reference: 'reference',
      period_id: 'periodId',
      name: 'name',
    };
    const field = keys.map((key) => names[key]).find(Boolean);
    const message = keys.includes('reference')
      ? 'This bank or mobile money reference is already recorded.'
      : keys.includes('admission_number')
        ? 'This admission number is already in use.'
        : 'A record with these details already exists.';
    return { error: message, ...(field ? { fieldErrors: { [field]: [message] } } : {}) };
  }
  console.error('Action failed', error instanceof Error ? error.message : 'Unknown error');
  return { error: 'Unable to save. Please check your details and try again.' };
}
const refresh = () => revalidatePath('/', 'layout');
export async function loginAction(_: ActionState, form: FormData): Promise<ActionState> {
  const parsed = z
    .object({ email: z.email().max(150), password: z.string().min(1).max(200) })
    .safeParse(fields(form));
  if (!parsed.success) return validationState(parsed.error);
  let result;
  try {
    result = await authenticate(parsed.data.email, parsed.data.password);
  } catch (error) {
    if (!(error instanceof DatabaseConfigurationError)) throw error;
    console.error(JSON.stringify({ event: 'SIGN_IN_CONFIGURATION_ERROR', code: error.code }));
    return {
      error:
        'Sign-in is unavailable because the server database connection is not configured. Contact your administrator.',
    };
  }
  if ('error' in result) return result;
  redirect('/');
}
export async function logoutAction() {
  await endSession();
  redirect('/login');
}
export async function createStudentAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireFinance();
  let student;
  try {
    student = await registerStudent(user.id, fields(form));
  } catch (error) {
    return errorState(error);
  }
  refresh();
  redirect(`/students/${student.id}?created=1&period=${student.periodId}#saved`);
}

export async function updateStudentAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireFinance();
  try {
    const v = z
      .object({
        studentId: id,
        firstName: text,
        lastName: text,
        admissionNumber: text,
        address: optionalText,
        dateOfBirth: birthDate,
        gender: z.enum(['FEMALE', 'MALE', 'NOT_SPECIFIED']),
        status: z.enum(['ACTIVE', 'INACTIVE', 'GRADUATED']),
      })
      .parse(fields(form));
    await db().transaction(async (tx) => {
      await tx.update(
        'students',
        { id: v.studentId },
        {
          $set: {
            first_name: v.firstName,
            last_name: v.lastName,
            admission_number: v.admissionNumber,
            address: v.address,
            date_of_birth: v.dateOfBirth || null,
            gender: v.gender,
            status: v.status,
          },
        },
      );
      await audit(tx, user.id, 'STUDENT_UPDATED', 'student', v.studentId);
    });
    refresh();
    return { success: 'Student details updated.' };
  } catch (e) {
    return errorState(e);
  }
}
export async function enrollAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireFinance();
  try {
    const v = z.object({ studentId: id, classId: id, periodId: id }).parse(fields(form));
    const result = await enrollStudent(user.id, v);
    if (result.differentClass)
      return {
        error:
          'This student is already enrolled in another class for this period. The existing enrollment was kept.',
      };
    refresh();
    return {
      success: result.created
        ? 'Enrollment saved. Previous enrollments and balances are preserved. Issue the new period’s fees separately.'
        : 'This student is already enrolled in this class for this period.',
      nextActions: [
        {
          label: 'Set class fees',
          href: `/billing?task=schedule&class=${v.classId}&period=${v.periodId}`,
        },
        { label: 'View class students', href: `/students?class=${v.classId}&period=${v.periodId}` },
      ],
    };
  } catch (e) {
    return errorState(e);
  }
}
export async function rolloverAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireFinance();
  try {
    const result = await rolloverStudents(user.id, {
      ...fields(form),
      studentIds: form.getAll('studentIds'),
    });
    refresh();
    return {
      success: `${result.enrolled} student${result.enrolled === 1 ? '' : 's'} enrolled. ${result.skipped} already enrolled and skipped. Earlier balances remain linked to their original periods. New fees must be issued separately.`,
      nextActions: [
        {
          label: 'Review enrolled students',
          href: `/students?class=${form.get('classId')}&period=${form.get('periodId')}`,
        },
        {
          label: 'Set and issue class fees',
          href: `/billing?class=${form.get('classId')}&period=${form.get('periodId')}`,
        },
      ],
    };
  } catch (error) {
    return errorState(error);
  }
}

export async function guardianAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireFinance();
  let destination = '';
  try {
    const v = z
      .object({
        name: text,
        phone: text,
        email,
        address: optionalText,
        guardianId: z.union([id, z.literal('')]),
      })
      .parse(fields(form));
    const gid = v.guardianId || randomUUID();
    await db().transaction(async (tx) => {
      if (v.guardianId)
        await tx.update(
          'guardians',
          { id: gid },
          { $set: { name: v.name, phone: v.phone, email: v.email || null, address: v.address } },
        );
      else
        await tx.insert('guardians', {
          id: gid,
          name: v.name,
          phone: v.phone,
          email: v.email || null,
          address: v.address,
        });
      await audit(
        tx,
        user.id,
        v.guardianId ? 'GUARDIAN_UPDATED' : 'GUARDIAN_CREATED',
        'guardian',
        gid,
      );
    });
    refresh();
    if (v.guardianId)
      return {
        success: 'Guardian updated.',
        nextActions: [
          { label: 'Register a student with this guardian', href: `/students/new?guardian=${gid}` },
        ],
      };
    destination = await workflowReturn(`/guardians?saved=${gid}`, form);
  } catch (e) {
    return errorState(e);
  }
  redirect(destination + '#saved');
}
export async function linkGuardianAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireFinance();
  try {
    const v = z.object({ studentId: id, guardianId: id, relationship: text }).parse(fields(form));
    await db().transaction(async (tx) => {
      await tx.insert('student_guardians', {
        student_id: v.studentId,
        guardian_id: v.guardianId,
        relationship: v.relationship,
      });
      await audit(tx, user.id, 'GUARDIAN_LINKED', 'student', v.studentId, {
        guardianId: v.guardianId,
      });
    });
    refresh();
    return {
      success: 'Guardian linked to student.',
      nextActions: [{ label: 'View guardian directory', href: '/guardians' }],
    };
  } catch (e) {
    return errorState(e);
  }
}
export async function teacherAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(['ADMIN']);
  let destination = '';
  try {
    const v = z
      .object({
        teacherId: z.union([id, z.literal('')]).default(''),
        name: text,
        email,
        phone: optionalText,
      })
      .parse(fields(form));
    const tid = v.teacherId || randomUUID();
    await db().transaction(async (tx) => {
      if (v.teacherId) {
        if (
          !(await tx.update(
            'teachers',
            { id: tid },
            { $set: { name: v.name, email: v.email || null, phone: v.phone } },
          ))
        )
          throw new DomainError('Teacher not found. Return to school setup and try again.');
      } else
        await tx.insert('teachers', {
          id: tid,
          name: v.name,
          email: v.email || null,
          phone: v.phone,
        });
      await audit(tx, user.id, v.teacherId ? 'TEACHER_UPDATED' : 'TEACHER_CREATED', 'teacher', tid);
    });
    destination = await workflowReturn(`/academics?tab=teachers&saved=teacher&id=${tid}`, form);
  } catch (error) {
    return errorState(error);
  }
  refresh();
  redirect(destination + '#saved');
}

export async function classAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(['ADMIN']);
  let destination = '';
  try {
    const v = z
      .object({
        name: text,
        teacherId: z.union([id, z.literal('')]),
        classId: z.union([id, z.literal('')]),
      })
      .parse(fields(form));
    const cid = v.classId || randomUUID();
    await db().transaction(async (tx) => {
      if (v.classId) {
        if (
          !(await tx.update(
            'classes',
            { id: cid },
            { $set: { name: v.name, teacher_id: v.teacherId || null } },
          ))
        )
          throw new DomainError('Class not found. Return to school setup and try again.');
      } else await tx.insert('classes', { id: cid, name: v.name, teacher_id: v.teacherId || null });
      await audit(tx, user.id, v.classId ? 'CLASS_UPDATED' : 'CLASS_CREATED', 'class', cid);
    });
    destination = await workflowReturn(`/academics?tab=classes&saved=class&id=${cid}`, form);
  } catch (error) {
    return errorState(error);
  }
  refresh();
  redirect(destination + '#saved');
}

export async function periodAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(['ADMIN']);
  let pid = '';
  try {
    const v = z
      .object({ name: text, academicYear: text, startsOn: date, endsOn: date })
      .parse(fields(form));
    if (v.endsOn < v.startsOn)
      return {
        error: 'End date must follow the start date.',
        fieldErrors: { endsOn: ['Choose a date on or after the start date.'] },
      };
    pid = randomUUID();
    await db().transaction(async (tx) => {
      await tx.insert('periods', {
        id: pid,
        name: v.name,
        academic_year: v.academicYear,
        starts_on: v.startsOn,
        ends_on: v.endsOn,
      });
      await audit(tx, user.id, 'PERIOD_CREATED', 'period', pid);
    });
    (await cookies()).set(PERIOD_COOKIE, pid, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
    });
  } catch (error) {
    return errorState(error);
  }
  refresh();
  redirect(`/academics?tab=periods&saved=period&id=${pid}&period=${pid}#saved`);
}

export async function scheduleAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireFinance();
  let destination = '';
  try {
    const v = z
      .object({ name: text, classId: id, periodId: id, amount, dueOn: date })
      .parse(fields(form));
    const sid = randomUUID();
    await db().transaction(async (tx) => {
      await tx.insert('fee_schedules', {
        id: sid,
        name: v.name,
        class_id: v.classId,
        period_id: v.periodId,
        amount: toMinor(v.amount),
        due_on: v.dueOn,
      });
      await audit(tx, user.id, 'SCHEDULE_CREATED', 'fee_schedule', sid);
    });
    destination = `/billing?saved=schedule&schedule=${sid}&class=${v.classId}&period=${v.periodId}#saved`;
  } catch (error) {
    return errorState(error);
  }
  refresh();
  redirect(destination);
}

export async function applyScheduleAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireFinance();
  try {
    const scheduleId = id.parse(form.get('scheduleId'));
    const schedule = await db().findOne('fee_schedules', { id: scheduleId });
    const count = await applySchedule(user.id, scheduleId);
    refresh();
    return {
      success: `Issued charges to ${count} student${count === 1 ? '' : 's'}. Previously billed students were skipped.`,
      nextActions: schedule
        ? [
            {
              label: 'Review class balances',
              href: `/students?class=${schedule.class_id}&period=${schedule.period_id}`,
            },
            { label: 'Record payment', href: `/payments/new?period=${schedule.period_id}` },
          ]
        : [],
    };
  } catch (e) {
    return errorState(e);
  }
}
export async function chargeAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireFinance();
  try {
    const v = z
      .object({ studentId: id, periodId: id, description: text, amount, dueOn: date })
      .parse(fields(form));
    await issueCharge(user.id, v);
    refresh();
    return {
      success: 'Charge issued. Available student credit has been applied.',
      nextActions: [
        {
          label: 'View student statement',
          href: `/students/${v.studentId}?view=statement&period=${v.periodId}`,
        },
        {
          label: 'Record payment',
          href: `/payments/new?student=${v.studentId}&period=${v.periodId}`,
        },
      ],
    };
  } catch (e) {
    return errorState(e);
  }
}
export async function paymentAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireFinance();
  let payment;
  try {
    payment = await postPayment(user.id, fields(form));
  } catch (e) {
    return errorState(e);
  }
  refresh();
  redirect(`/payments/${payment.id}?created=1#saved`);
}
export async function reversePaymentAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(['ADMIN']);
  if (form.get('confirmAction') !== 'confirmed')
    return { error: 'Review and confirm the payment reversal before continuing.' };
  try {
    const v = z
      .object({
        paymentId: id,
        reason: text.min(5),
        confirmAction: z.literal('confirmed', {
          error: 'Review and confirm the payment reversal before continuing.',
        }),
      })
      .parse(fields(form));
    await reversePayment(user.id, v.paymentId, v.reason);
    refresh();
    return { success: 'Payment reversed. The original receipt and audit trail are preserved.' };
  } catch (e) {
    return errorState(e);
  }
}
export async function adjustmentAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(['ADMIN']);
  try {
    const v = z
      .object({
        chargeId: id,
        amount,
        direction: z.enum(['DISCOUNT', 'ADDITIONAL']),
        reason: text.min(5),
      })
      .parse(fields(form));
    await adjustCharge(
      user.id,
      v.chargeId,
      toMinor(v.amount) * (v.direction === 'DISCOUNT' ? -1 : 1),
      v.reason,
    );
    refresh();
    return { success: 'Adjustment posted.' };
  } catch (e) {
    return errorState(e);
  }
}
export async function settingsAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(['ADMIN']);
  try {
    const v = z.object({ schoolName: text }).parse(fields(form));
    await db().transaction(async (tx) => {
      await tx.update('settings', { id: '1' }, { $set: { school_name: v.schoolName } });
      await audit(tx, user.id, 'SETTINGS_UPDATED', 'settings', '1');
    });
    refresh();
    return { success: 'School name updated.' };
  } catch (e) {
    return errorState(e);
  }
}
export async function userAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(['ADMIN']);
  try {
    const v = z
      .object({
        name: text,
        email: z.email().max(150),
        password: z.string().min(12, 'Use at least 12 characters.').max(72),
        role: z.enum(['ADMIN', 'FINANCE', 'VIEWER']),
      })
      .parse(fields(form));
    const passwordHash = await bcrypt.hash(v.password, 12);
    await db().transaction(async (tx) => {
      const uid = randomUUID();
      await tx.insert('users', {
        id: uid,
        name: v.name,
        email: v.email.toLowerCase(),
        password_hash: passwordHash,
        role: v.role,
      });
      await audit(tx, user.id, 'USER_CREATED', 'user', uid, { role: v.role });
    });
    refresh();
    return {
      success: `${v.name} can now sign in with the initial credentials you provided.`,
      nextActions: [{ label: 'Review staff accounts', href: '/settings#staff-accounts' }],
    };
  } catch (e) {
    return errorState(e);
  }
}
export async function toggleAccountAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(['ADMIN']);
  try {
    const v = z.object({ userId: id, active: z.enum(['true', 'false']) }).parse(fields(form));
    if (v.userId === user.id) return { error: 'You cannot disable your own account.' };
    await db().transaction(async (tx) => {
      await tx.update('users', { id: v.userId }, { $set: { active: v.active === 'true' } });
      if (v.active === 'false') await tx.remove('sessions', { user_id: v.userId });
      await audit(
        tx,
        user.id,
        v.active === 'true' ? 'USER_ENABLED' : 'USER_DISABLED',
        'user',
        v.userId,
      );
    });
    refresh();
    return {
      success: v.active === 'true' ? 'Account enabled.' : 'Account disabled and sessions revoked.',
    };
  } catch (e) {
    return errorState(e);
  }
}
export async function changePasswordAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  try {
    const v = z
      .object({ currentPassword: z.string().max(200), newPassword: z.string().min(12).max(72) })
      .parse(fields(form));
    const account = await db().findOne('users', { id: user.id });
    if (!(await bcrypt.compare(v.currentPassword, String(account?.password_hash || ''))))
      return {
        error: 'Current password is incorrect.',
        fieldErrors: { currentPassword: ['Enter your current password.'] },
      };
    const hash = await bcrypt.hash(v.newPassword, 12);
    await db().transaction(async (tx) => {
      await tx.update('users', { id: user.id }, { $set: { password_hash: hash } });
      await tx.remove('sessions', { user_id: user.id });
      await audit(tx, user.id, 'PASSWORD_CHANGED', 'user', user.id);
    });
  } catch (e) {
    return errorState(e);
  }
  await endSession();
  redirect('/login');
}

export async function selectPeriodAction(periodId: string): Promise<ActionState> {
  await requireUser();
  if (!id.safeParse(periodId).success || !(await db().findOne('periods', { id: periodId })))
    return { error: 'Choose an existing academic period.' };
  (await cookies()).set(PERIOD_COOKIE, periodId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  });
  return { success: 'Academic period selected.' };
}

export async function changePeriodAction(_: ActionState, form: FormData): Promise<ActionState> {
  const periodId = String(form.get('workspacePeriod') || '');
  const result = await selectPeriodAction(periodId);
  if (result.error) return result;
  const requested = String(form.get('returnTo') || '/');
  // Redirect only to this application's paths, never a caller-supplied external host.
  const target = new URL(
    requested.startsWith('/') && !requested.startsWith('//') ? requested : '/',
    'http://schoolledger.local',
  );
  target.searchParams.set('period', periodId);
  target.searchParams.delete('page');
  redirect(`${target.pathname}${target.search}${target.hash}`);
}

async function workflowReturn(path: string, form: FormData) {
  const candidate = String(
    form.get('periodId') || (await cookies()).get(PERIOD_COOKIE)?.value || '',
  );
  return withPeriod(path, id.safeParse(candidate).success ? candidate : '');
}
