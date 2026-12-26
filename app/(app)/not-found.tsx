import Link from "next/link";

export default function NotFound() {
  return (
    <div className="px-4 py-10 md:px-0">
      <h1 className="text-2xl font-bold">Nothing to see here</h1>
      <p className="mb-5 mt-1 text-muted">It may have been deleted, or it&apos;s only visible to friends.</p>
      <Link href="/" className="btn btn-main">
        Go home
      </Link>
    </div>
  );
}
