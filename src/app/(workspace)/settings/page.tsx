import { AdminNav } from '@/components/workflows';
import { staffRegister } from '@/modules/school/registers';
import { requireUser } from '@/server/auth';
import { schoolContext } from '@/modules/school/queries';
import { DisclosurePanel, PageHeading, Panel, Field, Badge } from '@/components/ui';
import { ActionForm } from '@/components/action-form';
import {
  settingsAction,
  userAction,
  changePasswordAction,
  toggleAccountAction,
} from '@/app/actions';
export default async function SettingsPage() {
  const user = await requireUser(),
    ctx = await schoolContext();
  const users = user.role === 'ADMIN' ? (await staffRegister()).rows : [];
  return (
    <>
      <PageHeading
        title={user.role === 'ADMIN' ? 'Staff & access' : 'Account'}
        description="School details, staff access and your account security."
      />
      <AdminNav
        active={user.role === 'ADMIN' ? 'Staff & access' : 'Account'}
        admin={user.role === 'ADMIN'}
      />
      <div className="two-columns">
        {user.role === 'ADMIN' && (
          <Panel title="School details">
            <ActionForm action={settingsAction}>
              <Field label="School name">
                <input
                  name="schoolName"
                  defaultValue={String(ctx.settings.school_name)}
                  required
                  maxLength={150}
                />
              </Field>
              <Field label="Accounting currency">
                <input value={String(ctx.settings.currency)} disabled readOnly />
              </Field>
              <p className="form-hint">
                Currency is fixed at setup to keep historical amounts consistent.
              </p>
            </ActionForm>
          </Panel>
        )}
        <Panel
          title="Change your password"
          description="Changing your password signs out all sessions for your account."
        >
          <ActionForm action={changePasswordAction} submitLabel="Change password & sign out">
            <Field label="Current password">
              <input
                type="password"
                name="currentPassword"
                required
                autoComplete="current-password"
              />
            </Field>
            <Field label="New password" hint="At least 12 characters.">
              <input
                type="password"
                name="newPassword"
                minLength={12}
                maxLength={72}
                required
                autoComplete="new-password"
              />
            </Field>
          </ActionForm>
        </Panel>
      </div>
      {user.role === 'ADMIN' && (
        <>
          <div id="staff-accounts">
            <Panel title="Staff accounts">
              <div
                className="table-scroll"
                tabIndex={0}
                role="region"
                aria-label="Scrollable records; scroll horizontally to see all columns"
              >
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Status</th>
                      <th>Access</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((u) => (
                      <tr key={String(u.id)}>
                        <td>{String(u.name)}</td>
                        <td>{String(u.email)}</td>
                        <td>{String(u.role)}</td>
                        <td>
                          <Badge tone={u.active ? 'success' : 'neutral'}>
                            {u.active ? 'Active' : 'Disabled'}
                          </Badge>
                        </td>
                        <td>
                          {u.id !== user.id ? (
                            <ActionForm
                              action={toggleAccountAction}
                              submitLabel={u.active ? 'Disable account' : 'Enable account'}
                              className="compact"
                            >
                              <input type="hidden" name="userId" value={String(u.id)} />
                              <input
                                type="hidden"
                                name="active"
                                value={u.active ? 'false' : 'true'}
                              />
                            </ActionForm>
                          ) : (
                            <small className="muted">Your account</small>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>
          <DisclosurePanel
            title="Create staff access"
            description="Administrators manage setup and corrections. Finance officers manage records and payments. Viewers can read reports."
          >
            <ActionForm
              action={userAction}
              submitLabel="Create staff account"
              pendingLabel="Creating account…"
              cancelHref="/settings"
              resetOnSuccess
            >
              <div className="form-grid">
                <Field label="Full name">
                  <input name="name" required />
                </Field>
                <Field label="Email">
                  <input name="email" type="email" required />
                </Field>
                <Field label="Initial password">
                  <input
                    name="password"
                    type="password"
                    required
                    minLength={12}
                    maxLength={72}
                    autoComplete="new-password"
                  />
                </Field>
                <Field label="Role">
                  <select name="role">
                    <option value="FINANCE">Finance officer</option>
                    <option value="VIEWER">Read-only viewer</option>
                    <option value="ADMIN">Administrator</option>
                  </select>
                </Field>
              </div>
            </ActionForm>
          </DisclosurePanel>
        </>
      )}
    </>
  );
}
