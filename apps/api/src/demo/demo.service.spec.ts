import type { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OccupancyService } from '../gym/occupancy.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { syncDemoData } from './demo-sync.js';
import { DemoService } from './demo.service.js';

vi.mock('./demo-sync.js', () => ({ DEMO_HISTORY_DAYS: 90, syncDemoData: vi.fn() }));

const NOW = new Date('2026-11-26T19:15:00Z');
const NOTHING = { created: 0, closed: 0, pruned: 0 };

describe('DemoService', () => {
  const sync = vi.mocked(syncDemoData);
  const notifyChanged = vi.fn();
  const prisma = {} as PrismaService;
  let demoMode: string | undefined;
  let service: DemoService;

  beforeEach(() => {
    vi.clearAllMocks();
    demoMode = 'true';
    sync.mockResolvedValue(NOTHING);
    service = new DemoService(
      prisma,
      { get: () => demoMode } as unknown as ConfigService,
      { notifyChanged } as unknown as OccupancyService,
    );
    vi.spyOn(service['logger'], 'log').mockImplementation(() => undefined);
    vi.spyOn(service['logger'], 'error').mockImplementation(() => undefined);
  });

  it.each([undefined, 'false', '1'])('stays off when DEMO_MODE is %o', async (value) => {
    demoMode = value;

    await service.run(NOW);

    expect(sync).not.toHaveBeenCalled();
  });

  it.each([
    [5 * 60_000, 2],
    [25 * 3_600_000, 3],
    [10 * 86_400_000, 11],
    [200 * 86_400_000, 90],
  ])('after %i ms without visits, syncs %i days without pruning', async (idleMs, days) => {
    const later = new Date(NOW.getTime() + idleMs);

    await service.run(NOW);
    await service.run(later);

    expect(sync).toHaveBeenLastCalledWith(prisma, { now: later, days, prune: false });
  });

  it('loads the whole history once, then only the last two days', async () => {
    await service.run(NOW);
    await service.run(NOW);

    expect(sync).toHaveBeenNthCalledWith(1, prisma, { now: NOW, days: 90, prune: true });
    expect(sync).toHaveBeenNthCalledWith(2, prisma, { now: NOW, days: 2, prune: false });
  });

  it('never throws, and retries the whole history after a failed first run', async () => {
    sync.mockRejectedValueOnce(new Error('connection lost'));

    await expect(service.run(NOW)).resolves.toBeUndefined();
    await service.run(NOW);

    expect(sync).toHaveBeenLastCalledWith(prisma, { now: NOW, days: 90, prune: true });
  });

  it('tells the open screens only when something changed', async () => {
    await service.run(NOW);
    expect(notifyChanged).not.toHaveBeenCalled();

    sync.mockResolvedValue({ ...NOTHING, closed: 1 });
    await service.run(NOW);
    expect(notifyChanged).toHaveBeenCalledOnce();
  });
});
