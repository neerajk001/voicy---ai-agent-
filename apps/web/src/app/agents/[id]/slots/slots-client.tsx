'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addLocalDays, localDateTimeToUtc, todayInTimeZone } from '@voice/contracts';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { useRequireSignIn } from '@/hooks/use-require-sign-in';
import { createSlot, deleteSlot, getAgent, listSlots, OwnerApiError } from '@/lib/owner-api';

function formatSlot(startsAt: string, endsAt: string, timeZone: string): string {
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

export function SlotsClient({ agentId }: { agentId: string }) {
  const getToken = useRequireSignIn();
  const queryClient = useQueryClient();
  const [date, setDate] = useState('');
  const [time, setTime] = useState('10:00');
  const [error, setError] = useState<string | null>(null);

  const agent = useQuery({
    queryKey: ['agent', agentId],
    queryFn: async () => getAgent(await getToken(), agentId),
  });
  const timeZone = agent.data?.draftConfig.timezone ?? 'Asia/Kolkata';
  const today = todayInTimeZone(timeZone);
  const to = addLocalDays(today, 7);

  useEffect(() => {
    if (!date) {
      setDate(addLocalDays(today, 1));
    }
  }, [date, today]);

  const slots = useQuery({
    queryKey: ['slots', agentId, today, to],
    queryFn: async () => listSlots(await getToken(), agentId, today, to),
  });

  const add = useMutation({
    mutationFn: async () => {
      const startsAt = localDateTimeToUtc(`${date}T${time}`, timeZone).toISOString();
      return createSlot(await getToken(), agentId, startsAt);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['slots', agentId] });
    },
  });

  const remove = useMutation({
    mutationFn: async (slotId: string) => deleteSlot(await getToken(), agentId, slotId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['slots', agentId] });
    },
  });

  return (
    <main className="mx-auto w-full max-w-4xl space-y-6 px-6 py-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Slots</h1>
          <p className="text-sm text-neutral-600">
            Fixed 30-minute slots in {timeZone}. Only future, unbooked slots can be removed.
          </p>
        </div>
        <nav className="flex flex-wrap gap-3 text-sm">
          <Link href={`/agents/${agentId}`} className="text-neutral-600 hover:underline">
            Configure
          </Link>
          <Link href={`/agents/${agentId}/playground`} className="text-neutral-600 hover:underline">
            Playground
          </Link>
          <Link
            href={`/agents/${agentId}/appointments`}
            className="text-neutral-600 hover:underline"
          >
            Appointments
          </Link>
        </nav>
      </header>

      <section className="space-y-3 rounded-lg border border-neutral-200 bg-white p-5">
        <h2 className="text-sm font-medium text-neutral-800">Add a slot</h2>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            setError(null);
            add.mutate(undefined, {
              onError: (mutationError) => {
                setError(
                  mutationError instanceof OwnerApiError
                    ? mutationError.message
                    : 'Could not create the slot.',
                );
              },
            });
          }}
        >
          <label className="space-y-1 text-sm">
            <span className="block text-neutral-700">Date</span>
            <input
              type="date"
              value={date}
              min={today}
              onChange={(event) => setDate(event.target.value)}
              required
              className="rounded-md border border-neutral-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="block text-neutral-700">Time</span>
            <input
              type="time"
              step={1800}
              value={time}
              onChange={(event) => setTime(event.target.value)}
              required
              className="rounded-md border border-neutral-300 px-3 py-2 text-sm"
            />
          </label>
          <button
            type="submit"
            disabled={add.isPending || !date}
            className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:cursor-not-allowed disabled:bg-neutral-300"
          >
            {add.isPending ? 'Adding…' : 'Add slot'}
          </button>
        </form>
        {error ? (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        ) : null}
        <p className="text-xs text-neutral-500">
          Slots must align to a 30-minute UTC boundary; times are converted from {timeZone}.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-neutral-700">Next 7 days</h2>
        {slots.isPending ? <p className="text-sm text-neutral-500">Loading slots…</p> : null}
        {slots.isError ? (
          <p role="alert" className="text-sm text-red-700">
            {slots.error instanceof Error ? slots.error.message : 'Could not load slots.'}
          </p>
        ) : null}
        {slots.data && slots.data.length === 0 ? (
          <p className="text-sm text-neutral-500">No slots in this range.</p>
        ) : null}
        {slots.data && slots.data.length > 0 ? (
          <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
            {slots.data.map((slot) => (
              <li
                key={slot.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex items-center gap-3">
                  <span className="text-sm text-neutral-800">
                    {formatSlot(slot.startsAt, slot.endsAt, timeZone)}
                  </span>
                  {slot.booked ? (
                    <span className="rounded-full bg-neutral-900 px-2 py-0.5 text-xs text-white">
                      Booked
                    </span>
                  ) : (
                    <span className="text-xs text-neutral-500">Available</span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={remove.isPending}
                  onClick={() => {
                    if (window.confirm('Remove this slot?')) {
                      remove.mutate(slot.id);
                    }
                  }}
                  className="text-sm text-red-700 hover:underline disabled:text-neutral-400"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {remove.isError ? (
          <p role="alert" className="text-sm text-red-700">
            {remove.error instanceof Error ? remove.error.message : 'Could not remove the slot.'}
          </p>
        ) : null}
      </section>
    </main>
  );
}
