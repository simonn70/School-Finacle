import { activityEntries } from '@/modules/school/activity';
import { schoolContext } from '@/modules/school/queries';
import { requireUser } from '@/server/auth';
import { dateLabel } from '@/lib/money';
import { PageHeading, Panel, Empty, Badge } from '@/components/ui';
import { AdminNav, AreaNav } from '@/components/workflows';
import { PeriodLink as Link } from '@/components/period-context';
export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  await requireUser(['ADMIN']);
  const search = await searchParams,
    ctx = await schoolContext(),
    all = await activityEntries(String(ctx.settings.currency)),
    corrections = search.filter === 'corrections',
    events = all.filter((event) => !corrections || event.correction);
  return (
    <>
      <PageHeading
        title="Activity"
        description="Understand who changed school records, with reasons for financial corrections."
      />
      <AdminNav active="Activity" />
      <AreaNav
        label="Activity filters"
        active={corrections ? 'Financial corrections' : 'All activity'}
        items={[
          { label: 'All activity', href: '/audit' },
          { label: 'Financial corrections', href: '/audit?filter=corrections' },
        ]}
      />
      <Panel
        title="Recent activity"
        description="Across all academic periods · Most recent 200 events. Saved events cannot be edited here."
      >
        {events.length ? (
          <ol className="activity-list">
            {events.map((event) => (
              <li key={event.id}>
                <div className="activity-event">
                  <div>
                    <h3>
                      {event.title}
                      {event.correction && <Badge tone="warning">Correction</Badge>}
                    </h3>
                    <p>{event.description}</p>
                    {event.reason && <p className="activity-reason">Reason: {event.reason}</p>}
                    <small>
                      {event.actor} · {dateLabel(event.createdAt)} at{' '}
                      {new Date(event.createdAt).toLocaleTimeString('en-GB', {
                        hour: '2-digit',
                        minute: '2-digit',
                        timeZone: 'Africa/Accra',
                      })}{' '}
                      GMT
                    </small>
                  </div>
                  {event.href && (
                    <Link className="text-link" href={event.href}>
                      Open record →
                    </Link>
                  )}
                </div>
                <details className="activity-details">
                  <summary>Technical details</summary>
                  <code>
                    {event.action} · {JSON.stringify(event.details)}
                  </code>
                </details>
              </li>
            ))}
          </ol>
        ) : (
          <Empty
            title={corrections ? 'No recent financial corrections' : 'No activity yet'}
            description="Recorded changes will appear here with the responsible staff member and time."
          />
        )}
      </Panel>
    </>
  );
}
