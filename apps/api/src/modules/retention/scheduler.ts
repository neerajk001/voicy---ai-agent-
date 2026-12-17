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
  private activeRun: Promise<RetentionSummary | null> | null = null;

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
    void this.runOnce();
  }

  async runOnce(): Promise<RetentionSummary | null> {
    if (this.activeRun) {
      this.options.logger.warn('retention run skipped; previous run still active');
      return null;
    }
    const activeRun = this.runBatch();
    this.activeRun = activeRun;
    try {
      return await activeRun;
    } finally {
      if (this.activeRun === activeRun) this.activeRun = null;
    }
  }

  async stop(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    await this.activeRun;
  }

  private async runBatch(): Promise<RetentionSummary | null> {
    try {
      const summary = await this.options.service.run({ dryRun: false });
      this.options.logger.info(summary, 'retention run completed');
      this.options.onRun?.(summary);
      return summary;
    } catch (error) {
      this.options.logger.error(
        {
          event: 'retention_run_failed',
          errorType: error instanceof Error ? error.name : 'unknown',
        },
        'retention run failed',
      );
      return null;
    }
  }
}
