import type { Metadata } from 'next';
import { PUBLIC_NOTICE_VERSION } from '@voice/contracts';

export const metadata: Metadata = {
  title: 'Privacy notice · Voicy',
};

const serviceOperator = process.env.NEXT_PUBLIC_SERVICE_OPERATOR?.trim() || null;
const privacyContact = process.env.NEXT_PUBLIC_PRIVACY_CONTACT?.trim() || null;
const transcriptRetentionDays = retentionDays(
  process.env.NEXT_PUBLIC_TRANSCRIPT_RETENTION_DAYS,
  30,
);
const bookingRetentionDays = retentionDays(process.env.NEXT_PUBLIC_BOOKING_RETENTION_DAYS, 90);
const privacyContactHref = getPrivacyContactHref(privacyContact);

export default function PrivacyPage() {
  return (
    <main className="workspace-page privacy-page">
      <header className="workspace-hero compact">
        <div>
          <p className="workspace-eyebrow">Voicy workspace</p>
          <h1>Privacy notice</h1>
        </div>
      </header>
      <div className="privacy-content">
        {!serviceOperator || !privacyContact ? (
          <p className="privacy-alert">
            This deployment has not configured a named service operator and privacy contact. Public
            production access is blocked until both are set.
          </p>
        ) : null}

        <section>
          <h2>Service operator</h2>
          <p>
            Voicy is operated by{' '}
            <span className="font-medium">
              {serviceOperator ?? 'Not configured for this deployment'}
            </span>
            . For privacy requests, contact{' '}
            {privacyContactHref ? (
              <a className="font-medium underline" href={privacyContactHref}>
                {privacyContact}
              </a>
            ) : (
              <span className="font-medium">
                {privacyContact ?? 'Not configured for this deployment'}
              </span>
            )}
            .
          </p>
          <p className="privacy-footnote">
            Last updated: 17 December 2026 · Notice version {PUBLIC_NOTICE_VERSION}
          </p>
        </section>

        <section>
          <h2>What this service does</h2>
          <p>
            Voicy lets a business configure an AI receptionist that answers questions and proposes
            appointment times. You are told when you are interacting with an AI assistant.
          </p>
        </section>

        <section>
          <h2>Data we process</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Typed messages and speech transcripts you send during a session.</li>
            <li>
              Assistant replies, session status, timings and tool outcomes used for reliability.
            </li>
            <li>
              If you confirm a booking: your name, selected appointment time, and the email address
              or phone number you provide. Your timezone may also be stored to display the time
              correctly. The business can view these details to manage the appointment.
            </li>
            <li>
              Appointment status and changes, such as cancellation or rescheduling. If appointment
              email delivery is enabled, the email address may be used for confirmation or reminder
              messages.
            </li>
            <li>
              Pseudonymised network identifiers for abuse and rate limiting (HMAC, not plaintext
              IP).
            </li>
          </ul>
          <p>
            Raw audio is not retained by this application. In live voice mode, uploaded audio is
            sent to Groq for transcription and discarded by this application after processing. In
            mock/local mode, no external speech or language-model request is made.
          </p>
        </section>

        <section>
          <h2>Third parties</h2>
          <p>
            In live mode, Groq processes audio for transcription and OpenAI receives message text,
            conversation context, and tool results to generate replies. Clerk processes owner
            sign-in. If booking email is enabled, the operator's SMTP service receives the booking
            email address and appointment details. Spoken replies use your browser or device speech
            service. Provider retention and terms vary; settings such as <code>store: false</code>
            reduce but do not guarantee zero provider retention. Do not send payment, medical, or
            other sensitive information through the receptionist.
          </p>
        </section>

        <section>
          <h2>Retention and deletion</h2>
          <p>
            Session records and transcripts use a {transcriptRetentionDays}-day retention period;
            confirmed bookings and their contact details use a {bookingRetentionDays}-day period.
            The service operator configures these periods and runs scheduled cleanup. A business
            owner can export or delete workspace application data in Settings. Deleting application
            data does not delete the separate Clerk sign-in identity. If backups are enabled, they
            may retain deleted rows until the configured backup rotation expires them; the exact
            backup window depends on the deployment. Public visitors can request deletion through
            the privacy contact above.
          </p>
        </section>

        <section>
          <h2>Your choices</h2>
          <p>
            Consent is required before a public conversation starts. You can use the text fallback
            instead of a microphone, end the session at any time, and decline any proposed booking.
            Sandbox playground confirmations are test-only and create no real appointment.
          </p>
        </section>

        <section>
          <h2>Security</h2>
          <p>
            Session tokens are scoped, short-lived and stored hashed. Owner access requires
            authenticated sign-in. Logs avoid raw prompts and credentials, and public access can be
            disabled globally by the operator.
          </p>
        </section>

        <p className="privacy-footnote">
          The service operator must review this notice against the deployed provider settings,
          backup schedule, business identity, and applicable privacy obligations before launch.
        </p>
      </div>
    </main>
  );
}

function retentionDays(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 && value <= 365 ? value : fallback;
}

function getPrivacyContactHref(contact: string | null): string | null {
  if (contact && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) {
    return `mailto:${contact}`;
  }
  if (contact?.startsWith('https://')) {
    return contact;
  }
  return null;
}
