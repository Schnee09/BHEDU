import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import MobileBottomNav from '@/components/MobileBottomNav';
import { resetSidebarBadgesStore } from '@/hooks/useSidebarBadges';
import '@testing-library/jest-dom';

let mockProfile: { full_name: string; email: string; role: string } = {
  full_name: 'Admin User',
  email: 'admin@bhedu.vn',
  role: 'admin',
};
let mockAllowedPermissions = new Set<string>(['finance.view', 'students.view', 'classes.manage']);
const mockSetTheme = jest.fn();

jest.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock('@/hooks/useProfile', () => ({
  useProfile: () => ({ profile: mockProfile, loading: false }),
}));

jest.mock('@/hooks/usePermissions', () => ({
  usePermissions: () => ({
    can: (perm: string) => mockAllowedPermissions.has(perm),
  }),
}));

jest.mock('@/contexts/CustomizationContext', () => ({
  useCustomization: () => ({
    theme: 'light',
    setTheme: mockSetTheme,
  }),
}));

jest.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: { signOut: jest.fn(async () => ({ error: null })) },
  }),
}));

jest.mock('@/lib/api/client', () => ({
  apiFetch: jest.fn(async () => ({
    ok: false,
    json: async () => ({ success: false }),
  })),
}));

describe('MobileBottomNav', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetSidebarBadgesStore();
    mockProfile = { full_name: 'Admin User', email: 'admin@bhedu.vn', role: 'admin' };
    mockAllowedPermissions = new Set(['finance.view', 'students.view', 'classes.manage']);
  });

  it('shows Finance shortcut in bottom nav for admins with finance.view', () => {
    const { container } = render(<MobileBottomNav />);
    const nav = container.querySelector('nav');

    expect(nav?.querySelector('a[href="/dashboard/admin/finance"]')).toBeInTheDocument();
    expect(nav).toHaveTextContent('Tài chính');
  });

  it('shows teacher class, attendance mark, and grade entry shortcuts for teachers', () => {
    mockProfile = { full_name: 'Cô Dung', email: 'dungc@teacher.bhedu.vn', role: 'teacher' };
    mockAllowedPermissions = new Set(['classes.view', 'attendance.mark', 'grades.entry']);

    const { container } = render(<MobileBottomNav />);
    const nav = container.querySelector('nav');

    expect(nav?.querySelector('a[href="/dashboard/teacher/classes"]')).toBeInTheDocument();
    expect(nav?.querySelector('a[href="/dashboard/attendance/mark"]')).toBeInTheDocument();
    expect(nav?.querySelector('a[href="/dashboard/grades/entry"]')).toBeInTheDocument();
    expect(nav).toHaveTextContent('Lớp dạy');
    expect(nav).toHaveTextContent('Nhập điểm');
  });

  it('uses Vietnamese label for system theme and closes More sheet on Escape', () => {
    const { container } = render(<MobileBottomNav />);

    const moreButton = screen.getByRole('button', { name: 'Xem thêm dịch vụ' });
    expect(moreButton).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(moreButton);
    expect(moreButton).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Hệ thống')).toBeInTheDocument();
    expect(screen.queryByText('Auto')).not.toBeInTheDocument();

    const sheet = container.querySelector('[aria-hidden="false"]');
    expect(sheet).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(moreButton).toHaveAttribute('aria-expanded', 'false');
    expect(sheet).toHaveAttribute('aria-hidden', 'true');
  });
});
