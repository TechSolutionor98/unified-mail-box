'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import {
  Shield,
  Globe,
  Server,
  Users,
  Building2,
  ReceiptText,
  Package as PackageIcon,
  TicketPercent,
  Megaphone,
  ScrollText,
  LogOut,
  X
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';

export type AdminTab =
  | 'domainRequests'
  | 'mailboxes'
  | 'users'
  | 'system'
  | 'hostinger'
  | 'subscriptions'
  | 'packages'
  | 'coupons'
  | 'communicator'
  | 'businesses'
  | 'logs';

interface AdminSidebarProps {
  activeTab: AdminTab;
  /** Admin page passes a callback to switch tabs in place; other pages omit it and links go to /admin?tab=<tab>. */
  onSelectTab?: (tab: AdminTab) => void;
  pendingDomainRequests?: number;
  businessesCount?: number;
  open: boolean;
  onClose: () => void;
}

export function AdminSidebar({
  activeTab,
  onSelectTab,
  pendingDomainRequests = 0,
  businessesCount = 0,
  open,
  onClose
}: AdminSidebarProps) {
  const router = useRouter();
  const { user, logout } = useAuth();

  const handleSelect = (tab: AdminTab) => {
    onClose();
    if (onSelectTab) {
      onSelectTab(tab);
    } else {
      router.push(`/admin?tab=${tab}`);
    }
  };

  const handleAdminLogout = async () => {
    await logout();
    router.push('/admin/login');
  };

  if (!user) return null;

  return (
    <>
      {/* Mobile sidebar backdrop */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm md:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar — same pattern as the webmail sidebar in inbox */}
      <aside
        className={`fixed md:relative z-50 inset-y-0 left-0 w-72 max-w-[85vw] bg-white dark:bg-[#0b1120] border-r border-slate-200/90 dark:border-slate-800/80 flex flex-col shrink-0 shadow-[8px_0_30px_-18px_rgba(15,23,42,0.35)] transition-transform duration-200 ease-in-out ${open ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
          }`}
      >
        {/* Brand */}
        <div className="px-5 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-500 text-white flex items-center justify-center shadow-lg shadow-indigo-600/30 ring-1 ring-white/20">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <p className="font-extrabold text-[15px] text-slate-900 dark:text-white tracking-tight leading-none">
                Unified Mail Box
              </p>
              <p className="inline-flex items-center gap-1 text-[10px] text-indigo-600 dark:text-indigo-400 font-extrabold tracking-[0.14em] uppercase mt-1.5"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Super Admin
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 min-h-0 overflow-y-auto px-3.5 py-5 space-y-6">
          <div>
            <p className="text-[10px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-[0.16em] px-2.5 pb-2">Requests</p>
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => handleSelect('domainRequests')}
                className={`group relative w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[13px] font-bold transition-all duration-200 hover:translate-x-0.5 ${activeTab === 'domainRequests'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/25'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/90 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800/70'
                  }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Globe className={`w-[18px] h-[18px] shrink-0 ${activeTab === 'domainRequests' ? 'text-white' : 'text-slate-400 group-hover:text-indigo-500 dark:group-hover:text-indigo-400'} transition-colors`} />
                  <span>Domain Requests</span>
                </span>
                {pendingDomainRequests > 0 && (
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold ${activeTab === 'domainRequests' ? 'bg-white/20 text-white' : 'bg-red-500 text-white'}`}>
                    {pendingDomainRequests}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div>
            <p className="text-[10px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-[0.16em] px-2.5 pb-2">Management</p>
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => handleSelect('mailboxes')}
                className={`group relative w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[13px] font-bold transition-all duration-200 hover:translate-x-0.5 ${activeTab === 'mailboxes'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/25'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/90 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800/70'
                  }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Server className={`w-[18px] h-[18px] shrink-0 ${activeTab === 'mailboxes' ? 'text-white' : 'text-slate-400 group-hover:text-indigo-500 dark:group-hover:text-indigo-400'} transition-colors`} />
                  <span>Hostinger Mailboxes</span>
                </span>
              </button>
              {/* ALL USERS SIDEBAR ITEM COMMENTED OUT (2026-12-22, Muhammad) — businesses are managed from All Businesses; uncomment to restore
              <button
                type="button"
                onClick={() => handleSelect('users')}
                className={`group relative w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[13px] font-bold transition-all duration-200 hover:translate-x-0.5 ${activeTab === 'users'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/25'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/90 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800/70'
                  }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Users className={`w-[18px] h-[18px] shrink-0 ${activeTab === 'users' ? 'text-white' : 'text-slate-400 group-hover:text-indigo-500 dark:group-hover:text-indigo-400'} transition-colors`} />
                  <span>All Users</span>
                </span>
                {businessesCount > 0 && (
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold ${activeTab === 'users' ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'}`}>
                    {businessesCount}
                  </span>
                )}
              </button>
              */}
            </div>
          </div>

          <div>
            <p className="text-[10px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-[0.16em] px-2.5 pb-2">System</p>
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => handleSelect('hostinger')}
                className={`group relative w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[13px] font-bold transition-all duration-200 hover:translate-x-0.5 ${activeTab === 'hostinger'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/25'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/90 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800/70'
                  }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Globe className={`w-[18px] h-[18px] shrink-0 ${activeTab === 'hostinger' ? 'text-white' : 'text-slate-400 group-hover:text-indigo-500 dark:group-hover:text-indigo-400'} transition-colors`} />
                  <span>Hostinger Integration</span>
                </span>
              </button>
            </div>
          </div>

          <div>
            <p className="text-[10px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-[0.16em] px-2.5 pb-2">Superadmin</p>
            <div className="space-y-1.5">
              {([
                { tab: 'businesses', label: 'All Businesses', Icon: Building2 },
                { tab: 'subscriptions', label: 'Package Subscription', Icon: ReceiptText },
                { tab: 'packages', label: 'Packages', Icon: PackageIcon },
                { tab: 'coupons', label: 'Coupons', Icon: TicketPercent },
                { tab: 'communicator', label: 'Communicator', Icon: Megaphone },
                { tab: 'logs', label: 'Logs', Icon: ScrollText },
                { tab: 'system', label: 'Super Admin Settings', Icon: Shield }
              ] as const).map(({ tab, label, Icon }) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => handleSelect(tab)}
                  className={`group relative w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[13px] font-bold transition-all duration-200 hover:translate-x-0.5 ${activeTab === tab
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/25'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/90 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800/70'
                    }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className={`w-[18px] h-[18px] shrink-0 transition-colors ${activeTab === tab ? 'text-white' : 'text-slate-400 group-hover:text-indigo-500 dark:group-hover:text-indigo-400'}`} />
                    <span className="truncate">{label}</span>
                  </span>
                  {tab === 'businesses' && businessesCount > 0 && (
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold ${activeTab === tab ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'}`}>
                      {businessesCount}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </nav>

        {/* Sidebar footer: account + links */}
        <div className="p-3.5 border-t border-slate-100 dark:border-slate-800/80 space-y-2.5 shrink-0 bg-slate-50/70 dark:bg-slate-900/30">
          <div className="flex items-center gap-3 px-2.5 py-2 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200/80 dark:border-slate-800 shadow-sm">
            <span className="relative w-9 h-9 rounded-full bg-gradient-to-br from-indigo-600 to-violet-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
              {(user.name || user.email || 'A').trim().slice(0, 1).toUpperCase()}
              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#0c121e]" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">{user.email}</p>
              <p className="text-[10px] text-indigo-600 dark:text-indigo-400 font-extrabold uppercase tracking-wider mt-0.5">{user.role.replace('_', ' ')}</p>
            </div>
          </div>
          {/* <Link
            href="/dashboard"
            className="w-full px-3 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition flex items-center gap-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Client Dashboard
          </Link> */}
          <button
            onClick={handleAdminLogout}
            className="press w-full px-3 py-2.5 rounded-xl text-xs font-extrabold text-red-600 dark:text-red-400 bg-white dark:bg-transparent border border-red-100 dark:border-red-500/20 hover:bg-red-50 dark:hover:bg-red-500/10 transition flex items-center justify-center gap-2"
          >
            <LogOut className="w-3.5 h-3.5" /> Logout
          </button>
        </div>
      </aside>
    </>
  );
}
