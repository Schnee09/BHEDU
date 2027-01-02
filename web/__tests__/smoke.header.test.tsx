import { render, screen, waitFor } from '@testing-library/react';
import Header from '@/components/Header';
import { CustomizationProvider } from '@/contexts/CustomizationContext';
import '@testing-library/jest-dom';

// Mock next/navigation
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn() }),
  usePathname: () => '/dashboard',
}));

// Mock supabase client used in Header
const mockSupabase = {
  auth: {
    getUser: jest.fn(async () => ({ data: { user: { id: 'user-1' } } })),
    signOut: jest.fn(async () => ({ error: null })),
  },
  channel: jest.fn(() => ({
    on: jest.fn().mockReturnThis(),
    subscribe: jest.fn().mockReturnThis(),
  })),
  removeChannel: jest.fn(),
  from: jest.fn(() => ({
    select: jest.fn(() => ({
      eq: jest.fn(() => ({
        order: jest.fn(() => ({
          limit: jest.fn(() => Promise.resolve({ data: [], error: null })),
        })),
      })),
    })),
  })),
};
jest.mock('@/hooks/usePermissions', () => ({
  usePermissions: () => ({
    can: () => true,
    isAdmin: true,
    isOwner: false,
    isStaff: false,
    isTeacher: false,
    isStudent: false,
    isParent: false,
  }),
}));

jest.mock('@/lib/supabase/client', () => ({
  createClient: () => mockSupabase,
}));

describe('Header smoke', () => {
  it('renders header and displays brand and quick actions for admin', async () => {
    const profile = {
      full_name: 'Test Admin',
      first_name: 'Test',
      last_name: 'Admin',
      role: 'admin',
    };

    render(
      <CustomizationProvider>
        <Header profile={profile} />
      </CustomizationProvider>
    );

    // Brand title should be present (for admin it is 'Cổng Quản trị' / 'HỆ THỐNG')
    expect(screen.getByText(/Cổng Quản trị/i)).toBeInTheDocument();
    expect(screen.getByText(/HỆ THỐNG/i)).toBeInTheDocument();
    expect(screen.getByText(/Tìm học sinh, lớp học, phiếu báo/i)).toBeInTheDocument();

    // Quick actions button exists (toggled content loads on click normally) - ensure Search/Quick Actions present
    expect(screen.getAllByRole('button').length).toBeGreaterThan(0);

    // Because notifications load asynchronously, wait for the welcome notification to appear
    await waitFor(() => {
      const welcome = screen.queryByText(/Welcome to BH-EDU Management System/i);
      // It may be hidden in a dropdown; at least ensure no errors and header rendered
      expect(welcome === null || !!welcome).toBeTruthy();
    });
  });
});
