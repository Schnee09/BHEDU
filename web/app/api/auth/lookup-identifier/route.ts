import { NextResponse } from 'next/server';
import { apiSuccess, createApiHandler } from '@/lib/api/apiHandler';
import { createServiceClient } from '@/lib/supabase/server';
import { z } from 'zod';
import {
  checkRateLimitDistributed,
  getRateLimitIdentifier,
  rateLimitConfigs,
} from '@/lib/auth/rateLimit';
import { findProfileByIdentifier } from '@/lib/auth/identifierLookup';

const lookupSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập tên đăng nhập, mã định danh hoặc email')
    .max(200)
    .regex(/^[A-Za-z0-9@._+\-\s()]+$/, 'Thông tin đăng nhập chứa ký tự không hợp lệ'),
});

export const POST = createApiHandler(
  {
    requireAuth: false,
    bodySchema: lookupSchema,
  },
  async ({ body, request }) => {
    const rateCheck = await checkRateLimitDistributed(
      `identifier-lookup:${getRateLimitIdentifier(request)}`,
      rateLimitConfigs.authStrict
    );
    if (!rateCheck.allowed) {
      return NextResponse.json({ success: false, error: 'Too many requests' }, { status: 429 });
    }

    const raw = body.identifier.trim();
    const supabase = createServiceClient();

    const profile = await findProfileByIdentifier<{
      id: string;
      email: string | null;
      personal_email: string | null;
      role: string | null;
      is_active: boolean | null;
    }>(supabase, raw, 'id, email, personal_email, role, is_active');

    if (profile?.email) {
      return apiSuccess({ email: profile.email });
    }

    if (raw.includes('@')) {
      return apiSuccess({ email: raw.toLowerCase() });
    }

    const upper = raw.toUpperCase();
    if (upper.startsWith('HS')) {
      return apiSuccess({ email: `${upper.toLowerCase()}@student.bhedu.vn` });
    }

    return apiSuccess({ email: `${raw.toLowerCase()}@bhedu.vn` });
  }
);
