import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createTrinetraSupabaseClient,
  TrinetraApiClient,
  type AuthenticatedUserContext,
} from '@trinetra/api-client';
import { SupabaseFieldRepository, type FieldDataRepository } from '../repositories/FieldRepository';

export type MobileAuthStatus = 'loading' | 'unauthenticated' | 'authenticated' | 'config_error';

interface MobileAuthContextValue {
  status: MobileAuthStatus;
  user: AuthenticatedUserContext | null;
  repository: FieldDataRepository | null;
  authError: string | null;
  canSubmitFieldReports: boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
}

const MobileAuthContext = createContext<MobileAuthContextValue | null>(null);

export function MobileAuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<MobileAuthStatus>('loading');
  const [user, setUser] = useState<AuthenticatedUserContext | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const bundle = useMemo(() => {
    const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
    const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
    if (!url || !anonKey) {
      return {
        supabase: null,
        api: null,
        repo: null,
        error: 'Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY',
      };
    }

    const supabase = createTrinetraSupabaseClient({ url, anonKey }, AsyncStorage);
    const api = new TrinetraApiClient(supabase);
    const repo = new SupabaseFieldRepository(api);
    return { supabase, api, repo, error: null as string | null };
  }, []);

  useEffect(() => {
    if (!bundle.supabase || !bundle.api) {
      setStatus('config_error');
      setAuthError(bundle.error);
      return;
    }

    let mounted = true;
    const { supabase, api } = bundle;

    const restore = async () => {
      const { data, error } = await supabase.auth.getSession();
      if (!mounted) return;
      if (error || !data.session) {
        setUser(null);
        setStatus('unauthenticated');
        return;
      }
      const ctxRes = await api.getCurrentUserContext();
      if (!mounted) return;
      if (ctxRes.ok) {
        setUser(ctxRes.data);
        setStatus('authenticated');
      } else {
        setUser(null);
        setStatus('unauthenticated');
      }
    };

    void restore();
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'SIGNED_OUT' || !session) {
        setUser(null);
        setStatus('unauthenticated');
      } else {
        void restore();
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [bundle]);

  const signIn = async (email: string, password: string): Promise<string | null> => {
    if (!bundle.api) return 'Mobile backend client not configured';
    const res = await bundle.api.signInWithPassword(email.trim(), password);
    if (!res.ok) return res.error.message;

    const ctxRes = await bundle.api.getCurrentUserContext();
    if (ctxRes.ok) {
      setUser(ctxRes.data);
      setStatus('authenticated');
      return null;
    }
    return ctxRes.error.message;
  };

  const signOut = async () => {
    if (bundle.api) await bundle.api.signOut();
    setUser(null);
    setStatus('unauthenticated');
  };

  const canSubmitFieldReports = Boolean(
    user && ['field_officer', 'command_operator', 'state_admin'].includes(user.primaryRole),
  );

  return (
    <MobileAuthContext.Provider
      value={{
        status,
        user,
        repository: bundle.repo,
        authError,
        canSubmitFieldReports,
        signIn,
        signOut,
      }}
    >
      {children}
    </MobileAuthContext.Provider>
  );
}

export function useMobileAuth(): MobileAuthContextValue {
  const ctx = useContext(MobileAuthContext);
  if (!ctx) throw new Error('useMobileAuth must be used inside MobileAuthProvider');
  return ctx;
}
