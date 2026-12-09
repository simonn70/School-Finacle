import type { ReactNode } from 'react';
import { CheckCircle2, ArrowLeft, ArrowRight } from 'lucide-react';
import { PeriodLink as Link } from './period-context';
import { PageHeading, Panel } from './ui';
export type NextAction = { label: string; href: string };
export function AreaNav({
  items,
  active,
  label,
}: {
  items: NextAction[];
  active: string;
  label: string;
}) {
  return (
    <nav className="area-nav no-print" aria-label={label}>
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className={item.label === active ? 'area-link active' : 'area-link'}
          aria-current={item.label === active ? 'page' : undefined}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
export function StudentNav({ active = 'Students' }: { active?: string }) {
  return (
    <AreaNav
      label="Student records"
      active={active}
      items={[
        { label: 'Students', href: '/students' },
        { label: 'Enroll existing students', href: '/students/enroll' },
        { label: 'Guardians', href: '/guardians' },
      ]}
    />
  );
}
export function FeeNav({ active = 'Schedules & charges' }: { active?: string }) {
  return (
    <AreaNav
      label="Fees"
      active={active}
      items={[
        { label: 'Schedules & charges', href: '/billing' },
        { label: 'Outstanding', href: '/arrears' },
      ]}
    />
  );
}
export function AdminNav({ active, admin = true }: { active: string; admin?: boolean }) {
  return (
    <AreaNav
      label="Administration"
      active={active}
      items={[
        { label: 'School setup', href: '/academics' },
        { label: admin ? 'Staff & access' : 'Account', href: '/settings' },
        ...(admin ? [{ label: 'Activity', href: '/audit' }] : []),
      ]}
    />
  );
}
export function SavedNotice({
  title,
  description,
  actions = [],
  dismissHref,
}: {
  title: string;
  description: string;
  actions?: NextAction[];
  dismissHref?: string;
}) {
  return (
    <section
      id="saved"
      className="saved-notice no-print"
      role="status"
      tabIndex={-1}
      aria-label={title}
    >
      <CheckCircle2 size={22} aria-hidden="true" />
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
        {actions.length > 0 && (
          <nav className="next-actions" aria-label="Next steps">
            {actions.map((action, i) => (
              <Link
                className={i === 0 ? 'button primary small' : 'button small'}
                key={action.href}
                href={action.href}
              >
                {action.label}
                {i === 0 && <ArrowRight size={15} />}
              </Link>
            ))}
          </nav>
        )}
      </div>
      {dismissHref && (
        <Link className="text-link saved-dismiss" href={dismissHref}>
          Dismiss
        </Link>
      )}
    </section>
  );
}
export function WorkflowPage({
  title,
  description,
  backHref,
  backLabel,
  children,
  note,
}: {
  title: string;
  description: string;
  backHref: string;
  backLabel: string;
  children: ReactNode;
  note?: string;
}) {
  return (
    <>
      <Link className="back-link" href={backHref}>
        <ArrowLeft size={16} />
        {backLabel}
      </Link>
      <PageHeading title={title} description={description} />
      <div className="workflow-form">
        <Panel>{children}</Panel>
        {note && <p className="scope-note workflow-note">{note}</p>}
      </div>
    </>
  );
}
export type SetupStatus = {
  periodId: string;
  classes: number;
  enrollments: number;
  schedules: number;
  charges: number;
};
export function SetupGuide({ status, role }: { status: SetupStatus; role: string }) {
  const admin = role === 'ADMIN',
    write = role !== 'VIEWER';
  const steps = [
    {
      label: 'Academic period',
      done: Boolean(status.periodId),
      href: admin ? '/academics?task=period' : '/academics?tab=periods',
    },
    {
      label: 'Classes',
      done: status.classes > 0,
      href: admin ? '/academics?task=class' : '/academics?tab=classes',
    },
    {
      label: 'Student enrollment',
      done: status.enrollments > 0,
      href: write ? '/students/new' : '/students',
    },
    {
      label: 'Fee setup',
      done: status.schedules > 0 || status.charges > 0,
      href: write ? '/billing?task=schedule' : '/billing',
    },
    { label: 'Issue bills', done: status.charges > 0, href: '/billing' },
  ];
  const next = steps.find((step) => !step.done);
  return (
    <section className="setup-guide card" aria-label="School setup progress">
      <div className="setup-heading">
        <div>
          <h2>{next ? 'Get this term ready' : 'Term setup is ready'}</h2>
          <p>
            {next
              ? 'Complete the steps in order. Teachers can be assigned later.'
              : 'Continue managing students, fees and payments from your workspace.'}
          </p>
        </div>
        {next && (
          <Link className="button primary small" href={next.href}>
            Continue: {next.label}
            <ArrowRight size={15} />
          </Link>
        )}
      </div>
      <ol className="setup-steps">
        {steps.map((step, i) => (
          <li key={step.label} className={step.done ? 'complete' : next === step ? 'current' : ''}>
            <Link
              href={
                step.done
                  ? [
                      '/academics?tab=periods',
                      '/academics?tab=classes',
                      '/students',
                      '/billing',
                      '/billing',
                    ][i]
                  : step.href
              }
            >
              <span>{step.done ? <CheckCircle2 size={18} /> : i + 1}</span>
              {step.label}
              {step.done && <span className="sr-only"> complete</span>}
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
