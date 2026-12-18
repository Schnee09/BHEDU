/**
 * @jest-environment node
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { SettingsService } from '@/lib/services/settingsService';
import { CACHE_KEYS, invalidateCache } from '@/lib/cache';

function buildQueryErrorClient(message: string) {
  const errorResult = { data: null, error: { message } };
  const chain: Record<string, jest.Mock> = {};
  chain.select = jest.fn().mockReturnValue(chain);
  chain.order = jest.fn().mockReturnValue(chain);
  chain.eq = jest.fn().mockReturnValue(chain);
  chain.is = jest.fn().mockReturnValue(chain);
  chain.limit = jest.fn().mockReturnValue(chain);
  chain.maybeSingle = jest.fn().mockResolvedValue(errorResult);
  chain.then = jest.fn((resolve) => resolve(errorResult));

  return {
    from: jest.fn().mockReturnValue(chain),
  } as unknown as SupabaseClient;
}

describe('SettingsService error propagation', () => {
  beforeEach(() => {
    invalidateCache(CACHE_KEYS.ACADEMIC_YEARS_ALL);
    invalidateCache(CACHE_KEYS.ACADEMIC_YEARS_CURRENT);
    invalidateCache(CACHE_KEYS.SEMESTERS_ALL);
    invalidateCache(CACHE_KEYS.SEMESTER_ACTIVE);
  });

  it('throws and does not cache empty array when getAcademicYears fails', async () => {
    const client = buildQueryErrorClient('db timeout');
    const service = new SettingsService(client);
    await expect(service.getAcademicYears()).rejects.toThrow(
      'Failed to fetch academic years: db timeout'
    );
    await expect(service.getAcademicYears()).rejects.toThrow(
      'Failed to fetch academic years: db timeout'
    );
    expect(client.from).toHaveBeenCalledTimes(2);
  });

  it('throws when getCurrentAcademicYear fails instead of caching fallback', async () => {
    const client = buildQueryErrorClient('db unavailable');
    const service = new SettingsService(client);
    await expect(service.getCurrentAcademicYear()).rejects.toThrow(
      'Failed to fetch current academic year: db unavailable'
    );
    await expect(service.getCurrentAcademicYear()).rejects.toThrow(
      'Failed to fetch current academic year: db unavailable'
    );
    expect(client.from).toHaveBeenCalledTimes(2);
  });

  it('throws and does not cache empty array when getSemesters fails', async () => {
    const client = buildQueryErrorClient('permission denied');
    const service = new SettingsService(client);
    await expect(service.getSemesters()).rejects.toThrow(
      'Failed to fetch semesters: permission denied'
    );
    await expect(service.getSemesters()).rejects.toThrow(
      'Failed to fetch semesters: permission denied'
    );
    expect(client.from).toHaveBeenCalledTimes(2);
  });

  it('throws when getActiveSemester fails instead of caching default HK1', async () => {
    const client = buildQueryErrorClient('query error');
    const service = new SettingsService(client);
    await expect(service.getActiveSemester()).rejects.toThrow(
      'Failed to fetch active semester: query error'
    );
    await expect(service.getActiveSemester()).rejects.toThrow(
      'Failed to fetch active semester: query error'
    );
    expect(client.from).toHaveBeenCalledTimes(2);
  });
});
