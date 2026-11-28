'use client';

import { useRouter } from 'next/navigation';

import { AgentForm, type AgentFormValues } from '@/components/agent-form';
import { useRequireSignIn } from '@/hooks/use-require-sign-in';
import { createAgent } from '@/lib/owner-api';

export function NewAgentClient() {
  const getToken = useRequireSignIn();
  const router = useRouter();

  async function handleCreate(values: AgentFormValues) {
    const created = await createAgent(await getToken(), {
      name: values.name,
      config: values.config,
    });
    router.push(`/agents/${created.id}`);
  }

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-6 py-10">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">New agent</h1>
        <p className="text-sm text-neutral-600">
          Start from the receptionist template, then test it in the private playground.
        </p>
      </header>
      <AgentForm submitLabel="Create agent" onSubmit={handleCreate} />
    </main>
  );
}
