'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  RefreshCw,
  Search,
  Globe,
  Mail,
  UserPlus,
  X,
  ChevronDown,
  ChevronRight,
  AlertCircle,
  CheckCircle2,
  Link2,
  Users
} from 'lucide-react';
import { api } from '@/lib/api';

interface SimpleUser {
  id: string;
  name: string;
  email: string;
}

interface LinkedUser extends SimpleUser {
  accountId: string;
  status: string;
}

interface MailboxRow {
  id: string;
  address: string;
  status: 'active' | 'suspended';
  statusReason: string | null;
  storageUsedKb: number;
  storageQuotaKb: number;
  linkedTo: LinkedUser[];
}

interface DomainRow {
  orderId: string;
  domain: string;
  orderStatus: 'pending_setup' | 'active' | 'suspended';
  planName: string | null;
  isTrial: boolean;
  expiresAt: string | null;
  mailboxesError: string | null;
  assignedUsers: Array<SimpleUser & { assignmentId: string }>;
  mailboxes: MailboxRow[];
}

interface Overview {
  domains: DomainRow[];
  totals: { domains: number; mailboxes: number; unlinkedMailboxes: number };
}

interface Assignment {
  id: string;
  domain: string;
  user: SimpleUser;
}

const errMsg = (err: any, fallback: string) => err?.response?.data?.error || err?.message || fallback;

const kbToHuman = (kb: number) => {
  if (!kb || kb <= 0) return '0 MB';
  if (kb < 1024 * 1024) return `${(kb / 1024).toFixed(1)} MB`;
  return `${(kb / (1024 * 1024)).toFixed(2)} GB`;
};

const selectCls =
  'bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition min-w-0';
const smallBtn =
  'press px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 shadow-md shadow-indigo-600/20 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold transition flex items-center gap-1.5 shrink-0';

const statusBadge = (status: string) =>
  status === 'active'
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/30'
    : status === 'pending_setup'
      ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/30'
      : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-400 dark:border-red-500/30';

const userLabel = (u: SimpleUser) => (u.name ? `${u.name} (${u.email})` : u.email);

