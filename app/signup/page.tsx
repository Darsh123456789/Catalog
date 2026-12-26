import { AuthForm } from "@/app/components/AuthForm";

export default function SignupPage() {
  return (
    <main className="mx-auto w-full max-w-sm px-4 py-16">
      <h1 className="font-serif text-3xl text-stone-900">Create an account</h1>
      <p className="mt-2 mb-8 text-sm text-stone-600">
        Start a catalog and share photos with friends.
      </p>
      <AuthForm mode="signup" />
    </main>
  );
}
