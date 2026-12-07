import { PeriodLink as Link } from '@/components/period-context';
export default function NotFound() {
  return (
    <main className="empty-state">
      <h1>Record not found</h1>
      <p>This page or record does not exist.</p>
      <Link className="button primary" href="/">
        Back to overview
      </Link>
    </main>
  );
}
