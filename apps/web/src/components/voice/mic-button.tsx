export function MicButton({
  isRecording,
  disabled,
  onStart,
  onStop,
}: {
  isRecording: boolean;
  disabled: boolean;
  onStart: () => void;
  onStop: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={isRecording}
      onClick={isRecording ? onStop : onStart}
      disabled={disabled && !isRecording}
      className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-neutral-700 disabled:cursor-not-allowed disabled:bg-neutral-300"
    >
      {isRecording ? 'Stop and send' : 'Record a question'}
    </button>
  );
}
