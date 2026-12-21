import { getAppBaseUrl } from '../appUrl';

describe('getAppBaseUrl', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.NEXT_PUBLIC_BASE_URL;
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    delete process.env.VERCEL_URL;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('prefers NEXT_PUBLIC_APP_URL and strips trailing slashes', () => {
    process.env.NEXT_PUBLIC_APP_URL = 'https://bhedu.vercel.app///';
    process.env.NEXT_PUBLIC_BASE_URL = 'https://other.example.com';

    expect(getAppBaseUrl()).toBe('https://bhedu.vercel.app');
  });

  it('falls back to NEXT_PUBLIC_BASE_URL when NEXT_PUBLIC_APP_URL is unset', () => {
    process.env.NEXT_PUBLIC_BASE_URL = 'https://app.example.com/';

    expect(getAppBaseUrl()).toBe('https://app.example.com');
  });

  it('falls back to VERCEL_PROJECT_PRODUCTION_URL with https scheme', () => {
    process.env.VERCEL_PROJECT_PRODUCTION_URL = 'bhedu.vercel.app/';

    expect(getAppBaseUrl()).toBe('https://bhedu.vercel.app');
  });

  it('falls back to VERCEL_URL with https scheme', () => {
    process.env.VERCEL_URL = 'bhedu-preview.vercel.app';

    expect(getAppBaseUrl()).toBe('https://bhedu-preview.vercel.app');
  });

  it('uses provided fallback when no env vars are configured', () => {
    expect(getAppBaseUrl()).toBe('http://localhost:3000');
    expect(getAppBaseUrl('https://bhedu.vercel.app/')).toBe('https://bhedu.vercel.app');
  });
});
