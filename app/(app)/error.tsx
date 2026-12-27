"use client";

export default function AppError({ retry }: { error: Error; retry: () => void }) {
  return (
    <div className="mx-auto max-w-2xl px-3 py-10">
      <h1 className="title">This page didn&apos;t load</h1>
      <p className="mb-5 mt-1 text-muted">Check your connection, then try again.</p>
      <button type="button" onClick={retry} className="btn btn-main">
        Try again
      </button>
    </div>
  );
}
