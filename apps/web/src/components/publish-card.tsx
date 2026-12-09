'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getPublishReadiness, type PublishResult } from '@voice/contracts';
import { useState } from 'react';

import { useRequireSignIn } from '@/hooks/use-require-sign-in';
import { getAgent, publishAgent, unpublishAgent } from '@/lib/owner-api';

export function PublishCard({ agentId }: { agentId: string }) {
  const getToken = useRequireSignIn();
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastPublished, setLastPublished] = useState<PublishResult | null>(null);
  const [unpublishPrompt, setUnpublishPrompt] = useState(false);

  const agent = useQuery({
    queryKey: ['agent', agentId],
    queryFn: async () => getAgent(await getToken(), agentId),
  });

  const publish = useMutation({
    mutationFn: async () => publishAgent(await getToken(), agentId),
    onSuccess: async (result) => {
      setLastPublished(result);
      setCopied(false);
      await queryClient.invalidateQueries({ queryKey: ['agent', agentId] });
    },
    onError: (mutationError) => {
      setError(mutationError instanceof Error ? mutationError.message : 'Could not publish.');
    },
  });

  const unpublish = useMutation({
    mutationFn: async () => unpublishAgent(await getToken(), agentId),
    onSuccess: async () => {
      setLastPublished(null);
      await queryClient.invalidateQueries({ queryKey: ['agent', agentId] });
    },
    onError: (mutationError) => {
      setError(mutationError instanceof Error ? mutationError.message : 'Could not unpublish.');
    },
  });

  if (!agent.data) {
    return null;
  }

  const slug = lastPublished?.slug ?? agent.data.publicSlug;
  const readiness = getPublishReadiness(agent.data.draftConfig);
  const draftChanged =
    agent.data.published &&
    agent.data.publishedAt !== null &&
    new Date(agent.data.updatedAt).getTime() > new Date(agent.data.publishedAt).getTime();
  const url =
    slug && typeof window !== 'undefined' ? `${window.location.origin}/talk/${slug}` : null;

  return (
    <section className="space-y-3 rounded-lg border border-neutral-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-medium text-neutral-800">Publishing</h2>
          <p className="text-xs text-neutral-500">
            {agent.data.published
              ? draftChanged
                ? `Live revision ${agent.data.publishedRevision} · draft changes waiting`
                : `Published · revision ${agent.data.publishedRevision}`
              : 'Draft only — no public link'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={publish.isPending || unpublish.isPending || !readiness.ready}
            onClick={() => {
              setError(null);
              publish.mutate();
            }}
            className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-neutral-700 disabled:cursor-not-allowed disabled:bg-neutral-300"
          >
            {agent.data.published ? 'Republish (rotate link)' : 'Publish'}
          </button>
          {agent.data.published ? (
            <button
              type="button"
              disabled={publish.isPending || unpublish.isPending}
              onClick={() => setUnpublishPrompt(true)}
              className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed"
            >
              Unpublish
            </button>
          ) : null}
        </div>
      </div>

      {agent.data.published && unpublishPrompt ? (
        <div
          role="alertdialog"
          aria-label="Confirm agent unpublish"
          className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900"
        >
          <p>Unpublish this agent and revoke active public sessions?</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={publish.isPending || unpublish.isPending}
              onClick={() => {
                setError(null);
                unpublish.mutate(undefined, { onSettled: () => setUnpublishPrompt(false) });
              }}
              className="rounded-md bg-red-700 px-3 py-2 font-medium text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:bg-red-300"
            >
              {unpublish.isPending ? 'Unpublishing…' : 'Yes, unpublish'}
            </button>
            <button
              type="button"
              disabled={unpublish.isPending}
              onClick={() => setUnpublishPrompt(false)}
              className="rounded-md border border-red-300 px-3 py-2 font-medium text-red-800 hover:bg-red-100 disabled:cursor-not-allowed"
            >
              Keep published
            </button>
          </div>
        </div>
      ) : null}

      {url ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <code className="rounded bg-neutral-100 px-2 py-1 text-xs break-all">{url}</code>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(url).then(() => setCopied(true));
            }}
            className="rounded-md border border-neutral-300 px-2 py-1 text-xs text-neutral-700 hover:bg-neutral-50"
          >
            {copied ? 'Copied' : 'Copy link'}
          </button>
        </div>
      ) : null}

      <div className="space-y-2 rounded-md border border-neutral-200 bg-neutral-50 p-3">
        <p className="text-xs font-medium text-neutral-700">Publish readiness</p>
        <ul className="grid gap-1 text-xs text-neutral-600 sm:grid-cols-2">
          {readiness.checks.map((check) => (
            <li key={check.id} className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={check.complete ? 'text-emerald-700' : 'text-amber-700'}
              >
                {check.complete ? '✓' : '○'}
              </span>
              <span>{check.label}</span>
              {!check.complete && !check.blocking ? <span>(recommended)</span> : null}
            </li>
          ))}
        </ul>
        {!readiness.ready ? (
          <p className="text-xs text-amber-800">Complete the required items before publishing.</p>
        ) : null}
      </div>

      <p className="text-xs text-neutral-500">
        Published snapshots are immutable. Republishing rotates the link; unpublishing revokes
        active public sessions. Public access is disabled by default until the launch gate is
        enabled.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
    </section>
  );
}
