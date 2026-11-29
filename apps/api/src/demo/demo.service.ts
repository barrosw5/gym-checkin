import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OccupancyService } from '../gym/occupancy.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { DEMO_HISTORY_DAYS, syncDemoData } from './demo-sync.js';

const DAY_MS = 24 * 60 * 60_000;

/**
 * Demo mode (DEMO_MODE=true, off by default): fictional members come and go
 * during the day, so whoever tries the public demo sees a gym in use and
 * statistics that always reach today.
 */
@Injectable()
export class DemoService {
  private readonly logger = new Logger(DemoService.name);
  private lastSuccess?: Date;

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private occupancy: OccupancyService,
  ) {}

  /**
   * Does nothing unless DEMO_MODE=true. The first successful run fills the
   * whole history; later ones cover the days since the previous one (at least
   * yesterday and today), as there may be long periods without visits.
   * Never throws: a failed run is logged and retried on the next one.
   */
  async run(now = new Date()): Promise<void> {
    if (this.config.get<string>('DEMO_MODE') !== 'true') return;
    try {
      const full = !this.lastSuccess;
      const result = await syncDemoData(this.prisma, {
        now,
        days: this.daysToSync(now),
        prune: full,
      });
      this.lastSuccess = now;
      if (result.created + result.closed + result.pruned > 0) {
        this.occupancy.notifyChanged();
      }
    } catch (err) {
      this.logger.error('Demo sync failed', err);
    }
  }

  private daysToSync(now: Date): number {
    if (!this.lastSuccess) return DEMO_HISTORY_DAYS;
    const idleDays = Math.ceil((now.getTime() - this.lastSuccess.getTime()) / DAY_MS);
    return Math.min(DEMO_HISTORY_DAYS, Math.max(2, idleDays + 1));
  }
}
