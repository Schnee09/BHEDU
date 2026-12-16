import { LinkService } from '@/lib/services/linkService';

function currentLinkQuery(status: string | null) {
  const query = {
    select: jest.fn(),
    eq: jest.fn(),
    maybeSingle: jest.fn().mockResolvedValue({
      data: status ? { id: 'link-1', status } : null,
      error: null,
    }),
  };
  query.select.mockReturnValue(query);
  query.eq.mockReturnValue(query);
  return query;
}

describe('LinkService.updateLinkStatus', () => {
  it('rejects links that are no longer pending', async () => {
    const current = currentLinkQuery('approved');
    const supabase = { from: jest.fn().mockReturnValue(current) } as any;

    await expect(
      new LinkService(supabase).updateLinkStatus(
        { id: '11111111-1111-4111-8111-111111111111', status: 'rejected' },
        'admin-1'
      )
    ).rejects.toThrow('Chỉ có thể xử lý yêu cầu đang chờ duyệt.');

    expect(supabase.from).toHaveBeenCalledTimes(1);
  });

  it('records reviewer metadata while approving a pending link', async () => {
    const current = currentLinkQuery('pending');
    const update = jest.fn();
    const updateQuery = {
      eq: jest.fn(),
      select: jest.fn(),
      maybeSingle: jest.fn().mockResolvedValue({
        data: { id: 'link-1', status: 'approved' },
        error: null,
      }),
    };
    update.mockReturnValue(updateQuery);
    updateQuery.eq.mockReturnValue(updateQuery);
    updateQuery.select.mockReturnValue(updateQuery);
    const supabase = {
      from: jest.fn().mockReturnValueOnce(current).mockReturnValueOnce({ update }),
    } as any;

    const result = await new LinkService(supabase).updateLinkStatus(
      { id: '11111111-1111-4111-8111-111111111111', status: 'approved' },
      'admin-1'
    );

    expect(result).toEqual({ id: 'link-1', status: 'approved' });
    expect(update).toHaveBeenCalledWith({
      status: 'approved',
      reviewed_at: expect.any(String),
      reviewed_by: 'admin-1',
      notes: undefined,
      rejection_reason: null,
    });
    expect(updateQuery.eq).toHaveBeenNthCalledWith(1, 'id', '11111111-1111-4111-8111-111111111111');
    expect(updateQuery.eq).toHaveBeenNthCalledWith(2, 'status', 'pending');
  });

  it('reports a conflict when another reviewer processes the link first', async () => {
    const current = currentLinkQuery('pending');
    const update = jest.fn();
    const updateQuery = {
      eq: jest.fn(),
      select: jest.fn(),
      maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
    };
    update.mockReturnValue(updateQuery);
    updateQuery.eq.mockReturnValue(updateQuery);
    updateQuery.select.mockReturnValue(updateQuery);
    const supabase = {
      from: jest.fn().mockReturnValueOnce(current).mockReturnValueOnce({ update }),
    } as any;

    await expect(
      new LinkService(supabase).updateLinkStatus(
        { id: '11111111-1111-4111-8111-111111111111', status: 'approved' },
        'admin-1'
      )
    ).rejects.toMatchObject({
      statusCode: 409,
      message: 'Yêu cầu liên kết đã được người khác xử lý.',
    });
  });
});

describe('LinkService.requestLink', () => {
  it('stops when the existing-link lookup fails', async () => {
    const query = {
      select: jest.fn(),
      eq: jest.fn(),
      maybeSingle: jest.fn().mockResolvedValue({
        data: null,
        error: { message: 'database unavailable' },
      }),
    };
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    const supabase = { from: jest.fn().mockReturnValue(query) } as any;

    await expect(
      new LinkService(supabase).requestLink({
        parent_id: '11111111-1111-4111-8111-111111111111',
        student_id: '22222222-2222-4222-8222-222222222222',
        relationship: 'mother',
        status: 'pending',
      })
    ).rejects.toThrow('Failed to verify existing parent-student link: database unavailable');

    expect(supabase.from).toHaveBeenCalledTimes(1);
  });

  it('creates a pending request when no link exists', async () => {
    const existingQuery = {
      select: jest.fn(),
      eq: jest.fn(),
      maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
    };
    existingQuery.select.mockReturnValue(existingQuery);
    existingQuery.eq.mockReturnValue(existingQuery);
    const insert = jest.fn();
    const insertQuery = {
      select: jest.fn(),
      single: jest.fn().mockResolvedValue({
        data: { id: 'link-1', status: 'pending' },
        error: null,
      }),
    };
    insert.mockReturnValue(insertQuery);
    insertQuery.select.mockReturnValue(insertQuery);
    const supabase = {
      from: jest.fn().mockReturnValueOnce(existingQuery).mockReturnValueOnce({ insert }),
    } as any;

    const result = await new LinkService(supabase).requestLink({
      parent_id: '11111111-1111-4111-8111-111111111111',
      student_id: '22222222-2222-4222-8222-222222222222',
      relationship: 'mother',
      status: 'pending',
    });

    expect(result).toEqual({ id: 'link-1', status: 'pending' });
    expect(insert).toHaveBeenCalledWith({
      parent_id: '11111111-1111-4111-8111-111111111111',
      student_id: '22222222-2222-4222-8222-222222222222',
      relationship: 'mother',
      status: 'pending',
    });
  });

  it('clears previous review metadata when reopening a rejected request', async () => {
    const existingQuery = {
      select: jest.fn(),
      eq: jest.fn(),
      maybeSingle: jest.fn().mockResolvedValue({
        data: { id: 'link-1', status: 'rejected' },
        error: null,
      }),
    };
    existingQuery.select.mockReturnValue(existingQuery);
    existingQuery.eq.mockReturnValue(existingQuery);
    const update = jest.fn();
    const updateQuery = {
      eq: jest.fn(),
      select: jest.fn(),
      single: jest.fn().mockResolvedValue({
        data: { id: 'link-1', status: 'pending' },
        error: null,
      }),
    };
    update.mockReturnValue(updateQuery);
    updateQuery.eq.mockReturnValue(updateQuery);
    updateQuery.select.mockReturnValue(updateQuery);
    const supabase = {
      from: jest.fn().mockReturnValueOnce(existingQuery).mockReturnValueOnce({ update }),
    } as any;

    const result = await new LinkService(supabase).requestLink({
      parent_id: '11111111-1111-4111-8111-111111111111',
      student_id: '22222222-2222-4222-8222-222222222222',
      relationship: 'guardian',
      status: 'pending',
    });

    expect(result).toEqual({ id: 'link-1', status: 'pending' });
    expect(update).toHaveBeenCalledWith({
      status: 'pending',
      relationship: 'guardian',
      created_at: expect.any(String),
      reviewed_at: null,
      reviewed_by: null,
      notes: null,
      rejection_reason: null,
    });
  });
});
