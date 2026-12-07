import { PeriodLink as Link } from '@/components/period-context';
import { money } from '@/lib/money';
import { number } from '@/server/db';
import { Badge, Empty } from '@/components/ui';
export function StudentsTable({
  students,
  currency,
  compact = false,
}: {
  students: Record<string, unknown>[];
  currency: string;
  compact?: boolean;
}) {
  if (!students.length)
    return (
      <Empty
        title="No students found"
        description="Add students or adjust your search and filters."
      />
    );
  return (
    <div
      className="table-scroll"
      tabIndex={0}
      role="region"
      aria-label="Scrollable records; scroll horizontally to see all columns"
    >
      <table>
        <thead>
          <tr>
            <th>Student</th>
            <th>Class</th>
            {!compact && <th>Guardian</th>}
            <th className="numeric">Net billed</th>
            <th className="numeric">Paid toward fees</th>
            <th className="numeric">Balance</th>
            <th>Status</th>
            <th>
              <span className="sr-only">Details</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {students.map((s) => {
            const billed = number(s.billed),
              paid = number(s.paid),
              balance = billed - paid;
            return (
              <tr key={String(s.id)}>
                <td>
                  <Link href={`/students/${s.id}`} className="student">
                    <span className="avatar">
                      {String(s.first_name)[0]}
                      {String(s.last_name)[0]}
                    </span>
                    <span>
                      <strong>
                        {String(s.first_name)} {String(s.last_name)}
                      </strong>
                      <small>{String(s.admission_number)}</small>
                    </span>
                  </Link>
                </td>
                <td>{String(s.class_name || 'Not enrolled')}</td>
                {!compact && (
                  <td>
                    <span>{String(s.guardian_name || '—')}</span>
                    <small className="cell-sub">{String(s.guardian_phone || '')}</small>
                  </td>
                )}
                <td className="numeric">{money(billed, currency)}</td>
                <td className="numeric">{money(paid, currency)}</td>
                <td className="numeric">
                  <strong>{money(balance, currency)}</strong>
                  {number(s.credit) > 0 && (
                    <small className="cell-sub text-green">
                      {money(number(s.credit), currency)} credit
                    </small>
                  )}
                </td>
                <td>
                  <Badge tone={balance > 0 ? 'warning' : billed > 0 ? 'success' : 'neutral'}>
                    {balance > 0
                      ? paid > 0
                        ? 'Part paid'
                        : 'Unpaid'
                      : billed > 0
                        ? 'Settled'
                        : 'Not billed'}
                  </Badge>
                  {number(s.overdue) > 0 && (
                    <small className="cell-sub text-amber">
                      {money(number(s.overdue), currency)} overdue
                    </small>
                  )}
                </td>
                <td>
                  <Link className="text-link" href={`/students/${s.id}?view=statement`}>
                    View statement
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
