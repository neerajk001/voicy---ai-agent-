import { randomUUID } from 'node:crypto';

import type { UsageRepository } from '../../adapters/repositories/usage.js';
import { HttpError } from '../../errors.js';
import type { SessionTurnInput } from './sessions-service.js';

export type SpendMode = 'private' | 'public';

export interface SpendAccountingOptions {
  usage: UsageRepository;
  aiMode: 'mock' | 'live';
  maxModelInputTokens: number;
  maxModelOutputTokens: number;
  maxAudioSeconds: number;
  llmInputUsdMicrosPerMillion: number;
  llmOutputUsdMicrosPerMillion: number;
  sttUsdMicrosPerMinute: number;
  dailyBudgetUsdMicros: number;
  monthlyBudgetUsdMicros: number;
  privateOwnerDailyBudgetUsdMicros: number;
  privateOwnerMonthlyBudgetUsdMicros: number;
  publicOwnerDailyBudgetUsdMicros: number;
  publicOwnerMonthlyBudgetUsdMicros: number;
  reservationStaleMs?: number;
}

export interface SpendReservation {
  id: string;
  reservedMicros: number;
}

export class SpendAccounting {
  constructor(private readonly options: SpendAccountingOptions) {}

  get enabled(): boolean {
    return this.options.aiMode === 'live';
  }

  reservationMicros(): number {
    const inputMicros = ceilCost(
      this.options.maxModelInputTokens,
      this.options.llmInputUsdMicrosPerMillion,
      1_000_000,
    );
    const outputMicros = ceilCost(
      this.options.maxModelOutputTokens,
      this.options.llmOutputUsdMicrosPerMillion,
      1_000_000,
    );
    const sttMicros = ceilCost(
      this.options.maxAudioSeconds,
      this.options.sttUsdMicrosPerMinute,
      60,
    );
    return 4 * (inputMicros + outputMicros) + sttMicros;
  }

  assertConfigured(mode: SpendMode): void {
    if (!this.enabled) {
      return;
    }
    const ownerDailyBudget = this.ownerDailyBudget(mode);
    const ownerMonthlyBudget = this.ownerMonthlyBudget(mode);
    if (
      this.options.dailyBudgetUsdMicros <= 0 ||
      this.options.monthlyBudgetUsdMicros <= 0 ||
      ownerDailyBudget <= 0 ||
      ownerMonthlyBudget <= 0 ||
      this.reservationMicros() <= 0
    ) {
      throw new HttpError(
        429,
        'QUOTA_EXCEEDED',
        'Live inference budgets or pricing are not configured',
      );
    }
  }

  async reserve(ownerId: string, mode: SpendMode, now: Date): Promise<SpendReservation | null> {
    if (!this.enabled) {
      return null;
    }
    this.assertConfigured(mode);
    await this.options.usage.recoverStaleSpendReservations({
      olderThan: new Date(now.getTime() - (this.options.reservationStaleMs ?? 300_000)),
      now,
    });
    const id = randomUUID();
    const reservedMicros = this.reservationMicros();
    const daily = utcStartOfDay(now);
    const monthly = utcStartOfMonth(now);
    const ownerPrefix = mode === 'public' ? 'spend-owner' : 'spend-private-owner';
    const ownerDailyBudget = this.ownerDailyBudget(mode);
    const ownerMonthlyBudget = this.ownerMonthlyBudget(mode);
    const allowed = await this.options.usage.reserveSpendReservation({
      id,
      reservedMicros,
      now,
      scopes: [
        {
          scopeKey: 'spend-daily',
          windowKind: 'day',
          windowStart: daily,
          limit: this.options.dailyBudgetUsdMicros,
        },
        {
          scopeKey: 'spend-monthly',
          windowKind: 'month',
          windowStart: monthly,
          limit: this.options.monthlyBudgetUsdMicros,
        },
        {
          scopeKey: `${ownerPrefix}-daily:${ownerId}`,
          windowKind: 'day',
          windowStart: daily,
          limit: ownerDailyBudget,
        },
        {
          scopeKey: `${ownerPrefix}-monthly:${ownerId}`,
          windowKind: 'month',
          windowStart: monthly,
          limit: ownerMonthlyBudget,
        },
      ],
    });
    if (!allowed) {
      throw new HttpError(429, 'QUOTA_EXCEEDED', 'Daily or monthly live spend budget exhausted');
    }
    return { id, reservedMicros };
  }

  actualCostMicros(
    input: SessionTurnInput,
    usage: { inputTokens: number; outputTokens: number } | undefined,
    reservation: SpendReservation,
  ): number {
    if (!usage) {
      return reservation.reservedMicros;
    }
    const llmMicros =
      ceilCost(usage.inputTokens, this.options.llmInputUsdMicrosPerMillion, 1_000_000) +
      ceilCost(usage.outputTokens, this.options.llmOutputUsdMicrosPerMillion, 1_000_000);
    // Audio duration is not yet carried with the validated turn, so charge the full
    // configured audio ceiling until the audio-validation slice adds it.
    const sttMicros =
      input.kind === 'audio'
        ? ceilCost(this.options.maxAudioSeconds, this.options.sttUsdMicrosPerMinute, 60)
        : 0;
    return Math.max(0, llmMicros + sttMicros);
  }

  async release(reservation: SpendReservation, now: Date): Promise<void> {
    await this.options.usage.releaseSpendReservation({ id: reservation.id, now });
  }

  async settle(reservation: SpendReservation, actualMicros: number, now: Date): Promise<void> {
    await this.options.usage.settleSpendReservation({
      id: reservation.id,
      actualMicros,
      now,
    });
  }

  private ownerDailyBudget(mode: SpendMode): number {
    return mode === 'public'
      ? this.options.publicOwnerDailyBudgetUsdMicros
      : this.options.privateOwnerDailyBudgetUsdMicros;
  }

  private ownerMonthlyBudget(mode: SpendMode): number {
    return mode === 'public'
      ? this.options.publicOwnerMonthlyBudgetUsdMicros
      : this.options.privateOwnerMonthlyBudgetUsdMicros;
  }
}

function ceilCost(units: number, priceMicros: number, divisor: number): number {
  const numerator = BigInt(units) * BigInt(priceMicros);
  return Number((numerator + BigInt(divisor) - 1n) / BigInt(divisor));
}

function utcStartOfDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function utcStartOfMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}
