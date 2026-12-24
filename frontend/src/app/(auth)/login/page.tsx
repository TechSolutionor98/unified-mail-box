'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Mail, Lock, LayoutDashboard, Inbox, Shield, ArrowRight } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { AuthShell } from '@/components/auth/AuthShell';
import { TextField, PasswordField, FormAlert, SubmitButton } from '@/components/ui/FormControls';

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('invited') === '1') {
      setNotice('Invitation accepted. Your account is now active — please sign in.');
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await api.post('/auth/login', {
        email: email.trim(),
        password
      });

      if (res.data?.success) {
        const { token, user } = res.data.data;
        login(token, user);

        // Redirect based on role
        if (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN') {
          router.push('/admin');
        } else {
          router.push('/dashboard');
        }
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to sign in. Please check your email and password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      variant="client"
      icon={LayoutDashboard}
      eyebrow="Client portal"
      title="Welcome back"
      subtitle="Sign in to manage your domains, mailboxes and storage."
      topLinks={
        /* Plain <a>: webmail lives on the mail subdomain — a Next Link would
           try a client-side RSC fetch that the hostname middleware redirects
           cross-origin (console "Failed to fetch RSC payload"). */
        <a href="/webmail/login" className="btn-ghost px-3 py-2 text-[13px]">
          <Inbox className="w-4 h-4" /> <span className="hidden sm:inline">Webmail</span>
        </a>
      }
      footer={
        <div className="space-y-3 text-slate-500 dark:text-slate-400">
          <p>
            New here?{' '}
            <Link href="/register" className="font-semibold text-brand-600 dark:text-brand-400 hover:underline">
              Create an account
            </Link>
          </p>
          <p className="flex items-center gap-1.5 text-[13px]">
            <Shield className="w-3.5 h-3.5" />
            {/* Plain <a>: admin login lives on the admin subdomain (see note above). */}
            <a href="/admin/login" className="hover:text-slate-800 dark:hover:text-slate-200 hover:underline">
              Administrator sign in
            </a>
          </p>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {notice && (
          <div className="px-4 py-3 rounded-2xl border bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-300 text-sm font-bold">
            {notice}
          </div>
        )}
        <FormAlert message={error} />
        <TextField
          label="Email"
          icon={Mail}
          type="email"
          required
          autoComplete="email"
          autoFocus
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@example.com"
        />
        <PasswordField
          label="Password"
          icon={Lock}
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Your password"
        />
        <div className="pt-1">
          <SubmitButton loading={loading} loadingText="Signing in…">
            Sign in
          </SubmitButton>
        </div>
      </form>

      {/* Plain <a>: webmail lives on the mail subdomain (see note above). */}
      <a
        href="/webmail/login"
        className="mt-5 flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/40 hover:border-brand-300 dark:hover:border-brand-500/40 transition group"
      >
        <span className="flex items-center gap-3">
          <span className="w-8 h-8 rounded-lg bg-sky-50 dark:bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center">
            <Inbox className="w-4 h-4" />
          </span>
          <span className="text-sm">
            <span className="block font-medium text-slate-800 dark:text-slate-200">Just want to read your mail?</span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">Sign in to webmail with your mailbox address</span>
          </span>
        </span>
        <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-brand-600 group-hover:translate-x-0.5 transition" />
      </a>
    </AuthShell>
  );
}
