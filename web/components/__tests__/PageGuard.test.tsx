import { render, screen } from '@testing-library/react';
import PageGuard from '@/components/PageGuard';
import { usePermissions } from '@/hooks/usePermissions';

jest.mock('@/hooks/usePermissions', () => ({
  usePermissions: jest.fn(),
}));

jest.mock('next/navigation', () => ({
  useRouter: () => ({ back: jest.fn() }),
}));

const mockUsePermissions = usePermissions as jest.MockedFunction<typeof usePermissions>;

describe('PageGuard', () => {
  it('honors an explicit denial even for an administrator', () => {
    mockUsePermissions.mockReturnValue({
      loading: false,
      isAdmin: true,
      canAny: () => false,
      canAll: () => false,
    } as unknown as ReturnType<typeof usePermissions>);

    render(
      <PageGuard permissions="students.view">
        <div>Protected content</div>
      </PageGuard>
    );

    expect(screen.queryByText('Protected content')).not.toBeInTheDocument();
    expect(screen.getByText('Truy cập bị từ chối')).toBeInTheDocument();
  });

  it('renders content when the effective permission is granted', () => {
    mockUsePermissions.mockReturnValue({
      loading: false,
      isAdmin: false,
      canAny: () => true,
      canAll: () => true,
    } as unknown as ReturnType<typeof usePermissions>);

    render(
      <PageGuard permissions="students.view">
        <div>Protected content</div>
      </PageGuard>
    );

    expect(screen.getByText('Protected content')).toBeInTheDocument();
  });
});
