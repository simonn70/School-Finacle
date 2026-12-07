'use client';
import { useEffect, useId, useRef, useState, type AriaAttributes } from 'react';
import { money } from '@/lib/money';
export type StudentOption = {
  id: string;
  name: string;
  admissionNumber: string;
  className: string;
  balance: number;
  credit: number;
};
export function StudentPicker({
  students,
  defaultValue = '',
  currency,
  name = 'studentId',
  id,
  ...aria
}: {
  students: StudentOption[];
  defaultValue?: string;
  currency: string;
  name?: string;
  id?: string;
} & Pick<AriaAttributes, 'aria-describedby' | 'aria-invalid'>) {
  const generated = useId(),
    listId = `${generated}-results`,
    input = useRef<HTMLInputElement>(null),
    root = useRef<HTMLDivElement>(null);
  const initial = students.find((s) => s.id === defaultValue);
  const label = (s: StudentOption) => `${s.name} · ${s.admissionNumber}`;
  const [selectedId, setSelectedId] = useState(initial?.id || ''),
    [query, setQuery] = useState(initial ? label(initial) : ''),
    [open, setOpen] = useState(false),
    [active, setActive] = useState(0);
  const selected = students.find((s) => s.id === selectedId);
  const needle = (selected && query === label(selected) ? '' : query).trim().toLowerCase();
  const matches = students.filter((s) =>
    `${s.name} ${s.admissionNumber} ${s.className}`.toLowerCase().includes(needle),
  );
  const visible = matches.slice(0, 20);
  useEffect(() => {
    if (open && visible[active])
      document
        .getElementById(`${listId}-${visible[active].id}`)
        ?.scrollIntoView?.({ block: 'nearest' });
  }, [open, active, listId, visible]);
  const choose = (s: StudentOption) => {
    setSelectedId(s.id);
    setQuery(label(s));
    setOpen(false);
    setActive(0);
    input.current?.setCustomValidity('');
    input.current?.focus();
  };
  useEffect(() => {
    const form = root.current?.closest('form');
    const reset = (event: Event) => {
      // Let the parent form cancel React's automatic reset when validation fails.
      queueMicrotask(() => {
        if (event.defaultPrevented) return;
        setSelectedId(initial?.id || '');
        setQuery(initial ? label(initial) : '');
        setOpen(false);
        input.current?.setCustomValidity('');
      });
    };
    form?.addEventListener('reset', reset);
    return () => form?.removeEventListener('reset', reset);
  }, [initial]);
  return (
    <div
      className="student-picker"
      ref={root}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <input type="hidden" name={name} value={selectedId} />
      <input
        {...aria}
        ref={input}
        id={id || generated}
        data-field-name={name}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={
          open && visible[active] ? `${listId}-${visible[active].id}` : undefined
        }
        autoComplete="off"
        placeholder="Search name, admission number or class…"
        required
        value={query}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setSelectedId('');
          setActive(0);
          setOpen(true);
          e.target.setCustomValidity('Choose a student from the search results.');
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
            setActive((i) =>
              visible.length
                ? (i + (e.key === 'ArrowDown' ? 1 : -1) + visible.length) % visible.length
                : 0,
            );
          }
          if (e.key === 'Enter' && open && visible[active]) {
            e.preventDefault();
            choose(visible[active]);
          }
          if (e.key === 'Escape') {
            e.preventDefault();
            setOpen(false);
          }
        }}
      />
      <div className="student-results" hidden={!open}>
        <ul id={listId} role="listbox" aria-label="Matching students">
          {visible.map((s, i) => (
            <li
              key={s.id}
              id={`${listId}-${s.id}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(s)}
            >
              <strong>{s.name}</strong>
              <span>
                {s.admissionNumber} · {s.className}
              </span>
              <small>
                {money(s.balance, currency)} outstanding
                {s.credit > 0 ? ` · ${money(s.credit, currency)} credit` : ''}
              </small>
            </li>
          ))}
        </ul>
        <p role="status">
          {matches.length === 0
            ? 'No students match. Try another name or admission number.'
            : matches.length > 20
              ? `Showing 20 of ${matches.length}. Keep typing to narrow the results.`
              : `${matches.length} matching student${matches.length === 1 ? '' : 's'}. Use arrow keys and Enter to select.`}
        </p>
      </div>
      {selected && (
        <p className="selected-student" role="status">
          <strong>{selected.className}</strong> · {money(selected.balance, currency)} outstanding
          {selected.credit > 0 ? ` · ${money(selected.credit, currency)} credit` : ''}
        </p>
      )}
    </div>
  );
}
