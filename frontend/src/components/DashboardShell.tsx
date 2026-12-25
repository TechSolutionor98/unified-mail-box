'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Mail, Menu, Moon, Sun, Shield, Users, LogOut, ChevronDown, UserRound, Eye, ArrowLeft } from 'lucide-react';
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
  const { user, logout, stopImpersonation } = useAuth();
  const [returningToAdmin, setReturningToAdmin] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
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
                    href="/profile"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 hover:text-indigo-700 dark:hover:text-indigo-300 transition"
                  >
                    <UserRound className="w-4 h-4 shrink-0" />
                    <span>My Profile</span>
                  </Link>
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

      </header>


      {user?.role === 'USER' && !user?.impersonatedBy && user?.packageStatus && user.packageStatus !== 'active' && (
        <div className="shrink-0 z-30 bg-red-600 text-white px-4 sm:px-8 py-2.5 shadow-md">
          <p className="flex flex-wrap items-center gap-2 text-xs sm:text-[13px] font-extrabold">
            <Eye className="w-4 h-4 shrink-0" />
            <span>
              {user.packageStatus === 'expired'
                ? 'Your package has expired. All features are paused — please contact your administrator to renew.'
                : 'No active package is assigned to your account. All features are paused — please contact your administrator.'}
            </span>
            <Link href="/packages" className="underline underline-offset-2 hover:text-red-100">
              View Packages
            </Link>
          </p>
        </div>
      )}

      {user?.parentId && user?.accessLevel === 'READ_ONLY' && (
        <div className="shrink-0 z-30 bg-sky-600 text-white px-4 sm:px-8 py-2 shadow-md">
          <p className="flex items-center gap-2 text-xs sm:text-[13px] font-extrabold">
            <Eye className="w-4 h-4 shrink-0" />
            <span>Read-only access — you can view everything, but you cannot make changes. Ask the account owner to upgrade your access level.</span>
          </p>
        </div>
      )}

      {user?.impersonatedBy && (
        <div className="shrink-0 z-30 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500 text-white px-4 sm:px-8 py-2 flex flex-wrap items-center justify-between gap-2 shadow-md">
          <p className="flex items-center gap-2 text-xs sm:text-[13px] font-extrabold min-w-0">
            <Eye className="w-4 h-4 shrink-0" />
            <span className="truncate">
              You are viewing {user.businessName || user.name}&apos;s panel as admin
              {user.impersonatedBy.adminName ? ` (${user.impersonatedBy.adminName})` : ''} — changes you make
              here apply to this business.
            </span>
          </p>
          <button
            type="button"
            disabled={returningToAdmin}
            onClick={async () => {
              setReturningToAdmin(true);
              await stopImpersonation();
            }}
            className="press shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white text-amber-700 text-xs font-extrabold shadow-sm hover:bg-amber-50 transition disabled:opacity-60"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {returningToAdmin ? 'Returning...' : 'Back to Admin'}
          </button>
        </div>
      )}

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
