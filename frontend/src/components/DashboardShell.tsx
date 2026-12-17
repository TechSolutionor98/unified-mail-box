'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Mail, Menu, Moon, Sun, Shield, Users, LogOut, ChevronDown, AtSign, X, RefreshCw } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';
import { DashboardSidebar } from '@/components/DashboardSidebar';

interface DashboardShellProps {
  children: React.ReactNode;
  domainCount?: number;
  mailboxCount?: number;
}

/**
 * Shared authenticated dashboard shell (navbar + route-based sidebar + scrollable main area)
 * used by /dashboard, /domains, and /hosting/plans.
 */
export function DashboardShell({
  children,
  domainCount = 0,
  mailboxCount = 0
}: DashboardShellProps) {
  const { user, logout, refreshProfile } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [changeEmailOpen, setChangeEmailOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [changingEmail, setChangingEmail] = useState(false);
  const [emailFeedback, setEmailFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const submitChangeEmail = async () => {
    if (changingEmail || !newEmail.trim() || !emailPassword) return;
    setChangingEmail(true);
    setEmailFeedback(null);
    try {
      const res = await api.post('/auth/change-email', { newEmail: newEmail.trim(), password: emailPassword });
      setEmailFeedback({ ok: true, text: res.data?.message || 'Login email updated.' });
      setNewEmail('');
      setEmailPassword('');
      await refreshProfile();
      setTimeout(() => setChangeEmailOpen(false), 1200);
    } catch (err: any) {
      setEmailFeedback({ ok: false, text: err?.response?.data?.error || 'Could not change the login email.' });
    } finally {
      setChangingEmail(false);
    }
  };
  const isAdmin = user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN';

  const initials = (user?.name || user?.email || 'U')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex flex-col h-screen w-screen bg-slate-50 dark:bg-[#070a13] text-slate-800 dark:text-slate-100 overflow-hidden font-sans transition-colors duration-200">
      <header className="h-16 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0a0e17]/95 backdrop-blur-md px-4 sm:px-8 flex items-center justify-between shrink-0 z-30 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setIsMobileOpen(true)}
            aria-label="Open navigation menu"
            className="md:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200"
          >
            <Menu className="w-4 h-4" />
          </button>

          <Link href="/dashboard" className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-lg shadow-indigo-500/25">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <span className="font-extrabold text-base tracking-tight text-slate-900 dark:text-white block leading-none">
                Unified Mail Hub
              </span>
              <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold tracking-wide uppercase">
                Cloud Mailbox &amp; Storage Portal
              </span>
            </div>
          </Link>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={toggleTheme}
            title={`Switch to ${theme === 'light' ? 'Dark Mode' : 'Light Mode'}`}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition shadow-sm"
          >
            {theme === 'light' ? (
              <Moon className="w-4 h-4 text-indigo-600" />
            ) : (
              <Sun className="w-4 h-4 text-amber-400" />
            )}
          </button>

          {(user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN') && (
            <Link
              href="/admin"
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 dark:bg-amber-500/10 dark:border-amber-500/20 dark:text-amber-400 dark:hover:bg-amber-500/20 transition shadow-sm"
            >
              <Shield className="w-3.5 h-3.5" /> Admin Console
            </Link>
          )}

          <div className="relative hidden md:block">
            <button
              type="button"
              onClick={() => setProfileOpen((prev) => !prev)}
              aria-expanded={profileOpen}
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs shadow-sm hover:bg-slate-200/70 dark:hover:bg-slate-800 transition"
            >
              <span className="w-6 h-6 rounded-full bg-indigo-600 text-white font-bold text-[10px] flex items-center justify-center">
                {initials}
              </span>
              <span className="font-bold text-slate-800 dark:text-slate-200">{user?.email}</span>
              <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${profileOpen ? 'rotate-180' : ''}`} />
            </button>

            {profileOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setProfileOpen(false)} />
                <div className="animate-pop absolute right-0 top-full mt-2 z-50 w-60 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-2xl p-2 space-y-1">
                  <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800">
                    <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">{user?.name || 'My Account'}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user?.email}</p>
                    {isAdmin && (
                      <span className="inline-block mt-1 px-1.5 py-0.5 rounded-md text-[9px] font-extrabold uppercase bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/30">
                        {user?.role?.replace('_', ' ')}
                      </span>
                    )}
                  </div>
                  <Link
                    href={isAdmin ? '/admin?tab=users' : '/users'}
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 hover:text-indigo-700 dark:hover:text-indigo-300 transition"
                  >
                    <Users className="w-4 h-4 shrink-0" />
                    <span>User Management</span>
                  </Link>
                  {isAdmin && (
                    <Link
                      href="/admin"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-amber-50 dark:hover:bg-amber-500/10 hover:text-amber-700 dark:hover:text-amber-300 transition"
                    >
                      <Shield className="w-4 h-4 shrink-0" />
                      <span>Admin Console</span>
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => { setProfileOpen(false); setEmailFeedback(null); setChangeEmailOpen(true); }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 hover:text-indigo-700 dark:hover:text-indigo-300 transition"
                  >
                    <AtSign className="w-4 h-4 shrink-0" />
                    <span>Change Login Email</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setProfileOpen(false); logout(); }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>Logout</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

      {changeEmailOpen && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm" onClick={() => setChangeEmailOpen(false)}>
          {emailFeedback && (
            <div className={`fixed top-4 left-1/2 -translate-x-1/2 z-[100] animate-pop max-w-[92vw] px-4 py-2.5 rounded-xl text-xs font-extrabold shadow-2xl border ${emailFeedback.ok ? 'bg-emerald-600 text-white border-emerald-500' : 'bg-rose-600 text-white border-rose-500'}`}>
              {emailFeedback.text}
            </div>
          )}
          <div className="animate-pop w-full max-w-sm rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Change Login Email</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Current: <span className="font-bold">{user?.email}</span>. Your mailboxes and domains stay the same — only the email you sign in with changes.
                </p>
              </div>
              <button type="button" onClick={() => setChangeEmailOpen(false)} aria-label="Close" className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300">New login email</label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-400"
                />
              </div>
              <div>
                <label className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300">Current password</label>
                <input
                  type="password"
                  value={emailPassword}
                  onChange={(e) => setEmailPassword(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') submitChangeEmail(); }}
                  placeholder="Your account password"
                  className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-400"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setChangeEmailOpen(false)} className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-extrabold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition">
                Cancel
              </button>
              <button
                type="button"
                onClick={submitChangeEmail}
                disabled={changingEmail || !newEmail.trim() || !emailPassword}
                className="flex-1 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold transition disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
              >
                {changingEmail ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : null}
                {changingEmail ? 'Changing…' : 'Change Email'}
              </button>
            </div>
          </div>
        </div>
      )}
      </header>

      <div className="flex-1 flex overflow-hidden">
        <DashboardSidebar
          onLogout={() => logout()}
          isMobileOpen={isMobileOpen}
          onCloseMobile={() => setIsMobileOpen(false)}
          userEmail={user?.email}
          domainCount={domainCount}
          mailboxCount={mailboxCount}
          isAdmin={isAdmin}
        />

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 ambient-mesh">
          <div className="max-w-6xl mx-auto w-full space-y-4 animate-page-fade">{children}</div>
        </main>
      </div>
    </div>
  );
}
