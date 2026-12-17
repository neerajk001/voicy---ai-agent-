'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { UsageSpendSummary } from '@voice/contracts';

import { useRequireSignIn } from '@/hooks/use-require-sign-in';
import {
  deleteOwnerData,
  exportOwnerData,
  exportOwnerDataCsv,
  getUsageSummary,
} from '@/lib/owner-api';

export function SettingsClient() {
  const getToken = useRequireSignIn();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleted, setDeleted] = useState(false);
  const [deletePrompt, setDeletePrompt] = useState(false);
  const usage = useQuery({
    queryKey: ['owner-usage'],
    queryFn: async () => getUsageSummary(await getToken()),
  });

  async function handleExport() {
    setBusy(true);
    setError(null);
    try {
      const data = await exportOwnerData(await getToken());
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `voicy-data-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not export your data.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    setBusy(true);
    setError(null);
    try {
      await deleteOwnerData(await getToken());
      setDeleted(true);
      setDeletePrompt(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete your data.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCsvExport() {
    setBusy(true);
    setError(null);
    try {
      const blob = await exportOwnerDataCsv(await getToken());
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `voicy-data-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not export CSV data.');
    } finally {
      setBusy(false);
    }
  }

  if (deleted) {
    return (
      <main className="workspace-page">
        <section className="workspace-section">
          <h1 className="workspace-section-title">Application data deleted</h1>
          <p className="mt-2 text-sm text-neutral-600">
            Your Voicy agents, sessions, transcripts, slots, and bookings were removed. Your sign-in
            identity is managed separately by Clerk.
          </p>
          <Link href="/" className="workspace-link mt-4 inline-block">
            Return home
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="workspace-page">
      <header className="workspace-hero compact">
        <div>
          <p className="workspace-eyebrow">Voicy workspace</p>
          <h1>Settings and privacy</h1>
          <p className="text-sm text-neutral-600">
            Export or permanently delete the application data associated with your account.
          </p>
        </div>
      </header>

      <section className="workspace-section space-y-4" aria-labelledby="data-heading">
        <h2 id="data-heading" className="workspace-section-title">
          Your application data
        </h2>
        <p className="text-sm text-neutral-600">
          Exports include agent configuration, sessions, transcripts, bookings, slots, and safe tool
          audit details. Public session token hashes are never included.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExport()}
            className="workspace-primary"
          >
            {busy ? 'Working…' : 'Download my data'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleCsvExport()}
            className="rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Download CSV
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setDeletePrompt(true)}
            className="rounded-md border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Delete application data
          </button>
        </div>
        {deletePrompt ? (
          <div
            role="alertdialog"
            aria-label="Confirm application data deletion"
            className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900"
          >
            <p>Delete all application data? This cannot be undone.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDelete()}
                className="rounded-md bg-red-700 px-3 py-2 font-medium text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:bg-red-300"
              >
                {busy ? 'Deleting…' : 'Yes, delete data'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setDeletePrompt(false)}
                className="rounded-md border border-red-300 px-3 py-2 font-medium text-red-800 hover:bg-red-100 disabled:cursor-not-allowed disabled:text-red-300"
              >
                Keep my data
              </button>
            </div>
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        ) : null}
        <p className="text-xs text-neutral-500">
          Deletion removes application data immediately. External sign-in identity deletion is
          handled separately by the identity provider.
        </p>
      </section>

      <section className="workspace-section space-y-4" aria-labelledby="usage-heading">
        <div>
          <h2 id="usage-heading" className="workspace-section-title">
            Usage and spend
          </h2>
          <p className="text-sm text-neutral-600">
            Turn and token totals cover the selected period. Budget cards show the current UTC day
            and month.
          </p>
        </div>
        {usage.isPending ? <p className="text-sm text-neutral-500">Loading usage…</p> : null}
        {usage.isError ? (
          <p role="alert" className="text-sm text-red-700">
            {usage.error instanceof Error ? usage.error.message : 'Could not load usage.'}
          </p>
        ) : null}
        {usage.data ? (
          <>
            <div className="workspace-metrics">
              <Metric label="Turns" value={String(usage.data.totalTurns)} />
              <Metric label="Successful" value={String(usage.data.successfulTurns)} />
              <Metric label="Failed" value={String(usage.data.failedTurns)} />
              <Metric label="Input tokens" value={usage.data.inputTokens.toLocaleString()} />
              <Metric label="Output tokens" value={usage.data.outputTokens.toLocaleString()} />
              <Metric
                label="Estimated spend"
                value={formatMicros(usage.data.estimatedCostMicros)}
              />
              <Metric label="Public actual" value={formatMicros(usage.data.publicActualMicros)} />
              <Metric
                label="Public reserved"
                value={formatMicros(usage.data.publicReservedMicros)}
              />
              <Metric label="Private actual" value={formatMicros(usage.data.privateActualMicros)} />
              <Metric
                label="Private reserved"
                value={formatMicros(usage.data.privateReservedMicros)}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <QuotaCard label="Private turns today" quota={usage.data.privateDailyTurns} />
              <QuotaCard label="Public turns today" quota={usage.data.publicDailyTurns} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <SpendCard label="Public spend today" spend={usage.data.publicDailySpend} />
              <SpendCard label="Public spend this month" spend={usage.data.publicMonthlySpend} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <SpendCard label="Private spend today" spend={usage.data.privateDailySpend} />
              <SpendCard label="Private spend this month" spend={usage.data.privateMonthlySpend} />
            </div>
          </>
        ) : null}
      </section>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="workspace-metric">
      <p>{label}</p>
      <strong>{value}</strong>
    </div>
  );
}

