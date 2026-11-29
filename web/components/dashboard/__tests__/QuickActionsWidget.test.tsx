import { render, screen } from '@testing-library/react';
import { QuickActionsWidget } from '@/components/dashboard/QuickActionsWidget';
import { usePermissions } from '@/hooks/usePermissions';
import type { PermissionCode } from '@/lib/auth/core';

jest.mock('@/hooks/usePermissions', () => ({
  usePermissions: jest.fn(),
}));

const mockUsePermissions = usePermissions as jest.MockedFunction<typeof usePermissions>;

describe('QuickActionsWidget', () => {
  it('only shows administrator actions allowed by effective permissions', () => {
    mockUsePermissions.mockReturnValue({
      can: (permission: PermissionCode) =>
        permission === 'students.view' || permission === 'classes.view',
    } as unknown as ReturnType<typeof usePermissions>);

    render(<QuickActionsWidget isAdmin isTeacher={false} isStudent={false} />);

    expect(screen.getByText('Học sinh')).toBeInTheDocument();
    expect(screen.getByText('Lớp học')).toBeInTheDocument();
    expect(screen.queryByText('Giáo viên')).not.toBeInTheDocument();
    expect(screen.queryByText('Cài đặt')).not.toBeInTheDocument();
  });

  it('keeps permission-free profile access for students', () => {
    mockUsePermissions.mockReturnValue({
      can: () => false,
    } as unknown as ReturnType<typeof usePermissions>);

    render(<QuickActionsWidget isAdmin={false} isTeacher={false} isStudent />);

    expect(screen.getByText('Hồ sơ')).toBeInTheDocument();
    expect(screen.queryByText('Kết quả học tập')).not.toBeInTheDocument();
    expect(screen.queryByText('Điểm danh')).not.toBeInTheDocument();
    expect(screen.queryByText('Thời khóa biểu')).not.toBeInTheDocument();
  });

  it('hides a transcript action when one required permission is missing', () => {
    mockUsePermissions.mockReturnValue({
      can: (permission: PermissionCode) =>
        permission === 'reports.view' || permission === 'grades.view',
    } as unknown as ReturnType<typeof usePermissions>);

    render(<QuickActionsWidget isAdmin={false} isTeacher={false} isStudent />);

    expect(screen.queryByText('Kết quả học tập')).not.toBeInTheDocument();
  });
});
