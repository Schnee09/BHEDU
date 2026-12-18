/**
 * @jest-environment node
 */
import { GET as getTeachersRoute } from '@/app/api/teachers/route';
import { GET as getTutorsRoute } from '@/app/api/tutors/route';
import { getAuthContext } from '@/lib/auth/guard';
import { TeacherService } from '@/lib/services/teacherService';
import type { SupabaseClient } from '@supabase/supabase-js';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));

describe('Teachers & Tutors bounded pagination and PostgREST search sanitization', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'staff-1', email: 'staff@bhedu.vn' },
      role: 'staff',
    } as Awaited<ReturnType<typeof getAuthContext>>);
  });

  function buildTeacherSupabaseMock() {
    const chain: Record<string, jest.Mock> = {};
    chain.select = jest.fn().mockReturnValue(chain);
    chain.eq = jest.fn().mockReturnValue(chain);
    chain.is = jest.fn().mockReturnValue(chain);
    chain.or = jest.fn().mockReturnValue(chain);
    chain.order = jest.fn().mockReturnValue(chain);
    chain.range = jest.fn().mockResolvedValue({ data: [], error: null });

    const client = {
      from: jest.fn().mockReturnValue(chain),
    } as unknown as SupabaseClient;

    return { client, chain };
  }

  it('sanitizes .or() search input and clamps limit to 500 in TeacherService.getTeachers', async () => {
    const { client, chain } = buildTeacherSupabaseMock();
    const service = new TeacherService(client);

    await service.getTeachers({
      search: 'Minh,is_active.eq.true)',
      page: 2,
      limit: 999,
    });

    expect(chain.or).toHaveBeenCalledWith(
      'full_name.ilike.%Minh is active eq true%,email.ilike.%Minh is active eq true%,teacher_code.ilike.%Minh is active eq true%,phone.ilike.%Minh is active eq true%'
    );
    expect(chain.range).toHaveBeenCalledWith(500, 999);
  });

  it('clamps GET /api/teachers and GET /api/tutors pagination bounds', async () => {
    const teachersSpy = jest.spyOn(TeacherService.prototype, 'getTeachers').mockResolvedValue([]);
    const tutorsSpy = jest.spyOn(TeacherService.prototype, 'getTutors').mockResolvedValue([]);

    const teachersReq = new Request('http://localhost/api/teachers?page=2&limit=9999') as any;
    teachersReq.nextUrl = new URL(teachersReq.url);
    const tutorsReq = new Request('http://localhost/api/tutors?limit=1000') as any;
    tutorsReq.nextUrl = new URL(tutorsReq.url);

    const teachersRes = await getTeachersRoute(teachersReq, { params: Promise.resolve({}) } as any);
    const tutorsRes = await getTutorsRoute(tutorsReq, { params: Promise.resolve({}) } as any);

    expect(teachersRes.status).toBe(200);
    expect(teachersSpy).toHaveBeenCalledWith({
      search: undefined,
      department: undefined,
      page: 2,
      limit: 500,
    });

    expect(tutorsRes.status).toBe(200);
    expect(tutorsSpy).toHaveBeenCalledWith({
      search: undefined,
      page: 1,
      limit: 500,
    });

    teachersSpy.mockRestore();
    tutorsSpy.mockRestore();
  });
});
