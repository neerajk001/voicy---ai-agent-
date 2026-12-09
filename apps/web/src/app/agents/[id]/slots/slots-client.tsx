'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addLocalDays, localDateTimeToUtc, todayInTimeZone } from '@voice/contracts';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { useRequireSignIn } from '@/hooks/use-require-sign-in';
import {
  createSlot,
  createSlots,
  createAvailabilityException,
  deleteAvailabilityException,
  deleteSlot,
  deleteSlots,
  getAgent,
  listAvailabilityExceptions,
  listSlots,
  OwnerApiError,
} from '@/lib/owner-api';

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
  const [pendingRemoveId, setPendingRemoveId] = useState<string | null>(null);
  const [bulkFrom, setBulkFrom] = useState('');
  const [bulkTo, setBulkTo] = useState('');
  const [bulkMessage, setBulkMessage] = useState<string | null>(null);
  const [bulkDeleteFrom, setBulkDeleteFrom] = useState('');
  const [bulkDeleteTo, setBulkDeleteTo] = useState('');
  const [pendingBulkDelete, setPendingBulkDelete] = useState(false);
  const [blackoutDate, setBlackoutDate] = useState('');
  const [blackoutReason, setBlackoutReason] = useState('');
  const [blackoutClosed, setBlackoutClosed] = useState(true);
  const [exceptionOpen, setExceptionOpen] = useState('09:00');
  const [exceptionClose, setExceptionClose] = useState('17:00');
  const [pendingExceptionId, setPendingExceptionId] = useState<string | null>(null);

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

  const exceptions = useQuery({
    queryKey: ['availability-exceptions', agentId],
    queryFn: async () => listAvailabilityExceptions(await getToken(), agentId),
  });

  const add = useMutation({
    mutationFn: async () => {
      const startsAt = localDateTimeToUtc(`${date}T${time}`, timeZone).toISOString();
      return createSlot(await getToken(), agentId, startsAt);
    },
    onSuccess: async () => {
      setPendingRemoveId(null);
      await queryClient.invalidateQueries({ queryKey: ['slots', agentId] });
    },
  });

  const remove = useMutation({
    mutationFn: async (slotId: string) => deleteSlot(await getToken(), agentId, slotId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['slots', agentId] });
    },
  });

  const bulk = useMutation({
    mutationFn: async () => createSlots(await getToken(), agentId, bulkFrom, bulkTo),
    onSuccess: async (result) => {
      setBulkMessage(`Created ${result.created} slots; skipped ${result.skipped} duplicates.`);
      await queryClient.invalidateQueries({ queryKey: ['slots', agentId] });
    },
  });

  const bulkDelete = useMutation({
    mutationFn: async () => deleteSlots(await getToken(), agentId, bulkDeleteFrom, bulkDeleteTo),
    onSuccess: async (result) => {
      setPendingBulkDelete(false);
      setBulkMessage(
        `Removed ${result.deleted} available slots; preserved ${result.skipped} booked or referenced slots.`,
      );
      await queryClient.invalidateQueries({ queryKey: ['slots', agentId] });
    },
  });

  const blackout = useMutation({
    mutationFn: async () =>
      createAvailabilityException(await getToken(), agentId, {
        localDate: blackoutDate,
        closed: blackoutClosed,
        open: blackoutClosed ? null : exceptionOpen,
        close: blackoutClosed ? null : exceptionClose,
        reason: blackoutReason.trim() ? blackoutReason.trim() : null,
      }),
    onSuccess: async () => {
      setBlackoutDate('');
      setBlackoutReason('');
      setBlackoutClosed(true);
      await queryClient.invalidateQueries({ queryKey: ['availability-exceptions', agentId] });
    },
  });

  const removeBlackout = useMutation({
    mutationFn: async (exceptionId: string) =>
      deleteAvailabilityException(await getToken(), agentId, exceptionId),
    onSuccess: async () => {
      setPendingExceptionId(null);
      await queryClient.invalidateQueries({ queryKey: ['availability-exceptions', agentId] });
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

      <section className="space-y-3 rounded-lg border border-neutral-200 bg-white p-5">
        <div>
          <h2 className="text-sm font-medium text-neutral-800">Blackout dates</h2>
          <p className="mt-1 text-xs text-neutral-500">
            Mark a future date closed. Bulk generation will skip it, while existing booked slots are
            preserved for review.
          </p>
        </div>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            blackout.mutate();
          }}
        >
          <label className="space-y-1 text-sm">
            <span className="block text-neutral-700">Date</span>
            <input
              type="date"
              value={blackoutDate}
              min={today}
              onChange={(event) => setBlackoutDate(event.target.value)}
              required
              className="rounded-md border border-neutral-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="block text-neutral-700">Reason (optional)</span>
            <input
              value={blackoutReason}
              maxLength={160}
              onChange={(event) => setBlackoutReason(event.target.value)}
              placeholder="Holiday"
              className="rounded-md border border-neutral-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm text-neutral-700">
            <input
              type="checkbox"
              checked={blackoutClosed}
              onChange={(event) => setBlackoutClosed(event.target.checked)}
            />
            Closed all day
          </label>
          {!blackoutClosed ? (
            <>
              <label className="space-y-1 text-sm">
                <span className="block text-neutral-700">Open</span>
                <input
                  type="time"
                  step={1800}
                  value={exceptionOpen}
                  onChange={(event) => setExceptionOpen(event.target.value)}
                  required
                  className="rounded-md border border-neutral-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="block text-neutral-700">Close</span>
                <input
                  type="time"
                  step={1800}
                  value={exceptionClose}
                  onChange={(event) => setExceptionClose(event.target.value)}
                  required
                  className="rounded-md border border-neutral-300 px-3 py-2 text-sm"
                />
              </label>
            </>
          ) : null}
          <button
            type="submit"
            disabled={blackout.isPending || !blackoutDate}
            className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:cursor-not-allowed disabled:bg-neutral-300"
          >
            {blackout.isPending ? 'Adding…' : 'Add blackout'}
          </button>
        </form>
        {blackout.isError ? (
          <p role="alert" className="text-sm text-red-700">
            {blackout.error instanceof Error ? blackout.error.message : 'Could not add blackout.'}
          </p>
        ) : null}
        {exceptions.isError ? (
          <p role="alert" className="text-sm text-red-700">
            {exceptions.error instanceof Error
              ? exceptions.error.message
              : 'Could not load blackout dates.'}
          </p>
        ) : null}
        {exceptions.data && exceptions.data.length > 0 ? (
          <ul className="divide-y divide-neutral-200 rounded-md border border-neutral-200">
            {exceptions.data.map((exception) => (
              <li
                key={exception.id}
                className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 text-sm"
              >
                <span>
                  {exception.localDate}
                  {!exception.closed && exception.open && exception.close
                    ? ` · ${exception.open}–${exception.close}`
                    : ''}
                  {exception.reason ? ` · ${exception.reason}` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => setPendingExceptionId(exception.id)}
                  className="text-red-700 hover:underline"
                >
                  Remove
                </button>
                {pendingExceptionId === exception.id ? (
                  <div
                    role="alertdialog"
                    aria-label="Confirm blackout removal"
                    className="basis-full rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900"
                  >
                    <p>Remove this blackout date?</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={removeBlackout.isPending}
                        onClick={() => removeBlackout.mutate(exception.id)}
                        className="rounded-md bg-red-700 px-3 py-2 font-medium text-white hover:bg-red-800 disabled:opacity-60"
                      >
                        {removeBlackout.isPending ? 'Removing…' : 'Yes, remove'}
                      </button>
                      <button
                        type="button"
                        disabled={removeBlackout.isPending}
                        onClick={() => setPendingExceptionId(null)}
                        className="rounded-md border border-red-300 px-3 py-2 font-medium text-red-800 hover:bg-red-100 disabled:opacity-60"
                      >
                        Keep date closed
                      </button>
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="space-y-3 rounded-lg border border-neutral-200 bg-white p-5">
        <div>
          <h2 className="text-sm font-medium text-neutral-800">Generate from business hours</h2>
          <p className="mt-1 text-xs text-neutral-500">
            Creates 30-minute future slots from the configured weekly hours, in the agent timezone.
            Existing slots are skipped safely.
          </p>
        </div>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            setBulkMessage(null);
            bulk.mutate();
          }}
        >
          <label className="space-y-1 text-sm">
            <span className="block text-neutral-700">From</span>
            <input
              type="date"
              value={bulkFrom}
              min={today}
              onChange={(event) => setBulkFrom(event.target.value)}
              required
              className="rounded-md border border-neutral-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="block text-neutral-700">To</span>
            <input
              type="date"
              value={bulkTo}
              min={bulkFrom || today}
              onChange={(event) => setBulkTo(event.target.value)}
              required
              className="rounded-md border border-neutral-300 px-3 py-2 text-sm"
            />
          </label>
          <button
            type="submit"
            disabled={bulk.isPending || !bulkFrom || !bulkTo}
            className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white hover:bg-violet-800 disabled:cursor-not-allowed disabled:bg-neutral-300"
          >
            {bulk.isPending ? 'Generating…' : 'Generate slots'}
          </button>
        </form>
        {bulkMessage ? <p className="text-sm text-emerald-700">{bulkMessage}</p> : null}
        {bulk.isError ? (
          <p role="alert" className="text-sm text-red-700">
            {bulk.error instanceof Error ? bulk.error.message : 'Could not generate slots.'}
          </p>
        ) : null}
        <div className="border-t border-neutral-200 pt-3">
          <p className="text-xs text-neutral-500">
            Remove all unbooked slots in a date range. Booked or referenced slots are always
            preserved.
          </p>
          <form
            className="mt-3 flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              setPendingBulkDelete(true);
            }}
          >
            <label className="space-y-1 text-sm">
              <span className="block text-neutral-700">Remove from</span>
              <input
                type="date"
                value={bulkDeleteFrom}
                min={today}
                onChange={(event) => setBulkDeleteFrom(event.target.value)}
                required
                className="rounded-md border border-neutral-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="space-y-1 text-sm">
              <span className="block text-neutral-700">Remove to</span>
              <input
                type="date"
                value={bulkDeleteTo}
                min={bulkDeleteFrom || today}
                onChange={(event) => setBulkDeleteTo(event.target.value)}
                required
                className="rounded-md border border-neutral-300 px-3 py-2 text-sm"
              />
            </label>
            <button
              type="submit"
              disabled={bulkDelete.isPending || !bulkDeleteFrom || !bulkDeleteTo}
              className="rounded-md border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Remove available slots
            </button>
          </form>
          {pendingBulkDelete ? (
            <div
              role="alertdialog"
              aria-label="Confirm bulk slot removal"
              className="mt-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900"
            >
              <p>
                Remove every unbooked slot from {bulkDeleteFrom} through {bulkDeleteTo}? This cannot
                be undone.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={bulkDelete.isPending}
                  onClick={() => bulkDelete.mutate()}
                  className="rounded-md bg-red-700 px-3 py-2 font-medium text-white hover:bg-red-800 disabled:opacity-60"
                >
                  {bulkDelete.isPending ? 'Removing…' : 'Yes, remove available slots'}
                </button>
                <button
                  type="button"
                  disabled={bulkDelete.isPending}
                  onClick={() => setPendingBulkDelete(false)}
                  className="rounded-md border border-red-300 px-3 py-2 font-medium text-red-800 hover:bg-red-100 disabled:opacity-60"
                >
                  Keep slots
                </button>
              </div>
            </div>
          ) : null}
          {bulkDelete.isError ? (
            <p role="alert" className="mt-2 text-sm text-red-700">
              {bulkDelete.error instanceof Error
                ? bulkDelete.error.message
                : 'Could not remove slots.'}
            </p>
          ) : null}
        </div>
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
                  onClick={() => setPendingRemoveId(slot.id)}
                  className="text-sm text-red-700 hover:underline disabled:text-neutral-400"
                >
                  Remove
                </button>
                {pendingRemoveId === slot.id ? (
                  <div
                    role="alertdialog"
                    aria-label="Confirm slot removal"
                    className="basis-full rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900"
                  >
                    <p>Remove this available slot?</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={remove.isPending}
                        onClick={() => remove.mutate(slot.id)}
                        className="rounded-md bg-red-700 px-3 py-2 font-medium text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:bg-red-300"
                      >
                        {remove.isPending ? 'Removing…' : 'Yes, remove'}
                      </button>
                      <button
                        type="button"
                        disabled={remove.isPending}
                        onClick={() => setPendingRemoveId(null)}
                        className="rounded-md border border-red-300 px-3 py-2 font-medium text-red-800 hover:bg-red-100 disabled:cursor-not-allowed"
                      >
                        Keep slot
                      </button>
                    </div>
                  </div>
                ) : null}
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
