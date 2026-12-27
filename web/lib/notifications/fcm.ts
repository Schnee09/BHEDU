import { createSign } from 'crypto';
import { createServiceClient } from '@/lib/supabase/server';

export interface PushNotificationPayload {
  title: string;
  body: string;
  category?: string;
  link?: string;
  data?: Record<string, string>;
}

export interface PushDispatchResult {
  configured: boolean;
  attempted: number;
  sent: number;
  failed: number;
  deactivatedTokens: number;
  skippedReason?: string;
}

interface FirebaseServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

interface CachedAccessToken {
  accessToken: string;
  expiresAtMs: number;
}

const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const BATCH_SIZE = 20;

let cachedToken: CachedAccessToken | null = null;

function parseServiceAccount(envValue?: string): FirebaseServiceAccount | null {
  const raw = (envValue ?? process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? '').trim();
  if (!raw) return null;

  let jsonText = raw;
  if (!raw.startsWith('{')) {
    try {
      jsonText = Buffer.from(raw, 'base64').toString('utf8');
    } catch {
      return null;
    }
  }

  try {
    const parsed = JSON.parse(jsonText) as Partial<FirebaseServiceAccount>;
    if (
      typeof parsed.project_id === 'string' &&
      parsed.project_id.trim().length > 0 &&
      typeof parsed.client_email === 'string' &&
      parsed.client_email.trim().length > 0 &&
      typeof parsed.private_key === 'string' &&
      parsed.private_key.includes('PRIVATE KEY')
    ) {
      return {
        project_id: parsed.project_id.trim(),
        client_email: parsed.client_email.trim(),
        private_key: parsed.private_key.replace(/\\n/g, '\n'),
      };
    }
  } catch {
    return null;
  }

  return null;
}

export function isFcmConfigured(envValue?: string): boolean {
  return parseServiceAccount(envValue) !== null;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function getAccessToken(account: FirebaseServiceAccount): Promise<string> {
  const nowMs = Date.now();
  if (cachedToken && cachedToken.expiresAtMs - 60_000 > nowMs) {
    return cachedToken.accessToken;
  }

  const nowSec = Math.floor(nowMs / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: account.client_email,
      scope: FCM_SCOPE,
      aud: GOOGLE_TOKEN_URL,
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );

  const unsignedJwt = `${header}.${claim}`;
  const signer = createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  signer.end();
  const signature = base64UrlEncode(signer.sign(account.private_key));
  const assertion = `${unsignedJwt}.${signature}`;

  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`FCM OAuth token exchange failed (${response.status}): ${errText}`);
  }

  const json = (await response.json()) as { access_token: string; expires_in?: number };
  cachedToken = {
    accessToken: json.access_token,
    expiresAtMs: nowMs + (json.expires_in ?? 3600) * 1000,
  };
  return cachedToken.accessToken;
}

export function buildFcmMessagePayload(token: string, payload: PushNotificationPayload) {
  const data: Record<string, string> = {
    ...(payload.data ?? {}),
  };
  if (payload.category) {
    data.category = payload.category;
  }
  if (payload.link) {
    data.link = payload.link;
  }

  return {
    message: {
      token,
      notification: {
        title: payload.title,
        body: payload.body,
      },
      data,
      android: {
        priority: 'HIGH' as const,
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
  };
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === '42P01' || error.code === 'PGRST205') return true;
  const msg = (error.message || '').toLowerCase();
  return msg.includes('user_device_tokens') && msg.includes('does not exist');
}

function shouldDeactivateToken(status: number, bodyText: string): boolean {
  if (status === 404) return true;
  const upper = bodyText.toUpperCase();
  return upper.includes('UNREGISTERED') || upper.includes('INVALID_ARGUMENT');
}

export async function sendPushToUsers(
  userIds: string[],
  payload: PushNotificationPayload
): Promise<PushDispatchResult> {
  const uniqueUserIds = Array.from(new Set(userIds.filter((id) => Boolean(id && id.trim()))));
  if (uniqueUserIds.length === 0) {
    return {
      configured: isFcmConfigured(),
      attempted: 0,
      sent: 0,
      failed: 0,
      deactivatedTokens: 0,
      skippedReason: 'NO_RECIPIENTS',
    };
  }

  const account = parseServiceAccount();
  if (!account) {
    return {
      configured: false,
      attempted: 0,
      sent: 0,
      failed: 0,
      deactivatedTokens: 0,
      skippedReason: 'FIREBASE_NOT_CONFIGURED',
    };
  }

  const supabase = createServiceClient();
  const { data: rows, error } = await supabase
    .from('user_device_tokens')
    .select('id, token')
    .in('user_id', uniqueUserIds)
    .eq('is_active', true);

  if (error) {
    if (isMissingTableError(error)) {
      return {
        configured: true,
        attempted: 0,
        sent: 0,
        failed: 0,
        deactivatedTokens: 0,
        skippedReason: 'PENDING_MIGRATION',
      };
    }
    throw new Error(`Failed to load device tokens: ${error.message}`);
  }

  const tokenRows = rows || [];
  if (tokenRows.length === 0) {
    return {
      configured: true,
      attempted: 0,
      sent: 0,
      failed: 0,
      deactivatedTokens: 0,
      skippedReason: 'NO_ACTIVE_TOKENS',
    };
  }

  const accessToken = await getAccessToken(account);
  const endpoint = `https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`;

  let sent = 0;
  let failed = 0;
  const staleTokenIds: string[] = [];

  for (let i = 0; i < tokenRows.length; i += BATCH_SIZE) {
    const batch = tokenRows.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (row) => {
        try {
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(buildFcmMessagePayload(row.token, payload)),
          });

          if (res.ok) {
            sent += 1;
            return;
          }

          failed += 1;
          const bodyText = await res.text().catch(() => '');
          if (shouldDeactivateToken(res.status, bodyText)) {
            staleTokenIds.push(row.id);
          }
        } catch {
          failed += 1;
        }
      })
    );
  }

  if (staleTokenIds.length > 0) {
    await supabase
      .from('user_device_tokens')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .in('id', staleTokenIds);
  }

  return {
    configured: true,
    attempted: tokenRows.length,
    sent,
    failed,
    deactivatedTokens: staleTokenIds.length,
  };
}
