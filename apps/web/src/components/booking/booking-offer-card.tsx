import type { BookingReceipt, OfferDto } from '@voice/contracts';

function formatRange(startsAt: string, endsAt: string, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  const timeFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${formatter.format(new Date(startsAt))} – ${timeFormatter.format(new Date(endsAt))}`;
}

function formatDateTime(value: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function downloadCalendarEvent(receipt: BookingReceipt, timeZone: string) {
  const escape = (value: string) => value.replace(/[\\;,\n]/g, (character) => `\\${character}`);
  const icsDate = (value: string) =>
    new Date(value)
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}/, '');
  const content = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Voicy//Appointment//EN',
    'BEGIN:VEVENT',
    `UID:${receipt.appointmentId}@voicy`,
    `DTSTAMP:${icsDate(new Date().toISOString())}Z`,
    `DTSTART:${icsDate(receipt.startsAt)}Z`,
    `DTEND:${icsDate(receipt.endsAt)}Z`,
    `SUMMARY:${escape('Appointment with ' + receipt.customerName)}`,
    `DESCRIPTION:${escape('Confirmed through Voicy. Timezone: ' + timeZone)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob([content], { type: 'text/calendar;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'voicy-appointment.ics';
  anchor.click();
  URL.revokeObjectURL(url);
}

export function BookingOfferCard({
  offer,
  receipt,
  timeZone,
  viewerTimeZone,
  busy,
  error,
  onConfirm,
  onDecline,
}: {
  offer: OfferDto | null;
  receipt: BookingReceipt | null;
  timeZone: string;
  viewerTimeZone?: string;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onDecline: () => void;
}) {
  if (receipt) {
    return (
      <section
        aria-label="Booking confirmation"
        className="space-y-2 rounded-lg border border-green-300 bg-green-50 p-4"
      >
        <h2 className="text-sm font-semibold text-green-900">
          {receipt.sandbox ? 'Test booking — not a real appointment' : 'Appointment confirmed'}
        </h2>
        <p className="text-sm text-green-900">
          {receipt.customerName} · {formatRange(receipt.startsAt, receipt.endsAt, timeZone)} ·{' '}
          {timeZone}
        </p>
        {viewerTimeZone && viewerTimeZone !== timeZone ? (
          <p className="text-xs text-green-800">
            Your local time: {formatRange(receipt.startsAt, receipt.endsAt, viewerTimeZone)} ·{' '}
            {viewerTimeZone}
          </p>
        ) : null}
        <button
          type="button"
          onClick={() => downloadCalendarEvent(receipt, timeZone)}
          className="rounded-md border border-green-400 px-3 py-2 text-sm font-medium text-green-900 hover:bg-green-100"
        >
          Add to calendar
        </button>
        {receipt.sandbox ? (
          <p className="text-xs text-green-800">
            Sandbox receipt {receipt.appointmentId}. No appointment row was created.
          </p>
        ) : null}
      </section>
    );
  }

  if (!offer) {
    return null;
  }

  return (
    <section
      aria-label="Booking offer"
      className="space-y-3 rounded-lg border border-neutral-300 bg-white p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-neutral-900">Confirm this time?</h2>
        {offer.sandbox ? (
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900">
            Test booking — not real
          </span>
        ) : null}
      </div>
      <dl className="grid gap-1 text-sm text-neutral-800">
        <div className="flex gap-2">
          <dt className="font-medium">Time:</dt>
          <dd>
            {formatRange(offer.startsAt, offer.endsAt, timeZone)} ({timeZone})
          </dd>
        </div>
        <div className="flex gap-2">
          <dt className="font-medium">Name:</dt>
          <dd>{offer.customerName}</dd>
        </div>
        <div className="flex gap-2 text-xs text-neutral-500">
          <dt>Offer expires:</dt>
          <dd>
            {formatDateTime(offer.expiresAt, timeZone)} ({timeZone})
          </dd>
        </div>
      </dl>
      <p className="text-xs text-neutral-500">
        The assistant cannot book by itself. Pressing a button below is the only confirmation.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:cursor-not-allowed disabled:bg-neutral-300"
        >
          {busy ? 'Confirming…' : 'Confirm'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onDecline}
          className="rounded-md border border-neutral-300 px-4 py-2 text-sm text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed"
        >
          Decline
        </button>
      </div>
    </section>
  );
}
