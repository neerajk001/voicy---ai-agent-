import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy notice · Voicy',
};

const privacyContact = process.env.NEXT_PUBLIC_PRIVACY_CONTACT ?? 'the Voicy operator';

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
        <p className="privacy-alert">
          Review the contact address and business identity with the operator before enabling public
          access or live providers.
        </p>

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
            Raw audio is not retained by this application. Audio is sent to the configured speech
            provider for transcription and is discarded by this application after processing.
          </p>
        </section>

        <section>
          <h2>Third parties</h2>
          <p>
            Depending on the deployment, speech-to-text (Groq or another configured provider),
            language-model requests (OpenAI or another configured provider), sign-in (Clerk) and
            browser speech playback may involve third-party services. Provider retention and terms
            vary; settings such as <code>store: false</code> reduce but do not guarantee zero
            provider retention. The operator must publish the actual provider list and terms before
            launch.
          </p>
        </section>

        <section>
          <h2>Retention and deletion</h2>
          <p>
            Transcripts default to 30 days and bookings, including appointment contact details and
            status history, to 90 days. The operator can configure these periods. A business owner
            can delete a session and its transcript from the dashboard; this does not immediately
            delete a separate appointment record. Backups may retain deleted rows until rotation. To
            request deletion, contact the operator at{' '}
            <span className="font-medium">{privacyContact}</span>.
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
          This notice is a product template, not legal advice. The operator should review it and
          provide the final business identity, provider list, and contact address before launch.
        </p>
      </div>
    </main>
  );
}
