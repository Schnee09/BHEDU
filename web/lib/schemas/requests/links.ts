/**
 * Links Request Schemas
 * Aligned with BH-EDU v5.0 Architecture
 */

import { z } from 'zod';
import { uuidSchema } from '../common';

export const parentRelationshipSchema = z.enum([
  'father',
  'mother',
  'parent',
  'guardian',
  'grandparent',
  'other',
]);

/**
 * Schema for requesting a new link
 */
export const parentStudentLinkSchema = z.object({
  student_id: uuidSchema,
  parent_id: uuidSchema.optional(),
  relationship: parentRelationshipSchema,
  status: z.enum(['pending', 'approved', 'rejected']).optional().default('pending'),
});

/**
 * Schema for creating a direct approved link (admin/staff)
 */
export const adminCreateParentLinkSchema = z.object({
  parent_id: uuidSchema,
  student_id: uuidSchema,
  relationship: parentRelationshipSchema.optional().default('parent'),
  notes: z.string().trim().max(500).optional(),
});

/**
 * Schema for updating link status (admin/approval)
 */
export const updateLinkStatusSchema = z
  .object({
    id: uuidSchema,
    status: z.enum(['approved', 'rejected']),
    notes: z.string().trim().max(500).optional(),
  })
  .superRefine((value, context) => {
    if (value.status === 'rejected' && !value.notes) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['notes'],
        message: 'Vui lòng nhập lý do từ chối',
      });
    }
  });

export type ParentStudentLinkInput = z.infer<typeof parentStudentLinkSchema>;
export type AdminCreateParentLinkInput = z.infer<typeof adminCreateParentLinkSchema>;
export type UpdateLinkStatusInput = z.infer<typeof updateLinkStatusSchema>;
