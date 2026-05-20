'use client';
import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

const ADMIN_EMAIL = 'zn4.editz@gmail.com';
const ADMIN_PASSWORD = 'admin@safwan';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const router = useRouter();

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    setDemoMode(process.env.NEXT_PUBLIC_DEMO_MODE === 'true');
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErr(null);

    if (demoMode) {
      if (email !== ADMIN_EMAIL || password !== ADMIN_PASSWORD) {
        setErr('Access denied. Only the master administrator can enter.');
        setLoading(false);
        return;
      }
      document.cookie = 'admin_auth=true; path=/; max-age=86400; SameSite=Lax';
      router.push('/dashboard');
      router.refresh();
      return;
    }

    try {
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      if (!supabaseUrl || !supabaseUrl.startsWith('http')) {
        setErr('Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL in .env.local');
        setLoading(false);
        return;
      }

      const { createBrowserClient } = await import('@supabase/ssr');
      const supabase = createBrowserClient(
        supabaseUrl,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
      );

      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setErr(error.message);
        setLoading(false);
        return;
      }

      if (data.user?.email !== ADMIN_EMAIL) {
        await supabase.auth.signOut();
        setErr('Access denied. Only the master administrator can enter.');
        setLoading(false);
        return;
      }

      router.refresh();
      router.push('/dashboard');
    } catch {
      setErr('Authentication service unavailable. Check Supabase configuration.');
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErr(null);

    if (demoMode) {
      setResetSent(true);
      setLoading(false);
      return;
    }

    try {
      const { createBrowserClient } = await import('@supabase/ssr');
      const supabase = createBrowserClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL || '',
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
      );
      const { error } = await supabase.auth.resetPasswordForEmail(resetEmail, {
        redirectTo: `${window.location.origin}/login`,
      });
      if (error) {
        setErr(error.message);
      } else {
        setResetSent(true);
      }
    } catch {
      setErr('Password reset service unavailable.');
    }
    setLoading(false);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-white">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/50 p-8 backdrop-blur-xl shadow-2xl">
        <div className="flex items-center justify-between mb-2">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-emerald-400">Terminal Gate</h1>
            <p className="text-[8px] text-slate-600 font-mono mt-0.5">MASTER ADMINISTRATOR v2.0</p>
          </div>
          <span className="text-[10px] font-mono bg-emerald-950/30 text-emerald-500 border border-emerald-900/50 px-2 py-0.5 rounded">
            SECURE
          </span>
        </div>
        <p className="mb-6 text-xs text-slate-400">Authorized Master Administrator Handshake</p>

        {err && <div className="mb-4 rounded-lg bg-red-950/40 border border-red-900 p-3 text-xs text-red-400">{err}</div>}

        {resetSent && (
          <div className="mb-4 rounded-lg bg-emerald-950/40 border border-emerald-900 p-3 text-xs text-emerald-400">
            {demoMode
              ? '✅ Password reset link has been simulated. In production, an email would be sent to zn4.editz@gmail.com. For now, use: admin@safwan'
              : '✅ Password reset link has been sent to your email. Please check your inbox.'}
          </div>
        )}

        {!showForgot ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase mb-1">Admin Email ID</label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-slate-950 p-3 text-sm focus:border-emerald-500 focus:outline-none"
                placeholder={ADMIN_EMAIL}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase mb-1">Access Token Password</label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-slate-950 p-3 text-sm focus:border-emerald-500 focus:outline-none"
                placeholder="••••••••"
                required
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-emerald-500 p-3 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition disabled:opacity-50"
            >
              {loading ? 'Validating Session...' : 'Authenticate'}
            </button>
            <button
              type="button"
              onClick={() => { setShowForgot(true); setErr(null); }}
              className="w-full text-center text-[10px] text-slate-500 hover:text-slate-300 transition font-mono underline underline-offset-2"
            >
              Forgot Password?
            </button>
          </form>
        ) : (
          <form onSubmit={handleForgotPassword} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase mb-1">Enter Admin Email</label>
              <input
                type="email"
                value={resetEmail}
                onChange={e => setResetEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-slate-950 p-3 text-sm focus:border-emerald-500 focus:outline-none"
                placeholder={ADMIN_EMAIL}
                required
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-emerald-500 p-3 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition disabled:opacity-50"
            >
              {loading ? 'Sending...' : 'Send Reset Link'}
            </button>
            <button
              type="button"
              onClick={() => { setShowForgot(false); setErr(null); setResetSent(false); }}
              className="w-full text-center text-[10px] text-slate-500 hover:text-slate-300 transition font-mono underline underline-offset-2"
            >
              Back to Login
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
