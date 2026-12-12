import { z } from 'zod';

const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();

export const guardianRelationshipSchema = z.enum([
  'father',
  'mother',
  'guardian',
  'grandparent',
  'sibling',
  'other',
]);

const guardianFields = {
  name: z.string().trim().min(1).max(200),
  relationship: guardianRelationshipSchema.nullable().optional(),
  phone: optionalText(30),
  email: z
    .union([z.literal(''), z.email()])
    .nullable()
    .optional(),
  address: optionalText(500),
  is_primary_contact: z.boolean().optional(),
  is_emergency_contact: z.boolean().optional(),
  occupation: optionalText(200),
  workplace: optionalText(200),
  work_phone: optionalText(30),
  notes: optionalText(1000),
};

export const createGuardianPayloadSchema = z.object(guardianFields);
export const updateGuardianPayloadSchema = createGuardianPayloadSchema.partial();

export type CreateGuardianPayload = z.infer<typeof createGuardianPayloadSchema>;
export type UpdateGuardianPayload = z.infer<typeof updateGuardianPayloadSchema>;
