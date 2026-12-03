/**
 * @jest-environment node
 */
import { GET as getAttendanceReport } from '@/app/api/reports/attendance/route';
import { GET as getStudentReport } from '@/app/api/reports/students/route';
import { getAuthContext } from '@/lib/auth/guard';
import { resolveServerPermission } from '@/lib/auth/permissionResolver';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/auth/permissionResolver', () => ({ resolveServerPermission: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({
  createServiceClient: jest.fn(() => ({ from: jest.fn() })),
}));

const getAttendanceData = jest.fn();
const getStudentsForExport = jest.fn();
jest.mock('@/lib/repositories/ReportsRepository', () => ({
  ReportsRepository: jest.fn().mockImplementation(() => ({
    getAttendanceReport: getAttendanceData,
    getStudentsForExport,
  })),
}));

function request(path: string) {
  const value: any = new Request(`http://localhost${path}`);
  value.nextUrl = new URL(value.url);
  return value;
}

describe('report query limits', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    getAttendanceData.mockResolvedValue({ data: [] });
  });

  it.each([
    ['invalid', 5000],
    ['999999', 10000],
    ['1', 100],
  ])('normalizes attendance limit %s to %i', async (requestedLimit, expectedLimit) => {
    const response = await getAttendanceReport(
      request(`/api/reports/attendance?limit=${requestedLimit}`),
      { params: Promise.resolve({}) } as any
    );

    expect(response.status).toBe(200);
    expect(getAttendanceData).toHaveBeenCalledWith(
      expect.objectContaining({ limit: expectedLimit })
    );
  });

  it('normalizes malformed student export limits', async () => {
    jest.mocked(resolveServerPermission).mockResolvedValue(true);
    getStudentsForExport.mockResolvedValue([]);

    const response = await getStudentReport(
      request('/api/reports/students?format=csv&limit=invalid'),
      { params: Promise.resolve({}) } as any
    );

    expect(response.status).toBe(200);
    expect(getStudentsForExport).toHaveBeenCalledWith(5000);
  });
});
