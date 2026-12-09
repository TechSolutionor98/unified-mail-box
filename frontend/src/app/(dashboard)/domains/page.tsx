'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Globe,
  Plus,
  RefreshCw,
  ArrowRight,
  ArrowRightLeft,
  Settings,
  CheckCircle2,
  Clock
} from 'lucide-react';
import { api } from '@/lib/api';
import { DashboardShell } from '@/components/DashboardShell';
import { ClaimFreeEmailModal } from '@/components/ClaimFreeEmailModal';
import { DomainDnsModal } from '@/components/DomainDnsModal';
import { DomainSettingsModal } from '@/components/DomainSettingsModal';

interface AccountSummary {
  id: string;
  email: string;
  storageUsedBytes?: string | number | null;
}

interface DomainRequestSummary {
  domain: string;
  status: string;
  requestType?: string;
  transferStatus?: string | null;
}

export default function DomainsPage() {
  const router = useRouter();
  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [assignedDomains, setAssignedDomains] = useState<string[]>([]);
  const [requests, setRequests] = useState<DomainRequestSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const [isClaimOpen, setIsClaimOpen] = useState(false);
  const [claimMode, setClaimMode] = useState<'NEW' | 'TRANSFER'>('NEW');

  // The New domain / Transfer my domain choice now lives on this page
  // (the toggle used to be inside the Add Domain popup).
  const openClaim = (mode: 'NEW' | 'TRANSFER') => {
    setClaimMode(mode);
    setIsClaimOpen(true);
  };
  const [dnsDomain, setDnsDomain] = useState<string>('');
  const [isDnsOpen, setIsDnsOpen] = useState(false);
  const [settingsDomain, setSettingsDomain] = useState<string | null>(null);

  const fetchDomainsData = async () => {
    setLoading(true);
    try {
      const [accRes, domRes, reqRes] = await Promise.all([
        api.get('/accounts/my-requests'),
        api.get('/accounts/my-domains').catch(() => ({ data: { data: [] } })),
        api.get('/accounts/my-domain-requests').catch(() => ({ data: { data: [] } }))
      ]);

      setAccounts(Array.isArray(accRes.data?.data?.accounts) ? accRes.data.data.accounts : []);
      setAssignedDomains(
        Array.isArray(domRes.data?.data)
          ? domRes.data.data.map((d: { domain: string }) => d.domain.toLowerCase())
          : []
      );
      setRequests(Array.isArray(reqRes.data?.data) ? reqRes.data.data : []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDomainsData();
  }, []);

  const userDomains = useMemo(() => {
    return Array.from(
      new Set([
        ...assignedDomains,
        ...requests
          .filter((r) => r.status !== 'REJECTED' && r.status !== 'DELETED')
          .map((r) => r.domain.toLowerCase()),
        ...accounts.map((a) => a.email.split('@')[1]?.toLowerCase()).filter(Boolean)
      ])
    );
  }, [accounts, assignedDomains, requests]);

  return (
    <DashboardShell domainCount={userDomains.length} mailboxCount={accounts.length}>
      <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
        <span className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 font-bold">
          <Globe className="w-3.5 h-3.5" /> Domains
        </span>
        <span>&gt;</span>
        <span className="text-slate-800 dark:text-slate-200 font-bold">Connected Domains</span>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            Connected Domains ({userDomains.length})
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Manage your domains, DNS records, and open cPanel Email accounts for any domain.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchDomainsData}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c121e] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold transition flex items-center gap-1.5 shadow-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => openClaim('NEW')}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-bold transition shadow-md flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New domain</span>
          </button>
          <button
            type="button"
            onClick={() => openClaim('TRANSFER')}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c121e] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold transition flex items-center gap-1.5 shadow-xs"
          >
            <ArrowRightLeft className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
            <span>Transfer my domain</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-16 text-center text-slate-400 flex flex-col items-center gap-3">
          <RefreshCw className="w-6 h-6 animate-spin text-indigo-500" />
          <p className="text-xs">Loading your domains...</p>
        </div>
      ) : userDomains.length === 0 ? (
        <div className="p-12 text-center rounded-3xl bg-white dark:bg-[#0c121e] border border-dashed border-slate-300 dark:border-slate-800 space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
            <Globe className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              No Domains Connected Yet
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Connect a domain to start creating cPanel business email accounts.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => openClaim('NEW')}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4" /> New domain
            </button>
            <button
              type="button"
              onClick={() => openClaim('TRANSFER')}
              className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c121e] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold transition inline-flex items-center gap-2"
            >
              <ArrowRightLeft className="w-4 h-4 text-violet-600 dark:text-violet-400" /> Transfer my domain
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {userDomains.map((domain) => {
            const count = accounts.filter(
              (a) => a.email.split('@')[1]?.toLowerCase() === domain.toLowerCase()
            ).length;
            const reqMeta = requests.find((r) => r.domain.toLowerCase() === domain.toLowerCase());
            const isPending = reqMeta && reqMeta.status === 'PENDING';

            return (
              <div
                key={domain}
                className="p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-indigo-500/40 transition"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-indigo-500 to-violet-600 text-white flex items-center justify-center shrink-0">
                    <Globe className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-base font-extrabold font-mono text-slate-900 dark:text-white truncate">
                        {domain}
                      </h2>
                      {isPending ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {reqMeta?.transferStatus === 'IN_PROGRESS' ? 'Transferring' : 'Pending'}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Active
                        </span>
                      )}
                      {reqMeta?.requestType === 'TRANSFER' && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-50 dark:bg-violet-500/10 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-500/30">
                          Transfer
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {count} {count === 1 ? 'Mailbox' : 'Mailboxes'} configured
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDnsDomain(domain);
                      setIsDnsOpen(true);
                    }}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 transition"
                  >
                    DNS Records
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingsDomain(domain)}
                    className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition"
                    title="Domain settings"
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => router.push(`/inbox?domain=${encodeURIComponent(domain)}`)}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold transition shadow-sm inline-flex items-center gap-1.5"
                  >
                    <span>Mailboxes</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ClaimFreeEmailModal
        isOpen={isClaimOpen}
        onClose={() => setIsClaimOpen(false)}
        onAccountClaimed={fetchDomainsData}
        domainsList={userDomains}
        initialRequestType={claimMode}
      />

      <DomainDnsModal
        isOpen={isDnsOpen}
        onClose={() => setIsDnsOpen(false)}
        defaultDomain={dnsDomain}
        domainsList={userDomains}
      />

      {settingsDomain && (
        <DomainSettingsModal
          isOpen={true}
          domain={settingsDomain}
          onClose={() => setSettingsDomain(null)}
          onDomainCancelled={() => {
            setSettingsDomain(null);
            fetchDomainsData();
          }}
          onOpenDnsForDomain={(dom) => {
            setSettingsDomain(null);
            setDnsDomain(dom);
            setIsDnsOpen(true);
          }}
        />
      )}
    </DashboardShell>
  );
}
