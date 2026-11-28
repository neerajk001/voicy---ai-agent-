import { AuthNotice } from '@/components/auth-notice';
import { isClerkConfigured } from '@/lib/auth-config';

import { AppointmentsClient } from './appointments-client';

export default async function AppointmentsPage({ params }: { params: Promise<{ id: string }> }) {
  if (!isClerkConfigured()) {
    return <AuthNotice page="Appointments" />;
  }
  const { id } = await params;
  return <AppointmentsClient agentId={id} />;
}
