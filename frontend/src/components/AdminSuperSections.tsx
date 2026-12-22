'use client';

import React, { useEffect, useState } from 'react';
import {
  Package as PackageIcon,
  TicketPercent,
  Megaphone,
  RefreshCw,
  Search,
  Plus,
  X,
  ChevronDown,
  Pencil,
  Trash2,
  Ban,
  CheckCircle2,
  Send,
  ReceiptText
} from 'lucide-react';
import { api } from '@/lib/api';
import { useRouter } from 'next/navigation';
import { formatStorage } from '@/components/StorageInput';

export interface AdminPackage {
  id: string;
  name: string;
  description?: string | null;
  storageGB: number;
  price: number;
  currency: string;
  durationDays: number;
  maxDomains?: number;
  maxSubUsers?: number;
  mailboxesPerDomain?: number;
  priceInterval?: string;
  intervalCount?: number;
  trialDays?: number;
  sortOrder?: number;
  isPrivate?: boolean;
  customSubscriptionLink?: boolean;
  oneTimeOnly?: boolean;
  isPopular?: boolean;
  modules?: { dnsManager?: boolean; subUsers?: boolean; forwarders?: boolean; communicator?: boolean } | null;
  onlyForUsers?: string | null;
  isActive: boolean;
  createdAt: string;
  _count?: { subscriptions: number };
}

const intervalLabel = (p: AdminPackage) =>
  `${p.currency} ${Number(p.price).toFixed(2)} / ${p.intervalCount ?? 1} ${(p.priceInterval || 'months').replace(/^./, (c) => c.toUpperCase())}`;
const limitLabel = (n?: number) => (!n ? '∞' : String(n));
const MODULE_LABELS: Array<[keyof NonNullable<AdminPackage['modules']>, string]> = [
  ['dnsManager', 'DNS Manager'],
  ['subUsers', 'Sub-Users'],
  ['forwarders', 'Forwarders & Autoresponder'],
  ['communicator', 'Communicator']
];

interface Subscription {
  id: string;
  couponCode: string | null;
  discountPercent: number | null;
  startedAt: string;
  expiresAt: string | null;
  status: string;
  user: { id: string; name: string; email: string };
  package: { id: string; name: string; storageGB: number; price: number; currency: string };
}

interface Coupon {
  id: string;
  code: string;
  discountPercent: number;
  maxUses: number | null;
  usedCount: number;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
}

type ToastFn = (type: 'success' | 'error', message: string) => void;

const cardClass =
  'p-5 rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200/90 dark:border-slate-800 shadow-sm shadow-slate-900/[0.03]';
const sectionTitleClass = 'font-extrabold text-base text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5';
const sectionIconClass =
  'w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/25 shrink-0';
const theadClass =
  'sticky top-0 z-10 bg-slate-50/95 dark:bg-[#090d16]/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px] font-extrabold';
const tableWrapClass =
  'animate-rise bg-white dark:bg-[#0c121e] border border-slate-200/90 dark:border-slate-800 rounded-3xl overflow-hidden shadow-sm shadow-slate-900/[0.03]';
const inputClass =
  'w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 dark:text-white placeholder:font-normal placeholder-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition';
const labelClass = 'block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5';
const primaryBtn =
  'press px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-extrabold transition shadow-md shadow-indigo-600/25 disabled:opacity-50 disabled:shadow-none inline-flex items-center justify-center gap-1.5';
const ghostBtn =
  'press px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-transparent text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 hover:border-slate-300 dark:hover:bg-slate-800 dark:hover:border-slate-600 transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap';

