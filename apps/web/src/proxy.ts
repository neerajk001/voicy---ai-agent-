import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';

import { isClerkServerConfigured } from './lib/auth-config';

type ClerkHandler = (req: NextRequest, event: NextFetchEvent) => Promise<Response | void>;

let handler: ClerkHandler | null = null;

export default async function proxy(req: NextRequest, event: NextFetchEvent) {
  if (!isClerkServerConfigured()) {
    return NextResponse.next();
  }

  if (!handler) {
    const { clerkMiddleware, createRouteMatcher } = await import('@clerk/nextjs/server');
    const isProtected = createRouteMatcher(['/dashboard(.*)', '/agents(.*)']);
    handler = clerkMiddleware(async (auth, request) => {
      if (isProtected(request)) {
        await auth.protect();
      }
    }) as ClerkHandler;
  }

  return (await handler(req, event)) ?? NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next|.*\\..*).*)'],
};
