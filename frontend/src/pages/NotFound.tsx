import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-20">
      <h1 className="text-2xl font-extrabold">Page not found</h1>
      <p className="mt-2 text-ink-soft">The page you're looking for doesn't exist or has moved.</p>
      <Link to="/" className="btn-primary mt-6">Go to home</Link>
    </div>
  );
}
