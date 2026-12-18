import React from 'react';
import { render, screen, act } from '@testing-library/react';
import Empty from '@/components/ui/empty';
import { LoadingState } from '@/components/ui';
import { Skeleton } from '@/components/ui/skeleton';
import { AdminTable } from '@/app/dashboard/admin/_components/AdminTable';
import { useAdminData } from '@/app/dashboard/admin/_hooks/useAdminData';
import { useAdminForm } from '@/app/dashboard/admin/_hooks/useAdminForm';
import { apiFetch } from '@/lib/api/client';

jest.mock('@/lib/api/client', () => ({
  apiFetch: jest.fn(),
}));

describe('Localized UI default states and admin hooks', () => {
  it('renders Vietnamese default messages for Empty, LoadingState, and Skeleton', () => {
    render(
      <div>
        <Empty />
        <LoadingState />
        <Skeleton />
      </div>
    );

    expect(screen.getByText('Không có dữ liệu')).toBeInTheDocument();
    expect(screen.getByText('Đang tải...')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Đang tải...' })).toBeInTheDocument();
  });

  it('uses Vietnamese fallback error message in useAdminData when a non-Error value rejects', async () => {
    jest.mocked(apiFetch).mockRejectedValueOnce('network down');

    let latestError: string | null = null;
    let triggerFetch: () => Promise<void> = async () => {};

    function TestHarness() {
      const { error, refetch } = useAdminData('/api/admin/settings');
      latestError = error;
      triggerFetch = refetch;
      return <span>{error || 'ok'}</span>;
    }

    render(<TestHarness />);
    await act(async () => {
      await triggerFetch();
    });

    expect(latestError).toBe('Không thể tải dữ liệu');
  });

  it('uses Vietnamese fallback error message in useAdminForm when a non-Error value rejects', async () => {
    const onError = jest.fn();
    let triggerSubmit: ((e: React.FormEvent) => Promise<unknown>) | undefined;

    function TestHarness() {
      const { handleSubmit } = useAdminForm({ name: '' }, { onError });
      React.useEffect(() => {
        void handleSubmit(async () => {
          throw 'bad payload';
        }).then((fn) => {
          triggerSubmit = fn;
        });
      }, [handleSubmit]);
      return null;
    }

    render(<TestHarness />);
    await act(async () => {
      await Promise.resolve();
    });

    await expect(
      act(async () => {
        await triggerSubmit?.({ preventDefault: jest.fn() } as unknown as React.FormEvent);
      })
    ).rejects.toBe('bad payload');

    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Không thể gửi biểu mẫu' })
    );
  });

  it('renders AdminTable with horizontal overflow container and Vietnamese actions/empty/loading states', () => {
    const { container, rerender } = render(
      <AdminTable
        data={[]}
        columns={[{ key: 'name', label: 'Tên' }]}
        loading
        onEdit={jest.fn()}
        onDelete={jest.fn()}
      />
    );

    expect(container.firstChild).toHaveClass('overflow-x-auto');
    expect(screen.getByRole('status', { name: 'Đang tải dữ liệu' })).toBeInTheDocument();
    expect(screen.getByText('Không có dữ liệu')).toBeInTheDocument();
    expect(screen.getByText('Thao tác')).toBeInTheDocument();

    rerender(
      <AdminTable
        data={[{ id: '1', name: 'Lớp 10A' }]}
        columns={[{ key: 'name', label: 'Tên' }]}
        onEdit={jest.fn()}
        onDelete={jest.fn()}
      />
    );

    expect(screen.getByRole('button', { name: 'Sửa' })).toHaveAttribute('type', 'button');
    expect(screen.getByRole('button', { name: 'Xóa' })).toHaveAttribute('type', 'button');
  });
});
