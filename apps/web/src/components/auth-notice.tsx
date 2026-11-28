export function AuthNotice({ page }: { page: string }) {
  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-2xl flex-col justify-center gap-4 px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">{page}</h1>
      <p className="text-sm text-neutral-600">
        Clerk is not configured in this environment. Owner sign-in and agent management require a
        Clerk application.
      </p>
      <div className="rounded-lg border border-neutral-200 bg-white p-4 text-sm text-neutral-700">
        <p className="font-medium">Set these values in apps/web/.env.local and restart:</p>
        <pre className="mt-2 overflow-x-auto text-xs text-neutral-600">
          NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
          {'\n'}CLERK_SECRET_KEY=sk_test_...
        </pre>
        <p className="mt-3">
          The API also needs CLERK_SECRET_KEY and CLERK_PUBLISHABLE_KEY in the root .env, or owner
          API requests return 503. Live Clerk login is a blocked integration until keys exist; API
          authorization is covered by integration tests using the test auth adapter only.
        </p>
      </div>
    </main>
  );
}
