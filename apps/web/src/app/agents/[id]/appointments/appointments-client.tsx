'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { useRequireSignIn } from '@/hooks/use-require-sign-in';
import { cancelAppointment, deleteAppointment, getAgent, listAppointments } from '@/lib/owner-api';

function formatRange(startsAt: string, endsAt: string, timeZone: string): string {
  const date = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date(startsAt));
  const start = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(startsAt));
  const end = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(endsAt));
  return `${date} · ${start}–${end}`;
}

export function AppointmentsClient({ agentId }: { agentId: string }) {
  const getToken = useRequireSignIn();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<'ALL' | 'CONFIRMED' | 'CANCELLED'>('ALL');
  const [cursor, setCursor] = useState<string | undefined>();
  const [items, setItems] = useState<Awaited<ReturnType<typeof listAppointments>>['items']>([]);
  const [pendingAction, setPendingAction] = useState<{
    kind: 'cancel' | 'delete';
    appointmentId: string;
  } | null>(null);
  const agent = useQuery({
    queryKey: ['agent', agentId],
    queryFn: async () => getAgent(await getToken(), agentId),
  });
  const timeZone = agent.data?.draftConfig.timezone ?? 'Asia/Kolkata';

  const appointments = useQuery({
    queryKey: ['appointments', agentId, status],
    queryFn: async () =>
      listAppointments(await getToken(), agentId, status === 'ALL' ? undefined : status, cursor),
  });

  useEffect(() => {
    if (!appointments.data) return;
    setItems((previous) =>
      cursor ? [...previous, ...appointments.data.items] : appointments.data.items,
    );
  }, [appointments.data, cursor]);

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ['appointments', agentId] });
    await queryClient.invalidateQueries({ queryKey: ['slots', agentId] });
  };

  const cancel = useMutation({
    mutationFn: async (appointmentId: string) =>
      cancelAppointment(await getToken(), agentId, appointmentId),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: async (appointmentId: string) =>
      deleteAppointment(await getToken(), agentId, appointmentId),
    onSuccess: invalidate,
  });

  return (
    <main className="mx-auto w-full max-w-4xl space-y-6 px-6 py-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Appointments</h1>
          <p className="text-sm text-neutral-600">
            Confirmed bookings in {timeZone}. Cancelling frees a future slot.
          </p>
        </div>
        <nav className="flex flex-wrap gap-3 text-sm">
          <Link href={`/agents/${agentId}`} className="text-neutral-600 hover:underline">
            Configure
          </Link>
          <Link href={`/agents/${agentId}/slots`} className="text-neutral-600 hover:underline">
            Slots
          </Link>
          <Link href={`/agents/${agentId}/playground`} className="text-neutral-600 hover:underline">
            Playground
          </Link>
        </nav>
      </header>

      <div className="flex items-center gap-2 text-sm">
        <label htmlFor="status-filter" className="text-neutral-600">
          Status
        </label>
        <select
          id="status-filter"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as typeof status);
            setCursor(undefined);
            setItems([]);
          }}
          className="rounded-md border border-neutral-300 px-2 py-1"
        >
          <option value="ALL">All</option>
          <option value="CONFIRMED">Confirmed</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
      </div>

      {appointments.isPending ? (
        <p className="text-sm text-neutral-500">Loading appointments…</p>
      ) : null}
      {appointments.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {appointments.error instanceof Error
            ? appointments.error.message
            : 'Could not load appointments.'}
        </p>
      ) : null}
      {cancel.isError || remove.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {(cancel.error ?? remove.error) instanceof Error
            ? (cancel.error ?? remove.error)?.message
            : 'Action failed.'}
        </p>
      ) : null}
      {appointments.data && items.length === 0 ? (
        <p className="text-sm text-neutral-500">
          No appointments yet. A confirmed public offer will appear here; private playground
          confirmations remain sandbox receipts.
        </p>
      ) : null}

      {items.length > 0 ? (
        <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
          {items.map((appointment) => (
            <li
              key={appointment.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div>
                <p className="text-sm font-medium text-neutral-900">{appointment.customerName}</p>
                <p className="text-xs text-neutral-500">
                  {formatRange(appointment.startsAt, appointment.endsAt, timeZone)} ·{' '}
                  {appointment.status}
                </p>
                {appointment.customerEmail || appointment.customerPhone ? (
                  <p className="text-xs text-neutral-600">
                    {[appointment.customerEmail, appointment.customerPhone]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                ) : null}
                {appointment.customerTimeZone ? (
                  <p className="text-xs text-neutral-500">
                    Customer timezone: {appointment.customerTimeZone}
                  </p>
                ) : null}
                {appointment.history.length > 1 ? (
                  <details className="mt-2 text-xs text-neutral-600">
                    <summary className="cursor-pointer hover:underline">Activity history</summary>
                    <ol className="mt-1 space-y-1 pl-4">
                      {appointment.history.map((event) => (
                        <li key={event.id}>
                          {event.type.toLowerCase()} · {formatHistoryDate(event.createdAt)}
                        </li>
                      ))}
                    </ol>
                  </details>
                ) : null}
              </div>
              <div className="flex items-center gap-3 text-sm">
                {appointment.status === 'CONFIRMED' ? (
                  <button
                    type="button"
                    disabled={cancel.isPending}
                    onClick={() =>
                      setPendingAction({ kind: 'cancel', appointmentId: appointment.id })
                    }
                    className="text-red-700 hover:underline disabled:text-neutral-400"
                  >
                    Cancel
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={remove.isPending}
                    onClick={() =>
                      setPendingAction({ kind: 'delete', appointmentId: appointment.id })
                    }
                    className="text-neutral-600 hover:underline disabled:text-neutral-400"
                  >
                    Delete
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {pendingAction ? (
        <div
          role="alertdialog"
          aria-label="Confirm appointment action"
          className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900"
        >
          <p>
            {pendingAction.kind === 'cancel'
              ? 'Cancel this appointment? The slot will become available again.'
              : 'Delete this cancelled appointment permanently?'}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={cancel.isPending || remove.isPending}
              onClick={() => {
                const action = pendingAction;
                setPendingAction(null);
                if (action.kind === 'cancel') {
                  cancel.mutate(action.appointmentId);
                } else {
                  remove.mutate(action.appointmentId);
                }
              }}
              className="rounded-md bg-red-700 px-3 py-2 font-medium text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:bg-red-300"
            >
              {cancel.isPending || remove.isPending ? 'Working…' : 'Continue'}
            </button>
            <button
              type="button"
              disabled={cancel.isPending || remove.isPending}
              onClick={() => setPendingAction(null)}
              className="rounded-md border border-red-300 px-3 py-2 font-medium text-red-800 hover:bg-red-100 disabled:cursor-not-allowed disabled:text-red-300"
            >
              Keep appointment
            </button>
          </div>
        </div>
      ) : null}
      {appointments.data?.nextCursor ? (
        <button
          type="button"
          disabled={appointments.isFetching}
          onClick={() => setCursor(appointments.data?.nextCursor ?? undefined)}
          className="rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:text-neutral-400"
        >
          {appointments.isFetching ? 'Loading…' : 'Load older appointments'}
        </button>
      ) : null}
    </main>
  );
}

function formatHistoryDate(value: string): string {
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}
