import type { ErrorComponentProps } from '@tanstack/react-router';
export function DefaultCatchBoundary({ reset }: ErrorComponentProps) {
  return (
    <article>
      <h1>Unable to open the bench</h1>
      <button className="primary" onClick={reset}>
        Try again
      </button>
      <a href="/">Return home</a>
    </article>
  );
}
