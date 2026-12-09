'use client';

import React from 'react';
import { Server, Globe, Mail, HardDrive, Plus, ArrowRight } from 'lucide-react';

interface HostingPlansViewProps {
  userDomains: string[];
  accounts: Array<{ email: string; storageUsedBytes?: string | number | null }>;
  totalCapacityGB: number;
  totalUsedGB: number;
  usedPercent: number;
  onOpenCpanelEmail: (domain: string) => void;
  onAddDomain: () => void;
}

/**
 * Hosting > My Plans view.
 * Summarizes the active hosting/email plan quota and lists domains with quick access to cPanel Email.
 */
export function HostingPlansView({
  userDomains,
  accounts,
  totalCapacityGB,
  totalUsedGB,
  usedPercent,
  onOpenCpanelEmail,
  onAddDomain
}: HostingPlansViewProps) {
  return (
    <div className="space-y-6">
      {/* Plan Summary Header */}
      <div className="p-6 md:p-8 rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-950 text-white shadow-xl border border-indigo-500/20 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-2">
          <span className="px-3 py-1 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-[11px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5">
            <Server className="w-3.5 h-3.5" /> Hosting &amp; Plans
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            My Hosting Plans
          </h1>
          <p className="text-xs sm:text-sm text-indigo-200/80 max-w-xl">
            View your active email hosting allocation and launch cPanel Email management for any connected domain.
          </p>
        </div>

        <button
          type="button"
          onClick={onAddDomain}
          className="px-5 py-3 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-bold transition shadow-lg shadow-indigo-600/25 flex items-center gap-2 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Domain / Plan</span>
        </button>
      </div>

      {/* Active Plan Allocation Card */}
      <div className="p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Cloud Email Hosting Plan
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {userDomains.length} {userDomains.length === 1 ? 'Domain' : 'Domains'} &bull; {accounts.length}{' '}
                {accounts.length === 1 ? 'Mailbox' : 'Mailboxes'} active
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right">
            <span className="text-sm font-extrabold font-mono text-slate-900 dark:text-white">
              {totalUsedGB} GB / {totalCapacityGB} GB
            </span>
            <p className="text-[11px] text-slate-400">{usedPercent}% storage used</p>
          </div>
        </div>

        <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-300"
            style={{ width: `${usedPercent}%` }}
          />
        </div>
      </div>

      {/* Hosting Plans with cPanel Email (inspired by sample image 1) */}
      <div className="rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Hosting Plans with cPanel Email
          </h3>
          <span className="text-[11px] font-bold text-slate-400">
            {userDomains.length} {userDomains.length === 1 ? 'Plan' : 'Plans'}
          </span>
        </div>

        {userDomains.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Globe className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No domains are linked to your hosting plan yet.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {userDomains.map((domain) => {
              const count = accounts.filter(
                (a) => a.email.split('@')[1]?.toLowerCase() === domain.toLowerCase()
              ).length;

              return (
                <div
                  key={domain}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                      <Globe className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold font-mono text-slate-900 dark:text-white truncate">
                        {domain}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Cloud Email Hosting &bull; {count} {count === 1 ? 'Mailbox' : 'Mailboxes'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenCpanelEmail(domain)}
                    className="px-4 py-2 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/10 dark:hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-extrabold transition flex items-center gap-2 shrink-0 w-fit"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>cPanel Email</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
