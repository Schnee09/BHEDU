import { z } from 'zod';
import {
  attendanceStatusSchema,
  createSortSchema,
  dateStringSchema,
  optionalUuidSchema,
  paginationWithDefaults,
  uuidSchema,
} from '../common';

// ============================================
// ATTENDANCE REQUEST SCHEMAS
// ============================================

/**
 * Attendance query parameters
 */
export const attendanceQuerySchema = z
  .object({
    ...paginationWithDefaults(50).shape,
    ...createSortSchema(['date', 'created_at'], 'date').shape,
    class_id: optionalUuidSchema,
    student_id: optionalUuidSchema,
    date: dateStringSchema.optional(),
    start_date: dateStringSchema.optional(),
    end_date: dateStringSchema.optional(),
    startDate: dateStringSchema.optional(),
    endDate: dateStringSchema.optional(),
    status: z
      .enum(['present', 'absent', 'late', 'excused', 'all'])
      .optional()
      .transform((value) => (value === 'all' ? undefined : value)),
    from_date: dateStringSchema.optional(),
    to_date: dateStringSchema.optional(),
  })
  .transform((value) => ({
    ...value,
    from_date: value.from_date ?? value.start_date ?? value.startDate,
    to_date: value.to_date ?? value.end_date ?? value.endDate,
  }))
  .superRefine((value, context) => {
    if (value.from_date && value.to_date && value.from_date > value.to_date) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Start date cannot be after end date',
        path: ['from_date'],
      });
    }
  });

/**
 * Attendance record schema
 */
export const attendanceRecordSchema = z
  .object({
    student_id: uuidSchema,
    class_id: uuidSchema,
    date: dateStringSchema,
    status: attendanceStatusSchema,
    notes: z.string().max(500).optional().nullable(),
    enrollment_exception_reason: z.string().trim().min(3).max(500).optional().nullable(),
  })
  .strict();

/**
 * Create/Update Attendance Schema
 */
export const createAttendanceSchema = attendanceRecordSchema;
export const updateAttendanceSchema = attendanceRecordSchema
  .partial()
  .omit({
    student_id: true,
    class_id: true,
    date: true,
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one attendance field is required',
  });

/**
 * Bulk attendance schema
 */
export const bulkAttendanceSchema = z
  .object({
    class_id: uuidSchema,
    date: dateStringSchema,
    records: z
      .array(
        z.object({
          student_id: uuidSchema,
          status: attendanceStatusSchema,
          notes: z.string().max(500).optional().nullable(),
          enrollment_exception_reason: z.string().trim().min(3).max(500).optional().nullable(),
        })
      )
      .min(1, 'At least one record required')
      .max(100),
  })
  .strict()
  .superRefine((value, context) => {
    const seen = new Set<string>();
    value.records.forEach((record, index) => {
      if (seen.has(record.student_id)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Duplicate student in attendance batch',
          path: ['records', index, 'student_id'],
        });
      }
      seen.add(record.student_id);
    });
  });

export type AttendanceQueryInput = z.infer<typeof attendanceQuerySchema>;
export type CreateAttendanceInput = z.infer<typeof createAttendanceSchema> & {
  marked_by?: string;
};
export type UpdateAttendanceInput = z.infer<typeof updateAttendanceSchema>;
export type BulkAttendanceInput = z.infer<typeof bulkAttendanceSchema> & {
  marked_by?: string;
};
