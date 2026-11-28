import { SignIn } from '@clerk/nextjs';

import { AuthNotice } from '@/components/auth-notice';
import { isClerkConfigured } from '@/lib/auth-config';

export default function SignInPage() {
  if (!isClerkConfigured()) {
    return <AuthNotice page="Sign in" />;
  }
  return (
    <main className="flex min-h-[70vh] items-center justify-center px-6 py-12">
      <SignIn />
    </main>
  );
}
