'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { AgentForm, type AgentFormValues } from '@/components/agent-form';
import { BrandMark } from '@/components/brand-mark';
import { PublishCard } from '@/components/publish-card';
import { useRequireSignIn } from '@/hooks/use-require-sign-in';
import { archiveAgent, getAgent, updateAgent } from '@/lib/owner-api';

export function EditAgentClient({ agentId }: { agentId: string }) {
  const getToken = useRequireSignIn();
  const router = useRouter();
  const agent = useQuery({
    queryKey: ['agent', agentId],
    queryFn: async () => getAgent(await getToken(), agentId),
  });

  if (agent.isPending) {
    return (
      <main className="mx-auto w-full max-w-3xl px-6 py-10">
        <p className="text-sm text-neutral-500">Loading agent…</p>
      </main>
    );
  }

  if (agent.isError || !agent.data) {
    return (
      <main className="mx-auto w-full max-w-3xl space-y-4 px-6 py-10">
        <p role="alert" className="text-sm text-red-700">
          {agent.error instanceof Error ? agent.error.message : 'Could not load this agent.'}
        </p>
        <Link href="/agents" className="text-sm text-neutral-700 hover:underline">
          Back to agents
        </Link>
      </main>
    );
  }

  const currentAgent = agent.data;
  const initial: AgentFormValues = { name: currentAgent.name, config: currentAgent.draftConfig };

  async function handleUpdate(values: AgentFormValues) {
    await updateAgent(await getToken(), agentId, {
      name: values.name,
      config: values.config,
      expectedUpdatedAt: currentAgent.updatedAt,
    });
    await agent.refetch();
  }

  async function handleArchive() {
    await archiveAgent(await getToken(), agentId);
    router.push('/agents');
  }

  return (
    <main className="agent-editor-shell">
      <div className="agent-editor-wrap">
        <header className="agent-editor-hero">
          <div>
            <Link href="/agents" className="agent-editor-back">
              ← Back to agents
            </Link>
            <p className="agent-editor-eyebrow">
              <BrandMark /> Voicy workspace
            </p>
            <h1>{currentAgent.name}</h1>
            <p className="agent-editor-lede">
              Shape how your receptionist welcomes visitors, answers questions, and handles the next
              conversation.
            </p>
          </div>
          <div className="agent-editor-status">
            <span
              className={currentAgent.published ? 'agent-status-dot live' : 'agent-status-dot'}
            />
            <div>
              <strong>{currentAgent.published ? 'Published agent' : 'Draft agent'}</strong>
              <small>
                {currentAgent.published
                  ? 'Your public link is active'
                  : 'Changes are private until you publish'}
              </small>
            </div>
          </div>
        </header>

        <nav className="agent-editor-tabs" aria-label="Agent workspace">
          <Link href={`/agents/${agentId}`} className="active">
            Configure
          </Link>
          <Link href={`/agents/${agentId}/playground`}>Playground</Link>
          <Link href={`/agents/${agentId}/sessions`}>Sessions</Link>
          <Link href={`/agents/${agentId}/slots`}>Slots</Link>
          <Link href={`/agents/${agentId}/appointments`}>Appointments</Link>
          <Link href={`/agents/${agentId}/analytics`}>Analytics</Link>
        </nav>

        <div className="agent-editor-grid">
          <div className="agent-editor-main">
            <section className="agent-editor-publish" aria-label="Publish status">
              <PublishCard agentId={agentId} />
            </section>
            <section className="agent-editor-form-card" aria-labelledby="agent-details-heading">
              <div className="agent-editor-card-heading">
                <div className="agent-editor-card-icon">01</div>
                <div>
                  <p className="agent-editor-kicker">Configuration</p>
                  <h2 id="agent-details-heading">Business details</h2>
                  <p>Give your agent the context it needs to sound useful and human.</p>
                </div>
              </div>
              <AgentForm
                initial={initial}
                submitLabel="Save changes"
                onSubmit={handleUpdate}
                onArchive={handleArchive}
              />
            </section>
          </div>

          <aside className="agent-editor-aside">
            <div className="agent-editor-aside-card agent-editor-preview-card">
              <div className="agent-editor-preview-top">
                <BrandMark />
                <span>Private preview</span>
              </div>
              <p className="agent-editor-kicker">Your receptionist</p>
              <h2>
                Make every hello feel <em>handled.</em>
              </h2>
              <p className="agent-editor-aside-copy">
                Test the tone, answers, and booking flow before you share the link with customers.
              </p>
              <Link href={`/agents/${agentId}/playground`} className="agent-editor-preview-link">
                Open playground <span>↗</span>
              </Link>
            </div>
            <div className="agent-editor-aside-card agent-editor-checklist">
              <p className="agent-editor-kicker">Before you publish</p>
              <div>
                <span>01</span>
                <p>
                  <strong>Add your business details</strong>
                  <small>Hours, services, and contact info.</small>
                </p>
              </div>
              <div>
                <span>02</span>
                <p>
                  <strong>Try a sample conversation</strong>
                  <small>Make sure the answers sound right.</small>
                </p>
              </div>
              <div>
                <span>03</span>
                <p>
                  <strong>Publish when ready</strong>
                  <small>Share one link everywhere.</small>
                </p>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
