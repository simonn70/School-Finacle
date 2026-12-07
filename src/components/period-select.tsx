'use client';
import { usePathname, useSearchParams } from 'next/navigation';
import { useActionState, useEffect, useState, useId } from 'react';
import { changePeriodAction } from '@/app/actions';
export function PeriodSelect({
  periods,
  value,
}: {
  periods: { id: string; name: string }[];
  value: string;
}) {
  const selectId = useId();
  const pathname = usePathname(),
    search = useSearchParams();
  const [state, action, pending] = useActionState(changePeriodAction, {});
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <form className="period-control" action={action}>
      <input type="hidden" name="returnTo" value={`${pathname}?${search.toString()}`} />
      <div className="period-picker">
        <label htmlFor={selectId}>Academic period</label>
        <div className="period-input-row">
          <select
            id={selectId}
            name="workspacePeriod"
            value={draft}
            disabled={pending}
            aria-busy={pending}
            onChange={(e) => {
              setDraft(e.target.value);
              e.currentTarget.form?.requestSubmit();
            }}
          >
            {periods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button className="button small" type="submit" disabled={pending}>
            {pending ? 'Updating…' : 'Apply'}
          </button>
        </div>
      </div>
      {state.error && (
        <small className="field-error" role="alert">
          {state.error}
        </small>
      )}
    </form>
  );
}
