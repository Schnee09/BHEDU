import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProfileProvider, useProfileContext } from '../ProfileContext';
import { supabase } from '@/lib/supabase/client';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';

let authCallback: ((event: AuthChangeEvent, session: Session | null) => void) | null = null;
const mockUnsubscribe = jest.fn();

jest.mock('@/lib/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: jest.fn(),
      onAuthStateChange: jest.fn(),
      signOut: jest.fn(),
    },
  },
}));

const mockSession = {
  access_token: 'token-123',
  user: {
    id: 'user-1',
    user_metadata: {},
  },
} as unknown as Session;

function TestConsumer() {
  const { profile, loading, refreshProfile } = useProfileContext();
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="name">{profile?.full_name || 'none'}</span>
      <button onClick={() => void refreshProfile()}>Refresh</button>
    </div>
  );
}

describe('ProfileProvider deduplication', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    authCallback = null;
    jest.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: mockSession },
      error: null,
    } as Awaited<ReturnType<typeof supabase.auth.getSession>>);
    jest
      .mocked(supabase.auth.onAuthStateChange)
      .mockImplementation((cb: (event: AuthChangeEvent, session: Session | null) => void) => {
        authCallback = cb;
        return {
          data: { subscription: { unsubscribe: mockUnsubscribe } },
        } as ReturnType<typeof supabase.auth.onAuthStateChange>;
      });
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        id: 'user-1',
        user_id: 'user-1',
        full_name: 'Nguyễn Văn A',
        first_name: 'A',
        last_name: 'Nguyễn Văn',
        role: 'owner',
      }),
    } as Response);
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('calls /api/profile once when mount and synchronous INITIAL_SESSION overlap', async () => {
    jest
      .mocked(supabase.auth.onAuthStateChange)
      .mockImplementation((cb: (event: AuthChangeEvent, session: Session | null) => void) => {
        authCallback = cb;
        cb('INITIAL_SESSION', mockSession);
        return {
          data: { subscription: { unsubscribe: mockUnsubscribe } },
        } as ReturnType<typeof supabase.auth.onAuthStateChange>;
      });

    render(
      <ProfileProvider>
        <TestConsumer />
      </ProfileProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('name')).toHaveTextContent('Nguyễn Văn A');
    });

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch).toHaveBeenCalledWith('/api/profile', {
      headers: { Authorization: 'Bearer token-123' },
    });
  });

  it('ignores delayed INITIAL_SESSION for the already loaded user', async () => {
    render(
      <ProfileProvider>
        <TestConsumer />
      </ProfileProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('name')).toHaveTextContent('Nguyễn Văn A');
    });

    expect(global.fetch).toHaveBeenCalledTimes(1);

    await act(async () => {
      authCallback?.('INITIAL_SESSION', mockSession);
    });

    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('fetches again when refreshProfile is called explicitly', async () => {
    render(
      <ProfileProvider>
        <TestConsumer />
      </ProfileProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('name')).toHaveTextContent('Nguyễn Văn A');
    });
    expect(global.fetch).toHaveBeenCalledTimes(1);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    });

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });
  });

  it('clears profile on SIGNED_OUT without fetching /api/profile', async () => {
    render(
      <ProfileProvider>
        <TestConsumer />
      </ProfileProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('name')).toHaveTextContent('Nguyễn Văn A');
    });
    expect(global.fetch).toHaveBeenCalledTimes(1);

    await act(async () => {
      authCallback?.('SIGNED_OUT', null);
    });

    expect(screen.getByTestId('name')).toHaveTextContent('none');
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});
