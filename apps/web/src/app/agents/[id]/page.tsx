import { AuthNotice } from '@/components/auth-notice';
import { isClerkConfigured } from '@/lib/auth-config';

import { EditAgentClient } from './edit-agent-client';

export default async function EditAgentPage({ params }: { params: Promise<{ id: string }> }) {
  if (!isClerkConfigured()) {
    return <AuthNotice page="Agent configuration" />;
  }
  const { id } = await params;
  return <EditAgentClient agentId={id} />;
}
