import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-2xl px-3 py-10">
      <h1 className="title">Nothing to see here</h1>
      <p className="mb-5 mt-1 text-muted">It may have been deleted, or it&apos;s only visible to friends.</p>
      <Link href="/" className="btn btn-main">
        Go home
      </Link>
    </div>
  );
}
