'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ChevronDown } from 'lucide-react';

interface HostingPlansViewProps {
  userDomains: string[];
  accounts: Array<{ email: string; status?: string; storageUsedBytes?: string | number | null }>;
  totalCapacityGB: number;
  totalUsedGB: number;
  usedPercent: number;
  maxAccounts: number;
  pendingDomains: number;
  onOpenCpanelEmail: (domain: string) => void;
  onAddDomain: () => void;
}

function Ring({ percent }: { percent: number }) {
  const clamped = Math.max(0, Math.min(100, percent));
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;
  return (
    <div className="relative w-16 h-16 flex items-center justify-center shrink-0">
      <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64">
        <circle cx="32" cy="32" r={radius} fill="none" stroke="currentColor" strokeWidth="5" className="text-slate-200 dark:text-slate-800" />
        <circle
          cx="32" cy="32" r={radius} fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round"
          strokeDasharray={circumference} strokeDashoffset={offset}
          className={`transition-all duration-500 ${clamped >= 90 ? 'text-rose-500' : clamped >= 70 ? 'text-amber-500' : 'text-blue-600 dark:text-blue-400'}`}
        />
      </svg>
      <span className="absolute text-xs font-extrabold text-slate-900 dark:text-white">{clamped}%</span>
    </div>
  );
}

const outlineBtn =
  'px-4 py-2 rounded-lg border border-blue-300 dark:border-blue-500/40 text-blue-700 dark:text-blue-300 text-xs font-bold hover:bg-blue-50 dark:hover:bg-blue-500/10 transition text-center';

/**
 * Hosting > My Plans — plan card layout like the reference screenshot:
 * plan name + Upgrade, domain, action buttons, Disk Storage / Websites /
 * Mailboxes stat cards with rings, expandable View Details.
 * All figures are live account data (no invented data-center/plan values).
 */
export function HostingPlansView({
  userDomains,
  accounts,
  totalCapacityGB,
  totalUsedGB,
  usedPercent,
  maxAccounts,
  pendingDomains,
  onOpenCpanelEmail,
  onAddDomain
}: HostingPlansViewProps) {
  const [openDomain, setOpenDomain] = useState<string | null>(null);
  const mailboxPercent = maxAccounts > 0 ? Math.min(100, Math.round((accounts.length / maxAccounts) * 100)) : 0;
  const domains = userDomains.length > 0 ? userDomains : [''];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">Hosting</h1>
        <button
          type="button"
          onClick={onAddDomain}
          className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold transition shadow-md shadow-blue-600/20"
        >
          Add Hosting Plan
        </button>
      </div>

      {domains.map((domain) => {
        const domainAccounts = domain
          ? accounts.filter((a) => a.email.split('@')[1]?.toLowerCase() === domain.toLowerCase())
          : accounts;
        const isOpen = openDomain === domain;
        return (
          <div key={domain || 'no-domain'} className="animate-rise p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 shadow-sm space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div>
                <p className="text-sm font-extrabold text-slate-700 dark:text-slate-200">
                  Cloud Email Hosting{' '}
                  <button type="button" onClick={onAddDomain} className="text-blue-600 dark:text-blue-400 font-bold hover:underline">
                    Upgrade
                  </button>
                </p>
                <p className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase mt-0.5">
                  {domain || 'No domain connected yet'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href="/domains" className={outlineBtn}>Websites</Link>
                <button type="button" onClick={() => domain && onOpenCpanelEmail(domain)} disabled={!domain} className={`${outlineBtn} disabled:opacity-50`}>
                  cPanel Email
                </button>
                <Link href={domain ? `/email-accounts?domain=${encodeURIComponent(domain)}` : '/inbox'} className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold transition text-center">
                  cPanel
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                <div>
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white">Disk Storage</p>
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1">
                    {totalUsedGB} of {totalCapacityGB}GB used
                  </p>
                </div>
                <Ring percent={usedPercent} />
              </div>
              <div className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                <div>
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white">Websites</p>
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1">
                    {userDomains.length} {userDomains.length === 1 ? 'domain' : 'domains'} connected
                    {pendingDomains > 0 ? ` • ${pendingDomains} pending` : ''}
                  </p>
                </div>
                <Ring percent={userDomains.length + pendingDomains > 0 ? Math.round((userDomains.length / (userDomains.length + pendingDomains)) * 100) : 0} />
              </div>
              <div className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                <div>
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white">Email Accounts</p>
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1">
                    {maxAccounts > 0 ? `${accounts.length} of ${maxAccounts} used` : `${accounts.length} mailboxes`}
                  </p>
                </div>
                <Ring percent={mailboxPercent} />
              </div>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setOpenDomain(isOpen ? null : domain)}
                className="inline-flex items-center gap-1 text-xs font-extrabold text-blue-700 dark:text-blue-300 hover:underline"
              >
                View Details
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen && (
                <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <p className="font-bold text-slate-400">Domain</p>
                    <p className="font-extrabold text-slate-800 dark:text-slate-100 break-all">{domain || '—'}</p>
                  </div>
                  <div>
                    <p className="font-bold text-slate-400">Mailboxes on domain</p>
                    <p className="font-extrabold text-slate-800 dark:text-slate-100">{domainAccounts.length}</p>
                  </div>
                  <div>
                    <p className="font-bold text-slate-400">Active mailboxes</p>
                    <p className="font-extrabold text-slate-800 dark:text-slate-100">
                      {domainAccounts.filter((a) => a.status === 'ACTIVE').length}
                    </p>
                  </div>
                  <div>
                    <p className="font-bold text-slate-400">Storage</p>
                    <p className="font-extrabold text-slate-800 dark:text-slate-100">{totalUsedGB} / {totalCapacityGB} GB</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
