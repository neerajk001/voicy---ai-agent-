'use client';

import type { AgentConfig, Faq } from '@voice/contracts';
import { useState, type FormEvent, type ReactNode } from 'react';

export interface AgentFormValues {
  name: string;
  config: AgentConfig;
}

export function AgentForm({
  initial,
  submitLabel,
  onSubmit,
  onArchive,
}: {
  initial?: AgentFormValues;
  submitLabel: string;
  onSubmit: (values: AgentFormValues) => Promise<void>;
  onArchive?: () => Promise<void>;
}) {
  const config = initial?.config;
  const [name, setName] = useState(initial?.name ?? '');
  const [businessName, setBusinessName] = useState(config?.businessName ?? '');
  const [systemPrompt, setSystemPrompt] = useState(config?.systemPrompt ?? '');
  const [timezone, setTimezone] = useState(config?.timezone ?? 'Asia/Kolkata');
  const [openingInfo, setOpeningInfo] = useState(config?.openingInfo ?? '');
  const [contactInfo, setContactInfo] = useState(config?.contactInfo ?? '');
  const [voicePreference, setVoicePreference] = useState(config?.voicePreference ?? '');
  const [bookingEnabled, setBookingEnabled] = useState(config?.bookingEnabled ?? false);
  const [faqs, setFaqs] = useState<Faq[]>(config?.faqs ?? []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!name.trim() || !businessName.trim()) {
      setError('Name and business name are required.');
      return;
    }
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    } catch {
      setError('Timezone must be a valid IANA name, for example Asia/Kolkata.');
      return;
    }
    if (faqs.some((faq) => !faq.question.trim() || !faq.answer.trim())) {
      setError('Every FAQ needs a question and an answer.');
      return;
    }

    setBusy(true);
    try {
      await onSubmit({
        name: name.trim(),
        config: {
          schemaVersion: 1,
          businessName: businessName.trim(),
          systemPrompt,
          timezone,
          language: 'en',
          voicePreference: voicePreference.trim() ? voicePreference.trim() : null,
          openingInfo,
          contactInfo,
          faqs,
          bookingEnabled,
        },
      });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Could not save the agent.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Agent name" htmlFor="agent-name">
          <input
            id="agent-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            required
            placeholder="e.g. AI Receptionist"
            className={inputClass}
          />
        </Field>
        <Field label="Business name" htmlFor="business-name">
          <input
            id="business-name"
            value={businessName}
            onChange={(event) => setBusinessName(event.target.value)}
            maxLength={80}
            required
            placeholder="e.g. Acme Clinic"
            className={inputClass}
          />
        </Field>
      </div>

      <Field label="System prompt" htmlFor="system-prompt">
        <textarea
          id="system-prompt"
          value={systemPrompt}
          onChange={(event) => setSystemPrompt(event.target.value)}
          maxLength={2000}
          rows={4}
          placeholder="Describe what your agent should do, how it should behave, and what information it should share..."
          className={inputClass}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Timezone (IANA)" htmlFor="timezone">
          <input
            id="timezone"
            value={timezone}
            onChange={(event) => setTimezone(event.target.value)}
            placeholder="Asia/Kolkata"
            className={inputClass}
          />
        </Field>
        <Field label="Preferred voice (optional)" htmlFor="voice">
          <input
            id="voice"
            value={voicePreference}
            onChange={(event) => setVoicePreference(event.target.value)}
            maxLength={200}
            placeholder="Select a voice"
            className={inputClass}
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Opening information" htmlFor="opening-info">
          <textarea
            id="opening-info"
            value={openingInfo}
            onChange={(event) => setOpeningInfo(event.target.value)}
            maxLength={500}
            rows={3}
            placeholder="e.g. Business hours, services, location..."
            className={inputClass}
          />
        </Field>
        <Field label="Contact information" htmlFor="contact-info">
          <textarea
            id="contact-info"
            value={contactInfo}
            onChange={(event) => setContactInfo(event.target.value)}
            maxLength={500}
            rows={3}
            placeholder="e.g. Phone, email, website..."
            className={inputClass}
          />
        </Field>
      </div>

      <label className="flex items-center gap-2 text-sm text-neutral-700">
        <input
          type="checkbox"
          checked={bookingEnabled}
          onChange={(event) => setBookingEnabled(event.target.checked)}
        />
        Booking enabled (booking tools arrive in a later milestone)
      </label>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-neutral-800">FAQs ({faqs.length}/20)</h2>
          <button
            type="button"
            onClick={() => setFaqs((previous) => [...previous, { question: '', answer: '' }])}
            disabled={faqs.length >= 20}
            className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:text-neutral-400"
          >
            Add FAQ
          </button>
        </div>
        {faqs.length === 0 ? <p className="text-sm text-neutral-500">No FAQs yet.</p> : null}
        {faqs.map((faq, index) => (
          <div key={index} className="space-y-2 rounded-md border border-neutral-200 p-3">
            <input
              aria-label={`FAQ ${index + 1} question`}
              value={faq.question}
              onChange={(event) =>
                setFaqs((previous) =>
                  previous.map((item, itemIndex) =>
                    itemIndex === index ? { ...item, question: event.target.value } : item,
                  ),
                )
              }
              maxLength={200}
              placeholder="Question"
              className={inputClass}
            />
            <textarea
              aria-label={`FAQ ${index + 1} answer`}
              value={faq.answer}
              onChange={(event) =>
                setFaqs((previous) =>
                  previous.map((item, itemIndex) =>
                    itemIndex === index ? { ...item, answer: event.target.value } : item,
                  ),
                )
              }
              maxLength={500}
              rows={2}
              placeholder="Answer"
              className={inputClass}
            />
            <button
              type="button"
              onClick={() =>
                setFaqs((previous) => previous.filter((_, itemIndex) => itemIndex !== index))
              }
              className="text-sm text-red-700 hover:underline"
            >
              Remove
            </button>
          </div>
        ))}
      </section>

      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:cursor-not-allowed disabled:bg-neutral-300"
        >
          {busy ? 'Saving…' : submitLabel}
          {!busy ? '  →' : ''}
        </button>
        {onArchive ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (window.confirm('Archive this agent? It will stop accepting new sessions.')) {
                setBusy(true);
                void onArchive()
                  .catch((archiveError: unknown) => {
                    setError(
                      archiveError instanceof Error
                        ? archiveError.message
                        : 'Could not archive the agent.',
                    );
                  })
                  .finally(() => setBusy(false));
              }
            }}
            className="rounded-md border border-red-300 px-4 py-2 text-sm text-red-700 hover:bg-red-50 disabled:cursor-not-allowed"
          >
            Archive agent
          </button>
        ) : null}
      </div>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-neutral-700">
        {label}
      </label>
      {children}
    </div>
  );
}

const inputClass =
  'w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none';
