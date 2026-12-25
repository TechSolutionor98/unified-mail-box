'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, Download, Eye, RefreshCw, ScrollText, Search } from 'lucide-react';
import { api } from '@/lib/api';

// Plain-English labels for audit actions. Unknown actions fall back to a
// humanised version of the raw code, so nothing is hidden.
const ACTION_LABELS: Record<string, string> = {
  USER_LOGIN_SUCCESS: 'Logged in',
  ADMIN_LOGIN_SUCCESS: 'Admin logged in',
  WEBMAIL_LOGIN_SUCCESS: 'Webmail login',
  USER_PASSWORD_CHANGED: 'Changed own password',
  USER_EMAIL_CHANGED_OTP: 'Changed login email',
  ADMIN_USER_PASSWORD_RESET: 'Password reset by admin',
  SUB_USER_PASSWORD_RESET: 'User password reset',
  SUB_USER_CREATED: 'User added',
  SUB_USER_DELETED: 'User removed',
  SUB_USER_INVITE_ACCEPTED: 'Invitation accepted',
  SUB_USER_INVITE_DECLINED: 'Invitation cancelled',
  SUB_USER_INVITE_RESENT: 'Invitation resent',
  SUB_USER_DOMAIN_ACCESS_UPDATED: 'User domain access updated',
  SUB_USER_ACCESS_LEVEL_UPDATED: 'User access level changed',
  ADMIN_BUSINESS_CREATED: 'Business created by admin',
  ADMIN_BUSINESS_UPDATED: 'Business details updated by admin',
  ADMIN_BUSINESS_DELETED: 'Business deleted by admin',
  ADMIN_USER_CREATED: 'Account created by admin',
  ADMIN_USER_DOMAINS_UPDATED: 'Domains updated by admin',
  ADMIN_DOMAIN_ASSIGNED: 'Domain assigned',
  ADMIN_DOMAIN_UNASSIGNED: 'Domain unassigned',
  ADMIN_PACKAGE_ASSIGNED: 'Package assigned',
  PACKAGE_REQUESTED: 'Package requested',
  ADMIN_UPDATED_USER_STORAGE: 'Storage quota updated by admin',
  ADMIN_IMPERSONATION_START: 'Super Admin entered panel (Login as)',
  ADMIN_IMPERSONATION_HANDOFF_EXCHANGED: 'Super Admin entered panel (Login as)',
  ADMIN_IMPERSONATION_STOP: 'Super Admin left panel (Back to Admin)',
  EMAIL_SENT: 'Email sent',
  EMAIL_ACCOUNT_CONNECTED: 'Mailbox connected',
  EMAIL_ACCOUNT_DISCONNECTED: 'Mailbox removed',
  EMAIL_CONNECTION_REQUESTED: 'Mailbox requested',
  OAUTH_ACCOUNT_CONNECTED: 'Mailbox connected (OAuth)',
  OAUTH_ACCOUNT_RECONNECTED: 'Mailbox reconnected (OAuth)',
  ADMIN_PROVISIONED_EMAIL_ACCOUNT: 'Mailbox provisioned by admin',
  ADMIN_REJECTED_EMAIL_REQUEST: 'Mailbox request rejected by admin',
  ADMIN_MAILBOX_ASSIGNED: 'Mailbox assigned by admin',
  ADMIN_MAILBOX_UNLINKED: 'Mailbox unlinked by admin',
  HOSTINGER_MAILBOX_PASSWORD_CHANGED: 'Mailbox password changed',
  HOSTINGER_MAILBOX_PASSWORD_SAVED: 'Mailbox password saved',
  HOSTINGER_MAILBOX_DELETED: 'Mailbox deleted',
  HOSTINGER_ALIAS_CREATED: 'Alias created',
  HOSTINGER_ALIAS_DELETED: 'Alias deleted',
  HOSTINGER_FORWARDER_CREATED: 'Forwarder created',
  HOSTINGER_FORWARDER_DELETED: 'Forwarder deleted',
  HOSTINGER_FORWARDER_UPDATED: 'Forwarder updated',
  HOSTINGER_AUTOREPLY_CREATED: 'Auto-reply created',
  HOSTINGER_AUTOREPLY_UPDATED: 'Auto-reply updated',
  HOSTINGER_CATCHALL_ENABLED: 'Catch-all enabled',
  HOSTINGER_CATCHALL_DISABLED: 'Catch-all disabled',
  DNS_RECORD_ADDED: 'DNS record added',
  DNS_RECORD_UPDATED: 'DNS record updated',
  DNS_RECORD_DELETED: 'DNS record deleted',
  MAILBOX_RESTRICTIONS_UPDATED: 'Mailbox restrictions updated',
  DOMAIN_REQUEST_CREATED: 'Domain requested',
  ADMIN_DOMAIN_REQUEST_APPROVED: 'Domain request approved',
  ADMIN_DOMAIN_REQUEST_REJECTED: 'Domain request rejected',
  ADMIN_DOMAIN_ADD_TO_HOSTINGER: 'Domain added to Hostinger',
  ADMIN_DNS_SENT_TO_CLIENT: 'DNS sent to client',
  USER_DOMAIN_CANCELLED: 'Domain plan cancelled',
  ADMIN_ANNOUNCEMENT_SENT: 'Announcement email sent',
  SUPER_SETTINGS_UPDATED: 'Super Admin settings updated'
};

