import { nativeDatabase } from '@/server/db';
import { admissionNumberPreview } from '@/server/db/admissions';
import { requireFinance } from '@/server/auth';
import { schoolContext } from '@/modules/school/queries';
import { ActionForm } from '@/components/action-form';
import { Field, SelectOptions, Empty } from '@/components/ui';
import { WorkflowPage } from '@/components/workflows';
import { GuardianFields } from '@/components/guardian-fields';
import { createStudentAction } from '@/app/actions';
export default async function NewStudent({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; class?: string; guardian?: string }>;
}) {
  await requireFinance();
  const search = await searchParams,
    ctx = await schoolContext(search.period),
    selectedClass = ctx.classes.find((c) => c.id === search.class);
  if (!ctx.classes.length || !ctx.period)
    return (
      <Empty
        title="Set up classes and an academic period first"
        href="/academics"
        label="Open school setup"
      />
    );
  const admissionNumber = await admissionNumberPreview(await nativeDatabase());
  const backHref = selectedClass ? '/academics?tab=classes' : '/students';
  return (
    <WorkflowPage
      title="Add a student"
      description={
        selectedClass
          ? `Enroll a student in ${selectedClass.name} for ${ctx.period.name}.`
          : 'Create the student, their guardian link and enrollment together.'
      }
      backHref={backHref}
      backLabel={selectedClass ? 'Back to classes' : 'Back to students'}
      note="Registration does not issue fees. After saving, continue to class billing or add another student."
    >
      <ActionForm
        action={createStudentAction}
        submitLabel="Save student & continue"
        pendingLabel="Registering student…"
        cancelHref={backHref}
      >
        <p className="form-context">
          Academic period: <strong>{String(ctx.period.name)}</strong>
        </p>
        <input type="hidden" name="periodId" value={ctx.period.id} />
        <div className="form-grid">
          <Field label="First name">
            <input name="firstName" required maxLength={150} />
          </Field>
          <Field label="Last name">
            <input name="lastName" required maxLength={150} />
          </Field>
          <Field
            label="Admission number"
            hint="Generated automatically and confirmed when you save."
          >
            <input name="admissionNumber" value={admissionNumber} readOnly aria-readonly="true" />
          </Field>
          <Field label="Class">
            <select name="classId" defaultValue={selectedClass?.id || ''} required>
              <SelectOptions rows={ctx.classes} empty="Choose a class" />
            </select>
          </Field>
          <Field label="Date of birth (optional)">
            <input type="date" name="dateOfBirth" max={new Date().toISOString().slice(0, 10)} />
          </Field>
          <Field label="Gender">
            <select name="gender">
              <option value="NOT_SPECIFIED">Not specified</option>
              <option value="FEMALE">Female</option>
              <option value="MALE">Male</option>
            </select>
          </Field>
          <Field label="Address (optional)">
            <input name="address" maxLength={250} />
          </Field>
        </div>
        <h2 className="form-section-title">Primary guardian</h2>
        <GuardianFields
          guardians={ctx.guardians.map((g) => ({
            id: g.id,
            name: String(g.name),
            phone: String(g.phone),
          }))}
          defaultGuardianId={search.guardian}
        />
        <Field label="Relationship">
          <input name="relationship" required defaultValue="Parent" maxLength={150} />
        </Field>
      </ActionForm>
    </WorkflowPage>
  );
}
