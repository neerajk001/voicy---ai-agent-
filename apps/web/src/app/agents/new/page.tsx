import { AuthNotice } from '@/components/auth-notice';
import { isClerkConfigured } from '@/lib/auth-config';

import { NewAgentClient } from './new-agent-client';

export default function NewAgentPage() {
  if (!isClerkConfigured()) {
    return <AuthNotice page="New agent" />;
  }
  return <NewAgentClient />;
}
