import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AutoCloseService } from '../checkin/auto-close.service.js';
import type { DemoService } from '../demo/demo.service.js';
import { MAINTENANCE_INTERVAL_MS, MaintenanceService } from './maintenance.service.js';

describe('MaintenanceService', () => {
  const run = vi.fn();
  const closeStaleSessions = vi.fn();
  let service: MaintenanceService;

  beforeEach(() => {
    vi.resetAllMocks();
    service = new MaintenanceService(
      { run } as unknown as DemoService,
      { closeStaleSessions } as unknown as AutoCloseService,
    );
  });

  it('runs at most once per interval', async () => {
    await service.runIfDue(0);
    await service.runIfDue(MAINTENANCE_INTERVAL_MS - 1);
    expect(closeStaleSessions).toHaveBeenCalledTimes(1);

    await service.runIfDue(MAINTENANCE_INTERVAL_MS);
    expect(run).toHaveBeenCalledTimes(2);
    expect(closeStaleSessions).toHaveBeenCalledTimes(2);
  });

  it('makes concurrent requests wait for the run in progress', async () => {
    let finish!: () => void;
    run.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));

    const first = service.runIfDue(0);
    const second = service.runIfDue(1);
    expect(second).toBe(first);

    finish();
    await second;
    expect(run).toHaveBeenCalledOnce();
    expect(closeStaleSessions).toHaveBeenCalledOnce();
  });
});
