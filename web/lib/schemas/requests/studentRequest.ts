import { z } from 'zod';
import { dateStringSchema, uuidSchema } from '../common';

const requestMetadataSchema = z
  .record(z.string().max(50), z.unknown())
  .refine((metadata) => Object.keys(metadata).length <= 20, 'Metadata có quá nhiều trường')
  .refine(
    (metadata) => JSON.stringify(metadata).length <= 10_000,
    'Metadata không được vượt quá 10.000 ký tự'
  );

export const createStudentRequestSchema = z
  .object({
    student_id: uuidSchema,
    parent_id: uuidSchema.optional().nullable(),
    request_type: z.enum(['leave_absence', 'makeup_class', 'class_transfer', 'deferral']),
    class_id: uuidSchema.optional().nullable(),
    target_class_id: uuidSchema.optional().nullable(),
    request_date: dateStringSchema.optional().nullable(),
    end_date: dateStringSchema.optional().nullable(),
    reason: z.string().trim().min(5, 'Lý do phải có ít nhất 5 ký tự').max(2_000),
    metadata: requestMetadataSchema.optional(),
  })
  .superRefine((request, context) => {
    if (request.request_date && request.end_date && request.end_date < request.request_date) {
      context.addIssue({
        code: 'custom',
        path: ['end_date'],
        message: 'Ngày kết thúc không được trước ngày bắt đầu',
      });
    }
  });

export const reviewStudentRequestSchema = z.object({
  status: z.enum(['approved', 'rejected', 'cancelled']),
  reviewer_note: z.string().trim().max(2_000).optional().nullable(),
});

export const studentRequestQuerySchema = z.object({
  student_id: uuidSchema.optional(),
  class_id: uuidSchema.optional(),
  status: z.enum(['pending', 'approved', 'rejected', 'cancelled', 'all']).optional(),
  request_type: z
    .enum(['leave_absence', 'makeup_class', 'class_transfer', 'deferral', 'all'])
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});
