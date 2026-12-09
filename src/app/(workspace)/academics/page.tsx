import { enrollmentCounts } from '@/modules/school/registers';
import { setupStatus } from '@/modules/school/overview';
import { ClassForm, TeacherForm, PeriodForm } from '@/modules/school/setup-forms';
import { requireUser } from '@/server/auth';
import { schoolContext } from '@/modules/school/queries';
import { dateLabel } from '@/lib/money';
import { PeriodLink as Link } from '@/components/period-context';
import { PageHeading, Panel, Empty, Badge } from '@/components/ui';
import { AdminNav, AreaNav, SetupGuide, SavedNotice } from '@/components/workflows';
export default async function AcademicsPage({
  searchParams,
}: {
  searchParams: Promise<{
    period?: string;
    tab?: string;
    task?: string;
    id?: string;
    saved?: string;
    teacher?: string;
  }>;
}) {
  const search = await searchParams,
    user = await requireUser(),
    ctx = await schoolContext(search.period),
    admin = user.role === 'ADMIN',
    periodId = ctx.period?.id || '';
  if (search.task) {
    await requireUser(['ADMIN']);
    if (search.task === 'period') return <PeriodForm />;
    const record =
      search.task === 'class'
        ? ctx.classes.find((c) => c.id === search.id)
        : ctx.teachers.find((t) => t.id === search.id);
    if (search.id && !record)
      return (
        <Empty
          title="This record could not be found"
          href="/academics"
          label="Back to school setup"
        />
      );
    if (search.task === 'class') {
      if (!ctx.period)
        return (
          <Empty
            title="Create an academic period first"
            description="Choose the term before adding classes and students."
            href="/academics?task=period"
            label="Create academic period"
          />
        );
      return (
        <ClassForm
          record={record}
          teachers={ctx.teachers}
          teacherId={ctx.teachers.find((t) => t.id === search.teacher)?.id}
          periodId={periodId}
          periodName={String(ctx.period.name)}
        />
      );
    }
    if (search.task === 'teacher') return <TeacherForm record={record} periodId={periodId} />;
  }
  const tab = ['periods', 'teachers'].includes(search.tab || '') ? search.tab : 'classes';
  const [counts, status] = await Promise.all([
    enrollmentCounts(periodId || null),
    setupStatus(periodId),
  ]);
  const savedClass =
      search.saved === 'class' ? ctx.classes.find((c) => c.id === search.id) : undefined,
    savedTeacher =
      search.saved === 'teacher' ? ctx.teachers.find((t) => t.id === search.id) : undefined,
    savedPeriod =
      search.saved === 'period' ? ctx.periods.find((p) => p.id === search.id) : undefined;
  return (
    <>
      <PageHeading
        title="School setup"
        description="Prepare the term, classes and enrollment before issuing fees."
      >
        {admin && (
          <Link
            className="button primary"
            href={`/academics?task=${tab === 'periods' ? 'period' : tab === 'teachers' ? 'teacher' : 'class'}`}
          >
            {tab === 'periods'
              ? 'Create academic period'
              : tab === 'teachers'
                ? 'Add teacher'
                : 'Add class'}
          </Link>
        )}
      </PageHeading>
      <AdminNav active="School setup" admin={admin} />
      {savedClass && (
        <SavedNotice
          title={`${savedClass.name} saved`}
          description={`The class is ready. ${savedClass.teacher_name ? 'Teacher: ' + savedClass.teacher_name + '.' : 'You can assign a teacher later.'} Next, enroll students for ${ctx.period?.name || 'the term'}.`}
          dismissHref="/academics?tab=classes"
          actions={[
            { label: 'Enroll existing students', href: `/students/enroll?class=${savedClass.id}` },
            { label: 'Add new student', href: `/students/new?class=${savedClass.id}` },
            { label: 'Set class fees', href: `/billing?task=schedule&class=${savedClass.id}` },
            { label: 'Add another class', href: '/academics?task=class' },
          ]}
        />
      )}
      {savedTeacher && (
        <SavedNotice
          title={`${savedTeacher.name} saved`}
          description="The teacher is ready to be assigned. Open an existing class to assign them, or create a class with this teacher."
          dismissHref="/academics?tab=teachers"
          actions={[
            { label: 'View classes', href: '/academics?tab=classes' },
            {
              label: 'Create class with this teacher',
              href: `/academics?task=class&teacher=${savedTeacher.id}`,
            },
          ]}
        />
      )}
      {savedPeriod && (
        <SavedNotice
          title={`${savedPeriod.name} selected`}
          description="Your new academic period is saved and selected throughout the workspace. Continue with classes and student enrollment."
          dismissHref="/academics?tab=periods"
          actions={[
            {
              label: ctx.classes.length ? 'Enroll existing students' : 'Add a class',
              href: ctx.classes.length ? '/students/enroll' : '/academics?task=class',
            },
            { label: 'View classes', href: '/academics?tab=classes' },
          ]}
        />
      )}
      <SetupGuide status={status} role={user.role} />
      <AreaNav
        label="Academic setup sections"
        active={
          tab === 'periods'
            ? 'Academic periods'
            : tab === 'teachers'
              ? 'Teachers (optional)'
              : 'Classes'
        }
        items={[
          { label: 'Classes', href: '/academics?tab=classes' },
          { label: 'Academic periods', href: '/academics?tab=periods' },
          { label: 'Teachers (optional)', href: '/academics?tab=teachers' },
        ]}
      />
      {tab === 'classes' && (
        <Panel
          title="Classes"
          description={`Student counts are for ${ctx.period?.name || 'the selected term'}.`}
        >
          {ctx.classes.length ? (
            <div className="table-scroll" role="region" aria-label="Classes" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th>Class</th>
                    <th>Teacher</th>
                    <th>Enrolled students</th>
                    <th>Next action</th>
                  </tr>
                </thead>
                <tbody>
                  {ctx.classes.map((c) => (
                    <tr key={c.id} className={savedClass?.id === c.id ? 'highlight-row' : ''}>
                      <td>
                        <strong>{String(c.name)}</strong>
                        {admin && (
                          <Link
                            className="cell-sub text-link"
                            href={`/academics?task=class&id=${c.id}`}
                          >
                            Edit class
                          </Link>
                        )}
                      </td>
                      <td>{String(c.teacher_name || 'Assign later')}</td>
                      <td>
                        <Link href={`/students?class=${c.id}`}>
                          {String(counts.rows.find((r) => r.class_id === c.id)?.count || 0)}{' '}
                          students
                        </Link>
                      </td>
                      <td>
                        {user.role !== 'VIEWER' ? (
                          <div className="inline-actions">
                            <Link className="text-link" href={`/students/new?class=${c.id}`}>
                              Add student
                            </Link>
                            <Link
                              className="text-link"
                              href={`/billing?task=schedule&class=${c.id}`}
                            >
                              Set fees
                            </Link>
                          </div>
                        ) : (
                          <Link href={`/students?class=${c.id}`}>View students</Link>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty
              title="Add your first class"
              description="Create a class, then enroll students. A teacher is optional."
              href={admin ? '/academics?task=class' : undefined}
              label="Add class"
            />
          )}
        </Panel>
      )}
      {tab === 'periods' && (
        <Panel title="Academic periods">
          <div className="record-list">
            {ctx.periods.map((p) => (
              <div key={p.id} className="row">
                <div>
                  <strong>{String(p.name)}</strong>
                  <small>
                    {String(p.academic_year)} · {dateLabel(String(p.starts_on))} –{' '}
                    {dateLabel(String(p.ends_on))}
                  </small>
                </div>
                {p.id === periodId ? (
                  <Badge tone="success">Selected</Badge>
                ) : (
                  <Link className="text-link" href={`/academics?tab=periods&period=${p.id}`}>
                    View this period
                  </Link>
                )}
              </div>
            ))}
          </div>
          {!ctx.periods.length && (
            <Empty
              title="Create your first academic period"
              href={admin ? '/academics?task=period' : undefined}
              label="Create period"
            />
          )}
        </Panel>
      )}
      {tab === 'teachers' && (
        <Panel
          title="Teachers"
          description="Teacher assignments are optional. Add contacts here and assign them from the class editor."
        >
          {ctx.teachers.length ? (
            <div className="table-scroll" role="region" aria-label="Teachers" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Phone</th>
                    {admin && <th>Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {ctx.teachers.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <strong>{String(t.name)}</strong>
                      </td>
                      <td>{String(t.email || '—')}</td>
                      <td>{String(t.phone || '—')}</td>
                      {admin && (
                        <td>
                          <Link href={`/academics?task=teacher&id=${t.id}`}>Edit teacher</Link>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty
              title="No teachers added"
              description="You can create classes and enroll students before assigning teachers."
              href={admin ? '/academics?task=teacher' : undefined}
              label="Add teacher"
            />
          )}
        </Panel>
      )}
    </>
  );
}