function Modal({
  title,
  onClose,
  children
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4" onClick={onClose}>
      <div
        className="animate-pop w-full max-w-md max-h-[92vh] overflow-y-auto rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500">
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Loading({ text }: { text: string }) {
  return (
    <div className="py-12 text-center text-slate-400 flex flex-col items-center justify-center gap-2">
      <RefreshCw className="w-5 h-5 animate-spin text-indigo-500" />
      <p className="text-xs">{text}</p>
    </div>
  );
}

const fmtDate = (d: string | null) => (d ? new Date(d).toLocaleDateString() : '—');

/* ---------------- Packages ---------------- */

export function PackagesSection({ showToast }: { showToast: ToastFn }) {
  const router = useRouter();
  const [packages, setPackages] = useState<AdminPackage[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/packages');
      setPackages(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Failed to load packages');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleActive = async (p: AdminPackage) => {
    try {
      const res = await api.patch(`/admin/packages/${p.id}`, { isActive: !p.isActive });
      showToast('success', res.data?.message || 'Package updated');
      await load();
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Failed to update package');
    }
  };

  const remove = async (p: AdminPackage) => {
    if (!window.confirm(`Delete package "${p.name}"? This cannot be undone.`)) return;
    try {
      const res = await api.delete(`/admin/packages/${p.id}`);
      showToast('success', res.data?.message || 'Package deleted');
      await load();
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Failed to delete package');
    }
  };

  return (
    <div className="space-y-4">
      <div className={`${cardClass} animate-rise flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
        <div>
          <h3 className={sectionTitleClass}>
            <span className={sectionIconClass}><PackageIcon className="w-4 h-4" /></span> Packages
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
            Define storage plans and assign them to users from All Users. Assigning sets the user&apos;s storage quota.
            Price is recorded only — payment is collected manually.
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <button type="button" onClick={load} className={ghostBtn}>
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <button type="button" onClick={() => router.push('/admin/packages/new')} className={primaryBtn}>
            <Plus className="w-3.5 h-3.5" /> Add New Package
          </button>
        </div>
      </div>

      {loading ? (
        <Loading text="Loading packages..." />
      ) : packages.length === 0 ? (
        <div className={`${cardClass} animate-rise py-14 px-6 text-center flex flex-col items-center gap-3`}>
          <span className="w-14 h-14 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
            <PackageIcon className="w-7 h-7" />
          </span>
          <div>
            <p className="text-sm font-extrabold text-slate-900 dark:text-white">No packages yet</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Add your first package, then assign it to a business from All Businesses.</p>
          </div>
          <button type="button" onClick={() => router.push('/admin/packages/new')} className={primaryBtn}>
            <Plus className="w-3.5 h-3.5" /> Add New Package
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-5 items-stretch">
          {packages.map((p, i) => (
            <div key={p.id} style={{ animationDelay: `${Math.min(i, 8) * 60}ms` }} className={`${cardClass} card-hover animate-rise flex flex-col gap-4 ${p.isActive ? '' : 'opacity-70'} ${p.isPopular ? 'ring-1 ring-amber-300/70 dark:ring-amber-500/30' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                    <PackageIcon className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="font-extrabold text-[15px] text-slate-900 dark:text-white tracking-tight truncate">{p.name}</p>
                    <p className="text-[11px] font-semibold text-slate-400 mt-0.5">{p._count?.subscriptions ?? 0} subscription(s)</p>
                  </div>
                </div>
                <span className="flex flex-wrap gap-1 justify-end">
                  {p.isPopular && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold border bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30">Popular</span>
                  )}
                  {p.isPrivate && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold border bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/10 dark:text-violet-300 dark:border-violet-500/30">Hidden from users</span>
                  )}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                    p.isActive
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30'
                      : 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                  }`}
                >
                  {p.isActive ? 'Active' : 'Inactive'}
                </span>
              </div>
              {p.description && <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{p.description}</p>}
              <div className="flex items-end gap-2">
                <span className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-none">
                  {Number(p.price) === 0 ? 'Free' : `${p.currency} ${Number(p.price).toFixed(2)}`}
                </span>
                <span className="text-[11px] font-bold text-slate-400 pb-0.5">
                  / {p.intervalCount ?? 1} {(p.priceInterval || 'months').replace(/^./, (c) => c.toUpperCase())}
                  {p.trialDays ? ` · ${p.trialDays}d trial` : ''}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800/70 py-2.5 px-1.5">
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white">{formatStorage(p.storageGB * 1024 * 1024 * 1024)}</p>
                  <p className="text-[10px] font-bold text-slate-400">Storage</p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800/70 py-2.5 px-1.5">
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white">{limitLabel(p.maxDomains)}</p>
                  <p className="text-[10px] font-bold text-slate-400">Domains</p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800/70 py-2.5 px-1.5">
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white">{limitLabel(p.maxSubUsers)}</p>
                  <p className="text-[10px] font-bold text-slate-400">Sub-Users</p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800/70 py-2.5 px-1.5">
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white">{limitLabel(p.mailboxesPerDomain ?? 100)}</p>
                  <p className="text-[10px] font-bold text-slate-400">Mailboxes / Domain</p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800/70 py-2.5 px-1.5">
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white">{p.sortOrder ?? 1}</p>
                  <p className="text-[10px] font-bold text-slate-400">Sort Order</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                {MODULE_LABELS.map(([key, label]) => {
                  const on = p.modules?.[key] !== false;
                  return (
                    <span
                      key={key}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        on
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30'
                          : 'bg-slate-100 text-slate-400 border-slate-200 dark:bg-slate-800 dark:border-slate-700 line-through'
                      }`}
                    >
                      {label}
                    </span>
                  );
                })}
                {p.oneTimeOnly && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/30">One time only</span>
                )}
                {p.customSubscriptionLink && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/30">Custom link</span>
                )}
              </div>
              {p.onlyForUsers && (
                <p className="text-[11px] text-slate-400 break-all">Only for: {p.onlyForUsers}</p>
              )}
              <div className="flex flex-wrap gap-2 mt-auto pt-1 border-t border-slate-100 dark:border-slate-800/80">
                <button type="button" onClick={() => router.push(`/admin/packages/new?id=${p.id}`)} className="press px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/10 dark:hover:bg-indigo-500/20 border border-indigo-200 dark:border-indigo-500/30 text-xs font-extrabold text-indigo-700 dark:text-indigo-300 transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
                  <Pencil className="w-3.5 h-3.5" /> Edit
                </button>
                <button type="button" onClick={() => toggleActive(p)} className={ghostBtn}>
                  {p.isActive ? <Ban className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  {p.isActive ? 'Deactivate' : 'Activate'}
                </button>
                <button
                  type="button"
                  onClick={() => remove(p)}
                  className="press px-3.5 py-2 rounded-xl border border-red-200 dark:border-red-500/30 bg-white dark:bg-transparent text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

    </div>
  );
}

