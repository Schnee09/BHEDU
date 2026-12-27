import { buildFcmMessagePayload, isFcmConfigured, sendPushToUsers } from '../fcm';

describe('FCM push notification helper', () => {
  const originalEnv = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    } else {
      process.env.FIREBASE_SERVICE_ACCOUNT_JSON = originalEnv;
    }
  });

  it('reports not configured when env is missing or invalid', () => {
    expect(isFcmConfigured('')).toBe(false);
    expect(isFcmConfigured('not-valid-json')).toBe(false);
    expect(isFcmConfigured(JSON.stringify({ project_id: 'demo' }))).toBe(false);
  });

  it('accepts valid raw JSON and base64-encoded service accounts', () => {
    const sample = JSON.stringify({
      project_id: 'bhedu-test',
      client_email: 'firebase@bhedu-test.iam.gserviceaccount.com',
      private_key: '-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----\n',
    });
    expect(isFcmConfigured(sample)).toBe(true);
    expect(isFcmConfigured(Buffer.from(sample, 'utf8').toString('base64'))).toBe(true);
  });

  it('builds a valid FCM HTTP v1 payload with category and link', () => {
    const message = buildFcmMessagePayload('device-token-123', {
      title: 'Thông báo học phí',
      body: 'Học sinh có 1 hóa đơn chưa đóng.',
      category: 'finance',
      link: '/dashboard/parent/finance?child_id=abc',
      data: { invoice_id: 'inv-1' },
    });

    expect(message).toEqual({
      message: {
        token: 'device-token-123',
        notification: {
          title: 'Thông báo học phí',
          body: 'Học sinh có 1 hóa đơn chưa đóng.',
        },
        data: {
          invoice_id: 'inv-1',
          category: 'finance',
          link: '/dashboard/parent/finance?child_id=abc',
        },
        android: {
          priority: 'HIGH',
          notification: {
            sound: 'default',
            channel_id: 'bhedu_default',
          },
        },
        apns: {
          payload: {
            aps: {
              sound: 'default',
              badge: 1,
            },
          },
        },
      },
    });
  });

  it('no-ops cleanly when Firebase env is unset', async () => {
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    const result = await sendPushToUsers(['user-1', 'user-1'], {
      title: 'Test',
      body: 'Hello',
    });

    expect(result).toEqual({
      configured: false,
      attempted: 0,
      sent: 0,
      failed: 0,
      deactivatedTokens: 0,
      skippedReason: 'FIREBASE_NOT_CONFIGURED',
    });
  });

  it('returns NO_RECIPIENTS when recipient list is empty', async () => {
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    const result = await sendPushToUsers([], {
      title: 'Test',
      body: 'Hello',
    });

    expect(result.skippedReason).toBe('NO_RECIPIENTS');
    expect(result.attempted).toBe(0);
  });
});
