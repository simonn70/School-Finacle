'use client';
import {
  createContext,
  useContext,
  useId,
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from 'react';
export const FormFeedback = createContext<Record<string, string[]>>({});
export function Field({
  label,
  children,
  hint,
  name,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  name?: string;
}) {
  const generatedId = useId();
  const errors = useContext(FormFeedback);
  const child = isValidElement(children)
    ? (children as ReactElement<Record<string, unknown>>)
    : undefined;
  const fieldName = name || (typeof child?.props.name === 'string' ? child.props.name : undefined);
  const id = typeof child?.props.id === 'string' ? child.props.id : generatedId;
  const messages = fieldName ? errors[fieldName] : undefined;
  const describedBy =
    [
      child?.props['aria-describedby'],
      hint ? `${id}-hint` : '',
      messages?.length ? `${id}-error` : '',
    ]
      .filter(Boolean)
      .join(' ') || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {child
        ? cloneElement(child, {
            id,
            'aria-describedby': describedBy,
            'aria-invalid': messages?.length ? true : undefined,
          })
        : children}
      {hint && <small id={`${id}-hint`}>{hint}</small>}
      {messages?.length ? (
        <small className="field-error" id={`${id}-error`}>
          {messages.join(' ')}
        </small>
      ) : null}
    </div>
  );
}
