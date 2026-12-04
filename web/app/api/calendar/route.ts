import { apiSuccess, createApiHandler, createGetHandler } from '@/lib/api';
import { validateQuery } from '@/lib/api/validation';
import { createServiceClient } from '@/lib/supabase/server';
import { calendarEventSchema, calendarQuerySchema } from '@/lib/schemas/requests/calendar';

export const GET = createGetHandler({ requireAuth: true }, async ({ request }) => {
  const queryParams = validateQuery(request, calendarQuerySchema);
  const isAllYear = queryParams.all === 'true' || queryParams.scope === 'year';
  const year = queryParams.year ?? new Date().getFullYear();
  const month = queryParams.month ?? new Date().getMonth() + 1;

  const supabase = createServiceClient();

  let query = supabase
    .from('calendar_events')
    .select(
      'id, title, description, event_type, start_date, end_date, start_time, end_time, is_all_day, color'
    )
    .order('start_date', { ascending: true });

  if (!isAllYear) {
    // Calculate date range for the specified month
    const startDate = `${year}-${month.toString().padStart(2, '0')}-01`;
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    const endDate = `${nextYear}-${nextMonth.toString().padStart(2, '0')}-01`;

    query = query.gte('start_date', startDate).lt('start_date', endDate);
  }

  const { data: events, error } = await query;

  if (error) {
    console.error('Error fetching calendar events:', error);
    return apiSuccess({ events: [] });
  }

  return apiSuccess({ events: events || [] });
});

export const POST = createApiHandler(
  {
    permission: 'calendar.manage',
    bodySchema: calendarEventSchema,
  },
  async ({ body, user }) => {
    const supabase = createServiceClient();

    const insertData = {
      ...body,
      color: body.color || '#6366f1',
      created_by: user.id,
    };

    const { data: event, error } = await supabase
      .from('calendar_events')
      .insert(insertData)
      .select()
      .single();

    if (error) throw error;

    return apiSuccess({ event });
  }
);
