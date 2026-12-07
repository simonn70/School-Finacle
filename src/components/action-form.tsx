'use client';
import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { ActionState } from '@/lib/form-state';
import { PeriodLink as Link } from './period-context';
import { FormFeedback } from './form-feedback';
type Confirmation = {
  title: string;
  description: string;
  details: { label: string; value: string }[];
  confirmLabel: string;
};
export function ActionForm({
  action,
  children,
  submitLabel = 'Save changes',
  className = '',
  resetOnSuccess = false,
  variant = 'primary',
  confirmation,
  cancelHref,
  pendingLabel = 'Saving…',
}: {
  action: (state: ActionState, form: FormData) => Promise<ActionState>;
  children: ReactNode;
  submitLabel?: string;
  className?: string;
  resetOnSuccess?: boolean;
  variant?: 'primary' | 'danger';
  confirmation?: Confirmation;
  cancelHref?: string;
  pendingLabel?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const ref = useRef<HTMLFormElement>(null),
    alertRef = useRef<HTMLParagraphElement>(null),
    successRef = useRef<HTMLDivElement>(null),
    dialog = useRef<HTMLDialogElement>(null),
    approved = useRef(false);
  const [reason, setReason] = useState('');
  const confirmationId = useId();
  useEffect(() => {
    if (state.success) {
      if (resetOnSuccess) ref.current?.reset();
      successRef.current?.focus();
    }
    if (state.error) {
      const names = Object.keys(state.fieldErrors || {});
      const target = Array.from(
        ref.current?.querySelectorAll<HTMLElement>(
          'input:not([type="hidden"]),select,textarea,[data-field-name]',
        ) || [],
      ).find((el) => names.includes(el.getAttribute('name') || el.dataset.fieldName || ''));
      (target || alertRef.current)?.focus();
    }
  }, [state, resetOnSuccess]);
  return (
    <FormFeedback.Provider value={state.fieldErrors || {}}>
      <form
        ref={ref}
        action={formAction}
        className={`form ${className}`}
        onReset={(event) => {
          // Keep entered values after validation errors and on forms that do not request clearing.
          if (!resetOnSuccess || state.error) event.preventDefault();
        }}
        onSubmit={(event) => {
          if (!confirmation) return;
          if (approved.current) {
            approved.current = false;
            return;
          }
          event.preventDefault();
          const acknowledgement = ref.current?.elements.namedItem(
            'confirmAction',
          ) as HTMLInputElement | null;
          if (acknowledgement) acknowledgement.value = '';
          setReason(String(new FormData(event.currentTarget).get('reason') || ''));
          dialog.current?.showModal();
        }}
      >
        {confirmation && <input type="hidden" name="confirmAction" defaultValue="" />}
        <fieldset disabled={pending}>{children}</fieldset>
        {state.error && (
          <p ref={alertRef} className="alert error" role="alert" tabIndex={-1}>
            {state.error}
          </p>
        )}
        {state.success && (
          <div ref={successRef} className="alert success" role="status" tabIndex={-1}>
            <p>{state.success}</p>
            {state.nextActions?.length ? (
              <nav className="next-actions" aria-label="Next steps">
                {state.nextActions.map((item) => (
                  <Link key={item.href} className="text-link" href={item.href}>
                    {item.label} →
                  </Link>
                ))}
              </nav>
            ) : null}
          </div>
        )}
        <div className="form-actions">
          <button className={`button ${variant}`} type="submit" disabled={pending}>
            {pending ? pendingLabel : submitLabel}
          </button>
          {cancelHref && (
            <Link
              className="button"
              href={cancelHref}
              aria-disabled={pending}
              onClick={(event) => {
                if (pending) event.preventDefault();
              }}
            >
              Cancel
            </Link>
          )}
        </div>
      </form>
      {confirmation && (
        <dialog
          ref={dialog}
          className="confirmation-dialog"
          aria-labelledby={`${confirmationId}-title`}
          aria-describedby={`${confirmationId}-description`}
          onCancel={() => {
            approved.current = false;
          }}
        >
          <h2 id={`${confirmationId}-title`}>{confirmation.title}</h2>
          <p id={`${confirmationId}-description`} className="form-hint">
            {confirmation.description}
          </p>
          <dl className="confirmation-details">
            {[...confirmation.details, ...(reason ? [{ label: 'Reason', value: reason }] : [])].map(
              (item) => (
                <div key={item.label}>
                  <dt>{item.label}</dt>
                  <dd>{item.value}</dd>
                </div>
              ),
            )}
          </dl>
          <div className="confirmation-actions">
            <button
              type="button"
              className="button"
              autoFocus
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </button>
            <button
              type="button"
              className="button danger"
              onClick={() => {
                const acknowledgement = ref.current?.elements.namedItem(
                  'confirmAction',
                ) as HTMLInputElement | null;
                if (acknowledgement) acknowledgement.value = 'confirmed';
                approved.current = true;
                dialog.current?.close();
                ref.current?.requestSubmit();
              }}
            >
              {confirmation.confirmLabel}
            </button>
          </div>
        </dialog>
      )}
    </FormFeedback.Provider>
  );
}
export function PrintButton() {
  return (
    <button className="button" onClick={() => window.print()}>
      Print / Save PDF
    </button>
  );
}
