import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy notice · Voicy',
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 break-words px-6 py-12 text-sm text-neutral-800">
      <header className="space-y-2">
        <p className="text-xs font-medium tracking-[0.2em] text-neutral-500 uppercase">Privacy</p>
        <h1 className="text-2xl font-semibold tracking-tight">Privacy notice</h1>
        <p className="rounded-md border border-red-300 bg-red-50 p-3 text-xs text-red-800">
          LAUNCH BLOCKER: the contact address and business identity below are placeholders. Replace
          them and have the operator review this notice before enabling public access or live
          providers.
        </p>
      </header>

      <section className="space-y-2">
        <h2 className="font-medium">What this service does</h2>
        <p>
          Voicy lets a business configure an AI receptionist that answers questions and proposes
          appointment times. You are told when you are interacting with an AI assistant.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-medium">Data we process</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Typed messages and speech transcripts you send during a session.</li>
          <li>
            Assistant replies, session status, timings and tool outcomes used for reliability.
          </li>
          <li>Appointment details you confirm (name and selected time) when booking is enabled.</li>
          <li>
            Pseudonymised network identifiers for abuse and rate limiting (HMAC, not plaintext IP).
          </li>
        </ul>
        <p>
          Raw audio is not retained by this application. Audio is sent to the configured speech
          provider for transcription and is discarded after processing.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-medium">Third parties</h2>
        <p>
          Depending on the deployment, speech-to-text (Groq or another configured provider),
          language-model requests (OpenAI or another configured provider), sign-in (Clerk) and
          browser speech playback may involve third-party services. Provider retention and terms
          vary; settings such as <code>store: false</code> reduce but do not guarantee zero provider
          retention. The operator must publish the actual provider list and terms before launch.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-medium">Retention and deletion</h2>
        <p>
          Transcripts default to 30 days and bookings to 90 days, controlled by operator
          configuration and a retention command. A business owner can delete a session and its
          transcript from the dashboard. Backups may retain deleted rows until rotation. To request
          deletion, contact the operator at{' '}
          <span className="font-medium">privacy@example.com (placeholder)</span>.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-medium">Your choices</h2>
        <p>
          Consent is required before a public conversation starts. You can use the text fallback
          instead of a microphone, end the session at any time, and decline any proposed booking.
          Sandbox playground confirmations are test-only and create no real appointment.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-medium">Security</h2>
        <p>
          Session tokens are scoped, short-lived and stored hashed. Owner access requires
          authenticated sign-in. Logs avoid raw prompts and credentials, and public access can be
          disabled globally by the operator.
        </p>
      </section>

      <p className="text-xs text-neutral-500">
        This notice is a template for a fictional demo business; it is not legal advice and must be
        reviewed before production use.
      </p>
    </main>
  );
}
