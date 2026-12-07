'use client';
import { useState } from 'react';
import { Field } from './form-feedback';
export function GuardianFields({
  guardians,
  defaultGuardianId = '',
}: {
  guardians: { id: string; name: string; phone: string }[];
  defaultGuardianId?: string;
}) {
  const initial = guardians.some((g) => g.id === defaultGuardianId) ? defaultGuardianId : '';
  const [mode, setMode] = useState<'new' | 'existing'>(initial ? 'existing' : 'new');
  return (
    <div className="guardian-fields">
      {guardians.length > 0 && (
        <fieldset className="choice-group">
          <legend>Guardian details</legend>
          <label>
            <input
              type="radio"
              name="guardianMode"
              value="new"
              checked={mode === 'new'}
              onChange={() => setMode('new')}
            />
            Create a new guardian
          </label>
          <label>
            <input
              type="radio"
              name="guardianMode"
              value="existing"
              checked={mode === 'existing'}
              onChange={() => setMode('existing')}
            />
            Use an existing guardian
          </label>
        </fieldset>
      )}
      {mode === 'existing' ? (
        <Field
          label="Existing guardian"
          hint="Choose the same guardian for siblings to keep their family records together."
        >
          <select name="guardianId" defaultValue={initial} required>
            <option value="">Choose a guardian</option>
            {guardians.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} · {g.phone}
              </option>
            ))}
          </select>
        </Field>
      ) : (
        <>
          <input type="hidden" name="guardianId" value="" />
          <div className="form-grid">
            <Field label="Guardian full name">
              <input name="guardianName" required maxLength={150} />
            </Field>
            <Field label="Guardian phone">
              <input name="guardianPhone" type="tel" required maxLength={40} />
            </Field>
            <Field label="Guardian email (optional)">
              <input name="guardianEmail" type="email" maxLength={150} />
            </Field>
          </div>
        </>
      )}
    </div>
  );
}
