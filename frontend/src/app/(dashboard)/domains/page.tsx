'use client';

import Link from 'next/link';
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
  Clock,
  Search,
  ChevronDown,
  Mail,
  Forward,
  Reply,
  Route,
  X
} from 'lucide-react';
import { api } from '@/lib/api';
import { DashboardShell } from '@/components/DashboardShell';
import { ClaimFreeEmailModal } from '@/components/ClaimFreeEmailModal';
import { DomainDnsModal } from '@/components/DomainDnsModal';
import { DomainSettingsModal } from '@/components/DomainSettingsModal';
import { MailboxSettingsModal } from '@/components/MailboxSettingsModal';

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

interface SearchResult {
  domain: string;
  available: boolean;
  premium: boolean;
  alternative: boolean;
  restriction: string | null;
  price: number | null;
  currency: string | null;
}

export default function DomainsPage() {
  const router = useRouter();
  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [assignedDomains, setAssignedDomains] = useState<string[]>([]);
  const [requests, setRequests] = useState<DomainRequestSummary[]>([]);
  const [loading, setLoading] = useState(true);

  // Domain search (Hostinger availability + prices) and buy requests.
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResult[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [buyingDomain, setBuyingDomain] = useState<string | null>(null);
  const [buyMessage, setBuyMessage] = useState<string | null>(null);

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

  // cPanel menu per domain card + mailbox picker for Forwarders/Autoresponder.
  const [cpanelOpenFor, setCpanelOpenFor] = useState<string | null>(null);
  const [picker, setPicker] = useState<{ domain: string; tab: 'forwarders' | 'autoreply' } | null>(null);
  const [mailboxSettings, setMailboxSettings] = useState<{
    accountId: string;
    email: string;
    tab: 'forwarders' | 'autoreply';
  } | null>(null);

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

  const runSearch = async () => {
    const query = searchQuery.trim();
    if (!query || searching) return;
    setSearching(true);
    setSearchError(null);
    setBuyMessage(null);
    try {
      const res = await api.post('/accounts/domain-search', { query });
      setSearchResults(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch (err: any) {
      setSearchResults(null);
      setSearchError(err?.response?.data?.error || 'Domain search failed. Please try again.');
    } finally {
      setSearching(false);
    }
  };

  const requestBuy = async (domain: string) => {
    if (buyingDomain) return;
    setBuyingDomain(domain);
    setSearchError(null);
    try {
      const res = await api.post('/accounts/domain-buy-request', { domain });
      setBuyMessage(res.data?.message || `Buy request sent for ${domain}!`);
      setSearchResults(null);
      setSearchQuery('');
      await fetchDomainsData();
    } catch (err: any) {
      setSearchError(err?.response?.data?.error || 'Could not send the buy request. Please try again.');
    } finally {
      setBuyingDomain(null);
    }
  };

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
          {/* TRANSFER SETUP COMMENTED OUT (2026-12-16, Muhammad: abhi ke liye transfer setup band) — uncomment to re-enable
<button
            type="button"
            onClick={() => openClaim('TRANSFER')}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c121e] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold transition flex items-center gap-1.5 shadow-xs"
          >
            <ArrowRightLeft className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
            <span>Transfer my domain</span>
          </button>
          */}
        </div>
      </div>

      {/* Domain search — Hostinger availability + prices, buy by request */}
      <div className="p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 shadow-sm space-y-3">
        <div>
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">Search for a new domain</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Find an available domain and request to buy it — we confirm the price and payment with you, then set up your mail.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') runSearch(); }}
              placeholder="Type a name, e.g. mybusiness"
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-400"
            />
          </div>
          <button
            type="button"
            onClick={runSearch}
            disabled={searching || !searchQuery.trim()}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-bold transition shadow-md flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {searching ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            <span>{searching ? 'Searching…' : 'Search'}</span>
          </button>
        </div>
        {buyMessage && (
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-xl px-3 py-2">{buyMessage}</p>
        )}
        {searchError && (
          <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-xl px-3 py-2">{searchError}</p>
        )}
        {searchResults && (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {searchResults.length === 0 && (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">No results — try another name.</p>
            )}
            {searchResults.map((r) => (
              <div key={r.domain} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="flex items-center gap-2 flex-wrap min-w-0">
                  <span className="font-mono font-bold text-sm text-slate-900 dark:text-white break-all">{r.domain}</span>
                  {r.available ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">Available</span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700">Taken</span>
                  )}
                  {r.premium && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">Premium</span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {r.available && r.premium && (
                    <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">Premium price on request</span>
                  )}
                  {r.available && r.price !== null && (
                    <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {r.currency} {r.price.toFixed(2)}<span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">/year</span>
                    </span>
                  )}
                  {r.available && (
                    <button
                      type="button"
                      onClick={() => requestBuy(r.domain)}
                      disabled={buyingDomain !== null}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition disabled:opacity-50 flex items-center gap-1.5"
                    >
                      {buyingDomain === r.domain ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : null}
                      <span>Request to buy</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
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
            {/* TRANSFER SETUP COMMENTED OUT (2026-12-16, Muhammad: abhi ke liye transfer setup band) — uncomment to re-enable
<button
              type="button"
              onClick={() => openClaim('TRANSFER')}
              className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c121e] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold transition inline-flex items-center gap-2"
            >
              <ArrowRightLeft className="w-4 h-4 text-violet-600 dark:text-violet-400" /> Transfer my domain
            </button>
            */}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {userDomains.map((domain, domainIndex) => {
            const count = accounts.filter(
              (a) => a.email.split('@')[1]?.toLowerCase() === domain.toLowerCase()
            ).length;
            const reqMeta = requests.find((r) => r.domain.toLowerCase() === domain.toLowerCase());
            const isPending = reqMeta && reqMeta.status === 'PENDING';

            return (
              <div
                key={domain}
                style={{ animationDelay: `${Math.min(domainIndex, 8) * 60}ms` }}
                className={`animate-rise card-hover relative p-4 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3 hover:border-indigo-500/40 ${cpanelOpenFor === domain ? 'z-30' : ''}`}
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
                      {reqMeta?.requestType === 'BUY' && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                          Buy request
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
                  <Link
                    href={`/domains/dns?domain=${encodeURIComponent(domain)}`}
                    className="px-3.5 py-2 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 hover:bg-indigo-100 dark:bg-indigo-500/10 dark:hover:bg-indigo-500/20 text-xs font-extrabold text-indigo-700 dark:text-indigo-300 transition"
                    title="Hostinger par is domain ke DNS records add / edit / delete karo"
                  >
                    Manage DNS
                  </Link>
                  <button
                    type="button"
                    onClick={() => setSettingsDomain(domain)}
                    className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition"
                    title="Domain settings"
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setCpanelOpenFor(cpanelOpenFor === domain ? null : domain)}
                      aria-expanded={cpanelOpenFor === domain}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold transition shadow-sm inline-flex items-center gap-1.5"
                    >
                      <span>cPanel</span>
                      <ChevronDown className={`w-3.5 h-3.5 transition-transform ${cpanelOpenFor === domain ? 'rotate-180' : ''}`} />
                    </button>
                    {cpanelOpenFor === domain && (
                      <>
                        <div className="fixed inset-0 z-40" onClick={() => setCpanelOpenFor(null)} />
                        <div className="animate-pop absolute right-0 top-full mt-2 z-50 w-72 max-w-[calc(100vw-2rem)] rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-2xl p-2 space-y-0.5">
                          {[
                            {
                              icon: <Mail className="w-4 h-4" />,
                              title: 'Email Accounts',
                              desc: 'Create and manage email accounts',
                              action: () => router.push(`/email-accounts?domain=${encodeURIComponent(domain)}`)
                            },
                            {
                              icon: <Forward className="w-4 h-4" />,
                              title: 'Forwarders',
                              desc: 'Send a copy of any incoming email from one address to another',
                              action: () => setPicker({ domain, tab: 'forwarders' })
                            },
                            {
                              icon: <Reply className="w-4 h-4" />,
                              title: 'Autoresponder',
                              desc: 'Configure an email account to send automated emails',
                              action: () => setPicker({ domain, tab: 'autoreply' })
                            },
                            {
                              icon: <Route className="w-4 h-4" />,
                              title: 'Email Routing',
                              desc: "Route this domain's incoming mail to a specific mailbox (catch-all)",
                              action: () => setSettingsDomain(domain)
                            }
                          ].map((item) => (
                            <button
                              key={item.title}
                              type="button"
                              onClick={() => { setCpanelOpenFor(null); item.action(); }}
                              className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl text-left hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition"
                            >
                              <span className="mt-0.5 text-indigo-600 dark:text-indigo-300 shrink-0">{item.icon}</span>
                              <span className="min-w-0">
                                <span className="block text-xs font-extrabold text-slate-900 dark:text-white">{item.title}</span>
                                <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.desc}</span>
                              </span>
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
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

      {picker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  {picker.tab === 'forwarders' ? 'Forwarders' : 'Autoresponder'} — {picker.domain}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Choose the mailbox to manage.</p>
              </div>
              <button type="button" onClick={() => setPicker(null)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              {accounts.filter((a) => a.email.split('@')[1]?.toLowerCase() === picker.domain.toLowerCase()).length === 0 ? (
                <p className="text-xs text-slate-400 px-1 py-2">No mailboxes on this domain yet. Create one from Email Accounts first.</p>
              ) : (
                accounts
                  .filter((a) => a.email.split('@')[1]?.toLowerCase() === picker.domain.toLowerCase())
                  .map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => {
                        setMailboxSettings({ accountId: a.id, email: a.email, tab: picker.tab });
                        setPicker(null);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 text-left transition"
                    >
                      <Mail className="w-4 h-4 text-indigo-600 dark:text-indigo-300 shrink-0" />
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">{a.email}</span>
                      <ArrowRight className="w-3.5 h-3.5 ml-auto text-slate-400 shrink-0" />
                    </button>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {mailboxSettings && (
        <MailboxSettingsModal
          isOpen={true}
          accountId={mailboxSettings.accountId}
          email={mailboxSettings.email}
          initialTab={mailboxSettings.tab}
          onClose={() => setMailboxSettings(null)}
        />
      )}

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
