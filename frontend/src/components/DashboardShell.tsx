'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Mail, Menu, Moon, Sun, Shield } from 'lucide-react';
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
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [isMobileOpen, setIsMobileOpen] = useState(false);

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

          <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs shadow-sm">
            <div className="w-6 h-6 rounded-full bg-indigo-600 text-white font-bold text-[10px] flex items-center justify-center">
              {initials}
            </div>
            <span className="font-bold text-slate-800 dark:text-slate-200">{user?.email}</span>
          </div>
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden">
        <DashboardSidebar
          onLogout={() => logout()}
          isMobileOpen={isMobileOpen}
          onCloseMobile={() => setIsMobileOpen(false)}
          userEmail={user?.email}
          domainCount={domainCount}
          mailboxCount={mailboxCount}
        />

        <main className="flex-1 overflow-y-auto p-4 sm:p-8">
          <div className="max-w-6xl mx-auto w-full space-y-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
