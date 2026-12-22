'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { X, Search, Globe, Plus, RefreshCw, AlertCircle, Check } from 'lucide-react';
import { api } from '@/lib/api';

export interface CachedHostingerDomain {
  domain: string;
  orderId: string;
  status: 'pending_setup' | 'active' | 'suspended';
  planName: string | null;
  isTrial: boolean;
  expiresAt: string | null;
  mailboxCount: number | null;
}

interface AssignDomainsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: { id: string; name?: string | null; email: string; domains: string[] } | null;
  hostingerDomains: CachedHostingerDomain[];
  /** Users per domain (to show "also assigned to N users"). */
  domainUserCounts: Record<string, number>;
  onSaved: (message: string) => void;
}

const DOMAIN_PATTERN = /^(?=.{3,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))*\.[a-z]{2,63}$/;

export const AssignDomainsModal: React.FC<AssignDomainsModalProps> = ({
  isOpen,
  onClose,
  user,
  hostingerDomains,
  domainUserCounts,
  onSaved
}) => {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [customDomain, setCustomDomain] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && user) {
      setSelected(new Set(user.domains));
      setSearch('');
      setCustomDomain('');
      setError(null);
    }
    // Only reset when the modal opens for a (different) user — not on every parent re-render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, user?.id]);

  // Hostinger domains + any already-assigned / custom domains not on Hostinger
  const allDomains = useMemo(() => {
    const known = new Map(hostingerDomains.map((d) => [d.domain, d]));
    const extras = Array.from(selected).filter((d) => !known.has(d));
    return [
      ...hostingerDomains.map((d) => ({ domain: d.domain, info: d as CachedHostingerDomain | null })),
      ...extras.sort().map((d) => ({ domain: d, info: null }))
    ];
  }, [hostingerDomains, selected]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? allDomains.filter((d) => d.domain.includes(q)) : allDomains;
  }, [allDomains, search]);

  if (!isOpen || !user) return null;

  const toggle = (domain: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(domain)) next.delete(domain);
      else next.add(domain);
      return next;
    });

  const addCustom = () => {
    const clean = customDomain.trim().toLowerCase().replace(/^@/, '').replace(/\.$/, '');
    if (!DOMAIN_PATTERN.test(clean)) {
      setError(`"${customDomain}" is not a valid domain name.`);
      return;
    }
    setError(null);
    setSelected((prev) => new Set(prev).add(clean));
    setCustomDomain('');
  };

  const allVisibleSelected = visible.length > 0 && visible.every((d) => selected.has(d.domain));
  const toggleAllVisible = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      visible.forEach((d) => (allVisibleSelected ? next.delete(d.domain) : next.add(d.domain)));
      return next;
    });

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await api.put(`/admin/users/${user.id}/domains`, { domains: Array.from(selected) });
      onSaved(res.data?.message || 'Domains updated');
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to update domains');
    } finally {
      setSaving(false);
    }
  };

  const original = new Set(user.domains);
  const changes =
    Array.from(selected).filter((d) => !original.has(d)).length + user.domains.filter((d) => !selected.has(d)).length;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4" onClick={onClose}>
      <div
        className="w-full max-w-xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-[#090d16]">
          <div className="min-w-0">
            <h2 className="font-extrabold text-slate-900 dark:text-white text-base flex items-center gap-2">
              <Globe className="w-4 h-4 text-purple-500" /> Assign domains to {user.name || user.email}
            </h2>
            <p className="text-xs text-slate-500 truncate">
              {user.email} · tick the domains this business will use
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search + custom domain */}
        <div className="p-4 space-y-2 border-b border-slate-200 dark:border-slate-800">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search domains… (ticked = assigned to this business)"
              className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="flex gap-2">
            <input
              value={customDomain}
              onChange={(e) => setCustomDomain(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addCustom();
                }
              }}
              placeholder="Add another domain (e.g. client-site.com)"
              className="flex-1 bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
            />
            <button
              type="button"
              onClick={addCustom}
              disabled={!customDomain.trim()}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
          {error && (
            <p className="text-xs text-red-600 dark:text-red-400 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5" /> {error}
            </p>
          )}
        </div>

        {/* Domain list */}
        <div className="flex-1 overflow-y-auto">
          {hostingerDomains.length === 0 && (
            <p className="px-4 pt-4 text-[11px] text-amber-600 dark:text-amber-400">
              No Hostinger domains synced yet. Close this and press &quot;Sync Domains&quot;, or add a domain above.
            </p>
          )}
          {visible.length > 0 && (
            <button
              type="button"
              onClick={toggleAllVisible}
              className="w-full px-4 py-2 text-left text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:bg-slate-50 dark:hover:bg-slate-900/40"
            >
              {allVisibleSelected ? 'Unselect all shown' : `Select all shown (${visible.length})`}
            </button>
          )}
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {visible.map(({ domain, info }) => {
              const checked = selected.has(domain);
              const others = (domainUserCounts[domain] || 0) - (original.has(domain) ? 1 : 0);
              return (
                <label
                  key={domain}
                  className={`px-4 py-2.5 flex items-center gap-3 cursor-pointer transition ${
                    checked ? 'bg-indigo-50/60 dark:bg-indigo-500/10' : 'hover:bg-slate-50 dark:hover:bg-slate-900/40'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                      checked ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3" />}
                  </span>
                  <input type="checkbox" className="sr-only" checked={checked} onChange={() => toggle(domain)} />
                  <div className="flex-1 min-w-0">
                    <div className="font-mono text-sm font-bold text-slate-800 dark:text-slate-100 truncate">{domain}</div>
                    <div className="text-[11px] text-slate-400 flex flex-wrap gap-x-2">
                      {info ? (
                        <>
                          <span className={info.status === 'active' ? 'text-emerald-600' : 'text-amber-600'}>{info.status.replace('_', ' ')}</span>
                          {info.mailboxCount != null && <span>{info.mailboxCount} mailboxes</span>}
                          {info.planName && <span>{info.planName}</span>}
                        </>
                      ) : (
                        <span className="text-slate-400">not on Hostinger</span>
                      )}
                      {others > 0 && <span className="text-purple-600 dark:text-purple-400">also assigned to {others} other business{others === 1 ? '' : 'es'}</span>}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-[#090d16]">
          <div className="text-xs text-slate-500 space-y-0.5">
            <div>
              {selected.size} selected{changes > 0 ? ` · ${changes} change${changes === 1 ? '' : 's'}` : ''}
            </div>
            <div className="text-[10px] text-slate-400">
              Ticked domains are assigned to this business — all their Hostinger mailboxes appear in its panel.
              Unticking removes the domain from this business.
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving || changes === 0}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5"
            >
              {saving && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
