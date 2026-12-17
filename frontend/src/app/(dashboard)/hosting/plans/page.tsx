'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Server } from 'lucide-react';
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
