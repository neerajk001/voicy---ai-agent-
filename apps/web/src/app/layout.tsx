import { ClerkProvider } from '@clerk/nextjs';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { Providers } from '@/components/providers';
import { SiteHeader } from '@/components/site-header';
import { clerkPublishableKey } from '@/lib/auth-config';

import './globals.css';
import './workspace.css';

export const metadata: Metadata = {
  title: 'Voicy',
  icons: { icon: '/voicy-mark.svg' },
  description: 'Build, test, and share a browser-based AI receptionist for your business.',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const content = (
    <Providers>
      <SiteHeader />
      {children}
    </Providers>
  );

  return (
    <html lang="en">
      <body className="min-h-screen bg-neutral-50 font-sans text-neutral-900 antialiased">
        {clerkPublishableKey ? (
          <ClerkProvider publishableKey={clerkPublishableKey}>{content}</ClerkProvider>
        ) : (
          content
        )}
      </body>
    </html>
  );
}
