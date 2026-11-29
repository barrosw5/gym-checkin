import { Injectable, type NestMiddleware } from '@nestjs/common';
import { API_PREFIX } from '@gym-checkin/shared';
import type { NextFunction, Request, Response } from 'express';
import { MAINTENANCE_INTERVAL_MS, MaintenanceService } from './maintenance.service.js';

/** Never touch the database: the keep-alive ping and the API docs. */
const IGNORED = [`/${API_PREFIX}/health`, `/${API_PREFIX}/docs`];

/**
 * Triggers the maintenance jobs on API requests, before guards and
 * controllers read any data.
 */
@Injectable()
export class MaintenanceMiddleware implements NestMiddleware {
  constructor(private maintenance: MaintenanceService) {}

  async use(req: Request, res: Response, next: NextFunction): Promise<void> {
    const path = req.originalUrl.split('?')[0];
    const ignored =
      !path.startsWith(`/${API_PREFIX}/`) ||
      IGNORED.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
    if (ignored) return next();

    // A live (SSE) screen makes a single long request: keep running while it is open
    if (path.endsWith('/stream')) {
      const timer = setInterval(
        () => void this.maintenance.runIfDue(),
        MAINTENANCE_INTERVAL_MS,
      );
      res.on('close', () => clearInterval(timer));
    }

    await this.maintenance.runIfDue();
    next();
  }
}
