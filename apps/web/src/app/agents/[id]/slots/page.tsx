import { AuthNotice } from '@/components/auth-notice';
import { isClerkConfigured } from '@/lib/auth-config';

import { SlotsClient } from './slots-client';

export default async function SlotsPage({ params }: { params: Promise<{ id: string }> }) {
  if (!isClerkConfigured()) {
    return <AuthNotice page="Slots" />;
  }
  const { id } = await params;
  return <SlotsClient agentId={id} />;
}
