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
            <h1>
              Build your <em>receptionist.</em>
            </h1>
            <p className="new-agent-lede">
              Give your business a voice that answers clearly, shares the right details, and is
              ready for a private test.
            </p>
          </div>
          <div className="new-agent-wave" aria-hidden="true">
            {[18, 34, 52, 78, 45, 30, 62, 38, 84, 45, 25, 50, 33].map((height, index) => (
              <i key={index} style={{ height: `${height}%` }} />
            ))}
          </div>
        </header>
        <div className="new-agent-steps" aria-label="Agent setup steps">
          <div className="active">
            <b>01</b>
            <span>
              <strong>Business details</strong>
              <small>Set up your agent</small>
            </span>
          </div>
          <i />
          <div>
            <b>02</b>
            <span>
              <strong>Voice &amp; behavior</strong>
              <small>Choose tone and style</small>
            </span>
          </div>
          <i />
          <div>
            <b>03</b>
            <span>
              <strong>Review</strong>
              <small>Confirm and create</small>
            </span>
          </div>
        </div>
        <div className="new-agent-layout">
          <section className="new-agent-form-card" aria-labelledby="details-heading">
            <div className="new-agent-card-heading">
              <div>
                <span className="new-agent-step">▦</span>
                <div>
                  <h2 id="details-heading">Business details</h2>
                  <p>Start with the information visitors should hear first.</p>
                </div>
              </div>
            </div>
            <AgentForm submitLabel="Create agent" onSubmit={handleCreate} showTemplates />
          </section>
          <aside className="new-agent-guide">
            <div className="new-agent-guide-mark">
              <BrandMark />
            </div>
            <p className="new-agent-eyebrow">Your first conversation</p>
            <h2>
              Make every hello feel <em>handled.</em>
            </h2>
            <p>A smart, friendly receptionist for your business.</p>
            <div className="new-agent-guide-list">
              <div>
                <span>⌁</span>
                <p>
                  <b>Clear answers</b>
                  <small>Share hours, services, and FAQs instantly.</small>
                </p>
              </div>
              <div>
                <span>♧</span>
                <p>
                  <b>A warm welcome</b>
                  <small>Set the right tone with your own prompt.</small>
                </p>
              </div>
              <div>
                <span>▣</span>
                <p>
                  <b>Private testing</b>
                  <small>Try it out and refine before going live.</small>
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
