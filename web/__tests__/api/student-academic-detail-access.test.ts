/**
 * @jest-environment node
 */
import { GET as getProgress } from '@/app/api/students/[id]/progress/route';
import { GET as getTranscript } from '@/app/api/students/[id]/transcript/route';
import { GET as getGradeHistory } from '@/app/api/students/[id]/grade-history/route';
import { POST as createReportCard } from '@/app/api/students/[id]/report-card/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createClientFromRequest, createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@react-pdf/renderer', () => ({ renderToBuffer: jest.fn() }));
jest.mock('@/components/reports/ReportCardPDF', () => jest.fn());
jest.mock('@/lib/supabase/server', () => ({
  createClientFromRequest: jest.fn(),
  createServiceClient: jest.fn(),
}));

const context = { params: Promise.resolve({ id: 'student-1' }) };

describe('student academic detail access', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      reason: "Forbidden: missing permission 'grades.view'",
      profile: { id: 'staff-1' },
      role: 'staff',
    } as Awaited<ReturnType<typeof getAuthContext>>);
  });

  it.each([
    ['progress', getProgress],
    ['transcript', getTranscript],
  ] as const)('requires grades.view before loading %s data', async (_name, handler) => {
    const response = await handler(new Request('http://localhost/api/students/student-1'), context);

    expect(response.status).toBe(403);
    expect(getAuthContext).toHaveBeenCalledWith(expect.any(Request), 'grades.view');
    expect(createClientFromRequest).not.toHaveBeenCalled();
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it('requires grades.view before loading grade history', async () => {
    const response = await getGradeHistory(
      new Request('http://localhost/api/students/student-1/grade-history') as any,
      context
    );

    expect(response.status).toBe(403);
    expect(getAuthContext).toHaveBeenCalledWith(expect.any(Request), 'grades.view');
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it('requires reports.view before generating a report card', async () => {
    const response = await createReportCard(
      new Request('http://localhost/api/students/student-1/report-card', { method: 'POST' }),
      context
    );

    expect(response.status).toBe(403);
    expect(getAuthContext).toHaveBeenCalledWith(expect.any(Request), 'reports.view');
    expect(createClientFromRequest).not.toHaveBeenCalled();
    expect(createServiceClient).not.toHaveBeenCalled();
  });
});
