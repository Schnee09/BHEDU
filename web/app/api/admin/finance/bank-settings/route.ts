/**
 * Center VietQR Bank Settings API
 * PUT /api/admin/finance/bank-settings
 *
 * Scoped exclusively to the 4 VietQR bank keys so Owner/Admin/Finance managers
 * can configure tuition transfer details without needing super_admin system.settings.
 */

import { z } from 'zod';
import { apiSuccess, createApiHandler } from '@/lib/api';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const BANK_KEYS = [
  'bank_name',
  'bank_branch',
  'bank_account_number',
  'bank_account_holder',
] as const;

export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth.profile) {
      return Response.json(
        { success: false, error: auth.reason || 'Unauthorized' },
        { status: 401 }
      );
    }
    if (!auth.authorized) {
      return Response.json({ success: false, error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const supabase = createServiceClient();
    const { data, error } = await supabase
      .from('school_settings')
      .select('key, value')
      .in('key', [...BANK_KEYS]);

    if (error) {
      return Response.json(
        { success: false, error: `Không thể tải thông tin ngân hàng: ${error.message}` },
        { status: 500 }
      );
    }

    const map = new Map<string, string>();
    for (const row of data || []) {
      if (row.key) {
        map.set(row.key, String(row.value ?? ''));
      }
    }

    return apiSuccess({
      bankName: map.get('bank_name') || '',
      bankBranch: map.get('bank_branch') || '',
      accountNumber: map.get('bank_account_number') || '',
      accountHolder: map.get('bank_account_holder') || '',
    });
  } catch (error) {
    return Response.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
      },
      { status: 500 }
    );
  }
}

const bankSettingsSchema = z.object({
  bankName: z.string().trim().min(2, 'Vui lòng nhập tên ngân hàng').max(120),
  bankBranch: z.string().trim().max(120).optional().default(''),
  accountNumber: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{6,25}$/, 'Số tài khoản chỉ gồm 6–25 ký tự chữ hoặc số'),
  accountHolder: z.string().trim().min(2, 'Vui lòng nhập tên chủ tài khoản').max(120),
});

export const PUT = createApiHandler(
  {
    permission: 'finance.manage',
    bodySchema: bankSettingsSchema,
  },
  async ({ body }) => {
    const supabase = createServiceClient();

    const rows = [
      { key: 'bank_name', value: body.bankName, category: 'general' },
      { key: 'bank_branch', value: body.bankBranch || '', category: 'general' },
      { key: 'bank_account_number', value: body.accountNumber, category: 'general' },
      { key: 'bank_account_holder', value: body.accountHolder, category: 'general' },
    ];

    const { error } = await supabase.from('school_settings').upsert(rows, { onConflict: 'key' });

    if (error) {
      throw new Error(`Không thể lưu thông tin ngân hàng: ${error.message}`);
    }

    return apiSuccess({
      bankName: body.bankName,
      bankBranch: body.bankBranch || '',
      accountNumber: body.accountNumber,
      accountHolder: body.accountHolder,
    });
  }
);
