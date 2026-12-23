import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { useSidebarBadges, resetSidebarBadgesStore } from '@/hooks/useSidebarBadges';
import { apiFetch } from '@/lib/api/client';
import '@testing-library/jest-dom';

jest.mock('@/lib/api/client', () => ({
  apiFetch: jest.fn(),
}));

function Consumer({ testId }: { testId: string }) {
  const counts = useSidebarBadges(true);
  return (
    <div data-testid={testId}>
      {counts.notifications ?? 0}:{counts.pendingParentLinks ?? 0}
    </div>
  );
}

function DisabledConsumer() {
  const counts = useSidebarBadges(false);
  return <div data-testid="disabled">{counts.notifications ?? 0}</div>;
}

describe('useSidebarBadges', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetSidebarBadgesStore();
  });

  afterEach(() => {
    resetSidebarBadgesStore();
  });

  it('deduplicates concurrent requests across multiple nav consumers', async () => {
    jest.mocked(apiFetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        counts: { notifications: 3, pendingParentLinks: 2 },
      }),
    } as Response);

    render(
      <>
        <Consumer testId="desktop" />
        <Consumer testId="mobile" />
      </>
    );

    await waitFor(() => {
      expect(screen.getByTestId('desktop')).toHaveTextContent('3:2');
      expect(screen.getByTestId('mobile')).toHaveTextContent('3:2');
    });

    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(apiFetch).toHaveBeenCalledWith('/api/sidebar/badge-counts');
  });

  it('does not fetch when disabled', () => {
    render(<DisabledConsumer />);
    expect(screen.getByTestId('disabled')).toHaveTextContent('0');
    expect(apiFetch).not.toHaveBeenCalled();
  });
});
