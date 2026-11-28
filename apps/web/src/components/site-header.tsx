import Link from 'next/link';
import { BrandMark } from './brand-mark';

import { isClerkConfigured } from '@/lib/auth-config';

import { HeaderAuth } from './header-auth';

export function SiteHeader() {
  return (
    <header className="border-b border-neutral-200 bg-white">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-6 py-3">
        <nav className="flex items-center gap-5 text-sm">
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <BrandMark /> Voicy
          </Link>
          <Link href="/dashboard" className="text-neutral-600 hover:text-neutral-900">
            Dashboard
          </Link>
          <Link href="/agents" className="text-neutral-600 hover:text-neutral-900">
            Agents
          </Link>
          <Link href="/privacy" className="text-neutral-600 hover:text-neutral-900">
            Privacy
          </Link>
        </nav>
        {isClerkConfigured() ? (
          <HeaderAuth />
        ) : (
          <span className="text-xs text-neutral-500">Auth not configured</span>
        )}
      </div>
    </header>
  );
}
