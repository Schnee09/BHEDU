/**
 * Finance Request Validation Schemas
 * Aligned with BH-EDU v5.0 Architecture
 */

import { z } from 'zod';
import { uuidSchema, dateStringSchema } from '../common';

const currencyAmountSchema = (label: string) =>
  z
    .number()
    .finite(`${label} must be a valid number`)
    .positive(`${label} must be positive`)
    .refine(
      (value) => Math.abs(Math.round(value * 100) - value * 100) < 1e-6,
      `${label} must have at most 2 decimal places`
    );

const idempotencyKeySchema = z.string().trim().min(1).max(128).optional().nullable();

// Schema for invoice line item
export const createInvoiceItemSchema = z.object({
  fee_type_id: uuidSchema.optional().nullable(),
  description: z.string().min(1, 'Description is required'),
  quantity: z.number().int().positive().default(1),
  unit_price: z.number().nonnegative('Unit price must be non-negative'),
});

// Schema for creating an invoice manually
export const createInvoiceSchema = z.object({
  student_id: uuidSchema,
  academic_year_id: uuidSchema,
  class_id: uuidSchema.optional().nullable(),
  billing_period: dateStringSchema.optional().nullable(),
  issue_date: dateStringSchema.optional(),
  due_date: dateStringSchema,
  total_amount: z.number().nonnegative('Total amount must be non-negative'),
  notes: z.string().max(500).optional().nullable(),
  items: z.array(createInvoiceItemSchema).min(1, 'At least one item is required'),
});

// Schema for generating bulk invoices for a class
export const bulkGenerateInvoicesSchema = z.object({
  class_id: uuidSchema,
  academic_year_id: uuidSchema,
  month: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Month must be in YYYY-MM-DD format'),
  due_date: dateStringSchema,
  amount: z.number().nonnegative('Amount must be non-negative').optional(),
  description: z.string().max(200).optional(),
});

// Schema for recording a payment
export const recordPaymentSchema = z.object({
  student_id: uuidSchema,
  invoice_id: uuidSchema.optional().nullable(),
  amount: currencyAmountSchema('Payment amount'),
  payment_method_id: uuidSchema,
  reference_number: z.string().max(100).optional().nullable(),
  payment_date: dateStringSchema.optional(),
  notes: z.string().max(500).optional().nullable(),
  idempotency_key: idempotencyKeySchema,
});

export const receiveStudentPaymentSchema = recordPaymentSchema
  .omit({ invoice_id: true })
  .extend({
    allocations: z
      .array(
        z.object({
          invoice_id: uuidSchema,
          amount: currencyAmountSchema('Allocation amount'),
        })
      )
      .max(100, 'At most 100 allocations are allowed')
      .optional()
      .default([]),
  })
  .superRefine((value, context) => {
    const seen = new Set<string>();
    let allocatedCents = 0;
    value.allocations.forEach((allocation, index) => {
      allocatedCents += Math.round(allocation.amount * 100);
      if (seen.has(allocation.invoice_id)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Duplicate invoice allocation',
          path: ['allocations', index, 'invoice_id'],
        });
      }
      seen.add(allocation.invoice_id);
    });
    if (allocatedCents > Math.round(value.amount * 100)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Allocated amount cannot exceed payment amount',
        path: ['allocations'],
      });
    }
  });

export const allocatePaymentSchema = z.object({
  allocations: z
    .array(
      z.object({
        invoice_id: uuidSchema,
        amount: currencyAmountSchema('Allocation amount'),
      })
    )
    .min(1, 'At least one allocation is required')
    .max(100)
    .superRefine((allocations, context) => {
      const seen = new Set<string>();
      allocations.forEach((allocation, index) => {
        if (seen.has(allocation.invoice_id)) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Duplicate invoice allocation',
            path: [index, 'invoice_id'],
          });
        }
        seen.add(allocation.invoice_id);
      });
    }),
  idempotency_key: idempotencyKeySchema,
});

export const confirmBankTransactionSchema = z.object({
  student_id: uuidSchema,
  payment_method_id: uuidSchema,
  allocations: z
    .array(
      z.object({
        invoice_id: uuidSchema,
        amount: z.number().positive('Số tiền phân bổ phải lớn hơn 0'),
      })
    )
    .max(100, 'Tối đa 100 khoản phân bổ')
    .optional()
    .default([]),
  notes: z.string().trim().max(500, 'Ghi chú tối đa 500 ký tự').optional().nullable(),
});

export const ignoreBankTransactionSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Lý do cần có ít nhất 3 ký tự')
    .max(300, 'Lý do tối đa 300 ký tự'),
});

// Schema for bulk updating the tuition payment matrix
export const tuitionMatrixUpdateItemSchema = z.object({
  studentId: uuidSchema,
  month: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Month must be in YYYY-MM-DD format'),
  paid: z.boolean(),
});

export const tuitionMatrixUpdateSchema = z.object({
  classId: uuidSchema,
  academicYearId: uuidSchema,
  updates: z
    .array(tuitionMatrixUpdateItemSchema)
    .min(1, 'At least one update is required')
    .max(500, 'At most 500 updates are allowed per request')
    .superRefine((updates, context) => {
      const seen = new Set<string>();

      updates.forEach((update, index) => {
        const key = `${update.studentId}:${update.month}`;
        if (seen.has(key)) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Duplicate student and month update',
            path: [index],
          });
        }
        seen.add(key);
      });
    }),
});

export const tuitionRateSchema = z
  .object({
    class_id: uuidSchema,
    academic_year_id: uuidSchema,
    monthly_amount: z.number().nonnegative('Monthly amount must be non-negative'),
    effective_from: dateStringSchema,
    effective_to: dateStringSchema.optional().nullable(),
    notes: z.string().max(500).optional().nullable(),
    is_active: z.boolean().optional().default(true),
  })
  .refine((value) => !value.effective_to || value.effective_to >= value.effective_from, {
    message: 'Effective end date must not be before start date',
    path: ['effective_to'],
  });

export const studentTuitionDiscountSchema = z
  .object({
    student_id: uuidSchema,
    class_id: uuidSchema,
    academic_year_id: uuidSchema,
    discount_type: z.enum(['percentage', 'fixed']),
    discount_value: z.number().positive('Discount value must be greater than zero'),
    effective_from: dateStringSchema,
    effective_to: dateStringSchema.optional().nullable(),
    reason: z.string().trim().min(3, 'Discount reason must contain at least 3 characters').max(500),
    is_active: z.boolean().optional().default(true),
  })
  .refine((value) => value.discount_type !== 'percentage' || value.discount_value <= 100, {
    message: 'Percentage discount cannot exceed 100',
    path: ['discount_value'],
  })
  .refine((value) => !value.effective_to || value.effective_to >= value.effective_from, {
    message: 'Effective end date must not be before start date',
    path: ['effective_to'],
  });

export const refundPaymentSchema = z.object({
  amount: currencyAmountSchema('Refund amount'),
  reason: z.string().trim().min(3, 'Refund reason must contain at least 3 characters').max(500),
  idempotency_key: idempotencyKeySchema,
});

export const cancelInvoiceSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Cancellation reason must contain at least 3 characters')
    .max(500),
});
