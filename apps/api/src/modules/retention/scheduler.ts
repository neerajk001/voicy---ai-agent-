import type { Logger } from 'pino';

import type { RetentionService, RetentionSummary } from './retention-service.js';

export interface RetentionSchedulerOptions {
  service: RetentionService;
  intervalMs: number;
  logger: Logger;
  onRun?: (summary: RetentionSummary) => void;
}

export class RetentionScheduler {
  private readonly options: RetentionSchedulerOptions;
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(options: RetentionSchedulerOptions) {
    this.options = options;
  }

  start(): void {
    if (this.timer) {
      return;
    }
    this.timer = setInterval(() => {
      void this.runOnce();
    }, this.options.intervalMs);
    this.timer.unref?.();
    this.options.logger.info(
      { intervalMs: this.options.intervalMs },
      'retention scheduler started',
    );
  }

  async runOnce(): Promise<RetentionSummary | null> {
    if (this.running) {
      this.options.logger.warn('retention run skipped; previous run still active');
      return null;
    }
    this.running = true;
    try {
      const summary = await this.options.service.run({ dryRun: false });
      this.options.logger.info(summary, 'retention run completed');
      this.options.onRun?.(summary);
      return summary;
    } catch (error) {
      this.options.logger.error(
        { errorType: error instanceof Error ? error.name : 'unknown' },
        'retention run failed',
      );
      return null;
    } finally {
      this.running = false;
    }
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
