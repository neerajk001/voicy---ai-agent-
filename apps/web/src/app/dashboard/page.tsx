import { AuthNotice } from '@/components/auth-notice';
import { isClerkConfigured } from '@/lib/auth-config';

import { DashboardClient } from './dashboard-client';

export default function DashboardPage() {
  if (!isClerkConfigured()) {
    return <AuthNotice page="Dashboard" />;
  }
  return <DashboardClient />;
}
