import { AuthNotice } from '@/components/auth-notice';
import { isClerkConfigured } from '@/lib/auth-config';

import { SessionDetailClient } from './session-detail-client';

export default async function SessionDetailPage({
  params,
}: {
  params: Promise<{ id: string; sessionId: string }>;
}) {
  if (!isClerkConfigured()) {
    return <AuthNotice page="Session transcript" />;
  }
  const { id, sessionId } = await params;
  return <SessionDetailClient agentId={id} sessionId={sessionId} />;
}
