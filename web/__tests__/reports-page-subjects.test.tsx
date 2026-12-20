import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import ReportsPage from '@/app/dashboard/reports/page';
import { apiFetch } from '@/lib/api/client';
import { useFetch } from '@/hooks';

jest.mock('@/components/PageGuard', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('@/lib/api/client', () => ({
  apiFetch: jest.fn(),
}));

jest.mock('@/hooks', () => ({
  useFetch: jest.fn(),
  useToast: () => ({
    toasts: [],
    removeToast: jest.fn(),
    success: jest.fn(),
    error: jest.fn(),
    warning: jest.fn(),
  }),
}));

describe('ReportsPage subjects migration', () => {
  beforeEach(() => {
    jest.clearAllMocks();

    jest.mocked(apiFetch).mockResolvedValue({
      ok: true,
      json: async () => ({ data: [{ id: 'year-1', name: '2026-2027' }] }),
    } as Response);

    jest.mocked(useFetch).mockImplementation((url: string | null) => {
      if (url === '/api/students?limit=1') {
        return {
          data: {
            students: [],
            total: 467,
            statistics: { total_students: 467, active_students: 467, inactive_students: 0 },
          },
          loading: false,
          error: null,
          refetch: jest.fn(),
          setData: jest.fn(),
        };
      }
      if (url === '/api/classes?limit=100') {
        return {
          data: {
            classes: [{ id: 'c1', name: 'Toán 9A' }],
            total: 58,
            pagination: { total: 58 },
          },
          loading: false,
          error: null,
          refetch: jest.fn(),
          setData: jest.fn(),
        };
      }
      if (url === '/api/subjects') {
        return {
          data: {
            subjects: [
              { id: 'sub-math', name: 'Toán', is_active: true },
              { id: 'sub-eng', name: 'Tiếng Anh', is_active: false },
            ],
          },
          loading: false,
          error: null,
          refetch: jest.fn(),
          setData: jest.fn(),
        };
      }
      return {
        data: null,
        loading: false,
        error: null,
        refetch: jest.fn(),
        setData: jest.fn(),
      };
    });
  });

  it('uses /api/subjects and /api/classes?limit=100 without calling retired /api/admin/courses', async () => {
    render(<ReportsPage />);

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith('/api/admin/academic-years');
    });

    const fetchUrls = jest.mocked(useFetch).mock.calls.map(([url]) => url);
    const apiFetchUrls = jest.mocked(apiFetch).mock.calls.map(([url]) => String(url));

    expect(fetchUrls).toContain('/api/subjects');
    expect(fetchUrls).toContain('/api/classes?limit=100');
    expect(fetchUrls).not.toContain('/api/admin/courses');
    expect(apiFetchUrls).not.toContain('/api/admin/courses');

    expect(screen.getByRole('option', { name: 'Toán' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Tiếng Anh' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Toán 9A' })).toBeInTheDocument();
    expect(screen.getByText('58')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
  });
});
