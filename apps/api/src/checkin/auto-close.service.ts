import { Injectable, Logger } from '@nestjs/common';
import { ClosedBy } from '@prisma/client';
import { OccupancyService } from '../gym/occupancy.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';

const HOUR_MS = 60 * 60_000;

/**
 * Closes sessions open for longer than Settings.autoCloseHours (someone
 * forgot to check out) and marks them closedBy AUTO, so statistics can
 * tell them apart from real visits.
 *
 * Run on demand by MaintenanceService, not on a timer: a periodic query would
 * never let the Neon compute scale to zero. Safe to run on several instances
 * at once: each update only applies "if still open".
 */
@Injectable()
export class AutoCloseService {
  private readonly logger = new Logger(AutoCloseService.name);
  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
    private occupancy: OccupancyService,
  ) {}

  /**
   * Returns how many sessions were closed. Never throws: a failed run is
   * logged and simply retried on the next run.
   */
  async closeStaleSessions(now = new Date()): Promise<number> {
    try {
      const { autoCloseHours } = await this.settings.get();
      const maxDurationMs = autoCloseHours * HOUR_MS;

      const stale = await this.prisma.session.findMany({
        where: {
          exitAt: null,
          entryAt: { lte: new Date(now.getTime() - maxDurationMs) },
        },
        select: { id: true, entryAt: true },
      });
      if (stale.length === 0) return 0;

      const results = await this.prisma.$transaction(
        stale.map(({ id, entryAt }) =>
          this.prisma.session.updateMany({
            // "If still open": a checkout in the meantime wins
            where: { id, exitAt: null },
            // exitAt = entry + limit, not "now": a session found 4 min late
            // (no visits) or after a long outage would inflate durations
            data: {
              exitAt: new Date(entryAt.getTime() + maxDurationMs),
              closedBy: ClosedBy.AUTO,
            },
          }),
        ),
      );
      const closed = results.reduce((sum, r) => sum + r.count, 0);

      if (closed > 0) {
        this.logger.log(`Auto-closed ${closed} forgotten session(s)`);
        this.occupancy.notifyChanged();
      }
      return closed;
    } catch (err) {
      this.logger.error('Auto-close failed', err);
      return 0;
    }
  }
}
