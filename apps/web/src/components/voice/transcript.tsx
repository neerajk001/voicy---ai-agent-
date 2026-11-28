export interface TranscriptMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

export function Transcript({ messages }: { messages: TranscriptMessage[] }) {
  if (messages.length === 0) {
    return (
      <p className="text-sm text-neutral-500">No turns yet. Record or type a message to begin.</p>
    );
  }

  return (
    <ol className="space-y-3">
      {messages.map((message) => (
        <li key={message.id} className="space-y-1">
          <p className="text-xs font-medium tracking-wide text-neutral-500 uppercase">
            {message.role === 'user' ? 'Visitor' : 'Assistant'}
          </p>
          <p className="text-sm whitespace-pre-wrap text-neutral-800">{message.text}</p>
        </li>
      ))}
    </ol>
  );
}