export function actionLabel(action: string): string {
  if (ACTION_LABELS[action]) return ACTION_LABELS[action];
  return action
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

interface LogRow {
  id: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, any>;
  ip: string | null;
  createdAt: string;
  actor: { id: string; name: string | null; email: string; role: string; parentId: string | null; accessLevel: string | null } | null;
  targetUser: { id: string; name: string | null; email: string } | null;
  impersonatedBy: { adminId: string; adminName: string | null; adminEmail: string } | null;
}

interface BusinessOption {
  id: string;
  name: string | null;
  email: string;
  businessName?: string | null;
}

function detailsText(log: LogRow): string {
  const m = log.metadata || {};
  const parts: string[] = [];
  if (m.email) parts.push(String(m.email));
  if (m.domain) parts.push(String(m.domain));
  if (m.package) parts.push(`Package: ${m.package}`);
  if (m.type && m.name) parts.push(`${m.type} ${m.name}`);
  if (m.alias) parts.push(String(m.alias));
  if (m.destination) parts.push(`To: ${m.destination}`);
  if (m.from && m.to && log.action.includes('ACCESS_LEVEL')) parts.push(`${m.from} -> ${m.to}`);
  if (m.subject) parts.push(String(m.subject));
  if (log.targetUser && log.actor && log.targetUser.id !== log.actor.id) {
    parts.push(`For: ${log.targetUser.name || log.targetUser.email}`);
  }
  return parts.join(' · ') || '-';
}

const inputClass =
  'bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition';

/**
 * Business activity logs for Super Admin. With a fixed businessId it is
 * the View Business section; without one it shows a business picker
 * (sidebar Logs tab). Dropdowns open downward below the input.
 */
export function AdminBusinessLogs({ businessId: fixedBusinessId }: { businessId?: string }) {
  const [businesses, setBusinesses] = useState<BusinessOption[]>([]);
  const [businessId, setBusinessId] = useState(fixedBusinessId || '');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [users, setUsers] = useState<Array<{ id: string; name: string | null; email: string; roleLabel: string }>>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [userFilter, setUserFilter] = useState('');
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  useEffect(() => {
    if (fixedBusinessId) return;
    api
      .get('/admin/businesses')
      .then((res) => {
        const list = (res.data?.data || []) as BusinessOption[];
        setBusinesses(list);
        if (list.length > 0) setBusinessId((prev) => prev || list[0].id);
      })
      .catch(() => setError('Failed to load businesses'));
  }, [fixedBusinessId]);

  const fetchLogs = useCallback(
    async (nextPage: number, append: boolean) => {
      if (!businessId) return;
      setLoading(true);
      setError(null);
      try {
        const params: Record<string, string> = { page: String(nextPage), pageSize: '25' };
        if (search.trim()) params.search = search.trim();
        if (userFilter) params.userId = userFilter;
        if (fromDate) params.from = new Date(`${fromDate}T00:00:00`).toISOString();
        if (toDate) params.to = new Date(`${toDate}T23:59:59`).toISOString();
        const res = await api.get(`/admin/businesses/${businessId}/logs`, { params });
        const data = res.data?.data;
        setLogs((prev) => (append ? [...prev, ...(data?.logs || [])] : data?.logs || []));
        setUsers(data?.users || []);
        setTotal(data?.pagination?.total || 0);
        setTotalPages(data?.pagination?.totalPages || 1);
        setPage(nextPage);
      } catch (err: any) {
        setError(err?.response?.data?.error || 'Failed to load logs');
      } finally {
        setLoading(false);
      }
    },
    [businessId, search, userFilter, fromDate, toDate]
  );

  useEffect(() => {
    fetchLogs(1, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId, userFilter, fromDate, toDate]);

  const exportCsv = () => {
    const header = 'Date/Time,User,Email,Action,Details,Via,IP\n';
    const rows = logs
      .map((log) => {
        const via = log.impersonatedBy
          ? `Login as by ${log.impersonatedBy.adminName || log.impersonatedBy.adminEmail}`
          : 'Direct';
        const cells = [
          new Date(log.createdAt).toLocaleString('en-GB'),
          log.actor?.name || '',
          log.actor?.email || '',
          actionLabel(log.action),
          detailsText(log),
          via,
          log.ip || ''
        ];
        return cells.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',');
      })
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'business-logs.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectedBusiness = businesses.find((b) => b.id === businessId);
  const selectedUser = users.find((u) => u.id === userFilter);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {!fixedBusinessId && (
          <div className="relative">
            <button
              type="button"
              onClick={() => { setPickerOpen((v) => !v); setUserMenuOpen(false); }}
              className={`${inputClass} inline-flex items-center gap-2 min-w-[220px] justify-between`}
            >
              <span className="truncate">
                {selectedBusiness
                  ? selectedBusiness.businessName || selectedBusiness.name || selectedBusiness.email
                  : 'Select business'}
              </span>
              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
            </button>
            {pickerOpen && (
              <div className="absolute left-0 top-full mt-2 w-72 max-h-72 overflow-y-auto rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-2xl py-1.5 z-40">
                {businesses.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => { setBusinessId(b.id); setUserFilter(''); setPickerOpen(false); }}
                    className="w-full px-4 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800/70 transition"
                  >
                    <span className="block text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                      {b.businessName || b.name || b.email}
                    </span>
                    <span className="block text-[11px] text-slate-400 truncate">{b.email}</span>
                  </button>
                ))}
                {businesses.length === 0 && (
                  <p className="px-4 py-3 text-xs font-bold text-slate-400">No businesses yet</p>
                )}
              </div>
            )}
          </div>
        )}

        <div className="relative">
          <button
            type="button"
            onClick={() => { setUserMenuOpen((v) => !v); setPickerOpen(false); }}
            className={`${inputClass} inline-flex items-center gap-2 min-w-[170px] justify-between`}
          >
            <span className="truncate">{selectedUser ? selectedUser.name || selectedUser.email : 'All users'}</span>
            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
          </button>
          {userMenuOpen && (
            <div className="absolute left-0 top-full mt-2 w-64 max-h-72 overflow-y-auto rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-2xl py-1.5 z-40">
              <button
                type="button"
                onClick={() => { setUserFilter(''); setUserMenuOpen(false); }}
                className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition"
              >
                All users
              </button>
              {users.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => { setUserFilter(u.id); setUserMenuOpen(false); }}
                  className="w-full px-4 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800/70 transition"
                >
                  <span className="block text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                    {u.name || u.email} <span className="text-slate-400 font-semibold">({u.roleLabel})</span>
                  </span>
                  <span className="block text-[11px] text-slate-400 truncate">{u.email}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') fetchLogs(1, false); }}
            placeholder="Search action (e.g. login, mailbox)..."
            className={`${inputClass} w-56 pl-9`}
          />
        </div>
        <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className={inputClass} title="From date" />
        <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className={inputClass} title="To date" />
        <button
          type="button"
          onClick={() => fetchLogs(1, false)}
          className="press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-bold shadow-sm transition whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Search
        </button>
        <button
          type="button"
          onClick={exportCsv}
          disabled={logs.length === 0}
          className="press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-green-600 text-white text-xs font-bold shadow-sm transition whitespace-nowrap disabled:opacity-40"
        >
          <Download className="w-3.5 h-3.5" /> Export CSV
        </button>
        <span className="text-[11px] font-bold text-slate-400 ml-auto">
          Showing {logs.length} of {total} entries
        </span>
      </div>

      {error && (
        <p className="mt-3 text-xs font-bold text-red-600 dark:text-red-400">{error}</p>
      )}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[980px] text-left text-[13px]">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-[11px] uppercase tracking-wide">
              <th className="py-2.5 px-3 font-extrabold whitespace-nowrap">Date / Time</th>
              <th className="py-2.5 px-3 font-extrabold">User</th>
              <th className="py-2.5 px-3 font-extrabold">Action</th>
              <th className="py-2.5 px-3 font-extrabold">Details</th>
              <th className="py-2.5 px-3 font-extrabold">Via</th>
              <th className="py-2.5 px-3 font-extrabold">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-xs font-bold text-slate-400">
                  {loading ? 'Loading logs...' : 'No logs found for this business yet.'}
                </td>
              </tr>
            ) : (
              logs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/40 transition align-middle">
                  <td className="py-3 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString('en-GB', {
                      day: '2-digit', month: 'short', year: 'numeric',
                      hour: '2-digit', minute: '2-digit'
                    })}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <span className="block font-bold text-slate-800 dark:text-slate-100">
                      {log.actor?.name || log.actor?.email || '-'}
                    </span>
                    <span className="block text-[11px] text-slate-400">{log.actor?.email}</span>
                  </td>
                  <td className="py-3 px-3 font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                    {actionLabel(log.action)}
                  </td>
                  <td className="py-3 px-3 text-slate-600 dark:text-slate-300">{detailsText(log)}</td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    {log.impersonatedBy ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-extrabold border bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30">
                        <Eye className="w-3 h-3" /> Login as by {log.impersonatedBy.adminName || log.impersonatedBy.adminEmail}
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-slate-400">Direct</span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-slate-500 dark:text-slate-400 font-mono text-[11px] whitespace-nowrap">
                    {log.ip || '-'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {page < totalPages && (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            disabled={loading}
            onClick={() => fetchLogs(page + 1, true)}
            className="press inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c121e] text-xs font-extrabold text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition disabled:opacity-40"
          >
            <ScrollText className="w-3.5 h-3.5" /> {loading ? 'Loading...' : 'Load more'}
          </button>
        </div>
      )}
    </div>
  );
}
