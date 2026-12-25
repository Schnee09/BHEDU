import { renderHook, waitFor } from '@testing-library/react';
import { usePermissions, clearPermissionsCache } from '@/hooks/usePermissions';
import { useProfile } from '@/hooks/useProfile';

jest.mock('@/hooks/useProfile');

const mockUseProfile = jest.mocked(useProfile);
const mockFetch = jest.fn();

describe('usePermissions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearPermissionsCache();
    global.fetch = mockFetch as unknown as typeof fetch;
  });

  it('grants every permission to a super administrator without fetching overrides', async () => {
    mockUseProfile.mockReturnValue({
      profile: { id: 'admin-1', role: 'super_admin' },
      loading: false,
    } as ReturnType<typeof useProfile>);

    const { result } = renderHook(() => usePermissions());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.can('students.delete')).toBe(true);
    expect(result.current.isAdmin).toBe(true);
    expect(result.current.isOwner).toBe(true);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('gives denials priority over role-level grants', async () => {
    mockUseProfile.mockReturnValue({
      profile: { id: 'teacher-1', role: 'teacher' },
      loading: false,
    } as ReturnType<typeof useProfile>);

    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          granted: ['students.delete'],
          denied: ['students.delete'],
        },
      }),
    });

    const { result } = renderHook(() => usePermissions());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.can('students.delete')).toBe(false);
    expect(result.current.permissions.has('students.delete')).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('loads database role defaults and deduplicates concurrent hook requests', async () => {
    mockUseProfile.mockReturnValue({
      profile: { id: 'staff-1', role: 'staff' },
      loading: false,
    } as ReturnType<typeof useProfile>);

    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          granted: ['students.view', 'finance.view'],
          denied: [],
        },
      }),
    });

    const hookA = renderHook(() => usePermissions());
    const hookB = renderHook(() => usePermissions());

    await waitFor(() => expect(hookA.result.current.loading).toBe(false));
    await waitFor(() => expect(hookB.result.current.loading).toBe(false));

    expect(hookA.result.current.can('students.view')).toBe(true);
    expect(hookA.result.current.can('finance.view')).toBe(true);
    expect(hookB.result.current.permissions.has('students.view')).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
