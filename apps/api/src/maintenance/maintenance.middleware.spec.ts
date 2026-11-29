import type { Request, Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MaintenanceMiddleware } from './maintenance.middleware.js';
import { MAINTENANCE_INTERVAL_MS, type MaintenanceService } from './maintenance.service.js';

describe('MaintenanceMiddleware', () => {
  const runIfDue = vi.fn();
  const next = vi.fn();
  let close: () => void;
  const res = { on: (_: string, fn: () => void) => (close = fn) } as unknown as Response;
  const middleware = new MaintenanceMiddleware({ runIfDue } as unknown as MaintenanceService);
  const request = (originalUrl: string) => middleware.use({ originalUrl } as Request, res, next);

  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.useRealTimers());

  it.each(['/api/health', '/api/health?x=1', '/api/docs', '/api/docs/x.js', '/', '/stats'])(
    'ignores %s',
    async (url) => {
      await request(url);

      expect(runIfDue).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledOnce();
    },
  );

  it('runs before the request goes on', async () => {
    await request('/api/gym/occupancy');

    expect(runIfDue).toHaveBeenCalledOnce();
    expect(runIfDue.mock.invocationCallOrder[0]).toBeLessThan(next.mock.invocationCallOrder[0]);
  });

  it('keeps running while a live stream is open, and stops when it closes', async () => {
    vi.useFakeTimers();

    await request('/api/gym/stream');
    await vi.advanceTimersByTimeAsync(MAINTENANCE_INTERVAL_MS);
    expect(runIfDue).toHaveBeenCalledTimes(2);

    close();
    await vi.advanceTimersByTimeAsync(MAINTENANCE_INTERVAL_MS * 3);
    expect(runIfDue).toHaveBeenCalledTimes(2);
  });
});
