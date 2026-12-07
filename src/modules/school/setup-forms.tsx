import type { Row } from '@/server/db';
import { ActionForm } from '@/components/action-form';
import { Field, SelectOptions } from '@/components/ui';
import { WorkflowPage } from '@/components/workflows';
import { classAction, teacherAction, periodAction } from '@/app/actions';
export function ClassForm({
  record,
  teachers,
  teacherId,
  periodId,
  periodName,
}: {
  record?: Row;
  teachers: Row[];
  teacherId?: string;
  periodId: string;
  periodName: string;
}) {
  return (
    <WorkflowPage
      title={record ? 'Edit class' : 'Add a class'}
      description={
        record
          ? 'Update the class name or teacher. Existing enrollments and bills stay with this class.'
          : `Create the class, then enroll students for ${periodName}.`
      }
      backHref="/academics?tab=classes"
      backLabel="Back to classes"
      note="A class can be created without a teacher. Assign one whenever you are ready."
    >
      <ActionForm
        key={record?.id || 'new-class'}
        action={classAction}
        submitLabel={record ? 'Save class' : 'Save class & continue'}
        pendingLabel="Saving class…"
        cancelHref="/academics?tab=classes"
      >
        <input type="hidden" name="classId" value={record?.id || ''} />
        <input type="hidden" name="periodId" value={periodId} />
        <Field label="Class name">
          <input
            name="name"
            defaultValue={String(record?.name || '')}
            placeholder="e.g. Basic 3"
            required
            maxLength={150}
          />
        </Field>
        <Field
          label="Class teacher (optional)"
          hint={
            teachers.length
              ? 'Choose a teacher now, or leave this unassigned.'
              : 'No teachers have been added yet. You can assign one after saving the class.'
          }
        >
          <select name="teacherId" defaultValue={String(record?.teacher_id || teacherId || '')}>
            <SelectOptions rows={teachers} empty="Assign later" />
          </select>
        </Field>
      </ActionForm>
    </WorkflowPage>
  );
}
export function TeacherForm({ record, periodId }: { record?: Row; periodId: string }) {
  return (
    <WorkflowPage
      title={record ? 'Edit teacher' : 'Add a teacher'}
      description="Save the teacher’s contact details, then assign them to a class."
      backHref="/academics?tab=teachers"
      backLabel="Back to teachers"
    >
      <ActionForm
        key={record?.id || 'new-teacher'}
        action={teacherAction}
        submitLabel="Save teacher"
        pendingLabel="Saving teacher…"
        cancelHref="/academics?tab=teachers"
      >
        <input type="hidden" name="teacherId" value={record?.id || ''} />
        <input type="hidden" name="periodId" value={periodId} />
        <Field label="Full name">
          <input name="name" defaultValue={String(record?.name || '')} required maxLength={150} />
        </Field>
        <Field label="Email (optional)">
          <input name="email" type="email" defaultValue={String(record?.email || '')} />
        </Field>
        <Field label="Phone (optional)">
          <input name="phone" defaultValue={String(record?.phone || '')} />
        </Field>
      </ActionForm>
    </WorkflowPage>
  );
}
export function PeriodForm() {
  return (
    <WorkflowPage
      title="Create academic period"
      description="Set the term dates. This period will become your selected workspace period after saving."
      backHref="/academics?tab=periods"
      backLabel="Back to academic periods"
      note="Existing balances and payment history remain available when you create a new term."
    >
      <ActionForm
        action={periodAction}
        submitLabel="Save period & continue"
        pendingLabel="Saving period…"
        cancelHref="/academics?tab=periods"
      >
        <Field label="Period name">
          <input name="name" placeholder="e.g. Term 1 · 2026/2027" required maxLength={150} />
        </Field>
        <Field label="Academic year">
          <input name="academicYear" placeholder="e.g. 2026/2027" required maxLength={150} />
        </Field>
        <div className="form-grid">
          <Field label="Starts on">
            <input name="startsOn" type="date" required />
          </Field>
          <Field label="Ends on">
            <input name="endsOn" type="date" required />
          </Field>
        </div>
      </ActionForm>
    </WorkflowPage>
  );
}