function QuotaCard({
  label,
  quota,
}: {
  label: string;
  quota: { used: number; limit: number; remaining: number };
}) {
  const exhausted = quota.remaining === 0;
  const warning = quota.remaining > 0 && quota.remaining / Math.max(1, quota.limit) <= 0.2;
  return (
    <div
      className={`rounded-lg border px-4 py-3 ${
        exhausted
          ? 'border-red-200 bg-red-50'
          : warning
            ? 'border-amber-200 bg-amber-50'
            : 'border-neutral-200 bg-white'
      }`}
    >
      <p className="text-xs text-neutral-600">{label}</p>
      <p className="mt-1 text-lg font-semibold">{quota.remaining.toLocaleString()} remaining</p>
      <p className="text-xs text-neutral-600">
        {quota.used.toLocaleString()} of {quota.limit.toLocaleString()} used
        {exhausted ? ' · limit reached' : warning ? ' · running low' : ''}
      </p>
    </div>
  );
}

function SpendCard({ label, spend }: { label: string; spend: UsageSpendSummary }) {
  const configured = spend.limitMicros !== '0';
  const limit = BigInt(spend.limitMicros);
  const remaining = BigInt(spend.remainingMicros);
  const exhausted = configured && remaining === 0n;
  const warning = configured && !exhausted && remaining * 5n <= limit;
  return (
    <div
      className={`rounded-lg border px-4 py-3 ${
        exhausted
          ? 'border-red-200 bg-red-50'
          : warning
            ? 'border-amber-200 bg-amber-50'
            : 'border-neutral-200 bg-white'
      }`}
    >
      <p className="text-xs text-neutral-600">{label}</p>
      {configured ? (
        <>
          <p className="mt-1 text-lg font-semibold">
            {formatMicros(spend.remainingMicros)} remaining
            {exhausted ? ' · limit reached' : warning ? ' · running low' : ''}
          </p>
          <p className="text-xs text-neutral-600">
            {formatMicros(spend.actualMicros)} actual · {formatMicros(spend.reservedMicros)}{' '}
            reserved
            {' · '}
            {formatMicros(spend.limitMicros)} limit
          </p>
        </>
      ) : (
        <p className="mt-1 text-sm text-neutral-600">
          Not configured; live public inference is disabled.
        </p>
      )}
    </div>
  );
}

function formatMicros(value: string): string {
  const micros = Number(value);
  return Number.isFinite(micros) ? `$${(micros / 1_000_000).toFixed(2)}` : '—';
}
