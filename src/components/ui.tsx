import type { ReactNode } from 'react';
import { PeriodLink as Link } from './period-context';
import { Plus } from 'lucide-react';
export function PageHeading({
  eyebrow = 'SCHOOLLEDGER WORKSPACE',
  title,
  description,
  children,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-title">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        {description && <p className="subtitle">{description}</p>}
      </div>
      <div className="page-actions">{children}</div>
    </div>
  );
}
export function Panel({
  title,
  description,
  children,
  action,
  className = '',
}: {
  title?: string;
  description?: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      {title && (
        <div className="card-heading">
          <div>
            <h2>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          {action}
        </div>
      )}
      <div className="panel-content">{children}</div>
    </section>
  );
}
export { Field } from './form-feedback';
export function Empty({
  title = 'No records yet',
  description = 'Add your first record to get started.',
  href,
  label,
}: {
  title?: string;
  description?: string;
  href?: string;
  label?: string;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">◎</span>
      <h3>{title}</h3>
      <p>{description}</p>
      {href && (
        <Link className="button primary" href={href}>
          {label || 'Get started'}
        </Link>
      )}
    </div>
  );
}
export function Badge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
}) {
  return <span className={`pill ${tone}`}>{children}</span>;
}
export function AddLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link className="button primary" href={href}>
      <Plus size={17} />
      {children}
    </Link>
  );
}
export function SelectOptions({
  rows,
  label = 'name',
  empty,
}: {
  rows: Record<string, unknown>[];
  label?: string;
  empty?: string;
}) {
  return (
    <>
      {empty !== undefined && <option value="">{empty}</option>}
      {rows.map((row) => (
        <option key={String(row.id)} value={String(row.id)}>
          {String(row[label])}
        </option>
      ))}
    </>
  );
}

export function DisclosurePanel({
  title,
  description,
  children,
  open = false,
  id,
  className = '',
}: {
  title: string;
  description?: string;
  children: ReactNode;
  open?: boolean;
  id?: string;
  className?: string;
}) {
  return (
    <details className={`card disclosure-panel ${className}`} open={open} id={id}>
      <summary>
        {title}
        <span className="disclosure-indicator" aria-hidden="true">
          ＋
        </span>
      </summary>
      <div className="panel-content">
        {description && <p className="form-hint">{description}</p>}
        {children}
      </div>
    </details>
  );
}
