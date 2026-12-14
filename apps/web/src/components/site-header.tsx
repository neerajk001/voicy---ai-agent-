import Link from 'next/link';
import { BrandMark } from './brand-mark';

import { isClerkConfigured } from '@/lib/auth-config';

import { HeaderAuth } from './header-auth';
import { WorkspaceNavigation } from './workspace-navigation';

export function SiteHeader() {
  const account = isClerkConfigured() ? (
    <HeaderAuth />
  ) : (
    <span className="text-xs text-neutral-600">Auth not configured</span>
  );

  return (
    <WorkspaceNavigation account={account}>
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
          <nav className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm">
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
            <Link href="/settings" className="text-neutral-600 hover:text-neutral-900">
              Settings
            </Link>
          </nav>
          {account}
        </div>
      </header>
    </WorkspaceNavigation>
  );
}
