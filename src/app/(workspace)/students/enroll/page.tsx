import { requireFinance } from '@/server/auth';
import { db, number } from '@/server/db';
import { schoolContext, studentBalances } from '@/modules/school/queries';
import { StudentNav } from '@/components/workflows';
import { PageHeading, Panel, Field, SelectOptions, Empty } from '@/components/ui';
import { EnrollmentSelection } from '@/modules/students/enrollment-selection';
import { rolloverAction } from '@/app/actions';
export default async function EnrollPage({
  searchParams,
}: {
  searchParams: Promise<{
    period?: string;
    sourcePeriod?: string;
    sourceClass?: string;
    class?: string;
  }>;
}) {
  await requireFinance();
  const search = await searchParams,
    ctx = await schoolContext(search.period);
  if (!ctx.period) return <Empty title="Create an academic period first" href="/academics" />;
  const periodId = String(ctx.period.id);
  const earlier = ctx.periods.filter((p) => String(p.starts_on) < String(ctx.period!.starts_on));
  const source = earlier.find((p) => p.id === search.sourcePeriod) || earlier[0];
  const sourceClass = ctx.classes.find((c) => c.id === search.sourceClass);
  const targetClass = ctx.classes.find((c) => c.id === search.class);
  const [students, enrollments] =
    source && sourceClass && targetClass
      ? await Promise.all([
          studentBalances(source.id),
          db().find('enrollments', { period_id: periodId }),
        ])
      : [[], []];
  const candidates = students
    .filter((s) => s.status === 'ACTIVE' && s.class_id === sourceClass?.id)
    .map((s) => {
      const existing = enrollments.find((e) => e.student_id === s.id);
      return {
        id: s.id,
        name: `${s.first_name} ${s.last_name}`,
        admission: String(s.admission_number),
        balance: number(s.total_outstanding),
        enrolledClass: existing
          ? String(ctx.classes.find((c) => c.id === existing.class_id)?.name || 'Already enrolled')
          : '',
      };
    });
  return (
    <>
      <PageHeading
        title="Enroll existing students"
        description={`Move students into ${ctx.period.name} using their existing admission numbers and guardian records.`}
      />
      <StudentNav active="Enroll existing students" />
      <p className="alert neutral">
        Earlier unpaid fees stay on the original term’s charges and appear alongside new-term
        balances. Enrollment does not issue new fees. Payments continue to settle the oldest dues
        first.
      </p>
      <Panel
        title="Choose source and destination"
        description={`Destination period: ${ctx.period.name}. Change the selected period in the header to enroll into another term.`}
      >
        {source ? (
          <form method="get" className="form">
            <input type="hidden" name="period" value={periodId} />
            <div className="form-grid">
              <Field label="Source period">
                <select name="sourcePeriod" defaultValue={source.id}>
                  <SelectOptions rows={earlier} />
                </select>
              </Field>
              <Field label="Source class">
                <select name="sourceClass" required defaultValue={sourceClass?.id || ''}>
                  <SelectOptions rows={ctx.classes} empty="Choose source class" />
                </select>
              </Field>
              <Field label="Destination class">
                <select name="class" required defaultValue={targetClass?.id || ''}>
                  <SelectOptions rows={ctx.classes} empty="Choose destination class" />
                </select>
              </Field>
            </div>
            <button className="button" type="submit">
              Review students
            </button>
          </form>
        ) : (
          <p className="form-hint">
            There is no earlier academic period to copy enrollment from. Open an existing student’s
            Details & enrollment tab to enroll them individually, or create the next period in
            school setup.
          </p>
        )}
      </Panel>
      {source && sourceClass && targetClass && (
        <Panel
          title={`${sourceClass.name} → ${targetClass.name}`}
          description={`${source.name} → ${ctx.period.name}. Already enrolled students are skipped; their class is preserved.`}
        >
          <EnrollmentSelection
            key={`${source.id}-${sourceClass.id}-${periodId}-${targetClass.id}`}
            candidates={candidates}
            sourcePeriodId={source.id}
            sourceClassId={sourceClass.id}
            periodId={periodId}
            classId={targetClass.id}
            currency={String(ctx.settings.currency)}
            action={rolloverAction}
          />
        </Panel>
      )}
    </>
  );
}
