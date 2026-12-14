'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { BrandMark } from './brand-mark';
import { WorkspaceIcon } from './workspace-icon';

const pages = [
  { href: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { href: '/agents', label: 'Agents', icon: 'agents' },
  { href: '/settings', label: 'Settings', icon: 'settings' },
] as const;

export function WorkspaceNavigation({
  account,
  children,
}: {
  account: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const current = pages.find(({ href }) => pathname === href || pathname.startsWith(`${href}/`));

  if (!current) return children;

  return (
    <header className="workspace-nav">
      <Link className="workspace-nav-brand" href="/dashboard">
        <BrandMark /> Voicy
      </Link>
      <nav aria-label="Workspace">
        {pages.map(({ href, label, icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={
              pathname === href ? 'page' : current.href === href ? 'location' : undefined
            }
          >
            <WorkspaceIcon name={icon} /> {label}
          </Link>
        ))}
      </nav>
      <div className="workspace-nav-footer">
        <Link href="/privacy" className="workspace-nav-privacy">
          <WorkspaceIcon name="shield" /> Privacy
        </Link>
        <div className="workspace-nav-account">{account}</div>
      </div>
    </header>
  );
}
