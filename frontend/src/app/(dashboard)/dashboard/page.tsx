'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Globe,
  Mail,
  Plus,
  Search,
  Server,
  ChevronRight,
  ExternalLink,
  RefreshCw
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { DashboardShell } from '@/components/DashboardShell';
import { ClaimFreeEmailModal } from '@/components/ClaimFreeEmailModal';
import { DomainDnsModal } from '@/components/DomainDnsModal';

interface AccountSummary {
  id: string;
  email: string;
  status?: string;
  storageUsedBytes?: string | number | null;
  storageQuotaBytes?: string | number | null;
}

interface QuotaSummary {
  totalBytes: string;
  usedBytes: string;
}

const toGB = (bytes?: string | number | null): number => {
  const num = Number(bytes || 0);
  if (!num) return 0;
  return Number((num / (1024 * 1024 * 1024)).toFixed(2));
};

function MetricRing({
  value,
  label,
  sublabel,
  loading = false
}: {
  value: number;
  label: string;
  sublabel: string;
  loading?: boolean;
}) {
  const clamped = Math.max(0, Math.min(100, value));
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="flex flex-col items-center text-center gap-1.5">
      <div className="relative w-16 h-16 flex items-center justify-center">
        <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64">
          <circle
            cx="32"
            cy="32"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="5"
            className="text-slate-200 dark:text-slate-800"
          />
          <circle
            cx="32"
            cy="32"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className={`transition-all duration-500 ${
              clamped >= 50
                ? 'text-emerald-600 dark:text-emerald-400'
                : clamped >= 25
                  ? 'text-amber-500 dark:text-amber-400'
                  : 'text-rose-500 dark:text-rose-400'
            }`}
          />
        </svg>
        <span className="absolute text-xs font-extrabold text-slate-900 dark:text-white">
          {loading ? '…' : `${clamped}%`}
        </span>
      </div>
      <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 leading-tight">
        {label}
      </span>
      <span className="text-[10px] text-slate-400 leading-tight">{sublabel}</span>
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const { user } = useAuth();

  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [assignedDomains, setAssignedDomains] = useState<string[]>([]);
  const [requestedDomains, setRequestedDomains] = useState<string[]>([]);
  const [quota, setQuota] = useState<QuotaSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const [selectedDomain, setSelectedDomain] = useState<string>('');
  const [domainSearchInput, setDomainSearchInput] = useState('');
  const [isClaimOpen, setIsClaimOpen] = useState(false);
  const [isDnsOpen, setIsDnsOpen] = useState(false);

  const fetchOverview = async () => {
    setLoading(true);
    try {
      const [accRes, domRes, reqRes] = await Promise.all([
        api.get('/accounts/my-requests'),
        api.get('/accounts/my-domains').catch(() => ({ data: { data: [] } })),
        api.get('/accounts/my-domain-requests').catch(() => ({ data: { data: [] } }))
      ]);

      const accList: AccountSummary[] = Array.isArray(accRes.data?.data?.accounts)
        ? accRes.data.data.accounts
        : [];
      setAccounts(accList);
      setQuota(accRes.data?.data?.userQuota || null);

      const assigned = Array.isArray(domRes.data?.data)
        ? domRes.data.data.map((d: { domain: string }) => d.domain.toLowerCase())
        : [];
      setAssignedDomains(assigned);

      const requested = Array.isArray(reqRes.data?.data)
        ? reqRes.data.data
            .filter((r: { status: string }) => r.status !== 'REJECTED' && r.status !== 'DELETED')
            .map((r: { domain: string }) => r.domain.toLowerCase())
        : [];
      setRequestedDomains(requested);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview();
  }, []);

  const userDomains = useMemo(() => {
    return Array.from(
      new Set([
        ...assignedDomains,
        ...requestedDomains,
        ...accounts.map((a) => a.email.split('@')[1]?.toLowerCase()).filter(Boolean)
      ])
    );
  }, [accounts, assignedDomains, requestedDomains]);

  useEffect(() => {
    if (!selectedDomain && userDomains.length > 0) {
      setSelectedDomain(userDomains[0]);
    }
  }, [selectedDomain, userDomains]);

  const activeDomain = selectedDomain || userDomains[0] || '';
  const activeDomainMailboxes = useMemo(
    () =>
      activeDomain
        ? accounts.filter((a) => a.email.split('@')[1]?.toLowerCase() === activeDomain.toLowerCase())
        : accounts,
    [accounts, activeDomain]
  );

  // Account Metrics — every ring from live account data, nothing hardcoded.
  const accountQuotaBytes = accounts.reduce((sum, a) => sum + Number(a.storageQuotaBytes || 0), 0);
  const accountUsedBytes = accounts.reduce((sum, a) => sum + Number(a.storageUsedBytes || 0), 0);
  const totalBytes = Number(quota?.totalBytes || 0) || accountQuotaBytes;
  const usedBytes = Number(quota?.usedBytes || 0) || accountUsedBytes;
  const totalGB = toGB(totalBytes);
  const usedGB = toGB(usedBytes);
  const remainingFreeGB = Math.max(0, Number((toGB(totalBytes - usedBytes)).toFixed(2)));
  const freeStoragePct = totalBytes > 0 ? Math.max(0, Math.min(100, Math.round(((totalBytes - usedBytes) / totalBytes) * 100))) : 0;

  const connectedDomains = Array.from(
    new Set([
      ...assignedDomains,
      ...accounts.map((a) => a.email.split('@')[1]?.toLowerCase()).filter(Boolean)
    ])
  );
  const pendingDomains = requestedDomains.filter((d) => !connectedDomains.includes(d));
  const domainsPct =
    userDomains.length > 0 ? Math.round((connectedDomains.length / userDomains.length) * 100) : 0;

  const activeMailboxes = accounts.filter((a) => a.status === 'ACTIVE').length;
  const mailboxesPct = accounts.length > 0 ? Math.round((activeMailboxes / accounts.length) * 100) : 0;
  const maxAccounts = user?.maxAccounts || 0;

  const mailServicePct = mailboxesPct;
  const mailServiceLabel =
    accounts.length === 0
      ? 'No mailboxes yet'
      : activeMailboxes === accounts.length
        ? 'Operational'
        : `${activeMailboxes} of ${accounts.length} running`;
  const greetingName = (user?.name || user?.email?.split('@')[0] || 'There').toUpperCase();

  const handleDomainSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsClaimOpen(true);
  };

  return (
    <DashboardShell domainCount={userDomains.length} mailboxCount={accounts.length}>
      {/* Greeting + Currently Managing Switcher (inspired by reference dashboard) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Hi, {greetingName}!
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Overview of your connected domains, mailboxes, and hosting allocation.
          </p>
        </div>

        <div className="flex items-center gap-2 bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 shadow-xs min-w-[220px]">
          <div className="flex-1 min-w-0">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Currently managing:
            </span>
            {userDomains.length > 0 ? (
              <select
                aria-label="Currently managing domain"
                value={activeDomain}
                onChange={(e) => setSelectedDomain(e.target.value)}
                className="w-full bg-transparent text-xs font-extrabold font-mono text-slate-900 dark:text-white focus:outline-none cursor-pointer mt-0.5"
              >
                {userDomains.map((dom) => (
                  <option
                    key={dom}
                    value={dom}
                    className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  >
                    {dom}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-xs font-bold text-slate-500">No domain yet</span>
            )}
          </div>
          <button
            type="button"
            onClick={fetchOverview}
            title="Refresh overview"
            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Active Domain Summary Card */}
      <div className="animate-rise card-hover p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-2.5">
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white font-mono">
              {activeDomain || 'Connect Your First Domain'}
            </h2>
            {activeDomain && (
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                {activeDomainMailboxes.length} {activeDomainMailboxes.length === 1 ? 'Mailbox' : 'Mailboxes'}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-600 dark:text-slate-300">
            {activeDomain && (
              <span className="inline-flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-indigo-500" />
                <span>{activeDomain}</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setIsClaimOpen(true)}
              className="inline-flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 hover:underline font-bold"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Add Email</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeDomain && (
            <button
              type="button"
              onClick={() => setIsDnsOpen(true)}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition"
            >
              DNS Settings
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              router.push(activeDomain ? `/inbox?domain=${encodeURIComponent(activeDomain)}` : '/inbox')
            }
            className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold transition shadow-md shadow-indigo-600/20 inline-flex items-center gap-1.5"
          >
            <span>Manage Mailboxes</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Two-Column Metrics + Domain Search */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Metrics Card */}
        <div className="animate-rise card-hover p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 shadow-sm space-y-4" style={{ animationDelay: '80ms' }}>
          <div className="flex items-center justify-between">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              Account Metrics
            </h3>
            <Link
              href="/hosting/plans"
              className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              View Plans
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-1">
            <MetricRing
              value={freeStoragePct}
              label="Storage Free"
              sublabel={totalGB > 0 ? `${remainingFreeGB} of ${totalGB} GB left` : 'No storage yet'}
              loading={loading}
            />
            <MetricRing
              value={domainsPct}
              label="Domains"
              sublabel={
                pendingDomains.length > 0
                  ? `${connectedDomains.length} connected • ${pendingDomains.length} pending`
                  : `${connectedDomains.length} connected`
              }
              loading={loading}
            />
            <MetricRing
              value={mailboxesPct}
              label="Mailboxes"
              sublabel={
                maxAccounts > 0
                  ? `${activeMailboxes} active of ${accounts.length} • limit ${maxAccounts}`
                  : `${activeMailboxes} active of ${accounts.length}`
              }
              loading={loading}
            />
            <MetricRing
              value={mailServicePct}
              label="Mail Service"
              sublabel={mailServiceLabel}
              loading={loading}
            />
          </div>
        </div>

        {/* Domain Search / Connect Card */}
        <div className="animate-rise card-hover p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 shadow-sm flex flex-col justify-between gap-4" style={{ animationDelay: '160ms' }}>
          <div className="space-y-1.5">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              Domain Search
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Connect a new domain for cPanel business email, or manage your existing domain DNS settings.
            </p>
          </div>

          <form onSubmit={handleDomainSearchSubmit} className="space-y-3">
            <div className="flex items-center gap-2 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 bg-slate-50/60 dark:bg-slate-900/60 focus-within:border-indigo-500">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                value={domainSearchInput}
                onChange={(e) => setDomainSearchInput(e.target.value)}
                placeholder="Enter your domain (e.g. company.com)"
                className="flex-1 bg-transparent text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none"
              />
              <button
                type="submit"
                className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline px-1.5 shrink-0"
              >
                Connect
              </button>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <Link href="/domains" className="hover:text-indigo-500 font-semibold">
                View all {userDomains.length} connected domains &rarr;
              </Link>
              <button
                type="button"
                onClick={() => setIsClaimOpen(true)}
                className="inline-flex items-center gap-1 font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                <Plus className="w-3 h-3" /> Add Domain
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Bottom Quick-Action Banner (inspired by bottom blue bar in reference image) */}
      <div className="p-4 sm:px-6 rounded-2xl bg-gradient-to-r from-blue-700 via-indigo-700 to-indigo-600 text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
            <Server className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs font-extrabold">
              Manage Hosting Plans &amp; cPanel Email Accounts
            </p>
            <p className="text-[11px] text-blue-100">
              Inspect your active plan storage ({usedGB} GB / {totalGB} GB used) and launch cPanel email per domain.
            </p>
          </div>
        </div>

        <Link
          href="/hosting/plans"
          className="px-4 py-2 rounded-xl bg-white text-indigo-700 hover:bg-blue-50 text-xs font-extrabold transition inline-flex items-center gap-1.5 shrink-0 w-fit"
        >
          <span>My Plans</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      <ClaimFreeEmailModal
        isOpen={isClaimOpen}
        onClose={() => setIsClaimOpen(false)}
        onAccountClaimed={fetchOverview}
        domainsList={userDomains}
        remainingFreeGB={remainingFreeGB}
        preselectedDomain={domainSearchInput.trim() || activeDomain || undefined}
      />

      <DomainDnsModal
        isOpen={isDnsOpen}
        onClose={() => setIsDnsOpen(false)}
        defaultDomain={activeDomain}
        domainsList={userDomains}
      />
    </DashboardShell>
  );
}
