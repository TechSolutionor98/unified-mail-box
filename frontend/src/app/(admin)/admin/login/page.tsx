'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Shield,
  Lock,
  Mail,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Sun,
  Moon,
  Eye,
  EyeOff,
  Sparkles,
  KeyRound,
  Check,
  Copy
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';

export default function AdminLoginPage() {
  const router = useRouter();
  const { user, login } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [email, setEmail] = useState('admin@emailhub.com');
  const [password, setPassword] = useState('SuperAdmin@Secure2026!');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // If already logged in as Admin, redirect directly to /admin
  useEffect(() => {
    if (user && (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN')) {
      router.push('/admin');
    }
  }, [user, router]);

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
        const { token, user: loggedUser } = res.data.data;

        // Strict role validation: Only allow SUPER_ADMIN or ADMIN
        if (loggedUser.role !== 'SUPER_ADMIN' && loggedUser.role !== 'ADMIN') {
          setError(
            `Access Denied: '${loggedUser.email}' is a standard client user account and is not authorized to access the Administrator Portal.`
          );
          setLoading(false);
          return;
        }

        login(token, loggedUser);
        router.push('/admin');
      }
    } catch (err: any) {
      setError(
        err.response?.data?.error ||
        'Authentication failed. Please verify administrator email and password.'
      );
    } finally {
      setLoading(false);
    }
  };

  const fillCredentials = (userEmail: string, userPass: string) => {
    setEmail(userEmail);
    setPassword(userPass);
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

        <button
          onClick={toggleTheme}
          title={`Switch to ${theme === 'light' ? 'Dark Mode' : 'Light Mode'}`}
          className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur text-slate-700 dark:text-slate-200 shadow-sm hover:scale-105 transition"
        >
          {theme === 'light' ? <Moon className="w-4 h-4 text-indigo-600" /> : <Sun className="w-4 h-4 text-amber-400" />}
        </button>
      </div>

      {/* Background ambient glow matching theme */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[650px] h-[380px] bg-gradient-to-tr from-indigo-600/15 via-violet-600/15 to-purple-600/10 rounded-full blur-3xl pointer-events-none" />

      {/* Main Glassmorphic Wrapper */}
      <div className="w-full max-w-md rounded-3xl p-1 bg-gradient-to-b from-indigo-500/30 via-slate-200 dark:via-slate-800/40 to-slate-300 dark:to-slate-900/60 shadow-2xl relative z-10">
        <div className="rounded-[22px] bg-white dark:bg-[#0c121e] border border-slate-200/80 dark:border-white/[0.08] p-7 sm:p-9 shadow-inner backdrop-blur-xl">
          {/* Header Badge & Title */}
          <div className="flex flex-col items-center text-center mb-6">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-indigo-600 via-violet-600 to-purple-600 text-white flex items-center justify-center p-3 shadow-xl shadow-indigo-600/30 mb-3.5">
              <Shield className="w-7 h-7" />
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/25 text-[10px] font-extrabold uppercase tracking-wider mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse" />
              Super Admin Console
            </div>

            <h1 className="text-2xl font-extrabold text-slate-950 dark:text-white tracking-tight">
              Administrator Login
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs leading-relaxed">
              Email account provisioning, storage allotments, and DNS configuration
            </p>
          </div>

          {/* Quick Auto-Fill Banner */}
          <div className="mb-5 p-3 rounded-2xl bg-slate-50 dark:bg-[#080d17] border border-slate-200 dark:border-slate-800/80">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-300">
                <KeyRound className="w-3.5 h-3.5 text-indigo-500" />
                <span>Default Admin Credentials:</span>
              </div>
              <button
                type="button"
                onClick={() => fillCredentials('admin@emailhub.com', 'SuperAdmin@Secure2026!')}
                className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3" /> Auto-Fill
              </button>
            </div>

            <div className="space-y-1.5 font-mono text-[11px]">
              <div className="flex items-center justify-between bg-white dark:bg-[#0c121e] px-2.5 py-1.5 rounded-lg border border-slate-200/80 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400 text-[10px] uppercase font-sans font-semibold">Email</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-800 dark:text-slate-200 font-semibold">admin@emailhub.com</span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard('admin@emailhub.com', 'email')}
                    title="Copy Email"
                    className="text-slate-400 hover:text-indigo-500 transition"
                  >
                    {copiedKey === 'email' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between bg-white dark:bg-[#0c121e] px-2.5 py-1.5 rounded-lg border border-slate-200/80 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400 text-[10px] uppercase font-sans font-semibold">Pass</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-800 dark:text-slate-200 font-semibold">SuperAdmin@Secure2026!</span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard('SuperAdmin@Secure2026!', 'pass')}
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
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="leading-relaxed font-semibold">{error}</div>
            </div>
          )}

          {/* Login Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Admin Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@emailhub.com"
                  className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition shadow-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Admin Master Password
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
                <span>Verifying Security Clearance...</span>
              ) : (
                <>
                  <span>Authenticate to Admin Console</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Footer Navigation */}
          <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800/80 flex flex-col items-center gap-2.5 text-xs">
            <p className="text-slate-500 dark:text-slate-400 text-center">
              Looking for client dashboard?{' '}
              <Link
                href="/login"
                className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Sign In to Client Portal
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
