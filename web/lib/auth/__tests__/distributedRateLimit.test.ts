import {
  checkRateLimitDistributed,
  clearAllRateLimits,
  resetDistributedRateLimitClientForTests,
} from '@/lib/auth/rateLimit';

describe('checkRateLimitDistributed', () => {
  beforeEach(() => {
    clearAllRateLimits();
    resetDistributedRateLimitClientForTests(undefined);
  });

  afterEach(() => {
    clearAllRateLimits();
    resetDistributedRateLimitClientForTests(undefined);
  });

  it('uses Redis counters and blocks once maxAttempts is exceeded', async () => {
    const store = new Map<string, string>();
    const mockRedis = {
      get: jest.fn(async (key: string) => store.get(key) ?? null),
      incr: jest.fn(async (key: string) => {
        const next = Number(store.get(key) || '0') + 1;
        store.set(key, String(next));
        return next;
      }),
      pexpire: jest.fn(async () => 1),
      pttl: jest.fn(async () => 30_000),
      set: jest.fn(async (key: string, value: string) => {
        store.set(key, value);
        return 'OK';
      }),
    };
    resetDistributedRateLimitClientForTests(mockRedis);

    const config = { maxAttempts: 2, windowMs: 60_000, blockDurationMs: 120_000 };

    const r1 = await checkRateLimitDistributed('ip:1.2.3.4', config);
    const r2 = await checkRateLimitDistributed('ip:1.2.3.4', config);
    const r3 = await checkRateLimitDistributed('ip:1.2.3.4', config);
    const r4 = await checkRateLimitDistributed('ip:1.2.3.4', config);

    expect(r1.allowed).toBe(true);
    expect(r1.remaining).toBe(1);
    expect(r2.allowed).toBe(true);
    expect(r2.remaining).toBe(0);
    expect(r3.allowed).toBe(false);
    expect(r3.blocked).toBe(true);
    expect(r4.allowed).toBe(false);
    expect(r4.blocked).toBe(true);
    expect(mockRedis.pexpire).toHaveBeenCalledTimes(1);
    expect(mockRedis.set).toHaveBeenCalledTimes(1);
  });

  it('falls back cleanly to in-memory rate limiter when Redis throws', async () => {
    const failingRedis = {
      get: jest.fn(async () => {
        throw new Error('redis unreachable');
      }),
      incr: jest.fn(),
      pexpire: jest.fn(),
      pttl: jest.fn(),
      set: jest.fn(),
    };
    resetDistributedRateLimitClientForTests(failingRedis);

    const config = { maxAttempts: 1, windowMs: 60_000, blockDurationMs: 60_000 };
    const first = await checkRateLimitDistributed('ip:fallback-test', config);
    const second = await checkRateLimitDistributed('ip:fallback-test', config);

    expect(first.allowed).toBe(true);
    expect(second.allowed).toBe(false);
    expect(second.blocked).toBe(true);
  });
});
