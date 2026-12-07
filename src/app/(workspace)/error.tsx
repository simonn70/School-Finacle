'use client';
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="card empty-state">
      <h1>We couldn’t load this page.</h1>
      <p>Please try again. If the problem continues, check the application logs.</p>
      <button className="button primary" onClick={reset}>
        Try again
      </button>
    </section>
  );
}
