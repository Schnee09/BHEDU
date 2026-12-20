'use client';

import {
  createContext,
  useCallback,
  useContext,
  ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { supabase } from '@/lib/supabase/client';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import type { UserRole } from '@/lib/auth/core';

export type Profile = {
  id: string;
  user_id: string;
  full_name: string | null;
  first_name: string | null;
  last_name: string | null;
  role: UserRole;
  photo_url?: string | null;
  avatar_url?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  date_of_birth?: string | null;
  personal_email?: string | null;
  created_at?: string;
};

interface ProfileContextType {
  profile: Profile | null;
  loading: boolean;
  refreshProfile: () => Promise<void>;
}

const ProfileContext = createContext<ProfileContextType>({
  profile: null,
  loading: true,
  refreshProfile: async () => {},
});

interface FetchProfileOptions {
  force?: boolean;
  session?: Session | null;
}

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const mountedRef = useRef(true);
  const inFlightPromiseRef = useRef<Promise<void> | null>(null);
  const loadedUserIdRef = useRef<string | null>(null);
  const profileRef = useRef<Profile | null>(null);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  const fetchProfile = useCallback(async (options?: FetchProfileOptions): Promise<void> => {
    if (!options?.force && inFlightPromiseRef.current) {
      return inFlightPromiseRef.current;
    }

    let requestPromise: Promise<void> | null = null;
    requestPromise = (async () => {
      try {
        const session =
          options?.session !== undefined
            ? options.session
            : (await supabase.auth.getSession()).data.session;

        if (!session?.user) {
          loadedUserIdRef.current = null;
          if (mountedRef.current) {
            profileRef.current = null;
            setProfile(null);
            setLoading(false);
          }
          return;
        }

        const headers: Record<string, string> = {};
        if (session?.access_token) {
          headers['Authorization'] = `Bearer ${session.access_token}`;
        }

        const response = await fetch('/api/profile', {
          headers,
        });

        if (!response.ok) {
          if (response.status === 401) {
            console.log('[ProfileProvider] Unauthorized, clearing session...');
            await supabase.auth.signOut();
            loadedUserIdRef.current = null;
            if (mountedRef.current) {
              profileRef.current = null;
              setProfile(null);
            }
            return;
          }

          let errorData;
          try {
            errorData = await response.json();
          } catch {
            errorData = { message: 'Could not parse error JSON' };
          }

          console.error(
            `[ProfileProvider] Error fetching profile (Status ${response.status}):`,
            errorData
          );
          return;
        }

        const data = await response.json();

        if (data) {
          const photoUrl =
            data.photo_url ||
            session.user.user_metadata?.photo_url ||
            session.user.user_metadata?.avatar_url ||
            null;

          const resolvedProfile: Profile = {
            ...data,
            photo_url: photoUrl,
            avatar_url: photoUrl,
          };
          loadedUserIdRef.current = session.user.id;
          profileRef.current = resolvedProfile;
          if (mountedRef.current) {
            setProfile(resolvedProfile);
          }
        }
      } catch (err) {
        console.error('[ProfileProvider] Unexpected error:', err);
      } finally {
        if (inFlightPromiseRef.current === requestPromise) {
          inFlightPromiseRef.current = null;
        }
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    })();

    inFlightPromiseRef.current = requestPromise;
    return requestPromise;
  }, []);

  const refreshProfile = useCallback(() => fetchProfile({ force: true }), [fetchProfile]);

  useEffect(() => {
    mountedRef.current = true;

    void fetchProfile();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event: AuthChangeEvent, session: Session | null) => {
      if (!mountedRef.current) return;

      if (!session?.user) {
        loadedUserIdRef.current = null;
        profileRef.current = null;
        setProfile(null);
        setLoading(false);
        return;
      }

      if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') {
        if (loadedUserIdRef.current === session.user.id || inFlightPromiseRef.current) {
          return;
        }
        void fetchProfile({ session });
        return;
      }

      if (event === 'SIGNED_IN') {
        if (loadedUserIdRef.current === session.user.id && profileRef.current) {
          return;
        }
        void fetchProfile({ force: true, session });
        return;
      }

      if (event === 'USER_UPDATED') {
        void fetchProfile({ force: true, session });
      }
    });

    return () => {
      mountedRef.current = false;
      subscription.unsubscribe();
    };
  }, [fetchProfile]);

  return (
    <ProfileContext.Provider value={{ profile, loading, refreshProfile }}>
      {children}
    </ProfileContext.Provider>
  );
}

// Hook that uses the context - should only be called within ProfileProvider
export function useProfileContext(): ProfileContextType {
  return useContext(ProfileContext);
}
