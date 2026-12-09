'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import type { AnalyticsMetrics } from '@voice/contracts';

import { useRequireSignIn } from '@/hooks/use-require-sign-in';
import { exportAnalyticsCsv, getAnalytics } from '@/lib/owner-api';

function isoDay(offsetDays = 0): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

export function AnalyticsClient({ agentId }: { agentId: string }) {
  const getToken = useRequireSignIn();
  const [from, setFrom] = useState(isoDay(-6));
  const [to, setTo] = useState(isoDay(0));
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const analytics = useQuery({
    queryKey: ['analytics', agentId, from, to],
    queryFn: async () => getAnalytics(await getToken(), agentId, from, to),
  });

  const metrics = analytics.data;

  async function handleExport() {
    setExporting(true);
    setExportError(null);
    try {
      const blob = await exportAnalyticsCsv(await getToken(), agentId, from, to);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `voicy-analytics-${from}-${to}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setExportError(cause instanceof Error ? cause.message : 'Could not export analytics.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-4xl space-y-6 px-6 py-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
          <p className="text-sm text-neutral-600">
            Aggregates over sessions, turns and real bookings. Empty ranges show —.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={exporting || analytics.isPending}
            onClick={() => void handleExport()}
            className="rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {exporting ? 'Exporting…' : 'Download CSV'}
          </button>
          <nav className="flex flex-wrap gap-3 text-sm">
            <Link href={`/agents/${agentId}`} className="text-neutral-600 hover:underline">
              Configure
            </Link>
            <Link href={`/agents/${agentId}/sessions`} className="text-neutral-600 hover:underline">
              Sessions
            </Link>
            <Link
              href={`/agents/${agentId}/appointments`}
              className="text-neutral-600 hover:underline"
            >
              Appointments
            </Link>
          </nav>
        </div>
      </header>

      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-neutral-200 bg-white p-4">
        <label className="space-y-1 text-sm">
          <span className="block text-neutral-700">From (UTC)</span>
          <input
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            className="rounded-md border border-neutral-300 px-3 py-2 text-sm"
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="block text-neutral-700">To (UTC)</span>
          <input
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            className="rounded-md border border-neutral-300 px-3 py-2 text-sm"
          />
        </label>
        <p className="text-xs text-neutral-500">Range is inclusive; maximum 90 days.</p>
      </div>

      {analytics.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {analytics.error instanceof Error ? analytics.error.message : 'Could not load analytics.'}
        </p>
      ) : null}
      {exportError ? (
        <p role="alert" className="text-sm text-red-700">
          {exportError}
        </p>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric label="Sessions" value={metrics ? String(metrics.sessionCount) : null} />
        <Metric label="Total turns" value={metrics ? String(metrics.turnCount) : null} />
        <Metric label="Successful turns" value={metrics ? String(metrics.successfulTurns) : null} />
        <Metric label="Failed turns" value={metrics ? String(metrics.failedTurns) : null} />
        <Metric
          label="Confirmed bookings"
          value={metrics ? String(metrics.confirmedBookings) : null}
        />
        <Metric
          label="Error rate"
          value={metrics?.errorRate == null ? null : `${(metrics.errorRate * 100).toFixed(1)}%`}
        />
        <Metric
          label="Answer success"
          value={
            metrics?.turnSuccessRate == null
              ? null
              : `${(metrics.turnSuccessRate * 100).toFixed(1)}%`
          }
        />
        <Metric
          label="Booking conversion"
          value={
            metrics?.bookingConversionRate == null
              ? null
              : `${(metrics.bookingConversionRate * 100).toFixed(1)}%`
          }
        />
        <Metric
          label="Backend p50"
          value={
            metrics?.backendLatencyP50Ms == null
              ? null
              : `${Math.round(metrics.backendLatencyP50Ms)} ms`
          }
        />
        <Metric
          label="Backend p95"
          value={
            metrics?.backendLatencyP95Ms == null
              ? null
              : `${Math.round(metrics.backendLatencyP95Ms)} ms`
          }
        />
        <Metric
          label="Input tokens"
          value={metrics ? metrics.inputTokens.toLocaleString() : null}
        />
        <Metric
          label="Output tokens"
          value={metrics ? metrics.outputTokens.toLocaleString() : null}
        />
        <Metric
          label="Estimated spend"
          value={metrics ? formatMicros(metrics.estimatedCostMicros) : null}
        />
      </section>
      <section className="rounded-lg border border-neutral-200 bg-white p-4">
        <h2 className="text-sm font-medium text-neutral-800">What these numbers mean</h2>
        <p className="mt-1 text-xs leading-5 text-neutral-600">
          Answer success is successful turns divided by all completed turns. Booking conversion is
          confirmed bookings divided by sessions in the selected range. Use the failed-turn list to
          find questions that need better services or FAQs.
        </p>
      </section>
      {metrics ? <DailyBreakdown points={metrics.daily} /> : null}
      <p className="text-xs text-neutral-500">
        Metrics are computed from stored rows for the selected UTC range; sandbox receipts are not
        counted as bookings.
      </p>
    </main>
  );
}

function formatMicros(value: string): string {
  const micros = Number(value);
  return Number.isFinite(micros) ? `$${(micros / 1_000_000).toFixed(2)}` : '—';
}

function DailyBreakdown({ points }: { points: AnalyticsMetrics['daily'] }) {
  const peak = Math.max(1, ...points.map((point) => point.turnCount));
  return (
    <section className="rounded-lg border border-neutral-200 bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium text-neutral-800">Daily activity</h2>
        <p className="text-xs text-neutral-500">UTC · turns, sessions and confirmed bookings</p>
      </div>
      <div className="mt-4 space-y-3">
        {points.map((point) => (
          <div key={point.date} className="grid gap-2 sm:grid-cols-[6rem_1fr_auto] sm:items-center">
            <time dateTime={point.date} className="text-xs text-neutral-600">
              {point.date}
            </time>
            <div
              className="h-2 overflow-hidden rounded-full bg-neutral-100"
              aria-label={`${point.turnCount} turns on ${point.date}`}
            >
              <div
                className="h-full rounded-full bg-violet-500"
                style={{ width: `${(point.turnCount / peak) * 100}%` }}
              />
            </div>
            <p className="text-right text-xs text-neutral-600">
              {point.turnCount} turns · {point.sessionCount} sessions · {point.confirmedBookings}{' '}
              bookings
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3">
      <p className="text-xs text-neutral-500">{label}</p>
      <p className="text-xl font-semibold">{value ?? '—'}</p>
    </div>
  );
}
