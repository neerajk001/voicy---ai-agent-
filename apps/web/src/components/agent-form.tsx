'use client';

import type {
  AgentConfig,
  BusinessHour,
  BusinessProfile,
  BusinessService,
  Faq,
} from '@voice/contracts';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';

import { agentTemplates } from '@/lib/agent-templates';
import { useSpeech } from '@/hooks/use-speech';
import { WorkspaceIcon } from './workspace-icon';

export interface AgentFormValues {
  name: string;
  config: AgentConfig;
}

export function AgentForm({
  initial,
  submitLabel,
  onSubmit,
  onArchive,
  showTemplates = false,
}: {
  initial?: AgentFormValues;
  submitLabel: string;
  onSubmit: (values: AgentFormValues) => Promise<void>;
  onArchive?: () => Promise<void>;
  showTemplates?: boolean;
}) {
  const initialValues = normaliseFormValues(initial);
  const config = initialValues.config;
  const [name, setName] = useState(initialValues.name);
  const [businessName, setBusinessName] = useState(config.businessName);
  const [systemPrompt, setSystemPrompt] = useState(config.systemPrompt);
  const [timezone, setTimezone] = useState(config.timezone);
  const [openingInfo, setOpeningInfo] = useState(config.openingInfo);
  const [contactInfo, setContactInfo] = useState(config.contactInfo);
  const [voicePreference, setVoicePreference] = useState(config.voicePreference ?? '');
  const [bookingEnabled, setBookingEnabled] = useState(config.bookingEnabled);
  const [faqs, setFaqs] = useState<Faq[]>(config.faqs);
  const [businessProfile, setBusinessProfile] = useState<BusinessProfile>(config.businessProfile!);
  const [selectedTemplate, setSelectedTemplate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [archivePrompt, setArchivePrompt] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState(() => formSnapshot(initialValues));
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const { voices } = useSpeech(voicePreference);

  const currentValues: AgentFormValues = {
    name,
    config: {
      schemaVersion: 1,
      businessName,
      systemPrompt,
      timezone,
      language: 'en',
      voicePreference: voicePreference.trim() ? voicePreference.trim() : null,
      openingInfo,
      contactInfo,
      faqs,
      bookingEnabled,
      businessProfile,
    },
  };
  const isDirty = formSnapshot(currentValues) !== savedSnapshot;

  useEffect(() => {
    if (!isDirty) return;
    const warnBeforeLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeLeave);
    return () => window.removeEventListener('beforeunload', warnBeforeLeave);
  }, [isDirty]);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  function applyTemplate(templateId: string) {
    setSelectedTemplate(templateId);
    const template = agentTemplates.find((item) => item.id === templateId);
    if (!template) return;
    const templateConfig = template.config;
    setName(template.agentName);
    setBusinessName(templateConfig.businessName);
    setSystemPrompt(templateConfig.systemPrompt);
    setTimezone(templateConfig.timezone);
    setOpeningInfo(templateConfig.openingInfo);
    setContactInfo(templateConfig.contactInfo);
    setVoicePreference(templateConfig.voicePreference ?? '');
    setBookingEnabled(templateConfig.bookingEnabled);
    setFaqs(templateConfig.faqs);
    setBusinessProfile(templateConfig.businessProfile ?? emptyBusinessProfile());
  }

  function updateService(index: number, patch: Partial<BusinessService>) {
    setBusinessProfile((previous) => ({
      ...previous,
      services: previous.services.map((service, itemIndex) =>
        itemIndex === index ? { ...service, ...patch } : service,
      ),
    }));
  }

  function updateHour(index: number, patch: Partial<BusinessHour>) {
    setBusinessProfile((previous) => ({
      ...previous,
      hours: previous.hours.map((hour, itemIndex) =>
        itemIndex === index ? { ...hour, ...patch } : hour,
      ),
    }));
  }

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
      event.currentTarget
        .querySelector<HTMLDetailsElement>('#agent-faqs')
        ?.setAttribute('open', '');
      setError('Every FAQ needs a question and an answer.');
      return;
    }
    if (businessProfile.services.some((service) => !service.name.trim())) {
      event.currentTarget
        .querySelector<HTMLDetailsElement>('#agent-profile')
        ?.setAttribute('open', '');
      setError('Every service needs a name, or remove the empty service.');
      return;
    }

    setBusy(true);
    try {
      const values = {
        ...currentValues,
        name: name.trim(),
        config: { ...currentValues.config, businessName: businessName.trim() },
      };
      await onSubmit(values);
      setSavedSnapshot(formSnapshot(values));
      setLastSavedAt(new Date());
      setError(null);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Could not save the agent.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="agent-form"
      onSubmit={handleSubmit}
      onInvalidCapture={(event) => {
        if (event.target instanceof HTMLElement) {
          const section = event.target.closest('details');
          if (section) section.open = true;
        }
      }}
    >
      {showTemplates ? (
        <section className="agent-form-template">
          <label htmlFor="agent-template" className="block text-sm font-medium text-neutral-800">
            Start with a template
          </label>
          <p className="mt-1 text-xs text-neutral-500">
            Prefill services, hours, and answers for your business type.
          </p>
          <select
            id="agent-template"
            value={selectedTemplate}
            onChange={(event) => applyTemplate(event.target.value)}
            className={`${inputClass} mt-3 bg-white`}
          >
            <option value="">Choose a business type…</option>
            {agentTemplates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name} — {template.description}
              </option>
            ))}
          </select>
        </section>
      ) : null}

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
            placeholder="e.g. Fern Studio"
            className={inputClass}
          />
        </Field>
      </div>

      <div className="agent-form-sections">
        <details id="agent-profile" className="agent-form-section">
          <FormSectionSummary
            title="Business information"
            description="Location, services, and weekly hours"
          />
          <div className="agent-form-section-content space-y-4">
            <Field label="Location" htmlFor="business-location">
              <input
                id="business-location"
                value={businessProfile.location}
                onChange={(event) =>
                  setBusinessProfile((previous) => ({ ...previous, location: event.target.value }))
                }
                maxLength={240}
                placeholder="e.g. 12 Main Street, Bengaluru"
                className={inputClass}
              />
            </Field>
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-medium text-neutral-800">Services</h3>
                  <p className="text-xs text-neutral-500">
                    Add the services visitors can ask about.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setBusinessProfile((previous) => ({
                      ...previous,
                      services: [
                        ...previous.services,
                        { name: '', description: '', price: '', durationMinutes: null },
                      ],
                    }))
                  }
                  disabled={businessProfile.services.length >= 20}
                  className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:text-neutral-400"
                >
                  Add service
                </button>
              </div>
              {businessProfile.services.length === 0 ? (
                <p className="text-sm text-neutral-500">No services added yet.</p>
              ) : null}
              {businessProfile.services.map((service, index) => (
                <div
                  key={index}
                  className="grid gap-2 rounded-md border border-neutral-200 p-3 sm:grid-cols-2"
                >
                  <input
                    aria-label={`Service ${index + 1} name`}
                    value={service.name}
                    onChange={(event) => updateService(index, { name: event.target.value })}
                    maxLength={80}
                    placeholder="Service name"
                    className={inputClass}
                  />
                  <input
                    aria-label={`Service ${index + 1} price`}
                    value={service.price}
                    onChange={(event) => updateService(index, { price: event.target.value })}
                    maxLength={40}
                    placeholder="Price, e.g. ₹800"
                    className={inputClass}
                  />
                  <input
                    aria-label={`Service ${index + 1} description`}
                    value={service.description}
                    onChange={(event) => updateService(index, { description: event.target.value })}
                    maxLength={240}
                    placeholder="Short description"
                    className={inputClass}
                  />
                  <div className="flex gap-2">
                    <input
                      aria-label={`Service ${index + 1} duration`}
                      type="number"
                      min={5}
                      max={480}
                      step={5}
                      value={service.durationMinutes ?? ''}
                      onChange={(event) =>
                        updateService(index, {
                          durationMinutes: event.target.value ? Number(event.target.value) : null,
                        })
                      }
                      placeholder="Minutes"
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setBusinessProfile((previous) => ({
                          ...previous,
                          services: previous.services.filter((_, itemIndex) => itemIndex !== index),
                        }))
                      }
                      className="shrink-0 px-2 text-sm text-red-700 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <h3 className="text-sm font-medium text-neutral-800">Weekly hours</h3>
              <div className="space-y-2">
                {businessProfile.hours.map((hour, index) => (
                  <div key={hour.day} className="agent-form-hours">
                    <span className="text-sm text-neutral-700">{hour.day}</span>
                    <input
                      aria-label={`${hour.day} opening time`}
                      type="time"
                      value={hour.open}
                      disabled={hour.closed}
                      onChange={(event) => updateHour(index, { open: event.target.value })}
                      className={inputClass}
                    />
                    <input
                      aria-label={`${hour.day} closing time`}
                      type="time"
                      value={hour.close}
                      disabled={hour.closed}
                      onChange={(event) => updateHour(index, { close: event.target.value })}
                      className={inputClass}
                    />
                    <label className="flex items-center gap-2 text-xs text-neutral-600">
                      <input
                        type="checkbox"
                        checked={hour.closed}
                        onChange={(event) => updateHour(index, { closed: event.target.checked })}
                      />
                      Closed
                    </label>
                  </div>
                ))}
              </div>
            </div>
            <Field label="Booking policy" htmlFor="booking-policy">
              <textarea
                id="booking-policy"
                value={businessProfile.bookingPolicy}
                onChange={(event) =>
                  setBusinessProfile((previous) => ({
                    ...previous,
                    bookingPolicy: event.target.value,
                  }))
                }
                maxLength={500}
                rows={2}
                placeholder="e.g. Ask for the visitor name and confirm the exact slot before booking."
                className={inputClass}
              />
            </Field>
          </div>
        </details>

        <details className="agent-form-section">
          <FormSectionSummary
            title="Voice and booking"
            description="Instructions, timezone, and booking settings"
          />
          <div className="agent-form-section-content space-y-4">
            <Field label="Receptionist instructions" htmlFor="system-prompt">
              <textarea
                id="system-prompt"
                value={systemPrompt}
                onChange={(event) => setSystemPrompt(event.target.value)}
                maxLength={2000}
                rows={4}
                placeholder="Tell your receptionist what to say and how to respond."
                className={inputClass}
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Time zone" htmlFor="timezone">
                <input
                  id="timezone"
                  value={timezone}
                  onChange={(event) => setTimezone(event.target.value)}
                  placeholder="Asia/Kolkata"
                  className={inputClass}
                />
              </Field>
              <Field label="Preferred voice (optional)" htmlFor="voice">
                {voices.length > 0 ? (
                  <select
                    id="voice"
                    value={voicePreference}
                    onChange={(event) => setVoicePreference(event.target.value)}
                    className={inputClass}
                  >
                    <option value="">Browser default</option>
                    {voices.map((voice) => (
                      <option key={voice.voiceURI} value={voice.voiceURI}>
                        {voice.name} ({voice.lang})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="voice"
                    value={voicePreference}
                    onChange={(event) => setVoicePreference(event.target.value)}
                    maxLength={200}
                    placeholder="Browser default"
                    className={inputClass}
                  />
                )}
                <p className="mt-1 text-xs text-neutral-500">
                  {voices.length > 0
                    ? 'This browser voice is used for replies on supported devices.'
                    : 'Available browser voices appear when speech synthesis is supported.'}
                </p>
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

            <label className="agent-form-booking flex items-center gap-2 text-sm text-neutral-700">
              <input
                type="checkbox"
                checked={bookingEnabled}
                onChange={(event) => setBookingEnabled(event.target.checked)}
              />
              Enable appointment booking
            </label>
          </div>
        </details>

        <details id="agent-faqs" className="agent-form-section">
          <FormSectionSummary
            title="Frequently asked questions"
            description={
              faqs.length === 0
                ? 'Add answers for common questions'
                : `${faqs.length} of 20 answers`
            }
          />
          <div className="agent-form-section-content space-y-3">
            <div className="flex items-center justify-end">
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
          </div>
        </details>
      </div>

      <div className="agent-form-footer">
        {error ? (
          <p ref={errorRef} tabIndex={-1} role="alert" className="agent-form-error">
            {error}
          </p>
        ) : null}

        <div className="agent-form-actions">
          <p className="agent-form-status" aria-live="polite">
            {isDirty
              ? 'Unsaved changes'
              : lastSavedAt
                ? `Saved ${lastSavedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
                : null}
          </p>
          <button
            type="submit"
            disabled={busy || (Boolean(initial) && !isDirty)}
            className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:cursor-not-allowed disabled:bg-neutral-300"
          >
            {busy ? 'Saving…' : !isDirty && initial ? 'Saved' : submitLabel}
          </button>
          {onArchive ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setArchivePrompt(true)}
              className="rounded-md border border-red-300 px-4 py-2 text-sm text-red-700 hover:bg-red-50 disabled:cursor-not-allowed"
            >
              Archive agent
            </button>
          ) : null}
        </div>
      </div>
      {onArchive && archivePrompt ? (
        <div
          role="alertdialog"
          aria-label="Confirm agent archive"
          className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900"
        >
          <p>Archive this agent? It will stop accepting new public sessions.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void onArchive()
                  .catch((archiveError: unknown) => {
                    setError(
                      archiveError instanceof Error
                        ? archiveError.message
                        : 'Could not archive the agent.',
                    );
                  })
                  .finally(() => {
                    setBusy(false);
                    setArchivePrompt(false);
                  });
              }}
              className="rounded-md bg-red-700 px-3 py-2 font-medium text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:bg-red-300"
            >
              {busy ? 'Archiving…' : 'Yes, archive'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setArchivePrompt(false)}
              className="rounded-md border border-red-300 px-3 py-2 font-medium text-red-800 hover:bg-red-100 disabled:cursor-not-allowed"
            >
              Keep agent
            </button>
          </div>
        </div>
      ) : null}
    </form>
  );
}

function FormSectionSummary({ title, description }: { title: string; description: string }) {
  return (
    <summary>
      <span>
        <strong>{title}</strong>
        <small>{description}</small>
      </span>
      <WorkspaceIcon name="chevron" />
    </summary>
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

const inputClass = 'agent-form-input';

function emptyBusinessProfile(): BusinessProfile {
  return {
    location: '',
    services: [],
    hours: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(
      (day) => ({ day: day as BusinessHour['day'], open: '09:00', close: '17:00', closed: false }),
    ),
    bookingPolicy: '',
  };
}

function normaliseFormValues(initial?: AgentFormValues): AgentFormValues {
  const config = initial?.config;
  return {
    name: initial?.name ?? '',
    config: {
      schemaVersion: 1,
      businessName: config?.businessName ?? '',
      systemPrompt: config?.systemPrompt ?? '',
      timezone: config?.timezone ?? 'Asia/Kolkata',
      language: 'en',
      voicePreference: config?.voicePreference ?? null,
      openingInfo: config?.openingInfo ?? '',
      contactInfo: config?.contactInfo ?? '',
      faqs: config?.faqs ?? [],
      bookingEnabled: config?.bookingEnabled ?? false,
      businessProfile: config?.businessProfile ?? emptyBusinessProfile(),
    },
  };
}

function formSnapshot(values: AgentFormValues): string {
  return JSON.stringify(values);
}
