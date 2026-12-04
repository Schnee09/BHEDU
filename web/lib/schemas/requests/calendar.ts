import { z } from 'zod';
import { dateStringSchema, timeStringSchema } from '../common';

export const calendarEventSchema = z
  .object({
    title: z.string().trim().min(1, 'Tiêu đề là bắt buộc').max(200),
    event_type: z
      .string()
      .trim()
      .min(1, 'Loại sự kiện là bắt buộc')
      .max(50)
      .regex(/^[a-z][a-z0-9_-]*$/, 'Loại sự kiện không hợp lệ'),
    start_date: dateStringSchema,
    end_date: dateStringSchema.optional().nullable(),
    start_time: timeStringSchema.optional().nullable(),
    end_time: timeStringSchema.optional().nullable(),
    is_all_day: z.boolean().default(true),
    color: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i, 'Màu sự kiện không hợp lệ')
      .optional(),
    description: z.string().trim().max(2_000).optional().nullable(),
  })
  .superRefine((event, context) => {
    if (event.end_date && event.end_date < event.start_date) {
      context.addIssue({
        code: 'custom',
        path: ['end_date'],
        message: 'Ngày kết thúc không được trước ngày bắt đầu',
      });
    }

    const endsOnStartDate = !event.end_date || event.end_date === event.start_date;
    if (
      !event.is_all_day &&
      endsOnStartDate &&
      event.start_time &&
      event.end_time &&
      event.end_time <= event.start_time
    ) {
      context.addIssue({
        code: 'custom',
        path: ['end_time'],
        message: 'Giờ kết thúc phải sau giờ bắt đầu',
      });
    }
  });

export type CalendarEventInput = z.infer<typeof calendarEventSchema>;

export const calendarQuerySchema = z.object({
  all: z.enum(['true', 'false']).optional(),
  scope: z.enum(['month', 'year']).optional(),
  year: z.coerce.number().int().min(1900).max(2200).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
});
