'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { MailboxSettingsModal } from '@/components/MailboxSettingsModal';
import { ConnectAppsModal } from '@/components/ConnectAppsModal';
import { api } from '@/lib/api';
import {
  Search,
  Plus,
  Trash2,
  ChevronRight,
  ChevronDown,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Wrench,
  Smartphone,
  X,
  Loader2,
  ArrowLeft,
  Infinity as InfinityIcon,
  Globe,
  Check
} from 'lucide-react';

interface AccountRow {
  id: string;
  email: string;
  status: string;
  storageUsedBytes?: string | number | null;
  storageQuotaBytes?: string | number | null;
  emailCount?: number;
  receiveSuspended?: boolean;
  sendRestriction?: string;
  loginSuspended?: boolean;
  createdAt?: string;
  displayName?: string | null;
}

type Filter = 'all' | 'restricted' | 'exceeded';
const PAGE_SIZE = 20;

function formatBytes(value: string | number | null | undefined): string {
  const bytes = Number(value || 0);
  if (!bytes) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 1024) return `${mb.toFixed(mb < 10 ? 2 : 1)} MB`;
  return `${(mb / 1024).toFixed(mb / 1024 >= 10 ? 0 : 2)} GB`;
}

const inputClass =
  'w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:outline-none focus:border-indigo-500 transition';
const labelClass = 'block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5';
const rowButtonClass =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 text-[11px] font-extrabold hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition whitespace-nowrap';

/**
 * cPanel-style Email Accounts page for one domain:
 * search, filters, pagination, storage bars, and per-account
 * Check Email / Manage / Connect Devices actions.
 */
