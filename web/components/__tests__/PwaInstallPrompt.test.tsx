import { isIosSafariUserAgent, isPwaDismissedRecently } from '@/components/PwaInstallPrompt';

describe('PwaInstallPrompt helpers', () => {
  it('detects iOS Safari user agents and ignores Chrome/Firefox on iOS or Android', () => {
    expect(
      isIosSafariUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
      )
    ).toBe(true);

    expect(
      isIosSafariUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/125.0.0.0 Mobile/15E148 Safari/604.1'
      )
    ).toBe(false);

    expect(
      isIosSafariUserAgent(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36'
      )
    ).toBe(false);
  });

  it('respects 14-day dismissal cooldown', () => {
    const now = 1_700_000_000_000;
    const twoDaysAgo = String(now - 2 * 24 * 60 * 60 * 1000);
    const twentyDaysAgo = String(now - 20 * 24 * 60 * 60 * 1000);

    expect(isPwaDismissedRecently(null, now)).toBe(false);
    expect(isPwaDismissedRecently('invalid', now)).toBe(false);
    expect(isPwaDismissedRecently(twoDaysAgo, now)).toBe(true);
    expect(isPwaDismissedRecently(twentyDaysAgo, now)).toBe(false);
  });
});
