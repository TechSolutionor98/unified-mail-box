'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Server, Package as PackageIcon, ArrowRight, CheckCircle2 } from 'lucide-react';
import { api } from '@/lib/api';
import { DashboardShell } from '@/components/DashboardShell';
import { HostingPlansView } from '@/components/HostingPlansView';
import { ClaimFreeEmailModal } from '@/components/ClaimFreeEmailModal';
import { useAuth } from '@/lib/auth-context';

interface AccountSummary {
  id: string;
  email: string;
  storageUsedBytes?: string | number | null;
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

export default function HostingPlansPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [assignedDomains, setAssignedDomains] = useState<string[]>([]);
  const [requestedDomains, setRequestedDomains] = useState<string[]>([]);
  const [quota, setQuota] = useState<QuotaSummary | null>(null);
  const [isClaimOpen, setIsClaimOpen] = useState(false);
  const [currentPackage, setCurrentPackage] = useState<{
    name: string;
    expiresAt: string | null;
    status: string;
  } | null>(null);

  const fetchPlansData = async () => {
    const [accRes, domRes, reqRes] = await Promise.all([
      api.get('/accounts/my-requests'),
      api.get('/accounts/my-domains').catch(() => ({ data: { data: [] } })),
      api.get('/accounts/my-domain-requests').catch(() => ({ data: { data: [] } }))
    ]);

    setAccounts(Array.isArray(accRes.data?.data?.accounts) ? accRes.data.data.accounts : []);
    setQuota(accRes.data?.data?.userQuota || null);
    setAssignedDomains(
      Array.isArray(domRes.data?.data)
        ? domRes.data.data.map((d: { domain: string }) => d.domain.toLowerCase())
        : []
    );
    setRequestedDomains(
      Array.isArray(reqRes.data?.data)
        ? reqRes.data.data
            .filter((r: { status: string }) => r.status !== 'REJECTED' && r.status !== 'DELETED')
            .map((r: { domain: string }) => r.domain.toLowerCase())
        : []
    );
  };

  useEffect(() => {
    fetchPlansData();
    api
      .get('/packages')
      .then((res) => {
        const current = res.data?.data?.currentPackage;
        if (current?.package) {
          setCurrentPackage({
            name: current.package.name,
            expiresAt: current.expiresAt || null,
            status: current.status || 'ACTIVE'
          });
        }
      })
      .catch(() => {});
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

  const totalCapacityGB = toGB(quota?.totalBytes);
  const totalUsedGB = toGB(quota?.usedBytes);
  const remainingFreeGB = Math.max(0, Number((totalCapacityGB - totalUsedGB).toFixed(2)));
  const usedPercent =
    totalCapacityGB > 0 ? Math.min(100, Math.round((totalUsedGB / totalCapacityGB) * 100)) : 0;

  return (
    <DashboardShell domainCount={userDomains.length} mailboxCount={accounts.length}>
      <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
        <span className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 font-bold">
          <Server className="w-3.5 h-3.5" /> Hosting
        </span>
        <span>&gt;</span>
        <span className="text-slate-800 dark:text-slate-200 font-bold">My Plans</span>
      </div>

      <section className="animate-rise rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200/90 dark:border-slate-800 shadow-sm shadow-slate-900/[0.03] p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/25 shrink-0">
            <PackageIcon className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              Business package
            </p>
            {currentPackage ? (
              <p className="text-sm font-extrabold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                {currentPackage.name}
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                    currentPackage.status === 'EXPIRED'
                      ? 'bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300'
                      : 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  <CheckCircle2 className="w-3 h-3" /> {currentPackage.status}
                </span>
                {currentPackage.expiresAt && (
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    {currentPackage.status === 'EXPIRED' ? 'Expired' : 'Expires'}{' '}
                    {new Date(currentPackage.expiresAt).toLocaleDateString()}
                  </span>
                )}
              </p>
            ) : (
              <p className="text-sm font-bold text-slate-500 dark:text-slate-400">
                No package assigned yet — see available packages.
              </p>
            )}
          </div>
        </div>
        <Link
          href="/packages"
          className="press inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-extrabold shadow-md shadow-indigo-600/25 transition"
        >
          View Packages <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </section>

      <HostingPlansView
        userDomains={userDomains}
        accounts={accounts}
        totalCapacityGB={totalCapacityGB}
        totalUsedGB={totalUsedGB}
        usedPercent={usedPercent}
        maxAccounts={user?.maxAccounts || 0}
        pendingDomains={requestedDomains.filter((d) => !assignedDomains.includes(d)).length}
        onOpenCpanelEmail={(domain) => router.push(`/inbox?domain=${encodeURIComponent(domain)}`)}
        onAddDomain={() => setIsClaimOpen(true)}
      />

      <ClaimFreeEmailModal
        isOpen={isClaimOpen}
        onClose={() => setIsClaimOpen(false)}
        onAccountClaimed={fetchPlansData}
        domainsList={userDomains}
        remainingFreeGB={remainingFreeGB}
      />
    </DashboardShell>
  );
}