/* ---------------- Package Subscriptions ---------------- */

export function SubscriptionsSection({ showToast }: { showToast: ToastFn }) {
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/subscriptions');
      setSubs(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Failed to load subscriptions');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const q = search.trim().toLowerCase();
  const filtered = subs.filter(
    (s) =>
      !q ||
      s.user.email.toLowerCase().includes(q) ||
      s.user.name.toLowerCase().includes(q) ||
      s.package.name.toLowerCase().includes(q) ||
      (s.couponCode || '').toLowerCase().includes(q)
  );

  return (
    <div className="space-y-4">
      <div className={`${cardClass} animate-rise flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
        <div>
          <h3 className={sectionTitleClass}><span className={sectionIconClass}><ReceiptText className="w-4 h-4" /></span> Package Subscription</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
            Which user has which package, when it started and when it expires. Assign packages from All Users.
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search user, package, coupon…" className={`${inputClass} pl-8 w-56`} />
          </div>
          <button type="button" onClick={load} className={ghostBtn}>
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <Loading text="Loading subscriptions..." />
      ) : (
        <div className={tableWrapClass}>
          <div className="overflow-x-auto max-h-[calc(100dvh-19rem)] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className={theadClass}>
                <tr>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Package</th>
                  <th className="py-3 px-4">Coupon</th>
                  <th className="py-3 px-4">Started</th>
                  <th className="py-3 px-4">Expires</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-14 px-6 text-center text-xs font-semibold text-slate-400">
                      No subscriptions yet. Assign a package to a user from All Users.
                    </td>
                  </tr>
                )}
                {filtered.map((s) => {
                  const expired = s.expiresAt ? new Date(s.expiresAt) < new Date() : false;
                  const statusLabel = s.status === 'ACTIVE' && expired ? 'EXPIRED' : s.status;
                  return (
                    <tr key={s.id} className="odd:bg-white even:bg-slate-50/60 dark:odd:bg-transparent dark:even:bg-slate-900/30 hover:bg-indigo-50/50 dark:hover:bg-indigo-500/[0.06] transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <span className="w-9 h-9 rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0 shadow-sm shadow-indigo-600/20">
                            {(s.user.name || s.user.email || 'U').trim().slice(0, 1).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className="font-extrabold text-slate-900 dark:text-white truncate">{s.user.name}</div>
                            <div className="text-[11px] text-slate-400 truncate">{s.user.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="font-bold text-slate-800 dark:text-slate-100">{s.package.name}</span>
                        <span className="text-slate-400"> · {formatStorage(s.package.storageGB * 1024 * 1024 * 1024)} · {s.package.currency} {Number(s.package.price).toFixed(2)}</span>
                      </td>
                      <td className="py-3.5 px-4">
                        {s.couponCode ? (
                          <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                            {s.couponCode}
                            {s.discountPercent ? <span className="text-slate-400"> ({s.discountPercent}% off)</span> : null}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400">{fmtDate(s.startedAt)}</td>
                      <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400">{fmtDate(s.expiresAt)}</td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-md font-extrabold text-[10px] uppercase border ${
                            statusLabel === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30'
                              : 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                          }`}
                        >
                          {statusLabel}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- Coupons ---------------- */

export function CouponsSection({ showToast }: { showToast: ToastFn }) {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Coupon | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ code: '', discountPercent: '10', maxUses: '', expiresAt: '' });
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/coupons');
      setCoupons(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Failed to load coupons');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openCreate = () => {
    setForm({ code: '', discountPercent: '10', maxUses: '', expiresAt: '' });
    setCreating(true);
  };
  const openEdit = (c: Coupon) => {
    setForm({
      code: c.code,
      discountPercent: String(c.discountPercent),
      maxUses: c.maxUses === null ? '' : String(c.maxUses),
      expiresAt: c.expiresAt ? c.expiresAt.slice(0, 10) : ''
    });
    setEditing(c);
  };

  const save = async () => {
    setSaving(true);
    const payload = {
      code: form.code.trim().toUpperCase(),
      discountPercent: Number(form.discountPercent),
      maxUses: form.maxUses.trim() === '' ? null : Number(form.maxUses),
      expiresAt: form.expiresAt ? new Date(`${form.expiresAt}T23:59:59`).toISOString() : null
    };
    try {
      const res = editing ? await api.patch(`/admin/coupons/${editing.id}`, payload) : await api.post('/admin/coupons', payload);
      showToast('success', res.data?.message || 'Coupon saved');
      setCreating(false);
      setEditing(null);
      await load();
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Failed to save coupon');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (c: Coupon) => {
    try {
      const res = await api.patch(`/admin/coupons/${c.id}`, { isActive: !c.isActive });
      showToast('success', res.data?.message || 'Coupon updated');
      await load();
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Failed to update coupon');
    }
  };

  const remove = async (c: Coupon) => {
    if (!window.confirm(`Delete coupon ${c.code}? Subscriptions that already used it keep their record.`)) return;
    try {
      const res = await api.delete(`/admin/coupons/${c.id}`);
      showToast('success', res.data?.message || 'Coupon deleted');
      await load();
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Failed to delete coupon');
    }
  };

  return (
    <div className="space-y-4">
      <div className={`${cardClass} animate-rise flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
        <div>
          <h3 className={sectionTitleClass}>
            <span className={sectionIconClass}><TicketPercent className="w-4 h-4" /></span> Coupons
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
            Discount codes applied when assigning a package. The discount is recorded on the subscription — payment is collected manually.
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <button type="button" onClick={load} className={ghostBtn}>
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <button type="button" onClick={openCreate} className={primaryBtn}>
            <Plus className="w-3.5 h-3.5" /> Create Coupon
          </button>
        </div>
      </div>

      {loading ? (
        <Loading text="Loading coupons..." />
      ) : (
        <div className={tableWrapClass}>
          <div className="overflow-x-auto max-h-[calc(100dvh-19rem)] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className={theadClass}>
                <tr>
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Discount</th>
                  <th className="py-3 px-4">Used</th>
                  <th className="py-3 px-4">Expires</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {coupons.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-14 px-6 text-center text-xs font-semibold text-slate-400">
                      No coupons yet.
                    </td>
                  </tr>
                )}
                {coupons.map((c) => {
                  const expired = c.expiresAt ? new Date(c.expiresAt) < new Date() : false;
                  return (
                    <tr key={c.id} className={`odd:bg-white even:bg-slate-50/60 dark:odd:bg-transparent dark:even:bg-slate-900/30 hover:bg-indigo-50/50 dark:hover:bg-indigo-500/[0.06] transition-colors ${c.isActive && !expired ? '' : 'opacity-60'}`}>
                      <td className="py-3.5 px-4"><span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-500/10 border border-dashed border-indigo-300 dark:border-indigo-500/40 font-mono font-extrabold text-indigo-700 dark:text-indigo-300"><TicketPercent className="w-3.5 h-3.5" />{c.code}</span></td>
                      <td className="py-3.5 px-4 font-bold text-indigo-600 dark:text-indigo-400">{c.discountPercent}%</td>
                      <td className="py-3.5 px-4 font-mono">
                        {c.usedCount} / {c.maxUses === null ? '∞' : c.maxUses}
                      </td>
                      <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400">{c.expiresAt ? fmtDate(c.expiresAt) : 'Never'}</td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-md font-extrabold text-[10px] uppercase border ${
                            expired
                              ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30'
                              : c.isActive
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30'
                                : 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                          }`}
                        >
                          {expired ? 'Expired' : c.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button type="button" onClick={() => openEdit(c)} className={ghostBtn}>
                            <Pencil className="w-3.5 h-3.5" /> Edit
                          </button>
                          <button type="button" onClick={() => toggleActive(c)} className={ghostBtn}>
                            {c.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => remove(c)}
                            className="press px-3.5 py-2 rounded-xl border border-red-200 dark:border-red-500/30 bg-white dark:bg-transparent text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {(creating || editing) && (
        <Modal title={editing ? `Edit Coupon — ${editing.code}` : 'Create Coupon'} onClose={() => { setCreating(false); setEditing(null); }}>
          <div className="space-y-3">
            <div>
              <label className={labelClass}>Coupon code</label>
              <input
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase().replace(/\s+/g, '') })}
                placeholder="e.g. WELCOME20"
                className={`${inputClass} font-mono uppercase`}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Discount (%)</label>
                <input type="number" min="1" max="100" value={form.discountPercent} onChange={(e) => setForm({ ...form, discountPercent: e.target.value })} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Max uses (empty = unlimited)</label>
                <input type="number" min="1" value={form.maxUses} onChange={(e) => setForm({ ...form, maxUses: e.target.value })} placeholder="Unlimited" className={inputClass} />
              </div>
            </div>
            <div>
              <label className={labelClass}>Expiry date (empty = never)</label>
              <input type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} className={inputClass} />
            </div>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => { setCreating(false); setEditing(null); }} className={`${ghostBtn} flex-1 justify-center`}>
                Cancel
              </button>
              <button type="button" onClick={save} disabled={saving || !form.code.trim()} className={`${primaryBtn} flex-1 justify-center`}>
                {saving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : null}
                {editing ? 'Save Changes' : 'Create Coupon'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ---------------- Communicator ---------------- */

export function CommunicatorSection({
  showToast,
  userCounts
}: {
  showToast: ToastFn;
  userCounts: { all: number; users: number; admins: number };
}) {
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [audience, setAudience] = useState<'all' | 'users' | 'admins'>('all');
  const [audienceOpen, setAudienceOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const audienceOptions: Array<{ value: 'all' | 'users' | 'admins'; label: string; count: number }> = [
    { value: 'all', label: 'All users', count: userCounts.all },
    { value: 'users', label: 'Users only (no admins)', count: userCounts.users },
    { value: 'admins', label: 'Admins only', count: userCounts.admins }
  ];
  const selected = audienceOptions.find((o) => o.value === audience) || audienceOptions[0];

  const send = async () => {
    if (
      !window.confirm(
        `Send this announcement by email to ${selected.label.toLowerCase()} (${selected.count} account(s) listed)? Suspended accounts and undeliverable login emails are skipped.`
      )
    )
      return;
    setSending(true);
    setResult(null);
    try {
      const res = await api.post('/admin/communicator', { subject: subject.trim(), message: message.trim(), audience });
      showToast('success', res.data?.message || 'Announcement sent');
      setResult(res.data?.message || null);
      setSubject('');
      setMessage('');
    } catch (err: any) {
      const msg = err.response?.data?.error || 'Failed to send announcement';
      showToast('error', msg);
      setResult(msg);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4 max-w-3xl">
      <div className={`${cardClass} animate-rise space-y-5 sm:p-6`}>
        <div>
          <h3 className={sectionTitleClass}>
            <span className={sectionIconClass}><Megaphone className="w-4 h-4" /></span> Communicator
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
            Send an announcement email to users&apos; login emails through the configured SMTP sender. Each recipient gets
            their own email. If SMTP is not configured you will see an error — nothing is faked.
          </p>
        </div>

        <div>
          <label className={labelClass}>Audience</label>
          <div className="relative">
            <button
              type="button"
              onClick={() => setAudienceOpen((v) => !v)}
              className={`${inputClass} flex items-center justify-between text-left font-bold`}
            >
              <span>
                {selected.label} <span className="text-slate-400 font-semibold">({selected.count} account(s))</span>
              </span>
              <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${audienceOpen ? 'rotate-180' : ''}`} />
            </button>
            {audienceOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setAudienceOpen(false)} />
                <div className="animate-pop absolute left-0 right-0 top-full mt-1.5 z-50 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-2xl shadow-slate-900/10 p-1.5 space-y-0.5">
                  {audienceOptions.map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      onClick={() => {
                        setAudience(o.value);
                        setAudienceOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition ${
                        o.value === audience
                          ? 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span>{o.label}</span>
                      <span className="text-slate-400 font-semibold">{o.count}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        <div>
          <label className={labelClass}>Subject</label>
          <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Announcement subject" className={inputClass} />
        </div>
        <div>
          <label className={labelClass}>Message</label>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Write your announcement…"
            rows={7}
            className={`${inputClass} resize-y leading-relaxed`}
          />
        </div>

        {result && (
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2">
            {result}
          </p>
        )}

        <button
          type="button"
          onClick={send}
          disabled={sending || !subject.trim() || !message.trim()}
          className={`${primaryBtn} w-full justify-center py-3 text-[13px]`}
        >
          {sending ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          {sending ? 'Sending…' : `Send Announcement to ${selected.label}`}
        </button>
      </div>
    </div>
  );
}

/* ---------------- Assign Package modal (used from All Businesses) ---------------- */

export function AssignPackageModal({
  user,
  onClose,
  onAssigned,
  showToast
}: {
  user: { id: string; name?: string | null; businessName?: string | null; email: string } | null;
  onClose: () => void;
  onAssigned: () => void;
  showToast: ToastFn;
}) {
  const [packages, setPackages] = useState<AdminPackage[]>([]);
  const [loading, setLoading] = useState(false);
  const [packageId, setPackageId] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [couponCode, setCouponCode] = useState('');
  const [assigning, setAssigning] = useState(false);

  useEffect(() => {
    if (!user) return;
    setPackageId('');
    setCouponCode('');
    setLoading(true);
    api
      .get('/admin/packages')
      .then((res) => {
        const list: AdminPackage[] = (Array.isArray(res.data?.data) ? res.data.data : []).filter((p: AdminPackage) => p.isActive);
        setPackages(list);
        if (list.length > 0) setPackageId(list[0].id);
      })
      .catch((err: any) => showToast('error', err.response?.data?.error || 'Failed to load packages'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  if (!user) return null;
  const selectedPkg = packages.find((p) => p.id === packageId) || null;

  const assign = async () => {
    if (!packageId) return;
    setAssigning(true);
    try {
      const res = await api.post(`/admin/users/${user.id}/package`, {
        packageId,
        ...(couponCode.trim() ? { couponCode: couponCode.trim().toUpperCase() } : {})
      });
      showToast('success', res.data?.message || 'Package assigned');
      onAssigned();
      onClose();
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Failed to assign package');
    } finally {
      setAssigning(false);
    }
  };

  return (
    <Modal title={`Assign Package — ${user.businessName || user.name || user.email}`} onClose={onClose}>
      {loading ? (
        <Loading text="Loading packages..." />
      ) : packages.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          No active packages yet. Create one in the <span className="font-extrabold">Packages</span> section first, then assign it here.
        </p>
      ) : (
        <div className="space-y-3">
          <div>
            <label className={labelClass}>Package</label>
            <div className="relative">
              <button
                type="button"
                onClick={() => setPickerOpen((v) => !v)}
                className={`${inputClass} flex items-center justify-between text-left font-bold`}
              >
                <span>
                  {selectedPkg
                    ? `${selectedPkg.name} — ${formatStorage(selectedPkg.storageGB * 1024 * 1024 * 1024)} · ${intervalLabel(selectedPkg)}${selectedPkg.trialDays ? ` · ${selectedPkg.trialDays}d trial` : ''}`
                    : 'Select a package'}
                </span>
                <ChevronDown className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${pickerOpen ? 'rotate-180' : ''}`} />
              </button>
              {pickerOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setPickerOpen(false)} />
                  <div className="animate-pop absolute left-0 right-0 top-full mt-1.5 z-50 max-h-56 overflow-y-auto rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-2xl shadow-slate-900/10 p-1.5 space-y-0.5">
                    {packages.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setPackageId(p.id);
                          setPickerOpen(false);
                        }}
                        className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold transition ${
                          p.id === packageId
                            ? 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {p.name} — {formatStorage(p.storageGB * 1024 * 1024 * 1024)} · {intervalLabel(p)}{p.trialDays ? ` · ${p.trialDays}d trial` : ''}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
            <p className="text-[11px] text-slate-400 mt-1.5">
              Assigning sets this business&apos;s storage quota to the package size and replaces any current package.
              The storage pool is shared by the business&apos;s mailboxes and sub-users.
            </p>
          </div>
          <div>
            <label className={labelClass}>Coupon code (optional)</label>
            <input
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value.toUpperCase().replace(/\s+/g, ''))}
              placeholder="e.g. WELCOME20"
              className={`${inputClass} font-mono uppercase`}
            />
          </div>
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} className={`${ghostBtn} flex-1 justify-center`}>
              Cancel
            </button>
            <button type="button" onClick={assign} disabled={assigning || !packageId} className={`${primaryBtn} flex-1 justify-center`}>
              {assigning ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : null}
              Assign Package
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
