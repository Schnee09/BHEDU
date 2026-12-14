import { getApprovedParentLinks } from '../links';

const approvedLink = {
  id: 'link-1',
  parent_id: 'parent-1',
  student_id: 'student-1',
  status: 'approved',
};

describe('getApprovedParentLinks', () => {
  it('reads the paginated API data field', () => {
    expect(
      getApprovedParentLinks({
        data: [approvedLink, { ...approvedLink, id: 'link-2', status: 'pending' }],
        pagination: { page: 1, pageSize: 20, total: 2 },
      })
    ).toEqual([approvedLink]);
  });

  it('keeps compatibility with the previous items field', () => {
    expect(getApprovedParentLinks({ items: [approvedLink] })).toEqual([approvedLink]);
  });

  it('returns an empty list for an invalid response', () => {
    expect(getApprovedParentLinks(null)).toEqual([]);
    expect(getApprovedParentLinks({ data: 'invalid' })).toEqual([]);
  });
});
