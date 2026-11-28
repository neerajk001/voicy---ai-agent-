import { AuthNotice } from '@/components/auth-notice';
import { isClerkConfigured } from '@/lib/auth-config';

import { SessionsClient } from './sessions-client';

export default async function SessionsPage({ params }: { params: Promise<{ id: string }> }) {
  if (!isClerkConfigured()) {
    return <AuthNotice page="Sessions" />;
  }
  const { id } = await params;
  return <SessionsClient agentId={id} />;
}
