'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Mail,
  Lock,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  Eye,
  EyeOff,
  Sun,
  Moon,
  Sparkles,
  KeyRound,
  Shield,
  Check,
  Copy,
  Inbox
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';

export default function WebmailLoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [email, setEmail] = useState('testing@techsolutionor.com');
  const [password, setPassword] = useState('Malik@g12');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await api.post('/auth/webmail/login', {
        email: email.trim(),
        password
      });

      if (res.data?.success) {
        const { token, user, mailbox } = res.data.data;

        // Save active mailbox specifically for Webmail view
        if (typeof window !== 'undefined') {
          localStorage.setItem('webmail_active_account_id', mailbox.id);
          localStorage.setItem('webmail_mailbox_email', mailbox.email);
        }

        login(token, user);
        router.push('/webmail');
      }
    } catch (err: any) {
      setError(
        err.response?.data?.error ||
        'Failed to authenticate mailbox. Please verify your email address and mailbox password.'
      );
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (demoEmail: string, demoPass: string) => {
    setEmail(demoEmail);
    setPassword(demoPass);
    setError(null);
  };

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#070a13] ambient-mesh flex flex-col justify-center items-center px-4 py-12 relative overflow-hidden transition-colors duration-200">
      {/* Top Bar Navigation & Theme Toggle */}
      <div className="absolute top-6 left-6 right-6 flex items-center justify-between z-20 max-w-6xl mx-auto">
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur text-slate-700 dark:text-slate-300 text-xs font-semibold hover:border-indigo-400 dark:hover:border-indigo-500 transition shadow-sm"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Home</span>
        </Link>

        <div className="flex items-center gap-2">
          <Link
            href="/login"
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/50 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 text-xs font-bold hover:bg-indigo-100 transition shadow-sm"
          >
            <span>Client Portal</span>
          </Link>

          <button
            onClick={toggleTheme}
            title={`Switch to ${theme === 'light' ? 'Dark Mode' : 'Light Mode'}`}
            className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur text-slate-700 dark:text-slate-200 shadow-sm hover:scale-105 transition"
          >
            {theme === 'light' ? <Moon className="w-4 h-4 text-indigo-600" /> : <Sun className="w-4 h-4 text-amber-400" />}
          </button>
        </div>
      </div>

      {/* Ambient background glow */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[650px] h-[380px] bg-gradient-to-tr from-blue-600/15 via-indigo-600/15 to-violet-600/10 rounded-full blur-3xl pointer-events-none" />

      {/* Main Glassmorphic Wrapper */}
      <div className="w-full max-w-md rounded-3xl p-1 bg-gradient-to-b from-blue-500/30 via-indigo-500/20 to-slate-300 dark:to-slate-900/60 shadow-2xl relative z-10">
        <div className="rounded-[22px] bg-white dark:bg-[#0c121e] border border-slate-200/80 dark:border-white/[0.08] p-7 sm:p-9 shadow-inner backdrop-blur-xl">
          {/* Header Badge & Title */}
          <div className="flex flex-col items-center text-center mb-6">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-violet-600 text-white flex items-center justify-center p-3 shadow-xl shadow-indigo-600/30 mb-3.5">
              <Inbox className="w-7 h-7" />
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-500/25 text-[10px] font-extrabold uppercase tracking-wider mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
              Webmail Access Portal
            </div>

            <h1 className="text-2xl font-extrabold text-slate-950 dark:text-white tracking-tight">
              Sign In to Webmail
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs leading-relaxed">
              Access your personalized inbox to read, send, and organize messages
            </p>
          </div>

          {/* Quick Demo Helper Box */}
          <div className="mb-5 p-3 rounded-2xl bg-slate-50 dark:bg-[#080d17] border border-slate-200 dark:border-slate-800/80">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-300">
                <KeyRound className="w-3.5 h-3.5 text-blue-500" />
                <span>Demo Provisioned Mailbox:</span>
              </div>
              <button
                type="button"
                onClick={() => fillDemo('testing@techsolutionor.com', 'Malik@g12')}
                className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3" /> Auto-Fill
              </button>
            </div>

            <div className="space-y-1.5 font-mono text-[11px]">
              <div className="flex items-center justify-between bg-white dark:bg-[#0c121e] px-2.5 py-1.5 rounded-lg border border-slate-200/80 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400 text-[10px] uppercase font-sans font-semibold">Mail</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-800 dark:text-slate-200 font-semibold">testing@techsolutionor.com</span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard('testing@techsolutionor.com', 'mail')}
                    title="Copy Mail"
                    className="text-slate-400 hover:text-indigo-500 transition"
                  >
                    {copiedKey === 'mail' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between bg-white dark:bg-[#0c121e] px-2.5 py-1.5 rounded-lg border border-slate-200/80 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400 text-[10px] uppercase font-sans font-semibold">Pass</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-800 dark:text-slate-200 font-semibold">Malik@g12</span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard('Malik@g12', 'pass')}
                    title="Copy Password"
                    className="text-slate-400 hover:text-indigo-500 transition"
                  >
                    {copiedKey === 'pass' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Error Alert */}
          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/25 text-red-700 dark:text-red-400 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="leading-relaxed font-semibold">{error}</div>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Mailbox Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@yourdomain.com"
                  className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition shadow-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Mailbox Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl pl-10 pr-10 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition shadow-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:opacity-50 text-white font-extrabold rounded-xl text-xs flex items-center justify-center gap-2 transition shadow-lg shadow-indigo-600/30 active:scale-[0.98] mt-2"
            >
              {loading ? (
                <span>Connecting to Mail Server...</span>
              ) : (
                <>
                  <span>Sign In to Webmail</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Alternate Portals Navigation */}
          <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800/80 flex flex-col items-center gap-2.5 text-xs">
            <p className="text-slate-500 dark:text-slate-400 text-center">
              Account Administrator managing quotas &amp; domains?{' '}
              <Link
                href="/login"
                className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Sign In to Client Portal
              </Link>
            </p>

            <Link
              href="/admin/login"
              className="text-[11px] font-bold text-amber-700 dark:text-amber-400 hover:text-amber-600 flex items-center gap-1.5 transition mt-1"
            >
              <Shield className="w-3.5 h-3.5" /> Restricted Admin Portal Login
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
