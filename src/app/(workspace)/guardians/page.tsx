import { schoolContext } from '@/modules/school/queries';
import { StudentNav, WorkflowPage, SavedNotice } from '@/components/workflows';
import { guardiansDirectory } from '@/modules/school/registers';
import { requireUser } from '@/server/auth';
import { PageHeading, Panel, Field, Empty } from '@/components/ui';
import { ActionForm } from '@/components/action-form';
import { guardianAction } from '@/app/actions';
import { PeriodLink as Link } from '@/components/period-context';
export default async function GuardiansPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; task?: string; saved?: string; period?: string }>;
}) {
  const user = await requireUser(),
    search = await searchParams;
  if (search.task === 'new') {
    await requireUser(['ADMIN', 'FINANCE']);
    const ctx = await schoolContext(search.period);
    return (
      <WorkflowPage
        title="Add a guardian"
        description="Save a family contact, then link them when registering a student."
        backHref="/guardians"
        backLabel="Back to guardians"
      >
        <ActionForm
          action={guardianAction}
          submitLabel="Save guardian & continue"
          pendingLabel="Saving guardian…"
          cancelHref="/guardians"
        >
          <input type="hidden" name="guardianId" value="" />
          <input type="hidden" name="periodId" value={ctx.period?.id || ''} />
          <Field label="Full name">
            <input name="name" required maxLength={150} />
          </Field>
          <Field label="Phone">
            <input name="phone" type="tel" required maxLength={150} />
          </Field>
          <Field label="Email (optional)">
            <input name="email" type="email" maxLength={150} />
          </Field>
          <Field label="Address (optional)">
            <input name="address" maxLength={250} />
          </Field>
        </ActionForm>
      </WorkflowPage>
    );
  }
  const guardians = (await guardiansDirectory(search.q || '')).rows;
  const saved = guardians.find((g) => g.id === search.saved);
  return (
    <>
      <PageHeading
        title="Guardians"
        description="Keep family contacts together, including guardians with more than one student."
      >
        {user.role !== 'VIEWER' && (
          <Link className="button primary" href="/guardians?task=new">
            Add guardian
          </Link>
        )}
      </PageHeading>
      <StudentNav active="Guardians" />
      {saved && (
        <SavedNotice
          title="Guardian saved"
          description={`${saved.name} is ready to be linked to a student.`}
          dismissHref="/guardians"
          actions={[
            {
              label: 'Register a student with this guardian',
              href: `/students/new?guardian=${saved.id}`,
            },
            { label: 'Add another guardian', href: '/guardians?task=new' },
          ]}
        />
      )}
      <Panel
        title="Guardian directory"
        action={
          <form className="inline-actions">
            <input
              type="search"
              name="q"
              placeholder="Search name or phone"
              defaultValue={search.q}
              aria-label="Search guardians"
            />
            <button className="button small">Search</button>
          </form>
        }
      >
        {guardians.length ? (
          <div
            className="table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Scrollable records; scroll horizontally to see all columns"
          >
            <table>
              <thead>
                <tr>
                  <th>Guardian</th>
                  <th>Contact</th>
                  <th>Linked students</th>
                  {user.role !== 'VIEWER' && <th>Edit</th>}
                </tr>
              </thead>
              <tbody>
                {guardians.map((g) => (
                  <tr key={String(g.id)}>
                    <td>
                      <strong>{String(g.name)}</strong>
                      <small className="cell-sub">{String(g.address)}</small>
                    </td>
                    <td>
                      {String(g.phone)}
                      <small className="cell-sub">{String(g.email || '')}</small>
                    </td>
                    <td>
                      {(g.students as { id: string; name: string }[]).map((s) => (
                        <Link className="student-chip" key={s.id} href={`/students/${s.id}`}>
                          {s.name}
                        </Link>
                      ))}
                    </td>
                    {user.role !== 'VIEWER' && (
                      <td>
                        <details className="inline-details">
                          <summary>Update</summary>
                          <ActionForm action={guardianAction} cancelHref="/guardians">
                            <input type="hidden" name="guardianId" value={String(g.id)} />
                            <Field label="Full name">
                              <input name="name" defaultValue={String(g.name)} required />
                            </Field>
                            <Field label="Phone">
                              <input name="phone" defaultValue={String(g.phone)} required />
                            </Field>
                            <Field label="Email">
                              <input
                                name="email"
                                type="email"
                                defaultValue={String(g.email || '')}
                              />
                            </Field>
                            <Field label="Address">
                              <input name="address" defaultValue={String(g.address)} />
                            </Field>
                          </ActionForm>
                        </details>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="No guardians found"
            description="Add a guardian, or create one while registering a student."
          />
        )}
      </Panel>
    </>
  );
}
