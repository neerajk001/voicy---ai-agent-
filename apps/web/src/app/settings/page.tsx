import { AuthNotice } from '@/components/auth-notice';
import { isClerkConfigured } from '@/lib/auth-config';

import { SettingsClient } from './settings-client';

export default function SettingsPage() {
  if (!isClerkConfigured()) {
    return <AuthNotice page="Settings" />;
  }
  return <SettingsClient />;
}
