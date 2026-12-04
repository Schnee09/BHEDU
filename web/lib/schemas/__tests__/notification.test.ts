import { notificationQuerySchema } from '@/lib/schemas/requests/notification';

describe('notificationQuerySchema', () => {
  it('coerces pagination and the read filter', () => {
    expect(notificationQuerySchema.parse({ page: '2', limit: '25', is_read: 'false' })).toEqual({
      page: 2,
      limit: 25,
      is_read: false,
    });
  });

  it('provides safe defaults', () => {
    expect(notificationQuerySchema.parse({})).toEqual({
      page: 1,
      limit: 20,
      is_read: undefined,
    });
  });

  it.each([
    { page: '0' },
    { page: '1.5' },
    { limit: '101' },
    { limit: 'invalid' },
    { is_read: 'yes' },
  ])('rejects invalid notification filters', (query) => {
    expect(notificationQuerySchema.safeParse(query).success).toBe(false);
  });
});
