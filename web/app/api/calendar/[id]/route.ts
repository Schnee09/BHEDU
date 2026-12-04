import { apiSuccess, createApiHandler } from '@/lib/api';
import { createServiceClient } from '@/lib/supabase/server';
import { calendarEventSchema } from '@/lib/schemas/requests/calendar';

export const PUT = createApiHandler(
  {
    permission: 'calendar.manage',
    bodySchema: calendarEventSchema,
  },
  async ({ body, params }) => {
    const { id } = params;
    const supabase = createServiceClient();

    const { data: event, error } = await supabase
      .from('calendar_events')
      .update({
        ...body,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;

    return apiSuccess({ event });
  }
);

export const PATCH = PUT;

export const DELETE = createApiHandler(
  {
    permission: 'calendar.manage',
  },
  async ({ params }) => {
    const { id } = params;
    const supabase = createServiceClient();

    const { error } = await supabase.from('calendar_events').delete().eq('id', id);

    if (error) throw error;

    return apiSuccess({ success: true });
  }
);
