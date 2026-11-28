import type { ChatTurn } from './types.js';

const MAX_HISTORY_TEXT_LENGTH = 1000;

export function buildHistory(
  history: readonly ChatTurn[] | undefined,
  maxTurns: number,
): ChatTurn[] {
  if (!history || history.length === 0) {
    return [];
  }
  return history
    .filter(
      (turn) =>
        (turn.role === 'user' || turn.role === 'assistant') &&
        turn.text.trim().length > 0 &&
        turn.text.length <= MAX_HISTORY_TEXT_LENGTH,
    )
    .slice(-Math.max(0, maxTurns));
}
