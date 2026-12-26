import { AuthForm } from "@/app/components/AuthForm";

export default function LoginPage() {
  return (
    <main className="mx-auto w-full max-w-sm px-4 py-16">
      <h1 className="font-serif text-3xl text-stone-900">Log in</h1>
      <p className="mt-2 mb-8 text-sm text-stone-600">
        Pick up where your friends left off.
      </p>
      <AuthForm mode="login" />
    </main>
  );
}
