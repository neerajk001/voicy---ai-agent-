'use client';

import { useRouter } from 'next/navigation';

import { AgentForm, type AgentFormValues } from '@/components/agent-form';
import { BrandMark } from '@/components/brand-mark';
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
    <main className="new-agent-shell">
      <div className="new-agent-wrap">
        <header className="new-agent-hero">
          <div>
            <a className="new-agent-back" href="/agents">
              ← Back to agents
            </a>
            <p className="new-agent-eyebrow">
              <BrandMark /> Voicy workspace
            </p>
            <h1>Build your receptionist.</h1>
            <p className="new-agent-lede">
              Give your business a voice that answers clearly, shares the right details, and is
              ready for a private test.
            </p>
          </div>
          <div className="new-agent-status" aria-label="Agent setup progress">
            <span className="new-agent-status-icon">
              <BrandMark />
            </span>
            <div>
              <b>Setup in progress</b>
              <small>One focused step to get started</small>
            </div>
          </div>
        </header>
        <div className="new-agent-layout">
          <section className="new-agent-form-card" aria-labelledby="details-heading">
            <div className="new-agent-card-heading">
              <div>
                <span className="new-agent-step">01</span>
                <div>
                  <h2 id="details-heading">Business details</h2>
                  <p>Start with the information visitors should hear first.</p>
                </div>
              </div>
            </div>
            <AgentForm submitLabel="Create agent" onSubmit={handleCreate} />
          </section>
          <aside className="new-agent-guide">
            <div className="new-agent-guide-mark">
              <BrandMark />
            </div>
            <p className="new-agent-eyebrow">Your first conversation</p>
            <h2>Make every hello feel handled.</h2>
            <p>These details become the starting point for your private playground.</p>
            <div className="new-agent-guide-list">
              <div>
                <span>✓</span>
                <p>
                  <b>Clear answers</b>
                  <small>Hours, services, and FAQs in one place.</small>
                </p>
              </div>
              <div>
                <span>✓</span>
                <p>
                  <b>A warm welcome</b>
                  <small>Set the tone with your own receptionist prompt.</small>
                </p>
              </div>
              <div>
                <span>✓</span>
                <p>
                  <b>Private testing</b>
                  <small>Refine the experience before you share it.</small>
                </p>
              </div>
            </div>
            <div className="new-agent-guide-note">
              <span>⌁</span>
              <p>
                Tip
                <br />
                <b>
                  Use the voice and opening information fields to make the first reply sound like
                  you.
                </b>
              </p>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
