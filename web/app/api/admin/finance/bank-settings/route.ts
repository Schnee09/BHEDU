/**
 * Center VietQR Bank Settings API
 * PUT /api/admin/finance/bank-settings
 *
 * Scoped exclusively to the 4 VietQR bank keys so Owner/Admin/Finance managers
 * can configure tuition transfer details without needing super_admin system.settings.
 */

import { z } from 'zod';
import { apiSuccess, createApiHandler } from '@/lib/api';
import { createServiceClient } from '@/lib/supabase/server';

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
