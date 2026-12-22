import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getPublicSupabaseConfig } from '@trinetra/configuration';
import {
  createTrinetraSupabaseClient,
  TrinetraApiClient,
  type AuthenticatedUserContext,
} from '@trinetra/api-client';
import type { SelfRegisterRoleCode } from '../utils/attestationAuth';

export type AuthStatus = 'loading' | 'unauthenticated' | 'authenticated' | 'config_error';

export interface AttestationWordAnswer {
  index: number;
  word: string;
}

interface AuthContextValue {
  status: AuthStatus;
  user: AuthenticatedUserContext | null;
  apiClient: TrinetraApiClient | null;
  authError: string | null;
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ error: string | null; needsConfirmation?: boolean }>;
  registerWithAttestation: (
    username: string,
    role: SelfRegisterRoleCode,
    words: string[],
  ) => Promise<string | null>;
  signInWithAttestation: (
    username: string,
    answers: AttestationWordAnswer[],
  ) => Promise<string | null>;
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

  const signUp = async (
    email: string,
    password: string,
    fullName: string,
  ): Promise<{ error: string | null; needsConfirmation?: boolean }> => {
    if (!clientBundle.api) return { error: 'Backend client not configured' };
    const res = await clientBundle.api.signUpWithPassword(email, password, fullName);
    if (!res.ok) {
      return { error: res.error.message };
    }
    if (!res.data.sessionCreated) {
      return { error: null, needsConfirmation: true };
    }
    const ctxRes = await clientBundle.api.getCurrentUserContext();
    if (ctxRes.ok) {
      setUser(ctxRes.data);
      setStatus('authenticated');
      return { error: null, needsConfirmation: false };
    }
    return { error: ctxRes.error.message };
  };

  const applyServerSession = async (session: {
    access_token: string;
    refresh_token: string;
  }): Promise<string | null> => {
    if (!clientBundle.supabase || !clientBundle.api) return 'Backend client not configured';
    const { error: sessErr } = await clientBundle.supabase.auth.setSession(session);
    if (sessErr) return sessErr.message;
    const ctxRes = await clientBundle.api.getCurrentUserContext();
    if (ctxRes.ok) {
      setUser(ctxRes.data);
      setStatus('authenticated');
      return null;
    }
    return ctxRes.error.message;
  };

  const registerWithAttestation = async (
    username: string,
    role: SelfRegisterRoleCode,
    words: string[],
  ): Promise<string | null> => {
    if (!clientBundle.api) return 'Backend client not configured';
    const registerRes = await fetch('/api/auth/attestation-register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: username.trim(),
        role,
        words: words.map((w) => w.trim().toLowerCase()),
      }),
    });

    const payload = (await registerRes.json().catch(() => ({}))) as {
      error?: string;
      session?: { access_token: string; refresh_token: string };
    };
    if (!registerRes.ok || !payload.session) {
      return payload.error ?? 'Could not create attestation account.';
    }

    return applyServerSession(payload.session);
  };

  const signInWithAttestation = async (
    username: string,
    answers: AttestationWordAnswer[],
  ): Promise<string | null> => {
    if (!clientBundle.api) return 'Backend client not configured';
    const res = await fetch('/api/auth/attestation-signin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: username.trim(),
        answers: answers.map((a) => ({
          index: a.index,
          word: a.word.trim().toLowerCase(),
        })),
      }),
    });

    const payload = (await res.json().catch(() => ({}))) as {
      error?: string;
      session?: { access_token: string; refresh_token: string };
    };
    if (!res.ok || !payload.session) {
      return payload.error ?? 'Verification failed. Check your username and requested key words.';
    }

    return applyServerSession(payload.session);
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
        signUp,
        registerWithAttestation,
        signInWithAttestation,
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
