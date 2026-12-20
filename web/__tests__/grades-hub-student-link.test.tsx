import React from 'react';
import { render, screen } from '@testing-library/react';
import GradesPageModern from '@/app/dashboard/grades/page';
import { useProfile } from '@/hooks/useProfile';
import { usePermissions } from '@/hooks/usePermissions';

jest.mock('@/hooks/useProfile', () => ({ useProfile: jest.fn() }));
jest.mock('@/hooks/usePermissions', () => ({ usePermissions: jest.fn() }));
jest.mock('@/lib/api/client', () => ({
  getGrades: jest.fn().mockResolvedValue({ data: [] }),
  getClasses: jest.fn().mockResolvedValue({ data: [] }),
}));

describe('Grades hub student transcript link', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('routes students directly to their personal transcript page', () => {
    jest.mocked(useProfile).mockReturnValue({
      profile: { id: 'student-123', full_name: 'Học sinh A' },
      loading: false,
    } as never);
    jest.mocked(usePermissions).mockReturnValue({
      isStudent: true,
      can: (permission: string) => ['classes.view', 'grades.view'].includes(permission),
    } as never);

    render(<GradesPageModern />);

    const link = screen.getByRole('link', { name: /Bảng điểm của tôi/i });
    expect(link).toHaveAttribute('href', '/dashboard/students/student-123/transcript');
  });

  it('keeps the shared transcripts route for teachers and admins', () => {
    jest.mocked(useProfile).mockReturnValue({
      profile: { id: 'teacher-1', full_name: 'Cô Nguyệt' },
      loading: false,
    } as never);
    jest.mocked(usePermissions).mockReturnValue({
      isStudent: false,
      can: (permission: string) => ['classes.view', 'grades.view'].includes(permission),
    } as never);

    render(<GradesPageModern />);

    const link = screen.getByRole('link', { name: /Phiếu kết quả học tập/i });
    expect(link).toHaveAttribute('href', '/dashboard/grades/transcripts');
  });
});
