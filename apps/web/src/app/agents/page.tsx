import { AuthNotice } from '@/components/auth-notice';
import { isClerkConfigured } from '@/lib/auth-config';

import { AgentsClient } from './agents-client';

export default function AgentsPage() {
  if (!isClerkConfigured()) {
    return <AuthNotice page="Agents" />;
  }
  return <AgentsClient />;
}
