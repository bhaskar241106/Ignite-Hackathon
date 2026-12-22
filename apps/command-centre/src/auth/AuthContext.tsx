import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getPublicSupabaseConfig } from '@trinetra/configuration';
import {
  createTrinetraSupabaseClient,
  TrinetraApiClient,
  type AuthenticatedUserContext,
} from '@trinetra/api-client';

export type AuthStatus = 'loading' | 'unauthenticated' | 'authenticated' | 'config_error';

interface AuthContextValue {
  status: AuthStatus;
  user: AuthenticatedUserContext | null;
  apiClient: TrinetraApiClient | null;
  authError: string | null;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthenticatedUserContext | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const clientBundle = useMemo(() => {
    try {
      const cfg = getPublicSupabaseConfig(import.meta.env);
      const supabase = createTrinetraSupabaseClient(cfg);
      return { supabase, api: new TrinetraApiClient(supabase), error: null as string | null };
    } catch (err) {
      return {
        supabase: null,
        api: null,
        error: err instanceof Error ? err.message : 'Supabase configuration missing',
      };
    }
  }, []);

  useEffect(() => {
    if (!clientBundle.supabase || !clientBundle.api) {
      setStatus('config_error');
      setAuthError(clientBundle.error);
      return;
    }

    let mounted = true;
    const { supabase, api } = clientBundle;

    const loadSession = async () => {
      try {
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Session check timed out')), 6000),
        );
        const { data, error } = await Promise.race([
          supabase.auth.getSession(),
          timeoutPromise,
        ]);
        if (!mounted) return;
        if (error || !data.session) {
          setUser(null);
          setStatus('unauthenticated');
          return;
        }
        const ctxRes = await Promise.race([
          api.getCurrentUserContext(),
          timeoutPromise,
        ]);
        if (!mounted) return;
        if (ctxRes.ok) {
          setUser(ctxRes.data);
          setStatus('authenticated');
        } else {
          setUser(null);
          setStatus('unauthenticated');
        }
      } catch {
        if (!mounted) return;
        setUser(null);
        setStatus('unauthenticated');
      }
    };

    void loadSession();

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'INITIAL_SESSION') return;
      if (event === 'SIGNED_OUT' || !session) {
        setUser(null);
        setStatus('unauthenticated');
        return;
      }
      void loadSession();
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [clientBundle]);

  const signIn = async (email: string, password: string): Promise<string | null> => {
    if (!clientBundle.api) return 'Backend client not configured';
    const res = await clientBundle.api.signInWithPassword(email, password);
    if (!res.ok) {
      return res.error.message;
    }
    const ctxRes = await clientBundle.api.getCurrentUserContext();
    if (ctxRes.ok) {
      setUser(ctxRes.data);
      setStatus('authenticated');
      return null;
    }
    return ctxRes.error.message;
  };

  const signOut = async () => {
    if (clientBundle.api) {
      await clientBundle.api.signOut();
    }
    setUser(null);
    setStatus('unauthenticated');
  };

  return (
    <AuthContext.Provider
      value={{
        status,
        user,
        apiClient: clientBundle.api,
        authError,
        signIn,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
