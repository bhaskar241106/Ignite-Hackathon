import { useState, type FormEvent } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';

export function LoginScreen() {
  const { signIn, authError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(authError);

  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const portalRole = params?.get('role');
  const portalSigner = params?.get('signer');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    const err = await signIn(email.trim(), password);
    if (err) {
      setErrorMsg(err);
    }
    setSubmitting(false);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center gap-3 border-b border-slate-200 pb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded bg-sky-50 text-sky-600">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-wider text-slate-900">TRINETRA</h1>
            <p className="text-xs text-slate-600">
              Andhra Pradesh State Disaster Command Centre
            </p>
          </div>
        </div>

        {portalRole && (
          <div className="mt-4 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <span className="font-semibold">Portal Clearance Selected:</span> {portalRole}
            {portalSigner ? ` (${portalSigner.slice(0, 10)}…)` : ''} — authenticate with official Supabase credentials below.
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-xs font-medium text-slate-700">
              Official Email
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="officer@ap.gov.in"
              className="mt-1 w-full rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-600 focus:border-sky-300 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-xs font-medium text-slate-700">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-sky-300 focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded border border-rose-500/40 bg-rose-50 px-3 py-2 text-xs text-rose-700"
            >
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            {submitting ? 'Authenticating...' : 'Sign In to Command Centre'}
          </button>
        </form>

        <p className="mt-4 text-center text-[11px] text-slate-500">
          Authorised personnel only. Access is governed by Supabase Auth and PostgreSQL RLS.
        </p>
        <div className="mt-3 text-center">
          <a
            href="/landing/index.html"
            className="text-xs font-medium text-sky-700 underline underline-offset-2 hover:text-sky-900"
          >
            ← View TriNetra Public Portal
          </a>
        </div>
      </div>
    </div>
  );
}
