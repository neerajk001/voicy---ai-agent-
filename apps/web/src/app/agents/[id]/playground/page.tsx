import { AuthNotice } from '@/components/auth-notice';
import { isClerkConfigured } from '@/lib/auth-config';

import { PlaygroundClient } from './playground-client';

export default async function PlaygroundPage({ params }: { params: Promise<{ id: string }> }) {
  if (!isClerkConfigured()) {
    return <AuthNotice page="Private playground" />;
  }
  const { id } = await params;
  return <PlaygroundClient agentId={id} />;
}
