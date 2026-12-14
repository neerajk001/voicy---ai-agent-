'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { AgentForm, type AgentFormValues } from '@/components/agent-form';
import { WorkspaceIcon } from '@/components/workspace-icon';
import { useRequireSignIn } from '@/hooks/use-require-sign-in';
import { createAgent } from '@/lib/owner-api';

import './new-agent.css';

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
    <main className="workspace-page new-agent-shell">
      <div className="new-agent-wrap">
        <nav className="new-agent-breadcrumb" aria-label="Breadcrumb">
          <Link href="/agents">Agents</Link>
          <WorkspaceIcon name="chevron" />
          <span aria-current="page">New agent</span>
        </nav>

        <header className="workspace-hero new-agent-heading">
          <div>
            <h1>Create agent</h1>
            <p className="text-sm">Set up a receptionist for your business.</p>
          </div>
          <span className="new-agent-private">
            <WorkspaceIcon name="shield" /> Private draft
          </span>
        </header>

        <div className="new-agent-layout">
          <section className="new-agent-form-card" aria-labelledby="details-heading">
            <header>
              <h2 id="details-heading">Agent setup</h2>
              <p>Use a template or start with an agent name and business name.</p>
            </header>
            <AgentForm submitLabel="Create draft" onSubmit={handleCreate} showTemplates />
          </section>

          <aside className="new-agent-guide" aria-label="After you create a draft">
            <section className="new-agent-next">
              <h2>After you save</h2>
              <ol>
                <li>
                  <WorkspaceIcon name="calendar" />
                  <div>
                    <strong>Set your availability</strong>
                    <p>Add appointment times if you want to take bookings.</p>
                  </div>
                </li>
                <li>
                  <WorkspaceIcon name="chat" />
                  <div>
                    <strong>Try a private conversation</strong>
                    <p>Check answers and test a booking before sharing.</p>
                  </div>
                </li>
              </ol>
            </section>
            <figure className="new-agent-example">
              <figcaption>Sample customer conversation</figcaption>
              <p>Do you have any appointments on Friday?</p>
              <p>I have a 30-minute slot at 2 PM. Would you like to book it?</p>
              <div className="new-agent-example-receipt">
                <WorkspaceIcon name="check" />
                <div>
                  <strong>Booking confirmed</strong>
                  <span>Friday · 2:00–2:30 PM</span>
                </div>
              </div>
            </figure>
          </aside>
        </div>
      </div>
    </main>
  );
}
