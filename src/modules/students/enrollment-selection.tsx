'use client';
import { useState } from 'react';
import { ActionForm } from '@/components/action-form';
import { money } from '@/lib/money';
import type { ActionState } from '@/lib/form-state';
type Candidate = {
  id: string;
  name: string;
  admission: string;
  balance: number;
  enrolledClass: string;
};
export function EnrollmentSelection({
  candidates,
  sourcePeriodId,
  sourceClassId,
  periodId,
  classId,
  currency,
  action,
}: {
  candidates: Candidate[];
  sourcePeriodId: string;
  sourceClassId: string;
  periodId: string;
  classId: string;
  currency: string;
  action: (state: ActionState, form: FormData) => Promise<ActionState>;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const eligible = candidates.filter((s) => !s.enrolledClass);
  const visible = candidates.filter((s) =>
    `${s.name} ${s.admission}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <ActionForm
      action={action}
      submitLabel={`Enroll ${selected.length} selected student${selected.length === 1 ? '' : 's'}`}
      pendingLabel="Enrolling students…"
    >
      <input type="hidden" name="sourcePeriodId" value={sourcePeriodId} />
      <input type="hidden" name="sourceClassId" value={sourceClassId} />
      <input type="hidden" name="periodId" value={periodId} />
      <input type="hidden" name="classId" value={classId} />
      {selected.map((id) => (
        <input key={id} type="hidden" name="studentIds" value={id} />
      ))}
      <p className="form-hint">
        {eligible.length} available · {candidates.length - eligible.length} already enrolled in the
        destination period. Select up to 500 students per batch.
      </p>
      <div className="filter-form">
        <input
          type="search"
          aria-label="Search students to enroll"
          placeholder="Search name or admission number"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button
          className="button"
          type="button"
          onClick={() =>
            setSelected(
              visible
                .filter((s) => !s.enrolledClass)
                .slice(0, 500)
                .map((s) => s.id),
            )
          }
        >
          Select available results
        </button>
        <button className="button" type="button" onClick={() => setSelected([])}>
          Clear selection
        </button>
      </div>
      <div
        className="table-scroll"
        tabIndex={0}
        role="region"
        aria-label="Students available for enrollment"
      >
        <table>
          <thead>
            <tr>
              <th>Select</th>
              <th>Student</th>
              <th className="numeric">Unpaid fees through source period</th>
              <th>Destination enrollment</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((s) => (
              <tr key={s.id}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Enroll ${s.name} (${s.admission})`}
                    checked={selected.includes(s.id)}
                    disabled={
                      Boolean(s.enrolledClass) ||
                      (selected.length >= 500 && !selected.includes(s.id))
                    }
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, s.id]
                          : selected.filter((id) => id !== s.id),
                      )
                    }
                  />
                </td>
                <td>
                  <strong>{s.name}</strong>
                  <small className="cell-sub">{s.admission}</small>
                </td>
                <td className="numeric">{money(s.balance, currency)}</td>
                <td>{s.enrolledClass || 'Ready to enroll'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length && (
          <p className="form-hint">No matching active students in this source class.</p>
        )}
      </div>
    </ActionForm>
  );
}