export default function EmailAccountsPage() {
  const [domain, setDomain] = useState('');
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [myDomains, setMyDomains] = useState<string[]>([]);
  const [domainMenuOpen, setDomainMenuOpen] = useState(false);

  const [manageAccount, setManageAccount] = useState<AccountRow | null>(null);
  const [connectAccount, setConnectAccount] = useState<AccountRow | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({ username: '', password: '', quotaGb: '2' });
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
    setTimeout(() => setFeedback(null), 6000);
  };

  const switchDomain = (next: string) => {
    setDomain(next);
    setDomainMenuOpen(false);
    setPage(1);
    setSelected([]);
    setExpanded(null);
    const url = new URL(window.location.href);
    if (next) url.searchParams.set('domain', next);
    else url.searchParams.delete('domain');
    window.history.replaceState(null, '', url.toString());
  };

  const fetchAccounts = async () => {
    setLoading(true);
    try {
      const [res, domRes] = await Promise.all([
        api.get('/accounts/my-requests'),
        api.get('/accounts/my-domains').catch(() => ({ data: { data: [] } }))
      ]);
      const loadedAccounts: AccountRow[] = Array.isArray(res.data?.data?.accounts) ? res.data.data.accounts : [];
      setAccounts(loadedAccounts);
      const assigned: string[] = Array.isArray(domRes.data?.data)
        ? domRes.data.data.map((d: { domain: string }) => d.domain.toLowerCase())
        : [];
      const fromAccounts = loadedAccounts
        .map((a) => a.email.split('@')[1]?.toLowerCase())
        .filter(Boolean) as string[];
      setMyDomains(Array.from(new Set([...assigned, ...fromAccounts])).sort());
    } catch (err: any) {
      showFeedback('error', err.response?.data?.error || err.message || 'Failed to load email accounts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get('domain') || '';
    setDomain(param.toLowerCase());
    fetchAccounts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const domainAccounts = useMemo(
    () =>
      accounts
        .filter((a) => !domain || a.email.split('@')[1]?.toLowerCase() === domain)
        .sort((a, b) => a.email.localeCompare(b.email)),
    [accounts, domain]
  );

  const isRestricted = (a: AccountRow) =>
    a.status !== 'ACTIVE' || Boolean(a.receiveSuspended) || Boolean(a.loginSuspended) || (a.sendRestriction && a.sendRestriction !== 'ALLOW');
  const isExceeded = (a: AccountRow) =>
    Number(a.storageQuotaBytes || 0) > 0 && Number(a.storageUsedBytes || 0) >= Number(a.storageQuotaBytes || 0);

  const filtered = useMemo(
    () =>
      domainAccounts.filter((a) => {
        if (search && !a.email.toLowerCase().includes(search.trim().toLowerCase())) return false;
        if (filter === 'restricted' && !isRestricted(a)) return false;
        if (filter === 'exceeded' && !isExceeded(a)) return false;
        return true;
      }),
    [domainAccounts, search, filter]
  );

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const rangeStart = filtered.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(filtered.length, safePage * PAGE_SIZE);

  const toggleSelected = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const allPageSelected = pageRows.length > 0 && pageRows.every((a) => selected.includes(a.id));
  const toggleSelectAll = () =>
    setSelected((prev) =>
      allPageSelected
        ? prev.filter((id) => !pageRows.some((a) => a.id === id))
        : Array.from(new Set([...prev, ...pageRows.map((a) => a.id)]))
    );

  const deleteSelected = async () => {
    if (!selected.length) return;
    const names = accounts.filter((a) => selected.includes(a.id)).map((a) => a.email);
    if (
      !window.confirm(
        `Delete ${names.length} email account(s) permanently?\n\n${names.join('\n')}\n\nThe mailboxes and all their mail will be removed from the mail server. This cannot be undone.`
      )
    )
      return;
    setDeleting(true);
    let done = 0;
    const failures: string[] = [];
    for (const id of selected) {
      try {
        await api.delete(`/accounts/${id}?removeFromHostinger=true`);
        done += 1;
      } catch (err: any) {
        const acc = accounts.find((a) => a.id === id);
        failures.push(`${acc?.email || id}: ${err.response?.data?.error || err.message}`);
      }
    }
    setDeleting(false);
    setSelected([]);
    if (failures.length) showFeedback('error', `Deleted ${done}. Failed: ${failures.join(' | ')}`);
    else showFeedback('success', `${done} email account(s) deleted.`);
    fetchAccounts();
  };

  const submitCreate = async () => {
    setCreateError(null);
    const username = createForm.username.trim().toLowerCase();
    if (!username) return setCreateError('Username is required');
    if (!domain) return setCreateError('Open this page from a domain (Domains → cPanel → Email Accounts) to create accounts.');
    if (createForm.password.length < 8) return setCreateError('Password must be at least 8 characters');
    setCreateBusy(true);
    try {
      const res = await api.post('/accounts/request', {
        email: `${username}@${domain}`,
        password: createForm.password,
        displayName: username,
        storageQuotaBytes: Number(createForm.quotaGb) * 1024 * 1024 * 1024
      });
      showFeedback('success', res.data?.message || `Email account ${username}@${domain} created.`);
      setShowCreate(false);
      setCreateForm({ username: '', password: '', quotaGb: '2' });
      fetchAccounts();
    } catch (err: any) {
      setCreateError(err.response?.data?.error || err.message || 'Failed to create email account');
    } finally {
      setCreateBusy(false);
    }
  };

  const checkEmail = (acc: AccountRow) => {
    const url = `${window.location.origin}/webmail/login?email=${encodeURIComponent(acc.email)}&accountId=${encodeURIComponent(acc.id)}`;
    window.open(url, '_blank', 'noopener');
  };

  return (
    <DashboardShell mailboxCount={accounts.length}>
      <div className="space-y-4 animate-rise">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Link href="/domains" className="inline-flex items-center gap-1 text-[11px] font-extrabold text-indigo-600 dark:text-indigo-300 hover:underline">
              <ArrowLeft className="w-3.5 h-3.5" /> Domains
            </Link>
            <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">Email Accounts</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              List Email Accounts{domain ? <> — <span className="font-mono font-bold">{domain}</span></> : ''}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
              This feature lets you create and manage email accounts.
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <div className="relative">
              <button
                type="button"
                onClick={() => setDomainMenuOpen((prev) => !prev)}
                aria-expanded={domainMenuOpen}
                className="flex items-center gap-2 bg-white dark:bg-[#0c121e] border border-indigo-200 dark:border-indigo-500/30 rounded-xl px-3.5 py-2 shadow-sm hover:border-indigo-400 transition"
              >
                <Globe className="w-4 h-4 text-indigo-500 shrink-0" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Domain:</span>
                <span className="text-xs font-extrabold font-mono text-slate-900 dark:text-white">
                  {domain || 'All domains'}
                </span>
                <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${domainMenuOpen ? 'rotate-180' : ''}`} />
              </button>
              {domainMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setDomainMenuOpen(false)} />
                  <div className="animate-pop absolute right-0 top-full mt-2 z-50 w-64 max-w-[calc(100vw-2rem)] rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-2xl p-1.5 max-h-72 overflow-y-auto">
                    {myDomains.length === 0 ? (
                      <p className="px-3 py-2 text-xs text-slate-400">No domains yet.</p>
                    ) : (
                      myDomains.map((d) => {
                        const count = accounts.filter((a) => a.email.split('@')[1]?.toLowerCase() === d).length;
                        return (
                          <button
                            key={d}
                            type="button"
                            onClick={() => switchDomain(d)}
                            className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left transition ${
                              d === domain
                                ? 'bg-indigo-50 dark:bg-indigo-500/10'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                            }`}
                          >
                            <Globe className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                            <span className="text-xs font-extrabold font-mono text-slate-800 dark:text-slate-100 truncate">{d}</span>
                            <span className="ml-auto text-[10px] font-bold text-slate-400 shrink-0">
                              {count} {count === 1 ? 'mailbox' : 'mailboxes'}
                            </span>
                            {d === domain && <Check className="w-3.5 h-3.5 text-indigo-600 shrink-0" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </div>
          <div className="flex items-center gap-6 px-5 py-3 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
              <InfinityIcon className="w-4 h-4" /> Available
            </span>
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
              <span className="text-xl font-extrabold text-slate-900 dark:text-white mr-1">{domainAccounts.length}</span> Used
            </span>
          </div>
          </div>
        </div>

        {feedback && (
          <div className={`fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[calc(100vw-2rem)] max-w-lg shadow-2xl animate-pop flex items-start gap-2.5 px-4 py-3 rounded-2xl border text-xs font-bold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-300'
              : 'bg-red-50 border-red-200 text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-300'
          }`}>
            {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            <span>{feedback.message}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search"
              className={`${inputClass} pr-10 bg-white dark:bg-[#0c121e]`}
            />
            <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
          </div>
          <div className="flex items-center gap-1.5">
            {[
              { label: '<<', go: 1, disabled: safePage === 1 },
              { label: '<', go: safePage - 1, disabled: safePage === 1 }
            ].map((b) => (
              <button key={b.label} type="button" disabled={b.disabled} onClick={() => setPage(b.go)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-slate-500 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 transition">
                {b.label}
              </button>
            ))}
            <span className="px-2 text-xs font-bold text-indigo-600 dark:text-indigo-300">Page {safePage} of {pageCount}</span>
            {[
              { label: '>', go: safePage + 1, disabled: safePage === pageCount },
              { label: '>>', go: pageCount, disabled: safePage === pageCount }
            ].map((b) => (
              <button key={b.label} type="button" disabled={b.disabled} onClick={() => setPage(b.go)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-slate-500 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 transition">
                {b.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 -mt-2">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-extrabold text-slate-700 dark:text-slate-200">Filter:</span>
            {([
              { id: 'all', label: 'All' },
              { id: 'restricted', label: 'Restricted' },
              { id: 'exceeded', label: 'Exceeded Storage' }
            ] as { id: Filter; label: string }[]).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => { setFilter(f.id); setPage(1); }}
                className={`px-2.5 py-1 rounded-lg font-bold transition ${
                  filter === f.id
                    ? 'bg-indigo-600 text-white'
                    : 'text-indigo-600 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-500/10'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] font-bold text-slate-400">{rangeStart} - {rangeEnd} of {filtered.length}</span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 cursor-pointer">
              <input type="checkbox" checked={allPageSelected} onChange={toggleSelectAll} className="w-4 h-4 accent-indigo-600" />
            </label>
            <button
              type="button"
              onClick={deleteSelected}
              disabled={!selected.length || deleting}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-extrabold text-slate-600 dark:text-slate-300 disabled:opacity-40 hover:bg-red-50 hover:text-red-600 hover:border-red-200 dark:hover:bg-red-500/10 transition"
            >
              {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              Delete{selected.length ? ` (${selected.length})` : ''}
            </button>
          </div>
          <button
            type="button"
            onClick={() => { setShowCreate(true); setCreateError(null); }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold shadow-sm transition"
          >
            <Plus className="w-3.5 h-3.5" /> Create
          </button>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto">
          <table className="w-full min-w-[760px] text-left">
            <thead>
              <tr className="border-b-2 border-slate-200 dark:border-slate-700 text-[11px] font-extrabold text-indigo-600 dark:text-indigo-300">
                <th className="px-4 py-3 w-10" />
                <th className="px-2 py-3">Account @ Domain</th>
                <th className="px-2 py-3">Restrictions</th>
                <th className="px-2 py-3">Storage: Used / Allocated / %</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-14 text-center text-slate-400">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto" />
                  </td>
                </tr>
              ) : pageRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-14 text-center">
                    <p className="text-sm font-extrabold text-slate-700 dark:text-slate-200">No email accounts found</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {domain ? `Create the first account for ${domain} with the Create button.` : 'Open a domain from the Domains page to see its accounts.'}
                    </p>
                  </td>
                </tr>
              ) : (
                pageRows.map((acc, rowIndex) => {
                  const used = Number(acc.storageUsedBytes || 0);
                  const allocated = Number(acc.storageQuotaBytes || 0);
                  const pct = allocated > 0 ? Math.min(100, (used / allocated) * 100) : 0;
                  const restricted = isRestricted(acc);
                  const isOpen = expanded === acc.id;
                  return (
                    <React.Fragment key={acc.id}>
                      <tr style={{ animationDelay: `${Math.min(rowIndex, 10) * 35}ms` }} className="animate-list-in border-b border-slate-100 dark:border-slate-800/70 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition">
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={selected.includes(acc.id)}
                            onChange={() => toggleSelected(acc.id)}
                            className="w-4 h-4 accent-indigo-600"
                          />
                        </td>
                        <td className="px-2 py-3">
                          <button
                            type="button"
                            onClick={() => setExpanded(isOpen ? null : acc.id)}
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-300 transition"
                          >
                            {isOpen ? <ChevronDown className="w-3.5 h-3.5 text-indigo-500" /> : <ChevronRight className="w-3.5 h-3.5 text-indigo-500" />}
                            {acc.email}
                          </button>
                        </td>
                        <td className="px-2 py-3">
                          {restricted ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-600 dark:text-amber-400">
                              <AlertTriangle className="w-3.5 h-3.5" /> Restricted
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Unrestricted
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-3 w-56">
                          <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                            {formatBytes(used)} / {formatBytes(allocated)} / {pct.toFixed(2)}%
                          </p>
                          <div className="mt-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                              style={{ width: `${Math.max(pct, used > 0 ? 2 : 0)}%` }}
                            />
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-2">
                            <button type="button" onClick={() => checkEmail(acc)} className={rowButtonClass}>
                              <ExternalLink className="w-3.5 h-3.5" /> Check Email
                            </button>
                            <Link href={`/email-accounts/manage?accountId=${acc.id}`} className={rowButtonClass}>
                              <Wrench className="w-3.5 h-3.5" /> Manage
                            </Link>
                            <button type="button" onClick={() => setConnectAccount(acc)} className={rowButtonClass}>
                              <Smartphone className="w-3.5 h-3.5" /> Connect Devices
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="border-b border-slate-100 dark:border-slate-800/70 bg-slate-50/60 dark:bg-slate-900/40">
                          <td />
                          <td colSpan={4} className="px-2 py-3">
                            <div className="flex flex-wrap gap-x-8 gap-y-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                              <span>Status: <span className="text-slate-800 dark:text-slate-100">{acc.status}</span></span>
                              <span>Emails stored: <span className="text-slate-800 dark:text-slate-100">{acc.emailCount ?? 0}</span></span>
                              {acc.displayName && <span>Display name: <span className="text-slate-800 dark:text-slate-100">{acc.displayName}</span></span>}
                              {acc.createdAt && (
                                <span>Created: <span className="text-slate-800 dark:text-slate-100">{new Date(acc.createdAt).toLocaleDateString()}</span></span>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">Create Email Account</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">New mailbox on {domain || 'this domain'}.</p>
              </div>
              <button type="button" onClick={() => setShowCreate(false)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className={labelClass}>Email Address</label>
              <div className="flex items-center gap-2">
                <input
                  value={createForm.username}
                  onChange={(e) => setCreateForm({ ...createForm, username: e.target.value.replace(/[^a-zA-Z0-9._-]/g, '') })}
                  placeholder="username"
                  className={inputClass}
                />
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">@{domain}</span>
              </div>
            </div>
            <div>
              <label className={labelClass}>Password (min 8 characters)</label>
              <input
                type="text"
                value={createForm.password}
                onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                placeholder="Set the mailbox password"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Storage</label>
              <select
                value={createForm.quotaGb}
                onChange={(e) => setCreateForm({ ...createForm, quotaGb: e.target.value })}
                className={inputClass}
              >
                <option value="1">1 GB</option>
                <option value="2">2 GB</option>
                <option value="5">5 GB</option>
                <option value="10">10 GB</option>
              </select>
            </div>
            {createError && <p className="text-xs font-bold text-red-600 dark:text-red-400">{createError}</p>}
            <button
              type="button"
              onClick={submitCreate}
              disabled={createBusy}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-sm font-extrabold transition flex items-center justify-center gap-2"
            >
              {createBusy && <Loader2 className="w-4 h-4 animate-spin" />}
              Create Account
            </button>
          </div>
        </div>
      )}

      {manageAccount && (
        <MailboxSettingsModal
          isOpen={true}
          accountId={manageAccount.id}
          email={manageAccount.email}
          onClose={() => setManageAccount(null)}
          onDeleted={() => { setManageAccount(null); fetchAccounts(); }}
        />
      )}

      {connectAccount && (
        <ConnectAppsModal
          isOpen={true}
          accountId={connectAccount.id}
          email={connectAccount.email}
          onClose={() => setConnectAccount(null)}
        />
      )}
    </DashboardShell>
  );
}
