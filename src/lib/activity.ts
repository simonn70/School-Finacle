import { money, receipt } from './money';
const titles: Record<string, string> = {
  PAYMENT_POSTED: 'Payment recorded',
  PAYMENT_REVERSED: 'Payment reversed',
  CHARGE_ISSUED: 'Student fee issued',
  CHARGE_ADJUSTED: 'Billing adjustment posted',
  SCHEDULE_CREATED: 'Fee schedule created',
  SCHEDULE_APPLIED: 'Class bills issued',
  STUDENT_CREATED: 'Student registered',
  STUDENT_UPDATED: 'Student details updated',
  STUDENT_ENROLLED: 'Student enrollment added',
  GUARDIAN_CREATED: 'Guardian added',
  GUARDIAN_UPDATED: 'Guardian updated',
  GUARDIAN_LINKED: 'Guardian linked to student',
  TEACHER_CREATED: 'Teacher added',
  TEACHER_UPDATED: 'Teacher updated',
  CLASS_SAVED: 'Class saved',
  CLASS_CREATED: 'Class created',
  CLASS_UPDATED: 'Class updated',
  PERIOD_CREATED: 'Academic period created',
  SETTINGS_UPDATED: 'School settings updated',
  USER_CREATED: 'Staff account created',
  USER_ENABLED: 'Staff access enabled',
  USER_DISABLED: 'Staff access disabled',
  PASSWORD_CHANGED: 'Account password changed',
};
export function activityDescription(
  action: string,
  subject: string,
  details: Record<string, unknown>,
  currency: string,
  amount?: number,
  receiptNumber?: unknown,
) {
  const parts = [subject];
  if (amount !== undefined) parts.push(money(amount, currency));
  if (receiptNumber !== undefined) parts.push(receipt(receiptNumber));
  if (action === 'SCHEDULE_APPLIED' && typeof details.studentsBilled === 'number')
    parts.push(
      `${details.studentsBilled} student${details.studentsBilled === 1 ? '' : 's'} billed`,
    );
  return {
    title: titles[action] || 'School record updated',
    description: parts.filter(Boolean).join(' · '),
    reason: typeof details.reason === 'string' ? details.reason : undefined,
    correction: ['PAYMENT_REVERSED', 'CHARGE_ADJUSTED'].includes(action),
  };
}