export const AdminHostingerMailboxes: React.FC = () => {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [users, setUsers] = useState<SimpleUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // Per-domain / per-mailbox "assign to user" selections
  const [domainUserPick, setDomainUserPick] = useState<Record<string, string>>({});
  const [mailboxUserPick, setMailboxUserPick] = useState<Record<string, string>>({});

  // Manual assignment (for domains not on Hostinger yet)
  const [manualDomain, setManualDomain] = useState('');
  const [manualUser, setManualUser] = useState('');

  useEffect(() => {
    loadAll();
  }, []);

  const loadAll = async () => {
    setLoading(true);
    setLoadError(null);
    const [ov, asg, us] = await Promise.allSettled([
      api.get('/admin/hostinger/mailboxes'),
      api.get('/admin/domain-assignments'),
      api.get('/admin/users')
    ]);
    if (ov.status === 'fulfilled') {
      const data: Overview = ov.value.data?.data;
      setOverview(data);
      setExpanded((prev) => (prev.size === 0 && data?.domains.length <= 3 ? new Set(data.domains.map((d) => d.orderId)) : prev));
    } else {
      setOverview(null);
      setLoadError(errMsg(ov.reason, 'Could not load mailboxes from Hostinger'));
    }
    if (asg.status === 'fulfilled') setAssignments(asg.value.data?.data || []);
    if (us.status === 'fulfilled') {
      setUsers((us.value.data?.data || []).map((u: any) => ({ id: u.id, name: u.name, email: u.email })));
    }
    setLoading(false);
  };

  const run = async (fn: () => Promise<any>, fallback: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fn();
      setFeedback({ type: 'success', message: res?.data?.message || fallback });
      await loadAll();
      return true;
    } catch (err: any) {
      setFeedback({ type: 'error', message: errMsg(err, 'Something went wrong') });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const assignDomain = async (domain: string, userId: string) => {
    if (!userId) return;
    const ok = await run(() => api.post('/admin/domain-assignments', { domain, userId }), 'Domain assigned');
    if (ok) setDomainUserPick((p) => ({ ...p, [domain]: '' }));
  };

  const unassignDomain = (assignmentId: string, label: string) => {
    if (
      !window.confirm(
        `Remove this domain assignment for ${label}?\n\nMailboxes of this domain that were linked automatically will be removed from their dashboard (they stay on Hostinger).`
      )
    )
      return;
    run(() => api.delete(`/admin/domain-assignments/${assignmentId}`), 'Assignment removed');
  };

  const assignMailbox = async (orderId: string, mailboxId: string) => {
    const userId = mailboxUserPick[mailboxId];
    if (!userId) return;
    const ok = await run(() => api.post('/admin/hostinger/mailboxes/assign', { orderId, mailboxId, userId }), 'Mailbox assigned');
    if (ok) setMailboxUserPick((p) => ({ ...p, [mailboxId]: '' }));
  };

  const unlinkMailbox = (link: LinkedUser, address: string) => {
    if (
      !window.confirm(
        `Remove ${address} from ${link.email}'s dashboard?\n\nThe mailbox stays on Hostinger, but the emails synced into this platform for that user are deleted.`
      )
    )
      return;
    run(() => api.delete(`/admin/hostinger/linked-accounts/${link.accountId}`), 'Mailbox unlinked');
  };

  const hostingerDomains = useMemo(() => new Set((overview?.domains || []).map((d) => d.domain)), [overview]);
  const otherAssignments = assignments.filter((a) => !hostingerDomains.has(a.domain));

  const filteredDomains = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!overview) return [];
    if (!q) return overview.domains;
    return overview.domains
      .map((d) =>
        d.domain.includes(q) ? d : { ...d, mailboxes: d.mailboxes.filter((m) => m.address.toLowerCase().includes(q)) }
      )
      .filter((d) => d.domain.includes(q) || d.mailboxes.length > 0);
  }, [overview, search]);

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const userOptions = (exclude: string[] = []) =>
    users
      .filter((u) => !exclude.includes(u.id))
      .map((u) => (
        <option key={u.id} value={u.id}>
          {userLabel(u)}
        </option>
      ));

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 animate-rise p-5 rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200/90 dark:border-slate-800 shadow-sm shadow-slate-900/[0.03]">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <span className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200">
            <Globe className="w-4 h-4 text-blue-500" /> {overview?.totals.domains ?? 0} domains
          </span>
          <span className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200">
            <Mail className="w-4 h-4 text-indigo-500" /> {overview?.totals.mailboxes ?? 0} mailboxes
          </span>
          {/* {(overview?.totals.unlinkedMailboxes ?? 0) > 0 && (
            <span className="text-amber-600 dark:text-amber-400 font-bold">{overview?.totals.unlinkedMailboxes} not linked to any user</span>
          )} */}
        </div>
        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search domain or mailbox…"
              className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition"
            />
          </div>
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl text-xs flex items-start gap-2 border ${feedback.type === 'success'
            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30'
            : 'bg-red-50 text-red-800 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30'
            }`}
        >
          {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span className="flex-1">{feedback.message}</span>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {loading && !overview ? (
        <div className="py-16 flex flex-col items-center gap-3 text-slate-500 text-sm">
          <RefreshCw className="w-6 h-6 animate-spin text-indigo-500" />
          Loading mailboxes from Hostinger…
        </div>
      ) : loadError ? (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{loadError}</span>
        </div>
      ) : filteredDomains.length === 0 ? (
        <p className="text-center text-sm text-slate-500 py-12">
          {search ? 'Nothing matches your search.' : 'No email domains found on your Hostinger account.'}
        </p>
      ) : (
        <div className="space-y-3">
          {filteredDomains.map((d) => {
            const isOpen = expanded.has(d.orderId) || Boolean(search);
            const assignedIds = d.assignedUsers.map((u) => u.id);
            return (
              <div key={d.orderId} className="card-hover rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200/90 dark:border-slate-800 shadow-sm shadow-slate-900/[0.03] overflow-hidden">
                {/* Domain header */}
                <div className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggle(d.orderId)}
                      className="flex items-center gap-2 font-extrabold text-sm text-slate-900 dark:text-white font-mono hover:text-indigo-600"
                    >
                      {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      {d.domain || '(no domain)'}
                    </button>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${statusBadge(d.orderStatus)}`}>
                      {d.orderStatus.replace('_', ' ')}
                    </span>
                    {/* {d.planName && <span className="text-[11px] text-slate-500">{d.planName}{d.isTrial ? ' · trial' : ''}</span>} */}
                    <span className="text-[11px] text-slate-400">· {d.mailboxes.length} mailbox{d.mailboxes.length === 1 ? '' : 'es'}</span>
                    {d.expiresAt && (
                      <span className="text-[11px] text-slate-400">· expires {new Date(d.expiresAt).toLocaleDateString()}</span>
                    )}
                  </div>

                  {/* Domain assignments */}
                  <div className="flex flex-col lg:flex-row lg:items-center gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 flex-1">
                      <span className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" /> Assigned to:
                      </span>
                      {d.assignedUsers.length === 0 ? (
                        <span className="text-[11px] text-slate-400 italic">nobody yet</span>
                      ) : (
                        d.assignedUsers.map((u) => (
                          <span
                            key={u.assignmentId}
                            className="pl-2.5 pr-1 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/30 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1"
                          >
                            {u.email}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => unassignDomain(u.assignmentId, u.email)}
                              className="p-0.5 rounded-full hover:bg-indigo-200/60 dark:hover:bg-indigo-500/30"
                              aria-label={`Unassign ${d.domain} from ${u.email}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={domainUserPick[d.domain] || ''}
                        onChange={(e) => setDomainUserPick((p) => ({ ...p, [d.domain]: e.target.value }))}
                        className={`${selectCls} w-56`}
                      >
                        <option value="">Select user…</option>
                        {userOptions(assignedIds)}
                      </select>
                      <button
                        type="button"
                        disabled={busy || !domainUserPick[d.domain] || !d.domain}
                        onClick={() => assignDomain(d.domain, domainUserPick[d.domain])}
                        className={smallBtn}
                      >
                        <UserPlus className="w-3.5 h-3.5" /> Assign domain
                      </button>
                    </div>
                  </div>
                </div>

                {/* Mailboxes */}
                {isOpen && (
                  <div className="border-t border-slate-200 dark:border-slate-800">
                    {d.mailboxesError ? (
                      <p className="p-4 text-xs text-red-600">Could not load mailboxes: {d.mailboxesError}</p>
                    ) : d.mailboxes.length === 0 ? (
                      <p className="p-4 text-xs text-slate-400">No mailboxes on this domain yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {d.mailboxes.map((m) => {
                          const linkedIds = m.linkedTo.map((l) => l.id);
                          return (
                            <div key={m.id} className="px-4 py-3 flex flex-col xl:flex-row xl:items-center gap-3">
                              <div className="flex-1 min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-sm font-bold text-slate-800 dark:text-slate-100 truncate">{m.address}</span>
                                  {m.status !== 'active' && (
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${statusBadge(m.status)}`}>
                                      {m.status}
                                    </span>
                                  )}
                                  <span className="text-[11px] text-slate-400 font-mono">
                                    {kbToHuman(m.storageUsedKb)} / {kbToHuman(m.storageQuotaKb)}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[11px] text-slate-500 flex items-center gap-1">
                                    <Link2 className="w-3 h-3" /> Linked to:
                                  </span>
                                  {m.linkedTo.length === 0 ? (
                                    <span className="text-[11px] text-amber-600 dark:text-amber-400 font-bold">not linked</span>
                                  ) : (
                                    m.linkedTo.map((l) => (
                                      <span
                                        key={l.accountId}
                                        className="pl-2 pr-1 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-200 flex items-center gap-1"
                                      >
                                        {l.email}
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() => unlinkMailbox(l, m.address)}
                                          className="p-0.5 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700"
                                          aria-label={`Unlink ${m.address} from ${l.email}`}
                                        >
                                          <X className="w-3 h-3" />
                                        </button>
                                      </span>
                                    ))
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <select
                                  value={mailboxUserPick[m.id] || ''}
                                  onChange={(e) => setMailboxUserPick((p) => ({ ...p, [m.id]: e.target.value }))}
                                  className={`${selectCls} w-56`}
                                >
                                  <option value="">Assign mailbox to…</option>
                                  {userOptions(linkedIds)}
                                </select>
                                <button
                                  type="button"
                                  disabled={busy || !mailboxUserPick[m.id]}
                                  onClick={() => assignMailbox(d.orderId, m.id)}
                                  className={smallBtn}
                                >
                                  Assign
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Manual domain assignment & domains not on Hostinger */}
      <div className="animate-rise p-5 rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200/90 dark:border-slate-800 shadow-sm shadow-slate-900/[0.03] space-y-3">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Assign any domain</h3>
          <p className="text-[11px] text-slate-500">
            Use this for a domain that is not on Hostinger yet. Once it is added in hPanel, the user can create mailboxes in it.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={manualDomain}
            onChange={(e) => setManualDomain(e.target.value)}
            placeholder="example.com"
            className={`${selectCls} flex-1 font-mono`}
          />
          <select value={manualUser} onChange={(e) => setManualUser(e.target.value)} className={`${selectCls} sm:w-64`}>
            <option value="">Select user…</option>
            {userOptions()}
          </select>
          <button
            type="button"
            disabled={busy || !manualDomain.trim() || !manualUser}
            onClick={async () => {
              const ok = await run(
                () => api.post('/admin/domain-assignments', { domain: manualDomain.trim(), userId: manualUser }),
                'Domain assigned'
              );
              if (ok) setManualDomain('');
            }}
            className={smallBtn}
          >
            <UserPlus className="w-3.5 h-3.5" /> Assign
          </button>
        </div>

        {otherAssignments.length > 0 && (
          <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <p className="text-[11px] font-bold text-slate-500">Assigned domains not on Hostinger yet</p>
            <div className="flex flex-wrap gap-1.5">
              {otherAssignments.map((a) => (
                <span
                  key={a.id}
                  className="pl-2.5 pr-1 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-200 flex items-center gap-1"
                >
                  <span className="font-mono">{a.domain}</span> → {a.user.email}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => unassignDomain(a.id, a.user.email)}
                    className="p-0.5 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700"
                    aria-label={`Unassign ${a.domain} from ${a.user.email}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
