import { Injectable } from '@nestjs/common';
import { AutoCloseService } from '../checkin/auto-close.service.js';
import { DemoService } from '../demo/demo.service.js';

/** Minimum time between two runs, however many requests arrive. */
export const MAINTENANCE_INTERVAL_MS = 5 * 60_000;

/**
 * The background jobs, run only while someone is using the app: with no
 * visits there are no queries, so the Neon compute can scale to zero.
 */
@Injectable()
export class MaintenanceService {
  private lastRunAt = -Infinity;
  private running?: Promise<void>;

  constructor(
    private demo: DemoService,
    private autoClose: AutoCloseService,
  ) {}

  /**
   * Runs the jobs if they are due. Requests arriving during a run wait for
   * that same run, so none of them is answered with outdated data.
   */
  runIfDue(now = Date.now()): Promise<void> {
    if (this.running) return this.running;
    if (now - this.lastRunAt < MAINTENANCE_INTERVAL_MS) return Promise.resolve();
    this.lastRunAt = now;
    this.running = this.run().finally(() => (this.running = undefined));
    return this.running;
  }

  // Demo first: it closes its own visits with the planned exit time.
  // Neither job throws.
  private async run(): Promise<void> {
    await this.demo.run();
    await this.autoClose.closeStaleSessions();
  }
}
