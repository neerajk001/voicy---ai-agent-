import { AuthNotice } from '@/components/auth-notice';
import { isClerkConfigured } from '@/lib/auth-config';

import { AnalyticsClient } from './analytics-client';

export default async function AnalyticsPage({ params }: { params: Promise<{ id: string }> }) {
  if (!isClerkConfigured()) {
    return <AuthNotice page="Analytics" />;
  }
  const { id } = await params;
  return <AnalyticsClient agentId={id} />;
}
