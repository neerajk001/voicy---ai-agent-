import type { VoiceStatus } from '@/lib/voice-state';

const LABELS: Record<VoiceStatus, string> = {
  IDLE: 'Idle',
  REQUESTING_MIC: 'Requesting microphone',
  RECORDING: 'Recording',
  PROCESSING: 'Thinking',
  SPEAKING: 'Speaking',
  ERROR: 'Error',
};

export function VoiceStatusIndicator({
  status,
  error,
}: {
  status: VoiceStatus;
  error: string | null;
}) {
  return (
    <div aria-live="polite" className="space-y-2">
      <span
        data-status={status}
        className="inline-flex items-center rounded-full border border-neutral-300 bg-white px-3 py-1 text-xs font-medium text-neutral-700"
      >
        {LABELS[status]}
      </span>
      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
