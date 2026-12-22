'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Mail,
  Globe,
  Server,
  Layers,
  LogOut,
  ChevronDown,
  ChevronRight,
  X,
  Users,
  UserRound,
  Package as PackageIcon
} from 'lucide-react';

interface DashboardSidebarProps {
  onLogout: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  userEmail?: string;
  domainCount?: number;
  mailboxCount?: number;
  /** Admins also get a User Management shortcut into the admin console. */
  isAdmin?: boolean;
}

/**
 * Primary dashboard navigation sidebar using real Next.js App Router links:
 * - Dashboard (/dashboard)
 * - Emails (/inbox)
 * - Domains (/domains)
 * - Hosting > My Plans (/hosting/plans)
 * - Logout button pinned at the bottom
 */
export function DashboardSidebar({
  onLogout,
  isMobileOpen,
  onCloseMobile,
  userEmail,
  domainCount = 0,
  mailboxCount = 0,
  isAdmin = false
}: DashboardSidebarProps) {
  const pathname = usePathname();
  const [hostingExpanded, setHostingExpanded] = useState(false);

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  const navItemClass = (active: boolean) =>
    `w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold transition-all duration-200 hover:translate-x-0.5 ${
      active
        ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-500/30 shadow-xs'
        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 border border-transparent'
    }`;

  return (
    <>
      {isMobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs md:hidden"
        />
      )}

      <aside
        aria-label="Dashboard navigation"
        className={`fixed md:relative z-50 inset-y-0 left-0 w-64 bg-white dark:bg-[#0c121e] border-r border-slate-200 dark:border-slate-800/80 flex flex-col justify-between shrink-0 transition-transform duration-200 ease-in-out ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="p-3.5 space-y-1 overflow-y-auto">
          <div className="flex items-center justify-between pb-3 mb-2 border-b border-slate-100 dark:border-slate-800 md:hidden">
            <p className="px-3 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
            Workspace
          </p>
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          

          <Link
            href="/dashboard"
            onClick={onCloseMobile}
            className={navItemClass(isActive('/dashboard'))}
          >
            <span className="flex items-center gap-2.5">
              <LayoutDashboard className="w-4 h-4 shrink-0" />
              <span>Dashboard</span>
            </span>
          </Link>

          <Link
            href="/inbox"
            onClick={onCloseMobile}
            className={navItemClass(isActive('/inbox'))}
          >
            <span className="flex items-center gap-2.5">
              <Mail className="w-4 h-4 shrink-0" />
              <span>Emails</span>
            </span>
            {mailboxCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                {mailboxCount}
              </span>
            )}
          </Link>

          <Link
            href="/domains"
            onClick={onCloseMobile}
            className={navItemClass(isActive('/domains'))}
          >
            <span className="flex items-center gap-2.5">
              <Globe className="w-4 h-4 shrink-0" />
              <span>Domains</span>
            </span>
            {domainCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                {domainCount}
              </span>
            )}
          </Link>

          <div className="pt-1">
            <button
              type="button"
              onClick={() => setHostingExpanded((prev) => !prev)}
              aria-expanded={hostingExpanded}
              className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition"
            >
              <span className="flex items-center gap-2.5">
                <Server className="w-4 h-4 shrink-0" />
                <span>Hosting</span>
              </span>
              {hostingExpanded ? (
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              )}
            </button>

            {hostingExpanded && (
              <div className="mt-1 ml-4 pl-3 border-l border-slate-200 dark:border-slate-800 space-y-1">
                <Link
                  href="/hosting/plans"
                  onClick={onCloseMobile}
                  className={navItemClass(isActive('/hosting/plans'))}
                >
                  <span className="flex items-center gap-2">
                    <Layers className="w-3.5 h-3.5 shrink-0" />
                    <span>My Plans</span>
                  </span>
                </Link>
              </div>
            )}
          </div>

          <Link
            href={isAdmin ? '/admin?tab=users' : '/users'}
            onClick={onCloseMobile}
            className={navItemClass(isActive('/users'))}
          >
            <span className="flex items-center gap-2.5">
              <Users className="w-4 h-4 shrink-0" />
              <span>User Management</span>
            </span>
          </Link>

          <Link
            href="/packages"
            onClick={onCloseMobile}
            className={navItemClass(isActive('/packages'))}
          >
            <span className="flex items-center gap-2.5">
              <PackageIcon className="w-4 h-4 shrink-0" />
              <span>Packages</span>
            </span>
          </Link>

          <Link
            href="/profile"
            onClick={onCloseMobile}
            className={navItemClass(isActive('/profile'))}
          >
            <span className="flex items-center gap-2.5">
              <UserRound className="w-4 h-4 shrink-0" />
              <span>My Profile</span>
            </span>
          </Link>
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800/80 space-y-2.5">
          {userEmail && (
            <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 md:hidden">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Signed in as
              </p>
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                {userEmail}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-red-200 dark:border-red-500/20 bg-red-50 hover:bg-red-100 dark:bg-red-500/10 dark:hover:bg-red-500/20 text-red-600 dark:text-red-400 text-xs font-bold transition"
          >
            <LogOut className="w-4 h-4" />
            <span>Logout</span>
          </button>
        </div>
      </aside>
    </>
  );
}
