import type { StudentOption } from '@/components/student-picker';
export function studentOption(s: Record<string, unknown>): StudentOption {
  return {
    id: String(s.id),
    name: `${s.first_name} ${s.last_name}`,
    admissionNumber: String(s.admission_number),
    className: String(s.class_name || 'Not enrolled'),
    balance: Number(s.total_outstanding ?? Number(s.billed || 0) - Number(s.paid || 0)),
    credit: Number(s.credit || 0),
  };
}
