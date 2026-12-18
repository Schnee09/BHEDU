import {
  buildSampleDataCleanupPlan,
  executeSampleDataCleanup,
} from '@/lib/maintenance/sampleDataCleanup';

function makeTableMock(rows: unknown[] = [], count = 0) {
  const q: Record<string, jest.Mock> = {};
  q.select = jest.fn(() => q);
  q.order = jest.fn(() => q);
  q.delete = jest.fn(() => q);
  q.neq = jest.fn(() => q);
  q.in = jest.fn(() => q);
  q.then = jest.fn((resolve) => Promise.resolve({ data: rows, count, error: null }).then(resolve));
  return q;
}

describe('sampleDataCleanup', () => {
  it('strictly preserves management roles and excluded emails in cleanup plan', async () => {
    const sampleProfiles = [
      { id: '1', user_id: 'u1', full_name: 'Owner', email: 'owner@bhedu.vn', role: 'owner' },
      { id: '2', user_id: 'u2', full_name: 'Admin', email: 'admin@bhedu.vn', role: 'admin' },
      { id: '3', user_id: 'u3', full_name: 'Staff', email: 'staff@bhedu.vn', role: 'staff' },
      { id: '4', user_id: 'u4', full_name: 'Cô Trúc', email: 'trucctt@bhedu.vn', role: 'teacher' },
      { id: '5', user_id: 'u5', full_name: 'HS Test', email: 'hs1@bhedu.vn', role: 'student' },
      { id: '6', user_id: 'u6', full_name: 'PH Test', email: 'ph1@bhedu.vn', role: 'parent' },
    ];

    const supabase = {
      from: jest.fn((table: string) => {
        if (table === 'profiles') return makeTableMock(sampleProfiles, sampleProfiles.length);
        if (table === 'classes') return makeTableMock([{ id: 'c1', name: 'Test' }], 1);
        return makeTableMock([], 3);
      }),
    };

    const plan = await buildSampleDataCleanupPlan(supabase as never, {
      excludeEmails: ['trucctt@bhedu.vn'],
    });

    expect(plan.preservedProfiles.map((p) => p.email)).toEqual([
      'owner@bhedu.vn',
      'admin@bhedu.vn',
      'staff@bhedu.vn',
      'trucctt@bhedu.vn',
    ]);
    expect(plan.targetProfiles.map((p) => p.email)).toEqual(['hs1@bhedu.vn', 'ph1@bhedu.vn']);
    expect(plan.counts.classes).toBe(1);
    expect(plan.counts.enrollments).toBe(3);
  });

  it('deletes only target profiles and operational tables during executeSampleDataCleanup', async () => {
    const sampleProfiles = [
      { id: '1', user_id: 'u1', full_name: 'Owner', email: 'owner@bhedu.vn', role: 'owner' },
      { id: '5', user_id: 'u5', full_name: 'HS Test', email: 'hs1@bhedu.vn', role: 'student' },
    ];
    const deletedAuthIds: string[] = [];
    const deletedProfileIds: unknown[] = [];

    const supabase = {
      auth: {
        admin: {
          deleteUser: jest.fn(async (uid: string) => {
            deletedAuthIds.push(uid);
            return { error: null };
          }),
        },
      },
      from: jest.fn((table: string) => {
        if (table === 'profiles') {
          const q = makeTableMock(sampleProfiles, sampleProfiles.length);
          q.delete = jest.fn(() => ({
            in: jest.fn((_col: string, ids: unknown) => {
              deletedProfileIds.push(ids);
              return Promise.resolve({ error: null });
            }),
          }));
          return q;
        }
        if (table === 'classes') return makeTableMock([{ id: 'c1', name: 'Test' }], 1);
        return makeTableMock([], 0);
      }),
    };

    const result = await executeSampleDataCleanup(supabase as never);

    expect(result.deletedProfiles).toBe(1);
    expect(result.deletedAuthUsers).toBe(1);
    expect(deletedProfileIds).toEqual([['5']]);
    expect(deletedAuthIds).toEqual(['u5']);
  });
});
